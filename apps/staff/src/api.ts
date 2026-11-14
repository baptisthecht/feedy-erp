/** Le lien avec l'API de Feedy. Chaque requête porte le jeton et le compte ; un 401 renvoie à la connexion. */
import type { Allergene } from "@feedy/core";

const CLE_JETON = "feedy.jeton";
const CLE_COMPTE = "feedy.compte";
const CLE_ETABLISSEMENT = "feedy.etablissement";

const lireCle = (cle: string): string | null => { try { return localStorage.getItem(cle); } catch { return null; } };
const ecrireCle = (cle: string, valeur: string | null) => {
  try { if (valeur === null) localStorage.removeItem(cle); else localStorage.setItem(cle, valeur); } catch { /* stockage refusé : la session ne durera que le temps de la page */ }
};

export const memoire = {
  jeton: () => lireCle(CLE_JETON),
  compte: () => lireCle(CLE_COMPTE),
  etablissement: () => lireCle(CLE_ETABLISSEMENT),
  garderJeton: (v: string | null) => ecrireCle(CLE_JETON, v),
  garderCompte: (v: string | null) => ecrireCle(CLE_COMPTE, v),
  garderEtablissement: (v: string | null) => ecrireCle(CLE_ETABLISSEMENT, v),
  vider: () => { ecrireCle(CLE_JETON, null); ecrireCle(CLE_COMPTE, null); ecrireCle(CLE_ETABLISSEMENT, null); },
};

/** Un refus de l'API (ou une panne du réseau, statut 0). Le message est déjà une phrase à afficher. */
export class ErreurApi extends Error {
  constructor(readonly statut: number, readonly code: string, message: string, readonly detail?: Record<string, unknown>) { super(message); }
}

let quandSessionPerdue: () => void = () => {};
/** La session s'en sert pour revenir à la connexion quand l'API répond 401. */
export const surSessionPerdue = (fn: () => void) => { quandSessionPerdue = fn; };

export async function api<T = void>(methode: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", chemin: string, corps?: unknown, options: { sansSession?: boolean } = {}): Promise<T> {
  const enTetes: Record<string, string> = {};
  if (corps !== undefined) enTetes["Content-Type"] = "application/json";
  const jeton = memoire.jeton(), compte = memoire.compte();
  if (jeton && !options.sansSession) enTetes.Authorization = `Bearer ${jeton}`;
  if (compte && !options.sansSession) enTetes["X-Feedy-Compte"] = compte;
  let reponse: Response;
  try {
    reponse = await fetch(`/api${chemin}`, { method: methode, headers: enTetes, body: corps === undefined ? undefined : JSON.stringify(corps) });
  } catch {
    throw new ErreurApi(0, "hors-ligne", "Feedy ne répond pas. Vérifiez votre connexion à Internet, puis réessayez.");
  }
  if (reponse.ok) {
    if (reponse.status === 204) return undefined as T;
    const texte = await reponse.text();
    return (texte ? JSON.parse(texte) : undefined) as T;
  }
  let refus: { code?: string; message?: string; detail?: Record<string, unknown> } = {};
  try { refus = await reponse.json(); } catch { /* la réponse n'est pas du JSON : le serveur est sans doute arrêté */ }
  const erreur = new ErreurApi(reponse.status, refus.code ?? "erreur", refus.message ?? "Feedy ne répond pas pour le moment. Réessayez dans un instant.", refus.detail);
  if (reponse.status === 401 && !options.sansSession) quandSessionPerdue();
  throw erreur;
}

export const messageDe = (e: unknown): string => e instanceof ErreurApi ? e.message : "Une erreur est survenue. Réessayez dans un instant.";

// ---------- Les formes des réponses (reprises de apps/api)

export interface CompteDe { compteId: string; nom: string; membreId: string }
export interface Connexion { jeton: string; nom: string; comptes: CompteDe[] }
export interface Moi { nom: string; email: string; comptes: CompteDe[] }
export interface ContexteVu { membreId: string; role: string; droits: string[]; etablissements: string[] }
export interface Etablissement { id: string; nom: string; pays: string; teinteClients: string; teinteEquipe: string; reglages: Record<string, unknown> }
export interface AppVue { cle: string; nom: string; numero: string; phase: number; besoinDe: string[]; active: boolean; toujoursActive: boolean }

export interface Categorie { id: string; nom: string; ordre: number }
export interface Ingredient { id: string; nom: string; allergenes: string[]; enRupture: boolean; ruptureLe: string | null; plats: string[] }
export type Etat = "en-vente" | "masque" | "epuise" | "desactive";
export interface Plat {
  id: string; categorieId: string | null; nom: string; description: string; photo: string | null; poste: string | null; familleTva: string; ordre: number;
  prix: { surPlace: number; emporter: number; livraison: number };
  etat: Etat; commandable: boolean;
  ruptures: { ingredientId: string; nom: string }[];
  message: string | null;
  ingredients: { id: string; nom: string; indispensable: boolean; enRupture: boolean; remplacePar: string | null }[];
  allergenes: Allergene[]; allergenesRenseignes: boolean; allergenesIncertains: boolean;
  groupes: { id: string; nom: string; choixMin: number; choixMax: number; options: { id: string; nom: string; supplement: number; disponible: boolean; allergenes: Allergene[] }[] }[];
}
export interface PlatSaisi {
  nom: string; description: string; categorieId: string | null; poste: string | null;
  prixSurPlace: number; prixEmporter: number | null; prixLivraison: number | null; enVente: boolean;
  ingredients: { id: string; indispensable: boolean }[];
}
export interface Rupture { message: string; desactives: string[]; optionsRetirees: string[] }
