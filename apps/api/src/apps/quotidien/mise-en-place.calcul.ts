/**
 * Le calcul de la mise en place (A21). Aucune base de données ici.
 *
 * Combien de couverts (prévision, sinon les mêmes jours de la semaine, toujours au moins les réservations) → combien de portions de chaque plat
 * (la part de chaque plat dans les couverts des mêmes jours) → combien de chaque ingrédient (les fiches techniques, pertes de préparation comprises)
 * → moins ce qui reste de la veille et se conserve encore → ce qu'il faut préparer, rangé par poste.
 */
import { heureLocale, jourLocal } from "../equipe/temps.js";
import { ecrireQuantite, type Unite } from "../stocks/calcul.js";

export type SourceCouverts = "previsions" | "ventes" | "reservations" | "aucune";

/** Le nombre de couverts sur lequel bâtir la liste, et d'où il vient (règle A21-R1). Les réservations sont un plancher, quelle que soit la source. */
export function couvertsAttendus(o: { prevu: number | null; memesJours: number[]; reservations: number }): { couverts: number | null; source: SourceCouverts } {
  if (o.prevu !== null) return { couverts: Math.max(o.prevu, o.reservations), source: "previsions" };
  if (o.memesJours.length) return { couverts: Math.max(Math.round(o.memesJours.reduce((a, b) => a + b, 0) / o.memesJours.length), o.reservations), source: "ventes" };
  if (o.reservations > 0) return { couverts: o.reservations, source: "reservations" };
  return { couverts: null, source: "aucune" };
}

/** Les portions attendues de chaque plat : sa part dans les ventes passées, ramenée au nombre de couverts attendu. */
export function portionsParPlat(couverts: number, ventes: { platId: string; quantite: number }[], couvertsVendus: number): Map<string, number> {
  const m = new Map<string, number>();
  if (couvertsVendus <= 0) return m;
  for (const v of ventes) if (v.quantite > 0) m.set(v.platId, (m.get(v.platId) ?? 0) + (v.quantite * couverts) / couvertsVendus);
  return m;
}

export interface FicheLue {
  platId: string; nom: string; poste: string | null;
  /** `brut` : ce qu'il faut sortir du stock pour une portion, pertes de préparation comprises. */
  ingredients: { ingredientId: string; nom: string; unite: Unite | null; brut: number | null }[];
}
export interface Besoin { ingredientId: string; produit: string; unite: Unite; poste: string; besoin: number }
export const SANS_POSTE = "Sans poste";

/**
 * Ce qu'il faut de chaque ingrédient pour ces portions. Un ingrédient sans quantité ou sans unité dans la fiche ne peut pas être compté : on le dit (`incomplets`)
 * plutôt que de l'oublier sans bruit. Le poste d'un ingrédient est celui du plat qui en consomme le plus.
 */
export function besoinsDesPlats(portions: ReadonlyMap<string, number>, fiches: FicheLue[]): { besoins: Besoin[]; incomplets: string[] } {
  const parIngredient = new Map<string, { produit: string; unite: Unite; total: number; postes: Map<string, number> }>(), incomplets = new Set<string>();
  for (const f of fiches) {
    const n = portions.get(f.platId) ?? 0;
    if (n <= 0) continue;
    for (const i of f.ingredients) {
      if (i.brut === null || i.brut <= 0 || !i.unite) { incomplets.add(`${f.nom} : ${i.nom}`); continue; }
      const x = parIngredient.get(i.ingredientId) ?? { produit: i.nom, unite: i.unite, total: 0, postes: new Map() };
      x.total += i.brut * n;
      x.postes.set(f.poste ?? SANS_POSTE, (x.postes.get(f.poste ?? SANS_POSTE) ?? 0) + i.brut * n);
      parIngredient.set(i.ingredientId, x);
    }
  }
  const besoins = [...parIngredient.entries()].map(([ingredientId, x]) => {
    const poste = [...x.postes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"))[0]![0];
    return { ingredientId, produit: x.produit, unite: x.unite, poste, besoin: Math.ceil(x.total) };
  }).filter((b) => b.besoin > 0).sort((a, b) => a.poste.localeCompare(b.poste, "fr") || a.produit.localeCompare(b.produit, "fr"));
  return { besoins, incomplets: [...incomplets].sort((a, b) => a.localeCompare(b, "fr")) };
}

/** Un reste compté un jour se déduit le jour visé tant qu'il se conserve : du soir du jour compté, jusqu'à l'ouverture du jour visé. */
export function resteUtilisable(jourDuReste: string, jourVise: string, conservationHeures: number): boolean {
  if (jourDuReste >= jourVise) return false;
  const heures = ((Date.parse(`${jourVise}T00:00:00Z`) - Date.parse(`${jourDuReste}T23:59:00Z`)) / 3_600_000);
  return heures <= conservationHeures;
}
export interface LignePrevue extends Besoin { reste: number; aPreparer: number }
/** Ce qui reste de la veille est déduit (fonction A21-F6) : jamais en dessous de zéro. */
export function deduireRestes(besoins: Besoin[], restes: ReadonlyMap<string, number>): LignePrevue[] {
  return besoins.map((b) => { const reste = Math.min(restes.get(b.ingredientId) ?? 0, b.besoin); return { ...b, reste, aPreparer: b.besoin - reste }; });
}

/** Les lignes d'un poste ensemble, les postes dans l'ordre alphabétique, « Sans poste » à la fin. */
export function parPoste<T extends { poste: string }>(lignes: T[]): { poste: string; lignes: T[] }[] {
  const m = new Map<string, T[]>();
  for (const l of lignes) m.set(l.poste, [...(m.get(l.poste) ?? []), l]);
  return [...m.entries()].sort((a, b) => (a[0] === SANS_POSTE ? 1 : b[0] === SANS_POSTE ? -1 : a[0].localeCompare(b[0], "fr"))).map(([poste, ls]) => ({ poste, lignes: ls }));
}

export const dateLimite = (preparation: Date, conservationHeures: number): Date => new Date(preparation.getTime() + conservationHeures * 3_600_000);
const ecrireDate = (d: Date, fuseau: string): string => { const j = jourLocal(d, fuseau); return `${j.slice(8)}/${j.slice(5, 7)}/${j.slice(0, 4)} à ${heureLocale(d, fuseau)}`; };

/** Une étiquette en texte prêt à imprimer (règle A21-R2) : le produit, la date de préparation, la date limite, qui l'a préparé. */
export function texteEtiquette(e: { produit: string; prepareLe: Date; limiteLe: Date; par: string; fuseau: string }): string {
  return [e.produit, `Préparé le : ${ecrireDate(e.prepareLe, e.fuseau)}`, `À consommer avant le : ${ecrireDate(e.limiteLe, e.fuseau)}`, `Préparé par : ${e.par}`].join("\n");
}
export const ecrireBesoin = (q: number, unite: Unite): string => ecrireQuantite(q, unite);
