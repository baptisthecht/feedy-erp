/**
 * La Mise en place (A21) : la liste de ce qu'il faut préparer avant le service, par poste, à cocher, avec les étiquettes.
 * Le calcul est dans mise-en-place.calcul.ts ; ici on charge les fiches, les ventes des mêmes jours, les réservations et les restes, et on garde la liste.
 */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { boolean, date, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Base, Tx } from "../../socle/base/base.js";
import { membres } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { exigerAppActive } from "../../socle/apps.js";
import { ingredients } from "../carte/schema.js";
import { calculerChiffres } from "../gestion/chiffres.calcul.js";
import { chargerCommandes, type Etablissement, nomsEquipe, reperes } from "../gestion/lecture.js";
import { ajouterJours, jourDeLaSemaine, momentLocal } from "../gestion/periode.js";
import { dans, etablissement } from "../salle/outils.js";
import type { Fiches } from "../stocks/fiches.js";
import { ecrireQuantite, type Unite } from "../stocks/calcul.js";
import { nomDe, reservationsParJour } from "./donnees.js";
import { APPS_QUOTIDIEN } from "./manifestes.js";
import { besoinsDesPlats, couvertsAttendus, dateLimite, deduireRestes, type FicheLue, parPoste, portionsParPlat, resteUtilisable, texteEtiquette } from "./mise-en-place.calcul.js";
import type { Previsions } from "./previsions.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const reglagesT = pgTable("mep_reglages", { etablissementId: uuid("etablissement_id").primaryKey(), compteId: uuid("compte_id").notNull(), conservationDefautHeures: integer("conservation_defaut_heures").notNull().default(48) });
const preparations = pgTable("mep_preparations", {
  etablissementId: uuid("etablissement_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), compteId: uuid("compte_id").notNull(),
  conservationHeures: integer("conservation_heures"), poste: text("poste"), exclu: boolean("exclu").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.etablissementId, t.ingredientId] })]);
const listes = pgTable("mep_listes", {
  etablissementId: uuid("etablissement_id").notNull(), jour: date("jour").notNull(), compteId: uuid("compte_id").notNull(), couverts: integer("couverts"),
  source: text("source").$type<"previsions" | "ventes" | "reservations" | "aucune">().notNull(), message: text("message"), creeLe: le("cree_le").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.etablissementId, t.jour] })]);
const lignesT = pgTable("mep_lignes", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), jour: date("jour").notNull(), ingredientId: uuid("ingredient_id").notNull(),
  produit: text("produit").notNull(), unite: text("unite").$type<Unite>().notNull(), poste: text("poste").notNull(), besoin: integer("besoin").notNull(), reste: integer("reste").notNull().default(0),
  aPreparer: integer("a_preparer").notNull(), affecteA: uuid("affecte_a"), faitLe: le("fait_le"), faitPar: uuid("fait_par"),
});
const restes = pgTable("mep_restes", {
  etablissementId: uuid("etablissement_id").notNull(), jour: date("jour").notNull(), ingredientId: uuid("ingredient_id").notNull(), compteId: uuid("compte_id").notNull(),
  quantite: integer("quantite").notNull(), par: uuid("par"), creeLe: le("cree_le").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.etablissementId, t.jour, t.ingredientId] })]);
const etiquettes = pgTable("mep_etiquettes", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), ligneId: uuid("ligne_id"), produit: text("produit").notNull(),
  prepareLe: le("prepare_le").notNull(), limiteLe: le("limite_le").notNull(), par: uuid("par"), parNom: text("par_nom").notNull(), texte: text("texte").notNull(),
});
const APP = APPS_QUOTIDIEN.miseEnPlace;
const estJour = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const heuresValides = (h: unknown): h is number => Number.isSafeInteger(h) && (h as number) >= 1 && (h as number) <= 8760;
const SEMAINES_DE_VENTES = 8;

export class MiseEnPlace {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly previsions: Previsions, private readonly fiches: Fiches) {}

  private async conservations(tx: Tx, e: string): Promise<{ defaut: number; parIngredient: Map<string, { conservation: number | null; poste: string | null; exclu: boolean }> }> {
    const [r] = await tx.select().from(reglagesT).where(eq(reglagesT.etablissementId, e)), ps = await tx.select().from(preparations).where(eq(preparations.etablissementId, e));
    return { defaut: r?.conservationDefautHeures ?? 48, parIngredient: new Map(ps.map((p) => [p.ingredientId, { conservation: p.conservationHeures, poste: p.poste, exclu: p.exclu }])) };
  }

  /**
   * Prépare la liste d'un jour, dans une transaction déjà ouverte. Sans `recalculer`, une liste déjà prête n'est pas touchée.
   * Avec, les quantités sont refaites, mais ce qui est déjà coché reste coché tel quel.
   */
  async preparerDans(tx: Tx, compteId: string, etab: Etablissement, jour: string, o: { recalculer?: boolean; maintenant?: Date } = {}): Promise<boolean> {
    const maintenant = o.maintenant ?? new Date();
    const [existante] = await tx.select().from(listes).where(and(eq(listes.etablissementId, etab.id), eq(listes.jour, jour)));
    if (existante && !o.recalculer) return false;

    const [prevision] = await this.previsions.calculerDans(tx, etab, [jour], maintenant);
    const reservees = (await reservationsParJour(tx, etab, jour, jour)).get(jour) ?? 0;
    // les ventes des mêmes jours de la semaine, des huit dernières semaines : leurs couverts, et la part de chaque plat
    const periode = { du: ajouterJours(jour, -7 * SEMAINES_DE_VENTES), au: ajouterJours(jour, -1) }, semaine = jourDeLaSemaine(jour), rep = reperes(etab, maintenant);
    const memes = (await chargerCommandes(tx, etab, periode)).filter((c) => momentLocal(c.ouverteLe, etab.fuseau).jour === semaine);
    const ventes = calculerChiffres(memes, { ...rep, periode });
    const couvertsDesJours = ventes.parJour.filter((j) => j.additions > 0).map((j) => j.couverts);
    const { couverts, source } = couvertsAttendus({ prevu: prevision?.prevu ? prevision.couverts.prevu : null, memesJours: couvertsDesJours, reservations: reservees });

    let message: string | null = null, prevues: ReturnType<typeof deduireRestes> = [];
    if (couverts === null) message = "Pas de prévision, pas de ventes les mêmes jours et pas de réservation : rien à calculer. La liste se fera d'elle-même quand il y aura des ventes.";
    else if (ventes.resume.couverts <= 0) message = `${couverts} couverts attendus, mais aucune vente les mêmes jours pour savoir quels plats : la liste reste vide.`;
    else {
      const portions = portionsParPlat(couverts, ventes.parPlat.map((p) => ({ platId: p.platId, quantite: p.quantite })), ventes.resume.couverts);
      const fiches: FicheLue[] = (await this.fiches.calculer(tx, etab.id, false)).map((f) => ({ platId: f.platId, nom: f.nom, poste: f.poste, ingredients: f.ingredients.map((i) => ({ ingredientId: i.ingredientId, nom: i.nom, unite: i.unite, brut: i.brut })) }));
      const calcul = besoinsDesPlats(portions, fiches), reglages = await this.conservations(tx, etab.id);
      const besoins = calcul.besoins.filter((b) => !reglages.parIngredient.get(b.ingredientId)?.exclu).map((b) => ({ ...b, poste: reglages.parIngredient.get(b.ingredientId)?.poste?.trim() || b.poste }));
      // ce qui reste : le dernier reste compté de chaque produit, s'il se conserve encore
      const rs = await tx.select().from(restes).where(and(eq(restes.etablissementId, etab.id), lt(restes.jour, jour), gte(restes.jour, ajouterJours(jour, -30))));
      const utilisables = new Map<string, number>();
      for (const r of rs.sort((a, b) => a.jour.localeCompare(b.jour))) utilisables.set(r.ingredientId, resteUtilisable(r.jour, jour, reglages.parIngredient.get(r.ingredientId)?.conservation ?? reglages.defaut) ? r.quantite : 0);
      prevues = deduireRestes(besoins, utilisables);
      if (calcul.incomplets.length) message = `Des quantités manquent dans les fiches techniques, ces ingrédients ne sont pas comptés : ${calcul.incomplets.join(" ; ")}.`;
    }

    await tx.insert(listes).values({ compteId, etablissementId: etab.id, jour, couverts, source, message }).onConflictDoUpdate({ target: [listes.etablissementId, listes.jour], set: { couverts, source, message, creeLe: maintenant } });
    const avant = await tx.select().from(lignesT).where(and(eq(lignesT.etablissementId, etab.id), eq(lignesT.jour, jour)));
    const gardees = new Set(avant.filter((l) => l.faitLe).map((l) => l.ingredientId)), nouvelles = new Set(prevues.map((p) => p.ingredientId));
    const aSupprimer = avant.filter((l) => !l.faitLe && !nouvelles.has(l.ingredientId)).map((l) => l.id);
    if (aSupprimer.length) await tx.delete(lignesT).where(inArray(lignesT.id, aSupprimer));
    for (const p of prevues) {
      if (gardees.has(p.ingredientId)) continue;
      await tx.insert(lignesT).values({ compteId, etablissementId: etab.id, jour, ingredientId: p.ingredientId, produit: p.produit, unite: p.unite, poste: p.poste, besoin: p.besoin, reste: p.reste, aPreparer: p.aPreparer })
        .onConflictDoUpdate({ target: [lignesT.etablissementId, lignesT.jour, lignesT.ingredientId], set: { produit: p.produit, unite: p.unite, poste: p.poste, besoin: p.besoin, reste: p.reste, aPreparer: p.aPreparer } });
    }
    if (!existante) await this.evenements.publier(tx, compteId, "mise-en-place", "mise-en-place.liste.prete", { etablissementId: etab.id, donnees: { jour, lignes: prevues.length, couverts, source } });
    return true;
  }

  /**
   * La liste du matin, sans action du gérant (A21-C1) : pour chaque établissement qui a la Mise en place, prépare la liste d'aujourd'hui si elle n'existe pas.
   * À appeler régulièrement par l'horloge du serveur (par exemple toutes les quinze minutes). Un établissement en erreur n'empêche pas les autres.
   */
  async tour(maintenant = new Date()): Promise<{ preparees: number; echecs: number }> {
    const cibles = (await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id FROM quotidien_mise_en_place_a_preparer()`))).rows as { compte_id: string; etablissement_id: string }[];
    let preparees = 0, echecs = 0;
    for (const c of cibles) {
      try {
        preparees += await this.base.pourCompte(c.compte_id, async (tx) => {
          await exigerAppActive(tx, c.etablissement_id, APP.cle, APP.nom);
          const etab = await etablissement(tx, c.etablissement_id);
          return (await this.preparerDans(tx, c.compte_id, etab, momentLocal(maintenant, etab.fuseau).date, { maintenant })) ? 1 : 0;
        });
      } catch (err) { echecs++; console.error(`Mise en place : l'établissement ${c.etablissement_id} n'a pas pu être traité.`, err); }
    }
    return { preparees, echecs };
  }

  /** (Re)calcule la liste d'un jour. Les lignes déjà cochées ne bougent pas. */
  async recalculer(ctx: Contexte, e: string, jour?: string, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "mise-en-place.regler", async (tx) => {
      const etab = await etablissement(tx, e), j = this.jour(jour, etab, maintenant);
      await this.preparerDans(tx, ctx.compteId, etab, j, { recalculer: true, maintenant });
      return this.vue(tx, etab, j);
    });
  }
  private jour(jour: string | undefined, etab: Etablissement, maintenant: Date): string {
    if (jour !== undefined && !estJour(jour)) throw invalide("date-invalide", "Indiquez le jour sous la forme 2026-11-14.");
    return jour ?? momentLocal(maintenant, etab.fuseau).date;
  }

  /** La liste du jour par poste, avec ce qui est fait, par qui et quand. Si l'horloge ne l'a pas encore préparée, elle l'est à l'ouverture de l'écran. */
  async liste(ctx: Contexte, e: string, jour?: string, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "mise-en-place.voir", async (tx) => {
      const etab = await etablissement(tx, e), j = this.jour(jour, etab, maintenant);
      await this.preparerDans(tx, ctx.compteId, etab, j, { maintenant });
      return this.vue(tx, etab, j);
    });
  }
  private async vue(tx: Tx, etab: Etablissement, jour: string) {
    const [l] = await tx.select().from(listes).where(and(eq(listes.etablissementId, etab.id), eq(listes.jour, jour)));
    const ls = await tx.select().from(lignesT).where(and(eq(lignesT.etablissementId, etab.id), eq(lignesT.jour, jour))), noms = await nomsEquipe(tx);
    const lignes = ls.map((x) => ({ id: x.id, ingredientId: x.ingredientId, produit: x.produit, unite: x.unite, poste: x.poste, besoin: x.besoin, reste: x.reste, aPreparer: x.aPreparer, aPreparerLisible: ecrireQuantite(x.aPreparer, x.unite),
      affecteA: x.affecteA, affecteANom: x.affecteA ? noms[x.affecteA] ?? null : null, fait: x.faitLe !== null, faitLe: x.faitLe, faitPar: x.faitPar, faitParNom: x.faitPar ? noms[x.faitPar] ?? null : null })).sort((a, b) => a.produit.localeCompare(b.produit, "fr"));
    return {
      jour, couverts: l?.couverts ?? null, source: l?.source ?? "aucune", message: l?.message ?? null, postes: parPoste(lignes),
      avancement: { faites: lignes.filter((x) => x.fait).length, total: lignes.length },
      parPersonne: [...new Set(lignes.flatMap((x) => (x.affecteA ? [x.affecteA] : [])))].map((id) => ({ membreId: id, nom: noms[id] ?? null, lignes: lignes.filter((x) => x.affecteA === id).map((x) => x.id) })),
    };
  }

  // ---------- Cocher (A21-F2), répartir (A21-F5)
  async cocher(ctx: Contexte, e: string, ligneId: string, fait = true): Promise<{ fait: boolean }> {
    return dans(this.base, ctx, e, APP, "mise-en-place.faire", async (tx) => {
      const [x] = await tx.update(lignesT).set(fait ? { faitLe: new Date(), faitPar: ctx.membreId } : { faitLe: null, faitPar: null }).where(and(eq(lignesT.id, ligneId), eq(lignesT.etablissementId, e))).returning();
      if (!x) throw introuvable("Cette ligne de la liste");
      if (fait) await this.evenements.publier(tx, ctx.compteId, "mise-en-place", "mise-en-place.ligne.faite", { etablissementId: e, donnees: { ligneId, produit: x.produit, jour: x.jour } });
      return { fait };
    });
  }
  async affecter(ctx: Contexte, e: string, ligneId: string, membreId: string | null): Promise<void> {
    await dans(this.base, ctx, e, APP, "mise-en-place.regler", async (tx) => {
      if (membreId) {
        const [m] = await tx.select({ id: membres.id }).from(membres).where(eq(membres.id, membreId));
        if (!m) throw introuvable("Cette personne");
      }
      const [x] = await tx.update(lignesT).set({ affecteA: membreId }).where(and(eq(lignesT.id, ligneId), eq(lignesT.etablissementId, e))).returning({ id: lignesT.id });
      if (!x) throw introuvable("Cette ligne de la liste");
    });
  }

  /** Ce qui reste en fin de service : il se déduira de la liste du prochain jour, tant que ça se conserve. */
  async noterReste(ctx: Contexte, e: string, r: { ingredientId: string; quantite: number; jour?: string }, maintenant = new Date()): Promise<void> {
    if (!Number.isSafeInteger(r.quantite) || r.quantite < 0) throw invalide("quantite-invalide", "Indiquez ce qui reste, en nombre entier, dans l'unité de l'ingrédient (0 s'il ne reste rien).", { champ: "quantite" });
    await dans(this.base, ctx, e, APP, "mise-en-place.faire", async (tx) => {
      const etab = await etablissement(tx, e), jour = this.jour(r.jour, etab, maintenant);
      const [i] = await tx.select({ id: ingredients.id }).from(ingredients).where(and(eq(ingredients.id, r.ingredientId), eq(ingredients.etablissementId, e)));
      if (!i) throw introuvable("Cet ingrédient");
      await tx.insert(restes).values({ compteId: ctx.compteId, etablissementId: e, jour, ingredientId: r.ingredientId, quantite: r.quantite, par: ctx.membreId })
        .onConflictDoUpdate({ target: [restes.etablissementId, restes.jour, restes.ingredientId], set: { quantite: r.quantite, par: ctx.membreId, creeLe: new Date() } });
    });
  }

  // ---------- Étiquettes (A21-F3, règle A21-R2)
  /**
   * Une étiquette en texte prêt à imprimer : le produit, la date de préparation, la date limite (préparation plus la durée de conservation réglée) et qui l'a préparé.
   * Soit pour une ligne de la liste, soit libre (un nom de produit et, au besoin, une durée).
   */
  async etiqueter(ctx: Contexte, e: string, p: { ligneId?: string; produit?: string; conservationHeures?: number }, maintenant = new Date()) {
    if (p.conservationHeures !== undefined && !heuresValides(p.conservationHeures)) throw invalide("duree-invalide", "La durée de conservation s'écrit en heures, de 1 à 8760.", { champ: "conservationHeures" });
    if (!p.ligneId && !p.produit?.trim()) throw invalide("produit-manquant", "Choisissez une ligne de la liste ou écrivez le nom du produit à étiqueter.", { champ: "produit" });
    return dans(this.base, ctx, e, APP, "mise-en-place.faire", async (tx) => {
      const etab = await etablissement(tx, e), reglages = await this.conservations(tx, e);
      let produit = p.produit?.trim() ?? "", heures = p.conservationHeures ?? reglages.defaut;
      if (p.ligneId) {
        const [l] = await tx.select().from(lignesT).where(and(eq(lignesT.id, p.ligneId), eq(lignesT.etablissementId, e)));
        if (!l) throw introuvable("Cette ligne de la liste");
        produit = l.produit; heures = p.conservationHeures ?? reglages.parIngredient.get(l.ingredientId)?.conservation ?? reglages.defaut;
      }
      const par = await nomDe(tx, ctx), limiteLe = dateLimite(maintenant, heures), texte = texteEtiquette({ produit, prepareLe: maintenant, limiteLe, par, fuseau: etab.fuseau });
      const [x] = await tx.insert(etiquettes).values({ compteId: ctx.compteId, etablissementId: e, ligneId: p.ligneId ?? null, produit, prepareLe: maintenant, limiteLe, par: ctx.membreId, parNom: par, texte }).returning({ id: etiquettes.id });
      return { id: x!.id, produit, prepareLe: maintenant, limiteLe, par, conservationHeures: heures, texte };
    });
  }

  // ---------- Réglages : durée de conservation de chaque préparation
  async reglages(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "mise-en-place.voir", async (tx) => {
      const r = await this.conservations(tx, e);
      return { conservationDefautHeures: r.defaut, preparations: [...r.parIngredient.entries()].map(([ingredientId, p]) => ({ ingredientId, conservationHeures: p.conservation, poste: p.poste, exclu: p.exclu })) };
    });
  }
  async reglerConservationParDefaut(ctx: Contexte, e: string, heures: number): Promise<void> {
    if (!heuresValides(heures)) throw invalide("duree-invalide", "La durée de conservation s'écrit en heures, de 1 à 8760.", { champ: "heures" });
    await dans(this.base, ctx, e, APP, "mise-en-place.regler", async (tx) => {
      await tx.insert(reglagesT).values({ compteId: ctx.compteId, etablissementId: e, conservationDefautHeures: heures }).onConflictDoUpdate({ target: reglagesT.etablissementId, set: { conservationDefautHeures: heures } });
    });
  }
  async reglerPreparation(ctx: Contexte, e: string, ingredientId: string, r: { conservationHeures?: number | null; poste?: string | null; exclu?: boolean }): Promise<void> {
    if (r.conservationHeures !== undefined && r.conservationHeures !== null && !heuresValides(r.conservationHeures)) throw invalide("duree-invalide", "La durée de conservation s'écrit en heures, de 1 à 8760.", { champ: "conservationHeures" });
    await dans(this.base, ctx, e, APP, "mise-en-place.regler", async (tx) => {
      const [i] = await tx.select({ id: ingredients.id }).from(ingredients).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, e)));
      if (!i) throw introuvable("Cet ingrédient");
      const champs: Partial<typeof preparations.$inferInsert> = {};
      if (r.conservationHeures !== undefined) champs.conservationHeures = r.conservationHeures;
      if (r.poste !== undefined) champs.poste = r.poste?.trim() || null;
      if (r.exclu !== undefined) champs.exclu = r.exclu;
      if (!Object.keys(champs).length) return;
      await tx.insert(preparations).values({ compteId: ctx.compteId, etablissementId: e, ingredientId, ...champs }).onConflictDoUpdate({ target: [preparations.etablissementId, preparations.ingredientId], set: champs });
    });
  }
}
