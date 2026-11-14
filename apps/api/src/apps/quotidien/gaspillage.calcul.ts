/**
 * Le calcul de l'anti-gaspillage (A45). Aucune base de données ici : le coût d'une perte, le bilan par semaine, par produit et par raison,
 * les produits proches de leur date limite et ce qu'on peut en faire.
 */
import { ajouterJours, jourLocal, lundiDe } from "../equipe/temps.js";
import { coutDe, type Prix } from "../stocks/calcul.js";

export const RAISONS = ["perime", "trop-prepare", "erreur", "retour-de-salle", "casse"] as const;
export type Raison = (typeof RAISONS)[number];
export const LIBELLES_RAISONS: Record<Raison, string> = { perime: "Périmé", "trop-prepare": "Trop préparé", erreur: "Erreur", "retour-de-salle": "Retour de salle", casse: "Casse" };

/** Le coût d'une perte, au prix d'achat de l'ingrédient (règle A45-C1). Sans prix d'achat, on ne l'invente pas : `null`. */
export const coutPerte = (quantite: number, prix: Prix | null): number | null => (prix ? coutDe(quantite, prix) : null);

export interface PerteVue { ingredientId: string; produit: string; unite: string; quantite: number; raison: Raison; cout: number | null; le: Date }
interface Ligne { cout: number; pertes: number }
const ajouter = <K>(m: Map<K, Ligne>, cle: K, p: PerteVue) => { const l = m.get(cle) ?? { cout: 0, pertes: 0 }; l.cout += p.cout ?? 0; l.pertes++; m.set(cle, l); };

/**
 * Le coût des pertes d'une période : au total, chaque semaine (lundi à dimanche, toutes les semaines de la période, même sans perte),
 * par produit et par raison, et leur part dans les achats reçus sur la même période. Le total de chaque découpage retombe sur le total général.
 */
export function bilanDesPertes(pertes: PerteVue[], o: { fuseau: string; du: string; au: string; achats: number | null }) {
  const total = pertes.reduce((s, p) => s + (p.cout ?? 0), 0), sansPrix = new Set(pertes.filter((p) => p.cout === null).map((p) => p.produit));
  const semaines = new Map<string, PerteVue[]>();
  for (let l = lundiDe(o.du); l <= o.au; l = ajouterJours(l, 7)) semaines.set(l, []);
  for (const p of pertes) { const l = lundiDe(jourLocal(p.le, o.fuseau)); semaines.set(l, [...(semaines.get(l) ?? []), p]); }
  const parProduit = (ps: PerteVue[]) => {
    const m = new Map<string, { produit: string; unite: string; quantite: number; cout: number; pertes: number }>();
    for (const p of ps) { const x = m.get(p.ingredientId) ?? { produit: p.produit, unite: p.unite, quantite: 0, cout: 0, pertes: 0 }; x.quantite += p.quantite; x.cout += p.cout ?? 0; x.pertes++; m.set(p.ingredientId, x); }
    return [...m.entries()].map(([ingredientId, x]) => ({ ingredientId, ...x })).sort((a, b) => b.cout - a.cout || a.produit.localeCompare(b.produit, "fr"));
  };
  const parRaison = (ps: PerteVue[]) => {
    const m = new Map<Raison, Ligne>();
    for (const p of ps) ajouter(m, p.raison, p);
    return RAISONS.filter((r) => m.has(r)).map((r) => ({ raison: r, libelle: LIBELLES_RAISONS[r], ...m.get(r)! })).sort((a, b) => b.cout - a.cout);
  };
  return {
    total, nombre: pertes.length, sansPrix: [...sansPrix].sort((a, b) => a.localeCompare(b, "fr")),
    parSemaine: [...semaines.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([lundi, ps]) => ({ lundi, total: ps.reduce((s, p) => s + (p.cout ?? 0), 0), nombre: ps.length, parProduit: parProduit(ps), parRaison: parRaison(ps) })),
    parProduit: parProduit(pertes), parRaison: parRaison(pertes),
    partDesAchats: o.achats !== null && o.achats > 0 ? { achats: o.achats, pourcent: Math.round((total * 1000) / o.achats) / 10 } : null,
  };
}
export type BilanPertes = ReturnType<typeof bilanDesPertes>;

/** Des pistes pour réduire (A45-F4), tirées du bilan : la raison la plus coûteuse, le produit qui pèse le plus. Rien si rien n'a été perdu. */
export function pistes(b: BilanPertes): string[] {
  if (b.total <= 0) return [];
  const p: string[] = [], raison = b.parRaison[0], produit = b.parProduit[0];
  if (raison) {
    const conseil: Record<Raison, string> = {
      "trop-prepare": "Ajustez les quantités de la mise en place d'après les prévisions, et préparez en deux fois pour les plats qui se vendent peu.",
      perime: "Commandez moins et plus souvent, rangez les nouveaux arrivages derrière les anciens, et proposez en plat du jour ce qui arrive à sa date limite.",
      erreur: "Reprenez avec l'équipe les erreurs de commande et de cuisson : où se produisent-elles, à quelle heure ?",
      "retour-de-salle": "Regardez les plats qui reviennent : portions trop grandes, cuisson, assiette. Proposez une demi-portion.",
      casse: "Revoyez le rangement et le transport des produits fragiles.",
    };
    p.push(`${raison.libelle} est la première cause (${part(raison.cout, b.total)} du coût des pertes). ${conseil[raison.raison]}`);
  }
  if (produit && produit.cout > 0) p.push(`${produit.produit} pèse ${part(produit.cout, b.total)} du coût des pertes : c'est là que l'effort rapporte le plus.`);
  return p;
}
const part = (a: number, b: number) => `${Math.round((a * 100) / b)} %`;

export interface LotLu { id: string; produit: string; ingredientId: string | null; lot: string; dlc: string; fournisseur: string }
/** Les lots dont la date limite tombe dans les `jours` qui viennent, ou vient de passer (trois jours de grâce pour les sortir). Du plus pressé au moins pressé. */
export function lotsProches(lots: LotLu[], aujourdhui: string, jours = 3) {
  const ecart = (dlc: string) => Math.round((Date.parse(dlc) - Date.parse(aujourdhui)) / 86_400_000);
  return lots.map((l) => ({ ...l, joursRestants: ecart(l.dlc) })).filter((l) => l.joursRestants <= jours && l.joursRestants >= -3)
    .sort((a, b) => a.joursRestants - b.joursRestants || a.produit.localeCompare(b.produit, "fr"));
}
const norme = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** Les plats dont la fiche contient un produit proche de sa date limite (règle A45-R2), les plus concernés d'abord. Seuls les produits encore bons (pas périmés) sont proposés. */
export function propositionsPlatDuJour(proches: { produit: string; ingredientId: string | null; joursRestants: number }[], plats: { platId: string; nom: string; ingredients: { ingredientId: string; nom: string }[] }[]) {
  const bons = proches.filter((p) => p.joursRestants >= 0);
  return plats.map((pl) => ({ platId: pl.platId, nom: pl.nom, produits: [...new Set(bons.filter((p) => pl.ingredients.some((i) => (p.ingredientId && i.ingredientId === p.ingredientId) || norme(i.nom) === norme(p.produit))).map((p) => p.produit))] }))
    .filter((p) => p.produits.length).sort((a, b) => b.produits.length - a.produits.length || a.nom.localeCompare(b.nom, "fr"));
}
