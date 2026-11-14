import type { Manifeste } from "@feedy/core";

/**
 * Piloter le restaurant : Chiffres (A36), Brief du jour (A40), Analyse de la carte (A42), Contrôle (A43).
 * Un droit par app. Aucun rôle ne les reçoit d'office : seul le gérant, qui a toujours tout, les voit tant qu'il ne les a pas donnés (règle A36-R4).
 */
export const CHIFFRES: Manifeste = {
  cle: "chiffres", nom: "Chiffres", numero: "A36", phase: 2, besoinDe: [],
  droits: [{ cle: "chiffres.voir", libelle: "Voir les chiffres du restaurant" }],
  publie: [], ecoute: [],
};
export const BRIEF_DU_JOUR: Manifeste = {
  cle: "brief-du-jour", nom: "Brief du jour", numero: "A40", phase: 2, besoinDe: ["chiffres"],
  droits: [{ cle: "brief-du-jour.voir", libelle: "Lire et envoyer le brief du jour" }],
  publie: ["brief-du-jour.brief.envoye"], ecoute: [],
};
/** Le cahier des charges demande aussi Fiches techniques (A20) : tant qu'elle n'est pas branchée, les plats sont classés sur leurs ventes seules (règle A42-R2). */
export const ANALYSE_DE_LA_CARTE: Manifeste = {
  cle: "analyse-de-la-carte", nom: "Analyse de la carte", numero: "A42", phase: 2, besoinDe: ["chiffres", "carte"],
  droits: [{ cle: "analyse-de-la-carte.voir", libelle: "Voir l'analyse de la carte" }],
  publie: [], ecoute: [],
};
/** Le cahier des charges demande aussi la Caisse (A05), qui n'existe pas encore : les écarts de caisse et le tiroir ouvert sans vente viendront avec elle. */
export const CONTROLE: Manifeste = {
  cle: "controle", nom: "Contrôle", numero: "A43", phase: 2, besoinDe: ["utilisateurs"],
  droits: [{ cle: "controle.voir", libelle: "Voir les annulations, les remises et les alertes par serveur" }],
  publie: ["controle.rapport.envoye"], ecoute: [],
};
export const GESTION: Manifeste[] = [CHIFFRES, BRIEF_DU_JOUR, ANALYSE_DE_LA_CARTE, CONTROLE];
