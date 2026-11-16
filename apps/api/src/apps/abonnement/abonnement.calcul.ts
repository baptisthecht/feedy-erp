/**
 * L'Abonnement (A54), sans base de données : ce que coûte un mois, et dans quel état se trouve un abonnement.
 * Tous les montants sont des nombres entiers de centimes.
 */
import { ajouterJours, joursDe } from "../gestion/periode.js";
import { periodeDuMois } from "../compta/journal.calcul.js";
import { offre, SOCLE } from "@feedy/core";
import { GRACE_ESSAI_JOURS, type Tarifs } from "./tarifs.js";

export type Formule = "forfait" | "carte";
export type Etat = "essai" | "actif" | "impaye" | "resilie";
/** Ce que le restaurant a choisi : un forfait, ou des apps une à une (« offres » : les clés de packages/core/src/offres.ts). Le socle est compris dans tout choix. */
export interface Choix { formule: Formule | null; forfait?: string | null; offres: string[] }
export interface LigneDePrix { cle: string; libelle: string; montant: number }

/** Les apps de l'encaissement : aucune coupure par un impayé ou une fin d'essai, quoi qu'il arrive à l'abonnement (règle A54-R2). */
export const APPS_DE_L_ENCAISSEMENT = ["carte", "plan-de-salle", "prise-de-commande", "ecran-cuisine", "addition", "paiement-a-table", "service"] as const;

/** Le prix d'un mois entier pour ce choix, ligne par ligne. Un forfait a un prix fixe ; à la carte, c'est le socle plus chaque app choisie. Sans choix (essai), rien. */
export function prixMensuel(c: Choix, t: Tarifs): { mensuel: number; lignes: LigneDePrix[] } {
  if (c.formule === "forfait") {
    const f = c.forfait ? t.forfaits[c.forfait] : undefined;
    if (!f) throw new Error(`Le forfait « ${c.forfait} » n'existe pas.`);
    return { mensuel: f.prix, lignes: [{ cle: c.forfait!, libelle: f.nom, montant: f.prix }] };
  }
  if (c.formule === "carte") {
    const lignes: LigneDePrix[] = [{ cle: SOCLE.cle, libelle: SOCLE.nom, montant: t.prixSocle }];
    for (const cle of c.offres) {
      const o = offre(cle), prix = t.prixOffres[cle];
      if (!o || o === SOCLE || prix === undefined) throw new Error(`L'app « ${cle} » n'existe pas.`);
      lignes.push({ cle, libelle: o.nom, montant: prix });
    }
    return { mensuel: lignes.reduce((a, l) => a + l.montant, 0), lignes };
  }
  return { mensuel: 0, lignes: [] };
}

/** Un prix mensuel qui s'applique à partir d'un jour. */
export interface Segment { du: string; mensuel: number }
/**
 * Ce que coûte un mois, au prorata des jours : chaque jour vaut le prix mensuel en vigueur ce jour-là divisé par le nombre de jours du mois,
 * et le total est arrondi une seule fois, au centime. Un prix en vigueur tout le mois donne exactement ce prix.
 * Les segments se donnent dans l'ordre où ils ont été décidés : chacun s'applique à partir de son jour et remplace ce qui avait été décidé avant pour ces jours-là
 * (une résiliation décidée après un forfait arrête donc le prix, même si le forfait devait commencer plus tard).
 */
export function coutDuMois(segments: Segment[], mois: string): { mois: string; total: number; jours: number; joursFactures: number } {
  const jours = joursDe(periodeDuMois(mois)), prix = jours.map(() => 0);
  for (const s of segments) jours.forEach((jour, i) => { if (jour >= s.du) prix[i] = s.mensuel; });
  return { mois, total: Math.round(prix.reduce((a, x) => a + x, 0) / jours.length), jours: jours.length, joursFactures: prix.filter((x) => x > 0).length };
}

export interface Abo { etat: Etat; formule: Formule | null; essaiFin: string | null; impayeLimite: Date | null; accesJusquAu: string | null }
export type Situation = "essai" | "essai-termine" | "essai-a-couper" | "actif" | "impaye-en-delai" | "impaye-a-couper" | "resilie-en-cours" | "resilie-a-couper";
/** Où en est l'abonnement, à ce moment. Une situation « …-a-couper » est la seule qui autorise une coupure ; toutes les autres laissent tout en marche. */
export function situation(a: Abo, maintenant: Date, aujourdhui: string): Situation {
  switch (a.etat) {
    case "essai":
      if (a.essaiFin && aujourdhui <= a.essaiFin) return "essai";
      if (a.formule) return "actif"; // l'essai est fini et un choix a été fait : la formule choisie prend le relais
      return a.essaiFin && aujourdhui <= ajouterJours(a.essaiFin, GRACE_ESSAI_JOURS) ? "essai-termine" : "essai-a-couper";
    case "actif": return "actif";
    case "impaye": return a.impayeLimite && maintenant < a.impayeLimite ? "impaye-en-delai" : "impaye-a-couper";
    case "resilie": return a.accesJusquAu && aujourdhui <= a.accesJusquAu ? "resilie-en-cours" : "resilie-a-couper";
  }
}
export const doitCouper = (s: Situation): boolean => s === "essai-a-couper" || s === "impaye-a-couper" || s === "resilie-a-couper";

/** Dans quel ordre couper des apps : celles dont plus aucune autre app à couper ne dépend d'abord, pour que chaque coupure passe. */
export function ordreDeCoupure(aCouper: string[], dependantes: (cle: string) => string[]): string[] {
  const reste = new Set(aCouper), ordre: string[] = [];
  while (reste.size) {
    const pretes = [...reste].filter((c) => dependantes(c).every((d) => !reste.has(d)));
    if (!pretes.length) throw new Error(`Les apps se demandent en boucle : ${[...reste].join(", ")}.`);
    for (const c of pretes) { ordre.push(c); reste.delete(c); }
  }
  return ordre;
}
