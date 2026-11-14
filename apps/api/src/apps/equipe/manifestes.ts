import type { Manifeste } from "@feedy/core";

/** L'app Équipe (A29) : les fiches des employés, les congés, les départs, les pourboires. */
export const EQUIPE: Manifeste = {
  cle: "equipe", nom: "Équipe", numero: "A29", phase: 2, besoinDe: [],
  droits: [{ cle: "equipe.gerer", libelle: "Voir et modifier les fiches des employés, leurs contrats et leurs congés" }],
  publie: ["equipe.conge.demande", "equipe.conge.decide", "equipe.employe.parti"],
  ecoute: [],
};
/** L'app Planning (A27) : les horaires de la semaine. */
export const PLANNING: Manifeste = {
  cle: "planning", nom: "Planning", numero: "A27", phase: 2, besoinDe: ["equipe"],
  droits: [{ cle: "planning.gerer", libelle: "Créer et publier le planning, valider les échanges" }],
  publie: ["planning.publie", "planning.creneau.modifie", "planning.echange.demande", "planning.echange.decide"],
  ecoute: [],
};
/** L'app Pointage (A28) : les heures réellement faites. */
export const POINTAGE: Manifeste = {
  cle: "pointage", nom: "Pointage", numero: "A28", phase: 2, besoinDe: ["planning"],
  droits: [{ cle: "pointage.valider", libelle: "Corriger et valider les heures pointées" }],
  publie: ["pointage.arrivee", "pointage.depart", "pointage.correction.demandee", "pointage.correction.decidee", "pointage.semaine.validee"],
  ecoute: [],
};
/** L'app Tâches et consignes (A31) : ce qu'il faut faire, et ce qu'il faut savoir. */
export const TACHES: Manifeste = {
  cle: "taches", nom: "Tâches et consignes", numero: "A31", phase: 2, besoinDe: ["equipe"],
  droits: [{ cle: "taches.gerer", libelle: "Créer les listes et les tâches, voir l'historique et les retards" }],
  publie: ["taches.tache.faite", "taches.tache.en-retard", "taches.transmission.ecrite"],
  ecoute: [],
};
/** L'app Annonces (A32) : ce que toute l'équipe doit voir en début de service. */
export const ANNONCES: Manifeste = {
  cle: "annonces", nom: "Annonces", numero: "A32", phase: 2, besoinDe: ["equipe"],
  droits: [{ cle: "annonces.publier", libelle: "Publier une annonce et voir qui l'a lue" }],
  publie: ["annonces.annonce.publiee"],
  ecoute: ["carte.ingredient.rupture", "carte.ingredient.retour", "carte.plat.reactive"],
};
export const MANIFESTES_EQUIPE: Manifeste[] = [EQUIPE, PLANNING, POINTAGE, TACHES, ANNONCES];
