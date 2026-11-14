/** Assemble la famille Équipe : ses cinq services et sa façade HTTP. */
import type { Socle } from "../../socle/index.js";
import { Annonces } from "./annonces.js";
import { Equipe } from "./equipe.js";
import { EquipeModule } from "./equipe.http.js";
import { Planning } from "./planning.js";
import { Pointages } from "./pointage.js";
import { Taches } from "./taches.js";

export function creerEquipe(socle: Socle) {
  const { base, evenements, messagerie } = socle;
  const services = { equipe: new Equipe(base, evenements, socle.droits, messagerie), planning: new Planning(base, evenements, messagerie), pointage: new Pointages(base, evenements, socle.auth, messagerie),
    taches: new Taches(base, evenements, messagerie), annonces: new Annonces(base, evenements) };
  return { services, module: EquipeModule.avec(services) };
}
