import { BookUser, CalendarDays, Hourglass } from "lucide-react";
import type { Lot } from "../types";
import "./accueil.css";
import { ClientFiche } from "./ClientFiche";
import { Clients } from "./Clients";
import { FileAttente } from "./FileAttente";
import { ReglagesReservations } from "./ReglagesReservations";
import { Reservations } from "./Reservations";

/** Les écrans de ce lot : son menu et ses routes. Rien d'autre à brancher ailleurs. */
export const lot: Lot = {
  menu: [
    { vers: "/reservations", app: "reservations", nom: "Réservations", icone: CalendarDays, section: "Réservations" },
    { vers: "/file-d-attente", app: "file-d-attente", nom: "File d’attente", icone: Hourglass, court: "File", section: "Réservations" },
    { vers: "/clients", app: "clients", nom: "Clients", icone: BookUser, section: "Feedy Salle" },
  ],
  routes: [
    { chemin: "/reservations", element: <Reservations /> },
    { chemin: "/reservations/reglages", element: <ReglagesReservations /> },
    { chemin: "/file-d-attente", element: <FileAttente /> },
    { chemin: "/clients", element: <Clients /> },
    { chemin: "/clients/:ficheId", element: <ClientFiche /> },
  ],
};
