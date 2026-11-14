/** Les appels faits pendant le rendu serveur : directement à l'API, sans passer par la réécriture /api. */
import { cache } from "react";
import type { CarteVue, EtatTable } from "./types";

const API_URL = process.env.API_URL ?? "http://localhost:3000";

export type Premier =
  | { sorte: "ok"; carte: CarteVue; etat: EtatTable }
  | { sorte: "inconnu" }
  | { sorte: "refus"; message: string }
  | { sorte: "panne" };

async function lire<T>(chemin: string): Promise<{ statut: number; corps: T }> {
  const r = await fetch(`${API_URL}${chemin}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  return { statut: r.status, corps: (await r.json()) as T };
}

/** La carte et l'état de la table, pour le premier affichage. Une seule lecture par requête, même si le titre de la page la demande aussi. */
export const premierAffichage = cache(async (jeton: string, langue?: string): Promise<Premier> => {
  try {
    const j = encodeURIComponent(jeton);
    const [carte, etat] = await Promise.all([lire<CarteVue & { message?: string }>(`/t/${j}${langue ? `?langue=${langue}` : ""}`), lire<EtatTable>(`/t/${j}/etat`)]);
    if (carte.statut === 404) return { sorte: "inconnu" };
    if (carte.statut !== 200) return carte.corps?.message ? { sorte: "refus", message: carte.corps.message } : { sorte: "panne" };
    if (etat.statut !== 200) return { sorte: "panne" };
    return { sorte: "ok", carte: carte.corps, etat: etat.corps };
  } catch {
    return { sorte: "panne" };
  }
});
