/** Un lot d'écrans se branche ici sans toucher aux fichiers communs : il déclare ses entrées de menu et ses routes. */
import type { LucideIcon } from "lucide-react";
import type { ReactElement } from "react";

/** Les groupes du menu, dans l'ordre où ils s'affichent : le socle, puis les neuf apps qui se vendent
    (mêmes noms que dans `packages/core/src/offres.ts`), puis les réglages. */
export const SECTIONS = ["Feedy Salle", "Caisse", "QR à table", "Vente à emporter", "Réservations", "Fidélisation", "Cuisine", "Équipe", "Pilotage", "Réseau", "Réglages"] as const;
export type Section = (typeof SECTIONS)[number];

export interface Entree {
  vers: string;
  nom: string;
  icone: LucideIcon;
  section: Section;
  /** Le module dont l'écran dépend (clé du manifeste). Quand il n'est pas en marche dans l'établissement, l'entrée ne s'affiche pas. Sans clé : toujours affichée. */
  app?: string;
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
