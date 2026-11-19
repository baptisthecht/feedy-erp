import { BookCheck, CreditCard, MessageSquareText, UtensilsCrossed } from "lucide-react";
import type { Lot } from "../types";
import { Abonnement } from "./Abonnement";
import { Avis } from "./Avis";
import { CommanderFormule } from "./Commander";
import { DansPlein } from "./commun";
import { Comptabilite } from "./Comptabilite";
import "./complements.css";
import { FormuleFiche } from "./FormuleFiche";
import { Formules } from "./Formules";

/** Les écrans de ce lot : formules, comptabilité, avis, abonnement. Son menu et ses routes ; rien d'autre à brancher ailleurs. */
export const lot: Lot = {
  menu: [
    { vers: "/formules", app: "carte", nom: "Formules", icone: UtensilsCrossed, section: "Feedy Salle" },
    { vers: "/comptabilite", app: "comptabilite", nom: "Comptabilité", icone: BookCheck, section: "Caisse" },
    { vers: "/avis", app: "avis", nom: "Avis", icone: MessageSquareText, section: "Fidélisation" },
    { vers: "/abonnement", nom: "Abonnement", icone: CreditCard, section: "Réglages" },
  ],
  routes: [
    { chemin: "/formules", element: <Formules /> },
    { chemin: "/formules/nouvelle", element: <FormuleFiche /> },
    { chemin: "/formules/:formuleId", element: <FormuleFiche /> },
    { chemin: "/comptabilite", element: <Comptabilite /> },
    { chemin: "/avis", element: <Avis /> },
    { chemin: "/abonnement", element: <Abonnement /> },
  ],
  // La prise de commande d'une formule prend tout l'écran, comme la commande et l'addition.
  plein: [{ chemin: "/commandes/:commandeId/formules/*", element: <DansPlein><CommanderFormule /></DansPlein> }],
};
