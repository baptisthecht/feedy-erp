import type { Manifeste } from "@feedy/core";

/** L'app Carte (A24) : tout ce que le restaurant vend, ses ingrédients, et les ruptures. */
export const CARTE: Manifeste = {
  cle: "carte", nom: "Carte", numero: "A24", phase: 1, besoinDe: [],
  droits: [
    { cle: "carte.modifier", libelle: "Modifier la carte et les prix" },
    { cle: "carte.epuiser", libelle: "Marquer un plat épuisé ou un ingrédient en rupture" },
  ],
  publie: ["carte.plat.modifie", "carte.plat.epuise", "carte.ingredient.rupture", "carte.ingredient.retour", "carte.plat.reactive", "carte.formule.modifiee"],
  ecoute: [],
};
