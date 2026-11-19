import { BedDouble, Bike, Globe, TabletSmartphone, Truck } from "lucide-react";
import type { Lot } from "../types";
import { Bornes } from "./Bornes";
import { DansPlein } from "./commun";
import { Hotels } from "./Hotels";
import { Livraison } from "./Livraison";
import { LivreurVue } from "./LivreurVue";
import "./metiers.css";
import { Site } from "./Site";

/** Les écrans de ce lot : livraison, bornes de commande, hôtel, site du restaurant. Son menu et ses routes ; rien d'autre à brancher ailleurs. */
export const lot: Lot = {
  menu: [
    { vers: "/livraison", app: "livraison", nom: "Livraison", icone: Truck, section: "Vente à emporter" },
    { vers: "/livraison/mes-courses", app: "livraison", nom: "Mes courses", icone: Bike, section: "Vente à emporter" },
    { vers: "/bornes", app: "borne", nom: "Bornes de commande", court: "Bornes", icone: TabletSmartphone, section: "Vente à emporter" },
    { vers: "/hotel", app: "hotels", nom: "Hôtel", icone: BedDouble, section: "QR à table" },
    { vers: "/site", app: "site", nom: "Site du restaurant", court: "Site", icone: Globe, section: "Réseau" },
  ],
  routes: [
    { chemin: "/livraison", element: <Livraison /> },
    { chemin: "/bornes", element: <Bornes /> },
    { chemin: "/hotel", element: <Hotels /> },
    { chemin: "/site", element: <Site /> },
  ],
  // La vue du livreur est faite pour le téléphone : tout l'écran, sans menu.
  plein: [{ chemin: "/livraison/mes-courses/*", element: <DansPlein><LivreurVue /></DansPlein> }],
};
