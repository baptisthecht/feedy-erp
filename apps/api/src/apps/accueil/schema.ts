/** Les tables de l'accueil. La vérité est dans migrations/011_accueil.sql. */
import { bigint, boolean, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const pk = () => uuid("id").primaryKey().defaultRandom();
const compte = () => uuid("compte_id").notNull();
const etablissement = () => uuid("etablissement_id").notNull();

export const accesPublics = pgTable("client_acces_publics", { etablissementId: uuid("etablissement_id").primaryKey(), compteId: compte(), jeton: text("jeton").notNull(), creeLe: le("cree_le").notNull().defaultNow() });

export const fiches = pgTable("client_fiches", {
  id: pk(), compteId: compte(), etablissementId: etablissement(), nom: text("nom").notNull().default(""), email: text("email"), telephone: text("telephone"),
  allergies: text("allergies"), preferences: text("preferences"), etiquettes: text("etiquettes").array().notNull().default([]),
  derniereActiviteLe: le("derniere_activite_le").notNull().defaultNow(), effaceLe: le("efface_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const identifiants = pgTable("client_identifiants", {
  compteId: compte(), etablissementId: etablissement(), sorte: text("sorte").$type<"email" | "telephone">().notNull(), valeur: text("valeur").notNull(), ficheId: uuid("fiche_id").notNull(),
}, (t) => [primaryKey({ columns: [t.etablissementId, t.sorte, t.valeur] })]);
export type Canal = "email" | "sms";
export const consentements = pgTable("client_consentements", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: compte(), ficheId: uuid("fiche_id").notNull(),
  canal: text("canal").$type<Canal>().notNull(), accord: boolean("accord").notNull(), source: text("source").notNull(), le: le("le").notNull().defaultNow(),
});
export const notes = pgTable("client_notes", { id: pk(), compteId: compte(), ficheId: uuid("fiche_id").notNull(), texte: text("texte").notNull(), membreId: uuid("membre_id"), creeLe: le("cree_le").notNull().defaultNow() });

export type EtatReservation = "en-attente" | "confirmee" | "arrivee" | "absente" | "annulee";
export const reservations = pgTable("resa_reservations", {
  id: pk(), compteId: compte(), etablissementId: etablissement(), clientId: uuid("client_id"), tableId: uuid("table_id"),
  nom: text("nom").notNull(), email: text("email"), telephone: text("telephone"), couverts: integer("couverts").notNull(),
  debut: le("debut").notNull(), fin: le("fin").notNull(), etat: text("etat").$type<EtatReservation>().notNull().default("confirmee"),
  origine: text("origine").$type<"equipe" | "en-ligne">().notNull(), demandes: text("demandes"),
  garantieSorte: text("garantie_sorte").$type<"acompte" | "empreinte">(), garantieMontant: integer("garantie_montant"), garantiePolitique: text("garantie_politique"),
  garantieAnnulationHeures: integer("garantie_annulation_heures"), garantieEtat: text("garantie_etat").$type<"a-demander" | "reglee" | "rendue" | "gardee">(),
  lienEmpreinte: text("lien_empreinte"), rappelLe: le("rappel_le"), commandeId: uuid("commande_id"), depense: integer("depense"),
  creePar: uuid("cree_par"), creeLe: le("cree_le").notNull().defaultNow(), modifieeLe: le("modifiee_le"), annuleeLe: le("annulee_le"),
});

export type EtatInscription = "en-attente" | "prevenue" | "installee" | "annulee" | "expiree";
export const inscriptions = pgTable("file_inscriptions", {
  id: pk(), compteId: compte(), etablissementId: etablissement(), clientId: uuid("client_id"), nom: text("nom").notNull(), couverts: integer("couverts").notNull(),
  telephone: text("telephone"), origine: text("origine").$type<"equipe" | "client">().notNull(), suiviEmpreinte: text("suivi_empreinte"),
  etat: text("etat").$type<EtatInscription>().notNull().default("en-attente"), tableId: uuid("table_id"),
  prevenueLe: le("prevenue_le"), expireLe: le("expire_le"), termineeLe: le("terminee_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
