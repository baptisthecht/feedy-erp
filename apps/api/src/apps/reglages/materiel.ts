/** Le Matériel (A51) : les appareils du restaurant, leur état, et la file d'impression. */
import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { bigint, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { exigerAppActive } from "../../socle/apps.js";
import { exiger } from "../../socle/auth.js";
import type { Base, Tx } from "../../socle/base/base.js";
import { etablissements } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { additionDe } from "../salle/outils.js";
import { commandes, lignes, tables } from "../salle/schema.js";
import { reglesDuPays } from "./pays.js";
import { bon, essai, ticket } from "./ticket.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
export const appareils = pgTable("appareils", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), nom: text("nom").notNull(),
  sorte: text("sorte").$type<"imprimante" | "ecran-cuisine" | "tablette" | "telephone" | "terminal" | "borne">().notNull(), usage: text("usage").$type<"tickets" | "bons-cuisine" | "bons-bar" | null>(),
  postes: text("postes").array().notNull().default([]), adresse: text("adresse"), jeton: text("jeton").notNull(), vuLe: le("vu_le"), supprimeLe: le("supprime_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const impressions = pgTable("impressions", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: uuid("compte_id").notNull(), appareilId: uuid("appareil_id").notNull(), sorte: text("sorte").notNull(),
  contenu: text("contenu").notNull(), creeLe: le("cree_le").notNull().defaultNow(), imprimeLe: le("imprime_le"),
});

/** Un appareil qui ne s'est pas présenté depuis deux minutes est « hors ligne ». Un appareil jamais vu est « jamais connecté ». */
const HORS_LIGNE_MS = 2 * 60 * 1000;
const APP = { cle: "materiel", nom: "Le Matériel" };

/** Le code d'un appareil se recopie à la main : pas de 0, O, 1, l ni I, qui se confondent. */
const LISIBLES = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const codeAppareil = () => [...randomBytes(20)].map((o) => LISIBLES[o % LISIBLES.length]).join("").replace(/(.{5})(?=.)/g, "$1-");

export class Materiel {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {
    // Un bon de cuisine s'imprime tout seul à chaque envoi, sur les imprimantes prévues pour ça.
    evenements.ecouter("materiel", "prise-de-commande.commande.envoyee", async (tx, e) => {
      if (e.etablissementId && typeof e.donnees.commandeId === "string" && typeof e.donnees.envoi === "number") await this.imprimerBon(tx, e.compteId, e.etablissementId, e.donnees.commandeId, e.donnees.envoi);
    });
  }
  private async dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
    if (droit) exiger(ctx, droit);
    if (!ctx.etablissements.has(e)) throw introuvable("Cet établissement");
    return this.base.pourCompte(ctx.compteId, async (tx) => { await exigerAppActive(tx, e, APP.cle, APP.nom); return fn(tx); });
  }

  /** Tous les appareils, avec leur état en mots et ce qu'il faut vérifier quand l'un ne répond plus (règle A51-R1). */
  async liste(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const as = await tx.select().from(appareils).where(and(eq(appareils.etablissementId, e), isNull(appareils.supprimeLe))).orderBy(appareils.sorte, appareils.nom);
      const attente = await tx.select({ appareilId: impressions.appareilId, n: sql<number>`count(*)::int` }).from(impressions).where(isNull(impressions.imprimeLe)).groupBy(impressions.appareilId);
      const maintenant = Date.now();
      return as.map((a) => {
        const etat = !a.vuLe ? "jamais-connecte" as const : maintenant - a.vuLe.getTime() > HORS_LIGNE_MS ? "hors-ligne" as const : "en-ligne" as const;
        const n = attente.find((x) => x.appareilId === a.id)?.n ?? 0;
        return { id: a.id, nom: a.nom, sorte: a.sorte, usage: a.usage, postes: a.postes, adresse: a.adresse, etat, vuLe: a.vuLe, enAttente: n,
          aVerifier: etat === "en-ligne" ? null : a.sorte === "imprimante" ? `Vérifiez qu'elle est allumée et branchée au réseau.${n ? ` ${n} impression${n > 1 ? "s attendent" : " attend"}.` : ""}` : "Vérifiez que l'appareil est allumé et connecté à internet." };
      });
    });
  }
  /** Ajoute un appareil. Son jeton n'est montré qu'ici : c'est ce qu'on saisit dans l'appareil pour le relier. */
  async ajouter(ctx: Contexte, e: string, a: { nom: string; sorte: "imprimante" | "ecran-cuisine" | "tablette" | "telephone" | "terminal" | "borne"; usage?: "tickets" | "bons-cuisine" | "bons-bar"; postes?: string[]; adresse?: string }): Promise<{ id: string; jeton: string }> {
    if (!a.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à l'appareil, par exemple « Imprimante de la cuisine ».");
    if (a.sorte === "imprimante" && !a.usage) throw invalide("usage-manquant", "Dites à quoi sert cette imprimante : tickets, bons de cuisine ou bons du bar.");
    try {
      return await this.dans(ctx, e, "materiel.gerer", async (tx) => {
        const [x] = await tx.insert(appareils).values({ compteId: ctx.compteId, etablissementId: e, nom: a.nom.trim(), sorte: a.sorte, usage: a.sorte === "imprimante" ? a.usage : null, postes: a.postes ?? [], adresse: a.adresse?.trim() || null, jeton: codeAppareil() })
          .returning({ id: appareils.id, jeton: appareils.jeton });
        await noter(tx, ctx, "materiel.appareil.ajoute", { etablissementId: e, cible: a.nom.trim() });
        return x!;
      });
    } catch (err) { if (codePg(err) === "23505") throw conflit("nom-pris", "Un appareil porte déjà ce nom."); throw err; }
  }
  /** Le bouton « Régler » : changer le nom, l'usage ou les postes d'un appareil. */
  async regler(ctx: Contexte, e: string, appareilId: string, m: { nom?: string; usage?: "tickets" | "bons-cuisine" | "bons-bar"; postes?: string[]; adresse?: string }): Promise<void> {
    if (m.nom !== undefined && !m.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à l'appareil.");
    try {
      await this.dans(ctx, e, "materiel.gerer", async (tx) => {
        const champs = { ...(m.nom !== undefined && { nom: m.nom.trim() }), ...(m.usage !== undefined && { usage: m.usage }), ...(m.postes !== undefined && { postes: m.postes }), ...(m.adresse !== undefined && { adresse: m.adresse.trim() || null }) };
        const r = Object.keys(champs).length ? await tx.update(appareils).set(champs).where(and(eq(appareils.id, appareilId), eq(appareils.etablissementId, e), isNull(appareils.supprimeLe))).returning({ id: appareils.id }) : [{ id: appareilId }];
        if (!r.length) throw introuvable("Cet appareil");
      });
    } catch (err) { if (codePg(err) === "23505") throw conflit("nom-pris", "Un appareil porte déjà ce nom."); throw err; }
  }
  async retirer(ctx: Contexte, e: string, appareilId: string): Promise<void> {
    await this.dans(ctx, e, "materiel.gerer", async (tx) => {
      const [a] = await tx.update(appareils).set({ supprimeLe: new Date() }).where(and(eq(appareils.id, appareilId), eq(appareils.etablissementId, e), isNull(appareils.supprimeLe))).returning({ nom: appareils.nom });
      if (!a) throw introuvable("Cet appareil");
      await noter(tx, ctx, "materiel.appareil.retire", { etablissementId: e, cible: a.nom });
    });
  }
  /** Le bouton « Tester » : envoie un essai à l'imprimante. */
  async tester(ctx: Contexte, e: string, appareilId: string): Promise<void> {
    await this.dans(ctx, e, "materiel.gerer", async (tx) => {
      const [a] = await tx.select().from(appareils).where(and(eq(appareils.id, appareilId), eq(appareils.etablissementId, e), isNull(appareils.supprimeLe)));
      if (!a) throw introuvable("Cet appareil");
      if (a.sorte !== "imprimante") throw invalide("pas-une-imprimante", "Seule une imprimante peut imprimer un essai.");
      await tx.insert(impressions).values({ compteId: ctx.compteId, appareilId, sorte: "essai", contenu: essai(a.nom) });
    });
  }
  /** Imprime le ticket d'une commande sur l'imprimante des tickets. */
  async imprimerTicket(ctx: Contexte, e: string, commandeId: string): Promise<{ contenu: string; imprimantes: number }> {
    return this.dans(ctx, e, null, async (tx) => {
      const [c] = await tx.select({ c: commandes, table: tables.nom }).from(commandes).leftJoin(tables, eq(tables.id, commandes.tableId)).where(and(eq(commandes.id, commandeId), eq(commandes.etablissementId, e)));
      if (!c) throw introuvable("Cette commande");
      const [etab] = await tx.select().from(etablissements).where(eq(etablissements.id, e));
      const a = await additionDe(tx, commandeId);
      const contenu = ticket({
        etablissement: { ...etab!, libelleNumero: reglesDuPays(etab!.pays).numero === "numéro SIRET" ? "SIRET" : "N° d'entreprise" }, table: c.table, numero: c.c.numero, le: new Date(), fuseau: etab!.fuseau,
        lignes: a.lignes.filter((l) => ["envoyee", "en-preparation", "prete", "servie"].includes(l.etat)).map((l) => ({ nom: l.nom, quantite: l.quantite, prixUnitaire: l.prixUnitaire, options: l.options.map((o) => o.nom), offert: l.offert })),
        addition: a.addition,
      });
      const cibles = await tx.select({ id: appareils.id }).from(appareils).where(and(eq(appareils.etablissementId, e), eq(appareils.usage, "tickets"), isNull(appareils.supprimeLe)));
      if (cibles.length) await tx.insert(impressions).values(cibles.map((x) => ({ compteId: ctx.compteId, appareilId: x.id, sorte: "ticket", contenu })));
      return { contenu, imprimantes: cibles.length };
    });
  }
  private async imprimerBon(tx: Tx, compteId: string, e: string, commandeId: string, envoi: number): Promise<void> {
    const cibles = await tx.select().from(appareils).where(and(eq(appareils.etablissementId, e), sql`${appareils.usage} IN ('bons-cuisine', 'bons-bar')`, isNull(appareils.supprimeLe)));
    if (!cibles.length) return;
    const [c] = await tx.select({ numero: commandes.numero, allergies: commandes.allergies, table: tables.nom }).from(commandes).leftJoin(tables, eq(tables.id, commandes.tableId)).where(eq(commandes.id, commandeId));
    const [etab] = await tx.select({ fuseau: etablissements.fuseau }).from(etablissements).where(eq(etablissements.id, e));
    const ls = await tx.select().from(lignes).where(and(eq(lignes.commandeId, commandeId), eq(lignes.envoi, envoi))).orderBy(lignes.creeLe);
    for (const a of cibles) {
      // une imprimante sans poste reçoit tout ; sinon seulement les plats de ses postes
      const miennes = ls.filter((l) => !a.postes.length || (l.poste !== null && a.postes.includes(l.poste)));
      if (!miennes.length) continue;
      await tx.insert(impressions).values({ compteId, appareilId: a.id, sorte: "bon", contenu: bon({ table: c?.table ?? null, numero: c?.numero ?? 0, envoi, le: new Date(), fuseau: etab!.fuseau, allergies: c?.allergies ?? null,
        lignes: miennes.map((l) => ({ nom: l.nom, quantite: l.quantite, options: l.options.map((o) => o.nom), note: l.note, couvert: l.couvert })) }) });
    }
  }

  /**
   * Un appareil se présente avec son jeton : on note qu'il est là, et on lui donne ce qu'il doit imprimer.
   * C'est l'appareil qui vient chercher son travail : un navigateur ne peut pas parler à une imprimante du réseau.
   */
  async presenter(jeton: string, o: { imprimes?: number[] } = {}): Promise<{ impressions: { id: number; sorte: string; contenu: string }[] }> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, appareil_id FROM appareil_du_jeton(${jeton})`));
    const a = r.rows[0] as { compte_id: string; appareil_id: string } | undefined;
    if (!a) throw introuvable("Cet appareil");
    return this.base.pourCompte(a.compte_id, async (tx) => {
      await tx.update(appareils).set({ vuLe: new Date() }).where(eq(appareils.id, a.appareil_id));
      if (o.imprimes?.length) await tx.update(impressions).set({ imprimeLe: new Date() }).where(and(eq(impressions.appareilId, a.appareil_id), inArray(impressions.id, o.imprimes)));
      return { impressions: await tx.select({ id: impressions.id, sorte: impressions.sorte, contenu: impressions.contenu }).from(impressions).where(and(eq(impressions.appareilId, a.appareil_id), isNull(impressions.imprimeLe))).orderBy(impressions.id).limit(20) };
    });
  }
}
