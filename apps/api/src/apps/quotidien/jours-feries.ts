/**
 * Les jours fériés de la Belgique et de la France. Des données, pas une règle : les jours fixes et ceux qui suivent la date de Pâques.
 * À VÉRIFIER : liste à confronter aux textes officiels de chaque pays avant de s'y fier pour autre chose qu'une prévision (jours de pont, fêtes régionales et jours fériés locaux ne sont pas là).
 */
export const JOURS_FERIES_A_VERIFIER = "Jours fériés nationaux de la Belgique et de la France, à vérifier : les fêtes régionales ou locales et les ponts n'y sont pas.";

interface Regle { nom: string; fixe?: string; apresPaques?: number }
const COMMUNS: Regle[] = [
  { nom: "Jour de l'An", fixe: "01-01" }, { nom: "Lundi de Pâques", apresPaques: 1 }, { nom: "Fête du Travail", fixe: "05-01" }, { nom: "Ascension", apresPaques: 39 },
  { nom: "Lundi de Pentecôte", apresPaques: 50 }, { nom: "Assomption", fixe: "08-15" }, { nom: "Toussaint", fixe: "11-01" }, { nom: "Armistice", fixe: "11-11" }, { nom: "Noël", fixe: "12-25" },
];
const REGLES: Record<string, Regle[]> = {
  BE: [...COMMUNS, { nom: "Fête nationale", fixe: "07-21" }],
  FR: [...COMMUNS, { nom: "Victoire 1945", fixe: "05-08" }, { nom: "Fête nationale", fixe: "07-14" }],
};

/** Le dimanche de Pâques (calendrier grégorien, méthode de Meeus/Jones/Butcher), en « 2026-04-05 ». */
export function paques(annee: number): string {
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${annee}-${String(mois).padStart(2, "0")}-${String(jour).padStart(2, "0")}`;
}
const plus = (jour: string, n: number): string => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Les jours fériés d'une année, du plus tôt au plus tard. Un pays qu'on ne connaît pas n'a aucun jour férié : la liste est vide, et la prévision n'en tient pas compte. */
export function joursFeries(pays: string, annee: number): { jour: string; nom: string }[] {
  const regles = REGLES[pays.toUpperCase()] ?? [], p = paques(annee);
  return regles.map((r) => ({ jour: r.fixe ? `${annee}-${r.fixe}` : plus(p, r.apresPaques!), nom: r.nom })).sort((x, y) => x.jour.localeCompare(y.jour));
}
/** Les jours fériés entre deux dates (bornes comprises), par jour. */
export function feriesEntre(pays: string, du: string, au: string): Map<string, string> {
  const m = new Map<string, string>();
  for (let a = Number(du.slice(0, 4)); a <= Number(au.slice(0, 4)); a++) for (const f of joursFeries(pays, a)) if (f.jour >= du && f.jour <= au) m.set(f.jour, f.nom);
  return m;
}
export const paysConnu = (pays: string): boolean => pays.toUpperCase() in REGLES;
