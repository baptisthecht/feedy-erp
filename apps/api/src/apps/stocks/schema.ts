/** Les tables des Fiches techniques, des Stocks et des Achats. La vérité est dans migrations/010_stocks.sql. */
import { bigint, boolean, date, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Unite } from "./calcul.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const pk = () => uuid("id").primaryKey().defaultRandom();
const compte = () => uuid("compte_id").notNull();
const etab = () => uuid("etablissement_id").notNull();

export const lieux = pgTable("stock_lieux", { id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), ordre: integer("ordre").notNull().default(0) });
export const articles = pgTable("stock_articles", {
  ingredientId: uuid("ingredient_id").primaryKey(), compteId: compte(), etablissementId: etab(), unite: text("unite").$type<Unite>().notNull(), rendement: integer("rendement").notNull().default(100),
  prixCentimes: integer("prix_centimes"), prixPour: integer("prix_pour"), achatNom: text("achat_nom"), achatFacteur: integer("achat_facteur"),
  suivi: boolean("suivi").notNull().default(false), quantite: integer("quantite").notNull().default(0), valeur: integer("valeur").notNull().default(0),
  seuil: integer("seuil"), aRecommander: integer("a_recommander"), lieuId: uuid("lieu_id"),
});
export const recettes = pgTable("stock_recettes", { compteId: compte(), platId: uuid("plat_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), quantite: integer("quantite").notNull() },
  (t) => [primaryKey({ columns: [t.platId, t.ingredientId] })]);
export const recetteOptions = pgTable("stock_recette_options", { compteId: compte(), platId: uuid("plat_id").notNull(), groupe: text("groupe").notNull(), option: text("option").notNull(), quantite: integer("quantite").notNull() },
  (t) => [primaryKey({ columns: [t.platId, t.groupe, t.option] })]);
export interface Etape { texte: string; photo: string | null }
export const fiches = pgTable("stock_fiches", { platId: uuid("plat_id").primaryKey(), compteId: compte(), etapes: jsonb("etapes").$type<Etape[]>().notNull().default([]) });
export const marges = pgTable("stock_marges", { id: pk(), compteId: compte(), etablissementId: etab(), categorieId: uuid("categorie_id"), marge: integer("marge").notNull() });

export type SorteMouvement = "reception" | "vente" | "perte" | "casse" | "repas-personnel" | "inventaire";
export const mouvements = pgTable("stock_mouvements", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: compte(), etablissementId: etab(), ingredientId: uuid("ingredient_id").notNull(), ingredient: text("ingredient").notNull(),
  sorte: text("sorte").$type<SorteMouvement>().notNull(), quantite: integer("quantite").notNull(), valeur: integer("valeur").notNull(), stockApres: integer("stock_apres").notNull(),
  par: uuid("par"), raison: text("raison"), ligneId: uuid("ligne_id"), origineId: uuid("origine_id"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const inventaires = pgTable("stock_inventaires", { id: pk(), compteId: compte(), etablissementId: etab(), ouvertLe: le("ouvert_le").notNull().defaultNow(), ouvertPar: uuid("ouvert_par"), clotureLe: le("cloture_le"), cloturePar: uuid("cloture_par") });
export const comptages = pgTable("stock_comptages", {
  compteId: compte(), inventaireId: uuid("inventaire_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), lieuId: uuid("lieu_id"), quantite: integer("quantite").notNull(), par: uuid("par"), le: le("le").notNull().defaultNow(),
});
export const ecarts = pgTable("stock_ecarts", {
  compteId: compte(), inventaireId: uuid("inventaire_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), ingredient: text("ingredient").notNull(), unite: text("unite").$type<Unite>().notNull(),
  attendu: integer("attendu").notNull(), compte: integer("compte").notNull(), ecart: integer("ecart").notNull(), valeur: integer("valeur").notNull(),
}, (t) => [primaryKey({ columns: [t.inventaireId, t.ingredientId] })]);

export const fournisseurs = pgTable("achat_fournisseurs", {
  id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), email: text("email"), telephone: text("telephone"),
  joursCommande: integer("jours_commande").array().notNull().default([]), joursLivraison: integer("jours_livraison").array().notNull().default([]),
  minimum: integer("minimum").notNull().default(0), note: text("note").notNull().default(""), supprimeLe: le("supprime_le"),
});
export const catalogue = pgTable("achat_catalogue", {
  compteId: compte(), fournisseurId: uuid("fournisseur_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), reference: text("reference"),
  conditionnement: text("conditionnement").notNull(), facteur: integer("facteur").notNull(), prix: integer("prix").notNull(),
}, (t) => [primaryKey({ columns: [t.fournisseurId, t.ingredientId] })]);
export type EtatCommande = "brouillon" | "passee" | "recue" | "annulee";
export const commandesAchat = pgTable("achat_commandes", {
  id: pk(), compteId: compte(), etablissementId: etab(), fournisseurId: uuid("fournisseur_id").notNull(), numero: integer("numero").notNull(), etat: text("etat").$type<EtatCommande>().notNull().default("brouillon"),
  sansCommande: boolean("sans_commande").notNull().default(false), note: text("note").notNull().default(""), creeLe: le("cree_le").notNull().defaultNow(), creePar: uuid("cree_par"),
  passeeLe: le("passee_le"), passeePar: uuid("passee_par"), recueLe: le("recue_le"), recuePar: uuid("recue_par"),
  factureNumero: text("facture_numero"), factureDate: date("facture_date"), factureMontant: integer("facture_montant"),
});
export const lignesAchat = pgTable("achat_commande_lignes", {
  id: pk(), compteId: compte(), commandeId: uuid("commande_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), ingredient: text("ingredient").notNull(), reference: text("reference"),
  conditionnement: text("conditionnement").notNull(), facteur: integer("facteur").notNull(), quantite: integer("quantite").notNull(), prix: integer("prix").notNull(),
  recue: integer("recue"), prixRecu: integer("prix_recu"), prixPrecedent: integer("prix_precedent"), ordre: integer("ordre").notNull().default(0),
});
