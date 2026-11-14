/**
 * Les seuils d'hygiène par défaut, par pays (règle A22-R2). Des données, pas du code.
 * À FAIRE VALIDER : ces valeurs sont des repères courants, pas un avis juridique. Chaque restaurant les règle ensuite appareil par appareil,
 * et la liste officielle (AFSCA en Belgique, DGAL en France, et le guide de bonnes pratiques de la profession) fait foi.
 */
export const SEUILS_A_FAIRE_VALIDER = "Seuils par défaut à faire valider avec l'autorité de contrôle de votre pays (AFSCA, DGAL) ou votre guide de bonnes pratiques : ce sont des repères, réglez chaque appareil selon vos obligations.";

export interface SeuilsPays {
  /** Degrés Celsius. */
  frigo: { min: number; max: number };
  congelateur: { min: number; max: number };
  /** Le maximum de composés polaires de l'huile de friture, en pourcents. */
  friteuse: { max: number };
  /** Du chaud au froid : la température de départ à partir de laquelle on compte, celle à atteindre, et le temps permis. */
  refroidissement: { depart: number; arrivee: number; minutesMax: number };
  /** La remise en température : la température à atteindre et le temps permis. */
  remiseEnTemperature: { atteindre: number; minutesMax: number };
  /** Les heures proposées pour les relevés d'un appareil neuf. */
  heuresDeReleve: string[];
}
const COMMUN = {
  congelateur: { min: -30, max: -18 }, friteuse: { max: 25 }, refroidissement: { depart: 63, arrivee: 10, minutesMax: 120 },
  remiseEnTemperature: { atteindre: 63, minutesMax: 60 }, heuresDeReleve: ["09:00", "17:00"],
};
export const SEUILS: Record<string, SeuilsPays> = {
  BE: { ...COMMUN, frigo: { min: 0, max: 7 } },
  FR: { ...COMMUN, frigo: { min: 0, max: 4 } },
};
/** Les seuils du pays, ou ceux de la France quand le pays n'est pas connu (avec `connu: false` pour le dire). */
export function seuilsDe(pays: string): SeuilsPays & { pays: string; connu: boolean; avertissement: string } {
  const p = pays.toUpperCase(), s = SEUILS[p];
  return { ...(s ?? SEUILS.FR!), pays: p, connu: !!s, avertissement: SEUILS_A_FAIRE_VALIDER };
}
