/** Les tables du réseau (Paie, Connexions, Plateformes de livraison, Marques virtuelles). La vérité est dans migrations/023_reseau.sql. */
import type { Horaires } from "@feedy/core";
import { bigint, boolean, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const pk = () => uuid("id").primaryKey().defaultRandom();
const compte = () => uuid("compte_id").notNull();
const etab = () => uuid("etablissement_id").notNull();
const identite = (nom: string) => bigint(nom, { mode: "number" }).primaryKey().generatedAlwaysAsIdentity();

// ---------- Paie
export const paieReglages = pgTable("paie_reglages", { compteId: compte(), etablissementId: uuid("etablissement_id").primaryKey(), prestataire: text("prestataire"), format: text("format").notNull().default("generique") });
export type SorteVariable = "nuit" | "ferie" | "repas" | "prime";
export const paieVariables = pgTable("paie_variables", {
  id: pk(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), mois: text("mois").notNull(), sorte: text("sorte").$type<SorteVariable>().notNull(),
  quantite: integer("quantite").notNull(), libelle: text("libelle"), par: uuid("par"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const paieClotures = pgTable("paie_clotures", {
  id: identite("id"), compteId: compte(), etablissementId: etab(), mois: text("mois").notNull(), sorte: text("sorte").$type<"cloture" | "reouverture">().notNull(),
  motif: text("motif"), recapitulatif: jsonb("recapitulatif").$type<unknown>(), par: uuid("par"), le: le("le").notNull().defaultNow(),
});

// ---------- Connexions
export type SorteConnexion = "plateforme-livraison" | "comptabilite" | "paie" | "paiement" | "google" | "caisse" | "autre";
export const connexions = pgTable("connexions", {
  id: pk(), compteId: compte(), etablissementId: etab(), sorte: text("sorte").$type<SorteConnexion>().notNull(), service: text("service").notNull(), libelle: text("libelle").notNull(),
  etat: text("etat").$type<"active" | "panne" | "coupee">().notNull().default("active"), lit: text("lit").array().notNull().default([]), ecrit: text("ecrit").array().notNull().default([]),
  simulee: boolean("simulee").notNull().default(false), accordLe: le("accord_le").notNull(), accordPar: uuid("accord_par"), derniereSynchro: le("derniere_synchro"), derniereErreur: text("derniere_erreur"),
  coupeeLe: le("coupee_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const jetons = pgTable("connexions_jetons", {
  id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), empreinte: text("empreinte").notNull(), debut: text("debut").notNull(), portee: text("portee").$type<"lecture" | "ecriture">().notNull(),
  creePar: uuid("cree_par"), creeLe: le("cree_le").notNull().defaultNow(), derniereUtilisation: le("derniere_utilisation"), revoqueLe: le("revoque_le"),
});
export const abonnements = pgTable("connexions_abonnements", {
  id: pk(), compteId: compte(), etablissementId: etab(), url: text("url").notNull(), types: text("types").array().notNull(), secret: text("secret").notNull(), actif: boolean("actif").notNull().default(true),
  echecsConsecutifs: integer("echecs_consecutifs").notNull().default(0), arreteLe: le("arrete_le"), derniereErreur: text("derniere_erreur"), dernierSucces: le("dernier_succes"), creePar: uuid("cree_par"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const envois = pgTable("connexions_envois", {
  id: identite("id"), compteId: compte(), abonnementId: uuid("abonnement_id").notNull(), evenementId: bigint("evenement_id", { mode: "number" }).notNull(), type: text("type").notNull(), corps: text("corps").notNull(),
  statut: text("statut").$type<"attente" | "envoye" | "abandonne">().notNull().default("attente"), tentatives: integer("tentatives").notNull().default(0), prochaineTentative: le("prochaine_tentative").notNull().defaultNow(),
  derniereErreur: text("derniere_erreur"), creeLe: le("cree_le").notNull().defaultNow(), envoyeLe: le("envoye_le"),
});

// ---------- Plateformes de livraison
export const liens = pgTable("plateformes_liens", {
  id: pk(), compteId: compte(), etablissementId: etab(), plateforme: text("plateforme").notNull(), libelle: text("libelle").notNull(), active: boolean("active").notNull().default(true),
  enPause: boolean("en_pause").notNull().default(false), pauseRaison: text("pause_raison"), commissionBp: integer("commission_bp").notNull().default(0), delaiPreparation: integer("delai_preparation").notNull().default(20),
  acceptationAuto: boolean("acceptation_auto").notNull().default(false), etat: text("etat").$type<"ok" | "panne">().notNull().default("ok"), derniereErreur: text("derniere_erreur"),
  derniereSynchro: le("derniere_synchro"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const platsDePlateforme = pgTable("plateformes_plats", {
  compteId: compte(), lienId: uuid("lien_id").notNull(), platId: uuid("plat_id").notNull(), prix: integer("prix").notNull(), propose: boolean("propose").notNull().default(true), enVentePublie: boolean("en_vente_publie"),
}, (t) => [primaryKey({ columns: [t.lienId, t.platId] })]);
export type ActionPlateforme = "retirer" | "remettre" | "carte" | "pause" | "reprise" | "accepter" | "refuser";
export const actions = pgTable("plateformes_actions", {
  id: identite("id"), compteId: compte(), etablissementId: etab(), lienId: uuid("lien_id").notNull(), action: text("action").$type<ActionPlateforme>().notNull(), platId: uuid("plat_id"), reference: text("reference"), delaiMinutes: integer("delai_minutes"), raison: text("raison"),
  statut: text("statut").$type<"attente" | "fait" | "annulee">().notNull().default("attente"), tentatives: integer("tentatives").notNull().default(0), derniereErreur: text("derniere_erreur"),
  creeLe: le("cree_le").notNull().defaultNow(), faitLe: le("fait_le"),
});
export interface ContenuCommande {
  client?: { nom?: string; telephone?: string };
  lignes: { platId: string; quantite: number; options?: string[]; note?: string }[];
  /** Ce que la plateforme dit avoir encaissé du client, en centimes : sert à contrôler, pas à facturer. */
  total?: number | null;
  enseigneId?: string | null;
}
export const commandesDePlateforme = pgTable("plateformes_commandes", {
  id: pk(), compteId: compte(), etablissementId: etab(), lienId: uuid("lien_id").notNull(), reference: text("reference").notNull(), statut: text("statut").$type<"recue" | "acceptee" | "refusee">().notNull().default("recue"),
  contenu: jsonb("contenu").$type<ContenuCommande>().notNull(), commandeId: uuid("commande_id"), delaiMinutes: integer("delai_minutes"), raisonRefus: text("raison_refus"),
  recueLe: le("recue_le").notNull().defaultNow(), decideeLe: le("decidee_le"),
});

// ---------- Marques virtuelles
export const enseignes = pgTable("marques_enseignes", {
  id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), horaires: jsonb("horaires").$type<Horaires | null>(), emballage: text("emballage"), consignes: text("consignes"),
  plateformes: text("plateformes").array().notNull().default([]), active: boolean("active").notNull().default(true), creeLe: le("cree_le").notNull().defaultNow(),
});
export const platsDEnseigne = pgTable("marques_plats", {
  compteId: compte(), enseigneId: uuid("enseigne_id").notNull(), platId: uuid("plat_id").notNull(), nom: text("nom").notNull(), prix: integer("prix").notNull(), ordre: integer("ordre").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.enseigneId, t.platId] })]);
