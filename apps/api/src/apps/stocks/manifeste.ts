import type { Manifeste } from "@feedy/core";

/**
 * La chaîne « vente, recette, stock, coût, marge, achats » : trois apps, un seul dossier.
 * Le cahier des charges dit que les Fiches techniques ont besoin des Stocks et les Stocks des Fiches techniques : le registre refuse une boucle.
 * On la coupe ici : les Fiches techniques n'ont besoin que de la Carte (une recette et son coût se calculent sans stock),
 * les Stocks ont besoin des Fiches techniques (sans recette, une vente ne retire rien), les Achats ont besoin des Stocks.
 */
export const FICHES_TECHNIQUES: Manifeste = {
  cle: "fiches-techniques", nom: "Fiches techniques", numero: "A20", phase: 2, besoinDe: ["carte"],
  droits: [
    { cle: "fiches-techniques.modifier", libelle: "Modifier les recettes, les unités et les prix d'achat" },
    { cle: "fiches-techniques.voir-couts", libelle: "Voir le coût et la marge des plats" },
  ],
  publie: ["fiches-techniques.fiche.modifiee", "fiches-techniques.cout.change"],
  ecoute: [],
};
export const STOCKS: Manifeste = {
  cle: "stocks", nom: "Stocks", numero: "A25", phase: 2, besoinDe: ["fiches-techniques"],
  droits: [
    { cle: "stocks.regler", libelle: "Choisir les ingrédients suivis, les seuils et les lieux de stockage" },
    { cle: "stocks.mouvements", libelle: "Noter une perte, une casse ou un repas du personnel" },
    { cle: "stocks.inventaire", libelle: "Faire un inventaire" },
    { cle: "stocks.valeur", libelle: "Voir la valeur du stock" },
  ],
  publie: ["stocks.mouvement.note", "stocks.ingredient.bas", "stocks.inventaire.cloture"],
  ecoute: ["prise-de-commande.commande.envoyee", "prise-de-commande.ligne.annulee"],
};
export const ACHATS: Manifeste = {
  cle: "achats", nom: "Achats", numero: "A26", phase: 2, besoinDe: ["stocks"],
  droits: [
    { cle: "achats.fournisseurs", libelle: "Gérer les fournisseurs et leurs prix" },
    { cle: "achats.commander", libelle: "Passer une commande à un fournisseur" },
    { cle: "achats.recevoir", libelle: "Réceptionner une livraison et saisir une facture" },
  ],
  publie: ["achats.commande.passee", "achats.livraison.recue", "achats.ecart.signale", "achats.prix.augmente"],
  ecoute: [],
};
/** De quoi ouvrir une transaction avec dans() : la clé de l'app et son nom dans une phrase. */
export const APPS = {
  fiches: { cle: "fiches-techniques", nom: "Les Fiches techniques" }, stocks: { cle: "stocks", nom: "Les Stocks" }, achats: { cle: "achats", nom: "Les Achats" },
};
