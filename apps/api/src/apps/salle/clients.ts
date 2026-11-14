/**
 * Côté clients : Carte QR (A08), Commande à table (A09), Paiement à table (A10).
 * Le client n'a pas de compte : il arrive avec le jeton du code QR de sa table. Tout ce qu'il voit porte la marque du restaurant.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import { appsActives } from "../../socle/base/schema.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { ecrireMontant, type Fermeture, type Horaires, ouverture } from "@feedy/core";
import type { Carte } from "../carte/carte.js";
import type { Formules } from "../carte/formules.js";
import { pourClients } from "../carte/vue.js";
import type { Addition } from "./addition.js";
import type { Commandes, FormuleSaisie, LigneSaisie } from "./commandes.js";
import { additionDe, etablissement, prochainNumero } from "./outils.js";
import type { Prestataire } from "./prestataire.js";
import { appels, commandes, commandeTables, lignes, paiements } from "./schema.js";

const RESERVATION_MS = 5 * 60 * 1000;
/** Les étapes que voit le client, plus simples que celles de la cuisine. */
const ETAPE: Record<string, string> = { "a-valider": "en-attente", envoyee: "recue", "en-preparation": "en-preparation", prete: "prete", servie: "servie" };

interface Table { compteId: string; etablissementId: string; tableId: string; table: string }

export class Clients {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte, private readonly moteur: Commandes, private readonly addition: Addition, private readonly prestataire: Prestataire, private readonly messagerie: Messagerie, private readonly formules: Formules) {}

  private async moment(tx: Tx, etablissementId: string): Promise<{ date: string; jour: number; heure: string }> {
    const x = await tx.execute(sql`SELECT (now() AT TIME ZONE fuseau)::date::text AS date, extract(isodow FROM now() AT TIME ZONE fuseau)::int AS jour, to_char(now() AT TIME ZONE fuseau, 'HH24:MI') AS heure FROM etablissements WHERE id = ${etablissementId}::uuid`);
    return x.rows[0] as { date: string; jour: number; heure: string };
  }
  /** La table que désigne un jeton. Un jeton inconnu ne dit rien de plus. */
  private async table(jeton: string): Promise<Table> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, table_id, table_nom FROM table_du_jeton(${jeton})`));
    const t = r.rows[0] as { compte_id: string; etablissement_id: string; table_id: string; table_nom: string } | undefined;
    if (!t) throw introuvable("Cette table");
    return { compteId: t.compte_id, etablissementId: t.etablissement_id, tableId: t.table_id, table: t.table_nom };
  }
  private async dans<T>(jeton: string, app: { cle: string; nom: string }, fn: (tx: Tx, t: Table) => Promise<T>): Promise<T> {
    const t = await this.table(jeton);
    return this.base.pourCompte(t.compteId, async (tx) => { await exigerAppActive(tx, t.etablissementId, app.cle, app.nom); return fn(tx, t); });
  }
  /** La commande ouverte de la table. Quand la table est libérée, elle se ferme : les clients suivants ne voient pas l'ancienne (règle A09-R3). */
  private async ouverte(tx: Tx, t: Table, o: { creer?: boolean } = {}) {
    // la table porte une commande si elle en est la table principale, ou si elle a été jointe à un groupe
    const [jointe] = await tx.select().from(commandeTables).where(eq(commandeTables.tableId, t.tableId));
    const [c] = await tx.select().from(commandes).where(and(jointe ? eq(commandes.id, jointe.commandeId) : eq(commandes.tableId, t.tableId), isNull(commandes.fermeeLe))).for("update");
    if (c || !o.creer) return c;
    // Réglage du restaurant : le client peut-il ouvrir lui-même sa table, ou faut-il qu'un serveur l'ait ouverte ? (règle A09-R4 : commander suppose d'être sur place)
    const e = await etablissement(tx, t.etablissementId);
    if (e.reglages.clientOuvreLaTable === false) throw conflit("table-fermee", "Votre table n'est pas encore ouverte. Un serveur va venir vous voir.");
    const [n] = await tx.insert(commandes).values({ compteId: t.compteId, etablissementId: t.etablissementId, tableId: t.tableId, numero: await prochainNumero(tx, t.etablissementId) }).returning();
    await this.evenements.publier(tx, t.compteId, "plan-de-salle", "plan-de-salle.table.ouverte", { etablissementId: t.etablissementId, donnees: { tableId: t.tableId, table: t.table, commandeId: n!.id, parLeClient: true } });
    return n!;
  }

  /**
   * Envoie au client le reçu de son paiement, par e-mail. L'expéditeur affiché est le restaurant, pas Feedy.
   * L'adresse ne sert qu'à cet envoi : elle n'est pas gardée pour autre chose (aucun message sans accord, exigence G-51).
   */
  async envoyerRecu(jeton: string, paiementId: string, email: string): Promise<void> {
    const adresse = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse)) throw invalide("email-invalide", "Cette adresse e-mail n'est pas valide. Vérifiez-la.");
    await this.dans(jeton, { cle: "paiement-a-table", nom: "Le Paiement à table" }, async (tx, t) => {
      const [p] = await tx.select({ p: paiements, numero: commandes.numero }).from(paiements).innerJoin(commandes, eq(commandes.id, paiements.commandeId)).where(and(eq(paiements.id, paiementId), eq(commandes.tableId, t.tableId), eq(paiements.statut, "reussi")));
      if (!p) throw introuvable("Ce paiement");
      const e = await etablissement(tx, t.etablissementId);
      const quand = new Intl.DateTimeFormat("fr-FR", { timeZone: e.fuseau, dateStyle: "long", timeStyle: "short" }).format(p.p.creeLe);
      const lignes = [`Bonjour,`, ``, `Voici le reçu de votre paiement chez ${e.nom}.`, ``, `Table ${t.table}, commande n° ${p.numero}`, `Le ${quand}`, ``, `Votre part : ${ecrireMontant(p.p.montant)}`];
      if (p.p.pourboire) lignes.push(`Pourboire pour l'équipe : ${ecrireMontant(p.p.pourboire)}`, `Total payé : ${ecrireMontant(p.p.montant + p.p.pourboire)}`);
      lignes.push(``, `Ce reçu n'est pas une facture. Pour une note de frais, demandez une facture au restaurant.`, ``, `Merci de votre visite.`, e.nom, ...[e.adresse, [e.codePostal, e.ville].filter(Boolean).join(" ")].filter((x): x is string => !!x));
      await this.messagerie.ecrire(tx, { canal: "email", destinataire: adresse, expediteur: e.nom, sujet: `Votre reçu, ${e.nom}`, corps: lignes.join("\n"), modele: "recu", compteId: t.compteId });
    });
  }

  /** L'établissement et la table d'un jeton, pour le flux temps réel. */
  async tableDe(jeton: string): Promise<{ etablissementId: string; tableId: string; table: string }> {
    return this.dans(jeton, { cle: "carte-qr", nom: "La Carte QR" }, async (_tx, t) => ({ etablissementId: t.etablissementId, tableId: t.tableId, table: t.table }));
  }
  /** En développement seulement : fait réussir ou échouer un paiement simulé, comme le ferait le client chez le prestataire. */
  async simuler(jeton: string, paiementId: string, resultat: "reussi" | "echoue"): Promise<void> {
    const simule = this.prestataire as Prestataire & { decider?: (reference: string, resultat: "reussi" | "echoue") => void };
    if (this.prestataire.nom !== "simule" || !simule.decider) throw introuvable("Cette page");
    await this.dans(jeton, { cle: "paiement-a-table", nom: "Le Paiement à table" }, async (tx, t) => {
      const [p] = await tx.select({ reference: paiements.reference }).from(paiements).innerJoin(commandes, eq(commandes.id, paiements.commandeId)).where(and(eq(paiements.id, paiementId), eq(commandes.tableId, t.tableId)));
      if (!p?.reference) throw introuvable("Ce paiement");
      simule.decider!(p.reference, resultat);
    });
  }

  /** Ce que le client voit en scannant le code : le restaurant, sa table, la carte, et ce que le restaurant a choisi de montrer. */
  async carteDe(jeton: string, langue?: string) {
    return this.dans(jeton, { cle: "carte-qr", nom: "La Carte QR" }, async (tx, t) => {
      const e = await etablissement(tx, t.etablissementId);
      const actives = new Set((await tx.select({ app: appsActives.app }).from(appsActives).where(eq(appsActives.etablissementId, t.etablissementId))).map((a) => a.app));
      const r = e.reglages;
      return {
        restaurant: { nom: e.nom, teinte: e.teinteClients, logo: e.logo, langue: e.langue, monnaie: e.monnaie,
          // ouvert ou fermé d'après les horaires saisis ; null tant que le restaurant n'a pas saisi ses horaires
          ouverture: ouverture(r.horaires as Horaires | undefined, r.fermetures as Fermeture[] | undefined, await this.moment(tx, t.etablissementId)) },
        table: t.table,
        peut: { commander: actives.has("commande-a-table"), payer: actives.has("paiement-a-table") },
        montre: { tempsEstime: r.tempsEstime !== false, suiviParPlat: r.suiviParPlat !== false, pourboires: Array.isArray(r.pourboires) ? r.pourboires : [5, 10, 15], pourboireParDefaut: typeof r.pourboireParDefaut === "number" ? r.pourboireParDefaut : null },
        ...(await this.carte.categoriesDans(tx, t.etablissementId, langue)),
        plats: pourClients(await this.carte.calculer(tx, t.etablissementId), r.platsIndisponibles === "gris" ? "gris" : "masques", langue),
        // les menus et formules commandables, avec leurs étapes et leurs choix
        formules: await this.formules.pourClients(tx, t.etablissementId),
      };
    });
  }

  /** L'état de la table : le panier commun, ce qui est parti en cuisine, et l'addition. Tous les téléphones de la table voient la même chose. */
  async etat(jeton: string) {
    return this.dans(jeton, { cle: "carte-qr", nom: "La Carte QR" }, async (tx, t) => {
      const c = await this.ouverte(tx, t);
      if (!c) return { ouverte: false as const, panier: [], commande: [], addition: null };
      const e = await etablissement(tx, t.etablissementId);
      const a = await additionDe(tx, c.id);
      const vue = (l: (typeof a.lignes)[number]) => ({ id: l.id, platId: l.platId, nom: l.nom, quantite: l.quantite, prix: l.prixUnitaire * l.quantite, options: l.options.map((o) => o.nom), note: l.note, convive: l.convive, ...(l.formuleNom && { formule: l.formuleNom, formuleCommandee: l.formuleCommandeeId, etape: l.formuleEtape }) });
      return {
        ouverte: true as const, numero: c.numero,
        panier: a.lignes.filter((l) => l.etat === "a-envoyer" && l.origine === "client").map(vue),
        // le suivi plat par plat est un réglage du restaurant ; sans lui, le client ne voit que l'étape la moins avancée
        commande: a.lignes.filter((l) => l.etat in ETAPE).map((l) => ({ ...vue(l), etapeDuMenu: l.formuleEtape ?? undefined, etape: e.reglages.suiviParPlat === false ? undefined : ETAPE[l.etat], offert: l.offert })),
        etape: (["en-attente", "recue", "en-preparation", "prete", "servie"] as const).find((x) => a.lignes.some((l) => ETAPE[l.etat] === x)) ?? null,
        addition: { total: a.addition.total, remise: a.addition.remise, paye: a.addition.paye, reste: a.addition.reste, disponible: a.addition.disponible, reglee: a.addition.reglee, parConvive: a.addition.parConvive,
          paiements: a.paiements.filter((p) => p.statut === "reussi").map((p) => ({ montant: p.montant, pourboire: p.pourboire, convive: p.convive, origine: p.origine, le: p.creeLe })) },
      };
    });
  }

  /** Ajoute un plat au panier de la table. La première saisie ouvre la table. */
  async ajouter(jeton: string, l: LigneSaisie & { convive?: string }): Promise<string> {
    return this.dans(jeton, { cle: "commande-a-table", nom: "La Commande à table" }, async (tx, t) => {
      const c = (await this.ouverte(tx, t, { creer: true }))!;
      if (c.regleeLe) throw conflit("addition-reglee", "L'addition de cette table est réglée. Demandez à un serveur pour commander à nouveau.");
      const id = await this.moteur.ajouterDans(tx, c, l, { origine: "client", convive: l.convive });
      await this.evenements.publier(tx, t.compteId, "commande-a-table", "commande-a-table.panier.modifie", { etablissementId: t.etablissementId, donnees: { commandeId: c.id, tableId: t.tableId } });
      return id;
    });
  }
  /** Ajoute une formule au panier de la table : un plat choisi à chaque étape. La première saisie ouvre la table. */
  async ajouterFormule(jeton: string, s: FormuleSaisie & { convive?: string }): Promise<string[]> {
    return this.dans(jeton, { cle: "commande-a-table", nom: "La Commande à table" }, async (tx, t) => {
      const c = (await this.ouverte(tx, t, { creer: true }))!;
      if (c.regleeLe) throw conflit("addition-reglee", "L'addition de cette table est réglée. Demandez à un serveur pour commander à nouveau.");
      const ids = await this.moteur.ajouterFormuleDans(tx, c, s, { origine: "client", convive: s.convive });
      await this.evenements.publier(tx, t.compteId, "commande-a-table", "commande-a-table.panier.modifie", { etablissementId: t.etablissementId, donnees: { commandeId: c.id, tableId: t.tableId } });
      return ids;
    });
  }
  /** Retire un plat du panier. Une commande envoyée ne se modifie plus côté client : il faut appeler le serveur (règle A09-R2). */
  async retirer(jeton: string, ligneId: string): Promise<void> {
    await this.dans(jeton, { cle: "commande-a-table", nom: "La Commande à table" }, async (tx, t) => {
      const c = await this.ouverte(tx, t);
      if (!c) throw introuvable("Cette commande");
      // retirer un plat d'une formule retire toute la formule
      const [x] = await tx.select({ formule: lignes.formuleCommandeeId }).from(lignes).where(and(eq(lignes.id, ligneId), eq(lignes.commandeId, c.id)));
      const cible = x?.formule ? eq(lignes.formuleCommandeeId, x.formule) : eq(lignes.id, ligneId);
      const r = await tx.delete(lignes).where(and(cible, eq(lignes.commandeId, c.id), eq(lignes.etat, "a-envoyer"), eq(lignes.origine, "client"))).returning({ id: lignes.id });
      if (!r.length) throw conflit("deja-envoye", "Ce plat est déjà parti en cuisine. Appelez un serveur pour le modifier.");
      await this.evenements.publier(tx, t.compteId, "commande-a-table", "commande-a-table.panier.modifie", { etablissementId: t.etablissementId, donnees: { commandeId: c.id, tableId: t.tableId } });
    });
  }
  /**
   * Envoie le panier. Selon le réglage du restaurant (« commandeClient »), il part directement en cuisine,
   * ou attend qu'un serveur le valide. Un plat devenu indisponible entre-temps est signalé avant l'envoi.
   */
  async envoyer(jeton: string): Promise<{ etat: "envoyee" | "a-valider"; plats: number }> {
    return this.dans(jeton, { cle: "commande-a-table", nom: "La Commande à table" }, async (tx, t) => {
      const c = await this.ouverte(tx, t);
      const panier = c ? await tx.select().from(lignes).where(and(eq(lignes.commandeId, c.id), eq(lignes.etat, "a-envoyer"), eq(lignes.origine, "client"))) : [];
      if (!c || !panier.length) throw conflit("panier-vide", "Votre commande est vide. Ajoutez un plat depuis la carte.");
      const carte = await this.carte.calculer(tx, t.etablissementId);
      const perdus = panier.filter((l) => !carte.find((p) => p.id === l.platId)?.commandable);
      if (perdus.length) throw conflit("plats-indisponibles", `${perdus.map((l) => l.nom).join(", ")} ${perdus.length > 1 ? "ne sont plus disponibles" : "n'est plus disponible"}. Retirez-${perdus.length > 1 ? "les" : "le"} pour envoyer le reste.`, { lignes: perdus.map((l) => l.id) });
      const e = await etablissement(tx, t.etablissementId);
      const ids = panier.map((l) => l.id);
      if (e.reglages.commandeClient === "validation") {
        await tx.update(lignes).set({ etat: "a-valider" }).where(and(eq(lignes.commandeId, c.id), inArray(lignes.id, ids)));
        await this.evenements.publier(tx, t.compteId, "commande-a-table", "commande-a-table.commande.a-valider", { etablissementId: t.etablissementId, donnees: { commandeId: c.id, table: t.table, plats: panier.map((l) => `${l.quantite} ${l.nom}`) } });
        return { etat: "a-valider" as const, plats: panier.length };
      }
      await this.moteur.envoyerDans(tx, c, ids, null);
      return { etat: "envoyee" as const, plats: panier.length };
    });
  }

  /** Appeler un serveur, demander l'addition, ou répondre à « Tout se passe bien ? ». */
  async appeler(jeton: string, sorte: "serveur" | "addition" | "retour", message?: string): Promise<void> {
    await this.dans(jeton, sorte === "addition" ? { cle: "paiement-a-table", nom: "Le Paiement à table" } : { cle: "commande-a-table", nom: "La Commande à table" }, async (tx, t) => {
      const c = await this.ouverte(tx, t);
      if (!c) throw conflit("table-fermee", "Cette table n'est pas ouverte. Un serveur va venir vous voir.");
      await tx.insert(appels).values({ compteId: t.compteId, commandeId: c.id, sorte, message: message?.trim().slice(0, 300) || null });
      if (sorte === "addition") {
        await tx.update(commandes).set({ additionDemandeeLe: new Date() }).where(eq(commandes.id, c.id));
        await this.evenements.publier(tx, t.compteId, "paiement-a-table", "paiement-a-table.addition.demandee", { etablissementId: t.etablissementId, donnees: { commandeId: c.id, table: t.table } });
      } else
        await this.evenements.publier(tx, t.compteId, "commande-a-table", sorte === "serveur" ? "commande-a-table.appel" : "commande-a-table.retour", { etablissementId: t.etablissementId, donnees: { commandeId: c.id, table: t.table, message: message?.trim() || null } });
    });
  }

  /**
   * Commence un paiement. La part est réservée cinq minutes : deux personnes ne peuvent pas payer deux fois la même (règle A10-R2).
   * Quelle que soit la façon de payer (tout, mes plats, une part, un montant), c'est un montant que le client envoie ; le serveur vérifie qu'il ne dépasse pas ce qui reste.
   */
  async commencerPaiement(jeton: string, p: { montant: number; pourboire?: number; convive?: string }): Promise<{ paiementId: string; secret: string; prestataire: string }> {
    if (!Number.isSafeInteger(p.montant) || p.montant <= 0) throw invalide("montant-invalide", "Indiquez un montant à payer.");
    if (p.pourboire !== undefined && (!Number.isSafeInteger(p.pourboire) || p.pourboire < 0)) throw invalide("pourboire-invalide", "Le pourboire doit être un montant positif.");
    return this.dans(jeton, { cle: "paiement-a-table", nom: "Le Paiement à table" }, async (tx, t) => {
      const c = await this.ouverte(tx, t);
      if (!c) throw conflit("table-fermee", "Il n'y a pas d'addition ouverte à cette table.");
      const a = (await additionDe(tx, c.id)).addition;
      if (a.reste === 0) throw conflit("addition-reglee", "Cette addition est déjà réglée. Merci.");
      if (p.montant > a.disponible) throw conflit("montant-trop-eleve", a.reserve > 0 ? "Quelqu'un à votre table est en train de payer. Il reste moins que ce montant : réessayez dans un instant." : "Ce montant dépasse ce qu'il reste à payer.", { disponible: a.disponible });
      const e = await etablissement(tx, t.etablissementId);
      const { reference, secret } = await this.prestataire.creer({ montant: p.montant + (p.pourboire ?? 0), monnaie: e.monnaie, description: `${e.nom}, table ${t.table}` });
      const [x] = await tx.insert(paiements).values({ compteId: t.compteId, commandeId: c.id, montant: p.montant, pourboire: p.pourboire ?? 0, moyen: "en-ligne", origine: "client", convive: p.convive?.trim() || null, statut: "en-cours", reference, expireLe: new Date(Date.now() + RESERVATION_MS) }).returning({ id: paiements.id });
      return { paiementId: x!.id, secret, prestataire: this.prestataire.nom };
    });
  }
  /** Le client revient du prestataire : on lui demande si le paiement a réussi. Un paiement refusé ne change rien à l'addition (règle A10-R4). */
  async confirmerPaiement(jeton: string, paiementId: string): Promise<{ statut: "reussi" | "echoue" | "en-cours"; reste: number; reglee: boolean }> {
    return this.dans(jeton, { cle: "paiement-a-table", nom: "Le Paiement à table" }, async (tx, t) => {
      const c = await this.ouverte(tx, t);
      const [p] = c ? await tx.select().from(paiements).where(and(eq(paiements.id, paiementId), eq(paiements.commandeId, c.id))) : [];
      if (!c || !p) throw introuvable("Ce paiement");
      const reste = async () => (await additionDe(tx, c.id)).addition;
      if (p.statut !== "en-cours") { const a = await reste(); return { statut: p.statut === "reussi" ? "reussi" as const : "echoue" as const, reste: a.reste, reglee: a.reglee }; }
      const statut = await this.prestataire.statut(p.reference!);
      if (statut === "en-cours") { const a = await reste(); return { statut, reste: a.reste, reglee: a.reglee }; }
      if (statut === "echoue") { await tx.update(paiements).set({ statut: "echoue", expireLe: null }).where(eq(paiements.id, paiementId)); const a = await reste(); return { statut, reste: a.reste, reglee: a.reglee }; }
      return { statut, ...(await this.addition.encaisserDans(tx, c, { montant: p.montant, pourboire: p.pourboire, moyen: "en-ligne", origine: "client", convive: p.convive ?? undefined, paiementId })) };
    });
  }
}
