/** Le calcul du Groupe (A44) : comparer des établissements et consolider leurs chiffres. Aucune base de données ici : les chiffres de chacun viennent de Chiffres, tels quels. */
import type { Resume } from "../gestion/chiffres.calcul.js";

export interface ChiffresEtablissement { etablissementId: string; nom: string; monnaie: string; resume: Resume }
export interface LigneComparee {
  etablissementId: string; nom: string; monnaie: string;
  ttc: number; ht: number; tva: number; additions: number; couverts: number;
  ticketMoyen: number | null; remises: number; offerts: number; annulations: number; pourboires: number;
  /** Part du chiffre d'affaires de sa monnaie, en pourcent entier. Null quand le total est nul. */
  part: number | null;
  /** 1 pour le plus gros chiffre d'affaires de sa monnaie. */
  rang: number;
}
export interface Consolide {
  monnaie: string; etablissements: number;
  ttc: number; ht: number; tva: number; additions: number; couverts: number; remises: number; offerts: number; annulations: number; pourboires: number;
  /** Recalculé sur les sommes, jamais une moyenne de moyennes. */
  ticketMoyen: number | null;
}

const moyenne = (somme: number, n: number): number | null => (n > 0 ? Math.round(somme / n) : null);

/** Chaque établissement l'un à côté de l'autre, classé par chiffre d'affaires (toutes taxes comprises) au sein de sa monnaie. */
export function comparer(l: ChiffresEtablissement[]): LigneComparee[] {
  const total = new Map<string, number>();
  for (const x of l) total.set(x.monnaie, (total.get(x.monnaie) ?? 0) + x.resume.total.ttc);
  const lignes = l.map((x): Omit<LigneComparee, "rang"> => ({
    etablissementId: x.etablissementId, nom: x.nom, monnaie: x.monnaie, ttc: x.resume.total.ttc, ht: x.resume.total.ht, tva: x.resume.total.tva, additions: x.resume.additions, couverts: x.resume.couverts,
    ticketMoyen: x.resume.ticketMoyen.parAddition?.ttc ?? null, remises: x.resume.remises.montant, offerts: x.resume.offerts.montant, annulations: x.resume.annulations.montant, pourboires: x.resume.pourboires,
    part: total.get(x.monnaie) ? Math.round((x.resume.total.ttc * 100) / total.get(x.monnaie)!) : null,
  }));
  return lignes.map((x) => ({ ...x, rang: 1 + lignes.filter((y) => y.monnaie === x.monnaie && y.ttc > x.ttc).length })).sort((a, b) => a.monnaie.localeCompare(b.monnaie) || a.rang - b.rang || a.nom.localeCompare(b.nom, "fr"));
}

/** Les chiffres du groupe : la somme de chaque établissement, une ligne par monnaie (on n'additionne jamais des euros et des francs suisses). */
export function consolider(l: ChiffresEtablissement[]): Consolide[] {
  const par = new Map<string, Consolide>();
  for (const x of l) {
    const c = par.get(x.monnaie) ?? { monnaie: x.monnaie, etablissements: 0, ttc: 0, ht: 0, tva: 0, additions: 0, couverts: 0, remises: 0, offerts: 0, annulations: 0, pourboires: 0, ticketMoyen: null };
    c.etablissements++; c.ttc += x.resume.total.ttc; c.ht += x.resume.total.ht; c.tva += x.resume.total.tva; c.additions += x.resume.additions; c.couverts += x.resume.couverts;
    c.remises += x.resume.remises.montant; c.offerts += x.resume.offerts.montant; c.annulations += x.resume.annulations.montant; c.pourboires += x.resume.pourboires;
    par.set(x.monnaie, c);
  }
  return [...par.values()].map((c) => ({ ...c, ticketMoyen: moyenne(c.ttc, c.additions) })).sort((a, b) => a.monnaie.localeCompare(b.monnaie));
}

/** Les plats d'un établissement qui n'ont pas leur pareil dans l'autre (par le nom, sans tenir compte des majuscules ni des espaces autour). */
export const cle = (nom: string): string => nom.trim().toLocaleLowerCase("fr");
export function separer<T extends { nom: string }>(plats: T[], existants: { nom: string }[]): { aCopier: T[]; deja: T[] } {
  const pris = new Set(existants.map((x) => cle(x.nom)));
  const aCopier: T[] = [], deja: T[] = [];
  for (const p of plats) (pris.has(cle(p.nom)) ? deja : aCopier).push(p);
  return { aCopier, deja };
}
