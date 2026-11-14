import type { Manifeste } from "@feedy/core";

/** L'Abonnement (A54) : l'abonnement du restaurant à Feedy. Ses actions ne demandent pas que l'app soit activée : on ne peut pas se retrouver sans moyen de se réabonner. */
export const ABONNEMENT: Manifeste = {
  cle: "abonnement", nom: "Abonnement", numero: "A54", phase: 2, besoinDe: [],
  droits: [
    { cle: "abonnement.voir", libelle: "Voir l'abonnement, les forfaits et ce que coûte le mois" },
    { cle: "abonnement.gerer", libelle: "Choisir une formule, activer ou couper une app, résilier, récupérer les données" },
  ],
  publie: ["abonnement.essai.commence", "abonnement.formule.changee", "abonnement.resilie", "abonnement.impaye", "abonnement.apps.coupees"],
  ecoute: [],
};
