/** Les formes des réponses de l'accueil (reprises de apps/api/src/apps/accueil) et quelques lectures communes. */

/** Ce que l'équipe doit savoir d'un client au moment de l'accueillir. */
export interface Resume { id: string; nom: string; allergies: string | null; preferences: string | null; etiquettes: string[]; visites: number; absences: number; signale: boolean }

// ---------- Réservations
export type EtatReservation = "en-attente" | "confirmee" | "arrivee" | "absente" | "annulee";
export interface Reservation {
  id: string; nom: string; email: string | null; telephone: string | null; couverts: number; date: string; heure: string; debut: string; fin: string;
  etat: EtatReservation; origine: "equipe" | "en-ligne"; demandes: string | null; table: { id: string; nom: string } | null; client: Resume | null;
  garantie: { sorte: "acompte" | "empreinte"; montant: number; etat: "a-demander" | "reglee" | "rendue" | "gardee"; politique: string } | null; depense: number | null;
}
export interface Carnet { date: string; couverts: number; reservations: Reservation[]; attente: Reservation[] }
export interface Creneaux { date: string; couverts: number; duree: number; creneaux: { heure: string; libre: boolean }[]; message: string | null }
export interface AdressePublique { jeton: string; url: string }
export interface TableSimple { id: string; nom: string; places: number }

/** Les réglages gardés dans « reglages.reservations ». */
export interface Garantie { sorte: "acompte" | "empreinte"; aPartirDe: number; montantParCouvert: number; jours: number[] | null; annulationGratuiteHeures: number }
export interface ReglagesReservations {
  pas: number; durees: { jusqua: number; minutes: number }[]; delaiMinimum: number; horizonJours: number; groupeMaxEnLigne: number; dernierAccueil: number; absencesSignalees: number;
  garantie: Garantie | null; rappel: { heuresAvant: number; canaux: ("email" | "sms")[] } | null;
}

// ---------- File d'attente
export interface Inscription {
  id: string; nom: string; couverts: number; telephone: string | null; origine: "equipe" | "client"; etat: "en-attente" | "prevenue" | "installee" | "annulee" | "expiree";
  position: number; attenteEstimee: number | null; depuis: number; table: { id: string; nom: string } | null; prevenueLe: string | null; expireLe: string | null; client: Resume | null;
}
export interface FileVue { prevenus: Inscription[]; attente: Inscription[]; tablesLibres: TableSimple[]; aujourdhui: { installes: number; annules: number; expires: number } }

// ---------- Clients
export interface ClientLigne extends Resume { email: string | null; telephone: string | null }
export interface Accord { accord: boolean; le: string; source: string }
export interface Visite { sorte: "reservation" | "file-d-attente"; id: string; le: string; couverts: number; etat: string; origine: string; depense: number | null }
export interface ClientFiche extends ClientLigne {
  creeLe: string;
  consentements: { email: Accord | null; sms: Accord | null; historique: (Accord & { canal: "email" | "sms" })[] };
  notes: { id: string; texte: string; membreId: string | null; le: string }[];
  depenses: number; historique: Visite[];
}
export interface FicheSaisie { nom: string; email: string | null; telephone: string | null; allergies: string | null; preferences: string | null; etiquettes: string[] }

// ---------- Lectures communes

const deux = (n: number) => String(n).padStart(2, "0");
/** La date du jour sur cet appareil, sous la forme « 2026-11-14 ». */
export const dateDuJour = () => { const d = new Date(); return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`; };
/** Une date décalée de quelques jours. */
export const decaler = (date: string, jours: number) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + jours); return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`; };
const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** « samedi 14 novembre » */
export const jourEcrit = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
/** « Samedi 14 novembre », ou « Aujourd’hui, samedi 14 novembre ». */
export const jourTitre = (date: string) => date === dateDuJour() ? `Aujourd’hui, ${jourEcrit(date)}` : date === decaler(dateDuJour(), 1) ? `Demain, ${jourEcrit(date)}` : majuscule(jourEcrit(date));
/** « 20:00 » devient « 20 h 00 », comme partout dans l'app. */
export const heureEcrite = (h: string) => `${Number(h.slice(0, 2))} h ${h.slice(3, 5)}`;
/** « le 14 novembre 2026 » */
export const dateEcrite = (iso: string) => { const d = new Date(iso); return `${d.getDate() === 1 ? "1er" : d.getDate()} ${d.toLocaleDateString("fr-FR", { month: "long" })} ${d.getFullYear()}`; };
export const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;
export const couverts = (n: number) => pluriel(n, "couvert", "couverts");
/** Les initiales d'un nom, pour l'avatar. */
export const initiales = (nom: string) => nom.trim().split(/\s+/).slice(0, 2).map((m) => m.charAt(0).toUpperCase()).join("") || "?";
/** Un pastel stable pour un nom (1 à 8), pour que deux clients voisins ne se confondent pas. */
export const pastelDe = (nom: string) => ([...nom].reduce((s, c) => s + c.charCodeAt(0), 0) % 8) + 1;
/** Un texte saisi, ou rien s'il est vide. */
export const ouRien = (s: string) => s.trim() || null;
