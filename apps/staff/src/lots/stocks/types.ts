/** Les formes des réponses des Fiches techniques, des Stocks et des Achats (reprises de apps/api/src/apps/stocks). */

/** L'unité de base d'un ingrédient : celle des recettes et du stock. */
export type Unite = "g" | "ml" | "piece";
/** Un prix d'achat hors taxes : « centimes » pour « pour » unités de base. */
export interface Prix { centimes: number; pour: number }
export interface UniteAchat { nom: string; facteur: number }

// ---------- Fiches techniques
export interface IngredientRegle {
  id: string; nom: string; allergenes: string[]; enRupture: boolean;
  unite: Unite | null; rendement: number;
  /** Vide aussi quand le rôle ne montre pas les coûts. */
  prix: Prix | null; achat: UniteAchat | null;
}
export interface LigneFiche { ingredientId: string; nom: string; unite: Unite | null; quantite: number | null; rendement: number; brut: number | null; cout: number | null; indispensable: boolean }
export interface OptionFiche {
  optionId: string; groupe: string; nom: string; supplement: number; ingredientId: string | null; ingredient: string | null;
  unite: Unite | null; quantite: number | null; brut: number | null; cout: number | null; marge: number | null;
}
export interface Etape { texte: string; photo: string | null }
export interface Fiche {
  platId: string; nom: string; categorieId: string | null; photo: string | null; poste: string | null;
  allergenes: string[]; allergenesRenseignes: boolean;
  ingredients: LigneFiche[]; options: OptionFiche[]; etapes: Etape[];
  complet: boolean; manquants: string[];
  prix: { ttc: number; ht: number; tauxTva: number };
  /** Tout ce qui suit est vide quand le rôle ne montre pas les coûts. Les taux sont en millièmes : 712 = 71,2 %. */
  cout: number | null; marge: number | null; tauxMarge: number | null; partCout: number | null;
  margeVisee: number | null; prixConseille: { ht: number; ttc: number } | null;
}
export interface Marges { etablissement: number | null; categories: { categorieId: string; nom: string; marge: number | null }[] }

// ---------- Stocks
export interface Article {
  ingredientId: string; nom: string; unite: Unite; suivi: boolean; quantite: number; lisible: string;
  seuil: number | null; aRecommander: number | null; lieuId: string | null; lieu: string | null; achat: UniteAchat | null;
  bas: boolean; enRupture: boolean;
  /** Vide quand le rôle ne montre pas la valeur du stock. */
  valeur: number | null;
}
export interface Lieu { id: string; nom: string }
export type SorteMouvement = "reception" | "vente" | "perte" | "casse" | "repas-personnel" | "inventaire";
export type SorteSortie = "perte" | "casse" | "repas-personnel";
export interface Mouvement {
  id: number; ingredientId: string; ingredient: string; sorte: SorteMouvement;
  /** Signé : négatif pour ce qui sort. */
  quantite: number; valeur: number; stockApres: number;
  par: string | null; parNom: string | null; raison: string | null; le: string;
}
export interface Comptage { lieuId: string | null; quantite: number; par: string | null; parNom: string | null; le: string }
export interface ArticleInventaire { ingredientId: string; nom: string; unite: Unite; lieuId: string | null; lieu: string | null; attendu: number; comptages: Comptage[]; compte: number | null }
export interface InventaireEnCours { id: string; ouvertLe: string; articles: ArticleInventaire[] }
export interface Ecart { ingredientId: string; ingredient: string; unite: Unite; attendu: number; compte: number; ecart: number; valeur: number }
export interface Cloture { inventaireId: string; ecarts: Ecart[]; valeur: number; nonComptes: { ingredientId: string; ingredient: string }[]; ruptures: string[]; retours: string[] }
export interface InventairePasse { id: string; ouvertLe: string; clotureLe: string; produits: number; valeur: number }
export interface EcartsInventaire { inventaireId: string; clotureLe: string; ecarts: Ecart[]; valeur: number }

// ---------- Achats
export interface Offre { ingredientId: string; ingredient: string; unite: Unite; reference: string | null; conditionnement: string; facteur: number; prix: number }
export interface Fournisseur {
  id: string; nom: string; email: string | null; telephone: string | null;
  /** 1 = lundi, 7 = dimanche. */
  joursCommande: number[]; joursLivraison: number[];
  minimum: number; note: string; catalogue: Offre[];
}
export interface Comparaison {
  ingredientId: string; ingredient: string; unite: Unite; mesure: string; dernierPrix: Prix | null;
  offres: { fournisseurId: string; fournisseur: string; reference: string | null; conditionnement: string; facteur: number; prix: number; prixRamene: number; moinsCher: boolean }[];
}
export interface LigneProposee { ingredientId: string; nom: string; unite: Unite; stock: number; seuil: number; besoin: number; reference: string | null; conditionnement: string; facteur: number; quantite: number; prix: number; total: number }
export interface Proposition {
  joursObserves: number;
  fournisseurs: { fournisseurId: string; nom: string; lignes: LigneProposee[]; total: number; minimum: number; sousLeMinimum: boolean }[];
  sansFournisseur: { ingredientId: string; nom: string; unite: Unite; stock: number; seuil: number; besoin: number }[];
}
export type EtatCommande = "brouillon" | "passee" | "recue" | "annulee";
export interface CommandeResume {
  id: string; numero: number; etat: EtatCommande; sansCommande: boolean; fournisseurId: string; fournisseur: string;
  creeLe: string; passeeLe: string | null; recueLe: string | null; factureNumero: string | null; total: number; totalRecu: number | null;
}
export interface LigneCommande {
  id: string; ingredientId: string; ingredient: string; reference: string | null; conditionnement: string; facteur: number;
  quantite: number; prix: number; recue: number | null; prixRecu: number | null; prixPrecedent: number | null;
}
export interface Commande {
  id: string; numero: number; etat: EtatCommande; sansCommande: boolean; note: string; creeLe: string; passeeLe: string | null; recueLe: string | null;
  fournisseur: { id: string; nom: string; email: string | null; telephone: string | null; minimum: number };
  lignes: LigneCommande[]; total: number; sousLeMinimum: boolean; totalRecu: number | null;
  facture: { numero: string; date: string; montant: number } | null;
  ecarts: { sorte: "quantite" | "non-commande" | "prix" | "facture"; ingredient: string | null; attendu: number; constate: number; message: string }[];
  hausses: { ingredient: string; avant: number; apres: number; message: string }[];
  message: { objet: string; texte: string };
  /** Seulement dans la réponse d'une réception : les ingrédients revenus en vente. */
  retours?: string[];
}
