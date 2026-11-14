/** Les tables de l'app Carte. La vérité est dans migrations/002_carte.sql. */
import { boolean, date, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const le = (nom: string) => timestamp(nom, { withTimezone: true });

export const categories = pgTable("carte_categories", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(),
  nom: text("nom").notNull(), ordre: integer("ordre").notNull().default(0),
});
export const ingredients = pgTable("carte_ingredients", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(),
  nom: text("nom").notNull(), allergenes: text("allergenes").array().notNull().default([]),
  enRupture: boolean("en_rupture").notNull().default(false), ruptureLe: le("rupture_le"), rupturePar: uuid("rupture_par"),
});
export const plats = pgTable("carte_plats", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(),
  categorieId: uuid("categorie_id"), nom: text("nom").notNull(), description: text("description").notNull().default(""),
  prixSurPlace: integer("prix_sur_place").notNull(), prixEmporter: integer("prix_emporter"), prixLivraison: integer("prix_livraison"),
  familleTva: text("famille_tva").$type<"plat" | "boisson" | "alcool">().notNull().default("plat"), poste: text("poste"), photo: text("photo"),
  enVente: boolean("en_vente").notNull().default(true), epuiseLe: date("epuise_le"), ordre: integer("ordre").notNull().default(0),
  supprimeLe: le("supprime_le"), creeLe: le("cree_le").notNull().defaultNow(), disponibilite: jsonb("disponibilite").$type<Disponibilite | null>(),
});
/** Quand un plat est proposé. Jours : 1 = lundi, 7 = dimanche. Heures : « 12:00 ». */
export interface Disponibilite { jours?: number[]; de?: string; a?: string }
export const traductions = pgTable("carte_traductions", {
  compteId: uuid("compte_id").notNull(), sorte: text("sorte").$type<"plat" | "categorie">().notNull(), objetId: uuid("objet_id").notNull(), langue: text("langue").notNull(), nom: text("nom").notNull(), description: text("description").notNull().default(""),
}, (t) => [primaryKey({ columns: [t.objetId, t.langue] })]);
export const platIngredients = pgTable("carte_plat_ingredients", {
  compteId: uuid("compte_id").notNull(), platId: uuid("plat_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), indispensable: boolean("indispensable").notNull().default(true),
}, (t) => [primaryKey({ columns: [t.platId, t.ingredientId] })]);
export const groupes = pgTable("carte_groupes", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), platId: uuid("plat_id").notNull(),
  nom: text("nom").notNull(), choixMin: integer("choix_min").notNull().default(0), choixMax: integer("choix_max").notNull().default(1), ordre: integer("ordre").notNull().default(0),
});
export const options = pgTable("carte_options", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), groupeId: uuid("groupe_id").notNull(),
  nom: text("nom").notNull(), supplement: integer("supplement").notNull().default(0), ingredientId: uuid("ingredient_id"), ordre: integer("ordre").notNull().default(0),
});
export const reactivations = pgTable("carte_reactivations", {
  compteId: uuid("compte_id").notNull(), platId: uuid("plat_id").notNull(), ingredientId: uuid("ingredient_id").notNull(), remplacantId: uuid("remplacant_id"),
  message: text("message").notNull(), par: uuid("par"), creeLe: le("cree_le").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.platId, t.ingredientId] })]);
