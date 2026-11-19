import { ListChecks, Recycle, ThermometerSnowflake, TrendingUp, Wallet } from "lucide-react";
import type { Lot } from "../types";
import { Depenses } from "./Depenses";
import { Gaspillage } from "./Gaspillage";
import { Hygiene } from "./Hygiene";
import { MiseEnPlace } from "./MiseEnPlace";
import { MiseEnPlaceReglages } from "./MiseEnPlaceReglages";
import { Previsions } from "./Previsions";
import "./quotidien.css";

/** Les écrans de ce lot : mise en place, hygiène, anti-gaspillage, dépenses, prévisions. Son menu et ses routes ; rien d'autre à brancher ailleurs. */
export const lot: Lot = {
  menu: [
    { vers: "/mise-en-place", app: "mise-en-place", nom: "Mise en place", icone: ListChecks, section: "Cuisine" },
    { vers: "/hygiene", app: "hygiene", nom: "Hygiène", icone: ThermometerSnowflake, section: "Cuisine" },
    { vers: "/anti-gaspillage", app: "anti-gaspillage", nom: "Anti-gaspillage", icone: Recycle, section: "Cuisine", court: "Gaspillage" },
    { vers: "/depenses", app: "depenses", nom: "Dépenses", icone: Wallet, section: "Pilotage" },
    { vers: "/previsions", app: "previsions", nom: "Prévisions", icone: TrendingUp, section: "Pilotage" },
  ],
  routes: [
    { chemin: "/mise-en-place", element: <MiseEnPlace /> },
    { chemin: "/mise-en-place/reglages", element: <MiseEnPlaceReglages /> },
    { chemin: "/hygiene", element: <Hygiene /> },
    { chemin: "/anti-gaspillage", element: <Gaspillage /> },
    { chemin: "/depenses", element: <Depenses /> },
    { chemin: "/previsions", element: <Previsions /> },
  ],
};
