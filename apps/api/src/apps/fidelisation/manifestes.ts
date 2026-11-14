import type { Manifeste } from "@feedy/core";

/** Fidélité et cartes cadeaux (A15) : récompenser les habitués et vendre des bons. La Caisse n'existe pas encore : l'app se branche sur l'Addition. */
export const FIDELITE: Manifeste = {
  cle: "fidelite", nom: "Fidélité et cartes cadeaux", numero: "A15", phase: 3, besoinDe: ["clients", "addition"],
  droits: [
    { cle: "fidelite.voir", libelle: "Voir les cartes de fidélité, les cartes cadeaux et leur suivi" },
    { cle: "fidelite.regler", libelle: "Régler la règle de gain, les récompenses et la durée de validité" },
    { cle: "fidelite.utiliser", libelle: "Rattacher une addition à un client, utiliser une récompense ou une carte cadeau" },
    { cle: "fidelite.cartes-cadeaux", libelle: "Vendre, offrir et annuler des cartes cadeaux" },
  ],
  publie: ["fidelite.points.gagnes", "fidelite.recompense.utilisee", "fidelite.carte-cadeau.vendue", "fidelite.carte-cadeau.utilisee"],
  ecoute: ["addition.reglee"],
};

/** Campagnes (A34) : écrire à ses clients, seulement à ceux qui ont accepté ce canal. */
export const CAMPAGNES: Manifeste = {
  cle: "campagnes", nom: "Campagnes", numero: "A34", phase: 3, besoinDe: ["clients"],
  droits: [
    { cle: "campagnes.voir", libelle: "Voir les campagnes et leurs résultats" },
    { cle: "campagnes.ecrire", libelle: "Écrire, programmer et envoyer des campagnes" },
    { cle: "campagnes.regler", libelle: "Régler l'expéditeur et la fréquence maximale" },
  ],
  publie: ["campagnes.campagne.envoyee", "campagnes.client.desinscrit"],
  ecoute: [],
};

/** Soirées à thème (A18) : vendre des places à l'avance. */
export const SOIREES: Manifeste = {
  cle: "soirees", nom: "Soirées à thème", numero: "A18", phase: 3, besoinDe: ["clients"],
  droits: [
    { cle: "soirees.voir", libelle: "Voir les soirées, leurs billets et les participants" },
    { cle: "soirees.gerer", libelle: "Créer, publier, reporter et annuler une soirée, rembourser un billet" },
    { cle: "soirees.valider", libelle: "Valider les billets à l'arrivée" },
  ],
  publie: ["soirees.soiree.publiee", "soirees.place.vendue", "soirees.billet.valide", "soirees.soiree.annulee", "soirees.soiree.reportee"],
  ecoute: [],
};

/** Événements (A35) : les groupes, les privatisations et le traiteur. */
export const EVENEMENTS: Manifeste = {
  cle: "evenements", nom: "Événements", numero: "A35", phase: 3, besoinDe: ["clients", "reservations"],
  droits: [
    { cle: "evenements.voir", libelle: "Voir les demandes, les devis et les événements" },
    { cle: "evenements.gerer", libelle: "Traiter les demandes, faire et envoyer les devis, confirmer et annuler" },
  ],
  publie: ["evenements.demande.recue", "evenements.devis.envoye", "evenements.devis.accepte", "evenements.evenement.confirme", "evenements.evenement.annule"],
  ecoute: [],
};

export const MANIFESTES_FIDELISATION: Manifeste[] = [FIDELITE, CAMPAGNES, SOIREES, EVENEMENTS];
