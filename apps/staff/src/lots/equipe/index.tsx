import { CalendarDays, Clock, ListChecks, Megaphone, Users } from "lucide-react";
import type { Lot } from "../types";
import { Annonces } from "./Annonces";
import { Equipe } from "./Equipe";
import { EquipeFiche } from "./EquipeFiche";
import { Planning } from "./Planning";
import { Pointage } from "./Pointage";
import { PointageTablette } from "./PointageTablette";
import { Taches } from "./Taches";
import "./equipe.css";

/** Les écrans de la famille Équipe : son menu et ses routes. Rien d'autre à brancher ailleurs.
    Chaque écran montre au gérant ce qu'il organise, et à un employé ce qui le concerne : c'est le serveur qui décide de ce que chacun reçoit. */
export const lot: Lot = {
  menu: [
    { vers: "/planning", app: "planning", nom: "Planning", icone: CalendarDays, section: "Équipe" },
    { vers: "/pointage", app: "pointage", nom: "Pointage", icone: Clock, section: "Équipe" },
    { vers: "/taches", app: "taches", nom: "Tâches et consignes", court: "Tâches", icone: ListChecks, section: "Équipe" },
    { vers: "/annonces", app: "annonces", nom: "Annonces", icone: Megaphone, section: "Équipe" },
    { vers: "/equipe", app: "equipe", nom: "Équipe", icone: Users, section: "Feedy Salle" },
  ],
  routes: [
    { chemin: "/planning", element: <Planning /> },
    { chemin: "/pointage", element: <Pointage /> },
    { chemin: "/taches", element: <Taches /> },
    { chemin: "/annonces", element: <Annonces /> },
    { chemin: "/equipe", element: <Equipe /> },
    { chemin: "/equipe/nouveau", element: <EquipeFiche /> },
    { chemin: "/equipe/:ficheId", element: <EquipeFiche /> },
  ],
  /** La tablette du restaurant, pour pointer avec son code : tout l'écran, sans menu. */
  plein: [{ chemin: "/pointage/tablette", element: <PointageTablette /> }],
};
