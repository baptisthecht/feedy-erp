import type { Manifeste } from "@feedy/core";

/** La Paie (A30) : les éléments de paie du mois, préparés sans ressaisie. Feedy ne calcule pas les fiches de paie. */
export const PAIE: Manifeste = {
  cle: "paie", nom: "Paie", numero: "A30", phase: 3, besoinDe: ["pointage"],
  droits: [
    { cle: "paie.voir", libelle: "Voir le récapitulatif de paie, le contrôle et l'export du mois" },
    { cle: "paie.gerer", libelle: "Saisir les variables de paie (nuit, fériés, repas, primes) et régler l'export" },
    { cle: "paie.cloturer", libelle: "Clôturer et rouvrir un mois de paie" },
  ],
  publie: ["paie.mois.cloture", "paie.mois.rouvert"],
  ecoute: [],
};
/** Le Groupe (A44) : piloter plusieurs établissements d'un même compte. */
export const GROUPE: Manifeste = {
  cle: "groupe", nom: "Groupe", numero: "A44", phase: 3, besoinDe: ["etablissements", "chiffres"],
  droits: [
    { cle: "groupe.voir", libelle: "Comparer les établissements du groupe et voir les chiffres consolidés" },
    { cle: "groupe.gerer", libelle: "Copier une carte et pousser un changement de prix vers d'autres établissements" },
  ],
  publie: ["groupe.carte.copiee", "groupe.prix.pousses"],
  ecoute: [],
};
/** Les Connexions (A52) : les services reliés, les jetons des développeurs, les messages automatiques. */
export const CONNEXIONS: Manifeste = {
  cle: "connexions", nom: "Connexions", numero: "A52", phase: 3, besoinDe: [],
  droits: [
    { cle: "connexions.voir", libelle: "Voir les services reliés et leur état" },
    { cle: "connexions.gerer", libelle: "Couper une connexion, créer des jetons d'accès et des messages automatiques" },
  ],
  publie: ["connexions.connexion.coupee", "connexions.abonnement.arrete"],
  ecoute: [],
};
/** Les Plateformes de livraison (A06) : les commandes des plateformes arrivent dans Feedy, la carte et les ruptures partent vers elles. */
export const PLATEFORMES: Manifeste = {
  cle: "plateformes", nom: "Plateformes de livraison", numero: "A06", phase: 2, besoinDe: ["carte", "ecran-cuisine"],
  droits: [
    { cle: "plateformes.voir", libelle: "Voir les plateformes reliées, leurs commandes et leurs chiffres" },
    { cle: "plateformes.traiter", libelle: "Accepter ou refuser une commande de plateforme, mettre une plateforme en pause" },
    { cle: "plateformes.gerer", libelle: "Relier une plateforme, régler sa carte, ses prix et sa commission" },
  ],
  publie: ["plateformes.commande.recue", "plateformes.commande.acceptee", "plateformes.commande.refusee", "plateformes.plateforme.en-panne", "plateformes.plateforme.retablie"],
  ecoute: ["carte.plat.epuise", "carte.ingredient.rupture", "carte.ingredient.retour", "carte.plat.reactive"],
};
/** Les Marques virtuelles (A47) : plusieurs enseignes sur une seule cuisine. */
export const MARQUES_VIRTUELLES: Manifeste = {
  cle: "marques-virtuelles", nom: "Marques virtuelles", numero: "A47", phase: 3, besoinDe: ["commande-en-ligne", "plateformes"],
  droits: [
    { cle: "marques-virtuelles.voir", libelle: "Voir les enseignes, leurs cartes et leurs chiffres" },
    { cle: "marques-virtuelles.gerer", libelle: "Créer les enseignes et régler leurs plats, leurs prix et leurs horaires" },
    { cle: "marques-virtuelles.commander", libelle: "Prendre une commande pour une enseigne" },
  ],
  publie: ["marques-virtuelles.enseigne.creee", "marques-virtuelles.commande.recue"],
  ecoute: [],
};
export const MANIFESTES_RESEAU: Manifeste[] = [PAIE, GROUPE, CONNEXIONS, PLATEFORMES, MARQUES_VIRTUELLES];
