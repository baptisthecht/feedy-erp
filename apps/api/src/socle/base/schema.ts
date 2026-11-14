/** Les tables du socle, pour écrire des requêtes typées. La vérité est dans migrations/*.sql. */
import { bigint, boolean, char, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const le = (nom: string) => timestamp(nom, { withTimezone: true });

export const utilisateurs = pgTable("utilisateurs", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  nom: text("nom").notNull(),
  motDePasse: text("mot_de_passe").notNull(),
  totpSecret: text("totp_secret"), totpActif: boolean("totp_actif").notNull().default(false), totpDernier: bigint("totp_dernier", { mode: "number" }),
  creeLe: le("cree_le").notNull().defaultNow(),
});
export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  utilisateurId: uuid("utilisateur_id").notNull(),
  jetonHash: text("jeton_hash").notNull(),
  expireLe: le("expire_le").notNull(),
  creeLe: le("cree_le").notNull().defaultNow(),
});
export const comptes = pgTable("comptes", {
  id: uuid("id").primaryKey().defaultRandom(),
  nom: text("nom").notNull(),
  creeLe: le("cree_le").notNull().defaultNow(),
});
export const etablissements = pgTable("etablissements", {
  id: uuid("id").primaryKey().defaultRandom(),
  compteId: uuid("compte_id").notNull(),
  nom: text("nom").notNull(),
  pays: char("pays", { length: 2 }).notNull(),
  fuseau: text("fuseau").notNull(),
  monnaie: char("monnaie", { length: 3 }).notNull(),
  langue: text("langue").notNull(),
  teinteClients: text("teinte_clients").notNull().default("sapin"),
  logo: text("logo"),
  teinteEquipe: text("teinte_equipe").notNull().default("brique"),
  reglages: jsonb("reglages").$type<Record<string, unknown>>().notNull().default({}),
  adresse: text("adresse"), codePostal: text("code_postal"), ville: text("ville"), telephone: text("telephone"), email: text("email"), numeroEntreprise: text("numero_entreprise"),
  creeLe: le("cree_le").notNull().defaultNow(),
});
export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  compteId: uuid("compte_id").notNull(),
  cle: text("cle"),
  nom: text("nom").notNull(),
});
export const roleDroits = pgTable("role_droits", {
  compteId: uuid("compte_id").notNull(),
  roleId: uuid("role_id").notNull(),
  droit: text("droit").notNull(),
}, (t) => [primaryKey({ columns: [t.roleId, t.droit] })]);
export const membres = pgTable("membres", {
  id: uuid("id").primaryKey().defaultRandom(),
  compteId: uuid("compte_id").notNull(),
  utilisateurId: uuid("utilisateur_id").notNull(),
  roleId: uuid("role_id").notNull(),
  codeHash: text("code_hash"),
  actif: boolean("actif").notNull().default(true),
  creeLe: le("cree_le").notNull().defaultNow(),
});
export const membreEtablissements = pgTable("membre_etablissements", {
  compteId: uuid("compte_id").notNull(),
  membreId: uuid("membre_id").notNull(),
  etablissementId: uuid("etablissement_id").notNull(),
}, (t) => [primaryKey({ columns: [t.membreId, t.etablissementId] })]);
export const appsActives = pgTable("apps_actives", {
  compteId: uuid("compte_id").notNull(),
  etablissementId: uuid("etablissement_id").notNull(),
  app: text("app").notNull(),
  activeLe: le("active_le").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.etablissementId, t.app] })]);
export const evenements = pgTable("evenements", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  compteId: uuid("compte_id").notNull(),
  etablissementId: uuid("etablissement_id"),
  type: text("type").notNull(),
  donnees: jsonb("donnees").$type<Record<string, unknown>>().notNull().default({}),
  creeLe: le("cree_le").notNull().defaultNow(),
  traiteLe: le("traite_le"),
  tentatives: integer("tentatives").notNull().default(0),
  erreur: text("erreur"),
});
export const journal = pgTable("journal", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  compteId: uuid("compte_id").notNull(),
  etablissementId: uuid("etablissement_id"),
  membreId: uuid("membre_id"),
  action: text("action").notNull(),
  cible: text("cible"),
  donnees: jsonb("donnees").$type<Record<string, unknown>>().notNull().default({}),
  creeLe: le("cree_le").notNull().defaultNow(),
});
