/**
 * La TVA, réglée par le pays (pack pays, A53). Les taux sont en millièmes : 120 = 12 %, 55 = 5,5 %.
 * ATTENTION : ces taux sont écrits de bonne foi et doivent être validés par un comptable de chaque pays avant tout usage réel.
 */
import { centimes, type Centimes } from "./argent.js";

export type FamilleTva = "plat" | "boisson" | "alcool";
export type Lieu = "sur-place" | "emporter" | "livraison";

const TAUX: Record<string, Record<FamilleTva, Record<Lieu, number>>> = {
  BE: {
    plat: { "sur-place": 120, emporter: 60, livraison: 60 },
    boisson: { "sur-place": 210, emporter: 60, livraison: 60 },
    alcool: { "sur-place": 210, emporter: 210, livraison: 210 },
  },
  FR: {
    plat: { "sur-place": 100, emporter: 100, livraison: 100 },
    boisson: { "sur-place": 100, emporter: 55, livraison: 55 },
    alcool: { "sur-place": 200, emporter: 200, livraison: 200 },
  },
};

export function tauxTva(pays: string, famille: FamilleTva, lieu: Lieu): number {
  const t = TAUX[pays.toUpperCase()]?.[famille]?.[lieu];
  if (t === undefined) throw new Error(`Pas de taux de TVA pour ${pays}, ${famille}, ${lieu}.`);
  return t;
}

/** La TVA comprise dans un montant toutes taxes comprises, arrondie au centime. */
export function tvaComprise(ttc: Centimes, tauxMilliemes: number): Centimes {
  return centimes(Math.round((centimes(ttc) * tauxMilliemes) / (1000 + tauxMilliemes)));
}

/** « 12 % », « 5,5 % ». */
export const ecrireTaux = (milliemes: number) => `${(milliemes / 10).toString().replace(".", ",")} %`;

/**
 * Répartit un montant entre plusieurs lignes, au prorata de leur poids, sans perdre un centime :
 * la somme des parts fait exactement le montant. Sert à répartir une remise sur les taux de TVA.
 */
export function repartir(montant: Centimes, poids: number[]): Centimes[] {
  const total = poids.reduce((a, b) => a + b, 0);
  if (total <= 0) return poids.map(() => 0);
  const brut = poids.map((p) => (montant * p) / total);
  const parts = brut.map(Math.floor);
  let reste = montant - parts.reduce((a, b) => a + b, 0);
  // les centimes restants vont aux plus grosses décimales
  const ordre = brut.map((b, i) => [b - Math.floor(b), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; reste > 0; k++, reste--) parts[ordre[k % ordre.length]![1]]! += 1;
  return parts;
}
