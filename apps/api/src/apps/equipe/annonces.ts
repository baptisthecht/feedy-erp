/** L'app Annonces (A32) : ce que l'équipe doit voir en début de service. Les ruptures de la Carte s'y ajoutent toutes seules. */
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenement, Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { APPS, dans, reglagesDe, regler } from "./outils.js";
import { annonces, fiches, lectures } from "./schema.js";

export type Cible = "tous" | "salle" | "cuisine";
export interface AnnonceSaisie { titre: string; texte?: string; cible?: Cible; importante?: boolean; sorte?: "consigne" | "plat-du-jour"; debut?: Date | null; fin?: Date | null }
type Annonce = typeof annonces.$inferSelect;
const PUBLIER = "annonces.publier";
const HEURE = 3_600_000;

/** À qui va une annonce : la salle, la cuisine, ou tout le monde. Une personne sans secteur (le gérant, un responsable) les voit toutes. */
export const concerne = (cible: Cible, secteur: "salle" | "cuisine" | null): boolean => cible === "tous" || secteur === null || cible === secteur;
/** Le secteur d'une personne : celui de sa fiche, sinon celui de son rôle. */
export const secteurDe = (fiche: "salle" | "cuisine" | null | undefined, roleCle: string | null): "salle" | "cuisine" | null => fiche ?? (roleCle === "cuisine" ? "cuisine" : roleCle === "serveur" ? "salle" : null);

export class Annonces {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {
    // Les ruptures, les retours et les remplacements de la Carte deviennent des annonces (fonction A32-F6). Le texte vient de la Carte.
    evenements.ecouter("annonces", "carte.ingredient.rupture", (tx, e) => this.depuisLaCarte(tx, e, "rupture"));
    evenements.ecouter("annonces", "carte.ingredient.retour", (tx, e) => this.depuisLaCarte(tx, e, "retour"));
    evenements.ecouter("annonces", "carte.plat.reactive", (tx, e) => this.depuisLaCarte(tx, e, "remplacement"));
  }

  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APPS.annonces, droit, fn); }

  private async depuisLaCarte(tx: Tx, e: Evenement, sorte: "rupture" | "retour" | "remplacement"): Promise<void> {
    const message = typeof e.donnees.message === "string" ? e.donnees.message.trim() : "";
    if (!e.etablissementId || !message) return;
    const reference = typeof e.donnees.ingredientId === "string" ? e.donnees.ingredientId : typeof e.donnees.platId === "string" ? e.donnees.platId : null;
    const titre = sorte === "rupture" ? `Rupture${typeof e.donnees.ingredient === "string" ? ` : ${e.donnees.ingredient}` : ""}` : sorte === "retour" ? `De retour${typeof e.donnees.ingredient === "string" ? ` : ${e.donnees.ingredient}` : ""}` : "Remplacement";
    // l'ingrédient est de retour : l'annonce de sa rupture se referme
    if (sorte === "retour" && reference) await tx.update(annonces).set({ fin: e.creeLe }).where(and(eq(annonces.etablissementId, e.etablissementId), eq(annonces.origine, "carte"), eq(annonces.sorte, "rupture"), eq(annonces.reference, reference), sql`(${annonces.fin} IS NULL OR ${annonces.fin} > ${e.creeLe.toISOString()}::timestamptz)`));
    // une rupture reste affichée jusqu'au retour ; un retour ou un remplacement, le temps du service
    await tx.insert(annonces).values({ compteId: e.compteId, etablissementId: e.etablissementId, titre, texte: message, sorte, origine: "carte", reference, debut: e.creeLe, fin: sorte === "rupture" ? null : new Date(e.creeLe.getTime() + 12 * HEURE) });
  }
  private async secteur(tx: Tx, ctx: Contexte, e: string) {
    const [f] = await tx.select({ secteur: fiches.secteur }).from(fiches).where(and(eq(fiches.etablissementId, e), eq(fiches.membreId, ctx.membreId)));
    return secteurDe(f?.secteur, ctx.roleCle);
  }
  private verifier(p: Partial<AnnonceSaisie>, partiel = false): void {
    if ((!partiel || p.titre !== undefined) && !p.titre?.trim()) throw invalide("titre-manquant", "Donnez un titre à l'annonce.");
    if (p.cible !== undefined && !["tous", "salle", "cuisine"].includes(p.cible)) throw invalide("cible-inconnue", "Choisissez : toute l'équipe, la salle ou la cuisine.");
    if (p.sorte !== undefined && !["consigne", "plat-du-jour"].includes(p.sorte)) throw invalide("sorte-inconnue", "Choisissez : consigne ou plat du jour.");
    for (const d of [p.debut, p.fin]) if (d !== null && d !== undefined && (!(d instanceof Date) || Number.isNaN(d.getTime()))) throw invalide("date-invalide", "Indiquez une date et une heure valides.");
  }

  // ---------- Publier
  /** Publie une annonce : tout de suite, ou programmée (« debut »), avec ou sans date de fin. */
  async publier(ctx: Contexte, e: string, p: AnnonceSaisie): Promise<string> {
    this.verifier(p);
    const debut = p.debut ?? new Date();
    if (p.fin && p.fin <= debut) throw invalide("dates-inversees", "L'annonce doit finir après avoir commencé.");
    return this.dans(ctx, e, PUBLIER, async (tx) => {
      const [a] = await tx.insert(annonces).values({ compteId: ctx.compteId, etablissementId: e, titre: p.titre.trim(), texte: p.texte?.trim() ?? "", cible: p.cible ?? "tous", importante: p.importante ?? false, sorte: p.sorte ?? "consigne", debut, fin: p.fin ?? null, par: ctx.membreId }).returning({ id: annonces.id });
      await this.evenements.publier(tx, ctx.compteId, "annonces", "annonces.annonce.publiee", { etablissementId: e, donnees: { annonceId: a!.id, cible: p.cible ?? "tous", importante: p.importante ?? false, debut: debut.toISOString() } });
      return a!.id;
    });
  }
  async modifier(ctx: Contexte, e: string, annonceId: string, p: Partial<AnnonceSaisie>): Promise<void> {
    this.verifier(p, true);
    await this.dans(ctx, e, PUBLIER, async (tx) => {
      const [a] = await tx.update(annonces).set({ ...(p.titre !== undefined && { titre: p.titre.trim() }), ...(p.texte !== undefined && { texte: p.texte.trim() }), ...(p.cible !== undefined && { cible: p.cible }), ...(p.importante !== undefined && { importante: p.importante }),
        ...(p.sorte !== undefined && { sorte: p.sorte }), ...(p.debut && { debut: p.debut }), ...(p.fin !== undefined && { fin: p.fin }) }).where(and(eq(annonces.id, annonceId), eq(annonces.etablissementId, e), isNull(annonces.supprimeLe))).returning();
      if (!a) throw introuvable("Cette annonce");
      if (a.fin && a.fin <= a.debut) throw invalide("dates-inversees", "L'annonce doit finir après avoir commencé.");
    });
  }
  async retirer(ctx: Contexte, e: string, annonceId: string): Promise<void> {
    await this.dans(ctx, e, PUBLIER, async (tx) => {
      const [a] = await tx.update(annonces).set({ supprimeLe: new Date() }).where(and(eq(annonces.id, annonceId), eq(annonces.etablissementId, e), isNull(annonces.supprimeLe))).returning({ titre: annonces.titre });
      if (!a) throw introuvable("Cette annonce");
      await noter(tx, ctx, "annonces.retiree", { etablissementId: e, cible: a.titre });
    });
  }
  /** Les annonces importantes doivent-elles être lues avant de commencer ? */
  async regler(ctx: Contexte, e: string, p: { obligatoires: boolean }): Promise<void> {
    await this.dans(ctx, e, PUBLIER, (tx) => regler(tx, ctx.compteId, e, { annonces: { obligatoires: p.obligatoires } }));
  }

  // ---------- Lire
  private vue(a: Annonce, lue: boolean, maintenant: Date) {
    return { id: a.id, titre: a.titre, texte: a.texte, sorte: a.sorte, cible: a.cible, importante: a.importante, origine: a.origine, debut: a.debut, fin: a.fin, lue,
      etat: a.debut > maintenant ? "programmee" as const : a.fin && a.fin <= maintenant ? "terminee" as const : "en-cours" as const };
  }
  /**
   * La prise de poste : les annonces en cours qui concernent la personne, les importantes et les non lues d'abord (fonction A32-F2).
   * « peutCommencer » est faux tant qu'une annonce importante n'est pas lue (règle A32-R1), si le restaurant a gardé cette obligation.
   */
  async priseDePoste(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const maintenant = new Date(), secteur = await this.secteur(tx, ctx, e), r = await reglagesDe(tx, e);
      const as = await tx.select().from(annonces).where(and(eq(annonces.etablissementId, e), isNull(annonces.supprimeLe), sql`${annonces.debut} <= ${maintenant}`, sql`(${annonces.fin} IS NULL OR ${annonces.fin} > ${maintenant})`)).orderBy(desc(annonces.debut));
      const lues = new Set((await tx.select({ id: lectures.annonceId }).from(lectures).where(eq(lectures.membreId, ctx.membreId))).map((l) => l.id));
      const vues = as.filter((a) => concerne(a.cible, secteur)).map((a) => this.vue(a, lues.has(a.id), maintenant));
      const rang = (a: (typeof vues)[number]) => (a.importante && !a.lue ? 0 : !a.lue ? 1 : 2);
      const aLire = vues.filter((a) => a.importante && !a.lue).map((a) => a.id);
      return { annonces: vues.sort((a, b) => rang(a) - rang(b)), aLire, peutCommencer: !r.annonces.obligatoires || aLire.length === 0 };
    });
  }
  /** Accuse lecture d'une annonce (fonction A32-F3). */
  async lire(ctx: Contexte, e: string, annonceId: string): Promise<void> {
    await this.dans(ctx, e, null, async (tx) => {
      const [a] = await tx.select().from(annonces).where(and(eq(annonces.id, annonceId), eq(annonces.etablissementId, e), isNull(annonces.supprimeLe)));
      if (!a || !concerne(a.cible, await this.secteur(tx, ctx, e))) throw introuvable("Cette annonce");
      await tx.insert(lectures).values({ compteId: ctx.compteId, annonceId, membreId: ctx.membreId }).onConflictDoNothing();
    });
  }
  /** Toutes les annonces pour celui qui les publie : programmées, en cours, terminées, avec le nombre de lectures. */
  async toutes(ctx: Contexte, e: string) {
    return this.dans(ctx, e, PUBLIER, async (tx) => {
      const maintenant = new Date();
      const as = await tx.select().from(annonces).where(and(eq(annonces.etablissementId, e), isNull(annonces.supprimeLe))).orderBy(desc(annonces.debut)).limit(200);
      const n = await tx.execute(sql`SELECT l.annonce_id AS id, count(*)::int AS n FROM annonce_lectures l JOIN annonce_annonces a ON a.id = l.annonce_id WHERE a.etablissement_id = ${e}::uuid GROUP BY l.annonce_id`);
      const lus = new Map((n.rows as { id: string; n: number }[]).map((x) => [x.id, x.n]));
      return as.map((a) => ({ ...this.vue(a, false, maintenant), lectures: lus.get(a.id) ?? 0 }));
    });
  }
  /** Qui a lu une annonce, et qui non, parmi les personnes qu'elle concerne (règle A32-R2). */
  async lecteurs(ctx: Contexte, e: string, annonceId: string) {
    return this.dans(ctx, e, PUBLIER, async (tx) => {
      const [a] = await tx.select().from(annonces).where(and(eq(annonces.id, annonceId), eq(annonces.etablissementId, e)));
      if (!a) throw introuvable("Cette annonce");
      const r = await tx.execute(sql`SELECT m.id AS "membreId", u.nom, ro.cle AS "roleCle", f.secteur, l.lu_le AS "luLe"
        FROM membres m JOIN membre_etablissements me ON me.membre_id = m.id JOIN utilisateurs u ON u.id = m.utilisateur_id JOIN roles ro ON ro.id = m.role_id
        LEFT JOIN equipe_fiches f ON f.membre_id = m.id AND f.etablissement_id = me.etablissement_id LEFT JOIN annonce_lectures l ON l.membre_id = m.id AND l.annonce_id = ${annonceId}::uuid
        WHERE me.etablissement_id = ${e}::uuid AND (m.actif OR l.lu_le IS NOT NULL) ORDER BY u.nom`);
      const gens = (r.rows as { membreId: string; nom: string; roleCle: string | null; secteur: "salle" | "cuisine" | null; luLe: Date | null }[]).filter((g) => g.luLe || concerne(a.cible, secteurDe(g.secteur, g.roleCle)));
      return { annonceId, titre: a.titre, ontLu: gens.filter((g) => g.luLe).map((g) => ({ membreId: g.membreId, nom: g.nom, luLe: new Date(g.luLe!) })), pasLu: gens.filter((g) => !g.luLe).map((g) => ({ membreId: g.membreId, nom: g.nom })) };
    });
  }
}
