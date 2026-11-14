/** Assemble la famille du quotidien : Prévisions, Mise en place, Hygiène, Anti-gaspillage, Dépenses. */
import type { Base } from "../../socle/base/base.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Chiffres } from "../gestion/chiffres.js";
import type { Fiches } from "../stocks/fiches.js";
import type { Stocks } from "../stocks/stocks.js";
import { Depenses } from "./depenses.js";
import { AntiGaspillage } from "./gaspillage.js";
import { Hygiene } from "./hygiene.js";
import { MiseEnPlace } from "./mise-en-place.js";
import { Previsions } from "./previsions.js";

export function creerQuotidien(base: Base, evenements: Evenements, chiffres: Chiffres, stocks: Stocks, fichesTechniques: Fiches) {
  const previsions = new Previsions(base, evenements, chiffres);
  return {
    previsions, miseEnPlace: new MiseEnPlace(base, evenements, previsions, fichesTechniques), hygiene: new Hygiene(base, evenements),
    antiGaspillage: new AntiGaspillage(base, evenements, stocks, fichesTechniques), depenses: new Depenses(base, evenements, chiffres),
  };
}
export type Quotidien = ReturnType<typeof creerQuotidien>;
