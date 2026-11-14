/**
 * Les Packs pays (A53) : ce que le pays demande, et ce que Feedy applique. Le gérant ne règle presque rien ici : l'écran sert à comprendre.
 * ATTENTION : taux, dates et obligations sont écrits de bonne foi et doivent être validés par un comptable ou un juriste de chaque pays.
 */
import { ecrireTaux, type FamilleTva, type Lieu, tauxTva } from "@feedy/core";

export type EtatRegle = "en-place" | "par-votre-caisse" | "en-preparation";
const LIGNES: [string, string, FamilleTva, Lieu][] = [
  ["Plats et repas", "Sur place", "plat", "sur-place"], ["Plats et repas", "À emporter, en livraison", "plat", "emporter"],
  ["Boissons sans alcool", "Sur place", "boisson", "sur-place"], ["Boissons sans alcool", "À emporter", "boisson", "emporter"], ["Boissons alcoolisées", "Partout", "alcool", "sur-place"],
];
const REGLES: Record<string, { nom: string; numero: string; regles: { cle: string; nom: string; detail: string; etat: EtatRegle }[] }> = {
  BE: { nom: "Belgique", numero: "numéro d'entreprise", regles: [
    { cle: "tickets", nom: "Mentions sur les tickets", detail: "Nom, adresse, numéro d'entreprise, détail de la TVA par taux.", etat: "en-place" },
    { cle: "caisse", nom: "Caisse enregistreuse certifiée", detail: "La « boîte noire » est obligatoire pour encaisser. En phase 1, Feedy s'ajoute à votre caisse, qui s'en charge.", etat: "par-votre-caisse" },
    { cle: "facture", nom: "Facture électronique", detail: "Obligatoire entre entreprises depuis janvier 2026, par le réseau Peppol.", etat: "en-preparation" },
    { cle: "donnees", nom: "Données de vos clients", detail: "Règlement européen sur les données personnelles.", etat: "en-place" },
  ] },
  FR: { nom: "France", numero: "numéro SIRET", regles: [
    { cle: "tickets", nom: "Mentions sur les tickets", detail: "Nom, adresse, numéro SIRET, détail de la TVA par taux.", etat: "en-place" },
    { cle: "caisse", nom: "Logiciel de caisse certifié", detail: "Obligatoire pour encaisser. En phase 1, Feedy s'ajoute à votre caisse, qui s'en charge.", etat: "par-votre-caisse" },
    { cle: "facture", nom: "Facture électronique", detail: "Réception obligatoire depuis septembre 2026. Émission pour les petites entreprises en septembre 2027.", etat: "en-preparation" },
    { cle: "donnees", nom: "Données de vos clients", detail: "Règlement européen sur les données personnelles.", etat: "en-place" },
  ] },
};

export function reglesDuPays(pays: string) {
  const p = REGLES[pays.toUpperCase()];
  if (!p) throw new Error(`Pas de pack pour le pays ${pays}.`);
  return {
    pays: pays.toUpperCase(), nom: p.nom, numero: p.numero, monnaie: "EUR",
    tva: LIGNES.map(([quoi, ou, famille, lieu]) => ({ quoi, ou, famille, lieu, taux: tauxTva(pays, famille, lieu), tauxEcrit: ecrireTaux(tauxTva(pays, famille, lieu)) })),
    regles: p.regles,
    avertissement: "Feedy applique ces règles tout seul. Faites-les relire par votre comptable : il reste le seul à pouvoir vous conseiller.",
  };
}
