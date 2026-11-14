"use client";
/** Le panier d'une borne ou d'une chambre : il est gardé sur l'appareil, il n'y a pas de panier côté serveur. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { ecrireLocal, lireLocal } from "@/lib/client";
import type { LignePanier } from "@/lib/types";

export interface Ajout { platId: string; nom: string; quantite: number; options: string[]; note: string }

export function usePanier(cle: string) {
  const [lignes, setLignes] = useState<LignePanier[]>([]);
  const [pret, setPret] = useState(false);
  useEffect(() => { setLignes(lireLocal<LignePanier[]>(cle) ?? []); setPret(true); }, [cle]);
  const changer = useCallback((f: (a: LignePanier[]) => LignePanier[]) => setLignes((a) => { const n = f(a); ecrireLocal(cle, n.length ? n : null); return n; }), [cle]);
  /** Deux fois le même plat avec les mêmes choix et la même remarque ne font qu'une ligne. */
  const ajouter = useCallback((x: Ajout) => changer((a) => {
    const memes = (l: LignePanier) => l.platId === x.platId && l.note === x.note && [...l.options].sort().join() === [...x.options].sort().join();
    const trouvee = a.find(memes);
    return trouvee ? a.map((l) => (l === trouvee ? { ...l, quantite: Math.min(99, l.quantite + x.quantite) } : l)) : [...a, { cle: crypto.randomUUID(), ...x }];
  }), [changer]);
  const quantite = useCallback((c: string, n: number) => changer((a) => (n <= 0 ? a.filter((l) => l.cle !== c) : a.map((l) => (l.cle === c ? { ...l, quantite: Math.min(99, n) } : l)))), [changer]);
  const vider = useCallback(() => changer(() => []), [changer]);
  return useMemo(() => ({ lignes, pret, ajouter, quantite, vider }), [lignes, pret, ajouter, quantite, vider]);
}
