/** Les formes des réponses de la famille Équipe (reprises de apps/api/src/apps/equipe). Les dates arrivent en texte ISO. */

// ---------- Équipe
export type Secteur = "salle" | "cuisine";
/** Ce que tout le monde peut savoir d'un collègue. */
export interface FichePublique { id: string; nom: string; poste: string | null; secteur: Secteur | null; competences: string[]; aUnAcces: boolean; moi: boolean; parti: boolean }
export interface DocumentAttendu { cle: string; nom: string; recuLe: string | null }
/** La fiche entière : pour qui gère l'équipe, ou pour la personne elle-même. */
export interface FicheComplete extends FichePublique {
  membreId: string | null; telephone: string | null; email: string | null; adresse: string | null; contrat: string | null;
  /** En centimes par heure. */
  tauxHoraire: number | null;
  /** En minutes par semaine. */
  minutesSemaine: number | null;
  debut: string | null; fin: string | null; finEssai: string | null; auxPourboires: boolean; departLe: string | null; departMotif: string | null;
  documents: DocumentAttendu[];
}
export type Fiche = FichePublique | FicheComplete;
export const estComplete = (f: Fiche): f is FicheComplete => "documents" in f;
export interface FicheSaisie {
  nom: string; telephone?: string | null; email?: string | null; adresse?: string | null; poste?: string | null; secteur?: Secteur | null; competences?: string[];
  contrat?: string | null; tauxHoraire?: number | null; minutesSemaine?: number | null; debut?: string | null; fin?: string | null; finEssai?: string | null; auxPourboires?: boolean;
}
export interface AlerteContrat { ficheId: string; nom: string; sorte: "fin-contrat" | "fin-essai"; date: string; dansJours: number; message: string }
export type SorteConge = "conge" | "maladie" | "absence" | "recuperation";
export interface Conge { id: string; ficheId: string; nom: string; sorte: SorteConge; du: string; au: string; motif: string; statut: "demande" | "accepte" | "refuse" | "annule"; reponse: string | null; creeLe: string }
export type ReglePourboires = "egal" | "heures" | "poste";
export interface Pourboires {
  du: string; au: string; total: number; regle: ReglePourboires; repli: boolean; maPart: number;
  /** Seulement pour qui gère l'équipe. */
  parts?: { ficheId: string; nom: string; poste: string | null; minutes: number; part: number }[];
}

// ---------- Planning
export interface Creneau { id: string; ficheId: string | null; nom: string | null; poste: string; debut: string; fin: string; jour: string; de: string; a: string; pauseMinutes: number; note: string | null; publie: boolean }
export interface CreneauPublie extends Creneau { aMoi: boolean }
export type SorteAlerte = "repos-insuffisant" | "trop-d-heures-jour" | "trop-d-heures-semaine" | "poste-non-couvert" | "chevauchement" | "en-conge" | "indisponible";
export interface AlertePlanning { sorte: SorteAlerte; ficheId: string | null; creneauId: string | null; jour: string; message: string }
export interface SemainePlanning { lundi: string; publie: boolean; brouillons: number; creneaux: Creneau[]; alertes: AlertePlanning[]; avertissement: string }
export interface SemainePubliee { lundi: string; creneaux: CreneauPublie[] }
export interface CoutPlanning {
  lundi: string; total: number; minutes: number; parPoste: Record<string, number>; parFiche: Record<string, number>;
  /** Les noms des personnes dont le taux horaire n'est pas renseigné. */
  sansTaux: string[];
  comparaison: { part: number; partVisee: number | null; depasse: boolean } | null;
}
export interface ReglagesPlanning { postes: string[]; partVisee: number | null; regles: { reposEntreJournees: number; maxJour: number; maxSemaine: number; avertissement: string } }
export interface ModeleSemaine { id: string; nom: string; creneaux: { jour: number; de: string; a: string; poste: string; ficheId: string | null; pauseMinutes: number }[] }
export interface Disponibilite { id: string; ficheId: string; nom: string; sorte: "indisponible" | "souhait"; jour: number | null; date: string | null; de: string | null; a: string | null; note: string | null }
export interface Echange {
  id: string; statut: "propose" | "accepte" | "refuse" | "valide" | "annule"; de: { ficheId: string; nom: string }; vers: { ficheId: string; nom: string };
  creneau: Creneau | null; creneauRetour: Creneau | null; message: string | null; reponse: string | null; creeLe: string; aValider: boolean; aRepondre: boolean;
}
export interface Publication { publies: number; prevenus: string[]; alertes: number }

// ---------- Pointage
export type ActionPointage = "arrivee" | "depart" | "pause" | "reprise";
export interface ReponsePointage { etat: "present" | "en-pause" | "parti"; nom: string; pointageId: string; heure: string; message: string }
export interface Present { pointageId: string; ficheId: string; nom: string; arrivee: string; etat: "present" | "en-pause" }
export interface ReglagesPointage { toleranceRetard: number; arrondi: number; telephone: boolean; lieu: { lat: number; lon: number; rayon: number } | null; enregistrement: { obligatoire: boolean; conservationAnnees: number; detail: string }; avertissement: string }
export interface PointageVu {
  id: string; ficheId: string; jour: string; arrivee: string; depart: string | null; de: string; a: string | null; source: string; valide: boolean; creneauId: string | null;
  enCours: boolean; minutesPresence: number; minutesPause: number; minutesTravaillees: number; minutesComptees: number; minutesPrevues: number | null; retard: number; departAnticipe: number; ecart: number | null;
}
export interface Feuille { ficheId: string; nom: string; pointages: PointageVu[]; minutes: number; minutesPrevues: number; supplementaires: number; enCours: boolean; valide: boolean }
export interface Feuilles { lundi: string; feuilles: Feuille[] }
export interface Ecart { sorte: "retard" | "depart-anticipe" | "absence" | "non-prevu" | "depassement"; ficheId: string; nom: string; jour: string; minutes: number; pointageId: string | null; creneauId: string | null; message: string }
export interface Correction { id: string; ficheId: string; nom: string; pointageId: string | null; arrivee: string; depart: string; pauseMinutes: number | null; motif: string; statut: "demandee" | "acceptee" | "refusee"; reponse: string | null; creeLe: string }
export interface TraceHeures { arrivee?: string | null; depart?: string | null; pauseMinutes?: number | null }
export interface LigneHistorique { le: string; motif: string; avant: TraceHeures; apres: TraceHeures; par: string | null }
export interface MoisValide {
  mois: string; nonValides: number;
  /** « contrat » et « tauxHoraire » ne sont là que pour qui gère l'équipe. */
  personnes: { ficheId: string; nom: string; contrat?: string | null; tauxHoraire?: number | null; minutes: number; supplementaires: number; jours: number }[];
}

// ---------- Tâches et consignes
export type Recurrence = "une-fois" | "jour" | "semaine" | "mois";
export type SorteListe = "ouverture" | "fermeture" | "nettoyage" | "autre";
export interface Tache {
  id: string; listeId: string | null; titre: string; detail: string; ficheId: string | null; nom: string | null; poste: string | null; recurrence: Recurrence; heureLimite: string | null;
  etat: "a-faire" | "faite" | "en-retard"; faitePar: string | null; faiteLe: string | null; commentaire: string | null; pourMoi: boolean;
}
export interface Liste { id: string; nom: string; sorte: SorteListe; heureLimite: string | null; faites: number; total: number; finie: boolean; enRetard: boolean; par: string[]; finieLe: string | null; taches: Tache[] }
export interface Transmission { id: string; texte: string; service: "midi" | "soir" | null; par: string; le: string; jour: string; deMoi: boolean; lue: boolean }
export interface Jour { jour: string; aLireDAbord: boolean; transmissions: Transmission[]; listes: Liste[]; taches: Tache[] }
export interface ModeleListe { cle: string; nom: string; sorte: SorteListe; heureLimite: string | null; taches: string[] }
export interface Retard { tacheId: string; titre: string; liste: string | null; jour: string; heureLimite: string | null; nom: string | null; poste: string | null }
export interface LigneFaite { tacheId: string; titre: string; liste: string | null; jour: string; par: string; le: string; commentaire: string | null; annuleLe: string | null }

// ---------- Annonces
export type Cible = "tous" | "salle" | "cuisine";
export interface Annonce {
  id: string; titre: string; texte: string; sorte: "consigne" | "plat-du-jour" | "rupture" | "retour" | "remplacement"; cible: Cible; importante: boolean; origine: string | null;
  debut: string; fin: string | null; lue: boolean; etat: "programmee" | "en-cours" | "terminee";
}
export interface PriseDePoste { annonces: Annonce[]; aLire: string[]; peutCommencer: boolean }
export interface AnnonceGeree extends Annonce { lectures: number }
export interface Lecteurs { annonceId: string; titre: string; ontLu: { membreId: string; nom: string; luLe: string }[]; pasLu: { membreId: string; nom: string }[] }
