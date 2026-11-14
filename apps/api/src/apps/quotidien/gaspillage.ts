/**
 * L'Anti-gaspillage (A45) : saisir une perte (elle sort du stock), voir ce qu'elle coûte, repérer les produits qui arrivent à leur date limite.
 * La sortie de stock passe par le moteur des Stocks (`Stocks.bouger`), dans la même transaction que la perte : les deux existent ou aucune.
 * Les calculs sont dans gaspillage.calcul.ts.
 */
import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { ingredients } from "../carte/schema.js";
import { instant } from "../equipe/temps.js";
import { lirePeriode } from "../gestion/lecture.js";
import { ajouterJours, momentLocal } from "../gestion/periode.js";
import { dans, etablissement } from "../salle/outils.js";
import { type Fiches, prixDe } from "../stocks/fiches.js";
import { articles } from "../stocks/schema.js";
import type { Stocks } from "../stocks/stocks.js";
import { achatsRecus, nomDe } from "./donnees.js";
import { bilanDesPertes, coutPerte, LIBELLES_RAISONS, lotsProches, type PerteVue, pistes, propositionsPlatDuJour, type Raison, RAISONS } from "./gaspillage.calcul.js";
import { receptions } from "./hygiene.js";
import { APPS_QUOTIDIEN } from "./manifestes.js";

const pertesT = pgTable("gaspi_pertes", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), produit: text("produit").notNull(),
  unite: text("unite").notNull(), quantite: integer("quantite").notNull(), raison: text("raison").$type<Raison>().notNull(), cout: integer("cout"), commentaire: text("commentaire"), par: uuid("par"), parNom: text("par_nom").notNull(),
  creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});
const APP = APPS_QUOTIDIEN.antiGaspillage;

export class AntiGaspillage {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly stocks: Stocks, private readonly fiches: Fiches) {}

  /** Les raisons de perte, avec leur libellé, pour l'écran de saisie. */
  raisons() { return RAISONS.map((r) => ({ cle: r, libelle: LIBELLES_RAISONS[r] })); }

  /**
   * Saisie rapide d'une perte : le produit, la quantité (dans l'unité de l'ingrédient), la raison. Elle sort du stock tout de suite (règle A45-R1)
   * et son coût est figé au prix d'achat du moment. Un ingrédient que les Stocks ne suivent pas est refusé : sans stock, rien ne pourrait sortir.
   */
  async noterPerte(ctx: Contexte, e: string, p: { ingredientId: string; quantite: number; raison: Raison; commentaire?: string | null }) {
    if (!RAISONS.includes(p.raison)) throw invalide("raison-inconnue", `Choisissez une raison : ${RAISONS.map((r) => LIBELLES_RAISONS[r].toLowerCase()).join(", ")}.`, { champ: "raison" });
    if (!Number.isSafeInteger(p.quantite) || p.quantite < 1) throw invalide("quantite-invalide", "Indiquez la quantité perdue, en nombre entier, dans l'unité de l'ingrédient (grammes, millilitres ou pièces).", { champ: "quantite" });
    return dans(this.base, ctx, e, APP, "anti-gaspillage.saisir", async (tx) => {
      await exigerAppActive(tx, e, "stocks", "Les Stocks");
      const [a] = await tx.select().from(articles).where(and(eq(articles.ingredientId, p.ingredientId), eq(articles.etablissementId, e)));
      const [i] = await tx.select({ nom: ingredients.nom }).from(ingredients).where(and(eq(ingredients.id, p.ingredientId), eq(ingredients.etablissementId, e)));
      if (!i) throw introuvable("Cet ingrédient");
      if (!a?.suivi) throw conflit("non-suivi", `${i.nom} n'est pas suivi en stock. Activez son suivi dans les réglages des Stocks pour pouvoir noter une perte.`, { ingredientId: p.ingredientId });
      const cout = coutPerte(p.quantite, prixDe(a)), commentaire = p.commentaire?.trim() || null;
      const sortie = await this.stocks.bouger(tx, ctx, e, p.ingredientId, { sorte: p.raison === "casse" ? "casse" : "perte", delta: -p.quantite, raison: `Gaspillage : ${LIBELLES_RAISONS[p.raison].toLowerCase()}${commentaire ? ` (${commentaire})` : ""}` });
      if (!sortie) throw conflit("non-suivi", `${i.nom} n'est pas suivi en stock.`, { ingredientId: p.ingredientId });
      const par = await nomDe(tx, ctx);
      const [x] = await tx.insert(pertesT).values({ compteId: ctx.compteId, etablissementId: e, ingredientId: p.ingredientId, produit: i.nom, unite: a.unite, quantite: p.quantite, raison: p.raison, cout, commentaire, par: ctx.membreId, parNom: par }).returning({ id: pertesT.id });
      await noter(tx, ctx, "anti-gaspillage.perte", { etablissementId: e, cible: i.nom, donnees: { quantite: p.quantite, raison: p.raison } });
      await this.evenements.publier(tx, ctx.compteId, "anti-gaspillage", "anti-gaspillage.perte.notee", { etablissementId: e, donnees: { perteId: x!.id, ingredientId: p.ingredientId, produit: i.nom, quantite: p.quantite, raison: p.raison } });
      return { id: x!.id, produit: i.nom, stock: sortie.quantite, rupture: sortie.rupture };
    });
  }

  /** Les dernières pertes saisies, avec leur coût. */
  async pertes(ctx: Contexte, e: string, q: { du?: string; au?: string; limite?: number } = {}, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "anti-gaspillage.voir", async (tx) => {
      const etab = await etablissement(tx, e), fin = q.au ?? momentLocal(maintenant, etab.fuseau).date, p = lirePeriode({ du: q.du ?? ajouterJours(fin, -6), au: fin }, etab.fuseau, maintenant);
      return (await tx.select().from(pertesT).where(and(eq(pertesT.etablissementId, e), gte(pertesT.creeLe, instant(p.du, "00:00", etab.fuseau)), lt(pertesT.creeLe, instant(ajouterJours(p.au, 1), "00:00", etab.fuseau))))
        .orderBy(desc(pertesT.creeLe)).limit(Math.min(Math.max(q.limite ?? 100, 1), 500))).map((x) => ({ id: x.id, ingredientId: x.ingredientId, produit: x.produit, unite: x.unite, quantite: x.quantite, raison: x.raison, raisonLibelle: LIBELLES_RAISONS[x.raison],
        cout: x.cout, commentaire: x.commentaire, par: x.parNom, le: x.creeLe }));
    });
  }

  /**
   * Le coût des pertes (règle A45-C1) : par semaine, par produit et par raison, au prix d'achat, et leur part dans les achats reçus.
   * Par défaut les quatre dernières semaines (la semaine en cours comprise). Le coût d'une perte sans prix d'achat compte pour zéro : ces produits sont nommés (`sansPrix`).
   */
  async couts(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "anti-gaspillage.voir", async (tx) => {
      const etab = await etablissement(tx, e), fin = q.au ?? momentLocal(maintenant, etab.fuseau).date, periode = lirePeriode({ du: q.du ?? ajouterJours(fin, -27), au: fin }, etab.fuseau, maintenant);
      const rs = await tx.select().from(pertesT).where(and(eq(pertesT.etablissementId, e), gte(pertesT.creeLe, instant(periode.du, "00:00", etab.fuseau)), lt(pertesT.creeLe, instant(ajouterJours(periode.au, 1), "00:00", etab.fuseau)))).orderBy(asc(pertesT.creeLe));
      const vues: PerteVue[] = rs.map((x) => ({ ingredientId: x.ingredientId, produit: x.produit, unite: x.unite, quantite: x.quantite, raison: x.raison, cout: x.cout, le: x.creeLe }));
      const achats = (await achatsRecus(tx, etab, periode.du, periode.au)).reduce((s, a) => s + a.total, 0);
      const bilan = bilanDesPertes(vues, { fuseau: etab.fuseau, du: periode.du, au: periode.au, achats: achats > 0 ? achats : null });
      return { periode, monnaie: etab.monnaie, ...bilan, pistes: pistes(bilan), prixAchatHorsTaxes: true };
    });
  }

  /**
   * Les produits reçus dont la date limite approche (d'après la traçabilité de l'Hygiène), et les plats de la carte qui les utilisent : de quoi faire le plat du jour (règle A45-R2).
   * Feedy ne sait pas ce qui a déjà été consommé d'un lot : la liste est à confronter à ce qu'il y a vraiment en chambre froide.
   */
  async procheDeLaLimite(ctx: Contexte, e: string, q: { jours?: number } = {}, maintenant = new Date()) {
    const jours = q.jours ?? 3;
    if (!Number.isSafeInteger(jours) || jours < 0 || jours > 30) throw invalide("jours-invalides", "Indiquez de 0 à 30 jours.", { champ: "jours" });
    return dans(this.base, ctx, e, APP, "anti-gaspillage.voir", async (tx) => {
      const etab = await etablissement(tx, e), aujourdhui = momentLocal(maintenant, etab.fuseau).date;
      const lots = await tx.select().from(receptions).where(and(eq(receptions.etablissementId, e), gte(receptions.dlc, ajouterJours(aujourdhui, -3)), lt(receptions.dlc, ajouterJours(aujourdhui, jours + 1)))).orderBy(asc(receptions.dlc));
      const proches = lotsProches(lots.map((l) => ({ id: l.id, produit: l.produit, ingredientId: l.ingredientId, lot: l.lot, dlc: l.dlc, fournisseur: l.fournisseur })), aujourdhui, jours);
      const fiches = (await this.fiches.calculer(tx, e, false)).map((f) => ({ platId: f.platId, nom: f.nom, ingredients: f.ingredients.map((i) => ({ ingredientId: i.ingredientId, nom: i.nom })) }));
      return { aujourdhui, jours, lots: proches, platsDuJour: propositionsPlatDuJour(proches, fiches),
        avertissement: "D'après les produits reçus et leur date limite. Feedy ne sait pas ce qui en a déjà été utilisé : vérifiez ce qui reste en chambre froide." };
    });
  }
}
