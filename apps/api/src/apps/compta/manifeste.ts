import type { Manifeste } from "@feedy/core";

/**
 * La Comptabilité (A37) : les écritures de vente prêtes pour le comptable.
 * Le cahier des charges demande la Caisse (A05), qui n'existe pas encore : en attendant, l'app s'appuie sur l'Addition, dont elle lit les paiements.
 */
export const COMPTABILITE: Manifeste = {
  cle: "comptabilite", nom: "Comptabilité", numero: "A37", phase: 2, besoinDe: ["addition", "packs-pays"],
  droits: [
    { cle: "comptabilite.voir", libelle: "Voir et exporter le journal des ventes (lecture seule, pour le comptable)" },
    { cle: "comptabilite.regler", libelle: "Choisir les comptes comptables" },
    { cle: "comptabilite.cloturer", libelle: "Clôturer un mois" },
  ],
  publie: ["comptabilite.mois.cloture"],
  ecoute: [],
};
