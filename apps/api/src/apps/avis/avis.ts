/**
 * Les Avis (A14) : après une visite, demander un avis ; le client répond par une page sans compte ; l'avis est relié à la visite ; le restaurant y répond.
 * Les règles sont dans avis.calcul.ts : ici, on charge, on écrit, on enchaîne.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide, Refus } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { empreinte, nouveauJeton } from "../../socle/securite.js";
import type { FichierClients } from "../accueil/clients.js";
import { fiches, identifiants, reservations } from "../accueil/schema.js";
import { gerants } from "../gestion/controle.js";
import { nomsEquipe, lirePeriode } from "../gestion/lecture.js";
import { ajouterJours, momentLocal, type Periode, periodeDeComparaison } from "../gestion/periode.js";
import { dans, etablissement } from "../salle/outils.js";
import { appels, commandes, lignes, tables } from "../salle/schema.js";
import { envoiPrevuLe, evolution, JOURS_DE_GRACE, lireNote, modelesDeReponse, parMois, RAISONS, type Raison, REGLAGES_PAR_DEFAUT, type Reglages, resumer, sujets, texteDemande } from "./avis.calcul.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const reglagesTable = pgTable("avis_reglages", { compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").primaryKey(), delaiJours: integer("delai_jours").notNull(), heure: integer("heure").notNull(),
  sujet: text("sujet"), message: text("message"), lienGoogle: text("lien_google"), seuilAlerte: integer("seuil_alerte").notNull() });
const demandes = pgTable("avis_demandes", { id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), commandeId: uuid("commande_id").notNull(), ficheId: uuid("fiche_id"),
  email: text("email"), etat: text("etat").$type<"envoyee" | "repondue" | "ecartee">().notNull(), raison: text("raison").$type<Raison>(), empreinte: text("empreinte"), creeLe: le("cree_le").notNull().defaultNow(), repondueLe: le("repondue_le") });
const avis = pgTable("avis", { id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), demandeId: uuid("demande_id").notNull(), commandeId: uuid("commande_id").notNull(),
  ficheId: uuid("fiche_id"), note: integer("note").notNull(), commentaire: text("commentaire"), visiteLe: le("visite_le").notNull(), tableNom: text("table_nom"), serveurId: uuid("serveur_id"),
  plats: jsonb("plats").$type<{ nom: string; quantite: number }[]>().notNull(), reponse: text("reponse"), reponseLe: le("reponse_le"), reponsePar: uuid("reponse_par"), creeLe: le("cree_le").notNull().defaultNow() });
const APP = { cle: "avis", nom: "Les Avis" };
/** Les plats d'une visite : ceux qui ont été envoyés en cuisine et pas annulés. */
const SERVIS = ["envoyee", "en-preparation", "prete", "servie"] as const;
const dateDe = (d: Date, fuseau: string) => momentLocal(d, fuseau).date;
const bornes = (colonne: unknown, p: Periode, fuseau: string) => sql`${colonne} >= (${p.du}::date)::timestamp AT TIME ZONE ${fuseau} AND ${colonne} < ((${p.au}::date + 1)::timestamp AT TIME ZONE ${fuseau})`;

export class Avis {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly clients: FichierClients, private readonly urlPublic: string, private readonly urlEquipe: string) {}

  // ---------- Les réglages (A14, « Réglages du restaurant »)
  private async reglagesDe(tx: Tx, e: string): Promise<Reglages> {
    const [r] = await tx.select().from(reglagesTable).where(eq(reglagesTable.etablissementId, e));
    return r ? { delaiJours: r.delaiJours, heure: r.heure, sujet: r.sujet, message: r.message, lienGoogle: r.lienGoogle, seuilAlerte: r.seuilAlerte } : { ...REGLAGES_PAR_DEFAUT };
  }
  /** Le délai (le lendemain à 10 h par défaut), le texte du message, le lien où le client peut publier, la note qui prévient le gérant. Le canal est l'e-mail : le SMS n'existe pas encore. */
  async reglages(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "avis.voir", async (tx) => ({ ...(await this.reglagesDe(tx, e)), canal: "email" as const }));
  }
  async regler(ctx: Contexte, e: string, p: Partial<Reglages>): Promise<void> {
    const entier = (x: unknown, min: number, max: number, champ: string, dire: string) => { if (x !== undefined && !(Number.isInteger(x) && (x as number) >= min && (x as number) <= max)) throw invalide(`${champ}-invalide`, dire, { champ }); };
    entier(p.delaiJours, 0, 7, "delaiJours", "Le délai est de 0 à 7 jours après la visite.");
    entier(p.heure, 0, 23, "heure", "L'heure d'envoi va de 0 à 23.");
    entier(p.seuilAlerte, 1, 4, "seuilAlerte", "La note qui prévient le gérant va de 1 à 4.");
    const lien = p.lienGoogle === undefined ? undefined : (p.lienGoogle ?? "").trim() || null;
    if (lien && !/^https:\/\/\S+$/.test(lien)) throw invalide("lien-invalide", "Le lien de publication doit commencer par https://, par exemple l'adresse de votre fiche Google.", { champ: "lienGoogle" });
    if (p.message && p.message.length > 2000) throw invalide("message-trop-long", "Le message est limité à 2 000 caractères.", { champ: "message" });
    await dans(this.base, ctx, e, APP, "avis.regler", async (tx) => {
      const x = { ...(await this.reglagesDe(tx, e)), ...(p.delaiJours !== undefined && { delaiJours: p.delaiJours }), ...(p.heure !== undefined && { heure: p.heure }), ...(p.seuilAlerte !== undefined && { seuilAlerte: p.seuilAlerte }),
        ...(p.sujet !== undefined && { sujet: p.sujet?.trim() || null }), ...(p.message !== undefined && { message: p.message?.trim() || null }), ...(lien !== undefined && { lienGoogle: lien }) };
      await tx.insert(reglagesTable).values({ compteId: ctx.compteId, etablissementId: e, ...x }).onConflictDoUpdate({ target: reglagesTable.etablissementId, set: x });
      await noter(tx, ctx, "avis.reglages", { etablissementId: e, donnees: { ...x, message: x.message ? "…" : null } });
    });
  }

  // ---------- Le déclenchement : à appeler régulièrement (chaque quart d'heure suffit)
  /**
   * Prépare les demandes d'avis des visites terminées depuis le délai réglé (A14-F1) : le message est écrit, il part avec les autres messages.
   * Une visite n'est examinée qu'une fois (règle A14-R3) ; si elle est écartée, la raison est notée.
   */
  async tour(maintenant = new Date()): Promise<{ demandes: number; ecartees: number }> {
    let preparees = 0, ecartees = 0, apres: { le: string; id: string } | null = null;
    // par pages : les visites pas encore dues restent dans la file, et ne doivent pas cacher celles qui suivent
    for (;;) {
      const curseur: { le: string; id: string } | null = apres;
      const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, commande_id, fermee_le::text AS fermee_le FROM avis_visites_a_examiner(${curseur?.le ?? null}::timestamptz, ${curseur?.id ?? null}::uuid)`));
      const page = r.rows as { compte_id: string; commande_id: string; fermee_le: string }[];
      for (const x of page) {
        const issue = await this.base.pourCompte(x.compte_id, (tx) => this.examiner(tx, x.commande_id, maintenant));
        if (issue === "demande") preparees++; else if (issue === "ecartee") ecartees++;
      }
      if (page.length < 500) break;
      const dernier = page[page.length - 1]!;
      apres = { le: dernier.fermee_le, id: dernier.commande_id };
    }
    return { demandes: preparees, ecartees };
  }
  private async examiner(tx: Tx, commandeId: string, maintenant: Date): Promise<"demande" | "ecartee" | null> {
    const [c] = await tx.select().from(commandes).where(eq(commandes.id, commandeId)).for("update"); // deux tours en même temps passent l'un après l'autre
    if (!c?.fermeeLe) return null;
    const [deja] = await tx.select({ id: demandes.id }).from(demandes).where(eq(demandes.commandeId, commandeId));
    if (deja) return null;
    try { await exigerAppActive(tx, c.etablissementId, APP.cle, APP.nom); } catch (e) { if (e instanceof Refus) return null; throw e; }
    const etab = await etablissement(tx, c.etablissementId), r = await this.reglagesDe(tx, c.etablissementId), prevu = envoiPrevuLe(c.fermeeLe, r, etab.fuseau);
    if (maintenant < prevu) return null;
    const ecarter = async (raison: Raison, ficheId: string | null = null) => {
      await tx.insert(demandes).values({ compteId: c.compteId, etablissementId: c.etablissementId, commandeId, ficheId, etat: "ecartee", raison });
      return "ecartee" as const;
    };
    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(lignes).where(and(eq(lignes.commandeId, commandeId), inArray(lignes.etat, [...SERVIS])));
    if (!n) return ecarter("sans-visite");
    if (maintenant.getTime() > prevu.getTime() + JOURS_DE_GRACE * 86_400_000) return ecarter("trop-tard");
    // le client a-t-il déjà répondu « Tout se passe bien ? » pendant le repas ?
    const [retour] = await tx.select({ id: appels.id }).from(appels).where(and(eq(appels.commandeId, commandeId), eq(appels.sorte, "retour"))).limit(1);
    if (retour) return ecarter("retour-pendant-le-repas");
    const ficheId = await this.ficheDe(tx, c);
    const [fiche] = ficheId ? await tx.select().from(fiches).where(eq(fiches.id, ficheId)) : [];
    if (!fiche || fiche.effaceLe) return ecarter("client-inconnu");
    if (!(await this.clients.accordDans(tx, fiche.id, "email"))) return ecarter("pas-d-accord", fiche.id);
    if (!fiche.email) return ecarter("sans-adresse", fiche.id);
    const jeton = nouveauJeton();
    await tx.insert(demandes).values({ compteId: c.compteId, etablissementId: c.etablissementId, commandeId, ficheId: fiche.id, email: fiche.email, etat: "envoyee", empreinte: jeton.empreinte });
    await this.messagerie.ecrire(tx, { canal: "email", destinataire: fiche.email, expediteur: etab.nom, modele: "avis-demande", compteId: c.compteId,
      ...texteDemande({ restaurant: etab.nom, nom: fiche.nom, lien: `${this.urlPublic}/avis/${jeton.jeton}`, sujet: r.sujet, message: r.message }) });
    await this.evenements.publier(tx, c.compteId, "avis", "avis.demande.preparee", { etablissementId: c.etablissementId, donnees: { commandeId } });
    return "demande";
  }
  /** La fiche du client d'une visite : celle de sa réservation, sinon celle de l'adresse e-mail de sa commande. Aucune fiche n'est créée ici. */
  private async ficheDe(tx: Tx, c: { id: string; etablissementId: string; clientEmail: string | null }): Promise<string | null> {
    const [r] = await tx.select({ clientId: reservations.clientId }).from(reservations).where(eq(reservations.commandeId, c.id)).limit(1);
    if (r?.clientId) return r.clientId;
    const email = c.clientEmail?.trim().toLowerCase();
    if (!email) return null;
    const [i] = await tx.select({ ficheId: identifiants.ficheId }).from(identifiants).where(and(eq(identifiants.etablissementId, c.etablissementId), eq(identifiants.sorte, "email"), eq(identifiants.valeur, email)));
    return i?.ficheId ?? null;
  }

  // ---------- Côté client : pas de compte, un lien à usage unique (A14-F2)
  private async parLien<T>(jeton: string, fn: (tx: Tx, o: { compteId: string; etablissementId: string; demandeId: string }) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, demande_id FROM avis_demande_du_lien(${empreinte(jeton)})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; demande_id: string } | undefined;
    if (!x) throw introuvable("Cette page d'avis");
    const o = { compteId: x.compte_id, etablissementId: x.etablissement_id, demandeId: x.demande_id };
    return this.base.pourCompte(o.compteId, async (tx) => { await exigerAppActive(tx, o.etablissementId, APP.cle, APP.nom); return fn(tx, o); });
  }
  /** Ce que le client voit en ouvrant son lien : le restaurant, le jour de sa visite, et s'il a déjà répondu. */
  async page(jeton: string) {
    return this.parLien(jeton, async (tx, o) => {
      const [d] = await tx.select().from(demandes).where(eq(demandes.id, o.demandeId)), [c] = await tx.select().from(commandes).where(eq(commandes.id, d!.commandeId)), etab = await etablissement(tx, o.etablissementId);
      return { restaurant: { nom: etab.nom, teinte: etab.teinteClients, logo: etab.logo }, visite: dateDe(c!.fermeeLe ?? c!.ouverteLe, etab.fuseau), dejaRepondu: d!.etat !== "envoyee" };
    });
  }
  /**
   * Le client note sa visite de 1 à 5 et, s'il veut, la commente. Le lien ne sert qu'une fois. Tous les clients, satisfaits ou non, se voient proposer de publier leur avis (règle A14-R2) :
   * la proposition ne dépend jamais de la note. L'avis est relié à la visite : table, serveur, plats (A14-F6).
   */
  async recevoir(jeton: string, p: { note: unknown; commentaire?: string | null }) {
    const note = lireNote(p.note);
    if (note === null) throw invalide("note-invalide", "Choisissez une note de 1 à 5.", { champ: "note" });
    const commentaire = (p.commentaire ?? "").trim().slice(0, 2000) || null;
    return this.parLien(jeton, async (tx, o) => {
      const [d] = await tx.select().from(demandes).where(eq(demandes.id, o.demandeId)).for("update");
      if (d!.etat !== "envoyee") throw conflit("deja-repondu", "Vous avez déjà donné votre avis pour cette visite. Merci !");
      const [c] = await tx.select().from(commandes).where(eq(commandes.id, d!.commandeId)), etab = await etablissement(tx, o.etablissementId), r = await this.reglagesDe(tx, o.etablissementId);
      const [table] = c!.tableId ? await tx.select({ nom: tables.nom }).from(tables).where(eq(tables.id, c!.tableId)) : [];
      const servis = await tx.select({ nom: lignes.nom, quantite: lignes.quantite }).from(lignes).where(and(eq(lignes.commandeId, c!.id), inArray(lignes.etat, [...SERVIS]))).orderBy(lignes.creeLe);
      const plats = [...servis.reduce((m, l) => m.set(l.nom, (m.get(l.nom) ?? 0) + l.quantite), new Map<string, number>())].map(([nom, quantite]) => ({ nom, quantite }));
      const visiteLe = c!.fermeeLe ?? c!.ouverteLe;
      const [a] = await tx.insert(avis).values({ compteId: o.compteId, etablissementId: o.etablissementId, demandeId: d!.id, commandeId: c!.id, ficheId: d!.ficheId, note, commentaire, visiteLe,
        tableNom: table?.nom ?? null, serveurId: c!.serveurId, plats }).returning({ id: avis.id });
      await tx.update(demandes).set({ etat: "repondue", repondueLe: new Date(), email: null }).where(eq(demandes.id, d!.id));
      if (note <= r.seuilAlerte) await this.alerter(tx, o.compteId, etab, { note, commentaire, visiteLe, table: table?.nom ?? null, serveurId: c!.serveurId, plats });
      await this.evenements.publier(tx, o.compteId, "avis", "avis.avis.recu", { etablissementId: o.etablissementId, donnees: { avisId: a!.id, note } });
      return { merci: true as const, note, publier: { propose: true as const, lien: r.lienGoogle } };
    });
  }
  /** Une mauvaise note prévient les gérants tout de suite (A14-F7), avec de quoi comprendre : la visite, la table, le serveur, les plats, les mots du client. */
  private async alerter(tx: Tx, compteId: string, etab: { id: string; nom: string; fuseau: string }, a: { note: number; commentaire: string | null; visiteLe: Date; table: string | null; serveurId: string | null; plats: { nom: string; quantite: number }[] }) {
    const destinataires = await gerants(tx, etab.id);
    if (!destinataires.length) return;
    const serveur = a.serveurId ? (await nomsEquipe(tx))[a.serveurId] : null;
    const corps = `Bonjour,\n\nUn client a laissé ${a.note} sur 5 après sa visite du ${dateDe(a.visiteLe, etab.fuseau)}${a.table ? `, table ${a.table}` : ""}${serveur ? `, servie par ${serveur}` : ""}.\n\n`
      + `${a.commentaire ? `Ses mots : « ${a.commentaire} »\n\n` : "Il n'a pas laissé de commentaire.\n\n"}${a.plats.length ? `Ce qu'il avait commandé : ${a.plats.map((p) => `${p.quantite} ${p.nom}`).join(", ")}.\n\n` : ""}`
      + `Vous pouvez lire l'avis et y répondre ici : ${this.urlEquipe}/avis`;
    for (const destinataire of destinataires) await this.messagerie.ecrire(tx, { canal: "email", destinataire, expediteur: "Feedy", modele: "avis-alerte", compteId, sujet: `Avis ${a.note} sur 5 chez ${etab.nom}`, corps });
  }

  // ---------- Côté équipe
  /**
   * Le tableau des avis (A14-F5) : note moyenne et répartition, évolution par rapport à la période d'avant, note de chaque mois, mots qui reviennent,
   * suite des demandes, et les avis eux-mêmes avec leur visite et la réponse du restaurant. Les 30 derniers jours par défaut.
   */
  async tableau(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}) {
    return dans(this.base, ctx, e, APP, "avis.voir", async (tx) => {
      const etab = await etablissement(tx, e), aujourdhui = dateDe(new Date(), etab.fuseau);
      const periode = q.du || q.au ? lirePeriode(q, etab.fuseau) : { du: ajouterJours(aujourdhui, -29), au: aujourdhui }, avant = periodeDeComparaison(periode, "precedente");
      const rows = await tx.select({ a: avis, client: fiches.nom }).from(avis).leftJoin(fiches, eq(fiches.id, avis.ficheId)).where(and(eq(avis.etablissementId, e), bornes(avis.creeLe, periode, etab.fuseau))).orderBy(desc(avis.creeLe)).limit(500);
      const precedents = await tx.select({ note: avis.note }).from(avis).where(and(eq(avis.etablissementId, e), bornes(avis.creeLe, avant, etab.fuseau)));
      const suite = await tx.select({ etat: demandes.etat, raison: demandes.raison, n: sql<number>`count(*)::int` }).from(demandes).where(and(eq(demandes.etablissementId, e), bornes(demandes.creeLe, periode, etab.fuseau))).groupBy(demandes.etat, demandes.raison);
      const noms = await nomsEquipe(tx), resume = resumer(rows.map((x) => x.a.note)), precedent = resumer(precedents.map((x) => x.note));
      const compte = (etat: string) => suite.filter((s) => s.etat === etat).reduce((n, s) => n + s.n, 0), ecartees: Record<string, number> = {};
      for (const s of suite.filter((x) => x.etat === "ecartee")) ecartees[s.raison!] = (ecartees[s.raison!] ?? 0) + s.n;
      return {
        periode, precedente: avant, resume, precedent, evolution: evolution(resume, precedent), parMois: parMois(rows.map((x) => x.a), etab.fuseau), sujets: sujets(rows.flatMap((x) => (x.a.commentaire ? [x.a.commentaire] : []))),
        demandes: { envoyees: compte("envoyee") + compte("repondue"), repondues: compte("repondue"), ecartees, raisons: RAISONS },
        avis: rows.map(({ a, client }) => ({ id: a.id, note: a.note, commentaire: a.commentaire, creeLe: a.creeLe, client: client || null,
          visite: { le: a.visiteLe, table: a.tableNom, serveur: a.serveurId ? noms[a.serveurId] ?? null : null, plats: a.plats },
          reponse: a.reponse ? { texte: a.reponse, le: a.reponseLe, par: a.reponsePar ? noms[a.reponsePar] ?? null : null } : null })),
      };
    });
  }
  /** Répond à un avis. La réponse est gardée chez Feedy : la publier sur Google n'est pas fait. On peut la corriger ; l'ancienne reste au journal. */
  async repondre(ctx: Contexte, e: string, avisId: string, texte: string): Promise<void> {
    const t = texte.trim();
    if (!t) throw invalide("reponse-vide", "Écrivez votre réponse avant de l'enregistrer.", { champ: "texte" });
    if (t.length > 2000) throw invalide("reponse-trop-longue", "Une réponse est limitée à 2 000 caractères.", { champ: "texte" });
    await dans(this.base, ctx, e, APP, "avis.repondre", async (tx) => {
      const [a] = await tx.select({ reponse: avis.reponse }).from(avis).where(and(eq(avis.id, avisId), eq(avis.etablissementId, e)));
      if (!a) throw introuvable("Cet avis");
      await tx.update(avis).set({ reponse: t, reponseLe: new Date(), reponsePar: ctx.membreId }).where(eq(avis.id, avisId));
      await noter(tx, ctx, "avis.reponse", { etablissementId: e, cible: avisId, donnees: { avant: a.reponse } });
      await this.evenements.publier(tx, ctx.compteId, "avis", "avis.reponse.ecrite", { etablissementId: e, donnees: { avisId } });
    });
  }
  /** Des réponses toutes prêtes pour cet avis, à adapter (A14-F8). */
  async modeles(ctx: Contexte, e: string, avisId: string): Promise<string[]> {
    return dans(this.base, ctx, e, APP, "avis.repondre", async (tx) => {
      const [a] = await tx.select({ note: avis.note, client: fiches.nom }).from(avis).leftJoin(fiches, eq(fiches.id, avis.ficheId)).where(and(eq(avis.id, avisId), eq(avis.etablissementId, e)));
      if (!a) throw introuvable("Cet avis");
      return modelesDeReponse(a.note, { restaurant: (await etablissement(tx, e)).nom, nom: a.client });
    });
  }
}
