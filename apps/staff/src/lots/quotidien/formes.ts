/** Les formes des réponses de l'API pour ce lot (reprises de apps/api/src/apps/quotidien). Les dates arrivent en texte. */

// ---------- Mise en place
export type UniteQ = "g" | "ml" | "piece";
export interface LigneMep {
  id: string; ingredientId: string; produit: string; unite: UniteQ; poste: string; besoin: number; reste: number; aPreparer: number; aPreparerLisible: string;
  affecteA: string | null; affecteANom: string | null; fait: boolean; faitLe: string | null; faitPar: string | null; faitParNom: string | null;
}
export interface ListeMep {
  jour: string; couverts: number | null; source: "previsions" | "ventes" | "reservations" | "aucune"; message: string | null;
  postes: { poste: string; lignes: LigneMep[] }[]; avancement: { faites: number; total: number };
  parPersonne: { membreId: string; nom: string | null; lignes: string[] }[];
}
export interface Etiquette { id: string; produit: string; prepareLe: string; limiteLe: string; par: string; conservationHeures: number; texte: string }
export interface ReglagesMep { conservationDefautHeures: number; preparations: { ingredientId: string; conservationHeures: number | null; poste: string | null; exclu: boolean }[] }
export interface Membre { id: string; nom: string; actif: boolean }
export interface IngredientCarte { id: string; nom: string }

// ---------- Hygiène
export type SorteAppareil = "frigo" | "congelateur" | "friteuse";
export interface Seuils {
  frigo: { min: number; max: number }; congelateur: { min: number; max: number }; friteuse: { max: number };
  refroidissement: { depart: number; arrivee: number; minutesMax: number }; remiseEnTemperature: { atteindre: number; minutesMax: number };
  heuresDeReleve: string[]; pays: string; connu: boolean; avertissement: string;
}
export interface AppareilHyg { id: string; nom: string; sorte: SorteAppareil; seuilMin: number | null; seuilMax: number; heures: string[]; jours: number[]; actif: boolean }
export interface TacheHyg { id: string; nom: string; zone: string | null; heures: string[]; jours: number[]; actif: boolean }
export interface Echeance { type: "appareil" | "nettoyage"; id: string; nom: string; heure: string; prevuLe: string; etat: "fait" | "a-faire" | "en-retard"; faitLe: string | null }
export interface Rappels { le: string; enRetard: Echeance[]; aFaire: Echeance[]; faits: Echeance[] }
export interface ReleveFait { id: string; faitLe: string; conforme: boolean; message: string | null }
export interface CorrectionVue { id: string; texte: string; valeurCorrigee: number | null; le: string; par: string }
export type SorteReleve = "temperature" | "nettoyage" | "huile" | "refroidissement" | "remise-en-temperature";
export interface ReleveHist {
  id: string; sorte: SorteReleve; cibleId: string | null; libelle: string; valeur: number | null; conforme: boolean; commentaire: string | null; actionCorrective: string | null;
  photo: string | null; donnees: Record<string, unknown>; faitLe: string; par: string; corrections: CorrectionVue[];
}
export interface RecuHist { id: string; produit: string; lot: string; dlc: string; fournisseur: string; quantite: string | null; recuLe: string; par: string; corrections: CorrectionVue[] }
export interface Historique { periode: { du: string; au: string }; releves: ReleveHist[]; produitsRecus: RecuHist[] }
export interface RecuListe { id: string; produit: string; lot: string; dlc: string; fournisseur: string; quantite: string | null; recuLe: string; parNom: string }

// ---------- Anti-gaspillage
export type RaisonPerte = "perime" | "trop-prepare" | "erreur" | "retour-de-salle" | "casse";
export interface Raison { cle: RaisonPerte; libelle: string }
export interface PerteVue { id: string; ingredientId: string; produit: string; unite: UniteQ; quantite: number; raison: RaisonPerte; raisonLibelle: string; cout: number | null; commentaire: string | null; par: string; le: string }
export interface LigneProduit { ingredientId: string; produit: string; unite: UniteQ; quantite: number; cout: number; pertes: number }
export interface LigneRaison { raison: RaisonPerte; libelle: string; cout: number; [autre: string]: unknown }
export interface Couts {
  periode: { du: string; au: string }; monnaie: string; total: number; nombre: number; sansPrix: string[];
  parSemaine: { lundi: string; total: number; nombre: number; parProduit: LigneProduit[]; parRaison: LigneRaison[] }[];
  parProduit: LigneProduit[]; parRaison: LigneRaison[]; partDesAchats: { achats: number; pourcent: number } | null; pistes: string[]; prixAchatHorsTaxes: boolean;
}
export interface LotProche { id: string; produit: string; ingredientId: string | null; lot: string; dlc: string; fournisseur: string; joursRestants: number }
export interface Proches { aujourdhui: string; jours: number; lots: LotProche[]; platsDuJour: { platId: string; nom: string; produits: string[] }[]; avertissement: string }
export interface ArticleStock { ingredientId: string; nom: string; unite: UniteQ; suivi: boolean; quantite: number; lisible: string }

// ---------- Dépenses
export type SorteCharge = "fixe" | "variable";
export type Frequence = "mensuelle" | "trimestrielle" | "annuelle";
export interface CategorieCharge { id: string; nom: string; sorte: SorteCharge; actif: boolean }
export interface ChargeVue { origine: "saisie" | "recurrente"; id: string; categorieId: string; categorie: string; sorte: SorteCharge; libelle: string; montant: number; jour: string }
export interface ChargesDuMois { mois: string; monnaie: string; charges: ChargeVue[]; fixes: number; variables: number; total: number; avertissement: string }
export interface Recurrente { id: string; categorieId: string; libelle: string; montant: number; frequence: Frequence; jourDuMois: number; debut: string; fin: string | null; actif: boolean }
export interface Resultat {
  mois: string; monnaie: string; avertissement: string; resultat: number; margePourcent: number | null;
  lignes: {
    ventes: { montant: number; ttc: number; tva: number; additions: number };
    matieres: { montant: number; livraisons: { commandeId: string; numero: number; fournisseur: string; jour: string; total: number; facture: { numero: string | null; montant: number | null } | null }[] };
    personnel: { montant: number; source: "saisie" | "planning" | "aucune"; detail: Record<string, number>; sansTaux: string[] };
    autresCharges: { montant: number; parCategorie: { categorieId: string; categorie: string; sorte: SorteCharge; montant: number; lignes: ChargeVue[] }[] };
  };
}
export type Seuil = {
  monnaie: string; aujourdhui: string; personnel: { montant: number; source: string; }; avertissement: string; mois: string; joursEcoules: number; joursDuMois: number; chargesFixes: number; ventes: number;
} & ({ calculable: false; raison: string } | {
  calculable: true; margeSurCoutsVariablesPermille: number; seuilMois: number; seuilAuJour: number; position: "au-dessus" | "en-dessous"; ecart: number; projectionFinDeMois: number;
});
export interface FactureVue { commandeId: string; commande: number; fournisseur: string; numero: string | null; date: string | null; montant: number | null; recu: number; ecart: number | null }
export interface Factures { periode: { du: string; au: string }; monnaie: string; factures: FactureVue[]; total: number; horsTaxes: boolean; avertissement: string }
export interface SemaineTreso {
  du: string; au: string; entrees: number; soldeFin: number;
  sorties: { matieres: number; personnel: number; chargesMoyennes: number; chargesQuiReviennent: number; total: number };
  echeances: { jour: string; libelle: string; montant: number }[];
}
export interface Tresorerie {
  aujourdhui: string; monnaie: string; soldeLe: string | null; soldeAncien: boolean; soldeDepart: number; semaines: SemaineTreso[]; premiereSemaineNegative: string | null;
  base: { ventesHebdo: number; semainesObservees: number; personnelSource: string }; avertissement: string;
}

// ---------- Prévisions
export interface Fourchette { bas: number; prevu: number; haut: number }
export type Confiance = "faible" | "moyenne" | "bonne";
export type PrevisionJour =
  | { prevu: true; jour: string; nomDuJour: string; couverts: Fourchette; ca: Fourchette; confiance: Confiance; observations: number; reservations: number; raisons: string[] }
  | { prevu: false; jour: string; nomDuJour: string; raison: "historique-insuffisant" | "ferme-habituellement"; message: string };
export interface Semaine {
  aujourdhui: string; monnaie: string; jours: PrevisionJour[]; chiffreEnTtc: boolean;
  meteo: { branchee: boolean; message: string }; joursFeries: { pays: string; connu: boolean; avertissement: string };
}
export interface LigneEcart { prevu: number; bas: number; haut: number; reel: number; ecart: number; ecartPourcent: number | null; dansLaFourchette: boolean }
export interface Comparaison {
  periode: { du: string; au: string };
  comparaisons: { jour: string; couverts: LigneEcart; ca: LigneEcart }[];
  bilan: { jours: number; dansLaFourchette: number; erreurMoyennePourcent: number | null };
  sansPrevision: string[];
}
export interface EvenementLocal { id: string; jour: string; nom: string; effet: number }
