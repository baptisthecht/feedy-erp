/**
 * Les règles de la Fidélité et des cartes cadeaux (A15), sans base de données : gain, solde avec péremption, réduction d'une récompense, code d'une carte.
 */
import { pourcentage } from "@feedy/core";

export interface ReglesGain { mode: "points" | "tampons"; pointsParEuro: number; tamponsParVisite: number; visiteMinimum: number }
export const REGLES_PAR_DEFAUT: ReglesGain = { mode: "points", pointsParEuro: 1, tamponsParVisite: 1, visiteMinimum: 0 };

/**
 * Ce qu'une addition rapporte (règle A15-R2). « paye » est ce qui a été payé pour l'addition, pourboire exclu : les plats offerts et les remises
 * ne sont pas dans ce montant, donc ne rapportent rien. En points : les points par euro, euros entiers à la baisse. En tampons : un nombre fixe par visite payée.
 */
export function gagner(r: ReglesGain, paye: number): number {
  if (!Number.isSafeInteger(paye) || paye <= 0) return 0;
  if (r.mode === "points") return Math.floor((paye * r.pointsParEuro) / 100);
  return paye >= r.visiteMinimum ? r.tamponsParVisite : 0;
}

/** Ajoute des mois à une date, sans déborder sur le mois suivant (31 janvier + 1 mois = 28 février). */
export function ajouterMois(d: Date, mois: number): Date {
  const o = new Date(d.getTime());
  const jour = o.getUTCDate();
  o.setUTCDate(1);
  o.setUTCMonth(o.getUTCMonth() + mois);
  const dernier = new Date(Date.UTC(o.getUTCFullYear(), o.getUTCMonth() + 1, 0)).getUTCDate();
  o.setUTCDate(Math.min(jour, dernier));
  return o;
}

export interface Ligne { points: number; le: Date }
/**
 * Le solde de points à un instant. Les gains périment après la durée de validité (sans durée, jamais) ;
 * ce qu'on dépense part des plus anciens gains encore valables, comme chez un commerçant qui prend d'abord les plus vieux tampons.
 */
export function solde(mouvements: Ligne[], validiteMois: number | null, maintenant: Date): number {
  const lots: { reste: number; expire: Date | null }[] = [];
  for (const m of [...mouvements].sort((a, b) => a.le.getTime() - b.le.getTime())) {
    if (m.points > 0) { lots.push({ reste: m.points, expire: validiteMois ? ajouterMois(m.le, validiteMois) : null }); continue; }
    let aPrendre = -m.points;
    for (const l of lots) {
      if (aPrendre === 0) break;
      if (l.expire && l.expire <= m.le) continue;
      const pris = Math.min(l.reste, aPrendre);
      l.reste -= pris; aPrendre -= pris;
    }
  }
  return lots.filter((l) => !l.expire || l.expire > maintenant).reduce((a, l) => a + l.reste, 0);
}
/** Les points qui vont périmer, et quand : le prochain jour où le solde baissera sans que le client dépense. */
export function prochainePeremption(mouvements: Ligne[], validiteMois: number | null, maintenant: Date): { points: number; le: Date } | null {
  if (!validiteMois) return null;
  const dates = mouvements.filter((m) => m.points > 0).map((m) => ajouterMois(m.le, validiteMois)).filter((d) => d > maintenant).sort((a, b) => a.getTime() - b.getTime());
  if (!dates.length) return null;
  const avant = solde(mouvements, validiteMois, maintenant), apres = solde(mouvements, validiteMois, new Date(dates[0]!.getTime() + 1));
  return avant > apres ? { points: avant - apres, le: dates[0]! } : null;
}

/** Ce qu'une récompense retire de l'addition : jamais plus que ce qu'il reste à payer. */
export function remiseDe(r: { sorte: "montant" | "pourcent"; valeur: number }, resteDu: number): number {
  const brut = r.sorte === "montant" ? r.valeur : pourcentage(resteDu, r.valeur);
  return Math.max(0, Math.min(brut, resteDu));
}

// ---------- Les cartes cadeaux
/** Pas de 0, O, 1, I, L : un code se lit à voix haute et se recopie. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** Un code de douze caractères, trois groupes de quatre, à partir d'octets aléatoires. Environ 60 bits : impossible à deviner. */
export function codeCarte(octets: Uint8Array): string {
  const c = Array.from(octets.slice(0, 12), (o) => ALPHABET[o % ALPHABET.length]).join("");
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`;
}
/** Un code tapé à la main : majuscules, sans espaces ni tirets. */
export const normaliserCode = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export function formaterCode(brut: string): string { const n = normaliserCode(brut); return n.length === 12 ? `${n.slice(0, 4)}-${n.slice(4, 8)}-${n.slice(8)}` : brut.trim().toUpperCase(); }
/** Le solde d'une carte est la somme de ses mouvements. */
export const soldeCarte = (montants: number[]): number => montants.reduce((a, m) => a + m, 0);
/** Ce qu'une carte peut payer sur une addition : le solde et le reste dû, le plus petit des deux, ou le montant demandé s'il tient dans les deux. */
export function montantUtilisable(solde: number, resteDu: number, demande?: number): { montant: number; refus?: "solde-insuffisant" | "rien-a-payer" } {
  if (resteDu <= 0) return { montant: 0, refus: "rien-a-payer" };
  if (demande === undefined) return { montant: Math.min(solde, resteDu) };
  if (demande > solde) return { montant: 0, refus: "solde-insuffisant" };
  return { montant: Math.min(demande, resteDu) };
}
