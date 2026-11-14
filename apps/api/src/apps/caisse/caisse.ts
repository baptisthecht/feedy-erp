/**
 * La Caisse (A05) : sessions, encaissement par l'Addition, vente au comptoir, tickets sans trou et inaltérables, annulation, remboursement, duplicata, rapports X et Z.
 * LA CAISSE N'EST PAS CERTIFIÉE : voir fiscal.ts. Chaque réponse porte `conformite`.
 */
import { ecrireMontant } from "@feedy/core";
import { and, asc, desc, eq, gt, inArray, isNull, lte, sql } from "drizzle-orm";
import { bigint, date, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Addition } from "../salle/addition.js";
import { estDue } from "../salle/calcul.js";
import type { Commandes, LigneSaisie } from "../salle/commandes.js";
import { additionDe, commandeOuverte, dans, etablissement, prochainNumero } from "../salle/outils.js";
import { commandes, paiements } from "../salle/schema.js";
import { controlerChaine, conserverJusqua, ecartDeCaisse, empreinteTicket, especesAttendues, inverserPaiements, inverserTva, type LigneTicket, type LigneTva, MOYENS, type PaiementDemande, type PaiementVerifie, plafondTitres, rapport, type Rapport, texteRapport, texteTicket, tvaDuMontant, verifierPaiements } from "./calcul.js";
import { AucunModuleFiscal, type Certification, CONFORMITE, type ModuleFiscal } from "./fiscal.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const reglagesT = pgTable("caisse_reglages", { compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").primaryKey(), reglages: jsonb("reglages").$type<Partial<ReglagesCaisse>>().notNull() });
const compteurs = pgTable("caisse_compteurs", { compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), suite: text("suite").notNull(), dernier: integer("dernier").notNull() });
const sessions = pgTable("caisse_sessions", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), poste: text("poste"), membreId: uuid("membre_id"), fond: integer("fond").notNull(),
  ouverteLe: le("ouverte_le").notNull().defaultNow(), fermeeLe: le("fermee_le"), fermeePar: uuid("fermee_par"), compteEspeces: integer("compte_especes"), attendu: integer("attendu"), ecart: integer("ecart"), note: text("note"),
});
const tickets = pgTable("caisse_tickets", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), numero: integer("numero").notNull(),
  sorte: text("sorte").$type<"vente" | "annulation" | "remboursement">().notNull(), sessionId: uuid("session_id"), commandeId: uuid("commande_id"), corrige: uuid("corrige"),
  lignes: jsonb("lignes").$type<LigneTicket[]>().notNull(), remise: integer("remise").notNull().default(0), tva: jsonb("tva").$type<LigneTva[]>().notNull(), total: integer("total").notNull(), pourboire: integer("pourboire").notNull().default(0),
  paiements: jsonb("paiements").$type<PaiementVerifie[]>().notNull(), paiementIds: uuid("paiement_ids").array().notNull(), certification: jsonb("certification").$type<Certification>().notNull(),
  precedente: text("precedente").notNull(), empreinte: text("empreinte").notNull(), raison: text("raison"), conserverJusquAu: date("conserver_jusqu_au").notNull(), emisLe: le("emis_le").notNull(), par: uuid("par"),
});
const duplicatas = pgTable("caisse_duplicatas", { id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: uuid("compte_id").notNull(), ticketId: uuid("ticket_id").notNull(), rang: integer("rang").notNull(), le: le("le").notNull(), par: uuid("par") });
const mouvements = pgTable("caisse_mouvements", { id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), sessionId: uuid("session_id").notNull(), sorte: text("sorte").$type<"apport" | "retrait">().notNull(), montant: integer("montant").notNull(), raison: text("raison").notNull(), le: le("le").notNull(), par: uuid("par") });
const clotures = pgTable("caisse_clotures", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), numero: integer("numero").notNull(), journee: date("journee").notNull(),
  premierTicket: integer("premier_ticket"), dernierTicket: integer("dernier_ticket").notNull(), rapport: jsonb("rapport").$type<Rapport>().notNull(), cumul: bigint("cumul", { mode: "number" }).notNull(),
  certification: jsonb("certification").$type<Certification>().notNull(), precedente: text("precedente").notNull(), empreinte: text("empreinte").notNull(), creeLe: le("cree_le").notNull(), par: uuid("par"),
});

const APP = { cle: "caisse", nom: "La Caisse" };
export interface ReglagesCaisse { moyens: string[]; fondDeCaisse: number; heureCloture: string; entete: string; pied: string }
const PAR_DEFAUT: ReglagesCaisse = { moyens: [...MOYENS], fondDeCaisse: 0, heureCloture: "04:00", entete: "", pied: "" };
type Ticket = typeof tickets.$inferSelect;
type Session = typeof sessions.$inferSelect;
const uneSeule = <T>(l: T[]): T | undefined => l[0];

export class Caisse {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly commandes: Commandes, private readonly addition: Addition, private readonly fiscal: ModuleFiscal = new AucunModuleFiscal()) {}

  // ---------- Réglages
  private async reglagesDe(tx: Tx, e: string): Promise<ReglagesCaisse> {
    const [r] = await tx.select().from(reglagesT).where(eq(reglagesT.etablissementId, e));
    return { ...PAR_DEFAUT, ...(r?.reglages ?? {}) };
  }
  async reglages(ctx: Contexte, e: string) { return dans(this.base, ctx, e, APP, "caisse.voir", async (tx) => ({ ...(await this.reglagesDe(tx, e)), conformite: CONFORMITE })); }
  /** Les moyens de paiement acceptés, le fond de caisse, l'heure de clôture, les textes du ticket. */
  async regler(ctx: Contexte, e: string, r: Partial<ReglagesCaisse>) {
    if (r.moyens && (!r.moyens.length || r.moyens.some((m) => !(MOYENS as readonly string[]).includes(m)))) throw invalide("moyens-invalides", "Choisissez au moins un moyen parmi carte, espèces et titres-restaurant.");
    if (r.fondDeCaisse !== undefined && (!Number.isSafeInteger(r.fondDeCaisse) || r.fondDeCaisse < 0)) throw invalide("fond-invalide", "Le fond de caisse est un montant positif, en centimes.");
    if (r.heureCloture !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.heureCloture)) throw invalide("heure-invalide", "Indiquez l'heure de clôture sous la forme 04:00.");
    return dans(this.base, ctx, e, APP, "caisse.regler", async (tx) => {
      const nouveau = { ...(await this.reglagesDe(tx, e)), ...r };
      await tx.insert(reglagesT).values({ compteId: ctx.compteId, etablissementId: e, reglages: nouveau }).onConflictDoUpdate({ target: reglagesT.etablissementId, set: { reglages: nouveau } });
      await noter(tx, ctx, "caisse.reglages", { etablissementId: e, donnees: { ...r } });
      return { ...nouveau, conformite: CONFORMITE };
    });
  }

  // ---------- Sessions de caisse
  /** Ouvre une session avec un fond de caisse, pour une personne ou pour un poste. Une seule session ouverte par personne, et par poste. */
  async ouvrirSession(ctx: Contexte, e: string, o: { fond?: number; poste?: string } = {}) {
    if (o.fond !== undefined && (!Number.isSafeInteger(o.fond) || o.fond < 0)) throw invalide("fond-invalide", "Indiquez le fond de caisse, en centimes.");
    try {
      return await dans(this.base, ctx, e, APP, "caisse.sessions", async (tx) => {
        const fond = o.fond ?? (await this.reglagesDe(tx, e)).fondDeCaisse;
        const [s] = await tx.insert(sessions).values({ compteId: ctx.compteId, etablissementId: e, poste: o.poste?.trim() || null, membreId: ctx.membreId ?? null, fond }).returning();
        await noter(tx, ctx, "caisse.session.ouverte", { etablissementId: e, cible: s!.id, donnees: { fond, poste: s!.poste } });
        await this.evenements.publier(tx, ctx.compteId, "caisse", "caisse.session.ouverte", { etablissementId: e, donnees: { sessionId: s!.id, fond, poste: s!.poste } });
        return { ...s!, conformite: CONFORMITE };
      });
    } catch (err) {
      if (codePg(err) === "23505") throw conflit("session-deja-ouverte", o.poste?.trim() ? `Le poste « ${o.poste.trim()} » a déjà une session ouverte. Fermez-la d'abord.` : "Vous avez déjà une session ouverte. Fermez-la d'abord.");
      throw err;
    }
  }
  private async sessionOuverte(tx: Tx, ctx: Contexte, e: string, sessionId?: string): Promise<Session> {
    const [s] = sessionId ? await tx.select().from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.etablissementId, e)))
      : ctx.membreId ? await tx.select().from(sessions).where(and(eq(sessions.etablissementId, e), eq(sessions.membreId, ctx.membreId), isNull(sessions.fermeeLe))).orderBy(desc(sql`(${sessions.poste} IS NULL)`), desc(sessions.ouverteLe)).limit(1) : [];
    if (!s || s.fermeeLe) throw conflit("aucune-session", "Ouvrez d'abord une session de caisse, avec le fond de caisse, pour encaisser.");
    return s;
  }
  private async etatSession(tx: Tx, s: Session) {
    const ts = await tx.select().from(tickets).where(eq(tickets.sessionId, s.id)), ms = await tx.select().from(mouvements).where(eq(mouvements.sessionId, s.id));
    return { ...s, tickets: ts.length, especesAttendues: especesAttendues({ fond: s.fond, tickets: ts, mouvements: ms }) };
  }
  /** La session ouverte de la personne, avec les espèces que son tiroir doit contenir en ce moment. */
  async sessionEnCours(ctx: Contexte, e: string, sessionId?: string) {
    return dans(this.base, ctx, e, APP, "caisse.encaisser", async (tx) => ({ ...(await this.etatSession(tx, await this.sessionOuverte(tx, ctx, e, sessionId))), conformite: CONFORMITE }));
  }
  async sessions(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "caisse.voir", async (tx) => ({ sessions: await tx.select().from(sessions).where(eq(sessions.etablissementId, e)).orderBy(desc(sessions.ouverteLe)), conformite: CONFORMITE }));
  }
  /**
   * Ferme une session en comptant le tiroir (A05-F8). L'écart (compté moins attendu) est rendu, publié et noté au journal, avec la note de la personne.
   * Une session fermée ne se rouvre pas.
   */
  async fermerSession(ctx: Contexte, e: string, sessionId: string | undefined, o: { compte: number; note?: string }) {
    return dans(this.base, ctx, e, APP, "caisse.sessions", async (tx) => {
      const s = await this.sessionOuverte(tx, ctx, e, sessionId), etat = await this.etatSession(tx, s);
      const ecart = ecartDeCaisse(etat.especesAttendues, o.compte), note = o.note?.trim() || null;
      const [f] = await tx.update(sessions).set({ fermeeLe: new Date(), fermeePar: ctx.membreId ?? null, compteEspeces: ecart.compte, attendu: ecart.attendu, ecart: ecart.ecart, note }).where(and(eq(sessions.id, s.id), isNull(sessions.fermeeLe))).returning();
      if (!f) throw conflit("session-fermee", "Cette session est déjà fermée.");
      await noter(tx, ctx, "caisse.session.fermee", { etablissementId: e, cible: s.id, donnees: { attendu: ecart.attendu, compte: ecart.compte, ecart: ecart.ecart, note } });
      if (ecart.ecart !== 0) await noter(tx, ctx, "caisse.ecart", { etablissementId: e, cible: s.id, donnees: { ecart: ecart.ecart, note } });
      await this.evenements.publier(tx, ctx.compteId, "caisse", "caisse.session.fermee", { etablissementId: e, donnees: { sessionId: s.id, ecart: ecart.ecart, attendu: ecart.attendu, compte: ecart.compte } });
      return { ...f, ...ecart, conformite: CONFORMITE };
    });
  }

  // ---------- Tickets
  private async numeroSuivant(tx: Tx, compteId: string, e: string, suite: "ticket" | "z"): Promise<number> {
    const r = await tx.execute(sql`INSERT INTO caisse_compteurs (compte_id, etablissement_id, suite, dernier) VALUES (${compteId}::uuid, ${e}::uuid, ${suite}, 1)
      ON CONFLICT (etablissement_id, suite) DO UPDATE SET dernier = caisse_compteurs.dernier + 1 RETURNING dernier`);
    return (r.rows[0] as { dernier: number }).dernier;
  }
  /** Émet un ticket : numéro sans trou (compteur verrouillé), chaîne d'empreintes, signature du module fiscal, durée d'archivage. Rien ne le modifie ensuite. */
  private async emettre(tx: Tx, ctx: Contexte, e: string, etab: { pays: string }, d: Omit<typeof tickets.$inferInsert, "id" | "compteId" | "etablissementId" | "numero" | "precedente" | "empreinte" | "certification" | "conserverJusquAu" | "emisLe" | "par">): Promise<Ticket> {
    const numero = await this.numeroSuivant(tx, ctx.compteId, e, "ticket"), emisLe = new Date();
    const [avant] = await tx.select({ empreinte: tickets.empreinte }).from(tickets).where(eq(tickets.etablissementId, e)).orderBy(desc(tickets.numero)).limit(1);
    const precedente = avant?.empreinte ?? "", empreinte = empreinteTicket(precedente, { numero, sorte: d.sorte, total: d.total, pourboire: d.pourboire ?? 0, emisLe, paiements: d.paiements, tva: d.tva });
    const certification = await this.fiscal.signerTicket({ sorte: d.sorte, numero, total: d.total, empreinte, pays: etab.pays, emisLe });
    const [t] = await tx.insert(tickets).values({ ...d, compteId: ctx.compteId, etablissementId: e, numero, precedente, empreinte, certification, conserverJusquAu: conserverJusqua(emisLe, etab.pays), emisLe, par: ctx.membreId ?? null }).returning();
    return t!;
  }
  private async presenter(tx: Tx, e: string, t: Ticket, duplicata?: number) {
    const etab = await etablissement(tx, e), r = await this.reglagesDe(tx, e);
    const [origine] = t.corrige ? await tx.select({ numero: tickets.numero }).from(tickets).where(eq(tickets.id, t.corrige)) : [];
    const [dup] = await tx.select({ n: sql<number>`count(*)::int` }).from(duplicatas).where(eq(duplicatas.ticketId, t.id));
    const texte = texteTicket({ numero: t.numero, sorte: t.sorte, emisLe: t.emisLe, lignes: t.lignes, remise: t.remise, tva: t.tva, total: t.total, paiements: t.paiements, corrige: origine?.numero ?? null, raison: t.raison, certifie: t.certification.certifie,
      vendeur: { nom: etab.nom, adresse: etab.adresse, codePostal: etab.codePostal, ville: etab.ville, numeroTva: etab.numeroEntreprise } }, { fuseau: etab.fuseau, entete: r.entete, pied: r.pied, duplicata });
    return { ...t, corrigeNumero: origine?.numero ?? null, duplicatas: dup?.n ?? 0, duplicata: duplicata ?? null, texte, conformite: CONFORMITE };
  }

  /** Paie une commande (table ou comptoir) avec un ou plusieurs moyens, par l'encaissement de l'Addition, et émet le ticket. */
  private async payer(tx: Tx, ctx: Contexte, e: string, c: typeof commandes.$inferSelect, s: Session, demandes: PaiementDemande[]) {
    const etab = await etablissement(tx, e), avant = await additionDe(tx, c.id);
    const verifies = verifierPaiements(demandes, { reste: avant.addition.disponible, acceptes: (await this.reglagesDe(tx, e)).moyens, plafondTitres: plafondTitres(etab.pays) });
    const dejaLa = new Set(avant.paiements.map((p) => p.id));
    let reglee = false;
    for (const p of verifies) reglee = (await this.addition.encaisserDans(tx, c, { montant: p.montant, pourboire: p.pourboire, moyen: p.moyen, origine: "serveur", par: ctx.membreId })).reglee;
    const apres = await additionDe(tx, c.id), total = verifies.reduce((a, p) => a + p.montant, 0);
    if (reglee && !c.tableId && c.canal === "comptoir") await tx.update(commandes).set({ fermeeLe: new Date() }).where(eq(commandes.id, c.id));
    const t = await this.emettre(tx, ctx, e, etab, {
      sorte: "vente", sessionId: s.id, commandeId: c.id, corrige: null, lignes: avant.lignes.filter(estDue).map((l) => ({ libelle: l.nom, quantite: l.quantite, prixUnitaire: l.prixUnitaire, taux: l.tauxTva })),
      remise: avant.addition.remise, tva: tvaDuMontant(avant.addition.tva, total), total, pourboire: verifies.reduce((a, p) => a + p.pourboire, 0), paiements: verifies, paiementIds: apres.paiements.filter((p) => !dejaLa.has(p.id)).map((p) => p.id), raison: null });
    await noter(tx, ctx, "caisse.ticket.emis", { etablissementId: e, cible: String(t.numero), donnees: { commandeId: c.id, total, moyens: verifies.map((p) => p.moyen), certifie: false } });
    await this.evenements.publier(tx, ctx.compteId, "caisse", "caisse.ticket.emis", { etablissementId: e, donnees: { ticketId: t.id, numero: t.numero, commandeId: c.id, total, reglee } });
    return { ticket: await this.presenter(tx, e, t), reste: apres.addition.reste, reglee };
  }
  /** Encaisse une commande. Chaque encaissement donne son propre ticket (un paiement mixte, ou une part de l'addition, est un seul ticket). */
  async encaisser(ctx: Contexte, e: string, commandeId: string, o: { paiements: PaiementDemande[]; sessionId?: string }) {
    return dans(this.base, ctx, e, APP, "caisse.encaisser", async (tx) => {
      const s = await this.sessionOuverte(tx, ctx, e, o.sessionId), c = await commandeOuverte(tx, e, commandeId);
      return { ...(await this.payer(tx, ctx, e, c, s, o.paiements)), conformite: CONFORMITE };
    });
  }
  /**
   * Vente au comptoir, sans table (A05-F2) : une commande de canal « comptoir » faite par le moteur de commande (plats en vente, TVA recopiée), envoyée en cuisine, puis payée si les paiements sont donnés.
   * À emporter, c'est le canal « emporter » du moteur (prix et TVA de l'emporté, règle A05-R4).
   */
  async comptoir(ctx: Contexte, e: string, o: { lignes: LigneSaisie[]; lieu?: "sur-place" | "emporter"; paiements?: PaiementDemande[]; sessionId?: string }) {
    if (!o.lignes.length) throw invalide("commande-vide", "Ajoutez au moins un plat à la vente.");
    return dans(this.base, ctx, e, APP, "caisse.encaisser", async (tx) => {
      const s = o.paiements?.length ? await this.sessionOuverte(tx, ctx, e, o.sessionId) : null;
      const canal = o.lieu === "emporter" ? "emporter" : "comptoir";
      const [c] = await tx.insert(commandes).values({ compteId: ctx.compteId, etablissementId: e, canal, numero: await prochainNumero(tx, e), couverts: 1, serveurId: ctx.membreId ?? null }).returning();
      const ids: string[] = [];
      for (const l of o.lignes) ids.push(await this.commandes.ajouterDans(tx, c!, l, { origine: "serveur", auteurId: ctx.membreId }));
      await this.commandes.envoyerDans(tx, c!, ids, ctx.membreId ?? null);
      const paye = s ? await this.payer(tx, ctx, e, c!, s, o.paiements!) : null;
      return { commandeId: c!.id, numero: c!.numero, canal, addition: (await additionDe(tx, c!.id)).addition, ...(paye ?? {}), conformite: CONFORMITE };
    });
  }

  async tickets(ctx: Contexte, e: string, o: { limite?: number } = {}) {
    return dans(this.base, ctx, e, APP, "caisse.voir", async (tx) => ({
      tickets: (await tx.select({ id: tickets.id, numero: tickets.numero, sorte: tickets.sorte, total: tickets.total, pourboire: tickets.pourboire, corrige: tickets.corrige, emisLe: tickets.emisLe, certifie: sql<boolean>`(${tickets.certification}->>'certifie')::boolean` })
        .from(tickets).where(eq(tickets.etablissementId, e)).orderBy(desc(tickets.numero)).limit(Math.min(Math.max(o.limite ?? 100, 1), 500))), conformite: CONFORMITE }));
  }
  private async ticketDe(tx: Tx, e: string, id: string): Promise<Ticket> {
    const [t] = await tx.select().from(tickets).where(and(eq(tickets.id, id), eq(tickets.etablissementId, e)));
    if (!t) throw introuvable("Ce ticket");
    return t;
  }
  async ticket(ctx: Contexte, e: string, id: string) { return dans(this.base, ctx, e, APP, "caisse.voir", async (tx) => this.presenter(tx, e, await this.ticketDe(tx, e, id))); }

  /**
   * Annule un ticket de vente par un ticket d'annulation, son écriture inverse (A05-R2). Le ticket d'origine reste. Les paiements de l'Addition sont marqués remboursés et l'addition se rouvre.
   * Refusé si le ticket est déjà annulé ou déjà remboursé en partie : on rembourse alors le reste.
   */
  async annuler(ctx: Contexte, e: string, ticketId: string, raison: string) {
    if (!raison?.trim()) throw invalide("raison-manquante", "Indiquez pourquoi ce ticket est annulé : la raison figure sur le ticket d'annulation.");
    return dans(this.base, ctx, e, APP, "caisse.annuler", async (tx) => {
      const s = await this.sessionOuverte(tx, ctx, e), t = await this.ticketDe(tx, e, ticketId);
      if (t.sorte !== "vente") throw conflit("ticket-non-annulable", "Seul un ticket de vente s'annule. Une annulation ou un remboursement reste dans les écritures.");
      const [deja] = await tx.select({ numero: tickets.numero, sorte: tickets.sorte }).from(tickets).where(eq(tickets.corrige, ticketId)).limit(1);
      if (deja) throw conflit("deja-corrige", deja.sorte === "annulation" ? `Ce ticket est déjà annulé par le ticket n° ${deja.numero}.` : `Ce ticket a déjà un remboursement (ticket n° ${deja.numero}) : remboursez le reste au lieu de l'annuler.`, { numero: deja.numero });
      if (t.commandeId) {
        await commandeOuverte(tx, e, t.commandeId, { fermeeAcceptee: true });
        if (t.paiementIds.length) await tx.update(paiements).set({ statut: "rembourse" }).where(inArray(paiements.id, t.paiementIds));
        await tx.update(commandes).set({ regleeLe: null, fermeeLe: null }).where(eq(commandes.id, t.commandeId));
      }
      const etab = await etablissement(tx, e);
      const a = await this.emettre(tx, ctx, e, etab, { sorte: "annulation", sessionId: s.id, commandeId: t.commandeId, corrige: t.id, lignes: t.lignes, remise: t.remise, tva: inverserTva(t.tva), total: -t.total, pourboire: -t.pourboire, paiements: inverserPaiements(t.paiements), paiementIds: [], raison: raison.trim() });
      await noter(tx, ctx, "caisse.ticket.annule", { etablissementId: e, cible: String(t.numero), donnees: { annulation: a.numero, raison: raison.trim(), total: t.total } });
      await this.evenements.publier(tx, ctx.compteId, "caisse", "caisse.ticket.annule", { etablissementId: e, donnees: { ticketId: t.id, numero: t.numero, annulation: a.numero, total: t.total } });
      return this.presenter(tx, e, a);
    });
  }
  /** Rembourse une partie d'un ticket de vente, par le moyen qui a servi à payer (on ne rembourse pas en espèces ce qui a été payé par carte). L'addition ne bouge pas : c'est un geste après la vente. */
  async rembourser(ctx: Contexte, e: string, ticketId: string, o: { montant: number; moyen: string; raison: string }) {
    if (!o.raison?.trim()) throw invalide("raison-manquante", "Indiquez la raison du remboursement : elle figure sur le ticket.");
    if (!Number.isSafeInteger(o.montant) || o.montant <= 0) throw invalide("montant-invalide", "Indiquez le montant à rembourser, en centimes.");
    return dans(this.base, ctx, e, APP, "caisse.annuler", async (tx) => {
      const s = await this.sessionOuverte(tx, ctx, e), t = await this.ticketDe(tx, e, ticketId);
      if (t.sorte !== "vente") throw conflit("ticket-non-remboursable", "Seul un ticket de vente se rembourse.");
      const corrections = await tx.select().from(tickets).where(eq(tickets.corrige, ticketId));
      if (corrections.some((x) => x.sorte === "annulation")) throw conflit("deja-corrige", "Ce ticket est déjà annulé.");
      const paye = t.paiements.filter((p) => p.moyen === o.moyen).reduce((a, p) => a + p.montant, 0), rendu = -corrections.flatMap((x) => x.paiements).filter((p) => p.moyen === o.moyen).reduce((a, p) => a + p.montant, 0);
      if (!paye) throw conflit("moyen-non-utilise", "Ce ticket n'a pas été payé avec ce moyen : remboursez par le moyen du paiement d'origine.", { moyen: o.moyen });
      if (o.montant > paye - rendu) throw conflit("remboursement-trop-eleve", `Ce moyen ne permet plus de rembourser que ${ecrireMontant(paye - rendu)} sur ce ticket.`, { remboursable: paye - rendu });
      const etab = await etablissement(tx, e);
      const r = await this.emettre(tx, ctx, e, etab, { sorte: "remboursement", sessionId: s.id, commandeId: t.commandeId, corrige: t.id, lignes: [], remise: 0, tva: tvaDuMontant(t.tva, -o.montant),
        total: -o.montant, pourboire: 0, paiements: [{ moyen: o.moyen as PaiementVerifie["moyen"], montant: -o.montant, pourboire: 0, remis: -o.montant, rendu: 0 }], paiementIds: [], raison: o.raison.trim() });
      await noter(tx, ctx, "caisse.ticket.rembourse", { etablissementId: e, cible: String(t.numero), donnees: { remboursement: r.numero, montant: o.montant, moyen: o.moyen, raison: o.raison.trim() } });
      await this.evenements.publier(tx, ctx.compteId, "caisse", "caisse.ticket.rembourse", { etablissementId: e, donnees: { ticketId: t.id, numero: t.numero, remboursement: r.numero, montant: o.montant } });
      return this.presenter(tx, e, r);
    });
  }
  /** Un duplicata : le même ticket, marqué DUPLICATA et numéroté (1er, 2e…). Chaque duplicata est compté et figure dans les rapports. */
  async duplicata(ctx: Contexte, e: string, ticketId: string) {
    return dans(this.base, ctx, e, APP, "caisse.encaisser", async (tx) => {
      const t = await this.ticketDe(tx, e, ticketId);
      const [x] = await tx.select({ rang: sql<number>`coalesce(max(${duplicatas.rang}), 0)::int` }).from(duplicatas).where(eq(duplicatas.ticketId, ticketId));
      const rang = (x?.rang ?? 0) + 1;
      await tx.insert(duplicatas).values({ compteId: ctx.compteId, ticketId, rang, le: new Date(), par: ctx.membreId ?? null });
      await noter(tx, ctx, "caisse.duplicata", { etablissementId: e, cible: String(t.numero), donnees: { rang } });
      return this.presenter(tx, e, t, rang);
    });
  }

  // ---------- Espèces hors vente
  /** Un apport ou un retrait d'espèces hors vente, avec sa raison, dans la session ouverte. */
  async mouvement(ctx: Contexte, e: string, o: { sorte: "apport" | "retrait"; montant: number; raison: string; sessionId?: string }) {
    if (o.sorte !== "apport" && o.sorte !== "retrait") throw invalide("sorte-invalide", "Choisissez un apport ou un retrait.");
    if (!Number.isSafeInteger(o.montant) || o.montant <= 0) throw invalide("montant-invalide", "Indiquez le montant, en centimes.");
    if (!o.raison?.trim()) throw invalide("raison-manquante", "Indiquez la raison de ce mouvement d'espèces : le gérant la verra.");
    return dans(this.base, ctx, e, APP, "caisse.mouvements", async (tx) => {
      const s = await this.sessionOuverte(tx, ctx, e, o.sessionId);
      if (o.sorte === "retrait") { const etat = await this.etatSession(tx, s); if (o.montant > etat.especesAttendues) throw conflit("tiroir-insuffisant", "Le tiroir ne contient pas assez d'espèces pour ce retrait.", { attendu: etat.especesAttendues }); }
      const [m] = await tx.insert(mouvements).values({ compteId: ctx.compteId, sessionId: s.id, sorte: o.sorte, montant: o.montant, raison: o.raison.trim(), le: new Date(), par: ctx.membreId ?? null }).returning();
      await noter(tx, ctx, `caisse.${o.sorte}`, { etablissementId: e, cible: s.id, donnees: { montant: o.montant, raison: o.raison.trim() } });
      return { ...m!, conformite: CONFORMITE };
    });
  }
  /** Ouvre le tiroir sans vente : rien n'est encaissé, mais le geste est noté au journal. */
  async ouvrirTiroir(ctx: Contexte, e: string, raison?: string) {
    return dans(this.base, ctx, e, APP, "caisse.mouvements", async (tx) => {
      const s = await this.sessionOuverte(tx, ctx, e);
      await noter(tx, ctx, "caisse.tiroir-ouvert", { etablissementId: e, cible: s.id, donnees: { raison: raison?.trim() || null } });
      return { ouvert: true, sessionId: s.id, note: "Ouverture notée au journal.", conformite: CONFORMITE };
    });
  }

  // ---------- Rapports
  private async derniereCloture(tx: Tx, e: string) { return uneSeule(await tx.select().from(clotures).where(eq(clotures.etablissementId, e)).orderBy(desc(clotures.numero)).limit(1)); }
  /** Les tickets, mouvements et duplicatas d'une journée : depuis le dernier Z (exclu) jusqu'au ticket `jusqua` et à l'instant `jusqueLe`. */
  private async journee(tx: Tx, e: string, o: { jusqua?: number; jusqueLe: Date; sessionId?: string }) {
    const z = await this.derniereCloture(tx, e), apresNumero = z?.dernierTicket ?? 0, apresLe = z?.creeLe ?? new Date(0);
    const ts = await tx.select().from(tickets).where(and(eq(tickets.etablissementId, e), gt(tickets.numero, apresNumero), o.jusqua !== undefined ? lte(tickets.numero, o.jusqua) : undefined, o.sessionId ? eq(tickets.sessionId, o.sessionId) : undefined)).orderBy(asc(tickets.numero));
    const sessionIds = (await tx.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.etablissementId, e), o.sessionId ? eq(sessions.id, o.sessionId) : undefined))).map((x) => x.id);
    const ms = sessionIds.length ? await tx.select().from(mouvements).where(and(inArray(mouvements.sessionId, sessionIds), gt(mouvements.le, apresLe), lte(mouvements.le, o.jusqueLe))) : [];
    const ids = ts.map((t) => t.id);
    const [dups] = ids.length ? await tx.select({ n: sql<number>`count(*)::int` }).from(duplicatas).where(and(inArray(duplicatas.ticketId, ids), gt(duplicatas.le, apresLe), lte(duplicatas.le, o.jusqueLe))) : [{ n: 0 }];
    return { z, tickets: ts, rapport: rapport(ts, ms, dups?.n ?? 0) };
  }
  /** Le rapport X : l'état de la journée en cours (depuis le dernier Z), ou d'une seule session. Il ne clôture rien et ne change rien. */
  async rapportX(ctx: Contexte, e: string, o: { sessionId?: string } = {}) {
    return dans(this.base, ctx, e, APP, "caisse.voir", async (tx) => {
      const etab = await etablissement(tx, e), maintenant = new Date(), j = await this.journee(tx, e, { jusqueLe: maintenant, sessionId: o.sessionId });
      return { sorte: "X", le: maintenant, apresZ: j.z?.numero ?? null, rapport: j.rapport, texte: texteRapport(j.rapport, { titre: "RAPPORT X (en cours de journée)", fuseau: etab.fuseau, le: maintenant, certifie: false }), conformite: CONFORMITE };
    });
  }
  /**
   * Le rapport Z : clôture la journée. Les tickets depuis le dernier Z sont figés dans un rapport numéroté sans trou, avec le cumul général ; une journée clôturée ne bouge plus.
   * Refusé tant qu'une session de caisse est ouverte : fermez et comptez chaque tiroir d'abord.
   */
  async cloturerJournee(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "caisse.cloturer", async (tx) => {
      const ouvertes = await tx.select({ id: sessions.id, poste: sessions.poste }).from(sessions).where(and(eq(sessions.etablissementId, e), isNull(sessions.fermeeLe)));
      if (ouvertes.length) throw conflit("sessions-ouvertes", `Fermez d'abord ${ouvertes.length === 1 ? "la session de caisse ouverte" : `les ${ouvertes.length} sessions de caisse ouvertes`} (comptez le tiroir), puis clôturez la journée.`, { sessions: ouvertes.map((s) => s.id) });
      const etab = await etablissement(tx, e);
      // on attend les tickets en cours d'émission : aucun ne glisse entre le dernier numéro lu et la clôture
      await tx.execute(sql`INSERT INTO caisse_compteurs (compte_id, etablissement_id, suite, dernier) VALUES (${ctx.compteId}::uuid, ${e}::uuid, 'ticket', 0) ON CONFLICT (etablissement_id, suite) DO NOTHING`);
      const dernier = (await tx.execute(sql`SELECT dernier FROM caisse_compteurs WHERE etablissement_id = ${e}::uuid AND suite = 'ticket' FOR UPDATE`)).rows[0] as { dernier: number };
      const numero = await this.numeroSuivant(tx, ctx.compteId, e, "z"), creeLe = new Date();
      const j = await this.journee(tx, e, { jusqua: dernier.dernier, jusqueLe: creeLe });
      const cumul = (j.z?.cumul ?? 0) + j.rapport.total, precedente = j.z?.empreinte ?? "";
      const jour = new Intl.DateTimeFormat("en-CA", { timeZone: etab.fuseau }).format(creeLe);
      const empreinte = empreinteTicket(precedente, { numero, sorte: "z", total: j.rapport.total, pourboire: j.rapport.pourboires, emisLe: creeLe, paiements: j.rapport.parMoyen, tva: j.rapport.parTaux });
      const certification = await this.fiscal.cloturerJournee({ numero, journee: jour, total: j.rapport.total, cumul, empreinte, pays: etab.pays });
      const [z] = await tx.insert(clotures).values({ compteId: ctx.compteId, etablissementId: e, numero, journee: jour, premierTicket: j.rapport.premier, dernierTicket: dernier.dernier, rapport: j.rapport, cumul, certification, precedente, empreinte, creeLe, par: ctx.membreId ?? null }).returning();
      await noter(tx, ctx, "caisse.journee.cloturee", { etablissementId: e, cible: String(numero), donnees: { total: j.rapport.total, cumul, tickets: j.rapport.tickets, certifie: certification.certifie } });
      await this.evenements.publier(tx, ctx.compteId, "caisse", "caisse.journee.cloturee", { etablissementId: e, donnees: { clotureId: z!.id, numero, journee: jour, total: j.rapport.total, tickets: j.rapport.tickets } });
      return { ...z!, texte: texteRapport(j.rapport, { titre: `RAPPORT Z n° ${numero} (clôture de journée)`, fuseau: etab.fuseau, le: creeLe, certifie: certification.certifie }), conformite: CONFORMITE };
    });
  }
  async clotures(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "caisse.voir", async (tx) => ({
      clotures: (await tx.select({ id: clotures.id, numero: clotures.numero, journee: clotures.journee, total: sql<number>`(${clotures.rapport}->>'total')::int`, cumul: clotures.cumul, creeLe: clotures.creeLe }).from(clotures).where(eq(clotures.etablissementId, e)).orderBy(desc(clotures.numero))), conformite: CONFORMITE }));
  }
  async cloture(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APP, "caisse.voir", async (tx) => {
      const [z] = await tx.select().from(clotures).where(and(eq(clotures.id, id), eq(clotures.etablissementId, e)));
      if (!z) throw introuvable("Cette clôture");
      const etab = await etablissement(tx, e);
      return { ...z, texte: texteRapport(z.rapport, { titre: `RAPPORT Z n° ${z.numero} (clôture de journée)`, fuseau: etab.fuseau, le: z.creeLe, certifie: z.certification.certifie }), conformite: CONFORMITE };
    });
  }

  /**
   * Toutes les écritures (tickets, clôtures Z) et le contrôle de leur chaîne, pour un contrôle. C'est un export JSON de Feedy :
   * ce n'est PAS le format exigé par un pays (fichier des écritures comptables, données de la boîte noire), qui dépend du module fiscal.
   */
  async exporter(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "caisse.cloturer", async (tx) => {
      const ts = await tx.select().from(tickets).where(eq(tickets.etablissementId, e)).orderBy(asc(tickets.numero));
      const zs = await tx.select().from(clotures).where(eq(clotures.etablissementId, e)).orderBy(asc(clotures.numero));
      await noter(tx, ctx, "caisse.export", { etablissementId: e, donnees: { tickets: ts.length, clotures: zs.length } });
      return { tickets: ts, clotures: zs, controle: controlerChaine(ts.map((t) => ({ ...t, emisLe: t.emisLe }))), conformite: CONFORMITE };
    });
  }
}
