/**
 * Les règles de la Borne de commande (A46), sans base de données : les suggestions, le ticket, les réglages.
 * Ce que fait l'appareil lui-même (revenir à l'accueil après une minute, gros caractères, commandes en bas de l'écran, travailler sans réseau) n'est pas ici :
 * le serveur donne le délai d'inactivité et les langues, l'appareil les applique.
 */
import { ecrireMontant } from "@feedy/core";
import { entier } from "./outils.js";

/**
 * Les plats que l'on commande le plus avec ceux du panier : on compte, dans les commandes passées, combien de fois chaque plat est arrivé avec un plat du panier.
 * Ne propose ni un plat déjà dans le panier, ni un plat indisponible. À égalité, l'ordre des plats donné fait foi, pour que le résultat ne bouge pas.
 */
export function suggerer(historique: string[][], panier: string[], disponibles: string[], max = 3): string[] {
  const dansPanier = new Set(panier), possibles = new Set(disponibles), score = new Map<string, number>();
  if (!dansPanier.size) return [];
  for (const commande of historique) {
    const plats = new Set(commande);
    const communs = [...dansPanier].filter((p) => plats.has(p)).length;
    if (!communs) continue;
    for (const p of plats) if (!dansPanier.has(p) && possibles.has(p)) score.set(p, (score.get(p) ?? 0) + communs);
  }
  return [...score.entries()].sort((a, b) => b[1] - a[1] || disponibles.indexOf(a[0]) - disponibles.indexOf(b[0])).slice(0, max).map(([p]) => p);
}

export interface ReglagesBorne { suggestions: boolean; langues: string[]; inactiviteSecondes: number; surPlace: boolean; aEmporter: boolean }
export function lireReglagesBorne(brut: Record<string, unknown>): ReglagesBorne {
  return {
    suggestions: brut.suggestions !== false, langues: Array.isArray(brut.langues) ? brut.langues.filter((l): l is string => typeof l === "string" && /^[a-z]{2}$/.test(l)) : [],
    inactiviteSecondes: entier(brut.inactiviteSecondes, 60, 15, 600), surPlace: brut.surPlace !== false, aEmporter: brut.aEmporter !== false,
  };
}
export function verifierReglagesBorne(m: Partial<ReglagesBorne>): string | null {
  if (m.langues !== undefined && (!Array.isArray(m.langues) || m.langues.some((l) => !/^[a-z]{2}$/.test(l)))) return "Une langue s'écrit avec deux lettres, par exemple « en ».";
  if (m.inactiviteSecondes !== undefined && entier(m.inactiviteSecondes, -1, 15, 600) < 0) return "Le délai d'inactivité est entre 15 et 600 secondes.";
  if (m.surPlace === false && m.aEmporter === false) return "La borne doit proposer au moins « sur place » ou « à emporter ».";
  return null;
}

/** Le texte du ticket remis à la borne : le numéro de commande en grand, ce qui est commandé, le total. Il ne remplace pas le ticket de caisse. */
export function ticketBorne(o: { restaurant: string; numero: number; lieu: "sur-place" | "emporter"; lignes: { nom: string; quantite: number; prix: number; options?: string[] }[]; total: number; le: Date; fuseau: string; monnaie?: string }): string {
  const date = new Intl.DateTimeFormat("fr-FR", { timeZone: o.fuseau, dateStyle: "short", timeStyle: "short" }).format(o.le);
  const prix = (c: number) => ecrireMontant(c, o.monnaie === "EUR" || !o.monnaie ? "€" : o.monnaie);
  return [
    o.restaurant, date, "", "VOTRE NUMÉRO", `*** ${o.numero} ***`, o.lieu === "emporter" ? "À emporter" : "Sur place", "",
    ...o.lignes.flatMap((l) => [`${l.quantite} × ${l.nom}  ${prix(l.prix * l.quantite)}`, ...(l.options ?? []).map((x) => `   ${x}`)]),
    "", `Total : ${prix(o.total)}`, "", "Retirez votre commande quand votre numéro s'affiche.",
  ].join("\n");
}
