/** Les réglages de la vente hors de la table. La vérité est dans migrations/013_vente.sql. Les colonnes ajoutées aux commandes sont dans salle/schema.ts. */
import { boolean, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const venteReglages = pgTable("vente_reglages", {
  etablissementId: uuid("etablissement_id").primaryKey(), compteId: uuid("compte_id").notNull(), lienCommande: text("lien_commande").notNull(), jetonEcran: text("jeton_ecran").notNull(),
  enLigne: jsonb("en_ligne").$type<Record<string, unknown>>().notNull().default({}), ecran: jsonb("ecran").$type<Record<string, unknown>>().notNull().default({}),
  enPause: boolean("en_pause").notNull().default(false), pauseJusqua: timestamp("pause_jusqua", { withTimezone: true }),
});
