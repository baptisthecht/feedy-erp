import { BookOpenText, Package, Truck } from "lucide-react";
import type { Lot } from "../types";
import "./stocks.css";
import { AchatsACommander, AchatsCommandes } from "./AchatsCommandes";
import { CommandeFiche, CommandeNouvelle } from "./Commande";
import { FichePlat } from "./FichePlat";
import { FichesIngredients } from "./FichesIngredients";
import { FichesListe } from "./FichesListe";
import { FournisseurFiche, FournisseursListe } from "./Fournisseurs";
import { Inventaire, InventaireEcarts } from "./Inventaire";
import { StocksLieux, StocksMouvements } from "./StocksAutres";
import { StocksEtat } from "./StocksEtat";

/** Les écrans de ce lot : Fiches techniques, Stocks et Achats. Rien d'autre à brancher ailleurs. */
export const lot: Lot = {
  menu: [
    { vers: "/fiches", app: "fiches-techniques", nom: "Fiches techniques", icone: BookOpenText, section: "Cuisine", court: "Fiches" },
    { vers: "/stocks", app: "stocks", nom: "Stocks", icone: Package, section: "Cuisine" },
    { vers: "/achats", app: "achats", nom: "Achats", icone: Truck, section: "Cuisine" },
  ],
  routes: [
    { chemin: "/fiches", element: <FichesListe /> },
    { chemin: "/fiches/ingredients", element: <FichesIngredients /> },
    { chemin: "/fiches/:platId", element: <FichePlat /> },
    { chemin: "/stocks", element: <StocksEtat /> },
    { chemin: "/stocks/mouvements", element: <StocksMouvements /> },
    { chemin: "/stocks/lieux", element: <StocksLieux /> },
    { chemin: "/stocks/inventaire", element: <Inventaire /> },
    { chemin: "/stocks/inventaire/:inventaireId", element: <InventaireEcarts /> },
    { chemin: "/achats", element: <AchatsCommandes /> },
    { chemin: "/achats/a-commander", element: <AchatsACommander /> },
    { chemin: "/achats/fournisseurs", element: <FournisseursListe /> },
    { chemin: "/achats/fournisseurs/:fournisseurId", element: <FournisseurFiche /> },
    { chemin: "/achats/commandes/nouvelle", element: <CommandeNouvelle /> },
    { chemin: "/achats/commandes/livraison", element: <CommandeNouvelle livraison /> },
    { chemin: "/achats/commandes/:commandeId", element: <CommandeFiche /> },
  ],
};
