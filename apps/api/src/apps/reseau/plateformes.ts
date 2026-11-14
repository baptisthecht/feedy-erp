/**
 * Les Plateformes de livraison (A06) : les commandes de plateforme arrivent dans Feedy comme n'importe quelle commande, la carte et les ruptures partent vers chaque plateforme.
 * Aucune plateforme réelle n'est reliée (il faut un contrat et des clés par plateforme) : le seul connecteur est le simulé, et chaque réponse le dit.
 * Une plateforme qui ne répond plus est notée en panne, ce qui lui reste à dire est gardé et rejoué ; le reste de Feedy continue (règle A06-R3).
 * Hors périmètre : le rapprochement des versements des plateformes avec les commandes (A06-F8).
 */
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide, Refus } from "../../socle/erreurs.js";
import type { Evenement, Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "../carte/carte.js";
import { plats } from "../carte/schema.js";
import { chargerCommandes, lirePeriode, reperes } from "../gestion/lecture.js";
import { momentLocal } from "../gestion/periode.js";
import type { Commandes } from "../salle/commandes.js";
import { dans, etablissement } from "../salle/outils.js";
import { commandes } from "../salle/schema.js";
import { remettreDans } from "../vente/outils.js";
import { creerCommandeExterne } from "./commande-externe.js";
import { inscrire, noterPanne, noterSynchro } from "./connexions.js";
import { enseigneOuverte } from "./marques.calcul.js";
import { aDire, aVendre, type CommandeOrigine, parPlateforme } from "./plateformes.calcul.js";
import { type Cible, type CommandeRecue, type Plateforme, PlateformeSimulee } from "./plateforme.js";
import { type ActionPlateforme, actions, commandesDePlateforme, type ContenuCommande, enseignes, liens, platsDEnseigne, platsDePlateforme } from "./schema.js";

const APP = { cle: "plateformes", nom: "Les Plateformes de livraison" };
export const EVENEMENTS_CARTE = ["carte.plat.epuise", "carte.ingredient.rupture", "carte.ingredient.retour", "carte.plat.reactive"];
const MESSAGE_SIMULEE = "Plateforme simulée : aucune vraie plateforme n'est reliée.";
type Lien = typeof liens.$inferSelect;
type Action = typeof actions.$inferSelect;

export class Plateformes {
  private readonly connecteurs = new Map<string, Plateforme>();
  private readonly attente = new Set<Promise<void>>();

  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte, private readonly moteur: Commandes, connecteurs: Plateforme[] = [new PlateformeSimulee()]) {
    for (const c of connecteurs) this.connecteurs.set(c.cle, c);
    // un plat épuisé, un ingrédient en rupture ou de retour : on recalcule ce qui est en vente et on note ce qu'il reste à dire à chaque plateforme (règle A06-R2)
    for (const t of EVENEMENTS_CARTE) evenements.ecouter("plateformes", t, async (tx, e) => { await this.synchroniser(tx, e.etablissementId); });
    // une fois l'événement bien enregistré, on le dit aux plateformes tout de suite (critère A06-C1) ; la ronde de `tour()` rattrape ce qui échoue
    evenements.observer((ev: Evenement) => {
      if (!ev.etablissementId || !EVENEMENTS_CARTE.includes(ev.type)) return;
      const p: Promise<void> = this.executer(ev.compteId, ev.etablissementId).then(() => undefined, (e) => console.error("Plateformes : envoi impossible.", e)).finally(() => this.attente.delete(p));
      this.attente.add(p);
    });
  }
  /** Attend que les envois déclenchés par les événements déjà traités soient faits. Sert aux tests et à l'arrêt du serveur. */
  async attendre(): Promise<void> { while (this.attente.size) await Promise.all([...this.attente]); }
  connecteur(cle: string): Plateforme | undefined { return this.connecteurs.get(cle); }
  private cible(compteId: string, e: string): Cible { return { compteId, etablissementId: e }; }

  // ---------- Relier, régler
  /** Les plateformes qu'on peut relier : celles dont un connecteur est branché dans ce serveur. */
  disponibles(ctx: Contexte, e: string) { return dans(this.base, ctx, e, APP, "plateformes.voir", async () => [...this.connecteurs.values()].map((c) => ({ plateforme: c.cle, nom: c.nom, simulee: c.simulee }))); }

  /** Relie une plateforme à l'établissement, avec l'accord du gérant. Un connecteur doit exister pour elle : sinon on le dit, et rien n'est enregistré. */
  async relier(ctx: Contexte, e: string, p: { plateforme: string; libelle?: string; commissionBp?: number; delaiPreparation?: number; acceptationAuto?: boolean; avecCarte?: boolean; accord: boolean }) {
    if (!p.accord) throw invalide("accord-manquant", "Relier une plateforme lui donne la carte et les ruptures, et vous envoie ses commandes. Confirmez votre accord.");
    const connecteur = this.connecteurs.get(p.plateforme);
    if (!connecteur) throw conflit("plateforme-non-branchee", `Aucun connecteur n'est branché pour « ${p.plateforme} » : il demande le contrat et les clés de la plateforme, et du code à écrire. Plateformes reliables ici : ${[...this.connecteurs.keys()].join(", ")}.`);
    this.verifierReglages(p);
    const id = await dans(this.base, ctx, e, APP, "plateformes.gerer", async (tx) => {
      const [deja] = await tx.select({ id: liens.id }).from(liens).where(and(eq(liens.etablissementId, e), eq(liens.plateforme, p.plateforme)));
      if (deja) throw conflit("deja-reliee", "Cette plateforme est déjà reliée à cet établissement.");
      const [l] = await tx.insert(liens).values({ compteId: ctx.compteId, etablissementId: e, plateforme: p.plateforme, libelle: p.libelle?.trim() || connecteur.nom, commissionBp: p.commissionBp ?? 0,
        delaiPreparation: p.delaiPreparation ?? 20, acceptationAuto: p.acceptationAuto ?? false }).returning();
      await inscrire(tx, ctx, e, { sorte: "plateforme-livraison", service: p.plateforme, libelle: l!.libelle, simulee: connecteur.simulee,
        lit: ["la carte et les prix proposés sur cette plateforme", "les plats épuisés et les ingrédients en rupture"], ecrit: ["les commandes de cette plateforme"] });
      if (p.avecCarte) {
        const tous = await tx.select({ id: plats.id, prixSurPlace: plats.prixSurPlace, prixLivraison: plats.prixLivraison }).from(plats).where(and(eq(plats.etablissementId, e), isNull(plats.supprimeLe)));
        if (tous.length) await tx.insert(platsDePlateforme).values(tous.map((x) => ({ compteId: ctx.compteId, lienId: l!.id, platId: x.id, prix: x.prixLivraison ?? x.prixSurPlace })));
      }
      await this.enfiler(tx, l!, "carte");
      await noter(tx, ctx, "plateformes.reliee", { etablissementId: e, cible: l!.libelle, donnees: { plateforme: p.plateforme, simulee: connecteur.simulee } });
      return l!.id;
    });
    await this.executer(ctx.compteId, e);
    return { id, plateforme: p.plateforme, simulee: connecteur.simulee, ...(connecteur.simulee && { message: MESSAGE_SIMULEE }) };
  }
  private verifierReglages(p: { commissionBp?: number; delaiPreparation?: number }) {
    if (p.commissionBp !== undefined && (!Number.isInteger(p.commissionBp) || p.commissionBp < 0 || p.commissionBp > 10000)) throw invalide("commission-invalide", "La commission est un taux entre 0 et 100 %, en centièmes de pourcent (2500 pour 25 %).");
    if (p.delaiPreparation !== undefined && (!Number.isInteger(p.delaiPreparation) || p.delaiPreparation < 1 || p.delaiPreparation > 180)) throw invalide("delai-invalide", "Le délai de préparation est entre 1 et 180 minutes.");
  }
  private async lien(tx: Tx, e: string, id: string): Promise<Lien> {
    const [l] = await tx.select().from(liens).where(and(eq(liens.id, id), eq(liens.etablissementId, e)));
    if (!l) throw introuvable("Cette plateforme");
    return l;
  }
  /** Les plateformes reliées, leur état, et ce qu'il leur reste à dire. */
  async liste(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "plateformes.voir", async (tx) => {
      const ls = await tx.select().from(liens).where(eq(liens.etablissementId, e)).orderBy(liens.libelle);
      const att = await tx.select({ lienId: actions.lienId, n: sql<number>`count(*)::int` }).from(actions).where(and(eq(actions.etablissementId, e), eq(actions.statut, "attente"))).groupBy(actions.lienId);
      return ls.map((l) => ({ id: l.id, plateforme: l.plateforme, libelle: l.libelle, simulee: this.connecteurs.get(l.plateforme)?.simulee ?? false, active: l.active, enPause: l.enPause, pauseRaison: l.pauseRaison, commissionBp: l.commissionBp,
        delaiPreparation: l.delaiPreparation, acceptationAuto: l.acceptationAuto, etat: l.etat, derniereErreur: l.derniereErreur, derniereSynchro: l.derniereSynchro, enAttente: att.find((a) => a.lienId === l.id)?.n ?? 0 }));
    });
  }
  /** Le taux de commission, le délai de préparation par défaut, l'acceptation automatique. */
  async regler(ctx: Contexte, e: string, id: string, p: { commissionBp?: number; delaiPreparation?: number; acceptationAuto?: boolean }): Promise<void> {
    this.verifierReglages(p);
    await dans(this.base, ctx, e, APP, "plateformes.gerer", async (tx) => {
      const l = await this.lien(tx, e, id);
      await tx.update(liens).set({ ...(p.commissionBp !== undefined && { commissionBp: p.commissionBp }), ...(p.delaiPreparation !== undefined && { delaiPreparation: p.delaiPreparation }), ...(p.acceptationAuto !== undefined && { acceptationAuto: p.acceptationAuto }) }).where(eq(liens.id, id));
      await noter(tx, ctx, "plateformes.reglee", { etablissementId: e, cible: l.libelle, donnees: p });
    });
  }

  // ---------- La carte et les prix de chaque plateforme (A06-F7)
  /** Propose un plat sur cette plateforme, à son prix à elle, ou le retire de sa carte. Le prix des autres plateformes et de la salle ne bouge pas. */
  async reglerPlat(ctx: Contexte, e: string, id: string, p: { platId: string; prix?: number; propose?: boolean }): Promise<void> {
    if (p.prix !== undefined && (!Number.isSafeInteger(p.prix) || p.prix < 0)) throw invalide("prix-invalide", "Le prix est un montant en centimes, positif.");
    await dans(this.base, ctx, e, APP, "plateformes.gerer", async (tx) => {
      const l = await this.lien(tx, e, id);
      const [plat] = await tx.select({ prixSurPlace: plats.prixSurPlace, prixLivraison: plats.prixLivraison }).from(plats).where(and(eq(plats.id, p.platId), eq(plats.etablissementId, e), isNull(plats.supprimeLe)));
      if (!plat) throw introuvable("Ce plat");
      const [avant] = await tx.select().from(platsDePlateforme).where(and(eq(platsDePlateforme.lienId, id), eq(platsDePlateforme.platId, p.platId)));
      const prix = p.prix ?? avant?.prix ?? plat.prixLivraison ?? plat.prixSurPlace, propose = p.propose ?? avant?.propose ?? true;
      await tx.insert(platsDePlateforme).values({ compteId: ctx.compteId, lienId: id, platId: p.platId, prix, propose }).onConflictDoUpdate({ target: [platsDePlateforme.lienId, platsDePlateforme.platId], set: { prix, propose } });
      await this.enfiler(tx, l, "carte");
      await noter(tx, ctx, "plateformes.plat.regle", { etablissementId: e, cible: l.libelle, donnees: { platId: p.platId, prix, propose } });
    });
    await this.executer(ctx.compteId, e);
  }
  /** La carte de la plateforme : ses plats, ses prix, ce qui est en vente maintenant, et ce que la plateforme sait. */
  async carteDe(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APP, "plateformes.voir", async (tx) => {
      await this.lien(tx, e, id);
      const vue = new Map((await this.carte.calculer(tx, e)).map((v) => [v.id, v]));
      const ps = await tx.select().from(platsDePlateforme).where(eq(platsDePlateforme.lienId, id));
      return ps.filter((x) => vue.has(x.platId)).map((x) => ({ platId: x.platId, nom: vue.get(x.platId)!.nom, prix: x.prix, prixLivraisonCarte: vue.get(x.platId)!.prix.livraison, propose: x.propose,
        enVente: x.propose && aVendre(vue.get(x.platId)), raison: x.propose && !aVendre(vue.get(x.platId)) ? vue.get(x.platId)!.etat : null, publie: x.enVentePublie })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"))
    });
  }

  // ---------- Ce qu'il faut dire aux plateformes (A06-F2, règle A06-R2)
  /** Met une action en file pour une plateforme. Un plat n'a jamais qu'une action de vente en attente : la dernière annule la précédente. */
  private async enfiler(tx: Tx, l: Lien, action: ActionPlateforme, o: { platId?: string; reference?: string; delai?: number; raison?: string; publie?: boolean | null } = {}): Promise<void> {
    const compte = { compteId: l.compteId, etablissementId: l.etablissementId, lienId: l.id };
    if (action === "retirer" || action === "remettre") {
      await tx.update(actions).set({ statut: "annulee" }).where(and(eq(actions.lienId, l.id), eq(actions.platId, o.platId!), inArray(actions.action, ["retirer", "remettre"]), eq(actions.statut, "attente")));
      if (o.publie === (action === "remettre")) return; // la plateforme sait déjà
    } else if (action === "carte") {
      const [deja] = await tx.select({ id: actions.id }).from(actions).where(and(eq(actions.lienId, l.id), eq(actions.action, "carte"), eq(actions.statut, "attente")));
      if (deja) return;
    } else if (action === "pause" || action === "reprise") {
      await tx.update(actions).set({ statut: "annulee" }).where(and(eq(actions.lienId, l.id), inArray(actions.action, ["pause", "reprise"]), eq(actions.statut, "attente")));
    }
    await tx.insert(actions).values({ ...compte, action, platId: o.platId ?? null, reference: o.reference ?? null, delaiMinutes: o.delai ?? null, raison: o.raison ?? null });
  }

  /**
   * Recalcule ce qui est en vente (avec la Carte, comme partout) et met en file, pour chaque plateforme, de retirer ce qui ne l'est plus et de remettre ce qui l'est de nouveau.
   * Appelé à chaque rupture, retour, plat épuisé ou réactivé, et à chaque ronde (un plat peut sortir de ses horaires sans événement).
   */
  async synchroniser(tx: Tx, e: string | null, lienId?: string): Promise<number> {
    if (!e) return 0;
    const ls = await tx.select().from(liens).where(and(eq(liens.etablissementId, e), eq(liens.active, true), ...(lienId ? [eq(liens.id, lienId)] : [])));
    if (!ls.length) return 0;
    const vue = new Map((await this.carte.calculer(tx, e)).map((v) => [v.id, v]));
    let n = 0;
    for (const l of ls) {
      const ps = await tx.select().from(platsDePlateforme).where(and(eq(platsDePlateforme.lienId, l.id), eq(platsDePlateforme.propose, true)));
      const enAttente = await tx.select().from(actions).where(and(eq(actions.lienId, l.id), inArray(actions.action, ["retirer", "remettre"]), eq(actions.statut, "attente")));
      const savoir = (p: typeof ps[number]) => { const a = enAttente.find((x) => x.platId === p.platId); return a ? a.action === "remettre" : p.enVentePublie; };
      const dire = aDire(ps.map((p) => ({ platId: p.platId, aVendre: aVendre(vue.get(p.platId)), publie: savoir(p) })));
      for (const platId of dire.retirer) { await this.enfiler(tx, l, "retirer", { platId, publie: ps.find((p) => p.platId === platId)!.enVentePublie }); n++; }
      for (const platId of dire.remettre) { await this.enfiler(tx, l, "remettre", { platId, publie: ps.find((p) => p.platId === platId)!.enVentePublie }); n++; }
    }
    return n;
  }

  /** Dit aux plateformes de l'établissement ce qui leur reste à dire. Une plateforme qui ne répond pas est notée en panne ; les autres sont servies quand même. */
  async executer(compteId: string, e: string): Promise<{ faites: number; enPanne: number }> {
    const ls = await this.base.pourCompte(compteId, (tx) => tx.select({ id: liens.id }).from(liens).where(and(eq(liens.etablissementId, e), eq(liens.active, true))));
    const bilan = { faites: 0, enPanne: 0 };
    for (const l of ls) { const r = await this.executerLien(compteId, e, l.id); bilan.faites += r.faites; bilan.enPanne += r.panne ? 1 : 0; }
    return bilan;
  }
  private async executerLien(compteId: string, e: string, lienId: string): Promise<{ faites: number; panne: boolean }> {
    const lu = await this.base.pourCompte(compteId, async (tx) => {
      const l = await tx.select().from(liens).where(eq(liens.id, lienId)).then((x) => x[0]);
      if (!l || !l.active) return null;
      const att = await tx.select().from(actions).where(and(eq(actions.lienId, lienId), eq(actions.statut, "attente"))).orderBy(actions.id);
      if (!att.length) return { l, att, carte: [] };
      const vue = new Map((await this.carte.calculer(tx, e)).map((v) => [v.id, v]));
      const ps = await tx.select().from(platsDePlateforme).where(and(eq(platsDePlateforme.lienId, lienId), eq(platsDePlateforme.propose, true)));
      return { l, att, carte: ps.filter((p) => vue.has(p.platId)).map((p) => ({ platId: p.platId, nom: vue.get(p.platId)!.nom, description: vue.get(p.platId)!.description, prix: p.prix, enVente: aVendre(vue.get(p.platId)) })) };
    });
    if (!lu || !lu.att.length) return { faites: 0, panne: false };
    const { l, att, carte } = lu, cible = this.cible(compteId, e), connecteur = this.connecteurs.get(l.plateforme);
    let faites = 0;
    for (const a of att) {
      try {
        if (!connecteur) throw new Error(`Aucun connecteur n'est branché pour « ${l.plateforme} ».`);
        await this.appliquer(connecteur, cible, a, carte);
      } catch (err) {
        await this.noterPanne(compteId, e, l, a, (err as Error).message);
        return { faites, panne: true };
      }
      await this.base.pourCompte(compteId, async (tx) => {
        await tx.update(actions).set({ statut: "fait", faitLe: new Date(), tentatives: sql`${actions.tentatives} + 1`, derniereErreur: null }).where(eq(actions.id, a.id));
        if (a.action === "retirer" || a.action === "remettre") await tx.update(platsDePlateforme).set({ enVentePublie: a.action === "remettre" }).where(and(eq(platsDePlateforme.lienId, lienId), eq(platsDePlateforme.platId, a.platId!)));
        if (a.action === "carte") for (const p of carte) await tx.update(platsDePlateforme).set({ enVentePublie: p.enVente }).where(and(eq(platsDePlateforme.lienId, lienId), eq(platsDePlateforme.platId, p.platId)));
      });
      faites++;
    }
    await this.base.pourCompte(compteId, async (tx) => {
      const [avant] = await tx.select({ etat: liens.etat }).from(liens).where(eq(liens.id, lienId));
      await tx.update(liens).set({ etat: "ok", derniereErreur: null, derniereSynchro: new Date() }).where(eq(liens.id, lienId));
      await noterSynchro(tx, e, l.plateforme);
      if (avant?.etat === "panne") await this.evenements.publier(tx, compteId, "plateformes", "plateformes.plateforme.retablie", { etablissementId: e, donnees: { plateforme: l.plateforme } });
    });
    return { faites, panne: false };
  }
  private async appliquer(c: Plateforme, cible: Cible, a: Action, carte: { platId: string; nom: string; description: string; prix: number; enVente: boolean }[]): Promise<void> {
    switch (a.action) {
      case "carte": return c.publierCarte(cible, carte);
      case "retirer": return c.retirer(cible, a.platId!);
      case "remettre": return c.remettre(cible, a.platId!);
      case "pause": return c.mettreEnPause(cible, a.raison ?? "");
      case "reprise": return c.reprendre(cible);
      case "accepter": return c.accepter(cible, a.reference!, a.delaiMinutes ?? 20);
      case "refuser": return c.refuser(cible, a.reference!, a.raison ?? "");
    }
  }
  private async noterPanne(compteId: string, e: string, l: Lien, a: Action, message: string): Promise<void> {
    await this.base.pourCompte(compteId, async (tx) => {
      await tx.update(actions).set({ tentatives: sql`${actions.tentatives} + 1`, derniereErreur: message.slice(0, 300) }).where(eq(actions.id, a.id));
      const [avant] = await tx.select({ etat: liens.etat }).from(liens).where(eq(liens.id, l.id));
      await tx.update(liens).set({ etat: "panne", derniereErreur: message.slice(0, 300) }).where(eq(liens.id, l.id));
      await noterPanne(tx, e, l.plateforme, message);
      if (avant?.etat !== "panne") await this.evenements.publier(tx, compteId, "plateformes", "plateformes.plateforme.en-panne", { etablissementId: e, donnees: { plateforme: l.plateforme, message: message.slice(0, 300) } });
    });
  }

  // ---------- Pause (A06-F6)
  /** Met la plateforme en pause quand la cuisine est débordée : elle ne prend plus de commande, les siennes qui arrivent quand même sont refusées. */
  async mettreEnPause(ctx: Contexte, e: string, id: string, p: { raison?: string } = {}): Promise<void> {
    await this.pause(ctx, e, id, true, p.raison?.trim() || "Cuisine débordée");
  }
  async reprendre(ctx: Contexte, e: string, id: string): Promise<void> { await this.pause(ctx, e, id, false, null); }
  private async pause(ctx: Contexte, e: string, id: string, enPause: boolean, raison: string | null): Promise<void> {
    await dans(this.base, ctx, e, APP, "plateformes.traiter", async (tx) => {
      const l = await this.lien(tx, e, id);
      await tx.update(liens).set({ enPause, pauseRaison: raison }).where(eq(liens.id, id));
      await this.enfiler(tx, l, enPause ? "pause" : "reprise", { raison: raison ?? undefined });
      await noter(tx, ctx, enPause ? "plateformes.pause" : "plateformes.reprise", { etablissementId: e, cible: l.libelle, ...(raison && { donnees: { raison } }) });
    });
    await this.executer(ctx.compteId, e);
  }

  // ---------- Les commandes (A06-F1, F3, F5)
  /**
   * Reçoit une commande d'une plateforme. À appeler par le connecteur (la plateforme appelle Feedy, ou Feedy l'a relevée chez elle). Une même commande reçue deux fois n'est gardée qu'une fois.
   * Une plateforme en pause la voit refusée ; avec l'acceptation automatique, elle est acceptée tout de suite ; sinon elle attend sur la tablette.
   */
  async recevoir(compteId: string, e: string, plateforme: string, cmd: CommandeRecue): Promise<{ id: string; statut: "recue" | "acceptee" | "refusee"; deja: boolean }> {
    const r = await this.base.pourCompte(compteId, async (tx) => {
      await exigerAppActive(tx, e, APP.cle, APP.nom);
      const [l] = await tx.select().from(liens).where(and(eq(liens.etablissementId, e), eq(liens.plateforme, plateforme), eq(liens.active, true)));
      if (!l) throw conflit("plateforme-non-reliee", `La plateforme « ${plateforme} » n'est pas reliée à cet établissement.`);
      if (!cmd.reference?.trim()) throw invalide("reference-manquante", "La commande n'a pas de numéro chez la plateforme.");
      if (!cmd.lignes?.length) throw invalide("commande-vide", "La commande ne contient aucun plat.");
      const proposes = new Map((await tx.select().from(platsDePlateforme).where(and(eq(platsDePlateforme.lienId, l.id), eq(platsDePlateforme.propose, true)))).map((x) => [x.platId, x]));
      for (const x of cmd.lignes) {
        if (!Number.isInteger(x.quantite) || x.quantite < 1 || x.quantite > 99) throw invalide("quantite-invalide", "Une quantité doit être entre 1 et 99.");
        if (!proposes.has(x.platId)) throw invalide("plat-inconnu", "La commande contient un plat que cette plateforme ne propose pas dans Feedy.", { platId: x.platId });
      }
      if (cmd.enseigneId) await this.verifierEnseigne(tx, e, cmd.enseigneId, cmd.lignes.map((x) => x.platId));
      const contenu: ContenuCommande = { client: cmd.client, lignes: cmd.lignes.map(({ platId, quantite, options, note }) => ({ platId, quantite, options, note })), total: cmd.total ?? null, enseigneId: cmd.enseigneId ?? null };
      const [x] = await tx.insert(commandesDePlateforme).values({ compteId, etablissementId: e, lienId: l.id, reference: cmd.reference.trim(), contenu }).onConflictDoNothing().returning();
      if (!x) {
        const [d] = await tx.select().from(commandesDePlateforme).where(and(eq(commandesDePlateforme.lienId, l.id), eq(commandesDePlateforme.reference, cmd.reference.trim())));
        return { id: d!.id, statut: d!.statut, deja: true, relancer: false as const };
      }
      await this.evenements.publier(tx, compteId, "plateformes", "plateformes.commande.recue", { etablissementId: e, donnees: { id: x.id, plateforme, reference: x.reference } });
      if (l.enPause) { await this.refuserDans(tx, l, x, "La plateforme est en pause : la cuisine est débordée."); return { id: x.id, statut: "refusee" as const, deja: false, relancer: true }; }
      if (l.acceptationAuto) {
        try {
          await this.accepterDans(tx, l, x, l.delaiPreparation, null);
          return { id: x.id, statut: "acceptee" as const, deja: false, relancer: true };
        } catch (err) {
          if (!(err instanceof Refus)) throw err;
          await this.refuserDans(tx, l, x, err.message); // ce qui n'est plus possible (plat épuisé, enseigne fermée) est refusé tout de suite, avec sa raison
          return { id: x.id, statut: "refusee" as const, deja: false, relancer: true };
        }
      }
      return { id: x.id, statut: "recue" as const, deja: false, relancer: false };
    });
    if (r.relancer) await this.executer(compteId, e);
    return { id: r.id, statut: r.statut, deja: r.deja };
  }
  private async verifierEnseigne(tx: Tx, e: string, enseigneId: string, platIds: string[]) {
    const [en] = await tx.select().from(enseignes).where(and(eq(enseignes.id, enseigneId), eq(enseignes.etablissementId, e)));
    if (!en || !en.active) throw invalide("enseigne-inconnue", "Cette enseigne n'existe pas ou n'est plus active.");
    const mes = new Set((await tx.select({ platId: platsDEnseigne.platId }).from(platsDEnseigne).where(eq(platsDEnseigne.enseigneId, enseigneId))).map((x) => x.platId));
    if (platIds.some((p) => !mes.has(p))) throw invalide("plat-hors-enseigne", `La commande contient un plat que « ${en.nom} » ne propose pas.`);
  }

  /** Crée la commande Feedy (canal livraison, origine plateforme) et l'envoie en cuisine. Ce qui est refusé (plat épuisé, enseigne fermée) ne laisse rien derrière lui. */
  private async accepterDans(tx: Tx, l: Lien, pc: typeof commandesDePlateforme.$inferSelect, delai: number, membreId: string | null) {
    const c = pc.contenu, prix = new Map((await tx.select().from(platsDePlateforme).where(eq(platsDePlateforme.lienId, l.id))).map((x) => [x.platId, x.prix]));
    const [en] = c.enseigneId ? await tx.select().from(enseignes).where(eq(enseignes.id, c.enseigneId)) : [];
    const choix = en ? new Map((await tx.select().from(platsDEnseigne).where(eq(platsDEnseigne.enseigneId, en.id))).map((x) => [x.platId, x.prix])) : null;
    if (en) {
      const etab = await etablissement(tx, pc.etablissementId);
      if (!enseigneOuverte(en.horaires, momentLocal(new Date(), etab.fuseau)).ouverte) throw conflit("enseigne-fermee", `L'enseigne « ${en.nom} » est fermée à cette heure.`);
    }
    const r = await tx.transaction((sp) => creerCommandeExterne(sp, this.moteur, {
      compteId: pc.compteId, etablissementId: pc.etablissementId, canal: "livraison", origine: `plateforme:${l.plateforme}`, enseigne: en?.nom ?? null, client: c.client, membreId, encaisseeParUnTiers: true,
      lignes: c.lignes.map((x) => ({ ...x, prix: choix?.get(x.platId) ?? prix.get(x.platId) })),
    }));
    await tx.update(commandesDePlateforme).set({ statut: "acceptee", commandeId: r.commandeId, delaiMinutes: delai, decideeLe: new Date() }).where(eq(commandesDePlateforme.id, pc.id));
    await this.enfiler(tx, l, "accepter", { reference: pc.reference, delai });
    await this.evenements.publier(tx, pc.compteId, "plateformes", "plateformes.commande.acceptee", { etablissementId: pc.etablissementId, donnees: { id: pc.id, plateforme: l.plateforme, commandeId: r.commandeId, numero: r.numero, delai } });
    return r;
  }
  private async refuserDans(tx: Tx, l: Lien, pc: typeof commandesDePlateforme.$inferSelect, raison: string) {
    await tx.update(commandesDePlateforme).set({ statut: "refusee", raisonRefus: raison, decideeLe: new Date() }).where(eq(commandesDePlateforme.id, pc.id));
    await this.enfiler(tx, l, "refuser", { reference: pc.reference, raison });
    await this.evenements.publier(tx, pc.compteId, "plateformes", "plateformes.commande.refusee", { etablissementId: pc.etablissementId, donnees: { id: pc.id, plateforme: l.plateforme, raison } });
  }

  /** Les commandes de plateforme : celles qui attendent une réponse d'abord, sur une seule tablette pour toutes les plateformes. */
  async commandes(ctx: Contexte, e: string, o: { statut?: "recue" | "acceptee" | "refusee" } = {}) {
    return dans(this.base, ctx, e, APP, "plateformes.voir", async (tx) => {
      const ls = new Map((await tx.select().from(liens).where(eq(liens.etablissementId, e))).map((l) => [l.id, l]));
      const cs = await tx.select().from(commandesDePlateforme).where(and(eq(commandesDePlateforme.etablissementId, e), ...(o.statut ? [eq(commandesDePlateforme.statut, o.statut)] : []))).orderBy(desc(commandesDePlateforme.recueLe)).limit(200);
      const noms = new Map((await tx.select({ id: plats.id, nom: plats.nom }).from(plats).where(eq(plats.etablissementId, e))).map((p) => [p.id, p.nom]));
      const prix = new Map((await tx.select().from(platsDePlateforme).where(inArray(platsDePlateforme.lienId, [...ls.keys()].length ? [...ls.keys()] : ["00000000-0000-0000-0000-000000000000"]))).map((p) => [`${p.lienId}:${p.platId}`, p.prix]));
      return cs.map((c) => ({ id: c.id, plateforme: ls.get(c.lienId)?.plateforme, libelle: ls.get(c.lienId)?.libelle, reference: c.reference, statut: c.statut, recueLe: c.recueLe, decideeLe: c.decideeLe, commandeId: c.commandeId, delaiMinutes: c.delaiMinutes,
        raisonRefus: c.raisonRefus, delaiParDefaut: ls.get(c.lienId)?.delaiPreparation, client: c.contenu.client ?? null, totalPlateforme: c.contenu.total ?? null,
        lignes: c.contenu.lignes.map((x) => ({ platId: x.platId, nom: noms.get(x.platId) ?? "Plat supprimé", quantite: x.quantite, note: x.note ?? null, prix: prix.get(`${c.lienId}:${x.platId}`) ?? null })) }))
        .sort((a, b) => Number(b.statut === "recue") - Number(a.statut === "recue"));
    });
  }
  /** Accepte une commande, avec un délai de préparation (A06-F5) : elle devient une commande Feedy et part en cuisine. La plateforme est prévenue ; si elle ne répond pas, c'est noté et l'envoi sera rejoué. */
  async accepter(ctx: Contexte, e: string, id: string, p: { delaiMinutes?: number } = {}) {
    if (p.delaiMinutes !== undefined && (!Number.isInteger(p.delaiMinutes) || p.delaiMinutes < 1 || p.delaiMinutes > 180)) throw invalide("delai-invalide", "Le délai de préparation est entre 1 et 180 minutes.");
    const r = await dans(this.base, ctx, e, APP, "plateformes.traiter", async (tx) => {
      const [pc] = await tx.select().from(commandesDePlateforme).where(and(eq(commandesDePlateforme.id, id), eq(commandesDePlateforme.etablissementId, e))).for("update");
      if (!pc) throw introuvable("Cette commande");
      if (pc.statut !== "recue") throw conflit("deja-decidee", pc.statut === "acceptee" ? "Cette commande est déjà acceptée." : "Cette commande est déjà refusée.");
      const l = await this.lien(tx, e, pc.lienId);
      const delai = p.delaiMinutes ?? l.delaiPreparation;
      const c = await this.accepterDans(tx, l, pc, delai, ctx.membreId);
      await noter(tx, ctx, "plateformes.commande.acceptee", { etablissementId: e, cible: pc.reference, donnees: { plateforme: l.plateforme, commandeId: c.commandeId, delai } });
      return { commandeId: c.commandeId, numero: c.numero, total: c.total, delaiMinutes: delai, simulee: this.connecteurs.get(l.plateforme)?.simulee ?? false };
    });
    await this.executer(ctx.compteId, e);
    return { ...r, plateformeInformee: await this.informee(ctx.compteId, id) };
  }
  async refuser(ctx: Contexte, e: string, id: string, p: { raison: string }) {
    if (!p.raison?.trim()) throw invalide("raison-manquante", "Dites pourquoi vous refusez cette commande : la plateforme la transmet au client.");
    await dans(this.base, ctx, e, APP, "plateformes.traiter", async (tx) => {
      const [pc] = await tx.select().from(commandesDePlateforme).where(and(eq(commandesDePlateforme.id, id), eq(commandesDePlateforme.etablissementId, e))).for("update");
      if (!pc) throw introuvable("Cette commande");
      if (pc.statut !== "recue") throw conflit("deja-decidee", pc.statut === "acceptee" ? "Cette commande est déjà acceptée." : "Cette commande est déjà refusée.");
      await this.refuserDans(tx, await this.lien(tx, e, pc.lienId), pc, p.raison.trim());
      await noter(tx, ctx, "plateformes.commande.refusee", { etablissementId: e, cible: pc.reference, donnees: { raison: p.raison.trim() } });
    });
    await this.executer(ctx.compteId, e);
    return { plateformeInformee: await this.informee(ctx.compteId, id) };
  }
  /** La plateforme a-t-elle été prévenue de la décision ? Faux tant que l'action attend dans la file. */
  private async informee(compteId: string, id: string): Promise<boolean> {
    return this.base.pourCompte(compteId, async (tx) => {
      const [pc] = await tx.select().from(commandesDePlateforme).where(eq(commandesDePlateforme.id, id));
      if (!pc) return false;
      const [a] = await tx.select({ statut: actions.statut }).from(actions).where(and(eq(actions.lienId, pc.lienId), eq(actions.reference, pc.reference), inArray(actions.action, ["accepter", "refuser"]))).orderBy(desc(actions.id)).limit(1);
      return a?.statut === "fait";
    });
  }
  /** La commande part avec le livreur : elle se ferme. */
  async remettre(ctx: Contexte, e: string, commandeId: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "plateformes.traiter", async (tx) => {
      const [c] = await tx.select({ origine: commandes.origine }).from(commandes).where(and(eq(commandes.id, commandeId), eq(commandes.etablissementId, e)));
      if (!c?.origine?.startsWith("plateforme:")) throw introuvable("Cette commande de plateforme");
      await remettreDans(tx, e, commandeId);
      await noter(tx, ctx, "plateformes.commande.remise", { etablissementId: e, cible: commandeId });
    });
  }

  // ---------- Les chiffres par plateforme (A06-F4)
  /** Les chiffres de chaque plateforme, commission comprise, à côté de ceux du reste du restaurant. Le même calcul que Chiffres : mêmes additions, mêmes remises. */
  async chiffres(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}) {
    return dans(this.base, ctx, e, APP, "plateformes.voir", async (tx) => {
      const etab = await etablissement(tx, e), periode = lirePeriode(q, etab.fuseau), lus = await chargerCommandes(tx, etab, periode);
      const origines = lus.length ? await tx.select({ id: commandes.id, origine: commandes.origine }).from(commandes).where(inArray(commandes.id, lus.map((c) => c.id))) : [];
      const par = new Map(origines.map((o) => [o.id, o.origine]));
      const ls = await tx.select().from(liens).where(eq(liens.etablissementId, e)).orderBy(liens.libelle);
      return { periode, monnaie: etab.monnaie, ...parPlateforme(lus.map((c): CommandeOrigine => ({ ...c, origine: par.get(c.id) ?? null })), ls.map((l) => ({ plateforme: l.plateforme, libelle: l.libelle, commissionBp: l.commissionBp })), { ...reperes(etab), periode }),
        note: "La commission est calculée avec le taux réglé aujourd'hui, sur le chiffre toutes taxes comprises. Les versements des plateformes ne sont pas rapprochés." };
    });
  }

  // ---------- Essais
  /** Pour essayer sans plateforme : fait arriver une commande comme si la plateforme simulée l'envoyait. Refusé pour une plateforme réelle. */
  async simulerCommande(ctx: Contexte, e: string, id: string, cmd: CommandeRecue) {
    const plateforme = await dans(this.base, ctx, e, APP, "plateformes.gerer", async (tx) => {
      const l = await this.lien(tx, e, id), c = this.connecteurs.get(l.plateforme);
      if (!c?.simulee) throw conflit("plateforme-reelle", "Seule une plateforme simulée peut recevoir une commande d'essai.");
      return l.plateforme;
    });
    return { ...(await this.recevoir(ctx.compteId, e, plateforme, cmd)), message: MESSAGE_SIMULEE };
  }

  // ---------- La ronde
  /**
   * À appeler toutes les vingt secondes : relève les commandes chez les plateformes qui s'interrogent, recalcule ce qui est en vente (un plat sort de ses horaires sans événement),
   * et rejoue ce qui n'a pas pu partir. Une plateforme qui ne répond pas est notée en panne et n'empêche pas les autres.
   */
  async tour(): Promise<{ recues: number; faites: number; enPanne: number }> {
    const cibles = (await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, lien_id FROM reseau_liens_a_suivre()`))).rows as { compte_id: string; etablissement_id: string; lien_id: string }[];
    const bilan = { recues: 0, faites: 0, enPanne: 0 };
    for (const c of cibles) {
      try {
        const l = await this.base.pourCompte(c.compte_id, async (tx) => (await tx.select().from(liens).where(eq(liens.id, c.lien_id)))[0]);
        const connecteur = l && this.connecteurs.get(l.plateforme);
        if (!l || !connecteur) continue;
        try {
          for (const cmd of await connecteur.relever(this.cible(c.compte_id, c.etablissement_id))) {
            try { await this.recevoir(c.compte_id, c.etablissement_id, l.plateforme, cmd); bilan.recues++; }
            catch (err) { console.error(`Plateformes : la commande ${cmd.reference} de ${l.plateforme} n'a pas pu être enregistrée.`, err); }
          }
        } catch (err) { await this.panneDuLien(c.compte_id, c.etablissement_id, l, (err as Error).message); bilan.enPanne++; continue; }
        await this.base.pourCompte(c.compte_id, (tx) => this.synchroniser(tx, c.etablissement_id, c.lien_id));
        const r = await this.executerLien(c.compte_id, c.etablissement_id, c.lien_id);
        bilan.faites += r.faites; if (r.panne) bilan.enPanne++;
      } catch (err) { console.error(`Plateformes : la plateforme ${c.lien_id} n'a pas pu être traitée.`, err); }
    }
    return bilan;
  }
  private async panneDuLien(compteId: string, e: string, l: Lien, message: string): Promise<void> {
    await this.base.pourCompte(compteId, async (tx) => {
      const [avant] = await tx.select({ etat: liens.etat }).from(liens).where(eq(liens.id, l.id));
      await tx.update(liens).set({ etat: "panne", derniereErreur: message.slice(0, 300) }).where(eq(liens.id, l.id));
      await noterPanne(tx, e, l.plateforme, message);
      if (avant?.etat !== "panne") await this.evenements.publier(tx, compteId, "plateformes", "plateformes.plateforme.en-panne", { etablissementId: e, donnees: { plateforme: l.plateforme, message: message.slice(0, 300) } });
    });
  }
}
