/** Les tables de la famille Équipe. La vérité est dans migrations/014_equipe.sql. */
import { bigint, boolean, date, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const pk = () => uuid("id").primaryKey().defaultRandom(), compte = () => uuid("compte_id").notNull(), etab = () => uuid("etablissement_id").notNull();

export const reglagesEquipe = pgTable("equipe_reglages", { etablissementId: uuid("etablissement_id").primaryKey(), compteId: compte(), reglages: jsonb("reglages").$type<Record<string, unknown>>().notNull().default({}) });
export const fiches = pgTable("equipe_fiches", {
  id: pk(), compteId: compte(), etablissementId: etab(), membreId: uuid("membre_id"), nom: text("nom").notNull(), telephone: text("telephone"), email: text("email"), adresse: text("adresse"),
  poste: text("poste"), secteur: text("secteur").$type<"salle" | "cuisine">(), competences: text("competences").array().notNull().default([]),
  contrat: text("contrat"), tauxHoraire: integer("taux_horaire"), minutesSemaine: integer("minutes_semaine"), debut: date("debut"), fin: date("fin"), finEssai: date("fin_essai"),
  documents: jsonb("documents").$type<Record<string, string>>().notNull().default({}), auxPourboires: boolean("aux_pourboires").notNull().default(true),
  departLe: date("depart_le"), departMotif: text("depart_motif"), accesCoupeLe: le("acces_coupe_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const conges = pgTable("equipe_conges", {
  id: pk(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), sorte: text("sorte").$type<"conge" | "maladie" | "absence" | "recuperation">().notNull(),
  du: date("du").notNull(), au: date("au").notNull(), motif: text("motif").notNull().default(""), statut: text("statut").$type<"demande" | "accepte" | "refuse" | "annule">().notNull().default("demande"),
  demandePar: uuid("demande_par"), decidePar: uuid("decide_par"), decideLe: le("decide_le"), reponse: text("reponse"), creeLe: le("cree_le").notNull().defaultNow(),
});

export const creneaux = pgTable("planning_creneaux", {
  id: pk(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id"), poste: text("poste").notNull(), debut: le("debut").notNull(), fin: le("fin").notNull(),
  pauseMinutes: integer("pause_minutes").notNull().default(0), note: text("note"), publieLe: le("publie_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export interface CreneauModele { jour: number; de: string; a: string; poste: string; ficheId: string | null; pauseMinutes: number }
export const modeles = pgTable("planning_modeles", { id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), creneaux: jsonb("creneaux").$type<CreneauModele[]>().notNull().default([]), creeLe: le("cree_le").notNull().defaultNow() });
export const disponibilites = pgTable("planning_disponibilites", {
  id: pk(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), sorte: text("sorte").$type<"indisponible" | "souhait">().notNull(),
  jour: integer("jour"), date: date("date"), de: text("de"), a: text("a"), note: text("note"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const echanges = pgTable("planning_echanges", {
  id: pk(), compteId: compte(), etablissementId: etab(), creneauId: uuid("creneau_id").notNull(), deFiche: uuid("de_fiche").notNull(), versFiche: uuid("vers_fiche").notNull(), creneauRetourId: uuid("creneau_retour_id"),
  message: text("message"), statut: text("statut").$type<"propose" | "accepte" | "valide" | "refuse" | "annule">().notNull().default("propose"),
  decidePar: uuid("decide_par"), decideLe: le("decide_le"), reponse: text("reponse"), creeLe: le("cree_le").notNull().defaultNow(),
});

export const pointages = pgTable("pointage_pointages", {
  id: pk(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), creneauId: uuid("creneau_id"), arrivee: le("arrivee").notNull(), depart: le("depart"),
  pauseCorrigee: integer("pause_corrigee"), source: text("source").$type<"tablette" | "telephone" | "responsable" | "correction">().notNull(), valideLe: le("valide_le"), validePar: uuid("valide_par"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const pauses = pgTable("pointage_pauses", { id: pk(), compteId: compte(), pointageId: uuid("pointage_id").notNull(), debut: le("debut").notNull(), fin: le("fin") });
export const historique = pgTable("pointage_historique", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: compte(), pointageId: uuid("pointage_id").notNull(), par: uuid("par"), le: le("le").notNull().defaultNow(),
  motif: text("motif").notNull(), avant: jsonb("avant").$type<Record<string, unknown>>().notNull().default({}), apres: jsonb("apres").$type<Record<string, unknown>>().notNull().default({}),
});
export const corrections = pgTable("pointage_corrections", {
  id: pk(), compteId: compte(), etablissementId: etab(), ficheId: uuid("fiche_id").notNull(), pointageId: uuid("pointage_id"), arrivee: le("arrivee").notNull(), depart: le("depart").notNull(), pauseMinutes: integer("pause_minutes"),
  motif: text("motif").notNull(), statut: text("statut").$type<"demandee" | "acceptee" | "refusee">().notNull().default("demandee"), demandePar: uuid("demande_par"), decidePar: uuid("decide_par"), decideLe: le("decide_le"),
  reponse: text("reponse"), creeLe: le("cree_le").notNull().defaultNow(),
});

export const listes = pgTable("tache_listes", {
  id: pk(), compteId: compte(), etablissementId: etab(), nom: text("nom").notNull(), sorte: text("sorte").$type<"ouverture" | "fermeture" | "nettoyage" | "autre">().notNull().default("autre"),
  heureLimite: text("heure_limite"), supprimeLe: le("supprime_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const taches = pgTable("tache_taches", {
  id: pk(), compteId: compte(), etablissementId: etab(), listeId: uuid("liste_id"), titre: text("titre").notNull(), detail: text("detail").notNull().default(""), ficheId: uuid("fiche_id"), poste: text("poste"),
  recurrence: text("recurrence").$type<"une-fois" | "jour" | "semaine" | "mois">().notNull().default("jour"), jourSemaine: integer("jour_semaine"), jourMois: integer("jour_mois"), date: date("date"),
  heureLimite: text("heure_limite"), ordre: integer("ordre").notNull().default(0), supprimeLe: le("supprime_le"), creePar: uuid("cree_par"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const faites = pgTable("tache_faites", {
  id: pk(), compteId: compte(), tacheId: uuid("tache_id").notNull(), jour: date("jour").notNull(), faitPar: uuid("fait_par"), faitParNom: text("fait_par_nom").notNull(), faitLe: le("fait_le").notNull().defaultNow(),
  commentaire: text("commentaire"), annuleLe: le("annule_le"), annulePar: uuid("annule_par"),
});
export const signalements = pgTable("tache_signalements", { compteId: compte(), tacheId: uuid("tache_id").notNull(), jour: date("jour").notNull(), le: le("le").notNull().defaultNow() }, (t) => [primaryKey({ columns: [t.tacheId, t.jour] })]);
export const transmissions = pgTable("tache_transmissions", {
  id: pk(), compteId: compte(), etablissementId: etab(), texte: text("texte").notNull(), service: text("service").$type<"midi" | "soir">(), par: uuid("par"), parNom: text("par_nom").notNull(), creeLe: le("cree_le").notNull().defaultNow(),
});
export const transmissionLues = pgTable("tache_transmission_lues", { compteId: compte(), transmissionId: uuid("transmission_id").notNull(), membreId: uuid("membre_id").notNull(), luLe: le("lu_le").notNull().defaultNow() },
  (t) => [primaryKey({ columns: [t.transmissionId, t.membreId] })]);

export const annonces = pgTable("annonce_annonces", {
  id: pk(), compteId: compte(), etablissementId: etab(), titre: text("titre").notNull(), texte: text("texte").notNull().default(""),
  sorte: text("sorte").$type<"consigne" | "plat-du-jour" | "rupture" | "retour" | "remplacement">().notNull().default("consigne"), cible: text("cible").$type<"tous" | "salle" | "cuisine">().notNull().default("tous"),
  importante: boolean("importante").notNull().default(false), debut: le("debut").notNull().defaultNow(), fin: le("fin"), origine: text("origine").$type<"manuelle" | "carte">().notNull().default("manuelle"),
  reference: text("reference"), par: uuid("par"), supprimeLe: le("supprime_le"), creeLe: le("cree_le").notNull().defaultNow(),
});
export const lectures = pgTable("annonce_lectures", { compteId: compte(), annonceId: uuid("annonce_id").notNull(), membreId: uuid("membre_id").notNull(), luLe: le("lu_le").notNull().defaultNow() },
  (t) => [primaryKey({ columns: [t.annonceId, t.membreId] })]);
