import { ChartNoAxesColumn, FileText, ListChecks, Newspaper, ShieldCheck } from "lucide-react";
import type { Lot } from "../types";
import { Additions } from "./Additions";
import { Analyse } from "./Analyse";
import { Brief } from "./Brief";
import { Chiffres } from "./Chiffres";
import { ChiffresJour } from "./ChiffresJour";
import { Controle } from "./Controle";
import { FactureFiche, Factures } from "./Factures";
import "./gestion.css";

/** Les écrans de gestion : Chiffres, Contrôle, Analyse de la carte, Brief du jour, Factures. Rien d'autre à brancher ailleurs. */
export const lot: Lot = {
  menu: [
    { vers: "/chiffres", nom: "Chiffres", icone: ChartNoAxesColumn, section: "Gestion" },
    { vers: "/controle", nom: "Contrôle", icone: ShieldCheck, section: "Gestion" },
    { vers: "/analyse-de-la-carte", nom: "Analyse de la carte", icone: ListChecks, section: "Gestion" },
    { vers: "/brief", nom: "Brief du jour", icone: Newspaper, section: "Gestion" },
    { vers: "/factures", nom: "Factures", icone: FileText, section: "Gestion" },
  ],
  routes: [
    { chemin: "/chiffres", element: <Chiffres /> },
    { chemin: "/chiffres/jour", element: <ChiffresJour /> },
    { chemin: "/chiffres/additions", element: <Additions /> },
    { chemin: "/controle", element: <Controle /> },
    { chemin: "/analyse-de-la-carte", element: <Analyse /> },
    { chemin: "/brief", element: <Brief /> },
    { chemin: "/factures", element: <Factures /> },
    { chemin: "/factures/:factureId", element: <FactureFiche /> },
  ],
};
