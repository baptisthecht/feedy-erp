/** Les formes des réponses de l'API pour ce lot (reprises de apps/api/src/apps/reseau). */

// ---------- Paie
export interface Absences { conge: number; maladie: number; absence: number; recuperation: number }
export interface LignePaie {
  ficheId: string; nom: string; contrat: string | null; joursTravailles: number;
  minutesNormales: number; minutesSupplementaires: number; minutesNuit: number; joursFeries: number; repas: number; primes: number;
  absences: Absences; pourboires: number;
}
export interface Anomalie { sorte: "semaine-non-validee" | "pointage-sans-depart" | "fiche-sans-contrat"; ficheId: string; nom: string; bloquante: boolean; message: string; jours?: string[] }
export interface RecapPaie {
  mois: string; lignes: LignePaie[];
  totaux: Omit<LignePaie, "ficheId" | "nom" | "contrat">;
  cloture: boolean; clotureLe?: string; cloturePar?: string | null; anomalies: Anomalie[];
}
export interface HistoriquePaie { sorte: "cloture" | "reouverture"; motif: string | null; par: string | null; le: string }
export interface VariablePaie { id: string; ficheId: string; mois: string; sorte: "nuit" | "ferie" | "repas" | "prime"; quantite: number; libelle: string | null; creeLe: string }
export interface ReglagesPaie { prestataire: string | null; format: string; formats: string[] }
export interface FormatPaie { nom: string; version: number; description: string; colonnes: string[] }

// ---------- Groupe
export interface EtablissementDuGroupe { id: string; nom: string; pays: string; monnaie: string }
export interface LigneComparee {
  etablissementId: string; nom: string; monnaie: string; ttc: number; ht: number; tva: number; additions: number; couverts: number;
  ticketMoyen: number | null; remises: number; offerts: number; annulations: number; pourboires: number; part: number | null; rang: number;
}
export interface Consolide { monnaie: string; etablissements: number; ttc: number; ht: number; tva: number; additions: number; couverts: number; remises: number; offerts: number; annulations: number; pourboires: number; ticketMoyen: number | null }
export interface Comparaison {
  periode: { du: string; au: string } | null;
  etablissements: LigneComparee[]; consolide: Consolide[];
  indisponibles: { etablissementId: string; nom: string; message: string }[];
}
export interface CopieCarte { copies: number; dejaPresents: string[]; categoriesCreees: number; ingredientsCrees: number }
export interface PrixPousses {
  modifies: { etablissementId: string; nom: string; platId: string }[];
  sansPlat: { etablissementId: string; nom: string }[];
  echecs: { etablissementId: string; nom: string; message: string }[];
}

// ---------- Connexions
export interface ConnexionVue {
  id: string; sorte: string; service: string; libelle: string; etat: "active" | "panne" | "coupee"; simulee: boolean; lit: string[]; ecrit: string[];
  accordLe: string | null; derniereSynchro: string | null; derniereErreur: string | null; coupeeLe: string | null;
}
export interface ConnexionsVues { connexions: ConnexionVue[]; resume: { fonctionnent: number; enPanne: number; coupees: number } }
export interface ServiceCatalogue { service: string; sorte: string; libelle: string; branche: boolean; simulee: boolean; raison?: string }
export interface CleAcces { id: string; nom: string; debut: string; portee: "lecture" | "ecriture"; creeLe: string; derniereUtilisation: string | null; revoqueLe: string | null }
export interface CleCreee { id: string; jeton: string; portee: string; debut: string }
export interface AbonnementVu { id: string; url: string; types: string[]; actif: boolean; echecsConsecutifs: number; arreteLe: string | null; derniereErreur: string | null; dernierSucces: string | null; creeLe: string }
export interface EnvoiVu { id: number; type: string; statut: "attente" | "envoye" | "abandonne"; tentatives: number; prochaineTentative: string | null; derniereErreur: string | null; creeLe: string; envoyeLe: string | null }

// ---------- Plateformes
export interface PlateformeVue {
  id: string; plateforme: string; libelle: string; simulee: boolean; active: boolean; enPause: boolean; pauseRaison: string | null; commissionBp: number;
  delaiPreparation: number; acceptationAuto: boolean; etat: string; derniereErreur: string | null; derniereSynchro: string | null; enAttente: number;
}
export interface PlateformeDisponible { plateforme: string; nom: string; simulee: boolean }
export interface CommandePlateforme {
  id: string; plateforme: string | undefined; libelle: string | undefined; reference: string; statut: "recue" | "acceptee" | "refusee"; recueLe: string; decideeLe: string | null;
  commandeId: string | null; delaiMinutes: number | null; raisonRefus: string | null; delaiParDefaut: number | undefined;
  client: { nom?: string; telephone?: string } | null; totalPlateforme: number | null;
  lignes: { platId: string; nom: string; quantite: number; note: string | null; prix: number | null }[];
}
export interface ChiffresPlateformes {
  periode: { du: string; au: string }; monnaie: string; note: string;
  plateformes: { plateforme: string; libelle: string; commissionBp: number; commandes: number; ttc: number; ht: number; tva: number; commission: number; net: number; ticketMoyen: number | null }[];
  restaurant: { commandes: number; ttc: number; ht: number; tva: number };
  total: { commandes: number; ttc: number; commission: number; net: number };
}
export interface PlatDePlateforme { platId: string; nom: string; prix: number; prixLivraisonCarte: number; propose: boolean; enVente: boolean; raison: string | null; publie: boolean | null }
export interface AcceptationFaite { commandeId: string; numero: number; total: number; delaiMinutes: number; simulee: boolean; plateformeInformee: boolean }

// ---------- Marques virtuelles
export type HorairesMarque = Record<string, [string, string][]>;
export interface EnseigneVue {
  id: string; nom: string; active: boolean; horaires: HorairesMarque | null; emballage: string | null; consignes: string | null; plateformes: string[]; plats: number; ouverte: boolean;
}
export interface PlatDEnseigne { platId: string; nom: string; nomDansLaCarte: string; prix: number; disponible: boolean; raison: string | null }
export interface CarteEnseigne { id: string; nom: string; active: boolean; ouverte: boolean; ouvreJusqua: string | null; emballage: string | null; consignes: string | null; plats: PlatDEnseigne[] }
export interface ChiffresMarques {
  periode: { du: string; au: string }; monnaie: string;
  enseignes: { enseigne: string; commandes: number; ttc: number; ht: number; tva: number; ticketMoyen: number | null }[];
  sansEnseigne: { enseigne: string; commandes: number; ttc: number; ht: number; tva: number; ticketMoyen: number | null };
  restaurant: { enseigne: string; commandes: number; ttc: number; ht: number; tva: number; ticketMoyen: number | null };
}
export interface BonMarque {
  commandeId: string; envoi: number; numero: number; couverts: number; table: string | null; canal: string; allergies: string | null; envoyeLe: string; minutes: number; enRetard: boolean; pret: boolean;
  lignes: { id: string; nom: string; quantite: number; options: string[]; note: string | null; etat: string }[];
  enseigne: string | null; origine: string | null; emballage: string | null; consignes: string | null;
}
export interface CommandeMarquePrise { commandeId: string; numero: number; enseigne: string }
export interface PlatSimple { id: string; nom: string; etat: string; prix: { surPlace: number; emporter: number; livraison: number } }
