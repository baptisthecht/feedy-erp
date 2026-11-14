import type { Manifeste } from "@feedy/core";

/** Les Factures (A38) : les factures des clients professionnels. */
export const FACTURES: Manifeste = {
  cle: "factures", nom: "Factures", numero: "A38", phase: 2, besoinDe: ["packs-pays"],
  droits: [
    { cle: "factures.voir", libelle: "Voir les factures" },
    { cle: "factures.emettre", libelle: "Émettre une facture ou un avoir" },
  ],
  publie: ["factures.facture.emise", "factures.avoir.emis", "factures.facture.payee"],
  ecoute: [],
};
