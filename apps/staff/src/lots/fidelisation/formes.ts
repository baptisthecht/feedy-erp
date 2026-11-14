/** Les formes des réponses de la façade (reprises de apps/api/src/apps/fidelisation). Les dates arrivent en texte ISO. */

// ---------- Fidélité
export interface ReglagesFidelite { mode: "points" | "tampons"; pointsParEuro: number; tamponsParVisite: number; visiteMinimum: number; validiteMois: number | null; carteValiditeMois: number }
export interface Recompense { id: string; nom: string; cout: number; sorte: "montant" | "pourcent"; valeur: number; actif: boolean }
export interface CarteFidelite {
  ficheId: string; nom: string; mode: "points" | "tampons"; solde: number; periment: { points: number; le: string } | null;
  recompenses: { id: string; nom: string; cout: number; disponible: boolean }[];
  historique: { le: string; sorte: "gain" | "recompense"; points: number; libelle: string }[];
}
export interface ClientLigne { id: string; nom: string; email: string | null; telephone: string | null }
export interface CarteCadeauLigne {
  id: string; code: string; valeur: number; solde: number; expireLe: string; etat: "active" | "annulee" | "expiree"; acheteur: string | null; destinataire: string | null; origine: "equipe" | "en-ligne"; vendueLe: string | null;
}
export interface CarteCadeauDetail {
  id: string; code: string; valeur: number; solde: number; expireLe: string; etat: string; acheteur: string | null; destinataire: string | null; message: string | null;
  mouvements: { sorte: string; montant: number; commandeId: string | null; le: string }[];
}
export interface SuiviCartes { vendues: number; nombreVendues: number; utilisees: number; annulees: number; encours: number; expirees: number }

// ---------- Campagnes
export type Canal = "email" | "sms";
export type Groupe = "habitues" | "perdus" | "anniversaire" | "tous";
export type EtatCampagne = "brouillon" | "programmee" | "envoyee" | "active" | "en-pause" | "annulee";
export interface ReglagesCampagnes { expediteurNom: string | null; adresseReponse: string | null; frequenceMax: number; frequenceJours: number }
export interface CampagneLigne { id: string; nom: string; canal: Canal; groupe: Groupe; etat: EtatCampagne; automatique: boolean; programmeeLe: string | null; envoyeeLe: string | null; envoyes: number }
export interface ModeleDepart { cle: string; nom: string; groupe: Groupe; sujet: string; corps: string; corpsSms: string }
export interface ModeleEnregistre { id: string; nom: string; canal: Canal; sujet: string; corps: string }
export interface Modeles { depart: ModeleDepart[]; enregistres: ModeleEnregistre[] }
export interface Estimation { destinataires: number; candidats: number; dejaRecus: number; frequenceAtteinte: number; sms: { segments: number; prixParSegment: number; cout: number; exemple: boolean } | null }
export interface ResultatsCampagne {
  campagne: { id: string; nom: string; etat: EtatCampagne; canal: Canal; groupe: Groupe; fenetreJours: number };
  destinataires: number; messages: number; ouvertures: null; reservations: number; reservationsVenues: number; couverts: number; chiffreAffaires: number; desinscrits: number;
}
export interface Envoi { envoyes: number; candidats: number; dejaRecus: number; frequenceAtteinte: number; sansAccord: number }
export interface CampagneSaisie { nom: string; canal: Canal; groupe: Groupe; parametre?: number | null; sujet?: string; corps: string; automatique?: boolean; heure?: number; fenetreJours?: number }

// ---------- Soirées
export type EtatSoiree = "brouillon" | "publiee" | "annulee";
export interface SoireeLigne { id: string; titre: string; debut: string; prix: number; places: number; placesVendues: number; placesRestantes: number; finVentes: string; etat: EtatSoiree; jeton: string; adresse: string }
export interface Participant { billetId: string; nom: string; places: number; choix: { nom: string; quantite: number }[]; etat: "paye" | "arrive"; code: string; email: string | null; telephone: string | null; montant: number; arriveLe: string | null }
export interface Participants {
  soiree: { id: string; titre: string; debut: string; places: number; placesVendues: number };
  attendus: number; arrives: number; options: { nom: string; quantite: number }[]; participants: Participant[];
  aRembourser: { billetId: string; nom: string; email: string | null; montant: number }[];
}
export interface BilletValide { billetId: string; nom: string; places: number; choix: { nom: string; quantite: number }[]; soiree: string }
export interface SoireeSaisie {
  titre: string; description?: string; debut: string; menu: string; prix: number; places: number; finVentes?: string;
  options?: { nom: string; supplement: number }[]; regle?: "remboursable" | "non-remboursable"; limiteAnnulation?: string | null;
}

// ---------- Événements privés
export type SorteEvenement = "groupe" | "privatisation" | "traiteur";
export type EtatEvenement = "demande" | "devis-envoye" | "accepte" | "confirme" | "passe" | "annule";
export interface ReglagesEvenements { acomptePourcent: number; validiteDevisJours: number; conditions: string }
export interface EvenementLigne { id: string; sorte: SorteEvenement; etat: EtatEvenement; nom: string; date: string; heure: string | null; convives: number; origine: "equipe" | "en-ligne" }
export interface LigneDevis { libelle: string; quantite: number; prixUnitaire: number; taux: number; platId?: string | null }
export interface DevisVu {
  id: string; version: number; etat: "brouillon" | "envoye" | "accepte" | "refuse" | "remplace"; totalTtc: number; totalHt: number; tva: { taux: number; ht: number; tva: number; ttc: number }[];
  lignes: LigneDevis[]; acomptePourcent: number; conditions: string; valableJusquAu: string | null; envoyeLe: string | null; accepteLe: string | null; acceptePar: string | null;
}
export interface PointAFaire { cle: string; libelle: string; echeance: string | null; fait: boolean; origine: "deduit" | "manuel"; id?: string }
export interface EvenementDetail {
  id: string; sorte: SorteEvenement; etat: EtatEvenement; nom: string; email: string | null; telephone: string | null; date: string; heure: string | null; convives: number; lieu: string | null; message: string | null;
  origine: "equipe" | "en-ligne"; raisonAnnulation: string | null; devis: DevisVu[];
  acompte: { id: string; montant: number; etat: "a-recevoir" | "recu"; moyen: string | null; recuLe: string | null } | null; resteAFaire: PointAFaire[];
}
export type LigneEnvoyee = { platId: string; quantite: number; prixUnitaire?: number } | { libelle: string; quantite: number; prixUnitaire: number; taux: number };
export interface DemandeSaisie { sorte: SorteEvenement; nom: string; email?: string | null; telephone?: string | null; date: string; heure?: string | null; convives: number; lieu?: string | null; message?: string | null }
/** Ce qu'on garde de la carte pour composer un devis. */
export interface PlatDeCarte { id: string; nom: string; prix: { surPlace: number; livraison: number } }
