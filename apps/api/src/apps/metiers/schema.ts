/** Les tables des quatre apps de métier. La vérité est dans migrations/024_metiers.sql. */
import { bigint, boolean, date, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const pk = () => uuid("id").primaryKey().defaultRandom();
const compte = () => uuid("compte_id").notNull();
const etab = () => uuid("etablissement_id").notNull();

export const reglages = pgTable("metiers_reglages", {
  etablissementId: uuid("etablissement_id").primaryKey(), compteId: compte(),
  livraison: jsonb("livraison").$type<Record<string, unknown>>().notNull().default({}), borne: jsonb("borne").$type<Record<string, unknown>>().notNull().default({}), hotels: jsonb("hotels").$type<Record<string, unknown>>().notNull().default({}),
});

export const livreurs = pgTable("liv_livreurs", { id: pk(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), vehicule: text("vehicule"), actif: boolean("actif").notNull().default(true), creeLe: le("cree_le").notNull().defaultNow() });
export const tournees = pgTable("liv_tournees", {
  id: pk(), compteId: compte(), etablissementId: etab(), livreurId: uuid("livreur_id").notNull(), etat: text("etat").$type<"preparation" | "en-route" | "terminee">().notNull().default("preparation"),
  creeLe: le("cree_le").notNull().defaultNow(), partieLe: le("partie_le"), termineeLe: le("terminee_le"),
});
export const courses = pgTable("liv_courses", {
  id: pk(), compteId: compte(), etablissementId: etab(), commandeId: uuid("commande_id").notNull(), livreurId: uuid("livreur_id").notNull(), tourneeId: uuid("tournee_id"), rang: integer("rang").notNull().default(0),
  etape: text("etape").$type<"attribuee" | "partie" | "livree" | "echec">().notNull().default("attribuee"), code: text("code").notNull(), jeton: text("jeton").notNull(), arriveeSaisie: boolean("arrivee_saisie").notNull().default(false), preuve: text("preuve").$type<"code" | "note">(), preuveNote: text("preuve_note"),
  echecRaison: text("echec_raison"), arriveeEstimee: le("arrivee_estimee"), attribueeLe: le("attribuee_le").notNull().defaultNow(), partieLe: le("partie_le"), livreeLe: le("livree_le"), echecLe: le("echec_le"),
  fraisDus: integer("frais_dus").notNull().default(0), encaisseMoyen: text("encaisse_moyen"), encaisseMontant: integer("encaisse_montant").notNull().default(0), fraisEncaisses: integer("frais_encaisses").notNull().default(0), par: uuid("par"),
});

export const bornes = pgTable("bornes", { appareilId: uuid("appareil_id").primaryKey(), compteId: compte(), etablissementId: etab(), horsService: boolean("hors_service").notNull().default(false), message: text("message") });
export const borneCommandes = pgTable("borne_commandes", {
  commandeId: uuid("commande_id").primaryKey(), compteId: compte(), etablissementId: etab(), appareilId: uuid("appareil_id").notNull(), lieu: text("lieu").$type<"sur-place" | "emporter">().notNull(),
  paiementId: uuid("paiement_id"), langue: text("langue"), creeLe: le("cree_le").notNull().defaultNow(),
});

export type Formule = "chambre-seule" | "petit-dejeuner" | "demi-pension" | "pension-complete";
export type Repas = "petit-dejeuner" | "dejeuner" | "diner";
export const chambres = pgTable("hotel_chambres", { id: pk(), compteId: compte(), etablissementId: etab(), numero: text("numero").notNull(), jeton: text("jeton").notNull(), supprimeLe: le("supprime_le") });
export const sejours = pgTable("hotel_sejours", {
  id: pk(), compteId: compte(), etablissementId: etab(), chambreId: uuid("chambre_id").notNull(), clientNom: text("client_nom").notNull(), arrivee: date("arrivee").notNull(), depart: date("depart").notNull(),
  formule: text("formule").$type<Formule>().notNull().default("chambre-seule"), personnes: integer("personnes").notNull().default(1), termineLe: le("termine_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const hotelCommandes = pgTable("hotel_commandes", {
  commandeId: uuid("commande_id").primaryKey(), compteId: compte(), etablissementId: etab(), chambreId: uuid("chambre_id").notNull(), sejourId: uuid("sejour_id").notNull(),
  lieu: text("lieu").$type<"chambre" | "restaurant">().notNull(), repas: text("repas").$type<Repas>(), compris: boolean("compris").notNull().default(false), creeLe: le("cree_le").notNull().defaultNow(),
});
export const portees = pgTable("hotel_portees", {
  id: pk(), compteId: compte(), etablissementId: etab(), sejourId: uuid("sejour_id").notNull(), commandeId: uuid("commande_id").notNull(), sorte: text("sorte").$type<"porte" | "compris">().notNull(),
  montant: integer("montant").notNull(), repas: text("repas").$type<Repas>(), jour: date("jour").notNull(), libelle: text("libelle").notNull(), reference: text("reference"), envoyeLe: le("envoye_le"), par: uuid("par"), le: le("le").notNull().defaultNow(),
});
export const refus = pgTable("hotel_refus", { id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: compte(), etablissementId: etab(), chambreId: uuid("chambre_id").notNull(), le: le("le").notNull().defaultNow() });

export interface MembreEquipe { nom: string; role?: string; photo?: string }
export interface Photo { url: string; legende?: string }
export interface TexteTraduit { presentation?: string; histoire?: string; description?: string }
export const site = pgTable("site_reglages", {
  etablissementId: uuid("etablissement_id").primaryKey(), compteId: compte(), slug: text("slug"), actif: boolean("actif").notNull().default(false), domaine: text("domaine"), logo: text("logo"),
  presentation: text("presentation").notNull().default(""), histoire: text("histoire").notNull().default(""), equipe: jsonb("equipe").$type<MembreEquipe[]>().notNull().default([]),
  photos: jsonb("photos").$type<Photo[]>().notNull().default([]), pages: jsonb("pages").$type<string[]>().notNull().default(["accueil", "carte", "horaires", "contact"]),
  langues: jsonb("langues").$type<string[]>().notNull().default([]), traductions: jsonb("traductions").$type<Record<string, TexteTraduit>>().notNull().default({}), cuisine: text("cuisine"),
});
export const annonces = pgTable("site_annonces", {
  id: pk(), compteId: compte(), etablissementId: etab(), sorte: text("sorte").$type<"fermeture" | "soiree" | "menu" | "info">().notNull().default("info"), titre: text("titre").notNull(), texte: text("texte").notNull().default(""),
  debut: date("debut"), fin: date("fin"), creeLe: le("cree_le").notNull().defaultNow(),
});
