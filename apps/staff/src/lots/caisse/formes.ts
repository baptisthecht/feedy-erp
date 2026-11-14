/** Les formes que la façade HTTP de la Caisse renvoie (reprises de apps/api/src/apps/caisse). Les montants sont en centimes. */
export interface Conformite { certifie: boolean; avertissement: string }
export type Moyen = "carte" | "especes" | "titres-restaurant";
export const MOYENS: Moyen[] = ["carte", "especes", "titres-restaurant"];

export interface ReglagesVus { moyens: string[]; fondDeCaisse: number; heureCloture: string; entete: string; pied: string; conformite: Conformite }
export interface SessionVue {
  id: string; poste: string | null; fond: number; ouverteLe: string; fermeeLe: string | null;
  compteEspeces: number | null; attendu: number | null; ecart: number | null; note: string | null;
}
export interface SessionEnCours extends SessionVue { tickets: number; especesAttendues: number; conformite: Conformite }
export interface SessionFermee extends SessionVue { message: string; conformite: Conformite }

export interface PaiementTicket { moyen: string; montant: number; pourboire: number; remis: number; rendu: number }
export interface LigneTicket { libelle: string; quantite: number; prixUnitaire: number; taux: number }
export interface LigneTva { taux: number; ttc: number; ht: number; tva: number }
export type SorteTicket = "vente" | "annulation" | "remboursement";
export interface TicketListe { id: string; numero: number; sorte: SorteTicket; total: number; pourboire: number; corrige: string | null; emisLe: string; certifie: boolean }
export interface TicketVu {
  id: string; numero: number; sorte: SorteTicket; lignes: LigneTicket[]; remise: number; tva: LigneTva[]; total: number; pourboire: number; paiements: PaiementTicket[];
  raison: string | null; emisLe: string; corrigeNumero: number | null; duplicatas: number; duplicata: number | null; texte: string; conserverJusquAu: string;
  certification: { certifie: boolean; module: string; avertissement: string | null }; conformite: Conformite;
}

export interface Rapport {
  premier: number | null; dernier: number | null; tickets: number;
  ventes: { nombre: number; total: number }; annulations: { nombre: number; total: number }; remboursements: { nombre: number; total: number };
  total: number; pourboires: number;
  parMoyen: { moyen: string; encaisse: number; pourboires: number; nombre: number }[];
  parTaux: LigneTva[];
  mouvements: { apports: number; retraits: number };
  especes: number; duplicatas: number;
}
export interface RapportX { sorte: "X"; le: string; apresZ: number | null; rapport: Rapport; texte: string; conformite: Conformite }
export interface ClotureListee { id: string; numero: number; journee: string; total: number; cumul: number; creeLe: string }
export interface ClotureVue { id: string; numero: number; journee: string; premierTicket: number | null; dernierTicket: number; rapport: Rapport; cumul: number; empreinte: string; creeLe: string; texte: string; conformite: Conformite }
export interface ExportCaisse { tickets: unknown[]; clotures: unknown[]; controle: { ok: boolean; probleme: string | null }; conformite: Conformite }

export interface AdditionComptoir { sousTotal: number; remise: number; total: number; paye: number; reste: number; reserve: number; disponible: number; reglee: boolean }
export interface VenteFaite { commandeId: string; numero: number; canal: string; addition: AdditionComptoir; ticket?: TicketVu; reste?: number; reglee?: boolean; conformite: Conformite }
export interface PaiementDemande { moyen: string; montant: number; pourboire?: number; remis?: number }
export interface Encaisse { ticket: TicketVu; reste: number; reglee: boolean; conformite: Conformite }
