/** Ce que chaque app déclare. C'est la seule façon pour une app d'exister dans Feedy (exigence G-04). */
export interface Droit {
  /** Par exemple « addition.remise ». Toujours préfixé par la clé de l'app. */
  cle: string;
  /** Une phrase, telle qu'elle s'affiche dans l'écran des droits. */
  libelle: string;
}

export interface Manifeste {
  /** Identifiant stable, en minuscules : « carte », « prise-de-commande ». */
  cle: string;
  /** Nom affiché : « Carte ». */
  nom: string;
  /** Numéro dans le cahier des charges : « A24 ». */
  numero: string;
  phase: 1 | 2 | 3;
  /** Vrai pour les apps du socle, qu'on ne peut pas couper (Établissements, Utilisateurs et droits, Packs pays). */
  toujoursActive?: boolean;
  /** Clés des apps dont celle-ci a besoin. */
  besoinDe: string[];
  droits: Droit[];
  /** Types d'événements que l'app publie, par exemple « carte.ingredient.rupture ». */
  publie: string[];
  /** Types d'événements que l'app écoute. */
  ecoute: string[];
}

export type RoleCle = "gerant" | "responsable" | "serveur" | "cuisine" | "comptable";
