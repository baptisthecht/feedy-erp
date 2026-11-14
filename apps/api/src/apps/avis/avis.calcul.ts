/** Les règles des Avis (A14), sans base de données : quand demander, que dire, comment lire les notes. */
import { momentLocal, ajouterJours } from "../gestion/periode.js";

export interface Reglages { delaiJours: number; heure: number; sujet: string | null; message: string | null; lienGoogle: string | null; seuilAlerte: number }
export const REGLAGES_PAR_DEFAUT: Reglages = { delaiJours: 1, heure: 10, sujet: null, message: null, lienGoogle: null, seuilAlerte: 2 };
/** Au-delà de ce délai après le moment prévu, on ne demande plus rien : un avis réclamé une semaine trop tard n'a plus de sens. */
export const JOURS_DE_GRACE = 3;

/** L'instant où, dans ce fuseau, il est telle heure de tel jour. */
export function instantLocal(date: string, heure: number, fuseau: string): Date {
  const voulu = Date.parse(`${date}T${String(heure).padStart(2, "0")}:00:00Z`);
  let essai = voulu;
  for (let i = 0; i < 3; i++) {
    const m = momentLocal(new Date(essai), fuseau), lu = Date.parse(`${m.date}T${m.hhmm}:00Z`);
    if (lu === voulu) break;
    essai -= lu - voulu;
  }
  return new Date(essai);
}
/** Quand partirait la demande d'une visite finie à ce moment : le jour réglé après la visite, à l'heure réglée (le lendemain à 10 h par défaut), heure du restaurant. */
export function envoiPrevuLe(fermeeLe: Date, r: Pick<Reglages, "delaiJours" | "heure">, fuseau: string): Date {
  return instantLocal(ajouterJours(momentLocal(fermeeLe, fuseau).date, r.delaiJours), r.heure, fuseau);
}

export type Raison = "retour-pendant-le-repas" | "client-inconnu" | "pas-d-accord" | "sans-adresse" | "sans-visite" | "trop-tard";
export const RAISONS: Record<Raison, string> = {
  "retour-pendant-le-repas": "Le client a déjà donné son avis pendant le repas.", "client-inconnu": "Aucune fiche client n'est reliée à cette visite.",
  "pas-d-accord": "Le client n'a pas donné son accord pour recevoir des e-mails.", "sans-adresse": "La fiche du client n'a pas d'adresse e-mail.",
  "sans-visite": "Aucun plat n'a été servi.", "trop-tard": "Le moment d'envoi est dépassé depuis plusieurs jours.",
};

const prenom = (nom?: string | null) => (nom ?? "").trim().split(/\s+/)[0] ?? "";
/** Le message de la demande. Le texte réglé par le restaurant peut employer {prenom}, {restaurant} et {lien} ; le lien y figure toujours. */
export function texteDemande(p: { restaurant: string; nom?: string | null; lien: string; sujet?: string | null; message?: string | null }) {
  const remplace = (t: string) => t.replaceAll("{prenom}", prenom(p.nom)).replaceAll("{restaurant}", p.restaurant).replaceAll("{lien}", p.lien);
  const sujet = remplace(p.sujet?.trim() || `Comment s'est passé votre repas chez ${p.restaurant} ?`);
  let corps = p.message?.trim()
    ? remplace(p.message.trim())
    : `Bonjour${prenom(p.nom) ? ` ${prenom(p.nom)}` : ""},\n\nMerci d'être venu chez ${p.restaurant}. Votre avis nous aide à nous améliorer, et il ne vous prend qu'une minute :\n${p.lien}\n\n`
      + `Ce lien ne sert qu'une fois. Ensuite, si vous le souhaitez, vous pourrez publier votre avis en ligne.\n\nVous recevez ce message parce que vous avez accepté de recevoir des messages de ${p.restaurant}.`;
  if (!corps.includes(p.lien)) corps += `\n\n${p.lien}`;
  return { sujet, corps };
}

export const lireNote = (x: unknown): number | null => (typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= 5 ? x : null);

export interface Resume { nombre: number; moyenne: number | null; repartition: Record<1 | 2 | 3 | 4 | 5, number> }
export function resumer(notes: number[]): Resume {
  const repartition = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const n of notes) repartition[n as 1 | 2 | 3 | 4 | 5]++;
  return { nombre: notes.length, moyenne: notes.length ? Math.round((notes.reduce((a, n) => a + n, 0) * 100) / notes.length) / 100 : null, repartition };
}
/** L'écart de note moyenne avec la période d'avant. Rien à comparer s'il manque des avis d'un côté. */
export function evolution(a: Resume, avant: Resume): { ecart: number | null; ecartNombre: number } {
  return { ecart: a.moyenne !== null && avant.moyenne !== null ? Math.round((a.moyenne - avant.moyenne) * 100) / 100 : null, ecartNombre: a.nombre - avant.nombre };
}
/** La note moyenne de chaque mois. */
export function parMois(avis: { note: number; creeLe: Date }[], fuseau: string): { mois: string; nombre: number; moyenne: number }[] {
  const m = new Map<string, number[]>();
  for (const a of avis) { const k = momentLocal(a.creeLe, fuseau).date.slice(0, 7); m.set(k, [...(m.get(k) ?? []), a.note]); }
  return [...m.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([mois, ns]) => ({ mois, nombre: ns.length, moyenne: resumer(ns).moyenne! }));
}

const MOTS_VIDES = new Set(("avec dans pour mais plus tout tous tres très nous vous elle elles ils leur leurs cette cela celui comme encore aussi bien etait était sont avons avez avoir faire fait fois même meme sans sous chez donc alors ainsi quand depuis entre notre votre vraiment toujours jamais peu trop beaucoup restaurant repas soir midi").split(" "));
/**
 * Les mots qui reviennent dans les commentaires, au moins deux fois (A14-F5). Ce n'est pas une analyse de sens : c'est un compte de mots,
 * qui aide à repérer « attente », « bruit » ou « dessert » sans tout relire.
 */
export function sujets(commentaires: string[], max = 8): { mot: string; nombre: number }[] {
  const n = new Map<string, number>();
  for (const c of commentaires) for (const mot of new Set(c.toLowerCase().split(/[^\p{L}]+/u).filter((x) => x.length >= 4 && !MOTS_VIDES.has(x)))) n.set(mot, (n.get(mot) ?? 0) + 1);
  return [...n.entries()].filter(([, k]) => k >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, max).map(([mot, nombre]) => ({ mot, nombre }));
}

/** Des réponses toutes prêtes, à adapter (A14-F8). */
export function modelesDeReponse(note: number, p: { restaurant: string; nom?: string | null }): string[] {
  const bonjour = prenom(p.nom) ? `Bonjour ${prenom(p.nom)}` : "Bonjour";
  if (note >= 4) return [`${bonjour}, merci beaucoup pour votre message, il fait très plaisir à toute l'équipe. Au plaisir de vous revoir bientôt chez ${p.restaurant}.`,
    `${bonjour}, merci d'avoir pris le temps de nous écrire. Nous transmettons vos mots à l'équipe, et nous espérons vous accueillir de nouveau.`];
  if (note === 3) return [`${bonjour}, merci pour votre retour. Nous aurions aimé vous convaincre pleinement : dites-nous ce qui a manqué, nous en tiendrons compte.`,
    `${bonjour}, merci d'avoir partagé votre avis. Nous regardons ce que nous pouvons améliorer, et nous serions heureux de vous accueillir de nouveau.`];
  return [`${bonjour}, nous sommes désolés que votre repas chez ${p.restaurant} ne vous ait pas satisfait. Pouvez-vous nous écrire pour que nous comprenions ce qui s'est passé ?`,
    `${bonjour}, merci de nous l'avoir dit : ce n'est pas le repas que nous voulons servir. Nous en parlons avec l'équipe, et nous aimerions avoir l'occasion de faire mieux.`];
}
