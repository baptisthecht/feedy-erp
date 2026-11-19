import { Bike, Cable, Store, Wallet, Building2 } from "lucide-react";
import type { Lot } from "../types";
import { Connexions } from "./Connexions";
import { Groupe } from "./Groupe";
import { MarqueFiche } from "./MarqueFiche";
import { Marques } from "./Marques";
import { Paie } from "./Paie";
import { PlateformeCarte } from "./PlateformeCarte";
import { Plateformes } from "./Plateformes";
import "./reseau.css";

/** Les écrans de ce lot : paie, groupe, connexions, plateformes de livraison, marques virtuelles. */
export const lot: Lot = {
  menu: [
    { vers: "/paie", nom: "Paie", icone: Wallet, section: "Équipe" },
    { vers: "/groupe", nom: "Groupe", icone: Building2, section: "Réseau" },
    { vers: "/plateformes", nom: "Plateformes de livraison", court: "Plateformes", icone: Bike, section: "Vente à emporter" },
    { vers: "/marques", nom: "Marques virtuelles", court: "Marques", icone: Store, section: "Vente à emporter" },
    { vers: "/connexions", nom: "Connexions", icone: Cable, section: "Réseau" },
  ],
  routes: [
    { chemin: "/paie", element: <Paie /> },
    { chemin: "/groupe", element: <Groupe /> },
    { chemin: "/plateformes", element: <Plateformes /> },
    { chemin: "/plateformes/:plateformeId/carte", element: <PlateformeCarte /> },
    { chemin: "/marques", element: <Marques /> },
    { chemin: "/marques/nouvelle", element: <MarqueFiche /> },
    { chemin: "/marques/:marqueId", element: <MarqueFiche /> },
    { chemin: "/connexions", element: <Connexions /> },
  ],
};
