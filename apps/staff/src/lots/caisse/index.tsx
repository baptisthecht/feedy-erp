import { Banknote, CalendarCheck, Receipt, Settings2 } from "lucide-react";
import type { Lot } from "../types";
import { Cadre } from "./Cadre";
import { Caisse } from "./Caisse";
import "./caisse.css";
import { Clotures } from "./Clotures";
import { ReglagesCaisse } from "./Reglages";
import { TicketFiche, Tickets } from "./Tickets";
import { Vente } from "./Vente";

/** Les écrans de la Caisse (A05) : la session, l'encaissement au comptoir, les tickets, les clôtures et l'export, les réglages. */
export const lot: Lot = {
  menu: [
    { vers: "/caisse", nom: "Caisse", icone: Banknote, section: "Salle" },
    { vers: "/caisse/tickets", nom: "Tickets", icone: Receipt, section: "Gestion" },
    { vers: "/caisse/clotures", nom: "Clôtures", icone: CalendarCheck, section: "Gestion" },
    { vers: "/caisse/reglages", nom: "Réglages de la caisse", icone: Settings2, section: "Réglages", court: "Caisse" },
  ],
  routes: [
    { chemin: "/caisse", element: <Caisse /> },
    { chemin: "/caisse/tickets", element: <Tickets /> },
    { chemin: "/caisse/tickets/:ticketId", element: <TicketFiche /> },
    { chemin: "/caisse/clotures", element: <Clotures /> },
    { chemin: "/caisse/reglages", element: <ReglagesCaisse /> },
  ],
  // L'encaissement prend tout l'écran, en « confort » : on touche l'écran du doigt.
  plein: [{ chemin: "/caisse/vente", element: <Cadre><Vente /></Cadre> }],
};
