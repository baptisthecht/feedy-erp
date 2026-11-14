/** Les formes des réponses de l'API pour Chiffres, Contrôle, Analyse de la carte, Brief du jour et Factures (reprises de apps/api). */

export interface Periode { du: string; au: string }
/** Un montant est toujours donné des trois façons. */
export interface Montant { ttc: number; tva: number; ht: number }
export interface Compte { nombre: number; montant: number }
export type NomService = "midi" | "soir";

// ---------- Chiffres
export interface Resume {
  total: Montant; additions: number; couverts: number;
  ticketMoyen: { parAddition: { ttc: number; ht: number } | null; parCouvert: { ttc: number; ht: number } | null };
  remises: Compte; offerts: Compte; annulations: Compte;
  pourboires: number; encaisse: number; resteAPayer: number;
  attenteCuisine: { minutes: number | null; plats: number };
  occupation: { minutes: number | null; tables: number };
  remplissage: { pourcent: number | null; places: number; services: number };
}
export interface LigneJour extends Montant { jour: string; additions: number; couverts: number }
export interface LigneHeure extends Montant { heure: number; additions: number }
export interface LigneService extends Montant { service: NomService; additions: number; couverts: number }
export interface LigneMoyen { moyen: string; nombre: number; montant: number; pourboires: number }
export interface Decoupages {
  resume: Resume;
  parTaux: ({ taux: number } & Montant)[];
  parJour: LigneJour[];
  parHeure: LigneHeure[];
  parService: LigneService[];
  parCanal: ({ canal: string; additions: number; couverts: number } & Montant)[];
  parZone: ({ zone: string; additions: number; couverts: number } & Montant)[];
  parCategorie: ({ categorie: string; quantite: number } & Montant)[];
  parPlat: ({ platId: string; nom: string; categorie: string; quantite: number } & Montant)[];
  parServeur: ({ serveurId: string; nom: string; additions: number; couverts: number; ticketMoyen: number | null } & Montant)[];
  parMoyen: LigneMoyen[];
}
export interface Ecart { valeur: number; pourcent: number | null }
export interface Ecarts { chiffre: Ecart; chiffreHt: Ecart; additions: Ecart; couverts: Ecart; ticketMoyen: Ecart }
export interface ChiffresVus {
  periode: Periode; fuseau: string; monnaie: string; chiffres: Decoupages;
  comparaison: { periode: Periode; resume: Resume; parJour: LigneJour[]; ecarts: Ecarts } | null;
}
export interface Objectif { objectif: number; atteint: boolean; manque: number; pourcent: number }
export interface JourVu {
  jour: string; monnaie: string; resume: Resume; parHeure: LigneHeure[]; parService: LigneService[]; parMoyen: LigneMoyen[];
  objectifs: { chiffreDuJour: Objectif | null; ticketMoyen: Objectif | null };
  semaineDerniere: { jour: string; resume: Resume; ecarts: Ecarts };
}
export interface AdditionVue extends Montant {
  commandeId: string; numero: number; table: string | null; zone: string | null; canal: string; jour: string; heure: string; service: NomService;
  serveurId: string | null; serveur: string; couverts: number;
  remise: number; offerts: number; annulations: number; pourboires: number; paye: number; reste: number; reglee: boolean;
  /** La part de cette addition dans le chiffre demandé. */
  part: Montant;
  /** Ce qui a été encaissé, par le moyen de paiement demandé s'il y en a un. */
  encaisse: number;
}
export interface AdditionsVues { periode: Periode; filtre: Record<string, string | number>; total: Montant & { encaisse: number }; additions: AdditionVue[] }

// ---------- Contrôle
export interface Seuils { annulationsPourcent: number; remisesPourcent: number; offertsPourcent: number; tableSansCommandeMinutes: number; additionsRouvertes: number }
export type SorteAction = "annulation" | "remise" | "offert" | "remboursement";
export interface ActionVue {
  id: number; sorte: SorteAction; le: string; jour: string; heure: string; auteurId: string | null; auteur: string;
  commandeId: string; numero: number | null; table: string | null; serveurId: string | null; serveur: string;
  plat: string | null; montant: number; raison: string | null; apresEncaissement: boolean;
}
export interface Part extends Compte { taux: number | null }
export interface LigneServeur {
  serveurId: string; nom: string; additions: number; chiffre: number; annulations: Part; remises: Part; offerts: Part; rouvertes: Compte;
  ecarts: { annulations: number | null; remises: number | null; offerts: number | null };
}
export interface Alerte { sorte: "annulations" | "remises" | "offerts" | "table-sans-commande" | "additions-rouvertes"; message: string; valeur: number; seuil: number; serveurId?: string; commandeId?: string }
export interface ControleVu {
  periode: Periode; monnaie: string; seuils: Seuils; actions: ActionVue[]; parServeur: LigneServeur[];
  moyenne: { additions: number; chiffre: number; annulations: Part; remises: Part; offerts: Part; rouvertes: Compte };
  parAuteur: { membreId: string | null; nom: string; annulations: Compte; remises: Compte; offerts: Compte; remboursements: Compte }[];
  tablesSansCommande: { commandeId: string; numero: number; table: string | null; serveur: string; ouverteLe: string; minutes: number; enCours: boolean }[];
  alertes: Alerte[];
}
export interface RapportEnvoye { periode: Periode; destinataires: string[]; sujet: string; corps: string }

// ---------- Analyse de la carte
export type Groupe = "a-garder" | "a-pousser" | "a-revoir" | "a-retirer";
export interface PlatAnalyse {
  platId: string; nom: string; categorie: string | null; enVente: boolean; prixTtc: number;
  quantite: number; chiffre: { ttc: number; ht: number };
  cout: number | null; margeUnitaire: number | null; margeTotale: number | null;
  populaire: boolean; rentable: boolean; groupe: Groupe; libelle: string; surVentesSeules: boolean;
  raison: string; suggestion: string;
  avant: { quantite: number; ht: number } | null; evolution: number | null;
}
export interface AnalyseVue {
  periode: Periode; periodeAvant: Periode; monnaie: string;
  reperes: { quantite: number; marge: number | null; chiffre: number };
  avecCout: number; sansCout: number; avertissement: string | null;
  groupes: Record<Groupe, number>; plats: PlatAnalyse[];
  ensemble: { a: { platId: string; nom: string }; b: { platId: string; nom: string }; additions: number; part: number; ensemble: number }[];
  annules: { platId: string; nom: string; annules: number; envoyes: number; taux: number; raisons: { raison: string; nombre: number }[] }[];
}
interface CotePrix { prixTtc: number; prixHt: number; chiffreHt: number; marge: number | null }
export interface EffetPrix {
  periode: Periode; plat: { platId: string; nom: string; quantite: number; cout: number | null };
  avant: CotePrix; apres: CotePrix; surVentesSeules: boolean;
  ecart: { chiffreHt: number; marge: number | null }; ventesPourEgaler: number | null;
}

// ---------- Brief du jour
export type SorteBrief = "matin" | "soir";
export interface LigneBrief { rubrique: string; texte: string; chemin: string; poids: number }
export interface Brief { sorte: SorteBrief; jour: string; sujet: string; lignes: LigneBrief[]; corps: string }
export interface BriefEnvoye extends Brief { id: string; destinataires: string[]; automatique: boolean; creeLe: string }

// ---------- Factures
export interface FactureListe {
  id: string; numero: string; sorte: "facture" | "avoir"; client: string; totalTtc: number; emiseLe: string;
  annuleePar: string | null; corrige: string | null; payee: boolean; envoyee: boolean;
}
export interface Partie { nom: string; adresse?: string | null; codePostal?: string | null; ville?: string | null; pays?: string | null; numeroTva?: string | null; email?: string | null }
export interface FactureDetail {
  id: string; numero: string; sorte: "facture" | "avoir"; emiseLe: string; vendeur: Partie; client: Partie;
  lignes: { libelle: string; quantite: number; prixUnitaire: number; taux: number }[];
  totaux: { tva: { taux: number; ht: number; tva: number; ttc: number }[]; totalTtc: number; totalHt: number };
  mentions: string; corrige: string | null; raison: string | null;
  texte: string; ubl: string;
  suivi: { sorte: "envoyee" | "payee" | "relance"; montant: number | null; detail: string | null; le: string }[];
}
