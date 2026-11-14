/** Petits outils de texte. Typographie française : espaces insécables devant « : ; ? » et dans les guillemets. */
import { ecrireMontant } from "@/lib/core";

export const NB = " ";

/** « Le Comptoir des Halles » devient « CH » : les initiales des mots qui comptent. */
export function initiales(nom: string): string {
  const mots = nom.split(/[\s'’-]+/).filter((m) => m.length > 2 || /^[A-ZÀ-Ý]/.test(m));
  const forts = mots.filter((m) => /^[A-ZÀ-Ý0-9]/.test(m) && !/^(Le|La|Les|Chez|Au|Aux|Du|Des|De)$/.test(m));
  const choisis = (forts.length ? forts : mots).slice(0, 2);
  return choisis.map((m) => m.charAt(0).toUpperCase()).join("") || "?";
}
/** Pour chercher sans se soucier des accents ni des majuscules. */
export const simplifier = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/gi, "oe").toLowerCase();

/** Le pastel d'une personne : toujours le même pour le même prénom. */
export function pastelDe(nom: string): number {
  let h = 0;
  for (const c of nom) h = (h * 31 + c.codePointAt(0)!) % 997;
  return [2, 5, 7, 4, 1, 8, 6, 3][h % 8]!;
}
const SYMBOLES: Record<string, string> = { EUR: "€", CHF: "CHF", GBP: "£", USD: "$", CAD: "$" };
/** 8850 devient « 88,50 € », dans la monnaie du restaurant. */
export const montant = (c: number, monnaie: string) => ecrireMontant(c, SYMBOLES[monnaie] ?? monnaie);
/** « 13 h 02 » */
export function heure(d: Date): string {
  return `${d.getHours()}${NB}h${NB}${String(d.getMinutes()).padStart(2, "0")}`;
}
/** Chaque langue écrite dans sa propre langue, pour que quelqu'un qui ne lit pas le français la reconnaisse. */
const LANGUES: Record<string, string> = { fr: "Français", en: "English", nl: "Nederlands", de: "Deutsch", es: "Español", it: "Italiano", pt: "Português" };
export const nomLangue = (code: string) => LANGUES[code] ?? code.toUpperCase();
/** Le nom du témoin qui garde la langue choisie : le serveur le lit pour rendre la carte dans la bonne langue dès le premier affichage. */
export const TEMOIN_LANGUE = "feedy_langue";
/** L'adresse d'une photo : un fichier servi par l'API (/fichiers/<id>) passe par /api, les autres sont servies telles quelles. */
export const adressePhoto = (photo: string) => (photo.startsWith("/fichiers/") ? `/api${photo}` : photo);
/** « 3 plats », « 1 plat » */
export const compter = (n: number, un: string, plusieurs = `${un}s`) => `${n}${NB}${n > 1 ? plusieurs : un}`;
/** « Burrata, tartare et curry » */
export function enumerer(mots: string[]): string {
  return mots.length <= 1 ? (mots[0] ?? "") : `${mots.slice(0, -1).join(", ")} et ${mots[mots.length - 1]}`;
}

// ---------- Dates et heures à la française, pour les réservations et la commande en ligne

/** « 19:30 » devient « 19 h 30 ». */
export const heureFr = (h: string) => `${Number(h.slice(0, 2))}${NB}h${NB}${h.slice(3, 5)}`;
const jourUtc = (date: string) => new Date(`${date}T12:00:00Z`);
const ecrireJour = (date: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...o }).format(jourUtc(date));
/** « 2026-11-14 » devient « samedi 14 novembre ». */
export const jourFr = (date: string) => ecrireJour(date, { weekday: "long", day: "numeric", month: "long" }).replace(/ 1 /, " 1er ");
/** « sam. », pour une pastille de date. */
export const jourCourt = (date: string) => ecrireJour(date, { weekday: "short" });
export const numeroDuJour = (date: string) => String(jourUtc(date).getUTCDate());
/** Le jour qui suit de n jours, sous la forme « 2026-11-15 ». */
export const plusJours = (date: string, n: number) => new Date(jourUtc(date).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** « aujourd’hui », « demain », ou « samedi 14 novembre ». */
export const jourProche = (date: string, aujourdhui: string) => (date === aujourdhui ? "aujourd’hui" : date === plusJours(aujourdhui, 1) ? "demain" : jourFr(date));
/** Le jour d'un instant, à l'heure du téléphone, sous la forme « 2026-11-14 ». */
export const dateLocale = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** « environ 25 min », « environ 1 h 10 ». */
export function duree(minutes: number): string {
  if (minutes < 60) return `environ ${minutes}${NB}min`;
  return `environ ${Math.floor(minutes / 60)}${NB}h${minutes % 60 ? `${NB}${String(minutes % 60).padStart(2, "0")}` : ""}`;
}
/** Une majuscule au début : « Samedi 14 novembre ». */
export const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** L'adresse d'un lieu sur une ligne. */
export const adresseDe = (l: { adresse: string | null; codePostal: string | null; ville: string | null }) => [l.adresse, [l.codePostal, l.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
