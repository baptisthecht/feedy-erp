/** Les formes des réponses de la vente hors de la table (reprises de apps/api/src/apps/vente) et quelques lectures communes. */

// ---------- Commande en ligne
export interface Zone { nom: string; codesPostaux: string[]; frais: number; minimum?: number }
export interface ReglagesEnLigne {
  retrait: boolean; livraison: boolean; delaiPreparation: number; delaiLivraison: number; pasCreneau: number; parCreneau: number | null; joursAvance: number; minimum: number;
  zones: Zone[]; acceptation: "auto" | "manuelle";
}
export interface Pause { enPause: boolean; jusqua: string | null }
export interface EnLigneVue { lien: string; adresse: string; reglages: ReglagesEnLigne; pause: Pause; manque: ("horaires" | "zones")[] }
export type Etape = "a-payer" | "expiree" | "en-attente" | "acceptee" | "en-preparation" | "prete" | "partie" | "retiree" | "refusee";
export type Mode = "retrait" | "livraison";
export interface CommandeEnLigne {
  id: string; numero: number; mode: Mode; etape: Etape; prevueLe: string | null; recueLe: string | null;
  client: { nom: string | null; telephone: string | null; email: string | null };
  adresseLivraison: string | null; allergies: string | null; raisonRefus: string | null; enCuisine: boolean;
  lignes: { id: string; nom: string; quantite: number; options: string[]; note: string | null; etat: string }[];
  total: number; frais: number;
}

// ---------- Écran commande prête
export interface ReglagesEcran { afficher: "numero" | "prenom"; son: boolean }
export interface Affichee { id: string; numero: number; affiche: string; depuis: string | null }
export interface PretesVue { jeton: string; reglages: ReglagesEcran; enPreparation: Affichee[]; pretes: Affichee[] }
/** Ce que montre l'affichage mural : rien d'autre qu'un numéro ou un prénom par commande. */
export interface EcranVue {
  restaurant: { nom: string; teinte: string; langue: string }; afficher: "numero" | "prenom"; son: boolean;
  enPreparation: { affiche: string }[]; pretes: { affiche: string; depuis: string | null }[];
}

// ---------- Écran du passe
export interface PlatPasse { id: string; nom: string; quantite: number; options: string[]; note: string | null; poste: string | null }
export interface Depart {
  commandeId: string; envoi: number; numero: number; canal: string; table: string | null; client: string | null; allergies: string | null;
  pret: boolean; rang: number | null; envoyeLe: string | null; pretLe: string | null; minutes: number;
  prets: PlatPasse[]; manquants: (PlatPasse & { etat: string })[]; postesManquants: string[];
}

// ---------- Horaires de l'établissement (packages/core) : pour chaque jour, 1 = lundi … 7 = dimanche, ses services
export type Horaires = Record<string, [string, string][]>;

// ---------- Lectures communes
const POSTES: Record<string, string> = { chaud: "Chaud", froid: "Froid", bar: "Bar", patisserie: "Pâtisserie" };
export const nomPoste = (p: string) => POSTES[p] ?? p.charAt(0).toUpperCase() + p.slice(1);
export const CANAUX: Record<string, string> = { comptoir: "au comptoir", emporter: "à emporter", livraison: "en livraison" };

const memeJour = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const hm = (d: Date) => `${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}`;
/** « 19 h 30 » aujourd'hui, « demain à 12 h 15 », « samedi 21 à 12 h 15 » plus tard. */
export function quand(iso: string | null, maintenant = new Date()): string {
  if (!iso) return "dès que possible";
  const d = new Date(iso), demain = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() + 1);
  if (memeJour(d, maintenant)) return hm(d);
  if (memeJour(d, demain)) return `demain à ${hm(d)}`;
  return `${d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric" })} à ${hm(d)}`;
}
/** Le nombre de minutes écoulées depuis un moment, jamais négatif. */
export const minutesDepuis = (iso: string | null, maintenant = new Date()) => iso ? Math.max(0, Math.floor((maintenant.getTime() - new Date(iso).getTime()) / 60000)) : 0;
