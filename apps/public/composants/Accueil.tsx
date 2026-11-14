"use client";
/** Le restaurant de la page publique /r/<jeton> : réserver une table, ma réservation, la file d'attente. */
import { Clock, MapPin } from "lucide-react";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { adresseDe, heureFr } from "@/lib/texte";
import type { PageAccueil } from "@/lib/types";
import { Ecran } from "./communs";

interface Valeur { jeton: string; /** Le début des adresses : « /r/<jeton> ». */ base: string; /** Le début des appels : « /r/<jeton> » derrière /api. */ api: string; page: PageAccueil }
const Contexte = createContext<Valeur | null>(null);
export function useAccueil(): Valeur {
  const v = useContext(Contexte);
  if (!v) throw new Error("useAccueil s'utilise sous /r/<jeton>.");
  return v;
}

export function Accueil({ jeton, page, children }: { jeton: string; page: PageAccueil; children: ReactNode }) {
  const valeur = useMemo<Valeur>(() => ({ jeton, base: `/r/${encodeURIComponent(jeton)}`, api: `/r/${encodeURIComponent(jeton)}`, page }), [jeton, page]);
  return <Contexte.Provider value={valeur}><Ecran teinte={page.restaurant.teinte}>{children}</Ecran></Contexte.Provider>;
}

/** Ouvert ou fermé en ce moment, avec le mot et une icône. Rien quand le restaurant n'a pas saisi ses horaires. */
export function MentionOuverture({ restaurant }: { restaurant: PageAccueil["restaurant"] }) {
  const o = restaurant.ouverture, adresse = adresseDe(restaurant);
  return (
    <>
      {adresse && <span className="pc-line pc-serre"><MapPin className="fd-icon" aria-hidden="true" /><span className="pc-coupe">{adresse}</span></span>}
      {o && <span className="pc-line pc-serre"><Clock className="fd-icon" aria-hidden="true" /><span>{o.ouvert ? `Ouvert en ce moment${o.jusqua ? `, jusqu’à ${heureFr(o.jusqua)}` : ""}` : o.raison ? `Fermé (${o.raison})` : "Fermé en ce moment"}</span></span>}
    </>
  );
}
