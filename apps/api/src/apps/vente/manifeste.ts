import type { Manifeste } from "@feedy/core";

/** Commande en ligne (A12) : commander à emporter ou en livraison, sans compte, par le lien du restaurant. */
export const COMMANDE_EN_LIGNE: Manifeste = {
  cle: "commande-en-ligne", nom: "Commande en ligne", numero: "A12", phase: 2, besoinDe: ["carte", "ecran-cuisine"],
  droits: [
    { cle: "commande-en-ligne.traiter", libelle: "Accepter, refuser et remettre les commandes en ligne, et les mettre en pause" },
    { cle: "commande-en-ligne.regler", libelle: "Régler la commande en ligne : retrait, livraison, créneaux, zones et frais" },
  ],
  publie: ["commande-en-ligne.commande.recue", "commande-en-ligne.commande.acceptee", "commande-en-ligne.commande.refusee", "commande-en-ligne.commande.remise", "commande-en-ligne.ouverture.changee"],
  ecoute: ["ecran-cuisine.plat.avance", "ecran-cuisine.bon.pret", "ecran-commande-prete.commande.retiree"],
};

/** Écran commande prête (A17) : les numéros des commandes à emporter, en préparation et prêtes. */
export const ECRAN_COMMANDE_PRETE: Manifeste = {
  cle: "ecran-commande-prete", nom: "Écran commande prête", numero: "A17", phase: 2, besoinDe: ["ecran-cuisine"],
  droits: [
    { cle: "ecran-commande-prete.retirer", libelle: "Marquer une commande retirée" },
    { cle: "ecran-commande-prete.regler", libelle: "Régler l'écran commande prête" },
  ],
  publie: ["ecran-commande-prete.commande.retiree"],
  ecoute: ["prise-de-commande.commande.envoyee", "ecran-cuisine.plat.avance", "ecran-cuisine.plat.pret", "ecran-cuisine.bon.pret", "commande-en-ligne.commande.remise"],
};

/** Écran du passe (A23) : faire partir ensemble les plats d'une même table. Le signal à la salle est celui de l'Écran cuisine (« ecran-cuisine.bon.pret »). */
export const ECRAN_DU_PASSE: Manifeste = {
  cle: "ecran-du-passe", nom: "Écran du passe", numero: "A23", phase: 2, besoinDe: ["ecran-cuisine"],
  droits: [{ cle: "ecran-du-passe.voir", libelle: "Voir l'écran du passe" }],
  publie: [],
  ecoute: ["prise-de-commande.commande.envoyee", "prise-de-commande.ligne.annulee", "prise-de-commande.ligne.servie", "ecran-cuisine.plat.avance", "ecran-cuisine.plat.pret", "ecran-cuisine.bon.pret"],
};
