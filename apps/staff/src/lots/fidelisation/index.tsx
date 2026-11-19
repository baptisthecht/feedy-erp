import { CalendarHeart, Heart, Megaphone, PartyPopper } from "lucide-react";
import type { Lot } from "../types";
import { CampagneFiche, CampagneNouvelle } from "./CampagneFiche";
import { Campagnes } from "./Campagnes";
import { EvenementFiche } from "./EvenementFiche";
import { Evenements } from "./Evenements";
import { Fidelite } from "./Fidelite";
import "./fidelisation.css";
import { SoireeFiche } from "./SoireeFiche";
import { Entree, Soirees } from "./Soirees";

/** Les écrans de ce lot : fidélité, campagnes, soirées à billets, événements privés et devis. Son menu et ses routes ; rien d'autre à brancher ailleurs. */
export const lot: Lot = {
  menu: [
    { vers: "/fidelite", app: "fidelite", nom: "Fidélité", icone: Heart, section: "Fidélisation" },
    { vers: "/campagnes", app: "campagnes", nom: "Campagnes", icone: Megaphone, section: "Fidélisation" },
    { vers: "/soirees", app: "soirees", nom: "Soirées", icone: PartyPopper, section: "Réservations" },
    { vers: "/evenements", app: "evenements", nom: "Événements", icone: CalendarHeart, section: "Réservations" },
  ],
  routes: [
    { chemin: "/fidelite", element: <Fidelite /> },
    { chemin: "/fidelite/clients/:ficheId", element: <Fidelite /> },
    { chemin: "/campagnes", element: <Campagnes /> },
    { chemin: "/campagnes/nouvelle", element: <CampagneNouvelle /> },
    { chemin: "/campagnes/:campagneId", element: <CampagneFiche /> },
    { chemin: "/soirees", element: <Soirees /> },
    { chemin: "/soirees/entree", element: <Entree /> },
    { chemin: "/soirees/:soireeId", element: <SoireeFiche /> },
    { chemin: "/evenements", element: <Evenements /> },
    { chemin: "/evenements/:evenementId", element: <EvenementFiche /> },
  ],
};
