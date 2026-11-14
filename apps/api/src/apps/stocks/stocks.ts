/** L'app Stocks (A25) : le stock baisse à chaque vente, un ingrédient à zéro passe en rupture, et l'inventaire remet les choses d'aplomb. */
import { and, desc, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import { membres, utilisateurs } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenement, Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "../carte/carte.js";
import { groupes, ingredients, options, platIngredients } from "../carte/schema.js";
import { dans } from "../salle/outils.js";
import { lignes } from "../salle/schema.js";
import { appliquer, ecartsInventaire, ecrireQuantite, passeSousLeSeuil, type Recette, sortiesDeVente, tombeAZero } from "./calcul.js";
import { prixDe, type Qui } from "./fiches.js";
import { APPS } from "./manifeste.js";
import { articles, comptages, ecarts, inventaires, lieux, mouvements, recetteOptions, recettes, type SorteMouvement } from "./schema.js";

const entier = (v: unknown, min: number) => Number.isSafeInteger(v) && (v as number) >= min;
export type SorteSortie = "perte" | "casse" | "repas-personnel";
const SORTIES: SorteSortie[] = ["perte", "casse", "repas-personnel"];
export interface Mouvement {
  sorte: SorteMouvement;
  /** Signé, dans l'unité de base : négatif pour ce qui sort. */
  delta: number;
  /** Le coût de ce qui entre, pour une réception. */
  cout?: number;
  raison?: string | null; ligneId?: string | null; origineId?: string | null;
  /** Vrai pour une réception ou un inventaire : s'il y en a de nouveau, l'ingrédient en rupture revient. */
  retour?: boolean;
  /** Vrai pour un inventaire : un produit compté à zéro passe en rupture, même si le stock l'ignorait. */
  compteAZero?: boolean;
}

export class Stocks {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte) {
    evenements.ecouter("stocks", "prise-de-commande.commande.envoyee", (tx, e) => this.surEnvoi(tx, e));
    evenements.ecouter("stocks", "prise-de-commande.ligne.annulee", (tx, e) => this.surAnnulation(tx, e));
  }

  // ---------- Le moteur : un mouvement
  /**
   * Applique un mouvement au stock d'un ingrédient suivi, dans une transaction déjà ouverte : l'écrit (daté, signé), tient la valeur,
   * déclare la rupture quand le stock tombe à zéro et le retour quand il revient (règle A25-R2), et prévient quand il passe sous son seuil.
   * Rend null pour un ingrédient qui n'est pas suivi : on ne compte pas le sel.
   */
  async bouger(tx: Tx, qui: Qui, e: string, ingredientId: string, m: Mouvement): Promise<{ quantite: number; rupture: string | null; retour: string | null } | null> {
    const [a] = await tx.select().from(articles).where(and(eq(articles.ingredientId, ingredientId), eq(articles.etablissementId, e))).for("update");
    if (!a?.suivi) return null;
    const [i] = await tx.select({ nom: ingredients.nom, enRupture: ingredients.enRupture }).from(ingredients).where(eq(ingredients.id, ingredientId));
    if (!i) return null;
    const apres = appliquer(a, m.delta, { cout: m.cout, prix: prixDe(a) });
    await tx.insert(mouvements).values({ compteId: qui.compteId, etablissementId: e, ingredientId, ingredient: i.nom, sorte: m.sorte, quantite: m.delta, valeur: apres.valeurMouvement, stockApres: apres.quantite,
      par: qui.membreId, raison: m.raison?.trim() || null, ligneId: m.ligneId ?? null, origineId: m.origineId ?? null });
    await tx.update(articles).set({ quantite: apres.quantite, valeur: apres.valeur }).where(eq(articles.ingredientId, ingredientId));
    let rupture: string | null = null, retour: string | null = null;
    // la rupture et le retour passent par la Carte : plats désactivés partout, équipe prévenue. Personne ne les signe : c'est le stock qui parle.
    const auto = { compteId: qui.compteId, membreId: null };
    if (!i.enRupture && (tombeAZero(a.quantite, apres.quantite) || (m.compteAZero && apres.quantite <= 0))) rupture = (await this.carte.declarerRuptureDans(tx, auto, e, ingredientId)).message;
    else if (m.retour && i.enRupture && apres.quantite > 0) retour = (await this.carte.declarerRetourDans(tx, auto, e, ingredientId)).message;
    if (passeSousLeSeuil(a.quantite, apres.quantite, a.seuil))
      await this.evenements.publier(tx, qui.compteId, "stocks", "stocks.ingredient.bas", { etablissementId: e, donnees: { ingredientId, ingredient: i.nom, quantite: apres.quantite, seuil: a.seuil, unite: a.unite,
        message: `${i.nom} : il en reste ${ecrireQuantite(apres.quantite, a.unite)}. Pensez à en recommander.` } });
    return { quantite: apres.quantite, rupture, retour };
  }
  private note(tx: Tx, compteId: string, e: string, sorte: SorteMouvement, ids: string[]) {
    return this.evenements.publier(tx, compteId, "stocks", "stocks.mouvement.note", { etablissementId: e, donnees: { sorte, ingredients: ids } });
  }

  // ---------- Les ventes (règle A25-R1)
  /** Des plats partent en cuisine : leurs ingrédients sortent du stock, options comprises. */
  private async surEnvoi(tx: Tx, ev: Evenement): Promise<void> {
    const e = ev.etablissementId, d = ev.donnees as { commandeId?: string; envoi?: number; par?: string | null };
    if (!e || !d.commandeId || d.envoi === undefined) return;
    const ls = await tx.select({ id: lignes.id, platId: lignes.platId, quantite: lignes.quantite, options: lignes.options }).from(lignes)
      .where(and(eq(lignes.commandeId, d.commandeId), eq(lignes.envoi, d.envoi), ne(lignes.etat, "annulee")));
    if (!ls.length) return;
    // un événement ne passe qu'une fois ; si une ligne a déjà ses mouvements, on ne la retire pas deux fois
    const deja = new Set((await tx.select({ id: mouvements.ligneId }).from(mouvements).where(inArray(mouvements.ligneId, ls.map((l) => l.id)))).map((m) => m.id));
    const aVendre = ls.filter((l) => !deja.has(l.id));
    if (!aVendre.length) return;
    const recette = await this.recette(tx, [...new Set(aVendre.map((l) => l.platId))]);
    const suivis = new Map((await tx.select({ id: articles.ingredientId, rendement: articles.rendement }).from(articles).where(and(eq(articles.etablissementId, e), eq(articles.suivi, true)))).map((a) => [a.id, a.rendement]));
    const sorties = aVendre.flatMap((l) => [...sortiesDeVente([l], recette, suivis)].map(([ingredientId, quantite]) => ({ ligneId: l.id, ingredientId, quantite })))
      .sort((x, y) => x.ingredientId.localeCompare(y.ingredientId)); // toujours le même ordre : deux ventes en même temps ne se bloquent pas
    for (const s of sorties) await this.bouger(tx, { compteId: ev.compteId, membreId: d.par ?? null }, e, s.ingredientId, { sorte: "vente", delta: -s.quantite, ligneId: s.ligneId });
    if (sorties.length) await this.note(tx, ev.compteId, e, "vente", [...new Set(sorties.map((s) => s.ingredientId))]);
  }
  /** Un plat envoyé est annulé : ce que sa vente avait retiré revient, exactement (même si la recette a changé depuis). */
  private async surAnnulation(tx: Tx, ev: Evenement): Promise<void> {
    const e = ev.etablissementId, d = ev.donnees as { ligneId?: string; raison?: string };
    if (!e || !d.ligneId) return;
    const retires = await tx.select({ ingredientId: mouvements.ingredientId, net: sql<number>`sum(${mouvements.quantite})::int` }).from(mouvements)
      .where(and(eq(mouvements.ligneId, d.ligneId), eq(mouvements.sorte, "vente"))).groupBy(mouvements.ingredientId).orderBy(mouvements.ingredientId);
    const aRemettre = retires.filter((r) => r.net < 0);
    // l'ingrédient ne revient pas en vente tout seul : le plat a peut-être été préparé. La cuisine garde la main (règle A25-R3).
    for (const r of aRemettre) await this.bouger(tx, { compteId: ev.compteId, membreId: null }, e, r.ingredientId, { sorte: "vente", delta: -r.net, ligneId: d.ligneId, raison: `Annulation${d.raison ? ` : ${d.raison}` : ""}` });
    if (aRemettre.length) await this.note(tx, ev.compteId, e, "vente", aRemettre.map((r) => r.ingredientId));
  }
  /** La recette des plats donnés : les quantités ne comptent que tant que le lien existe dans la Carte. */
  private async recette(tx: Tx, platIds: string[]): Promise<Recette> {
    const ps = await tx.select({ platId: recettes.platId, ingredientId: recettes.ingredientId, quantite: recettes.quantite }).from(recettes)
      .innerJoin(platIngredients, and(eq(platIngredients.platId, recettes.platId), eq(platIngredients.ingredientId, recettes.ingredientId))).where(inArray(recettes.platId, platIds));
    const os = await tx.select({ platId: recetteOptions.platId, groupe: recetteOptions.groupe, option: recetteOptions.option, ingredientId: options.ingredientId, quantite: recetteOptions.quantite }).from(recetteOptions)
      .innerJoin(groupes, and(eq(groupes.platId, recetteOptions.platId), eq(groupes.nom, recetteOptions.groupe))).innerJoin(options, and(eq(options.groupeId, groupes.id), eq(options.nom, recetteOptions.option)))
      .where(inArray(recetteOptions.platId, platIds));
    return { plats: ps, options: os.filter((o): o is typeof o & { ingredientId: string } => !!o.ingredientId) };
  }

  // ---------- Réglages : lieux, suivi, seuils
  async creerLieu(ctx: Contexte, e: string, nom: string): Promise<string> {
    if (!nom.trim()) throw invalide("nom-manquant", "Donnez un nom au lieu de stockage : réserve, frigo, bar.", { champ: "nom" });
    try {
      return await dans(this.base, ctx, e, APPS.stocks, "stocks.regler", async (tx) => {
        const [n] = await tx.select({ n: sql<number>`coalesce(max(${lieux.ordre}), 0)::int` }).from(lieux).where(eq(lieux.etablissementId, e));
        const [l] = await tx.insert(lieux).values({ compteId: ctx.compteId, etablissementId: e, nom: nom.trim(), ordre: (n?.n ?? 0) + 1 }).returning({ id: lieux.id });
        return l!.id;
      });
    } catch (x) { if (codePg(x) === "23505") throw conflit("nom-pris", "Un lieu de stockage porte déjà ce nom."); throw x; }
  }
  async renommerLieu(ctx: Contexte, e: string, lieuId: string, nom: string): Promise<void> {
    if (!nom.trim()) throw invalide("nom-manquant", "Donnez un nom au lieu de stockage.", { champ: "nom" });
    try {
      await dans(this.base, ctx, e, APPS.stocks, "stocks.regler", async (tx) => {
        const r = await tx.update(lieux).set({ nom: nom.trim() }).where(and(eq(lieux.id, lieuId), eq(lieux.etablissementId, e))).returning({ id: lieux.id });
        if (!r.length) throw introuvable("Ce lieu de stockage");
      });
    } catch (x) { if (codePg(x) === "23505") throw conflit("nom-pris", "Un lieu de stockage porte déjà ce nom."); throw x; }
  }
  /** Retire un lieu. Ses ingrédients restent en stock, sans lieu. */
  async supprimerLieu(ctx: Contexte, e: string, lieuId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.stocks, "stocks.regler", async (tx) => {
      const r = await tx.delete(lieux).where(and(eq(lieux.id, lieuId), eq(lieux.etablissementId, e))).returning({ id: lieux.id });
      if (!r.length) throw introuvable("Ce lieu de stockage");
    });
  }
  lieux(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.stocks, null, (tx) => tx.select({ id: lieux.id, nom: lieux.nom }).from(lieux).where(eq(lieux.etablissementId, e)).orderBy(lieux.ordre));
  }
  /** Choisit si un ingrédient est suivi, son seuil d'alerte, la quantité à recommander et son lieu. Activer le suivi ne déclare aucune rupture : le stock de départ vient d'un inventaire ou d'une réception. */
  async reglerSuivi(ctx: Contexte, e: string, ingredientId: string, r: { suivi?: boolean; seuil?: number | null; aRecommander?: number | null; lieuId?: string | null }): Promise<void> {
    if (r.seuil !== undefined && r.seuil !== null && !entier(r.seuil, 0)) throw invalide("seuil-invalide", "Le seuil d'alerte est un nombre entier, dans l'unité de l'ingrédient.", { champ: "seuil" });
    if (r.aRecommander !== undefined && r.aRecommander !== null && !entier(r.aRecommander, 1)) throw invalide("quantite-invalide", "La quantité à recommander est un nombre entier, dans l'unité de l'ingrédient.", { champ: "aRecommander" });
    await dans(this.base, ctx, e, APPS.stocks, "stocks.regler", async (tx) => {
      const [i] = await tx.select({ nom: ingredients.nom }).from(ingredients).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, e)));
      if (!i) throw introuvable("Cet ingrédient");
      if (r.lieuId && !(await tx.select({ id: lieux.id }).from(lieux).where(and(eq(lieux.id, r.lieuId), eq(lieux.etablissementId, e)))).length) throw introuvable("Ce lieu de stockage");
      const champs = { ...(r.suivi !== undefined && { suivi: r.suivi }), ...(r.seuil !== undefined && { seuil: r.seuil }), ...(r.aRecommander !== undefined && { aRecommander: r.aRecommander }), ...(r.lieuId !== undefined && { lieuId: r.lieuId }) };
      const [a] = await tx.select({ suivi: articles.suivi }).from(articles).where(eq(articles.ingredientId, ingredientId)).for("update");
      if (!a) throw conflit("unite-manquante", `Indiquez d'abord l'unité de ${i.nom} (grammes, millilitres ou pièces) dans les Fiches techniques.`, { ingredientId });
      if (Object.keys(champs).length) await tx.update(articles).set(champs).where(eq(articles.ingredientId, ingredientId));
      if (r.suivi !== undefined && r.suivi !== a.suivi) await noter(tx, ctx, r.suivi ? "stocks.suivi.active" : "stocks.suivi.coupe", { etablissementId: e, cible: i.nom });
    });
  }

  // ---------- Voir le stock
  /** Les ingrédients qui ont une unité, avec leur stock. La valeur n'est montrée qu'à qui a le droit de la voir. */
  stock(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.stocks, null, async (tx) => {
      const valeur = ctx.droits.has("stocks.valeur");
      return (await this.articlesDe(tx, e)).map(({ a, i, l }) => ({
        ingredientId: i.id, nom: i.nom, unite: a.unite, suivi: a.suivi, quantite: a.quantite, lisible: ecrireQuantite(a.quantite, a.unite), seuil: a.seuil, aRecommander: a.aRecommander,
        lieuId: a.lieuId, lieu: l?.nom ?? null, achat: a.achatNom ? { nom: a.achatNom, facteur: a.achatFacteur! } : null,
        /** Vrai quand le stock est à son seuil ou dessous (fonction A25-F5). */
        bas: a.suivi && a.seuil !== null && a.quantite <= a.seuil, enRupture: i.enRupture, valeur: valeur ? a.valeur : null,
      }));
    });
  }
  /** La valeur du stock au coût moyen pondéré, au total et lieu par lieu (fonction A25-F6, règle A25-R5 : méthode à confirmer avec un comptable). */
  valeur(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.stocks, "stocks.valeur", async (tx) => {
      const as = (await this.articlesDe(tx, e)).filter((x) => x.a.suivi);
      const parLieu = new Map<string | null, { lieuId: string | null; lieu: string | null; valeur: number }>();
      for (const { a, l } of as) parLieu.set(a.lieuId, { lieuId: a.lieuId, lieu: l?.nom ?? null, valeur: (parLieu.get(a.lieuId)?.valeur ?? 0) + a.valeur });
      return { total: as.reduce((s, x) => s + x.a.valeur, 0), methode: "cout-moyen-pondere" as const, parLieu: [...parLieu.values()],
        articles: as.map(({ a, i }) => ({ ingredientId: i.id, nom: i.nom, unite: a.unite, quantite: a.quantite, valeur: a.valeur })) };
    });
  }
  private articlesDe(tx: Tx, e: string) {
    return tx.select({ a: articles, i: { id: ingredients.id, nom: ingredients.nom, enRupture: ingredients.enRupture }, l: { nom: lieux.nom } }).from(articles)
      .innerJoin(ingredients, eq(ingredients.id, articles.ingredientId)).leftJoin(lieux, eq(lieux.id, articles.lieuId)).where(eq(articles.etablissementId, e)).orderBy(ingredients.nom);
  }
  /** L'historique des mouvements, du plus récent au plus ancien (fonction A25-F13). « avant » : l'identifiant du dernier mouvement déjà lu, pour la page suivante. */
  mouvements(ctx: Contexte, e: string, f: { ingredientId?: string; sorte?: SorteMouvement; avant?: number; limite?: number } = {}) {
    return dans(this.base, ctx, e, APPS.stocks, null, (tx) => tx.select({
      id: mouvements.id, ingredientId: mouvements.ingredientId, ingredient: mouvements.ingredient, sorte: mouvements.sorte, quantite: mouvements.quantite, valeur: mouvements.valeur, stockApres: mouvements.stockApres,
      par: mouvements.par, parNom: utilisateurs.nom, raison: mouvements.raison, ligneId: mouvements.ligneId, origineId: mouvements.origineId, le: mouvements.creeLe,
    }).from(mouvements).leftJoin(membres, eq(membres.id, mouvements.par)).leftJoin(utilisateurs, eq(utilisateurs.id, membres.utilisateurId))
      .where(and(eq(mouvements.etablissementId, e), f.ingredientId ? eq(mouvements.ingredientId, f.ingredientId) : undefined, f.sorte ? eq(mouvements.sorte, f.sorte) : undefined, f.avant ? lt(mouvements.id, f.avant) : undefined))
      .orderBy(desc(mouvements.id)).limit(Math.min(Math.max(f.limite ?? 50, 1), 200)));
  }

  // ---------- Pertes, casse, repas du personnel (fonction A25-F4)
  async noterSortie(ctx: Contexte, e: string, s: { ingredientId: string; sorte: SorteSortie; quantite: number; raison?: string }): Promise<{ quantite: number; rupture: string | null }> {
    if (!SORTIES.includes(s.sorte)) throw invalide("sorte-inconnue", "Choisissez : perte, casse ou repas du personnel.", { champ: "sorte" });
    if (!entier(s.quantite, 1)) throw invalide("quantite-invalide", "Indiquez la quantité sortie, en nombre entier, dans l'unité de l'ingrédient.", { champ: "quantite" });
    return dans(this.base, ctx, e, APPS.stocks, "stocks.mouvements", async (tx) => {
      const [i] = await tx.select({ nom: ingredients.nom }).from(ingredients).where(and(eq(ingredients.id, s.ingredientId), eq(ingredients.etablissementId, e)));
      if (!i) throw introuvable("Cet ingrédient");
      const r = await this.bouger(tx, ctx, e, s.ingredientId, { sorte: s.sorte, delta: -s.quantite, raison: s.raison });
      if (!r) throw conflit("non-suivi", `${i.nom} n'est pas suivi en stock. Activez son suivi dans les réglages des Stocks.`, { ingredientId: s.ingredientId });
      await noter(tx, ctx, `stocks.${s.sorte}`, { etablissementId: e, cible: i.nom, donnees: { quantite: s.quantite, raison: s.raison?.trim() || null } });
      await this.note(tx, ctx.compteId, e, s.sorte, [s.ingredientId]);
      return { quantite: r.quantite, rupture: r.rupture };
    });
  }

  // ---------- Inventaire (fonctions A25-F3, F9, F10)
  /** Ouvre l'inventaire. Il n'y en a qu'un à la fois : tout le monde compte dans le même, chacun dans son lieu. */
  async ouvrirInventaire(ctx: Contexte, e: string): Promise<string> {
    try {
      return await dans(this.base, ctx, e, APPS.stocks, "stocks.inventaire", async (tx) => {
        const [x] = await tx.insert(inventaires).values({ compteId: ctx.compteId, etablissementId: e, ouvertPar: ctx.membreId }).returning({ id: inventaires.id });
        return x!.id;
      });
    } catch (x) { if (codePg(x) === "23505") throw conflit("inventaire-en-cours", "Un inventaire est déjà en cours. Continuez-le, ou clôturez-le avant d'en ouvrir un autre."); throw x; }
  }
  private async enCours(tx: Tx, e: string, inventaireId: string) {
    const [inv] = await tx.select().from(inventaires).where(and(eq(inventaires.id, inventaireId), eq(inventaires.etablissementId, e))).for("update");
    if (!inv) throw introuvable("Cet inventaire");
    if (inv.clotureLe) throw conflit("inventaire-cloture", "Cet inventaire est clôturé. Ouvrez-en un nouveau pour corriger le stock.");
    return inv;
  }
  /** L'inventaire en cours : chaque ingrédient suivi, ce que le stock attend, et ce qui a déjà été compté, lieu par lieu. null s'il n'y en a pas. */
  inventaire(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.stocks, "stocks.inventaire", async (tx) => {
      const [inv] = await tx.select().from(inventaires).where(and(eq(inventaires.etablissementId, e), isNull(inventaires.clotureLe)));
      if (!inv) return null;
      const cs = await tx.select({ ingredientId: comptages.ingredientId, lieuId: comptages.lieuId, quantite: comptages.quantite, par: comptages.par, parNom: utilisateurs.nom, le: comptages.le }).from(comptages)
        .leftJoin(membres, eq(membres.id, comptages.par)).leftJoin(utilisateurs, eq(utilisateurs.id, membres.utilisateurId)).where(eq(comptages.inventaireId, inv.id));
      return { id: inv.id, ouvertLe: inv.ouvertLe, articles: (await this.articlesDe(tx, e)).filter((x) => x.a.suivi).map(({ a, i, l }) => {
        const miens = cs.filter((c) => c.ingredientId === i.id);
        return { ingredientId: i.id, nom: i.nom, unite: a.unite, lieuId: a.lieuId, lieu: l?.nom ?? null, attendu: a.quantite,
          comptages: miens.map(({ ingredientId: _i, ...c }) => c), compte: miens.length ? miens.reduce((s, c) => s + c.quantite, 0) : null };
      }) };
    });
  }
  /** Note ce qu'on a compté d'un ingrédient dans un lieu. Recompter remplace ; une quantité vide (null) retire le comptage. */
  async compter(ctx: Contexte, e: string, inventaireId: string, c: { ingredientId: string; lieuId?: string | null; quantite: number | null }): Promise<void> {
    if (c.quantite !== null && !entier(c.quantite, 0)) throw invalide("quantite-invalide", "Indiquez ce que vous avez compté, en nombre entier, dans l'unité de l'ingrédient.", { champ: "quantite" });
    await dans(this.base, ctx, e, APPS.stocks, "stocks.inventaire", async (tx) => {
      await this.enCours(tx, e, inventaireId);
      const [a] = await tx.select({ suivi: articles.suivi, nom: ingredients.nom }).from(articles).innerJoin(ingredients, eq(ingredients.id, articles.ingredientId)).where(and(eq(articles.ingredientId, c.ingredientId), eq(articles.etablissementId, e)));
      if (!a) throw introuvable("Cet ingrédient");
      if (!a.suivi) throw conflit("non-suivi", `${a.nom} n'est pas suivi en stock. Activez son suivi dans les réglages des Stocks.`, { ingredientId: c.ingredientId });
      const lieuId = c.lieuId ?? null;
      if (lieuId && !(await tx.select({ id: lieux.id }).from(lieux).where(and(eq(lieux.id, lieuId), eq(lieux.etablissementId, e)))).length) throw introuvable("Ce lieu de stockage");
      await tx.delete(comptages).where(and(eq(comptages.inventaireId, inventaireId), eq(comptages.ingredientId, c.ingredientId), lieuId ? eq(comptages.lieuId, lieuId) : isNull(comptages.lieuId)));
      if (c.quantite !== null) await tx.insert(comptages).values({ compteId: ctx.compteId, inventaireId, ingredientId: c.ingredientId, lieuId, quantite: c.quantite, par: ctx.membreId });
    });
  }
  /**
   * Clôture l'inventaire : le stock de chaque produit compté prend la valeur comptée, et l'écart est donné par produit, en quantité et en valeur (critère A25-C2).
   * Un produit compté à zéro passe en rupture ; un produit en rupture dont il reste du stock revient en vente (règle A25-R2).
   */
  async cloturerInventaire(ctx: Contexte, e: string, inventaireId: string) {
    return dans(this.base, ctx, e, APPS.stocks, "stocks.inventaire", async (tx) => {
      await this.enCours(tx, e, inventaireId);
      const cs = await tx.select({ ingredientId: comptages.ingredientId, quantite: comptages.quantite }).from(comptages).where(eq(comptages.inventaireId, inventaireId));
      if (!cs.length) throw conflit("rien-compte", "Rien n'a encore été compté. Comptez au moins un produit, ou annulez l'inventaire.");
      const as = await tx.select({ a: articles, nom: ingredients.nom }).from(articles).innerJoin(ingredients, eq(ingredients.id, articles.ingredientId))
        .where(and(eq(articles.etablissementId, e), eq(articles.suivi, true))).orderBy(articles.ingredientId).for("update");
      const r = ecartsInventaire(as.map(({ a, nom }) => ({ ingredientId: a.ingredientId, nom, unite: a.unite, quantite: a.quantite, valeur: a.valeur, prix: prixDe(a) })), cs);
      const ruptures: string[] = [], retours: string[] = [];
      for (const x of r.ecarts) {
        const m = await this.bouger(tx, ctx, e, x.ingredientId, { sorte: "inventaire", delta: x.ecart, origineId: inventaireId, retour: true, compteAZero: true });
        if (m?.rupture) ruptures.push(m.rupture);
        if (m?.retour) retours.push(m.retour);
      }
      await tx.insert(ecarts).values(r.ecarts.map((x) => ({ compteId: ctx.compteId, inventaireId, ingredientId: x.ingredientId, ingredient: x.ingredient, unite: x.unite, attendu: x.attendu, compte: x.compte, ecart: x.ecart, valeur: x.valeur })));
      await tx.update(inventaires).set({ clotureLe: new Date(), cloturePar: ctx.membreId }).where(eq(inventaires.id, inventaireId));
      await noter(tx, ctx, "stocks.inventaire.cloture", { etablissementId: e, cible: inventaireId, donnees: { produits: r.ecarts.length, valeur: r.valeur } });
      await this.evenements.publier(tx, ctx.compteId, "stocks", "stocks.inventaire.cloture", { etablissementId: e, donnees: { inventaireId, valeur: r.valeur } });
      const parNom = (x: { ingredient: string }, y: { ingredient: string }) => x.ingredient.localeCompare(y.ingredient, "fr");
      return { inventaireId, ecarts: r.ecarts.map(({ stock: _s, ...x }) => x).sort(parNom), valeur: r.valeur, nonComptes: r.nonComptes.sort(parNom), ruptures, retours };
    });
  }
  /** Abandonne l'inventaire en cours : rien n'est changé dans le stock. */
  async annulerInventaire(ctx: Contexte, e: string, inventaireId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.stocks, "stocks.inventaire", async (tx) => {
      await this.enCours(tx, e, inventaireId);
      await tx.delete(inventaires).where(eq(inventaires.id, inventaireId));
    });
  }
  /** Les inventaires clôturés, du plus récent au plus ancien, avec leur écart total en valeur. */
  inventaires(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.stocks, "stocks.inventaire", (tx) => tx.select({
      id: inventaires.id, ouvertLe: inventaires.ouvertLe, clotureLe: inventaires.clotureLe,
      produits: sql<number>`(SELECT count(*)::int FROM stock_ecarts x WHERE x.inventaire_id = ${inventaires.id})`, valeur: sql<number>`(SELECT coalesce(sum(x.valeur), 0)::int FROM stock_ecarts x WHERE x.inventaire_id = ${inventaires.id})`,
    }).from(inventaires).where(and(eq(inventaires.etablissementId, e), sql`${inventaires.clotureLe} IS NOT NULL`)).orderBy(desc(inventaires.clotureLe)));
  }
  /** Les écarts d'un inventaire clôturé, par produit. */
  ecarts(ctx: Contexte, e: string, inventaireId: string) {
    return dans(this.base, ctx, e, APPS.stocks, "stocks.inventaire", async (tx) => {
      const [inv] = await tx.select().from(inventaires).where(and(eq(inventaires.id, inventaireId), eq(inventaires.etablissementId, e)));
      if (!inv?.clotureLe) throw introuvable("Cet inventaire");
      const es = await tx.select({ ingredientId: ecarts.ingredientId, ingredient: ecarts.ingredient, unite: ecarts.unite, attendu: ecarts.attendu, compte: ecarts.compte, ecart: ecarts.ecart, valeur: ecarts.valeur })
        .from(ecarts).where(eq(ecarts.inventaireId, inventaireId)).orderBy(ecarts.ingredient);
      return { inventaireId, clotureLe: inv.clotureLe, ecarts: es, valeur: es.reduce((s, x) => s + x.valeur, 0) };
    });
  }
}
