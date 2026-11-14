/** Les calculs de l'app Équipe : pourboires, fins de contrat. Aucune base de données ici. */
import { repartir } from "@feedy/core";
import { joursEntre } from "./temps.js";

export type ReglePourboires = "egal" | "heures" | "poste";
export interface PartPourboire { ficheId: string; part: number }

/**
 * Répartit les pourboires entre les personnes, selon la règle du restaurant (règle A29-R2) :
 * parts égales, selon les minutes travaillées, ou selon le poids donné à chaque poste (1 quand le poste n'en a pas).
 * La somme des parts fait exactement le total. Si personne n'a de poids (aucune heure pointée), on revient aux parts égales et on le dit.
 */
export function repartirPourboires(total: number, regle: ReglePourboires, personnes: { ficheId: string; minutes: number; poste: string | null }[], poidsParPoste: Record<string, number> = {}): { parts: PartPourboire[]; repli: boolean } {
  if (!personnes.length) return { parts: [], repli: false };
  let poids = personnes.map((p) => regle === "heures" ? Math.max(0, p.minutes) : regle === "poste" ? Math.max(0, (p.poste ? poidsParPoste[p.poste] : undefined) ?? 1) : 1);
  const repli = poids.every((p) => p === 0);
  if (repli) poids = personnes.map(() => 1);
  const parts = repartir(total, poids);
  return { parts: personnes.map((p, i) => ({ ficheId: p.ficheId, part: parts[i]! })), repli };
}

export interface AlerteContrat { ficheId: string; nom: string; sorte: "fin-contrat" | "fin-essai"; date: string; dansJours: number; message: string }
/** Les contrats et les périodes d'essai qui finissent dans les jours qui viennent (fonction A29-F7). */
export function alertesContrats(fiches: { id: string; nom: string; fin: string | null; finEssai: string | null; departLe?: string | null }[], aujourdhui: string, jours: number): AlerteContrat[] {
  const alertes: AlerteContrat[] = [];
  for (const f of fiches) {
    if (f.departLe && f.departLe <= aujourdhui) continue;
    for (const [sorte, date] of [["fin-contrat", f.fin], ["fin-essai", f.finEssai]] as const) {
      if (!date) continue;
      const dansJours = joursEntre(aujourdhui, date);
      if (dansJours < 0 || dansJours > jours) continue;
      const quand = dansJours === 0 ? "aujourd'hui" : dansJours === 1 ? "demain" : `dans ${dansJours} jours`;
      alertes.push({ ficheId: f.id, nom: f.nom, sorte, date, dansJours, message: sorte === "fin-contrat" ? `Le contrat de ${f.nom} se termine ${quand}.` : `La période d'essai de ${f.nom} se termine ${quand}.` });
    }
  }
  return alertes.sort((a, b) => a.dansJours - b.dansJours || a.nom.localeCompare(b.nom));
}
