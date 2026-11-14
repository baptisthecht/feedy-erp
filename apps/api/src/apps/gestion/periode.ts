/** Les jours, les heures et les services, dans le fuseau de l'établissement. Aucune base de données ici. */
import type { Horaires } from "@feedy/core";

/** Une période en jours entiers du restaurant, bornes comprises : « 2026-11-14 ». */
export interface Periode { du: string; au: string }
/** Un instant vu depuis le restaurant. Jour de la semaine : 1 = lundi, 7 = dimanche. */
export interface Moment { date: string; heure: number; hhmm: string; jour: number }
export type NomService = "midi" | "soir";

const DATE = /^\d{4}-\d{2}-\d{2}$/, MS_JOUR = 86_400_000;
const formats = new Map<string, Intl.DateTimeFormat>();
const utc = (date: string) => new Date(`${date}T12:00:00Z`);

export function momentLocal(d: Date, fuseau: string): Moment {
  let f = formats.get(fuseau);
  if (!f) formats.set(fuseau, f = new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
  const p = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value])) as Record<string, string>;
  const date = `${p.year}-${p.month}-${p.day}`;
  return { date, heure: Number(p.hour), hhmm: `${p.hour}:${p.minute}`, jour: jourDeLaSemaine(date) };
}
export const jourDeLaSemaine = (date: string): number => utc(date).getUTCDay() || 7;
export const ajouterJours = (date: string, n: number): string => new Date(utc(date).getTime() + n * MS_JOUR).toISOString().slice(0, 10);
export const nombreDeJours = (p: Periode): number => Math.round((utc(p.au).getTime() - utc(p.du).getTime()) / MS_JOUR) + 1;
export const joursDe = (p: Periode): string[] => Array.from({ length: nombreDeJours(p) }, (_, i) => ajouterJours(p.du, i));
const NOMS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"], MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const nomDuJour = (date: string): string => NOMS[jourDeLaSemaine(date) - 1]!;
/** « samedi 14 novembre ». */
export const ecrireJour = (date: string): string => `${nomDuJour(date)} ${Number(date.slice(8)) === 1 ? "1er" : Number(date.slice(8))} ${MOIS[Number(date.slice(5, 7)) - 1]}`;

/** Dit ce qui ne va pas dans une période demandée, ou rien si elle est bonne. */
export function verifierPeriode(p: Periode): string | null {
  for (const d of [p.du, p.au]) if (!DATE.test(d) || Number.isNaN(utc(d).getTime()) || utc(d).toISOString().slice(0, 10) !== d) return "Indiquez les dates sous la forme 2026-11-14.";
  if (p.du > p.au) return "La période doit finir après avoir commencé : échangez les deux dates.";
  if (nombreDeJours(p) > 400) return "Cette période est trop longue. Choisissez treize mois au plus.";
  return null;
}

/**
 * La période à laquelle on compare. « precedente » : la même durée, juste avant. « semaine » : sept jours plus tôt.
 * « annee » : 364 jours plus tôt, pour tomber sur les mêmes jours de la semaine (un samedi se compare à un samedi).
 */
export function periodeDeComparaison(p: Periode, mode: "precedente" | "semaine" | "annee"): Periode {
  const recul = mode === "precedente" ? nombreDeJours(p) : mode === "semaine" ? 7 : 364;
  return { du: ajouterJours(p.du, -recul), au: ajouterJours(p.au, -recul) };
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/**
 * Le service d'un instant : midi ou soir. Avec des horaires saisis, c'est le service le plus proche ce jour-là, « midi » s'il commence avant la coupure.
 * Sans horaires, la coupure seule décide (16:00 par défaut). Avant 5 heures du matin, on est encore dans le service du soir.
 */
export function serviceDe(m: Moment, horaires?: Horaires, coupure = "16:00"): NomService {
  if (m.hhmm < "05:00") return "soir";
  const services = horaires?.[String(m.jour)] ?? [];
  if (!services.length) return m.hhmm < coupure ? "midi" : "soir";
  const t = minutes(m.hhmm), ecart = ([de, a]: [string, string]) => (t < minutes(de) ? minutes(de) - t : t > minutes(a) ? t - minutes(a) : 0);
  const proche = services.reduce((a, b) => (ecart(b) < ecart(a) ? b : a));
  return proche[0] < coupure ? "midi" : "soir";
}
