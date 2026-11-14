"use client";
/** Ce que les pages hors de la table ont en commun côté navigateur : les appels à l'API, le flux temps réel, ce que le téléphone garde. */
import { useEffect, useRef, useState } from "react";
import { Refus } from "./types";

export const COUPEE = "La connexion est coupée. Vérifiez votre réseau, puis réessayez.";

/** Un appel à l'API par la réécriture /api. Un refus arrive sous la forme d'un Refus, dont le message se montre tel quel. */
export async function appelApi<T = void>(methode: "GET" | "POST" | "PATCH" | "DELETE", chemin: string, corps?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${chemin}`, { method: methode, cache: "no-store", headers: corps === undefined ? undefined : { "Content-Type": "application/json" }, body: corps === undefined ? undefined : JSON.stringify(corps) });
  } catch {
    throw new Refus(0, "connexion", COUPEE);
  }
  if (r.status === 204) return undefined as T;
  const texte = await r.text();
  let json: unknown;
  try { json = texte ? JSON.parse(texte) : undefined; } catch { json = undefined; }
  if (!r.ok) {
    const e = json as { code?: string; message?: string; detail?: Record<string, unknown> } | undefined;
    // derrière la réécriture, une API arrêtée répond 500 sans message : c'est une coupure, pas un refus
    if (!e?.message) throw new Refus(r.status, "connexion", "Le service ne répond pas pour l’instant. Réessayez dans un instant.");
    throw new Refus(r.status, e.code ?? "refus", e.message, e.detail);
  }
  return json as T;
}
export const messageDe = (e: unknown) => (e instanceof Error && e.message ? e.message : COUPEE);
export const estCoupure = (e: unknown) => e instanceof Refus && e.code === "connexion";

export function lireLocal<T>(cle: string): T | null {
  try { const v = localStorage.getItem(cle); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
export function ecrireLocal(cle: string, v: unknown): void {
  try { if (v === null || v === undefined) localStorage.removeItem(cle); else localStorage.setItem(cle, JSON.stringify(v)); } catch { /* stockage refusé : rien n'est gardé */ }
}

/** Vrai une fois la page montée dans le navigateur : ce qui dépend de l'heure du téléphone ne s'écrit qu'à ce moment-là. */
export function useMonte(): boolean {
  const [monte, setMonte] = useState(false);
  useEffect(() => setMonte(true), []);
  return monte;
}

/**
 * Un flux temps réel public : il dit seulement « quelque chose a changé » (un mot), et la page relit ce qui a changé.
 * Rend faux quand le flux est tombé depuis plus de trois secondes ; il se rouvre tout seul, de moins en moins souvent.
 * Sans adresse, on ne fait que relire régulièrement (la file d'attente n'a pas de flux).
 */
export function useSuivi(adresse: string | null, relire: (mot: string) => void, o: { toutesLes?: number; actif?: boolean } = {}): boolean {
  const [enLigne, setEnLigne] = useState(true);
  const rappel = useRef(relire);
  rappel.current = relire;
  const actif = o.actif ?? true, toutesLes = o.toutesLes ?? 20000;
  useEffect(() => {
    if (!actif) return;
    let source: EventSource | null = null, fini = false, essai = 0, dejaConnecte = false;
    let minuteur: ReturnType<typeof setTimeout> | undefined, alerte: ReturnType<typeof setTimeout> | undefined;
    const ouvrir = () => {
      if (fini || !adresse) return;
      source = new EventSource(`/api${adresse}`);
      source.onmessage = (e) => {
        let type = "";
        try { type = (JSON.parse(e.data) as { type?: string }).type ?? ""; } catch { return; }
        if (type === "connecte") {
          essai = 0; clearTimeout(alerte); alerte = undefined; setEnLigne(true);
          // après une coupure, on a pu manquer des messages : on relit tout
          if (dejaConnecte) rappel.current("tout");
          dejaConnecte = true;
        } else if (type !== "battement") rappel.current(type);
      };
      source.onerror = () => {
        alerte ??= setTimeout(() => setEnLigne(false), 3000);
        source?.close();
        minuteur = setTimeout(ouvrir, Math.min(15000, 1000 * 2 ** essai++));
      };
    };
    ouvrir();
    // filet : on relit de temps en temps, et dès que la page revient au premier plan
    const tour = setInterval(() => { if (document.visibilityState === "visible") rappel.current("tout"); }, toutesLes);
    const retour = () => { if (document.visibilityState === "visible") rappel.current("tout"); };
    const reseau = () => { setEnLigne(true); clearTimeout(minuteur); source?.close(); essai = 0; ouvrir(); rappel.current("tout"); };
    const coupe = () => setEnLigne(false);
    document.addEventListener("visibilitychange", retour);
    window.addEventListener("online", reseau);
    window.addEventListener("offline", coupe);
    return () => { fini = true; clearInterval(tour); clearTimeout(minuteur); clearTimeout(alerte); source?.close(); document.removeEventListener("visibilitychange", retour); window.removeEventListener("online", reseau); window.removeEventListener("offline", coupe); };
  }, [adresse, actif, toutesLes]);
  return enLigne;
}
