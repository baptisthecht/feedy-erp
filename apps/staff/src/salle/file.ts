/** La file des plats pris hors connexion. Chaque plat porte une clé donnée par l'appareil : s'il part deux fois, l'API ne le garde qu'une fois.
    La file est gardée sur l'appareil (localStorage) : elle survit à un rechargement, et repart seule au retour du réseau. */
import { useEffect, useRef, useSyncExternalStore } from "react";
import { api, ErreurApi } from "../api";
import { type LigneSaisie, reseauAbsent } from "./formes";

export interface Attente { base: string; commandeId: string; ligne: LigneSaisie; nom: string; prix: number; detail: string; table: string | null }
export interface Vidage { envoyes: Attente[]; refus: { attente: Attente; message: string }[] }

const CLE = "feedy.file-commandes";
const lireStock = (): Attente[] => { try { const v = JSON.parse(localStorage.getItem(CLE) ?? "[]") as unknown; return Array.isArray(v) ? v as Attente[] : []; } catch { return []; } };
let attentes: Attente[] = lireStock();
const abonnes = new Set<() => void>();
const apresVidage = new Set<(v: Vidage) => void>();
const garder = (suite: Attente[]) => {
  attentes = suite;
  try { localStorage.setItem(CLE, JSON.stringify(suite)); } catch { /* stockage refusé : la file ne vivra que le temps de la page */ }
  for (const fn of abonnes) fn();
};

let enCours: Promise<void> | null = null;
/** Envoie ce qui attend, dans l'ordre. S'arrête dès que le réseau manque ; un plat refusé (épuisé entre-temps, table fermée) sort de la file et le refus est rapporté. */
function vider(): Promise<void> {
  if (enCours) return enCours;
  const bilan: Vidage = { envoyes: [], refus: [] };
  const envoi = (async () => {
    for (const a of [...attentes]) {
      try {
        await api("POST", `${a.base}/commandes/${a.commandeId}/lignes`, a.ligne);
        bilan.envoyes.push(a);
      } catch (e) {
        if (reseauAbsent(e) || (e instanceof ErreurApi && e.statut === 401)) break;
        bilan.refus.push({ attente: a, message: e instanceof ErreurApi ? e.message : "Ce plat n’a pas pu être ajouté." });
      }
      garder(attentes.filter((x) => x.ligne.cle !== a.ligne.cle));
    }
  })().finally(() => {
    enCours = null;
    if (bilan.envoyes.length || bilan.refus.length) for (const fn of apresVidage) fn(bilan);
  });
  enCours = envoi;
  return envoi;
}

export const file = {
  ajouter(a: Attente) { garder([...attentes, a]); },
  retirer(cle: string) { garder(attentes.filter((a) => a.ligne.cle !== cle)); },
  vider,
};

// La file repart seule : au retour du réseau, et toutes les quelques secondes tant qu'il reste quelque chose.
if (typeof window !== "undefined") {
  addEventListener("online", () => void vider());
  setInterval(() => { if (attentes.length && navigator.onLine !== false) void vider(); }, 5000);
  // un autre onglet a changé la file
  addEventListener("storage", (e) => { if (e.key === CLE) { attentes = lireStock(); for (const fn of abonnes) fn(); } });
}

const abonner = (fn: () => void) => { abonnes.add(fn); return () => { abonnes.delete(fn); }; };
/** Les plats qui attendent le réseau (tous, ou ceux d'une commande), et ce qu'il faut faire quand ils sont partis. */
export function useFile(apres?: (v: Vidage) => void): Attente[] {
  const fn = useRef(apres);
  fn.current = apres;
  useEffect(() => {
    const ecoute = (v: Vidage) => fn.current?.(v);
    apresVidage.add(ecoute);
    return () => { apresVidage.delete(ecoute); };
  }, []);
  return useSyncExternalStore(abonner, () => attentes);
}
