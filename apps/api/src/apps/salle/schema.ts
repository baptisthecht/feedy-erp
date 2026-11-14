/** Les tables de la salle. La vérité est dans migrations/003_salle.sql. */
import { boolean, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const pk = () => uuid("id").primaryKey().defaultRandom();
const compte = () => uuid("compte_id").notNull();

export const zones = pgTable("plan_zones", { id: pk(), compteId: compte(), etablissementId: uuid("etablissement_id").notNull(), nom: text("nom").notNull(), ordre: integer("ordre").notNull().default(0) });
export const tables = pgTable("plan_tables", {
  id: pk(), compteId: compte(), etablissementId: uuid("etablissement_id").notNull(), zoneId: uuid("zone_id"), nom: text("nom").notNull(), places: integer("places").notNull().default(2),
  forme: text("forme").$type<"ronde" | "carree" | "rectangle" | "comptoir">().notNull().default("carree"), x: integer("x").notNull().default(0), y: integer("y").notNull().default(0),
  jeton: text("jeton").notNull(), supprimeLe: le("supprime_le"),
});
export const commandes = pgTable("commandes", {
  id: pk(), compteId: compte(), etablissementId: uuid("etablissement_id").notNull(), canal: text("canal").$type<"table" | "comptoir" | "emporter" | "livraison">().notNull().default("table"),
  tableId: uuid("table_id"), numero: integer("numero").notNull(), couverts: integer("couverts").notNull().default(1), serveurId: uuid("serveur_id"), allergies: text("allergies"),
  ouverteLe: le("ouverte_le").notNull().defaultNow(), additionDemandeeLe: le("addition_demandee_le"), regleeLe: le("reglee_le"), fermeeLe: le("fermee_le"),
  // Vente hors de la table (migration 013_vente.sql) : le client, le créneau, la livraison et les étapes d'une commande en ligne ; « remiseLe » sert aussi à une commande au comptoir retirée.
  jetonSuivi: text("jeton_suivi"), clientNom: text("client_nom"), clientTelephone: text("client_telephone"), clientEmail: text("client_email"), prevueLe: le("prevue_le"),
  adresseLivraison: text("adresse_livraison"), codePostalLivraison: text("code_postal_livraison"), fraisLivraison: integer("frais_livraison").notNull().default(0),
  payeeLe: le("payee_le"), accepteeLe: le("acceptee_le"), refuseeLe: le("refusee_le"), raisonRefus: text("raison_refus"), remiseLe: le("remise_le"), etapePrevenue: text("etape_prevenue"),
  // Réseau (migration 023_reseau.sql) : la plateforme d'où vient la commande (« plateforme:uber-eats ») et l'enseigne (marque virtuelle) dont elle porte le nom.
  origine: text("origine"), enseigne: text("enseigne"),
});
export type EtatLigne = "a-envoyer" | "a-valider" | "envoyee" | "en-preparation" | "prete" | "servie" | "annulee";
export interface OptionChoisie { groupe: string; nom: string; supplement: number }
export const lignes = pgTable("commande_lignes", {
  id: pk(), compteId: compte(), commandeId: uuid("commande_id").notNull(), platId: uuid("plat_id").notNull(), nom: text("nom").notNull(), prixUnitaire: integer("prix_unitaire").notNull(),
  options: jsonb("options").$type<OptionChoisie[]>().notNull().default([]), familleTva: text("famille_tva").notNull(), tauxTva: integer("taux_tva").notNull(), poste: text("poste"), categorie: text("categorie"),
  quantite: integer("quantite").notNull().default(1), note: text("note"), couvert: integer("couvert"), convive: text("convive"), origine: text("origine").$type<"serveur" | "client">().notNull().default("serveur"),
  auteurId: uuid("auteur_id"), etat: text("etat").$type<EtatLigne>().notNull().default("a-envoyer"), envoi: integer("envoi"), offert: boolean("offert").notNull().default(false), raison: text("raison"),
  cle: text("cle"), creeLe: le("cree_le").notNull().defaultNow(), envoyeeLe: le("envoyee_le"), preteLe: le("prete_le"), servieLe: le("servie_le"),
  // Menus et formules (migration 019_formules.sql) : les lignes d'une même formule commandée se retrouvent par « formuleCommandeeId ».
  formuleCommandeeId: uuid("formule_commandee_id"), formuleId: uuid("formule_id"), formuleNom: text("formule_nom"), formuleEtape: text("formule_etape"),
});
export const remises = pgTable("commande_remises", {
  id: pk(), compteId: compte(), commandeId: uuid("commande_id").notNull(), sorte: text("sorte").$type<"pourcent" | "montant">().notNull(), valeur: integer("valeur").notNull(),
  raison: text("raison").notNull(), par: uuid("par"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const paiements = pgTable("paiements", {
  id: pk(), compteId: compte(), commandeId: uuid("commande_id").notNull(), montant: integer("montant").notNull(), pourboire: integer("pourboire").notNull().default(0), moyen: text("moyen").notNull(),
  origine: text("origine").$type<"serveur" | "client">().notNull(), convive: text("convive"), statut: text("statut").$type<"en-cours" | "reussi" | "echoue" | "rembourse">().notNull(),
  reference: text("reference"), expireLe: le("expire_le"), par: uuid("par"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const appels = pgTable("appels", {
  id: pk(), compteId: compte(), commandeId: uuid("commande_id").notNull(), sorte: text("sorte").$type<"serveur" | "addition" | "retour">().notNull(), message: text("message"),
  creeLe: le("cree_le").notNull().defaultNow(), traiteLe: le("traite_le"),
});

export const commandeTables = pgTable("commande_tables", { compteId: compte(), commandeId: uuid("commande_id").notNull(), tableId: uuid("table_id").primaryKey() });
