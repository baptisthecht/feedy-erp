/** Ce que la vue du gérant et celle de l'employé partagent dans le Planning : écrire un créneau, une disponibilité, un échange. */
import { ecrireHeure, ecrireJour, JOURS, majuscule } from "./commun";
import type { Creneau, Disponibilite, Echange } from "./types";

const NB = " ";
/** « 11 h – 15 h ». */
export const plage = (c: { de: string; a: string }): string => `${ecrireHeure(c.de)}${NB}–${NB}${ecrireHeure(c.a)}`;
/** Les minutes travaillées d'un créneau, pause déduite. */
export const minutesDe = (c: Pick<Creneau, "debut" | "fin" | "pauseMinutes">): number => Math.max(0, Math.round((Date.parse(c.fin) - Date.parse(c.debut)) / 60_000) - c.pauseMinutes);
/** « lundi 16 novembre, de 11 h à 15 h (Salle) ». */
export const phraseCreneau = (c: Pick<Creneau, "jour" | "de" | "a" | "poste">): string => `${ecrireJour(c.jour)}, de ${ecrireHeure(c.de)} à ${ecrireHeure(c.a)} (${c.poste})`;
/** « Chaque lundi, de 9 h à 12 h », « Samedi 21 novembre, toute la journée ». */
export function ecrireDisponibilite(d: Pick<Disponibilite, "jour" | "date" | "de" | "a">): string {
  const quand = d.jour ? `Chaque ${JOURS[d.jour - 1] ?? "semaine"}` : d.date ? majuscule(ecrireJour(d.date)) : "";
  const heures = d.de && d.a ? `de ${ecrireHeure(d.de)} à ${ecrireHeure(d.a)}` : d.de ? `à partir de ${ecrireHeure(d.de)}` : d.a ? `jusqu’à ${ecrireHeure(d.a)}` : "toute la journée";
  return `${quand}, ${heures}`;
}
/** Ce qu'un échange demande, en une phrase. */
export function phraseEchange(x: Echange): string {
  const quoi = x.creneau ? phraseCreneau(x.creneau) : "un créneau qui n’existe plus";
  return x.creneauRetour ? `Échange : ${quoi}, contre ${phraseCreneau(x.creneauRetour)}.` : `Remplacement : ${quoi}.`;
}
