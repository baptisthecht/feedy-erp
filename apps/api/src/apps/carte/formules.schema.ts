/** Les tables des menus et formules. La vérité est dans migrations/019_formules.sql. */
import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Disponibilite } from "./schema.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });

export const formules = pgTable("carte_formules", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(),
  nom: text("nom").notNull(), description: text("description").notNull().default(""),
  prixSurPlace: integer("prix_sur_place").notNull(), prixEmporter: integer("prix_emporter"), prixLivraison: integer("prix_livraison"),
  enVente: boolean("en_vente").notNull().default(true), disponibilite: jsonb("disponibilite").$type<Disponibilite | null>(), ordre: integer("ordre").notNull().default(0),
  supprimeLe: le("supprime_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const formuleEtapes = pgTable("carte_formule_etapes", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), formuleId: uuid("formule_id").notNull(),
  nom: text("nom").notNull(), choix: integer("choix").notNull().default(1), ordre: integer("ordre").notNull().default(0),
});
export const formuleChoix = pgTable("carte_formule_choix", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etapeId: uuid("etape_id").notNull(), platId: uuid("plat_id").notNull(),
  supplement: integer("supplement").notNull().default(0), ordre: integer("ordre").notNull().default(0),
});
