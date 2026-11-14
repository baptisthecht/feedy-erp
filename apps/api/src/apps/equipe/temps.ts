/** Les jours et les heures dans le fuseau du restaurant. Aucune base de données ici. */

const formats = new Map<string, Intl.DateTimeFormat>();
function parties(d: Date, fuseau: string): Record<string, number> {
  let f = formats.get(fuseau);
  if (!f) formats.set(fuseau, f = new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  return Object.fromEntries(f.formatToParts(d).filter((p) => p.type !== "literal").map((p) => [p.type, Number(p.value)]));
}
const deux = (n: number) => String(n).padStart(2, "0");

/** Le jour au restaurant : « 2026-11-14 ». */
export function jourLocal(d: Date, fuseau: string): string {
  const p = parties(d, fuseau);
  return `${p.year}-${deux(p.month!)}-${deux(p.day!)}`;
}
/** L'heure au restaurant : « 18:30 ». */
export function heureLocale(d: Date, fuseau: string): string {
  const p = parties(d, fuseau);
  return `${deux(p.hour!)}:${deux(p.minute!)}`;
}
/** L'instant qui correspond à ce jour et à cette heure au restaurant. */
export function instant(jour: string, heure: string, fuseau: string): Date {
  const [a, m, j] = jour.split("-").map(Number), [h, mi] = heure.split(":").map(Number);
  const vise = Date.UTC(a!, m! - 1, j!, h!, mi!);
  let t = vise;
  // deux passes : la seconde rattrape un changement d'heure
  for (let i = 0; i < 2; i++) {
    const p = parties(new Date(t), fuseau);
    t += vise - Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
  }
  return new Date(t);
}
export function ajouterJours(jour: string, n: number): string {
  const [a, m, j] = jour.split("-").map(Number);
  return new Date(Date.UTC(a!, m! - 1, j! + n)).toISOString().slice(0, 10);
}
/** 1 = lundi … 7 = dimanche. */
export function jourSemaine(jour: string): number {
  const [a, m, j] = jour.split("-").map(Number);
  return new Date(Date.UTC(a!, m! - 1, j!)).getUTCDay() || 7;
}
/** Le lundi de la semaine de ce jour. */
export const lundiDe = (jour: string): string => ajouterJours(jour, 1 - jourSemaine(jour));
export const estJour = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
export const estHeure = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
/** Le nombre de jours de a à b. */
export const joursEntre = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
/** « 7 h 30 », « 45 min ». */
export function ecrireDuree(minutes: number): string {
  const h = Math.floor(Math.abs(minutes) / 60), m = Math.abs(minutes) % 60;
  return `${minutes < 0 ? "-" : ""}${h ? `${h} h${m ? ` ${deux(m)}` : ""}` : `${m} min`}`;
}
/** « lundi 16 novembre ». */
export function ecrireJour(jour: string): string {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${jour}T00:00:00Z`));
}
