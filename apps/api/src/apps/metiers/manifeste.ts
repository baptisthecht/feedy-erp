import type { Manifeste } from "@feedy/core";

/** Livraison (A07) : le restaurant livre lui-même. Les commandes viennent de la Commande en ligne ; les livreurs sont des membres de l'équipe présents au planning. */
export const LIVRAISON: Manifeste = {
  cle: "livraison", nom: "Livraison", numero: "A07", phase: 3, besoinDe: ["commande-en-ligne", "planning", "addition"],
  droits: [
    { cle: "livraison.gerer", libelle: "Choisir les livreurs, attribuer les commandes, composer les tournées et régler la livraison" },
    { cle: "livraison.livrer", libelle: "Livrer : voir ses courses, partir, remettre et encaisser à la livraison" },
  ],
  publie: ["livraison.course.attribuee", "livraison.course.partie", "livraison.course.livree", "livraison.course.echec"],
  ecoute: [],
};

/** Borne de commande (A46) : le client commande et paie debout, sur une borne reconnue par son jeton. */
export const BORNE: Manifeste = {
  cle: "borne", nom: "Borne de commande", numero: "A46", phase: 3, besoinDe: ["carte", "ecran-cuisine", "addition"],
  droits: [{ cle: "borne.gerer", libelle: "Ajouter les bornes, les mettre hors service et régler suggestions, langues et inactivité" }],
  publie: ["borne.commande.payee"],
  ecoute: [],
};

/** Hôtels (A48) : le restaurant d'un hôtel. Commande depuis la chambre, addition portée sur la chambre, repas compris dans le séjour. */
export const HOTELS: Manifeste = {
  cle: "hotels", nom: "Hôtels", numero: "A48", phase: 3, besoinDe: ["commande-a-table", "addition"],
  droits: [
    { cle: "hotels.gerer", libelle: "Gérer les chambres, les séjours et les réglages de l'hôtel" },
    { cle: "hotels.porter", libelle: "Porter une addition sur une chambre et marquer servie une commande de chambre" },
  ],
  publie: ["hotels.addition.portee", "hotels.repas.compris", "hotels.commande.passee"],
  ecoute: [],
};

/** Site du restaurant (A13) : un site vitrine dont les horaires, la carte et les fermetures viennent de Feedy. */
export const SITE: Manifeste = {
  cle: "site", nom: "Site du restaurant", numero: "A13", phase: 3, besoinDe: ["carte"],
  droits: [{ cle: "site.gerer", libelle: "Régler le site : pages, textes, photos, annonces et nom de domaine" }],
  publie: ["site.site.modifie"],
  ecoute: [],
};

export const MANIFESTES_METIERS: Manifeste[] = [LIVRAISON, BORNE, HOTELS, SITE];
