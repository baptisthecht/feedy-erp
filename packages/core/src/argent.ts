/** Tous les montants de Feedy sont des nombres entiers de centimes. Jamais de nombre à virgule pour de l'argent. */
export type Centimes = number;

export function centimes(v: number): Centimes {
  if (!Number.isSafeInteger(v)) throw new Error(`Montant invalide : ${v}. Un montant est un nombre entier de centimes.`);
  return v;
}

/** « 88,50 » ou « 88.5 » devient 8850. Refuse ce qui n'est pas un montant. */
export function lireMontant(texte: string): Centimes {
  const t = texte.trim().replace(/\s|€/g, "").replace(",", ".");
  if (!/^-?\d+(\.\d{1,2})?$/.test(t)) throw new Error(`Montant illisible : « ${texte} ».`);
  const [entier = "0", dec = ""] = t.replace("-", "").split(".");
  const v = Number(entier) * 100 + Number(dec.padEnd(2, "0"));
  return centimes(t.startsWith("-") ? -v : v);
}

/** 8850 devient « 88,50 € ». Espaces insécables, comme le veut la typographie française. */
export function ecrireMontant(c: Centimes, monnaie = "€"): string {
  const signe = c < 0 ? "-" : "";
  const abs = Math.abs(centimes(c));
  const entier = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+$)/g, " ");
  return `${signe}${entier},${(abs % 100).toString().padStart(2, "0")} ${monnaie}`;
}

/**
 * Partage un total en parts égales. La somme des parts fait toujours exactement le total :
 * l'écart d'arrondi va sur la dernière part (règle A04-R2 du cahier des charges).
 */
export function partagerEnPartsEgales(total: Centimes, parts: number): Centimes[] {
  centimes(total);
  if (!Number.isInteger(parts) || parts < 1) throw new Error("Il faut au moins une part.");
  if (total < 0) throw new Error("On ne partage pas un montant négatif.");
  const base = Math.floor(total / parts);
  const resultat = Array.from({ length: parts }, () => base);
  resultat[parts - 1] = total - base * (parts - 1);
  return resultat;
}

/** Un pourcentage d'un montant, arrondi au centime le plus proche (0,5 centime arrondi vers le haut). */
export function pourcentage(montant: Centimes, pourcent: number): Centimes {
  return centimes(Math.round((centimes(montant) * pourcent) / 100));
}
