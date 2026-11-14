/** Un lot d'écrans se branche ici sans toucher aux fichiers communs : il déclare ses entrées de menu et ses routes. */
import type { LucideIcon } from "lucide-react";
import type { ReactElement } from "react";

/** Les familles du menu, dans l'ordre où elles s'affichent. */
export const SECTIONS = ["Salle", "Carte et stocks", "Clients", "Équipe", "Gestion", "Réglages"] as const;
export type Section = (typeof SECTIONS)[number];

export interface Entree {
  vers: string;
  nom: string;
  icone: LucideIcon;
  section: Section;
  /** Le nom dans la barre du bas, quand il doit être plus court. */
  court?: string;
  /** Vrai pour les quelques entrées qui restent dans la barre du bas sur téléphone ; les autres sont derrière « Plus ». */
  principale?: boolean;
}
export interface Lot {
  menu: Entree[];
  /** Les écrans du lot, affichés dans la structure commune (menu à gauche). */
  routes: { chemin: string; element: ReactElement }[];
  /** Les écrans qui prennent tout l'écran, sans menu (un affichage mural, par exemple). */
  plein?: { chemin: string; element: ReactElement }[];
}
