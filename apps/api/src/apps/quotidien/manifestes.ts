import type { Manifeste } from "@feedy/core";

/**
 * La cuisine et les comptes au quotidien : Mise en place (A21), Hygiène (A22), Dépenses (A39), Prévisions (A41), Anti-gaspillage (A45).
 * Un droit pour voir, un pour agir, un pour régler : le gérant les a toujours, les autres rôles les reçoivent quand le gérant les donne.
 */
export const PREVISIONS: Manifeste = {
  cle: "previsions", nom: "Prévisions", numero: "A41", phase: 3, besoinDe: ["chiffres"],
  droits: [
    { cle: "previsions.voir", libelle: "Voir les couverts et le chiffre d'affaires attendus" },
    { cle: "previsions.evenements", libelle: "Ajouter les événements locaux (match, marché, concert)" },
  ],
  publie: ["previsions.evenement.ajoute"], ecoute: [],
};
/** Le cahier des charges demande les Fiches techniques (A20) ; les Prévisions et les Réservations nourrissent la liste sans être nécessaires : sans prévision, ce sont les ventes des mêmes jours. */
export const MISE_EN_PLACE: Manifeste = {
  cle: "mise-en-place", nom: "Mise en place", numero: "A21", phase: 3, besoinDe: ["fiches-techniques"],
  droits: [
    { cle: "mise-en-place.voir", libelle: "Voir la liste de préparation du jour" },
    { cle: "mise-en-place.faire", libelle: "Cocher ce qui est fait, noter les restes, imprimer les étiquettes" },
    { cle: "mise-en-place.regler", libelle: "Régler les durées de conservation, les postes et répartir le travail" },
  ],
  publie: ["mise-en-place.liste.prete", "mise-en-place.ligne.faite"], ecoute: [],
};
export const HYGIENE: Manifeste = {
  cle: "hygiene", nom: "Hygiène", numero: "A22", phase: 3, besoinDe: [],
  droits: [
    { cle: "hygiene.voir", libelle: "Voir les relevés, l'historique et les rappels" },
    { cle: "hygiene.releves", libelle: "Faire les relevés, noter les produits reçus et ajouter une correction" },
    { cle: "hygiene.regler", libelle: "Régler les appareils, les seuils, les fréquences et le plan de nettoyage" },
  ],
  publie: ["hygiene.releve.hors-norme"], ecoute: [],
};
export const ANTI_GASPILLAGE: Manifeste = {
  cle: "anti-gaspillage", nom: "Anti-gaspillage", numero: "A45", phase: 3, besoinDe: ["stocks", "hygiene"],
  droits: [
    { cle: "anti-gaspillage.saisir", libelle: "Noter une perte" },
    { cle: "anti-gaspillage.voir", libelle: "Voir le coût des pertes et les produits proches de leur date limite" },
  ],
  publie: ["anti-gaspillage.perte.notee"], ecoute: [],
};
export const DEPENSES: Manifeste = {
  cle: "depenses", nom: "Dépenses", numero: "A39", phase: 3, besoinDe: ["achats", "chiffres"],
  droits: [
    { cle: "depenses.voir", libelle: "Voir le résultat du mois, le seuil de rentabilité et la trésorerie" },
    { cle: "depenses.saisir", libelle: "Saisir des charges et le coût du personnel" },
    { cle: "depenses.regler", libelle: "Régler les catégories de charges, les charges qui reviennent et le solde" },
  ],
  publie: ["depenses.charge.saisie"], ecoute: [],
};
export const MANIFESTES_QUOTIDIEN: Manifeste[] = [PREVISIONS, MISE_EN_PLACE, HYGIENE, ANTI_GASPILLAGE, DEPENSES];

export const APPS_QUOTIDIEN = {
  previsions: { cle: "previsions", nom: "Les Prévisions" }, miseEnPlace: { cle: "mise-en-place", nom: "La Mise en place" }, hygiene: { cle: "hygiene", nom: "L'Hygiène" },
  antiGaspillage: { cle: "anti-gaspillage", nom: "L'Anti-gaspillage" }, depenses: { cle: "depenses", nom: "Les Dépenses" },
};
