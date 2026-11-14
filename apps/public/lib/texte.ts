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
