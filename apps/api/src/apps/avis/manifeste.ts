import type { Manifeste } from "@feedy/core";

/** Les Avis (A14) : demander un avis après la visite, le relier à la visite, y répondre. Elle a besoin de Clients (A33), où se trouve l'accord du client. */
export const AVIS: Manifeste = {
  cle: "avis", nom: "Avis", numero: "A14", phase: 2, besoinDe: ["clients"],
  droits: [
    { cle: "avis.voir", libelle: "Voir les avis et le tableau des avis" },
    { cle: "avis.repondre", libelle: "Répondre aux avis" },
    { cle: "avis.regler", libelle: "Régler la demande d'avis : délai, message, lien de publication, alerte" },
  ],
  publie: ["avis.demande.preparee", "avis.avis.recu", "avis.reponse.ecrite"],
  ecoute: [],
};
