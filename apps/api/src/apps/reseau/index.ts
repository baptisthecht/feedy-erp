/** Assemble les cinq apps du réseau : Paie, Groupe, Connexions, Plateformes de livraison, Marques virtuelles. */
import type { Base } from "../../socle/base/base.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Registre } from "../../socle/registre.js";
import type { Carte } from "../carte/carte.js";
import type { Equipe } from "../equipe/equipe.js";
import type { Pointages } from "../equipe/pointage.js";
import type { Chiffres } from "../gestion/chiffres.js";
import type { Commandes } from "../salle/commandes.js";
import { Connexions } from "./connexions.js";
import { type Expediteur, ExpediteurFetch } from "./expediteur.js";
import { Groupe } from "./groupe.js";
import { Marques } from "./marques.js";
import { Paie } from "./paie.js";
import type { Plateforme } from "./plateforme.js";
import { Plateformes } from "./plateformes.js";

export interface OptionsReseau { expediteur?: Expediteur; connecteurs?: Plateforme[]; urlLocalesAutorisees?: boolean }
export function creerReseau(d: { base: Base; evenements: Evenements; registre: Registre; carte: Carte; commandes: Commandes; chiffres: Chiffres; pointage: Pointages; equipe: Equipe }, o: OptionsReseau = {}) {
  const { base, evenements } = d;
  return {
    paie: new Paie(base, evenements, d.pointage, d.equipe),
    groupe: new Groupe(base, evenements, d.chiffres, d.carte),
    connexions: new Connexions(base, evenements, d.registre, o.expediteur ?? new ExpediteurFetch(), { urlLocalesAutorisees: o.urlLocalesAutorisees ?? process.env.FEEDY_WEBHOOKS_LOCAUX === "1" }),
    plateformes: new Plateformes(base, evenements, d.carte, d.commandes, o.connecteurs),
    marques: new Marques(base, evenements, d.carte, d.commandes),
  };
}
export type Reseau = ReturnType<typeof creerReseau>;
