/** La seule table de ces apps : les briefs déjà écrits. La vérité est dans migrations/012_gestion.sql. */
import { boolean, date, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { LigneBrief } from "./brief.calcul.js";

export const briefs = pgTable("gestion_briefs", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(),
  jour: date("jour").notNull(), sorte: text("sorte").$type<"matin" | "soir">().notNull(), sujet: text("sujet").notNull(), corps: text("corps").notNull(),
  lignes: jsonb("lignes").$type<LigneBrief[]>().notNull().default([]), destinataires: text("destinataires").array().notNull().default([]),
  automatique: boolean("automatique").notNull().default(false), creeLe: timestamp("cree_le", { withTimezone: true }).notNull().defaultNow(),
});
