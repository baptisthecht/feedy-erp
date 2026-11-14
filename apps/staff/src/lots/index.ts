/** Tous les lots d'écrans après la phase 1. Chaque lot vit dans son dossier et ne touche à aucun fichier commun. */
import { lot as accueil } from "./accueil";
import { lot as caisse } from "./caisse";
import { lot as complements } from "./complements";
import { lot as equipe } from "./equipe";
import { lot as fidelisation } from "./fidelisation";
import { lot as gestion } from "./gestion";
import { lot as metiers } from "./metiers";
import { lot as quotidien } from "./quotidien";
import { lot as reseau } from "./reseau";
import { lot as stocks } from "./stocks";
import type { Lot } from "./types";
import { lot as vente } from "./vente";

export const LOTS: Lot[] = [vente, caisse, accueil, fidelisation, stocks, quotidien, equipe, gestion, reseau, metiers, complements];
