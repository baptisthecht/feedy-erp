/** Les formes des réponses de la salle (reprises de apps/api/src/apps/salle) et quelques lectures communes. */
import type { ErreurApi } from "../api";

export type EtatTable = "libre" | "occupee" | "a-servir" | "addition-demandee" | "reglee";
export type Forme = "ronde" | "carree" | "rectangle" | "comptoir";
export interface CommandeDeTable {
  id: string; numero: number; couverts: number; serveurId: string | null; minutes: number; total: number; reste: number;
  aEnvoyer: number; aValider: number; enCuisine: number; prets: number; appels: number; plats: number;
}
export interface TableVue { id: string; nom: string; zoneId: string | null; places: number; forme: Forme; x: number; y: number; jeton: string; etat: EtatTable; commande: CommandeDeTable | null }
export interface Zone { id: string; nom: string }
export interface PlanVue { zones: Zone[]; tables: TableVue[] }

export interface Appel { id: string; sorte: "serveur" | "addition" | "retour"; message: string | null; table: string | null; le: string }
export interface ServiceVue {
  chiffres: { couverts: number; attenteMoyenne: number; encaisse?: number; pourboires?: number };
  aTraiter: TableVue[]; enCours: TableVue[]; libres: TableVue[];
  alertes: { appels: Appel[]; retards: { table: string | null; plat: string; minutes: number }[]; ruptures: { nom: string; le: string | null }[] };
}

export type EtatLigne = "a-envoyer" | "a-valider" | "envoyee" | "en-preparation" | "prete" | "servie" | "annulee";
export interface Ligne {
  id: string; platId: string; nom: string; prixUnitaire: number; options: { groupe: string; nom: string; supplement: number }[]; tauxTva: number; poste: string | null; categorie: string | null;
  quantite: number; note: string | null; couvert: number | null; convive: string | null; origine: "serveur" | "client"; etat: EtatLigne; envoi: number | null; offert: boolean; raison: string | null;
  creeLe: string; envoyeeLe: string | null;
}
export interface AdditionCalculee {
  sousTotal: number; offerts: number; remise: number; total: number; paye: number; pourboires: number; reste: number; reserve: number; disponible: number;
  tva: { taux: number; ttc: number; tva: number; ht: number }[]; reglee: boolean; parConvive: Record<string, number>;
}
export interface Paiement { id: string; montant: number; pourboire: number; moyen: string; origine: "serveur" | "client"; convive: string | null; statut: "en-cours" | "reussi" | "echoue" | "rembourse"; creeLe: string }
export interface Remise { id: string; sorte: "pourcent" | "montant"; valeur: number; raison: string }
export interface CommandeVue {
  id: string; numero: number; couverts: number; allergies: string | null; tableId: string | null; table: string | null;
  ouverteLe: string; additionDemandeeLe: string | null; regleeLe: string | null; fermeeLe: string | null;
  lignes: Ligne[]; remises: Remise[]; paiements: Paiement[]; addition: AdditionCalculee;
}

export interface Bon {
  commandeId: string; envoi: number; numero: number; table: string | null; canal: string; allergies: string | null; envoyeLe: string; minutes: number; enRetard: boolean; pret: boolean;
  lignes: { id: string; nom: string; quantite: number; options: string[]; note: string | null; couvert: number | null; poste: string | null; etat: EtatLigne }[];
}

/** Un message du flux temps réel. */
export interface MessageFlux { type: string; donnees: Record<string, unknown>; le?: string }

/** Ce qu'on envoie pour ajouter un plat. La clé vient de l'appareil : la même saisie envoyée deux fois n'est enregistrée qu'une fois. */
export interface LigneSaisie { platId: string; quantite: number; options: string[]; note?: string; couvert?: number; cle: string }

// ---------- Lectures communes

/** « 12 h 58 », comme dans les maquettes. */
export const heure = (d: Date | string) => { const x = new Date(d); return `${x.getHours()} h ${String(x.getMinutes()).padStart(2, "0")}`; };
export const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
export const couverts = (n: number) => pluriel(n, "couvert", "couverts");
/** Le nom d'une table tel qu'on le dit : « Table 12 ». */
export const nomTable = (nom: string | null) => nom ? `Table ${nom}` : "Sans table";
/** Le réseau manque (ou le serveur ne répond plus) : on garde ce qu'on sait et on réessaiera. */
export const reseauAbsent = (e: unknown) => { const s = (e as ErreurApi | undefined)?.statut; return s === 0 || s === 502 || s === 503 || s === 504; };
/** Ce qui compte dans l'addition : parti en cuisine, ni annulé ni offert. */
export const estDue = (l: Ligne) => ["envoyee", "en-preparation", "prete", "servie"].includes(l.etat) && !l.offert;
export const montantLigne = (l: Ligne) => l.prixUnitaire * l.quantite;
/** Le détail d'une ligne en une phrase : options, couvert ou prénom, note. */
export const detailLigne = (l: { options: (string | { nom: string })[]; couvert: number | null; convive?: string | null; note: string | null }) =>
  [...l.options.map((o) => typeof o === "string" ? o : o.nom), l.convive ?? (l.couvert ? `Couvert ${l.couvert}` : ""), l.note ?? ""].filter(Boolean).join(", ");
/** Une clé unique pour une saisie. */
export const nouvelleCle = () => typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
