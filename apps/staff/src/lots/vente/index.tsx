import { ConciergeBell, PackageCheck, ShoppingBag } from "lucide-react";
import type { Lot } from "../types";
import { DansPlein } from "./commun";
import { EnLigne } from "./EnLigne";
import { EnLigneReglages } from "./EnLigneReglages";
import { Mur } from "./Mur";
import { Passe } from "./Passe";
import { Pretes } from "./Pretes";
import { Tables } from "./Tables";
import "./vente.css";

/** Les écrans de ce lot : son menu et ses routes. Rien d'autre à brancher ailleurs.
    Le passe et les tables regroupées passent par le cadre plein écran commun (session, teinte, densité) : leur chemin finit par « /* » pour l'accueillir.
    L'affichage mural est public : il ne passe par aucun cadre et ne demande pas de session. */
export const lot: Lot = {
  menu: [
    { vers: "/commandes-en-ligne", app: "commande-en-ligne", nom: "Commandes en ligne", icone: ShoppingBag, section: "Vente à emporter", court: "En ligne" },
    { vers: "/commandes-pretes", app: "ecran-commande-prete", nom: "Commandes prêtes", icone: PackageCheck, section: "Vente à emporter", court: "Prêtes" },
    { vers: "/passe", app: "ecran-du-passe", nom: "Passe", icone: ConciergeBell, section: "Cuisine" },
  ],
  routes: [
    { chemin: "/commandes-en-ligne", element: <EnLigne /> },
    { chemin: "/commandes-en-ligne/reglages", element: <EnLigneReglages /> },
    { chemin: "/commandes-pretes", element: <Pretes /> },
  ],
  plein: [
    { chemin: "/passe/*", element: <DansPlein cuisine><Passe /></DansPlein> },
    { chemin: "/commandes/:commandeId/tables/*", element: <DansPlein><Tables /></DansPlein> },
    { chemin: "/pretes/:jeton", element: <Mur /> },
  ],
};
