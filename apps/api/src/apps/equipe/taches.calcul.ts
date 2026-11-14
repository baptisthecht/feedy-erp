/** Les tâches d'un jour et leur état. Aucune base de données ici. */
import { jourSemaine } from "./temps.js";

export type Recurrence = "une-fois" | "jour" | "semaine" | "mois";
export interface TacheCalc { id: string; recurrence: Recurrence; jourSemaine: number | null; jourMois: number | null; date: string | null; heureLimite: string | null; creeLe?: string | null }
export type EtatTache = "a-faire" | "faite" | "en-retard";

const dernierJourDuMois = (jour: string): number => { const [a, m] = jour.split("-").map(Number); return new Date(Date.UTC(a!, m!, 0)).getUTCDate(); };

/**
 * La tâche est-elle à faire ce jour-là ? Chaque jour ; chaque semaine, le jour dit ; chaque mois, le jour dit (ou le dernier jour d'un mois plus court) ;
 * une fois, à sa date. Une tâche à faire une fois et pas encore faite reste à faire les jours suivants.
 */
export function prevue(t: TacheCalc, jour: string, o: { faite?: boolean } = {}): boolean {
  if (t.creeLe && jour < t.creeLe) return false;
  if (t.recurrence === "jour") return true;
  if (t.recurrence === "semaine") return jourSemaine(jour) === (t.jourSemaine ?? 1);
  if (t.recurrence === "mois") return Number(jour.slice(8)) === Math.min(t.jourMois ?? 1, dernierJourDuMois(jour));
  return t.date === null || t.date === jour || (t.date < jour && !o.faite);
}
/** L'état d'une tâche prévue ce jour-là. En retard : pas faite, et l'heure limite est passée (ou le jour, ou la date d'une tâche à faire une fois). */
export function etatTache(t: TacheCalc, faite: boolean, jour: string, maintenant: { jour: string; heure: string }, heureLimiteListe: string | null = null): EtatTache {
  if (faite) return "faite";
  if (jour < maintenant.jour) return "en-retard";
  if (jour > maintenant.jour) return "a-faire";
  if (t.recurrence === "une-fois" && t.date !== null && t.date < jour) return "en-retard";
  const limite = t.heureLimite ?? heureLimiteListe;
  return limite !== null && maintenant.heure > limite ? "en-retard" : "a-faire";
}

/** Les modèles de listes proposés (fonction A31-F8). Le restaurant les reprend puis les change à sa guise. */
export const MODELES_LISTES: { cle: string; nom: string; sorte: "ouverture" | "fermeture" | "nettoyage"; heureLimite: string | null; taches: string[] }[] = [
  { cle: "ouverture", nom: "Ouverture", sorte: "ouverture", heureLimite: "11:30", taches: ["Allumer les lumières et la musique", "Relever les températures des frigos", "Dresser les tables", "Vérifier les toilettes", "Compter le fond de caisse", "Sortir la terrasse"] },
  { cle: "fermeture", nom: "Fermeture", sorte: "fermeture", heureLimite: null, taches: ["Ranger et filmer les préparations", "Nettoyer les plans de travail", "Sortir les poubelles", "Éteindre les appareils de cuisson", "Fermer la caisse", "Rentrer la terrasse", "Fermer les portes et mettre l'alarme"] },
  { cle: "nettoyage", nom: "Nettoyage de la semaine", sorte: "nettoyage", heureLimite: null, taches: ["Nettoyer la hotte et ses filtres", "Dégivrer et nettoyer les frigos", "Nettoyer les sols en profondeur", "Détartrer la machine à café"] },
];
