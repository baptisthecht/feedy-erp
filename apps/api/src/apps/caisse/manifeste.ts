import type { Manifeste } from "@feedy/core";

/** La Caisse (A05) : encaisser et tenir ses écritures. Pas certifiée : voir fiscal.ts. */
export const CAISSE: Manifeste = {
  cle: "caisse", nom: "Caisse", numero: "A05", phase: 2, besoinDe: ["addition", "packs-pays"],
  droits: [
    { cle: "caisse.encaisser", libelle: "Encaisser une vente, au comptoir ou à table" },
    { cle: "caisse.sessions", libelle: "Ouvrir et fermer une session de caisse" },
    { cle: "caisse.annuler", libelle: "Annuler ou rembourser un ticket" },
    { cle: "caisse.mouvements", libelle: "Apporter ou retirer des espèces, ouvrir le tiroir sans vente" },
    { cle: "caisse.voir", libelle: "Voir les tickets et les rapports X" },
    { cle: "caisse.cloturer", libelle: "Clôturer la journée (ticket Z) et exporter les écritures" },
    { cle: "caisse.regler", libelle: "Régler la caisse (moyens de paiement, fond, textes du ticket)" },
  ],
  publie: ["caisse.session.ouverte", "caisse.session.fermee", "caisse.ticket.emis", "caisse.ticket.annule", "caisse.ticket.rembourse", "caisse.journee.cloturee"],
  ecoute: [],
};
