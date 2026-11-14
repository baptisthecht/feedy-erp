/**
 * Le calcul de l'hygiène (A22). Aucune base de données ici : ce qui est dans la norme, ce qui est dû et en retard, l'export de l'historique.
 * Feedy juge lui-même si un relevé est conforme à partir des chiffres : on ne croit pas un « conforme » envoyé par l'écran.
 */
import { ajouterJours, instant, jourLocal, jourSemaine, heureLocale } from "../equipe/temps.js";
import { enCsv } from "../gestion/csv.js";

export interface Verdict { conforme: boolean; message: string | null }
const deg = (n: number) => `${n.toFixed(1).replace(".", ",")} °C`;
const pc = (n: number) => `${n.toFixed(1).replace(".", ",")} %`;
const OK: Verdict = { conforme: true, message: null };

/** Un appareil froid : entre son minimum et son maximum (le minimum est facultatif). */
export function evaluerTemperature(t: number, min: number | null, max: number): Verdict {
  if (t > max) return { conforme: false, message: `Trop chaud : ${deg(t)} pour un maximum de ${deg(max)}.` };
  if (min !== null && t < min) return { conforme: false, message: `Trop froid : ${deg(t)} pour un minimum de ${deg(min)}.` };
  return OK;
}
/** Une huile de friture : sa part de composés polaires ne dépasse pas le maximum. */
export function evaluerHuile(composesPolaires: number, max: number): Verdict {
  return composesPolaires > max ? { conforme: false, message: `Huile trop dégradée : ${pc(composesPolaires)} de composés polaires pour un maximum de ${pc(max)}. Changez l'huile.` } : OK;
}
const minutesEntre = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 60000);
/** Un refroidissement : arrivé à la température visée, dans le temps permis. */
export function evaluerRefroidissement(d: { tempDebut: number; debutLe: Date; tempFin: number; finLe: Date }, n: { arrivee: number; minutesMax: number }): Verdict {
  const minutes = minutesEntre(d.debutLe, d.finLe);
  if (minutes < 0) return { conforme: false, message: "La fin du refroidissement est avant son début : vérifiez les heures." };
  const souci: string[] = [];
  if (d.tempFin > n.arrivee) souci.push(`arrivé à ${deg(d.tempFin)} alors qu'il faut ${deg(n.arrivee)} au plus`);
  if (minutes > n.minutesMax) souci.push(`${minutes} minutes alors que ${n.minutesMax} sont permises`);
  return souci.length ? { conforme: false, message: `Refroidissement trop lent : ${souci.join(" ; ")}.` } : OK;
}
/** Une remise en température : la température visée atteinte dans le temps permis. */
export function evaluerRemise(d: { temp: number; debutLe: Date; finLe: Date }, n: { atteindre: number; minutesMax: number }): Verdict {
  const minutes = minutesEntre(d.debutLe, d.finLe);
  if (minutes < 0) return { conforme: false, message: "La fin de la remise en température est avant son début : vérifiez les heures." };
  const souci: string[] = [];
  if (d.temp < n.atteindre) souci.push(`${deg(d.temp)} atteints alors qu'il faut ${deg(n.atteindre)} au moins`);
  if (minutes > n.minutesMax) souci.push(`${minutes} minutes alors que ${n.minutesMax} sont permises`);
  return souci.length ? { conforme: false, message: `Remise en température insuffisante : ${souci.join(" ; ")}.` } : OK;
}

// ---------- Les relevés à faire (A22-F5)
/** Quand on relève : des heures dans la journée, et les jours de la semaine concernés (vide : tous les jours). */
export interface Plan { heures: string[]; jours: number[] }
export interface Echeance { heure: string; prevuLe: Date; etat: "fait" | "a-faire" | "en-retard"; faitLe: Date | null }
/** On peut relever jusqu'à une heure avant l'heure dite ; au-delà d'une heure après, le relevé est en retard. */
export const AVANCE_MINUTES = 60, RETARD_MINUTES = 60;

/**
 * Ce qui est dû aujourd'hui : pour chaque heure dite déjà ouverte, fait, à faire ou en retard. `faits` : les instants des relevés déjà faits pour cet appareil ou cette tâche.
 * `depuis` : le moment où l'appareil a été ajouté, pour ne pas lui reprocher les heures d'avant. Seule la journée d'aujourd'hui compte : un oubli d'hier ne se rattrape pas, il reste dans l'historique.
 */
export function echeances(plan: Plan, faits: Date[], maintenant: Date, fuseau: string, depuis?: Date): Echeance[] {
  const jour = jourLocal(maintenant, fuseau);
  if (plan.jours.length && !plan.jours.includes(jourSemaine(jour))) return [];
  const heures = [...new Set(plan.heures)].sort(), prevus = heures.map((h) => instant(jour, h, fuseau)), res: Echeance[] = [];
  prevus.forEach((prevuLe, i) => {
    if (depuis && prevuLe < depuis) return;
    const debut = new Date(prevuLe.getTime() - AVANCE_MINUTES * 60000), fin = i + 1 < prevus.length ? new Date(prevus[i + 1]!.getTime() - AVANCE_MINUTES * 60000) : instant(ajouterJours(jour, 1), "00:00", fuseau);
    const fait = faits.filter((f) => f >= debut && f < fin).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
    if (fait) res.push({ heure: heures[i]!, prevuLe, etat: "fait", faitLe: fait });
    else if (prevuLe <= maintenant) res.push({ heure: heures[i]!, prevuLe, etat: minutesEntre(prevuLe, maintenant) > RETARD_MINUTES ? "en-retard" : "a-faire", faitLe: null });
  });
  return res;
}
/** Un plan est valable si ses heures s'écrivent « 08:00 » et ses jours vont de 1 (lundi) à 7 (dimanche). */
export function planValide(heures: unknown, jours: unknown): string | null {
  if (!Array.isArray(heures) || heures.some((h) => typeof h !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(h))) return "Écrivez les heures sous la forme 08:00.";
  if (!Array.isArray(jours) || jours.some((j) => !Number.isInteger(j) || j < 1 || j > 7)) return "Les jours vont de 1 (lundi) à 7 (dimanche).";
  return null;
}

// ---------- L'historique pour un contrôle (A22-F4)
export interface LigneHistorique {
  le: Date; type: string; element: string; valeur: string; conforme: boolean | null; commentaire: string | null; actionCorrective: string | null; par: string;
  corrections: { texte: string; valeurCorrigee: number | null; le: Date; par: string }[];
}
/** L'historique en CSV pour un tableur français : une ligne par relevé, ses corrections à la suite, de la plus ancienne à la plus récente. Pas de PDF. */
export function csvHistorique(lignes: LigneHistorique[], fuseau: string): string {
  const quand = (d: Date) => `${jourLocal(d, fuseau)} ${heureLocale(d, fuseau)}`;
  return enCsv(["Date", "Type", "Élément", "Valeur", "Conforme", "Commentaire", "Action corrective", "Fait par", "Corrections"],
    [...lignes].sort((a, b) => a.le.getTime() - b.le.getTime()).map((l) => [quand(l.le), l.type, l.element, l.valeur, l.conforme === null ? "" : l.conforme ? "oui" : "non", l.commentaire ?? "", l.actionCorrective ?? "", l.par,
      l.corrections.map((c) => `${quand(c.le)}, ${c.par} : ${c.texte}${c.valeurCorrigee !== null ? ` (valeur corrigée : ${String(c.valeurCorrigee).replace(".", ",")})` : ""}`).join(" | ")]));
}
