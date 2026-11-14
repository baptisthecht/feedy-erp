/** L'app Carte (A24) : catégories, ingrédients, plats, options, plats épuisés, ruptures et réactivations. */
import { estAllergene } from "@feedy/core";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import { exiger } from "../../socle/auth.js";
import type { Base, Tx } from "../../socle/base/base.js";
import { etablissements } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { categories, type Disponibilite, groupes, ingredients, options, platIngredients, plats, reactivations, traductions } from "./schema.js";
import { calculerCarte, phraseRupture, type PlatVu, pourClients } from "./vue.js";

export interface PlatSaisi {
  nom: string;
  /** En centimes, toutes taxes comprises. */
  prixSurPlace: number;
  prixEmporter?: number | null;
  prixLivraison?: number | null;
  description?: string;
  categorieId?: string | null;
  familleTva?: "plat" | "boisson" | "alcool";
  poste?: string | null;
  photo?: string | null;
  enVente?: boolean;
  /** Quand le plat est proposé (jours 1 à 7, heures « 12:00 »). Vide ou null : toujours. */
  disponibilite?: Disponibilite | null;
  /** Les ingrédients du plat. Remplace la liste entière quand il est donné. */
  ingredients?: { id: string; indispensable?: boolean }[];
  /** Les choix proposés au client. Remplace la liste entière quand elle est donnée. */
  groupes?: { nom: string; choixMin?: number; choixMax?: number; options: { nom: string; supplement?: number; ingredientId?: string | null }[] }[];
}

const prix = (v: unknown, champ: string) => {
  if (v !== null && v !== undefined && (!Number.isSafeInteger(v) || (v as number) < 0)) throw invalide("prix-invalide", `Le prix « ${champ} » doit être un montant en centimes, positif.`, { champ });
};

export class Carte {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {}

  /** Ouvre une transaction dans l'établissement, après avoir vérifié l'accès, le droit et que la Carte est active. */
  private async dans<T>(ctx: Contexte, etablissementId: string, droit: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
    if (droit) exiger(ctx, droit);
    if (!ctx.etablissements.has(etablissementId)) throw introuvable("Cet établissement");
    return this.base.pourCompte(ctx.compteId, async (tx) => {
      await exigerAppActive(tx, etablissementId, "carte", "La Carte");
      return fn(tx);
    });
  }
  private publier(tx: Tx, ctx: { compteId: string }, etablissementId: string, type: string, donnees: Record<string, unknown>) {
    return this.evenements.publier(tx, ctx.compteId, "carte", type, { etablissementId, donnees });
  }

  // ---------- Catégories
  async creerCategorie(ctx: Contexte, etablissementId: string, nom: string): Promise<string> {
    if (!nom.trim()) throw invalide("nom-manquant", "Donnez un nom à la catégorie.");
    try {
      return await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
        const [n] = await tx.select({ n: sql<number>`coalesce(max(${categories.ordre}), 0)::int` }).from(categories).where(eq(categories.etablissementId, etablissementId));
        const [c] = await tx.insert(categories).values({ compteId: ctx.compteId, etablissementId, nom: nom.trim(), ordre: (n?.n ?? 0) + 1 }).returning({ id: categories.id });
        return c!.id;
      });
    } catch (e) {
      if (codePg(e) === "23505") throw conflit("nom-pris", "Une catégorie porte déjà ce nom.");
      throw e;
    }
  }
  categories(ctx: Contexte, etablissementId: string) {
    return this.dans(ctx, etablissementId, null, (tx) => tx.select({ id: categories.id, nom: categories.nom, ordre: categories.ordre }).from(categories).where(eq(categories.etablissementId, etablissementId)).orderBy(categories.ordre));
  }

  // ---------- Ingrédients : ce sont eux qui portent les allergènes
  async creerIngredient(ctx: Contexte, etablissementId: string, i: { nom: string; allergenes?: string[] }): Promise<string> {
    if (!i.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à l'ingrédient.");
    const allergenes = this.allergenes(i.allergenes ?? []);
    try {
      return await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
        const [x] = await tx.insert(ingredients).values({ compteId: ctx.compteId, etablissementId, nom: i.nom.trim(), allergenes }).returning({ id: ingredients.id });
        return x!.id;
      });
    } catch (e) {
      if (codePg(e) === "23505") throw conflit("nom-pris", "Un ingrédient porte déjà ce nom.");
      throw e;
    }
  }
  /** Changer les allergènes d'un ingrédient change ceux de tous les plats qui en contiennent. */
  async reglerAllergenes(ctx: Contexte, etablissementId: string, ingredientId: string, liste: string[]): Promise<void> {
    const allergenes = this.allergenes(liste);
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const [i] = await tx.update(ingredients).set({ allergenes }).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, etablissementId))).returning({ nom: ingredients.nom });
      if (!i) throw introuvable("Cet ingrédient");
      await noter(tx, ctx, "carte.ingredient.allergenes", { etablissementId, cible: i.nom, donnees: { allergenes } });
      await this.publier(tx, ctx, etablissementId, "carte.plat.modifie", { ingredientId });
    });
  }
  private allergenes(liste: string[]): string[] {
    const inconnus = liste.filter((a) => !estAllergene(a));
    if (inconnus.length) throw invalide("allergene-inconnu", `Cet allergène n'est pas dans la liste des 14 : ${inconnus.join(", ")}.`);
    return [...new Set(liste)];
  }
  /** Les ingrédients, avec leur état et les plats qui en contiennent. */
  ingredients(ctx: Contexte, etablissementId: string) {
    return this.dans(ctx, etablissementId, null, async (tx) => {
      const is = await tx.select().from(ingredients).where(eq(ingredients.etablissementId, etablissementId)).orderBy(ingredients.nom);
      const ls = await tx.select({ ingredientId: platIngredients.ingredientId, nom: plats.nom }).from(platIngredients).innerJoin(plats, eq(plats.id, platIngredients.platId))
        .where(and(eq(plats.etablissementId, etablissementId), isNull(plats.supprimeLe)));
      // un ingrédient peut aussi n'être lié à un plat que par une option (un supplément)
      const os = await tx.select({ ingredientId: options.ingredientId, option: options.nom, plat: plats.nom }).from(options).innerJoin(groupes, eq(groupes.id, options.groupeId)).innerJoin(plats, eq(plats.id, groupes.platId))
        .where(and(eq(plats.etablissementId, etablissementId), isNull(plats.supprimeLe)));
      return is.map((i) => ({ id: i.id, nom: i.nom, allergenes: i.allergenes, enRupture: i.enRupture, ruptureLe: i.ruptureLe, plats: ls.filter((l) => l.ingredientId === i.id).map((l) => l.nom).sort(),
        options: os.filter((o) => o.ingredientId === i.id).map((o) => `${o.option} (${o.plat})`).sort() }));
    });
  }

  // ---------- Plats
  /** Un plat créé avec un nom et un prix est vendable ; tout le reste est facultatif (critère A24-C2). */
  async creerPlat(ctx: Contexte, etablissementId: string, p: PlatSaisi): Promise<string> {
    this.verifier(p);
    return this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const [n] = await tx.select({ n: sql<number>`coalesce(max(${plats.ordre}), 0)::int` }).from(plats).where(eq(plats.etablissementId, etablissementId));
      const [x] = await tx.insert(plats).values({
        compteId: ctx.compteId, etablissementId, nom: p.nom.trim(), description: p.description?.trim() ?? "", prixSurPlace: p.prixSurPlace, prixEmporter: p.prixEmporter ?? null, prixLivraison: p.prixLivraison ?? null,
        categorieId: p.categorieId ?? null, familleTva: p.familleTva ?? "plat", poste: p.poste ?? null, photo: p.photo ?? null, enVente: p.enVente ?? true, ordre: (n?.n ?? 0) + 1, disponibilite: p.disponibilite ?? null,
      }).returning({ id: plats.id });
      await this.composer(tx, ctx, etablissementId, x!.id, p);
      await noter(tx, ctx, "carte.plat.cree", { etablissementId, cible: p.nom.trim(), donnees: { prixSurPlace: p.prixSurPlace } });
      await this.publier(tx, ctx, etablissementId, "carte.plat.modifie", { platId: x!.id });
      return x!.id;
    });
  }
  async modifierPlat(ctx: Contexte, etablissementId: string, platId: string, p: Partial<PlatSaisi>): Promise<void> {
    this.verifier(p, true);
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const avant = await this.plat(tx, etablissementId, platId);
      const champs = {
        ...(p.nom !== undefined && { nom: p.nom.trim() }), ...(p.description !== undefined && { description: p.description.trim() }), ...(p.prixSurPlace !== undefined && { prixSurPlace: p.prixSurPlace }),
        ...(p.prixEmporter !== undefined && { prixEmporter: p.prixEmporter }), ...(p.prixLivraison !== undefined && { prixLivraison: p.prixLivraison }), ...(p.categorieId !== undefined && { categorieId: p.categorieId }),
        ...(p.familleTva !== undefined && { familleTva: p.familleTva }), ...(p.poste !== undefined && { poste: p.poste }), ...(p.photo !== undefined && { photo: p.photo }), ...(p.enVente !== undefined && { enVente: p.enVente }), ...(p.disponibilite !== undefined && { disponibilite: p.disponibilite }),
      };
      if (Object.keys(champs).length) await tx.update(plats).set(champs).where(eq(plats.id, platId));
      await this.composer(tx, ctx, etablissementId, platId, p);
      // un changement de prix est une action sensible : on garde l'ancien et le nouveau (historique des prix, A24-F16)
      if (p.prixSurPlace !== undefined && p.prixSurPlace !== avant.prixSurPlace)
        await noter(tx, ctx, "carte.plat.prix", { etablissementId, cible: avant.nom, donnees: { avant: avant.prixSurPlace, apres: p.prixSurPlace } });
      await this.publier(tx, ctx, etablissementId, "carte.plat.modifie", { platId });
    });
  }
  private verifier(p: Partial<PlatSaisi>, partiel = false): void {
    if (!partiel || p.nom !== undefined) if (!p.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom au plat.");
    if (!partiel && p.prixSurPlace === undefined) throw invalide("prix-manquant", "Indiquez le prix sur place, par exemple 19,50.", { champ: "prixSurPlace" });
    prix(p.prixSurPlace, "sur place"); prix(p.prixEmporter, "à emporter"); prix(p.prixLivraison, "en livraison");
    const d = p.disponibilite;
    if (d) {
      const heure = (h?: string) => h === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
      if (!heure(d.de) || !heure(d.a) || (d.jours ?? []).some((j) => !Number.isInteger(j) || j < 1 || j > 7)) throw invalide("disponibilite-invalide", "Indiquez les heures sous la forme 12:00, et les jours de lundi à dimanche.");
      if (d.de && d.a && d.de >= d.a) throw invalide("disponibilite-invalide", "L'heure de fin doit venir après l'heure de début.");
    }
    for (const g of p.groupes ?? []) {
      const min = g.choixMin ?? 0, max = g.choixMax ?? 1;
      if (!g.nom.trim() || !g.options.length) throw invalide("groupe-invalide", "Chaque groupe de choix a un nom et au moins une option.");
      if (min > max || max < 1 || min > g.options.length) throw invalide("groupe-invalide", `Le groupe « ${g.nom} » demande plus de choix qu'il n'en propose.`);
      for (const o of g.options) { if (!o.nom.trim()) throw invalide("groupe-invalide", `Une option du groupe « ${g.nom} » n'a pas de nom.`); prix(o.supplement, `supplément ${o.nom}`); }
    }
  }
  /** Remplace les ingrédients et les choix du plat, quand ils sont donnés. */
  private async composer(tx: Tx, ctx: Contexte, etablissementId: string, platId: string, p: Partial<PlatSaisi>): Promise<void> {
    const ids = [...new Set([...(p.ingredients ?? []).map((i) => i.id), ...(p.groupes ?? []).flatMap((g) => g.options.map((o) => o.ingredientId).filter((x): x is string => !!x))])];
    if (ids.length) {
      const connus = await tx.select({ id: ingredients.id }).from(ingredients).where(and(eq(ingredients.etablissementId, etablissementId), inArray(ingredients.id, ids)));
      if (connus.length !== ids.length) throw introuvable("Un des ingrédients");
    }
    if (p.ingredients) {
      await tx.delete(platIngredients).where(eq(platIngredients.platId, platId));
      const uniques = [...new Map(p.ingredients.map((i) => [i.id, i])).values()];
      if (uniques.length) await tx.insert(platIngredients).values(uniques.map((i) => ({ compteId: ctx.compteId, platId, ingredientId: i.id, indispensable: i.indispensable ?? true })));
    }
    if (p.groupes) {
      await tx.delete(groupes).where(eq(groupes.platId, platId));
      for (const [gi, g] of p.groupes.entries()) {
        const [x] = await tx.insert(groupes).values({ compteId: ctx.compteId, platId, nom: g.nom.trim(), choixMin: g.choixMin ?? 0, choixMax: g.choixMax ?? 1, ordre: gi }).returning({ id: groupes.id });
        await tx.insert(options).values(g.options.map((o, oi) => ({ compteId: ctx.compteId, groupeId: x!.id, nom: o.nom.trim(), supplement: o.supplement ?? 0, ingredientId: o.ingredientId ?? null, ordre: oi })));
      }
    }
  }
  private async plat(tx: Tx, etablissementId: string, platId: string) {
    const [p] = await tx.select().from(plats).where(and(eq(plats.id, platId), eq(plats.etablissementId, etablissementId), isNull(plats.supprimeLe)));
    if (!p) throw introuvable("Ce plat");
    return p;
  }

  /** Met un plat à la Corbeille. Il n'est jamais effacé d'un geste (exigence G-12) et peut en revenir. */
  async supprimerPlat(ctx: Contexte, etablissementId: string, platId: string): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const p = await this.plat(tx, etablissementId, platId);
      await tx.update(plats).set({ supprimeLe: new Date() }).where(eq(plats.id, platId));
      await noter(tx, ctx, "carte.plat.corbeille", { etablissementId, cible: p.nom });
      await this.publier(tx, ctx, etablissementId, "carte.plat.modifie", { platId });
    });
  }
  async restaurerPlat(ctx: Contexte, etablissementId: string, platId: string): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const [p] = await tx.update(plats).set({ supprimeLe: null }).where(and(eq(plats.id, platId), eq(plats.etablissementId, etablissementId))).returning({ nom: plats.nom });
      if (!p) throw introuvable("Ce plat");
      await noter(tx, ctx, "carte.plat.restaure", { etablissementId, cible: p.nom });
      await this.publier(tx, ctx, etablissementId, "carte.plat.modifie", { platId });
    });
  }
  corbeille(ctx: Contexte, etablissementId: string) {
    return this.dans(ctx, etablissementId, "carte.modifier", (tx) => tx.select({ id: plats.id, nom: plats.nom, supprimeLe: plats.supprimeLe }).from(plats)
      .where(and(eq(plats.etablissementId, etablissementId), sql`${plats.supprimeLe} IS NOT NULL`)).orderBy(plats.nom));
  }

  /** « Épuisé aujourd'hui » : vaut jusqu'à la fin de la journée de l'établissement, puis le plat revient tout seul. */
  async epuiser(ctx: Contexte, etablissementId: string, platId: string, epuise = true): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.epuiser", async (tx) => {
      const p = await this.plat(tx, etablissementId, platId);
      await tx.update(plats).set({ epuiseLe: epuise ? await this.aujourdhui(tx, etablissementId) : null }).where(eq(plats.id, platId));
      await noter(tx, ctx, epuise ? "carte.plat.epuise" : "carte.plat.remis", { etablissementId, cible: p.nom });
      await this.publier(tx, ctx, etablissementId, "carte.plat.epuise", { platId, nom: p.nom, epuise });
    });
  }

  // ---------- Ruptures
  /**
   * Déclare un ingrédient en rupture. Tous les plats qui en ont besoin sont désactivés d'office, sur tous les canaux,
   * et toute l'équipe est prévenue par un événement qui porte la phrase à afficher (règles A24-R1 et A24-R2).
   */
  async declarerRupture(ctx: Contexte, etablissementId: string, ingredientId: string): Promise<{ message: string; desactives: string[]; optionsRetirees: string[] }> {
    return this.dans(ctx, etablissementId, "carte.epuiser", (tx) => this.declarerRuptureDans(tx, ctx, etablissementId, ingredientId));
  }
  /** La même rupture, dans une transaction déjà ouverte et sans utilisateur : sert aux Stocks, quand un ingrédient tombe à zéro (« membreId » vide). */
  async declarerRuptureDans(tx: Tx, ctx: { compteId: string; membreId: string | null }, etablissementId: string, ingredientId: string): Promise<{ message: string; desactives: string[]; optionsRetirees: string[] }> {
    {
      const [i] = await tx.select().from(ingredients).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, etablissementId)));
      if (!i) throw introuvable("Cet ingrédient");
      if (i.enRupture) throw conflit("deja-en-rupture", `${i.nom} est déjà en rupture.`);
      const avant = await this.calculer(tx, etablissementId);
      await tx.update(ingredients).set({ enRupture: true, ruptureLe: new Date(), rupturePar: ctx.membreId }).where(eq(ingredients.id, ingredientId));
      // un ingrédient qui servait de remplaçant ne remplace plus rien
      await tx.delete(reactivations).where(eq(reactivations.remplacantId, ingredientId));
      const apres = await this.calculer(tx, etablissementId);
      const etaitEnVente = new Set(avant.filter((p) => p.etat !== "desactive").map((p) => p.id));
      const desactives = apres.filter((p) => p.etat === "desactive" && etaitEnVente.has(p.id));
      const dispo = new Set(avant.flatMap((p) => p.groupes.flatMap((g) => g.options.filter((o) => o.disponible).map((o) => o.id))));
      const optionsRetirees = apres.filter((p) => p.etat !== "desactive" && p.etat !== "masque")
        .flatMap((p) => p.groupes.flatMap((g) => g.options.filter((o) => !o.disponible && dispo.has(o.id)).map((o) => `${o.nom} (${p.nom})`)));
      const message = phraseRupture(i.nom, desactives.map((p) => p.nom), optionsRetirees);
      await noter(tx, ctx, "carte.ingredient.rupture", { etablissementId, cible: i.nom, donnees: { desactives: desactives.map((p) => p.nom) } });
      await this.publier(tx, ctx, etablissementId, "carte.ingredient.rupture", { ingredientId, ingredient: i.nom, message, plats: desactives.map((p) => ({ id: p.id, nom: p.nom })), optionsRetirees, par: ctx.membreId });
      return { message, desactives: desactives.map((p) => p.nom), optionsRetirees };
    }
  }

  /** L'ingrédient est de retour : les plats reviennent en vente tout seuls, et les messages de remplacement disparaissent. */
  async declarerRetour(ctx: Contexte, etablissementId: string, ingredientId: string): Promise<{ remis: string[]; message: string }> {
    return this.dans(ctx, etablissementId, "carte.epuiser", (tx) => this.declarerRetourDans(tx, ctx, etablissementId, ingredientId));
  }
  /** Le même retour, dans une transaction déjà ouverte et sans utilisateur : sert aux Stocks, à la réception d'une livraison ou après un inventaire. */
  async declarerRetourDans(tx: Tx, ctx: { compteId: string; membreId: string | null }, etablissementId: string, ingredientId: string): Promise<{ remis: string[]; message: string }> {
    {
      const [i] = await tx.select().from(ingredients).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, etablissementId)));
      if (!i) throw introuvable("Cet ingrédient");
      if (!i.enRupture) return { remis: [], message: `${i.nom} n'était pas en rupture.` };
      const avant = new Set((await this.calculer(tx, etablissementId)).filter((p) => p.etat === "desactive").map((p) => p.id));
      await tx.update(ingredients).set({ enRupture: false, ruptureLe: null, rupturePar: null }).where(eq(ingredients.id, ingredientId));
      await tx.delete(reactivations).where(eq(reactivations.ingredientId, ingredientId));
      const remis = (await this.calculer(tx, etablissementId)).filter((p) => avant.has(p.id) && p.etat !== "desactive").map((p) => p.nom);
      await noter(tx, ctx, "carte.ingredient.retour", { etablissementId, cible: i.nom });
      const message = `${i.nom} est de retour.${remis.length ? ` De nouveau en vente : ${remis.map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join(", ")}.` : ""}`;
      await this.publier(tx, ctx, etablissementId, "carte.ingredient.retour", { ingredientId, ingredient: i.nom, message, remis });
      return { remis, message };
    }
  }

  /**
   * Remet en vente un plat désactivé par une rupture, avec un message pour les clients (« Le cheddar est remplacé par de l'emmental aujourd'hui. »).
   * Avec un ingrédient de remplacement, les allergènes du plat sont recalculés ; sans lui, la carte prévient qu'ils peuvent avoir changé.
   */
  async reactiver(ctx: Contexte, etablissementId: string, platId: string, r: { ingredientId: string; message: string; remplacantId?: string | null }): Promise<PlatVu> {
    const message = r.message.trim();
    if (!message) throw invalide("message-manquant", "Écrivez le message que vos clients liront, par exemple : « Le cheddar est remplacé par de l'emmental aujourd'hui. »");
    if (message.length > 200) throw invalide("message-long", "Le message est trop long. Gardez-le sous 200 caractères.");
    return this.dans(ctx, etablissementId, "carte.epuiser", async (tx) => {
      const p = await this.plat(tx, etablissementId, platId);
      const [lien] = await tx.select({ nom: ingredients.nom, enRupture: ingredients.enRupture }).from(platIngredients).innerJoin(ingredients, eq(ingredients.id, platIngredients.ingredientId))
        .where(and(eq(platIngredients.platId, platId), eq(platIngredients.ingredientId, r.ingredientId)));
      if (!lien) throw invalide("ingredient-absent", "Cet ingrédient ne fait pas partie du plat.");
      if (!lien.enRupture) throw conflit("pas-en-rupture", `${lien.nom} n'est pas en rupture : il n'y a rien à remplacer.`);
      let remplacant: string | null = null;
      if (r.remplacantId) {
        const [x] = await tx.select().from(ingredients).where(and(eq(ingredients.id, r.remplacantId), eq(ingredients.etablissementId, etablissementId)));
        if (!x) throw introuvable("L'ingrédient de remplacement");
        if (x.enRupture) throw conflit("remplacant-en-rupture", `${x.nom} est lui aussi en rupture. Choisissez un autre ingrédient.`);
        if (x.id === r.ingredientId) throw invalide("remplacant-identique", "Choisissez un ingrédient différent de celui qui manque.");
        remplacant = x.nom;
      }
      await tx.insert(reactivations).values({ compteId: ctx.compteId, platId, ingredientId: r.ingredientId, remplacantId: r.remplacantId ?? null, message, par: ctx.membreId })
        .onConflictDoUpdate({ target: [reactivations.platId, reactivations.ingredientId], set: { remplacantId: r.remplacantId ?? null, message, par: ctx.membreId, creeLe: new Date() } });
      const vu = (await this.calculer(tx, etablissementId)).find((x) => x.id === platId)!;
      await noter(tx, ctx, "carte.plat.reactive", { etablissementId, cible: p.nom, donnees: { manque: lien.nom, remplacant, message } });
      await this.publier(tx, ctx, etablissementId, "carte.plat.reactive", { platId, nom: p.nom, message: `${p.nom} réactivé : ${message}`, remplacant, encoreDesactive: vu.etat === "desactive" });
      return vu;
    });
  }
  /** Annule une réactivation : le plat redevient désactivé tant que l'ingrédient manque. */
  async annulerReactivation(ctx: Contexte, etablissementId: string, platId: string, ingredientId: string): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.epuiser", async (tx) => {
      const p = await this.plat(tx, etablissementId, platId);
      await tx.delete(reactivations).where(and(eq(reactivations.platId, platId), eq(reactivations.ingredientId, ingredientId)));
      await noter(tx, ctx, "carte.plat.reactivation-annulee", { etablissementId, cible: p.nom });
      await this.publier(tx, ctx, etablissementId, "carte.plat.modifie", { platId });
    });
  }

  /** Un seul plat, tel que l'équipe le voit. */
  async platVu(ctx: Contexte, etablissementId: string, platId: string): Promise<PlatVu> {
    return this.dans(ctx, etablissementId, null, async (tx) => {
      const p = (await this.calculer(tx, etablissementId)).find((x) => x.id === platId);
      if (!p) throw introuvable("Ce plat");
      return p;
    });
  }
  async renommerCategorie(ctx: Contexte, etablissementId: string, categorieId: string, nom: string): Promise<void> {
    if (!nom.trim()) throw invalide("nom-manquant", "Donnez un nom à la catégorie.", { champ: "nom" });
    try {
      await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
        const r = await tx.update(categories).set({ nom: nom.trim() }).where(and(eq(categories.id, categorieId), eq(categories.etablissementId, etablissementId))).returning({ id: categories.id });
        if (!r.length) throw introuvable("Cette catégorie");
      });
    } catch (e) { if (codePg(e) === "23505") throw conflit("nom-pris", "Une catégorie porte déjà ce nom."); throw e; }
  }
  /** Supprime une catégorie. Ses plats restent sur la carte, sans catégorie. */
  async supprimerCategorie(ctx: Contexte, etablissementId: string, categorieId: string): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      await tx.update(plats).set({ categorieId: null }).where(and(eq(plats.categorieId, categorieId), eq(plats.etablissementId, etablissementId)));
      const r = await tx.delete(categories).where(and(eq(categories.id, categorieId), eq(categories.etablissementId, etablissementId))).returning({ id: categories.id });
      if (!r.length) throw introuvable("Cette catégorie");
    });
  }
  async renommerIngredient(ctx: Contexte, etablissementId: string, ingredientId: string, nom: string): Promise<void> {
    if (!nom.trim()) throw invalide("nom-manquant", "Donnez un nom à l'ingrédient.", { champ: "nom" });
    try {
      await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
        const r = await tx.update(ingredients).set({ nom: nom.trim() }).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, etablissementId))).returning({ id: ingredients.id });
        if (!r.length) throw introuvable("Cet ingrédient");
      });
    } catch (e) { if (codePg(e) === "23505") throw conflit("nom-pris", "Un ingrédient porte déjà ce nom."); throw e; }
  }
  /** Supprime un ingrédient qui ne sert plus. On refuse tant qu'un plat ou une option en contient, en disant lesquels. */
  async supprimerIngredient(ctx: Contexte, etablissementId: string, ingredientId: string): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const dans = await tx.select({ nom: plats.nom }).from(platIngredients).innerJoin(plats, eq(plats.id, platIngredients.platId)).where(eq(platIngredients.ingredientId, ingredientId));
      const enOption = await tx.select({ nom: options.nom }).from(options).where(eq(options.ingredientId, ingredientId));
      if (dans.length || enOption.length) {
        const morceaux = [dans.length ? `les plats ${dans.map((x) => x.nom).join(", ")}` : "", enOption.length ? `les options ${enOption.map((x) => `« ${x.nom} »`).join(", ")}` : ""].filter(Boolean);
        throw conflit("ingredient-utilise", `Cet ingrédient sert encore dans ${morceaux.join(" et ")}. Retirez-le d'abord.`, { plats: dans.map((x) => x.nom), options: enOption.map((x) => x.nom) });
      }
      const r = await tx.delete(ingredients).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, etablissementId))).returning({ id: ingredients.id });
      if (!r.length) throw introuvable("Cet ingrédient");
    });
  }

  /** Copie un plat, avec ses ingrédients et ses choix. La copie arrive hors vente, pour être relue. */
  async dupliquer(ctx: Contexte, etablissementId: string, platId: string): Promise<string> {
    return this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const p = await this.plat(tx, etablissementId, platId);
      const [n] = await tx.select({ n: sql<number>`coalesce(max(${plats.ordre}), 0)::int` }).from(plats).where(eq(plats.etablissementId, etablissementId));
      const { id: _id, creeLe: _c, epuiseLe: _e, supprimeLe: _s, ...champs } = p;
      const [x] = await tx.insert(plats).values({ ...champs, nom: `${p.nom} (copie)`, enVente: false, ordre: (n?.n ?? 0) + 1 }).returning({ id: plats.id });
      const liens = await tx.select().from(platIngredients).where(eq(platIngredients.platId, platId));
      if (liens.length) await tx.insert(platIngredients).values(liens.map((l) => ({ ...l, platId: x!.id })));
      for (const g of await tx.select().from(groupes).where(eq(groupes.platId, platId)).orderBy(groupes.ordre)) {
        const { id: gid, ...gc } = g;
        const [ng] = await tx.insert(groupes).values({ ...gc, platId: x!.id }).returning({ id: groupes.id });
        const os = await tx.select().from(options).where(eq(options.groupeId, gid));
        if (os.length) await tx.insert(options).values(os.map(({ id: _o, ...o }) => ({ ...o, groupeId: ng!.id })));
      }
      await noter(tx, ctx, "carte.plat.duplique", { etablissementId, cible: p.nom });
      return x!.id;
    });
  }
  /** Range les plats ou les catégories dans l'ordre donné (l'ordre où on les a glissés). */
  async ordonner(ctx: Contexte, etablissementId: string, quoi: "plats" | "categories", ids: string[]): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      for (const [i, id] of ids.entries()) {
        if (quoi === "plats") await tx.update(plats).set({ ordre: i + 1 }).where(and(eq(plats.id, id), eq(plats.etablissementId, etablissementId)));
        else await tx.update(categories).set({ ordre: i + 1 }).where(and(eq(categories.id, id), eq(categories.etablissementId, etablissementId)));
      }
      await this.publier(tx, ctx, etablissementId, "carte.plat.modifie", { ordre: quoi });
    });
  }
  /** Traduit un plat ou une catégorie dans une langue. Un nom vide retire la traduction. */
  async traduire(ctx: Contexte, etablissementId: string, sorte: "plat" | "categorie", objetId: string, langue: string, t: { nom: string; description?: string }): Promise<void> {
    if (!/^[a-z]{2}$/.test(langue)) throw invalide("langue-invalide", "Indiquez la langue par son code de deux lettres : nl, en, de.");
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const existe = sorte === "plat" ? await tx.select({ id: plats.id }).from(plats).where(and(eq(plats.id, objetId), eq(plats.etablissementId, etablissementId)))
        : await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.id, objetId), eq(categories.etablissementId, etablissementId)));
      if (!existe.length) throw introuvable(sorte === "plat" ? "Ce plat" : "Cette catégorie");
      if (!t.nom.trim()) { await tx.delete(traductions).where(and(eq(traductions.objetId, objetId), eq(traductions.langue, langue))); return; }
      await tx.insert(traductions).values({ compteId: ctx.compteId, sorte, objetId, langue, nom: t.nom.trim(), description: t.description?.trim() ?? "" })
        .onConflictDoUpdate({ target: [traductions.objetId, traductions.langue], set: { nom: t.nom.trim(), description: t.description?.trim() ?? "" } });
      await this.publier(tx, ctx, etablissementId, "carte.plat.modifie", { objetId, langue });
    });
  }
  /** Les catégories, traduites quand la langue est donnée, et les langues dans lesquelles la carte existe. */
  async categoriesDans(tx: Tx, etablissementId: string, langue?: string) {
    const cs = await tx.select({ id: categories.id, nom: categories.nom }).from(categories).where(eq(categories.etablissementId, etablissementId)).orderBy(categories.ordre);
    const ts = await tx.select().from(traductions);
    return { categories: cs.map((c) => ({ id: c.id, nom: (langue && ts.find((t) => t.objetId === c.id && t.langue === langue)?.nom) || c.nom })), langues: [...new Set(ts.map((t) => t.langue))].sort() };
  }

  // ---------- La carte calculée
  /** La carte telle que l'équipe la voit : tous les plats, leur état, et pourquoi. */
  carte(ctx: Contexte, etablissementId: string): Promise<PlatVu[]> {
    return this.dans(ctx, etablissementId, null, (tx) => this.calculer(tx, etablissementId));
  }
  /**
   * La carte telle que le client la voit. Sert à l'app Carte QR. Le réglage « platsIndisponibles » de l'établissement
   * décide si un plat indisponible est retiré ou montré en gris (« masques » par défaut).
   */
  async carteDesClients(compteId: string, etablissementId: string) {
    return this.base.pourCompte(compteId, async (tx) => {
      await exigerAppActive(tx, etablissementId, "carte", "La Carte");
      const [e] = await tx.select({ reglages: etablissements.reglages }).from(etablissements).where(eq(etablissements.id, etablissementId));
      if (!e) throw introuvable("Cet établissement");
      return pourClients(await this.calculer(tx, etablissementId), e.reglages.platsIndisponibles === "gris" ? "gris" : "masques");
    });
  }

  private async aujourdhui(tx: Tx, etablissementId: string): Promise<string> {
    return (await this.moment(tx, etablissementId)).jour;
  }
  /** Le moment en cours dans le fuseau de l'établissement. */
  private async moment(tx: Tx, etablissementId: string): Promise<{ jour: string; semaine: number; heure: string }> {
    const r = await tx.execute(sql`SELECT (now() AT TIME ZONE fuseau)::date::text AS jour, extract(isodow FROM now() AT TIME ZONE fuseau)::int AS semaine, to_char(now() AT TIME ZONE fuseau, 'HH24:MI') AS heure FROM etablissements WHERE id = ${etablissementId}::uuid`);
    return r.rows[0] as { jour: string; semaine: number; heure: string };
  }
  /** La carte calculée, dans une transaction déjà ouverte. Sert aux autres apps (prise de commande, côté clients). */
  async calculer(tx: Tx, etablissementId: string): Promise<PlatVu[]> {
    const ps = await tx.select().from(plats).where(and(eq(plats.etablissementId, etablissementId), isNull(plats.supprimeLe)));
    const ids = ps.map((p) => p.id);
    const gs = ids.length ? await tx.select().from(groupes).where(inArray(groupes.platId, ids)) : [];
    const m = await this.moment(tx, etablissementId);
    return calculerCarte({
      aujourdhui: m.jour, maintenant: { jour: m.semaine, heure: m.heure }, plats: ps, traductions: ids.length ? await tx.select().from(traductions).where(inArray(traductions.objetId, ids)) : [],
      ingredients: await tx.select().from(ingredients).where(eq(ingredients.etablissementId, etablissementId)),
      liens: ids.length ? await tx.select().from(platIngredients).where(inArray(platIngredients.platId, ids)) : [],
      groupes: gs, options: gs.length ? await tx.select().from(options).where(inArray(options.groupeId, gs.map((g) => g.id))) : [],
      reactivations: ids.length ? await tx.select().from(reactivations).where(inArray(reactivations.platId, ids)) : [],
    });
  }
}
