/** Assemble les quatre apps de pilotage. C'est ici que se branchent, plus tard, les coûts des Fiches techniques et les sources du brief. */
import type { Base } from "../../socle/base/base.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { AnalyseDeLaCarte } from "./analyse.js";
import { BriefDuJour } from "./brief.js";
import { Chiffres } from "./chiffres.js";
import { Controle } from "./controle.js";

export function creerGestion(base: Base, evenements: Evenements, messagerie: Messagerie, urlEquipe = "http://localhost:5173") {
  const chiffres = new Chiffres(base);
  return { chiffres, controle: new Controle(base, evenements, messagerie, urlEquipe), analyse: new AnalyseDeLaCarte(base), brief: new BriefDuJour(base, evenements, messagerie, chiffres, urlEquipe) };
}
