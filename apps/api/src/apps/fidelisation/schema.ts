/** Les tables de la fidélisation. La vérité est dans migrations/021_fidelisation.sql. */
import { bigint, boolean, date, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const pk = () => uuid("id").primaryKey().defaultRandom();
const compte = () => uuid("compte_id").notNull();
const etab = () => uuid("etablissement_id").notNull();

// ---------- Fidélité et cartes cadeaux
export const fidReglages = pgTable("fid_reglages", {
  etablissementId: uuid("etablissement_id").primaryKey(), compteId: compte(), mode: text("mode").$type<"points" | "tampons">().notNull(), pointsParEuro: integer("points_par_euro").notNull(),
  tamponsParVisite: integer("tampons_par_visite").notNull(), visiteMinimum: integer("visite_minimum").notNull(), validiteMois: integer("validite_mois"), carteValiditeMois: integer("carte_validite_mois").notNull(),
});
export const fidRecompenses = pgTable("fid_recompenses", {
  id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), cout: integer("cout").notNull(), sorte: text("sorte").$type<"montant" | "pourcent">().notNull(),
  valeur: integer("valeur").notNull(), actif: boolean("actif").notNull().default(true), creeLe: le("cree_le").notNull().defaultNow(),
});
export const fidMouvements = pgTable("fid_mouvements", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(),
  sorte: text("sorte").$type<"gain" | "recompense">().notNull(), points: integer("points").notNull(), commandeId: uuid("commande_id"), note: text("note"), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});
export const fidUtilisations = pgTable("fid_utilisations", {
  id: pk(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), recompenseId: uuid("recompense_id").notNull(), nom: text("nom").notNull(), cout: integer("cout").notNull(),
  commandeId: uuid("commande_id").notNull(), remise: integer("remise").notNull(), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});
export const fidRattachements = pgTable("fid_rattachements", {
  commandeId: uuid("commande_id").primaryKey(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});
export const fidAcces = pgTable("fid_acces", { empreinte: text("empreinte").primaryKey(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), expireLe: le("expire_le").notNull() });
export const fidCartes = pgTable("fid_cartes", {
  id: pk(), compteId: compte(), etablissementId: etab(), code: text("code").notNull(), valeur: integer("valeur").notNull(), expireLe: le("expire_le").notNull(),
  etat: text("etat").$type<"a-payer" | "active" | "annulee">().notNull(), origine: text("origine").$type<"equipe" | "en-ligne">().notNull(),
  acheteurNom: text("acheteur_nom"), acheteurEmail: text("acheteur_email"), destinataireNom: text("destinataire_nom"), destinataireEmail: text("destinataire_email"), message: text("message"),
  referencePaiement: text("reference_paiement"), vendueLe: le("vendue_le"), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});
export const fidCartesMouvements = pgTable("fid_cartes_mouvements", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: compte(), etablissementId: etab(), carteId: uuid("carte_id").notNull(),
  sorte: text("sorte").$type<"achat" | "utilisation" | "annulation">().notNull(), montant: integer("montant").notNull(), commandeId: uuid("commande_id"), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});

// ---------- Campagnes
export type CanalCampagne = "email" | "sms";
export type GroupeCampagne = "habitues" | "perdus" | "anniversaire" | "tous";
export const campReglages = pgTable("camp_reglages", {
  etablissementId: uuid("etablissement_id").primaryKey(), compteId: compte(), expediteurNom: text("expediteur_nom"), adresseReponse: text("adresse_reponse"), frequenceMax: integer("frequence_max").notNull(), frequenceJours: integer("frequence_jours").notNull(),
});
export const campModeles = pgTable("camp_modeles", {
  id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), canal: text("canal").$type<CanalCampagne>().notNull(), sujet: text("sujet").notNull().default(""), corps: text("corps").notNull(), creeLe: le("cree_le").notNull().defaultNow(),
});
export const campCampagnes = pgTable("camp_campagnes", {
  id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), canal: text("canal").$type<CanalCampagne>().notNull(), groupe: text("groupe").$type<GroupeCampagne>().notNull(),
  parametre: integer("parametre"), sujet: text("sujet").notNull().default(""), corps: text("corps").notNull(), etat: text("etat").$type<"brouillon" | "programmee" | "envoyee" | "active" | "en-pause" | "annulee">().notNull().default("brouillon"),
  automatique: boolean("automatique").notNull().default(false), programmeeLe: le("programmee_le"), heure: integer("heure").notNull().default(10), renvoiJours: integer("renvoi_jours"), fenetreJours: integer("fenetre_jours").notNull().default(7),
  envoyeeLe: le("envoyee_le"), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});
export const campEnvois = pgTable("camp_envois", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: compte(), etablissementId: etab(), campagneId: uuid("campagne_id").notNull(), ficheId: uuid("fiche_id").notNull(),
  canal: text("canal").$type<CanalCampagne>().notNull(), envoyeLe: le("envoye_le").notNull().defaultNow(), lienEmpreinte: text("lien_empreinte").notNull(),
});
export const campAnniversaires = pgTable("camp_anniversaires", { ficheId: uuid("fiche_id").primaryKey(), compteId: compte(), etablissementId: etab(), mois: integer("mois").notNull(), jour: integer("jour").notNull() });

// ---------- Soirées à thème
export const soirees = pgTable("soir_soirees", {
  id: pk(), compteId: compte(), etablissementId: etab(), jeton: text("jeton").notNull(), titre: text("titre").notNull(), description: text("description").notNull().default(""), debut: le("debut").notNull(), menu: text("menu").notNull(),
  prix: integer("prix").notNull(), places: integer("places").notNull(), placesVendues: integer("places_vendues").notNull().default(0), finVentes: le("fin_ventes").notNull(),
  options: jsonb("options").$type<{ nom: string; supplement: number }[]>().notNull().default([]), regle: text("regle").$type<"remboursable" | "non-remboursable">().notNull(), limiteAnnulation: le("limite_annulation"),
  etat: text("etat").$type<"brouillon" | "publiee" | "annulee">().notNull().default("brouillon"), raisonAnnulation: text("raison_annulation"), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});
export const billets = pgTable("soir_billets", {
  id: pk(), compteId: compte(), etablissementId: etab(), soireeId: uuid("soiree_id").notNull(), empreinte: text("empreinte").notNull(), code: text("code").notNull(), ficheId: uuid("fiche_id"),
  nom: text("nom").notNull(), email: text("email"), telephone: text("telephone"), places: integer("places").notNull(), choix: jsonb("choix").$type<{ nom: string; quantite: number; supplement: number }[]>().notNull().default([]),
  montant: integer("montant").notNull(), etat: text("etat").$type<"a-payer" | "paye" | "arrive" | "annule" | "expire">().notNull(), rembourse: integer("rembourse").notNull().default(0), referencePaiement: text("reference_paiement"),
  retenuJusquAu: le("retenu_jusqu_au"), payeLe: le("paye_le"), arriveLe: le("arrive_le"), annuleLe: le("annule_le"), creeLe: le("cree_le").notNull().defaultNow(),
});

// ---------- Événements
export const evtReglages = pgTable("evt_reglages", {
  etablissementId: uuid("etablissement_id").primaryKey(), compteId: compte(), acomptePourcent: integer("acompte_pourcent").notNull(), validiteDevisJours: integer("validite_devis_jours").notNull(), conditions: text("conditions").notNull().default(""),
});
export type SorteEvenement = "groupe" | "privatisation" | "traiteur";
export const evenementsPrives = pgTable("evt_evenements", {
  id: pk(), compteId: compte(), etablissementId: etab(), sorte: text("sorte").$type<SorteEvenement>().notNull(), etat: text("etat").$type<"demande" | "devis-envoye" | "accepte" | "confirme" | "passe" | "annule">().notNull().default("demande"),
  ficheId: uuid("fiche_id"), nom: text("nom").notNull(), email: text("email"), telephone: text("telephone"), dateEvenement: date("date_evenement").notNull(), heure: text("heure"), convives: integer("convives").notNull(),
  lieu: text("lieu"), message: text("message"), origine: text("origine").$type<"equipe" | "en-ligne">().notNull(), raisonAnnulation: text("raison_annulation"), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});
export const devis = pgTable("evt_devis", {
  id: pk(), compteId: compte(), etablissementId: etab(), evenementId: uuid("evenement_id").notNull(), version: integer("version").notNull(),
  lignes: jsonb("lignes").$type<{ libelle: string; quantite: number; prixUnitaire: number; taux: number; platId?: string | null }[]>().notNull(),
  tva: jsonb("tva").$type<{ taux: number; ht: number; tva: number; ttc: number }[]>().notNull(), totalTtc: integer("total_ttc").notNull(), totalHt: integer("total_ht").notNull(),
  acomptePourcent: integer("acompte_pourcent").notNull(), conditions: text("conditions").notNull().default(""), etat: text("etat").$type<"brouillon" | "envoye" | "accepte" | "refuse" | "remplace">().notNull().default("brouillon"),
  empreinte: text("empreinte"), valableJusquAu: le("valable_jusqu_au"), envoyeLe: le("envoye_le"), accepteLe: le("accepte_le"), acceptePar: text("accepte_par"), creeLe: le("cree_le").notNull().defaultNow(), par: uuid("par"),
});
export const acomptes = pgTable("evt_acomptes", {
  id: pk(), compteId: compte(), etablissementId: etab(), evenementId: uuid("evenement_id").notNull(), devisId: uuid("devis_id").notNull(), montant: integer("montant").notNull(),
  etat: text("etat").$type<"a-recevoir" | "recu">().notNull().default("a-recevoir"), moyen: text("moyen"), recuLe: le("recu_le"), par: uuid("par"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const taches = pgTable("evt_taches", {
  id: pk(), compteId: compte(), etablissementId: etab(), evenementId: uuid("evenement_id").notNull(), libelle: text("libelle").notNull(), echeance: date("echeance"), faitLe: le("fait_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
