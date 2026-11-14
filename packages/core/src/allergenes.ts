/** Les 14 allergènes à déclarer dans l'Union européenne (règlement 1169/2011, annexe II). À faire valider. */
export const ALLERGENES = {
  gluten: "Gluten", crustaces: "Crustacés", oeufs: "Œufs", poissons: "Poissons", arachides: "Arachides", soja: "Soja", lait: "Lait",
  "fruits-a-coque": "Fruits à coque", celeri: "Céleri", moutarde: "Moutarde", sesame: "Sésame", sulfites: "Sulfites", lupin: "Lupin", mollusques: "Mollusques",
} as const;
export type Allergene = keyof typeof ALLERGENES;
export const estAllergene = (x: string): x is Allergene => x in ALLERGENES;
