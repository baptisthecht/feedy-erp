/** L'app Fiches techniques (A20) : la recette de chaque plat, avec son coût et sa marge. Elle ajoute les quantités aux liens créés dans la Carte. */
import { type FamilleTva, tauxTva } from "@feedy/core";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "../carte/carte.js";
import { categories, ingredients, platIngredients, plats } from "../carte/schema.js";
import type { PlatVu } from "../carte/vue.js";
import { dans, etablissement } from "../salle/outils.js";
import { calculerFiche, type Prix, type Unite } from "./calcul.js";
import { APPS } from "./manifeste.js";
import { articles, catalogue, type Etape, fiches, marges, recetteOptions, recettes } from "./schema.js";

export const UNITES: Unite[] = ["g", "ml", "piece"];
const NOM_UNITE: Record<Unite, string> = { g: "grammes", ml: "millilitres", piece: "pièces" };
export type Qui = { compteId: string; membreId: string | null };
const entier = (v: unknown, min: number) => Number.isSafeInteger(v) && (v as number) >= min;
export const prixDe = (a: { prixCentimes: number | null; prixPour: number | null }): Prix | null => (a.prixCentimes === null || a.prixPour === null ? null : { centimes: a.prixCentimes, pour: a.prixPour });

export interface ReglageIngredient {
  /** L'unité de base : celle des recettes et du stock. Obligatoire la première fois. */
  unite?: Unite;
  /** Ce qu'il reste après préparation, en pour cent (80 pour une carotte épluchée). */
  rendement?: number;
  /** Le prix d'achat hors taxes : « centimes » pour « pour » unités de base. null l'efface. */
  prix?: Prix | null;
  /** L'unité d'achat habituelle : « caisse de 6 », 6 unités de base. */
  achat?: { nom: string; facteur: number } | null;
}
export interface FicheSaisie {
  /** La quantité de chaque ingrédient du plat, dans son unité de base. Remplace la liste entière. */
  ingredients?: { id: string; quantite: number }[];
  /** La quantité de l'ingrédient de chaque option. Remplace la liste entière. */
  options?: { optionId: string; quantite: number }[];
  /** Les étapes, avec une photo de dressage si on veut (l'identifiant d'un fichier déposé). Remplace la liste entière. */
  etapes?: { texte: string; photo?: string | null }[];
}

export class Fiches {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte) {}

  // ---------- Les ingrédients : unité, rendement, prix d'achat
  /** Règle l'unité, le rendement et le prix d'achat d'un ingrédient de la Carte. Changer le prix change le coût de tous les plats qui en contiennent (A20-F6). */
  async reglerIngredient(ctx: Contexte, e: string, ingredientId: string, r: ReglageIngredient): Promise<void> {
    if (r.unite !== undefined && !UNITES.includes(r.unite)) throw invalide("unite-inconnue", "Choisissez l'unité : grammes, millilitres ou pièces.", { champ: "unite" });
    if (r.rendement !== undefined && (!entier(r.rendement, 1) || r.rendement > 100)) throw invalide("rendement-invalide", "Le rendement est un pourcentage entre 1 et 100 : ce qu'il reste après préparation.", { champ: "rendement" });
    if (r.prix && (!entier(r.prix.centimes, 0) || !entier(r.prix.pour, 1))) throw invalide("prix-invalide", "Indiquez le prix d'achat en centimes, et la quantité qu'il paie : 1200 pour 1000 grammes.", { champ: "prix" });
    if (r.achat && (!r.achat.nom.trim() || !entier(r.achat.facteur, 1))) throw invalide("achat-invalide", "Donnez un nom à l'unité d'achat et ce qu'elle contient : « caisse de 6 », 6.", { champ: "achat" });
    await dans(this.base, ctx, e, APPS.fiches, "fiches-techniques.modifier", async (tx) => {
      const [i] = await tx.select({ id: ingredients.id, nom: ingredients.nom }).from(ingredients).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, e)));
      if (!i) throw introuvable("Cet ingrédient");
      const [a] = await tx.select().from(articles).where(eq(articles.ingredientId, ingredientId)).for("update");
      if (!a && !r.unite) throw invalide("unite-manquante", `Indiquez d'abord l'unité de ${i.nom} : grammes, millilitres ou pièces.`, { champ: "unite" });
      if (a && r.unite && r.unite !== a.unite) {
        const sert = (await tx.select({ p: recettes.platId }).from(recettes).where(eq(recettes.ingredientId, ingredientId)).limit(1)).length
          || (await tx.select({ f: catalogue.fournisseurId }).from(catalogue).where(eq(catalogue.ingredientId, ingredientId)).limit(1)).length || a.quantite !== 0;
        if (sert) throw conflit("unite-utilisee", `${i.nom} est déjà compté en ${NOM_UNITE[a.unite]} dans une recette, un catalogue ou le stock. Retirez-le d'abord, ou créez un autre ingrédient.`);
      }
      const champs = {
        ...(r.unite !== undefined && { unite: r.unite }), ...(r.rendement !== undefined && { rendement: r.rendement }),
        ...(r.prix !== undefined && { prixCentimes: r.prix?.centimes ?? null, prixPour: r.prix?.pour ?? null }),
        ...(r.achat !== undefined && { achatNom: r.achat?.nom.trim() ?? null, achatFacteur: r.achat?.facteur ?? null }),
      };
      if (!a) await tx.insert(articles).values({ compteId: ctx.compteId, etablissementId: e, ingredientId, unite: r.unite!, ...champs });
      else if (Object.keys(champs).length) await tx.update(articles).set(champs).where(eq(articles.ingredientId, ingredientId));
      const avant = a ? prixDe(a) : null;
      if (r.prix !== undefined && JSON.stringify(avant) !== JSON.stringify(r.prix)) await this.prixChange(tx, ctx, e, i, avant, r.prix);
      else if (r.rendement !== undefined && r.rendement !== (a?.rendement ?? 100)) await this.coutChange(tx, ctx.compteId, e, i);
    });
  }
  /** Garde l'ancien et le nouveau prix d'achat au journal, et prévient que le coût des plats a changé. Sert aussi à la réception d'une livraison. */
  async prixChange(tx: Tx, qui: Qui, e: string, i: { id: string; nom: string }, avant: Prix | null, apres: Prix | null): Promise<void> {
    await noter(tx, qui, "fiches-techniques.prix", { etablissementId: e, cible: i.nom, donnees: { avant, apres } });
    await this.coutChange(tx, qui.compteId, e, i);
  }
  private async coutChange(tx: Tx, compteId: string, e: string, i: { id: string; nom: string }): Promise<void> {
    const touches = await tx.select({ id: platIngredients.platId }).from(platIngredients).innerJoin(plats, eq(plats.id, platIngredients.platId)).where(and(eq(platIngredients.ingredientId, i.id), isNull(plats.supprimeLe)));
    await this.evenements.publier(tx, compteId, "fiches-techniques", "fiches-techniques.cout.change", { etablissementId: e, donnees: { ingredientId: i.id, ingredient: i.nom, plats: touches.map((p) => p.id) } });
  }
  /** Les ingrédients de la Carte, avec ce que la fiche technique y ajoute. Le prix n'est montré qu'à qui a le droit de voir les coûts. */
  ingredients(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.fiches, null, async (tx) => {
      const couts = ctx.droits.has("fiches-techniques.voir-couts");
      const lignes = await tx.select({ i: ingredients, a: articles }).from(ingredients).leftJoin(articles, eq(articles.ingredientId, ingredients.id)).where(eq(ingredients.etablissementId, e)).orderBy(ingredients.nom);
      return lignes.map(({ i, a }) => ({
        id: i.id, nom: i.nom, allergenes: i.allergenes, enRupture: i.enRupture, unite: a?.unite ?? null, rendement: a?.rendement ?? 100,
        prix: a && couts ? prixDe(a) : null, achat: a?.achatNom ? { nom: a.achatNom, facteur: a.achatFacteur! } : null,
      }));
    });
  }

  // ---------- La marge visée
  /** Règle la marge visée, en pour cent du prix hors taxes : celle d'une catégorie, ou celle de l'établissement (categorieId vide). null la retire. */
  async reglerMarge(ctx: Contexte, e: string, categorieId: string | null, marge: number | null): Promise<void> {
    if (marge !== null && (!entier(marge, 1) || marge > 99)) throw invalide("marge-invalide", "La marge visée est un pourcentage entre 1 et 99.", { champ: "marge" });
    await dans(this.base, ctx, e, APPS.fiches, "fiches-techniques.modifier", async (tx) => {
      if (categorieId && !(await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.id, categorieId), eq(categories.etablissementId, e)))).length) throw introuvable("Cette catégorie");
      await tx.delete(marges).where(and(eq(marges.etablissementId, e), categorieId ? eq(marges.categorieId, categorieId) : isNull(marges.categorieId)));
      if (marge !== null) await tx.insert(marges).values({ compteId: ctx.compteId, etablissementId: e, categorieId, marge });
    });
  }
  marges(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.fiches, null, async (tx) => {
      const ms = await tx.select().from(marges).where(eq(marges.etablissementId, e));
      const cs = await tx.select({ id: categories.id, nom: categories.nom }).from(categories).where(eq(categories.etablissementId, e)).orderBy(categories.ordre);
      return { etablissement: ms.find((m) => !m.categorieId)?.marge ?? null, categories: cs.map((c) => ({ categorieId: c.id, nom: c.nom, marge: ms.find((m) => m.categorieId === c.id)?.marge ?? null })) };
    });
  }

  // ---------- La fiche d'un plat
  /** Écrit la fiche d'un plat : les quantités de ses ingrédients et de ses options, et ses étapes. Les ingrédients eux-mêmes se choisissent dans la Carte (règle A20-R1). */
  async composer(ctx: Contexte, e: string, platId: string, f: FicheSaisie): Promise<void> {
    for (const x of [...(f.ingredients ?? []), ...(f.options ?? [])]) if (!entier(x.quantite, 1)) throw invalide("quantite-invalide", "Une quantité est un nombre entier, dans l'unité de l'ingrédient : 150 pour 150 grammes.");
    const etapes: Etape[] = (f.etapes ?? []).map((x) => ({ texte: x.texte.trim(), photo: x.photo ?? null }));
    if (etapes.some((x) => !x.texte)) throw invalide("etape-vide", "Écrivez chaque étape, ou retirez celles qui sont vides.");
    await dans(this.base, ctx, e, APPS.fiches, "fiches-techniques.modifier", async (tx) => {
      const plat = (await this.carte.calculer(tx, e)).find((p) => p.id === platId);
      if (!plat) throw introuvable("Ce plat");
      const ids = [...new Set([...(f.ingredients ?? []).map((i) => i.id), ...plat.groupes.flatMap((g) => g.options.filter((o) => f.options?.some((x) => x.optionId === o.id)).map((o) => o.ingredientId).filter((x): x is string => !!x))])];
      const unites = new Set(ids.length ? (await tx.select({ id: articles.ingredientId }).from(articles).where(inArray(articles.ingredientId, ids))).map((a) => a.id) : []);
      const noms = new Map(ids.length ? (await tx.select({ id: ingredients.id, nom: ingredients.nom }).from(ingredients).where(inArray(ingredients.id, ids))).map((i) => [i.id, i.nom]) : []);
      const sansUnite = ids.find((id) => !unites.has(id));
      if (f.ingredients) {
        const absent = f.ingredients.find((i) => !plat.ingredients.some((x) => x.id === i.id));
        if (absent) throw invalide("ingredient-absent", "Cet ingrédient ne fait pas partie du plat. Ajoutez-le d'abord au plat, dans la Carte.", { ingredientId: absent.id });
      }
      if (sansUnite) throw invalide("unite-manquante", `Indiquez d'abord l'unité de ${noms.get(sansUnite) ?? "cet ingrédient"} : grammes, millilitres ou pièces.`, { ingredientId: sansUnite });
      if (f.ingredients) {
        await tx.delete(recettes).where(eq(recettes.platId, platId));
        const uniques = [...new Map(f.ingredients.map((i) => [i.id, i])).values()];
        if (uniques.length) await tx.insert(recettes).values(uniques.map((i) => ({ compteId: ctx.compteId, platId, ingredientId: i.id, quantite: i.quantite })));
      }
      if (f.options) {
        const connues = new Map(plat.groupes.flatMap((g) => g.options.map((o) => [o.id, { groupe: g.nom, option: o.nom, ingredientId: o.ingredientId }] as const)));
        const lignes = f.options.map((o) => {
          const c = connues.get(o.optionId);
          if (!c) throw invalide("option-inconnue", "Une des options ne fait pas partie de ce plat.", { optionId: o.optionId });
          if (!c.ingredientId) throw invalide("option-sans-ingredient", `L'option « ${c.option} » n'a pas d'ingrédient. Donnez-lui en un dans la Carte avant d'indiquer sa quantité.`, { optionId: o.optionId });
          return { compteId: ctx.compteId, platId, groupe: c.groupe, option: c.option, quantite: o.quantite };
        });
        await tx.delete(recetteOptions).where(eq(recetteOptions.platId, platId));
        const uniques = [...new Map(lignes.map((l) => [`${l.groupe}\n${l.option}`, l])).values()];
        if (uniques.length) await tx.insert(recetteOptions).values(uniques);
      }
      if (f.etapes) await tx.insert(fiches).values({ compteId: ctx.compteId, platId, etapes }).onConflictDoUpdate({ target: fiches.platId, set: { etapes } });
      await noter(tx, ctx, "fiches-techniques.fiche.modifiee", { etablissementId: e, cible: plat.nom });
      await this.evenements.publier(tx, ctx.compteId, "fiches-techniques", "fiches-techniques.fiche.modifiee", { etablissementId: e, donnees: { platId } });
    });
  }
  /** La fiche d'un plat : de quoi l'afficher au poste ou l'imprimer. Le coût et la marge ne sont montrés qu'à qui a le droit de les voir. */
  async fiche(ctx: Contexte, e: string, platId: string) {
    return dans(this.base, ctx, e, APPS.fiches, null, async (tx) => {
      const f = (await this.calculer(tx, e, ctx.droits.has("fiches-techniques.voir-couts"), platId))[0];
      if (!f) throw introuvable("Ce plat");
      return f;
    });
  }
  /** Toutes les fiches de la carte, dans l'ordre de la carte. */
  fichesDe(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.fiches, null, (tx) => this.calculer(tx, e, ctx.droits.has("fiches-techniques.voir-couts")));
  }

  /** Les fiches calculées, dans une transaction déjà ouverte. */
  async calculer(tx: Tx, e: string, couts: boolean, platId?: string) {
    const tous: PlatVu[] = await this.carte.calculer(tx, e);
    const vus = platId ? tous.filter((p) => p.id === platId) : tous;
    if (!vus.length) return [];
    const ids = vus.map((p) => p.id), pays = (await etablissement(tx, e)).pays;
    const arts = new Map((await tx.select().from(articles).where(eq(articles.etablissementId, e))).map((a) => [a.ingredientId, a]));
    const noms = new Map((await tx.select({ id: ingredients.id, nom: ingredients.nom }).from(ingredients).where(eq(ingredients.etablissementId, e))).map((i) => [i.id, i.nom]));
    const rs = await tx.select().from(recettes).where(inArray(recettes.platId, ids)), ros = await tx.select().from(recetteOptions).where(inArray(recetteOptions.platId, ids));
    const fs = await tx.select().from(fiches).where(inArray(fiches.platId, ids)), ms = await tx.select().from(marges).where(eq(marges.etablissementId, e));
    const margeDe = (categorieId: string | null) => ms.find((m) => categorieId && m.categorieId === categorieId)?.marge ?? ms.find((m) => !m.categorieId)?.marge ?? null;
    return vus.map((p) => {
      // la Carte ne range pas les ingrédients d'un plat : on les donne par ordre alphabétique, toujours le même
      const ings = [...p.ingredients].sort((x, y) => x.nom.localeCompare(y.nom, "fr"));
      const calc = calculerFiche({
        prixTtc: p.prix.surPlace, tauxTva: tauxTva(pays, p.familleTva as FamilleTva, "sur-place"), margeVisee: margeDe(p.categorieId),
        lignes: ings.map((i) => {
          const a = arts.get(i.id);
          return { ingredientId: i.id, nom: i.nom, unite: a?.unite ?? null, quantite: rs.find((r) => r.platId === p.id && r.ingredientId === i.id)?.quantite ?? null, rendement: a?.rendement ?? 100, prix: a ? prixDe(a) : null };
        }),
        options: p.groupes.flatMap((g) => g.options.map((o) => {
          const a = o.ingredientId ? arts.get(o.ingredientId) : undefined;
          return { groupe: g.nom, nom: o.nom, supplement: o.supplement, ingredientId: o.ingredientId, ingredient: o.ingredientId ? noms.get(o.ingredientId) ?? null : null, unite: a?.unite ?? null,
            quantite: o.ingredientId ? ros.find((r) => r.platId === p.id && r.groupe === g.nom && r.option === o.nom)?.quantite ?? null : null, rendement: a?.rendement ?? 100, prix: a ? prixDe(a) : null };
        })),
      });
      const optionIds = p.groupes.flatMap((g) => g.options.map((o) => o.id));
      return {
        platId: p.id, nom: p.nom, categorieId: p.categorieId, photo: p.photo, poste: p.poste,
        /** Les allergènes viennent des ingrédients, par la Carte : la fiche n'y ajoute rien (règle A20-R3). */
        allergenes: p.allergenes, allergenesRenseignes: p.allergenesRenseignes,
        ingredients: calc.lignes.map((l, k) => ({ ...l, indispensable: ings[k]!.indispensable, cout: couts ? l.cout : null })),
        options: calc.options.map((o, k) => ({ optionId: optionIds[k]!, ...o, cout: couts ? o.cout : null, marge: couts ? o.marge : null })),
        etapes: fs.find((f) => f.platId === p.id)?.etapes ?? [],
        complet: calc.complet, manquants: calc.manquants, prix: calc.prix,
        ...(couts ? { cout: calc.cout, marge: calc.marge, tauxMarge: calc.tauxMarge, partCout: calc.partCout, margeVisee: calc.margeVisee, prixConseille: calc.prixConseille }
          : { cout: null, marge: null, tauxMarge: null, partCout: null, margeVisee: null, prixConseille: null }),
      };
    });
  }
}
