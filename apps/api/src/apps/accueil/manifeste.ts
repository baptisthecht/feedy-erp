import type { Manifeste } from "@feedy/core";

/** L'app Clients (A33) : le fichier des clients du restaurant. Le moteur (une fiche par personne) sert aussi aux autres apps, même quand celle-ci est coupée. */
export const CLIENTS: Manifeste = {
  cle: "clients", nom: "Clients", numero: "A33", phase: 2, besoinDe: [],
  droits: [
    { cle: "clients.voir", libelle: "Voir les fiches des clients" },
    { cle: "clients.modifier", libelle: "Modifier et fusionner les fiches des clients" },
    { cle: "clients.donnees", libelle: "Exporter ou effacer les données d'un client" },
  ],
  publie: ["clients.fiche.creee", "clients.fiche.fusionnee", "clients.fiche.effacee"],
  ecoute: [],
};

/** L'app Réservations (A11) : réserver une table en ligne, et le carnet côté restaurant. */
export const RESERVATIONS: Manifeste = {
  cle: "reservations", nom: "Réservations", numero: "A11", phase: 2, besoinDe: ["plan-de-salle"],
  droits: [{ cle: "reservations.gerer", libelle: "Prendre, modifier et annuler les réservations" }],
  publie: ["reservations.reservation.creee", "reservations.reservation.modifiee", "reservations.reservation.annulee", "reservations.reservation.confirmee",
           "reservations.reservation.arrivee", "reservations.reservation.absente"],
  ecoute: ["plan-de-salle.table.ouverte", "plan-de-salle.table.liberee"],
};

/** L'app File d'attente (A16) : accueillir sans réservation, sans faire attendre debout. */
export const FILE_D_ATTENTE: Manifeste = {
  cle: "file-d-attente", nom: "File d'attente", numero: "A16", phase: 2, besoinDe: ["plan-de-salle"],
  droits: [{ cle: "file-d-attente.gerer", libelle: "Inscrire des clients dans la file et les installer" }],
  publie: ["file-d-attente.inscription.creee", "file-d-attente.client.prevenu", "file-d-attente.inscription.terminee"],
  ecoute: ["plan-de-salle.table.ouverte", "plan-de-salle.table.liberee"],
};
