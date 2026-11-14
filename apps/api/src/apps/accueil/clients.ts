/**
 * Le moteur Clients (M7) et l'app Clients (A33) : une fiche unique par personne, quel que soit le canal.
 * Les méthodes « …Dans » sont le moteur : les autres apps (réservations, file d'attente, commande en ligne…) les appellent dans leur propre transaction.
 */
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { dans, etablissement } from "../salle/outils.js";
import { normaliserEmail, normaliserTelephone, rempli } from "./contacts.js";
import { lireReglagesReservations } from "./creneaux.js";
import { APPS, type Lieu, texte } from "./outils.js";
import { type Canal, consentements, fiches, identifiants, inscriptions, notes, reservations } from "./schema.js";

export interface Coordonnees { nom?: string | null; email?: string | null; telephone?: string | null }
export interface FicheSaisie extends Coordonnees { allergies?: string | null; preferences?: string | null; etiquettes?: string[] }
/** Ce que l'équipe doit savoir d'un client au moment de l'accueillir. */
export interface Resume { id: string; nom: string; allergies: string | null; preferences: string | null; etiquettes: string[]; visites: number; absences: number; signale: boolean }

export class FichierClients {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {}

  // ---------- Le moteur

  /** Lit des coordonnées saisies. Une coordonnée mal écrite est refusée plutôt que perdue. */
  coordonnees(p: Coordonnees, pays: string): { email: string | null; telephone: string | null } {
    const email = normaliserEmail(p.email), telephone = normaliserTelephone(p.telephone, pays);
    if (rempli(p.email) && !email) throw invalide("email-invalide", "Cette adresse e-mail n'est pas valide. Vérifiez-la.");
    if (rempli(p.telephone) && !telephone) throw invalide("telephone-invalide", "Ce numéro de téléphone n'est pas valide. Écrivez-le avec ses chiffres, par exemple 0475 12 34 56.");
    return { email, telephone };
  }

  /**
   * Retrouve la fiche d'une personne par son e-mail ou son téléphone, ou la crée (règles A33-R1, A11-R2). Jamais de doublon :
   * les demandes d'un même établissement passent l'une après l'autre, et la base refuse deux fiches pour la même coordonnée.
   * Une fiche retrouvée est complétée, jamais écrasée. Sans aucune coordonnée, la personne reste anonyme : on rend null (règle A33-R5).
   */
  async retrouverDans(tx: Tx, l: Lieu & { pays: string }, p: Coordonnees & { activite?: Date }): Promise<{ id: string; creee: boolean } | null> {
    const { email, telephone } = this.coordonnees(p, l.pays);
    if (!email && !telephone) return null;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`clients:${l.etablissementId}`}))`);
    const connus = await tx.select().from(identifiants).where(and(eq(identifiants.etablissementId, l.etablissementId), or(
      email ? and(eq(identifiants.sorte, "email"), eq(identifiants.valeur, email)) : undefined, telephone ? and(eq(identifiants.sorte, "telephone"), eq(identifiants.valeur, telephone)) : undefined)));
    const parEmail = connus.find((i) => i.sorte === "email"), parTelephone = connus.find((i) => i.sorte === "telephone");
    const activite = (p.activite && p.activite > new Date() ? p.activite : new Date()).toISOString(), nom = texte(p.nom, 120);
    // l'e-mail l'emporte quand l'e-mail et le téléphone désignent deux fiches différentes : l'équipe pourra les fusionner
    const ficheId = parEmail?.ficheId ?? parTelephone?.ficheId;
    if (ficheId) {
      const [f] = await tx.select().from(fiches).where(eq(fiches.id, ficheId)).for("update");
      await tx.update(fiches).set({
        ...(!f!.nom && nom && { nom }), ...(!f!.email && email && !parEmail && { email }), ...(!f!.telephone && telephone && !parTelephone && { telephone }),
        derniereActiviteLe: sql`greatest(${fiches.derniereActiviteLe}, ${activite}::timestamptz)`,
      }).where(eq(fiches.id, ficheId));
      if (email && !parEmail) await tx.insert(identifiants).values({ compteId: l.compteId, etablissementId: l.etablissementId, sorte: "email", valeur: email, ficheId });
      if (telephone && !parTelephone) await tx.insert(identifiants).values({ compteId: l.compteId, etablissementId: l.etablissementId, sorte: "telephone", valeur: telephone, ficheId });
      return { id: ficheId, creee: false };
    }
    const [n] = await tx.insert(fiches).values({ compteId: l.compteId, etablissementId: l.etablissementId, nom: nom ?? "", email, telephone, derniereActiviteLe: sql`${activite}::timestamptz` }).returning({ id: fiches.id });
    if (email) await tx.insert(identifiants).values({ compteId: l.compteId, etablissementId: l.etablissementId, sorte: "email", valeur: email, ficheId: n!.id });
    if (telephone) await tx.insert(identifiants).values({ compteId: l.compteId, etablissementId: l.etablissementId, sorte: "telephone", valeur: telephone, ficheId: n!.id });
    await this.evenements.publier(tx, l.compteId, "clients", "clients.fiche.creee", { etablissementId: l.etablissementId, donnees: { ficheId: n!.id } });
    return { id: n!.id, creee: true };
  }

  /** Garde un accord ou un refus, pour un canal, avec sa date et l'endroit où il a été donné (règle A33-R2). Rien n'est réécrit : on ajoute. */
  async consentirDans(tx: Tx, compteId: string, ficheId: string, canal: Canal, accord: boolean, source: string): Promise<void> {
    await tx.insert(consentements).values({ compteId, ficheId, canal, accord, source });
  }
  /** Le client a-t-il donné son accord pour ce canal ? Sans accord en cours, on n'envoie rien (exigence G-51). Sans fiche, pas d'accord. */
  async accordDans(tx: Tx, ficheId: string | null, canal: Canal): Promise<boolean> {
    if (!ficheId) return false;
    const [c] = await tx.select({ accord: consentements.accord }).from(consentements).where(and(eq(consentements.ficheId, ficheId), eq(consentements.canal, canal))).orderBy(desc(consentements.id)).limit(1);
    return !!c?.accord;
  }

  /** Ce que l'équipe doit savoir de ces clients : allergies, préférences, étiquettes, visites, absences (règles A33-R3, A11-R4). */
  async resumesDans(tx: Tx, ids: string[], seuilAbsences: number): Promise<Map<string, Resume>> {
    const uniques = [...new Set(ids)];
    if (!uniques.length) return new Map();
    const fs = await tx.select().from(fiches).where(inArray(fiches.id, uniques));
    const rs = await tx.select({ clientId: reservations.clientId, etat: reservations.etat, n: sql<number>`count(*)::int` }).from(reservations)
      .where(and(inArray(reservations.clientId, uniques), inArray(reservations.etat, ["arrivee", "absente"]))).groupBy(reservations.clientId, reservations.etat);
    const is = await tx.select({ clientId: inscriptions.clientId, n: sql<number>`count(*)::int` }).from(inscriptions).where(and(inArray(inscriptions.clientId, uniques), eq(inscriptions.etat, "installee"))).groupBy(inscriptions.clientId);
    return new Map(fs.map((f) => {
      const absences = rs.find((r) => r.clientId === f.id && r.etat === "absente")?.n ?? 0;
      const visites = (rs.find((r) => r.clientId === f.id && r.etat === "arrivee")?.n ?? 0) + (is.find((i) => i.clientId === f.id)?.n ?? 0);
      return [f.id, { id: f.id, nom: f.nom, allergies: f.allergies, preferences: f.preferences, etiquettes: f.etiquettes, visites, absences, signale: absences >= seuilAbsences }];
    }));
  }

  /**
   * Efface les données d'une personne : la fiche devient anonyme, ses coordonnées, ses accords et ses notes disparaissent,
   * et ses réservations passées ne gardent que la date et le nombre de couverts (exigence G-52, règle A33-R4).
   */
  async effacerDans(tx: Tx, compteId: string, ficheId: string): Promise<void> {
    await tx.delete(identifiants).where(eq(identifiants.ficheId, ficheId));
    await tx.delete(consentements).where(eq(consentements.ficheId, ficheId));
    await tx.delete(notes).where(eq(notes.ficheId, ficheId));
    await tx.update(reservations).set({ nom: "Client effacé", email: null, telephone: null, demandes: null, lienEmpreinte: null }).where(eq(reservations.clientId, ficheId));
    await tx.update(inscriptions).set({ nom: "Client effacé", telephone: null, suiviEmpreinte: null }).where(eq(inscriptions.clientId, ficheId));
    const [f] = await tx.update(fiches).set({ nom: "", email: null, telephone: null, allergies: null, preferences: null, etiquettes: [], effaceLe: new Date() }).where(eq(fiches.id, ficheId)).returning({ e: fiches.etablissementId });
    await this.evenements.publier(tx, compteId, "clients", "clients.fiche.effacee", { etablissementId: f!.e, donnees: { ficheId } });
  }

  /**
   * L'entretien : rend anonymes les fiches sans activité depuis plus longtemps que la durée de conservation du restaurant (36 mois par défaut, règle A33-R4).
   * Une fiche qui a une réservation à venir a une activité à venir : elle n'est pas concernée.
   */
  async anonymiserAnciennes(): Promise<number> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, fiche_id FROM client_fiches_a_anonymiser()`));
    for (const x of r.rows as { compte_id: string; fiche_id: string }[])
      await this.base.pourCompte(x.compte_id, async (tx) => {
        await this.effacerDans(tx, x.compte_id, x.fiche_id);
        await noter(tx, { compteId: x.compte_id }, "client.anonymise", { cible: x.fiche_id, donnees: { raison: "duree-de-conservation" } });
      });
    return r.rows.length;
  }

  // ---------- L'app, côté équipe

  private async ficheDe(tx: Tx, e: string, id: string, o: { verrou?: boolean } = {}) {
    const q = tx.select().from(fiches).where(and(eq(fiches.id, id), eq(fiches.etablissementId, e), isNull(fiches.effaceLe)));
    const [f] = o.verrou ? await q.for("update") : await q;
    if (!f) throw introuvable("Cette fiche client");
    return f;
  }
  private async seuil(tx: Tx, e: string): Promise<number> {
    return lireReglagesReservations((await etablissement(tx, e)).reglages.reservations).absencesSignalees;
  }

  /** Le fichier, avec une recherche par nom, téléphone ou e-mail (fonction A33-F5). Cent fiches au plus. */
  async liste(ctx: Contexte, e: string, o: { recherche?: string } = {}) {
    return dans(this.base, ctx, e, APPS.clients, "clients.voir", async (tx) => {
      const q = (o.recherche ?? "").trim(), motif = `%${q.replace(/[\\%_]/g, "\\$&")}%`, chiffres = q.replace(/\D/g, "").replace(/^0+/, "");
      const filtre = !q ? sql`true` : sql`(f.nom ILIKE ${motif} OR f.email ILIKE ${motif}${chiffres.length >= 3 ? sql` OR EXISTS (SELECT 1 FROM client_identifiants i WHERE i.fiche_id = f.id AND i.sorte = 'telephone' AND i.valeur LIKE ${`%${chiffres}%`})` : sql``})`;
      const r = await tx.execute(sql`SELECT f.id FROM client_fiches f WHERE f.etablissement_id = ${e}::uuid AND f.efface_le IS NULL AND ${filtre} ORDER BY lower(f.nom), f.cree_le LIMIT 100`);
      const ids = (r.rows as { id: string }[]).map((x) => x.id);
      if (!ids.length) return [];
      const resumes = await this.resumesDans(tx, ids, await this.seuil(tx, e));
      const fs = await tx.select({ id: fiches.id, email: fiches.email, telephone: fiches.telephone }).from(fiches).where(inArray(fiches.id, ids));
      return ids.map((id) => ({ ...resumes.get(id)!, email: fs.find((f) => f.id === id)!.email, telephone: fs.find((f) => f.id === id)!.telephone }));
    });
  }

  /** Une fiche complète : coordonnées, allergies et préférences, accords, notes, visites et dépenses (fonctions A33-F2 à F4, F7, F8). */
  async fiche(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APPS.clients, "clients.voir", async (tx) => this.ficheDans(tx, e, id));
  }
  private async ficheDans(tx: Tx, e: string, id: string) {
    const f = await this.ficheDe(tx, e, id);
    const resume = (await this.resumesDans(tx, [id], await this.seuil(tx, e))).get(id)!;
    const accords = await tx.select().from(consentements).where(eq(consentements.ficheId, id)).orderBy(desc(consentements.id));
    const dernier = (canal: Canal) => { const c = accords.find((a) => a.canal === canal); return c ? { accord: c.accord, le: c.le, source: c.source } : null; };
    const rs = await tx.select().from(reservations).where(eq(reservations.clientId, id)).orderBy(desc(reservations.debut)).limit(100);
    const is = await tx.select().from(inscriptions).where(eq(inscriptions.clientId, id)).orderBy(desc(inscriptions.creeLe)).limit(100);
    return {
      ...resume, email: f.email, telephone: f.telephone, creeLe: f.creeLe,
      consentements: { email: dernier("email"), sms: dernier("sms"), historique: accords.map((a) => ({ canal: a.canal, accord: a.accord, le: a.le, source: a.source })) },
      notes: (await tx.select().from(notes).where(eq(notes.ficheId, id)).orderBy(desc(notes.creeLe))).map((n) => ({ id: n.id, texte: n.texte, membreId: n.membreId, le: n.creeLe })),
      depenses: rs.reduce((s, r) => s + (r.depense ?? 0), 0),
      historique: [
        ...rs.map((r) => ({ sorte: "reservation" as const, id: r.id, le: r.debut, couverts: r.couverts, etat: r.etat as string, origine: r.origine as string, depense: r.depense })),
        ...is.map((i) => ({ sorte: "file-d-attente" as const, id: i.id, le: i.creeLe, couverts: i.couverts, etat: i.etat as string, origine: i.origine as string, depense: null })),
      ].sort((a, b) => b.le.getTime() - a.le.getTime()),
    };
  }

  /** Crée une fiche à la main. Si la personne est déjà connue par son e-mail ou son téléphone, on le dit au lieu de créer un doublon. */
  async creer(ctx: Contexte, e: string, p: FicheSaisie): Promise<string> {
    return dans(this.base, ctx, e, APPS.clients, "clients.modifier", async (tx) => {
      const nom = texte(p.nom, 120);
      if (!nom) throw invalide("nom-manquant", "Donnez un nom à ce client.");
      const etab = await etablissement(tx, e);
      const trouve = await this.retrouverDans(tx, { compteId: ctx.compteId, etablissementId: e, pays: etab.pays }, p);
      if (trouve && !trouve.creee) throw conflit("fiche-en-double", "Ce client a déjà une fiche, retrouvée par son e-mail ou son téléphone. Ouvrez-la pour la compléter.", { ficheId: trouve.id });
      const id = trouve?.id ?? (await tx.insert(fiches).values({ compteId: ctx.compteId, etablissementId: e, nom }).returning({ id: fiches.id }))[0]!.id;
      if (!trouve) await this.evenements.publier(tx, ctx.compteId, "clients", "clients.fiche.creee", { etablissementId: e, donnees: { ficheId: id } });
      await tx.update(fiches).set({ allergies: texte(p.allergies, 500), preferences: texte(p.preferences, 1000), etiquettes: this.etiquettes(p.etiquettes) }).where(eq(fiches.id, id));
      return id;
    });
  }
  private etiquettes(xs: string[] | undefined): string[] {
    return [...new Set((xs ?? []).map((x) => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 20);
  }

  /** Corrige une fiche (exigence G-52). Une coordonnée qui appartient déjà à une autre fiche est refusée : il faut fusionner. */
  async modifier(ctx: Contexte, e: string, id: string, p: FicheSaisie): Promise<void> {
    await dans(this.base, ctx, e, APPS.clients, "clients.modifier", async (tx) => {
      const f = await this.ficheDe(tx, e, id, { verrou: true }), etab = await etablissement(tx, e);
      if (p.nom !== undefined && !texte(p.nom, 120)) throw invalide("nom-manquant", "Donnez un nom à ce client.");
      const { email, telephone } = this.coordonnees(p, etab.pays);
      for (const [sorte, donnee, valeur, avant] of [["email", p.email, email, f.email], ["telephone", p.telephone, telephone, f.telephone]] as const) {
        if (donnee === undefined || valeur === avant) continue;
        if (avant) await tx.delete(identifiants).where(and(eq(identifiants.etablissementId, e), eq(identifiants.sorte, sorte), eq(identifiants.valeur, avant), eq(identifiants.ficheId, id)));
        if (!valeur) continue;
        const [pris] = await tx.select().from(identifiants).where(and(eq(identifiants.etablissementId, e), eq(identifiants.sorte, sorte), eq(identifiants.valeur, valeur)));
        if (pris && pris.ficheId !== id) throw conflit("fiche-en-double", `${sorte === "email" ? "Cet e-mail" : "Ce téléphone"} est déjà celui d'un autre client. Fusionnez les deux fiches si c'est la même personne.`, { ficheId: pris.ficheId });
        if (!pris) await tx.insert(identifiants).values({ compteId: ctx.compteId, etablissementId: e, sorte, valeur, ficheId: id });
      }
      await tx.update(fiches).set({
        ...(p.nom !== undefined && { nom: texte(p.nom, 120)! }), ...(p.email !== undefined && { email }), ...(p.telephone !== undefined && { telephone }),
        ...(p.allergies !== undefined && { allergies: texte(p.allergies, 500) }), ...(p.preferences !== undefined && { preferences: texte(p.preferences, 1000) }),
        ...(p.etiquettes !== undefined && { etiquettes: this.etiquettes(p.etiquettes) }), derniereActiviteLe: sql`greatest(${fiches.derniereActiviteLe}, now())`,
      }).where(eq(fiches.id, id));
    });
  }

  /** Ajoute une note de l'équipe sur la fiche (fonction A33-F8). */
  async ajouterNote(ctx: Contexte, e: string, id: string, contenu: string): Promise<string> {
    return dans(this.base, ctx, e, APPS.clients, "clients.modifier", async (tx) => {
      await this.ficheDe(tx, e, id);
      const t = texte(contenu, 2000);
      if (!t) throw invalide("note-vide", "Écrivez la note avant de l'enregistrer.");
      return (await tx.insert(notes).values({ compteId: ctx.compteId, ficheId: id, texte: t, membreId: ctx.membreId }).returning({ id: notes.id }))[0]!.id;
    });
  }
  async retirerNote(ctx: Contexte, e: string, id: string, noteId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.clients, "clients.modifier", async (tx) => {
      await this.ficheDe(tx, e, id);
      await tx.delete(notes).where(and(eq(notes.id, noteId), eq(notes.ficheId, id)));
    });
  }

  /** L'équipe enregistre l'accord ou le refus qu'un client vient de lui donner, pour un canal. */
  async consentir(ctx: Contexte, e: string, id: string, canal: Canal, accord: boolean): Promise<void> {
    await dans(this.base, ctx, e, APPS.clients, "clients.modifier", async (tx) => {
      await this.ficheDe(tx, e, id);
      await this.consentirDans(tx, ctx.compteId, id, canal, accord, "equipe");
      await noter(tx, ctx, "client.consentement", { etablissementId: e, cible: id, donnees: { canal, accord } });
    });
  }

  /**
   * Fusionne deux fiches en double (fonction A33-F6) : la première reste, complétée par la seconde, qui disparaît.
   * Tout suit : coordonnées, accords avec leurs dates, notes, réservations, passages dans la file.
   */
  async fusionner(ctx: Contexte, e: string, garderId: string, doublonId: string): Promise<void> {
    if (garderId === doublonId) throw invalide("meme-fiche", "Choisissez deux fiches différentes à fusionner.");
    await dans(this.base, ctx, e, APPS.clients, "clients.modifier", async (tx) => {
      // toujours dans le même ordre, pour que deux fusions croisées ne se bloquent pas
      const [a, b] = [garderId, doublonId].sort();
      await this.ficheDe(tx, e, a!, { verrou: true }); await this.ficheDe(tx, e, b!, { verrou: true });
      const g = await this.ficheDe(tx, e, garderId), d = await this.ficheDe(tx, e, doublonId);
      const joindre = (x: string | null, y: string | null) => (x && y && x.toLowerCase() !== y.toLowerCase() ? `${x} ; ${y}` : x ?? y);
      await tx.update(identifiants).set({ ficheId: garderId }).where(eq(identifiants.ficheId, doublonId));
      await tx.execute(sql`INSERT INTO client_consentements (compte_id, fiche_id, canal, accord, source, le) SELECT compte_id, ${garderId}::uuid, canal, accord, source, le FROM client_consentements WHERE fiche_id = ${doublonId}::uuid ORDER BY le, id`);
      await tx.update(notes).set({ ficheId: garderId }).where(eq(notes.ficheId, doublonId));
      await tx.update(reservations).set({ clientId: garderId }).where(eq(reservations.clientId, doublonId));
      await tx.update(inscriptions).set({ clientId: garderId }).where(eq(inscriptions.clientId, doublonId));
      await tx.update(fiches).set({
        nom: g.nom || d.nom, email: g.email ?? d.email, telephone: g.telephone ?? d.telephone, allergies: joindre(g.allergies, d.allergies), preferences: joindre(g.preferences, d.preferences),
        etiquettes: [...new Set([...g.etiquettes, ...d.etiquettes])], derniereActiviteLe: g.derniereActiviteLe > d.derniereActiviteLe ? g.derniereActiviteLe : d.derniereActiviteLe,
        creeLe: g.creeLe < d.creeLe ? g.creeLe : d.creeLe,
      }).where(eq(fiches.id, garderId));
      await tx.delete(fiches).where(eq(fiches.id, doublonId));
      await this.evenements.publier(tx, ctx.compteId, "clients", "clients.fiche.fusionnee", { etablissementId: e, donnees: { ficheId: garderId, doublonId } });
      await noter(tx, ctx, "client.fusionne", { etablissementId: e, cible: garderId, donnees: { doublonId } });
    });
  }

  /** Tout ce que le restaurant garde sur une personne, pour le lui remettre à sa demande (exigence G-52, fonction A33-F10). */
  async exporter(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APPS.clients, "clients.donnees", async (tx) => {
      const f = await this.ficheDe(tx, e, id);
      const donnees = {
        fiche: { nom: f.nom, email: f.email, telephone: f.telephone, allergies: f.allergies, preferences: f.preferences, etiquettes: f.etiquettes, creeLe: f.creeLe },
        coordonnees: (await tx.select().from(identifiants).where(eq(identifiants.ficheId, id))).map((i) => ({ sorte: i.sorte, valeur: i.valeur })),
        consentements: (await tx.select().from(consentements).where(eq(consentements.ficheId, id)).orderBy(consentements.id)).map((c) => ({ canal: c.canal, accord: c.accord, le: c.le, source: c.source })),
        notes: (await tx.select().from(notes).where(eq(notes.ficheId, id)).orderBy(notes.creeLe)).map((n) => ({ texte: n.texte, le: n.creeLe })),
        reservations: (await tx.select().from(reservations).where(eq(reservations.clientId, id)).orderBy(reservations.debut)).map((r) => ({
          le: r.debut, couverts: r.couverts, etat: r.etat, origine: r.origine, nom: r.nom, email: r.email, telephone: r.telephone, demandes: r.demandes, depense: r.depense, prisLe: r.creeLe })),
        fileDAttente: (await tx.select().from(inscriptions).where(eq(inscriptions.clientId, id)).orderBy(inscriptions.creeLe)).map((i) => ({ le: i.creeLe, couverts: i.couverts, etat: i.etat, nom: i.nom, telephone: i.telephone })),
      };
      await noter(tx, ctx, "client.exporte", { etablissementId: e, cible: id });
      return donnees;
    });
  }

  /** Efface les données d'un client, à sa demande. On refuse tant qu'il a une réservation à venir : il faut d'abord l'annuler. */
  async effacer(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.clients, "clients.donnees", async (tx) => {
      await this.ficheDe(tx, e, id, { verrou: true });
      const [aVenir] = await tx.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.clientId, id), inArray(reservations.etat, ["confirmee", "en-attente"]), gt(reservations.debut, new Date()))).limit(1);
      if (aVenir) throw conflit("reservation-a-venir", "Ce client a une réservation à venir. Annulez-la avant d'effacer ses données.", { reservationId: aVenir.id });
      await tx.update(inscriptions).set({ etat: "annulee", termineeLe: new Date() }).where(and(eq(inscriptions.clientId, id), inArray(inscriptions.etat, ["en-attente", "prevenue"])));
      await this.effacerDans(tx, ctx.compteId, id);
      await noter(tx, ctx, "client.efface", { etablissementId: e, cible: id });
    });
  }
}
