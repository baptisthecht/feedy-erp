/** Tous les lots d'écrans de la phase 2. Chaque lot vit dans son dossier et ne touche à aucun fichier commun. */
import { lot as accueil } from "./accueil";
import { lot as complements } from "./complements";
import { lot as equipe } from "./equipe";
import { lot as gestion } from "./gestion";
import { lot as stocks } from "./stocks";
import type { Lot } from "./types";
import { lot as vente } from "./vente";

export const LOTS: Lot[] = [vente, accueil, stocks, equipe, gestion, complements];
