/**
 * La Borne de commande (A46) : une façon de plus de commander. La borne se présente avec le jeton de son appareil (sorte « borne », voir le Matériel) ;
 * la commande est une commande comme une autre (canal « comptoir » sur place, « emporter » à emporter : le prix et la TVA en dépendent), le paiement passe par le prestataire.
 * Le paiement par carte sur un terminal fixé à la borne (A46-R3) n'est pas branché : c'est le prestataire simulé qui répond, comme pour les autres paiements en ligne.
 */
import { randomBytes } from "node:crypto";
import { type Fermeture, type Horaires, ouverture } from "@feedy/core";
import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "../carte/carte.js";
import type { Formules } from "../carte/formules.js";
import { pourClients } from "../carte/vue.js";
import { appareils, impressions } from "../reglages/materiel.js";
import type { Addition } from "../salle/addition.js";
import type { Commandes, FormuleSaisie, LigneSaisie } from "../salle/commandes.js";
import { dans, etablissement, prochainNumero } from "../salle/outils.js";
import type { Prestataire } from "../salle/prestataire.js";
import { commandes, lignes, paiements } from "../salle/schema.js";
import { moment } from "../vente/outils.js";
import { lireReglagesBorne, type ReglagesBorne, suggerer, ticketBorne, verifierReglagesBorne } from "./borne.calcul.js";
import { APPS, reglagesDe } from "./outils.js";
import { borneCommandes, bornes, reglages } from "./schema.js";

const APP = APPS.borne;
/** Une commande de borne pas payée est abandonnée au bout de ce temps. */
const ATTENTE_PAIEMENT_MS = 10 * 60 * 1000;
const HORS_LIGNE_MS = 2 * 60 * 1000;
const PANNE = "Cette borne est en panne. Merci de commander au comptoir.";
const HISTORIQUE_JOURS = 90;
type StatutPaiement = "reussi" | "echoue" | "en-cours" | "rembourse";
interface Borne { compteId: string; etablissementId: string; appareilId: string; nom: string }

export interface CommandeBorne { lieu: "sur-place" | "emporter"; lignes: LigneSaisie[]; formules?: FormuleSaisie[]; langue?: string }
const code = () => [...randomBytes(20)].map((o) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[o % 32]).join("").replace(/(.{5})(?=.)/g, "$1-");

export class BorneDeCommande {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte, private readonly formules: Formules, private readonly moteur: Commandes,
              private readonly addition: Addition, private readonly prestataire: Prestataire, private readonly urlPublic: string) {}

  // ---------- Accès public par le jeton de l'appareil
  private async parBorne<T>(jeton: string, fn: (tx: Tx, b: Borne, o: { horsService: boolean; message: string | null }) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, appareil_id, nom FROM borne_du_jeton(${jeton})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; appareil_id: string; nom: string } | undefined;
    if (!x) throw introuvable("Cette borne");
    const b: Borne = { compteId: x.compte_id, etablissementId: x.etablissement_id, appareilId: x.appareil_id, nom: x.nom };
    return this.base.pourCompte(b.compteId, async (tx) => {
      await exigerAppActive(tx, b.etablissementId, APP.cle, APP.nom);
      // la borne qui se présente est « en ligne » : c'est ainsi que le gérant voit une borne qui ne répond plus
      await tx.update(appareils).set({ vuLe: new Date() }).where(eq(appareils.id, b.appareilId));
      const [etat] = await tx.select().from(bornes).where(eq(bornes.appareilId, b.appareilId));
      return fn(tx, b, { horsService: etat?.horsService ?? false, message: etat?.message ?? null });
    });
  }
  /** Les commandes de borne jamais payées rendent leur place : abandonnées, avec leur paiement. */
  private async abandonnerDans(tx: Tx, e: string): Promise<void> {
    const vieilles = await tx.select({ id: commandes.id }).from(commandes).innerJoin(borneCommandes, eq(borneCommandes.commandeId, commandes.id))
      .where(and(eq(commandes.etablissementId, e), isNull(commandes.fermeeLe), isNull(commandes.regleeLe), lt(commandes.ouverteLe, new Date(Date.now() - ATTENTE_PAIEMENT_MS))));
    if (!vieilles.length) return;
    const ids = vieilles.map((v) => v.id);
    await tx.update(commandes).set({ fermeeLe: new Date() }).where(inArray(commandes.id, ids));
    await tx.update(paiements).set({ statut: "echoue", expireLe: null }).where(and(inArray(paiements.commandeId, ids), eq(paiements.statut, "en-cours")));
  }
  private async lue(tx: Tx, compteId: string, e: string): Promise<ReglagesBorne> { return lireReglagesBorne((await reglagesDe(tx, compteId, e)).borne); }

  /**
   * Ce que la borne affiche : la carte en grand (photos), seulement ce qui est disponible (règle A46-R2), les langues, le délai d'inactivité.
   * Une borne mise hors service le dit et renvoie au comptoir (règle A46-R1) ; une borne qui ne répond pas du tout, c'est à l'appareil de le dire.
   */
  async page(jeton: string, langue?: string) {
    return this.parBorne(jeton, async (tx, b, s) => {
      const e = await etablissement(tx, b.etablissementId), r = await this.lue(tx, b.compteId, e.id);
      const restaurant = { nom: e.nom, teinte: e.teinteClients, logo: e.logo, langue: e.langue, monnaie: e.monnaie };
      if (s.horsService) return { disponible: false as const, message: s.message?.trim() || PANNE, restaurant, borne: { nom: b.nom } };
      const m = await moment(tx, e.id), l = langue && r.langues.includes(langue) ? langue : undefined;
      return {
        disponible: true as const, message: null, restaurant: { ...restaurant, ouverture: ouverture(e.reglages.horaires as Horaires | undefined, e.reglages.fermetures as Fermeture[] | undefined, m) }, borne: { nom: b.nom },
        choix: { surPlace: r.surPlace, aEmporter: r.aEmporter }, suggestions: r.suggestions, inactiviteSecondes: r.inactiviteSecondes,
        ...(await this.carte.categoriesDans(tx, e.id, l)), langues: [e.langue, ...r.langues.filter((x) => x !== e.langue)],
        // « masques » : un plat indisponible n'est pas montré, il ne peut donc pas être commandé depuis la borne
        plats: pourClients(await this.carte.calculer(tx, e.id), "masques", l), formules: await this.formules.pourClients(tx, e.id),
      };
    });
  }

  /** Les plats que l'on commande le plus avec ceux du panier, parmi ce qui est disponible (A46-F2). Calcul pur sur les commandes des 90 derniers jours. */
  async suggestions(jeton: string, panier: string[], langue?: string) {
    return this.parBorne(jeton, async (tx, b, s) => {
      if (s.horsService) throw conflit("borne-en-panne", s.message?.trim() || PANNE);
      if (!(await this.lue(tx, b.compteId, b.etablissementId)).suggestions || !panier.length) return { plats: [] };
      const carte = await this.carte.calculer(tx, b.etablissementId), dispo = carte.filter((p) => p.commandable && p.etat === "en-vente");
      const depuis = new Date(Date.now() - HISTORIQUE_JOURS * 86400000);
      const ls = await tx.select({ commandeId: lignes.commandeId, platId: lignes.platId }).from(lignes).innerJoin(commandes, eq(commandes.id, lignes.commandeId))
        .where(and(eq(commandes.etablissementId, b.etablissementId), gte(commandes.ouverteLe, depuis), sql`${lignes.etat} <> 'annulee'`));
      const parCommande = new Map<string, string[]>();
      for (const l of ls) parCommande.set(l.commandeId, [...(parCommande.get(l.commandeId) ?? []), l.platId]);
      const ids = suggerer([...parCommande.values()], panier, dispo.map((p) => p.id));
      return { plats: pourClients(dispo.filter((p) => ids.includes(p.id)), "masques", langue).sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id)) };
    });
  }

  /**
   * Passe la commande d'un seul envoi : « sur place » ou « à emporter » (le canal, donc le prix et la TVA), les plats et les formules, vérifiés ensemble par le moteur commun.
   * Un plat devenu indisponible refuse toute la commande, qui n'est pas créée. Rend le numéro à retirer et le paiement à faire au terminal.
   */
  async commander(jeton: string, d: CommandeBorne) {
    if ((!d.lignes.length && !d.formules?.length) || d.lignes.length + (d.formules?.length ?? 0) > 60) throw invalide("panier-vide", "Votre commande est vide. Touchez un plat pour l'ajouter.");
    return this.parBorne(jeton, async (tx, b, s) => {
      if (s.horsService) throw conflit("borne-en-panne", s.message?.trim() || PANNE);
      const r = await this.lue(tx, b.compteId, b.etablissementId);
      if (d.lieu === "sur-place" ? !r.surPlace : !r.aEmporter) throw conflit("lieu-indisponible", d.lieu === "sur-place" ? "Cette borne ne propose pas de manger sur place. Choisissez « à emporter »." : "Cette borne ne propose pas la vente à emporter. Choisissez « sur place ».");
      await this.abandonnerDans(tx, b.etablissementId);
      const e = await etablissement(tx, b.etablissementId);
      const [c] = await tx.insert(commandes).values({ compteId: b.compteId, etablissementId: b.etablissementId, canal: d.lieu === "emporter" ? "emporter" : "comptoir", numero: await prochainNumero(tx, b.etablissementId) }).returning();
      for (const l of d.lignes) await this.moteur.ajouterDans(tx, c!, l, { origine: "client" });
      for (const f of d.formules ?? []) await this.moteur.ajouterFormuleDans(tx, c!, f, { origine: "client" });
      const ls = (await tx.select().from(lignes).where(eq(lignes.commandeId, c!.id))).filter((l) => l.etat !== "annulee" && !l.offert);
      const total = ls.reduce((a, l) => a + l.prixUnitaire * l.quantite, 0);
      if (total <= 0) throw conflit("total-nul", "Cette commande est à zéro : il n'y a rien à payer. Demandez au comptoir.");
      const { reference, secret } = await this.prestataire.creer({ montant: total, monnaie: e.monnaie, description: `${e.nom}, ${b.nom}, commande n° ${c!.numero}` });
      const [p] = await tx.insert(paiements).values({ compteId: b.compteId, commandeId: c!.id, montant: total, moyen: "borne", origine: "client", statut: "en-cours", reference, expireLe: new Date(c!.ouverteLe.getTime() + ATTENTE_PAIEMENT_MS) }).returning({ id: paiements.id });
      await tx.insert(borneCommandes).values({ commandeId: c!.id, compteId: b.compteId, etablissementId: b.etablissementId, appareilId: b.appareilId, lieu: d.lieu, paiementId: p!.id, langue: d.langue ?? null });
      return { commandeId: c!.id, numero: c!.numero, total, paiement: { paiementId: p!.id, secret, prestataire: this.prestataire.nom, terminal: "fixe" as const } };
    });
  }
  /** La commande d'une borne : verrouillée, avec son paiement. */
  private async deLaBorne(tx: Tx, b: Borne, commandeId: string) {
    const [x] = await tx.select({ bc: borneCommandes, c: commandes }).from(borneCommandes).innerJoin(commandes, eq(commandes.id, borneCommandes.commandeId)).where(and(eq(borneCommandes.commandeId, commandeId), eq(borneCommandes.appareilId, b.appareilId))).for("update");
    if (!x) throw introuvable("Cette commande");
    return x;
  }
  /**
   * Le terminal a répondu : on demande au prestataire si le paiement a réussi. Réussi, la commande part en cuisine (même bon, même écran cuisine),
   * son paiement entre dans l'addition, et le ticket avec le numéro est rendu, et mis en file d'impression sur les imprimantes de tickets (A46-F4, F8).
   */
  async confirmerPaiement(jeton: string, commandeId: string): Promise<{ statut: StatutPaiement; numero: number; ticket: string | null }> {
    return this.parBorne(jeton, async (tx, b) => {
      const { bc, c } = await this.deLaBorne(tx, b, commandeId);
      const [p] = await tx.select().from(paiements).where(eq(paiements.id, bc.paiementId!));
      if (!p) throw introuvable("Ce paiement");
      if (p.statut === "reussi") return { statut: "reussi" as const, numero: c.numero, ticket: await this.ticketDe(tx, c) };
      if (p.statut === "rembourse") return { statut: "rembourse" as const, numero: c.numero, ticket: null };
      // une commande abandonnée a son paiement marqué échoué ; le client a pu payer quand même : on le vérifie
      if (p.statut === "echoue" && !c.fermeeLe) return { statut: "echoue" as const, numero: c.numero, ticket: null };
      const statut = await this.prestataire.statut(p.reference!);
      if (statut === "en-cours") return { statut: p.statut === "echoue" ? "echoue" as const : statut, numero: c.numero, ticket: null };
      if (statut === "echoue") { if (p.statut !== "echoue") await tx.update(paiements).set({ statut: "echoue", expireLe: null }).where(eq(paiements.id, p.id)); return { statut, numero: c.numero, ticket: null }; }
      // payé après l'abandon de la commande : on ne la prépare pas, le client est remboursé
      if (c.fermeeLe) { await tx.update(paiements).set({ statut: "rembourse", expireLe: null }).where(eq(paiements.id, p.id)); return { statut: "rembourse" as const, numero: c.numero, ticket: null }; }
      const ids = (await tx.select({ id: lignes.id }).from(lignes).where(and(eq(lignes.commandeId, c.id), eq(lignes.etat, "a-envoyer")))).map((l) => l.id);
      await this.moteur.envoyerDans(tx, c, ids, null);
      await this.addition.encaisserDans(tx, c, { montant: p.montant, moyen: "borne", origine: "client", paiementId: p.id });
      const ticket = await this.ticketDe(tx, c);
      const imprimantes = await tx.select({ id: appareils.id }).from(appareils).where(and(eq(appareils.etablissementId, c.etablissementId), eq(appareils.usage, "tickets"), isNull(appareils.supprimeLe)));
      if (imprimantes.length) await tx.insert(impressions).values(imprimantes.map((i) => ({ compteId: c.compteId, appareilId: i.id, sorte: "ticket", contenu: ticket })));
      await this.evenements.publier(tx, c.compteId, "borne", "borne.commande.payee", { etablissementId: c.etablissementId, donnees: { commandeId: c.id, numero: c.numero, appareilId: b.appareilId, total: p.montant } });
      return { statut: "reussi" as const, numero: c.numero, ticket };
    });
  }
  private async ticketDe(tx: Tx, c: typeof commandes.$inferSelect): Promise<string> {
    const e = await etablissement(tx, c.etablissementId);
    const [bc] = await tx.select({ lieu: borneCommandes.lieu }).from(borneCommandes).where(eq(borneCommandes.commandeId, c.id));
    const ls = (await tx.select().from(lignes).where(eq(lignes.commandeId, c.id)).orderBy(lignes.creeLe)).filter((l) => l.etat !== "annulee");
    return ticketBorne({ restaurant: e.nom, numero: c.numero, lieu: bc?.lieu ?? "sur-place", lignes: ls.map((l) => ({ nom: l.nom, quantite: l.quantite, prix: l.prixUnitaire, options: l.options.map((o) => o.nom) })), total: ls.reduce((a, l) => a + l.prixUnitaire * l.quantite, 0), le: c.ouverteLe, fuseau: e.fuseau, monnaie: e.monnaie });
  }
  /** Le client renonce, ou la borne revient à l'accueil après une minute sans action : la commande non payée est abandonnée. Une commande payée ne s'annule pas ici. */
  async annuler(jeton: string, commandeId: string): Promise<void> {
    await this.parBorne(jeton, async (tx, b) => {
      const { c } = await this.deLaBorne(tx, b, commandeId);
      if (c.regleeLe) throw conflit("deja-payee", "Cette commande est payée. Pour la modifier ou la faire rembourser, voyez le comptoir.");
      if (c.fermeeLe) return;
      await tx.update(commandes).set({ fermeeLe: new Date() }).where(eq(commandes.id, c.id));
      await tx.update(paiements).set({ statut: "echoue", expireLe: null }).where(and(eq(paiements.commandeId, c.id), eq(paiements.statut, "en-cours")));
    });
  }
  /** En développement seulement : fait réussir ou échouer le paiement simulé, comme le ferait le terminal. */
  async simuler(jeton: string, commandeId: string, resultat: "reussi" | "echoue"): Promise<void> {
    const simule = this.prestataire as Prestataire & { decider?: (reference: string, resultat: "reussi" | "echoue") => void };
    if (this.prestataire.nom !== "simule" || !simule.decider) throw introuvable("Cette page");
    await this.parBorne(jeton, async (tx, b) => {
      const { bc } = await this.deLaBorne(tx, b, commandeId);
      const [p] = await tx.select({ reference: paiements.reference }).from(paiements).where(eq(paiements.id, bc.paiementId!));
      if (!p?.reference) throw introuvable("Ce paiement");
      simule.decider!(p.reference, resultat);
    });
  }

  // ---------- Côté restaurant
  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APP, droit, fn); }
  /** Ajoute une borne : un appareil de sorte « borne ». Son jeton n'est montré qu'ici ; l'adresse est celle que la borne ouvre. */
  async ajouter(ctx: Contexte, e: string, p: { nom: string }): Promise<{ id: string; jeton: string; adresse: string }> {
    if (!p.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à la borne, par exemple « Borne de l'entrée ».");
    try {
      return await this.dans(ctx, e, "borne.gerer", async (tx) => {
        // la sorte « borne » est ajoutée par la migration 024 ; le type de la table du Matériel ne la connaît pas
        const [a] = await tx.insert(appareils).values({ compteId: ctx.compteId, etablissementId: e, nom: p.nom.trim(), sorte: "borne" as unknown as "tablette", jeton: code() }).returning({ id: appareils.id, jeton: appareils.jeton });
        await tx.insert(bornes).values({ appareilId: a!.id, compteId: ctx.compteId, etablissementId: e });
        await noter(tx, ctx, "borne.ajoutee", { etablissementId: e, cible: p.nom.trim() });
        return { id: a!.id, jeton: a!.jeton, adresse: `${this.urlPublic}/borne/${a!.jeton}` };
      });
    } catch (err) { if (codePg(err) === "23505") throw conflit("nom-pris", "Un appareil porte déjà ce nom."); throw err; }
  }
  /** Les bornes, leur état de service, et si elles répondent (une borne qui ne s'est pas présentée depuis deux minutes est hors ligne). */
  async liste(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const bs = await tx.select({ a: appareils, b: bornes }).from(appareils).innerJoin(bornes, eq(bornes.appareilId, appareils.id)).where(and(eq(appareils.etablissementId, e), isNull(appareils.supprimeLe))).orderBy(appareils.nom);
      const cs = await tx.select({ appareilId: borneCommandes.appareilId, n: sql<number>`count(*)::int` }).from(borneCommandes).innerJoin(commandes, eq(commandes.id, borneCommandes.commandeId)).where(and(eq(borneCommandes.etablissementId, e), sql`${commandes.regleeLe} IS NOT NULL`, sql`${commandes.ouverteLe} > now() - interval '1 day'`)).groupBy(borneCommandes.appareilId);
      return bs.map(({ a, b }) => ({ id: a.id, nom: a.nom, adresse: `${this.urlPublic}/borne/${a.jeton}`, horsService: b.horsService, message: b.message, vuLe: a.vuLe,
        etat: !a.vuLe ? "jamais-connectee" as const : Date.now() - a.vuLe.getTime() > HORS_LIGNE_MS ? "hors-ligne" as const : "en-ligne" as const, commandesDuJour: cs.find((x) => x.appareilId === a.id)?.n ?? 0 }));
    });
  }
  /** Met une borne hors service (elle renvoie au comptoir) ou la remet en service. */
  async mettreHorsService(ctx: Contexte, e: string, appareilId: string, p: { horsService: boolean; message?: string }): Promise<void> {
    await this.dans(ctx, e, "borne.gerer", async (tx) => {
      const r = await tx.update(bornes).set({ horsService: p.horsService, message: p.horsService ? p.message?.trim().slice(0, 200) || null : null }).where(and(eq(bornes.appareilId, appareilId), eq(bornes.etablissementId, e))).returning({ id: bornes.appareilId });
      if (!r.length) throw introuvable("Cette borne");
      await noter(tx, ctx, p.horsService ? "borne.hors-service" : "borne.en-service", { etablissementId: e, cible: appareilId });
    });
  }
  async reglages(ctx: Contexte, e: string): Promise<ReglagesBorne> { return this.dans(ctx, e, null, (tx) => this.lue(tx, ctx.compteId, e)); }
  async regler(ctx: Contexte, e: string, m: Partial<ReglagesBorne>): Promise<ReglagesBorne> {
    const souci = verifierReglagesBorne(m);
    if (souci) throw invalide("reglages-invalides", souci);
    return this.dans(ctx, e, "borne.gerer", async (tx) => {
      const r = { ...(await this.lue(tx, ctx.compteId, e)), ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) } as ReglagesBorne;
      const suivant = verifierReglagesBorne(r);
      if (suivant) throw invalide("reglages-invalides", suivant);
      await tx.update(reglages).set({ borne: { ...r } }).where(eq(reglages.etablissementId, e));
      await noter(tx, ctx, "borne.reglee", { etablissementId: e, donnees: m as Record<string, unknown> });
      return r;
    });
  }
}
