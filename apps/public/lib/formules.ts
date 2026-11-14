/** Les formules (menus à prix fixe) : regrouper leurs lignes dans une commande, calculer leur prix, savoir si une allergie les exclut. */
import type { Allergene } from "@/lib/core";
import { enumerer, majuscule } from "./texte";
import type { ChoixEnvoye, FormuleVue, GroupeVu, LigneVue, OptionVue, PlatDeFormuleVu } from "./types";

export type Element<L extends LigneVue> =
  | { sorte: "ligne"; ligne: L }
  | { sorte: "formule"; id: string; nom: string; lignes: L[]; prix: number; convive: string | null };

/** Les lignes d'une même formule sont rangées ensemble, à la place de sa première ligne ; les autres plats restent tels quels. */
export function grouper<L extends LigneVue>(lignes: L[]): Element<L>[] {
  const sortie: Element<L>[] = [], formules = new Map<string, Extract<Element<L>, { sorte: "formule" }>>();
  for (const l of lignes) {
    if (!l.formule || !l.formuleCommandee) { sortie.push({ sorte: "ligne", ligne: l }); continue; }
    let f = formules.get(l.formuleCommandee);
    if (!f) { f = { sorte: "formule", id: l.formuleCommandee, nom: l.formule, lignes: [], prix: 0, convive: l.convive }; formules.set(l.formuleCommandee, f); sortie.push(f); }
    f.lignes.push(l); f.prix += l.prix;
  }
  return sortie;
}

/** « Entrée : Burrata (sans noix). » : une ligne d'une formule, avec son étape quand on la connaît. */
export const libelleDeFormule = (l: LigneVue, avecEtape: boolean) => `${avecEtape && l.etape ? `${l.etape} : ` : ""}${l.nom}${l.options.length ? ` (${l.options.join(", ")})` : ""}`;

/** Combien de plats du menu sont encore possibles avec ces allergies. */
const convenables = (plats: PlatDeFormuleVu[], allergies: Allergene[]) => plats.filter((p) => !p.allergenes.some((a) => allergies.includes(a)));
/** Une formule reste proposée si chaque étape garde assez de plats compatibles. */
export const formuleConvient = (f: FormuleVue, allergies: Allergene[]) => !allergies.length || f.etapes.every((e) => convenables(e.plats, allergies).length >= e.choix);

/** « Entrée, plat et dessert » */
export const etapesEcrites = (f: FormuleVue) => majuscule(enumerer(f.etapes.map((e) => e.nom.charAt(0).toLowerCase() + e.nom.slice(1))));

export const clePlat = (etapeId: string, platId: string) => `${etapeId}:${platId}`;
/** Le prix d'une formule composée : le prix fixe, plus les suppléments des plats et des options choisis. */
export function totalFormule(base: number, f: FormuleVue, choix: ChoixEnvoye[]): number {
  let total = base;
  for (const c of choix) {
    const p = f.etapes.find((e) => e.id === c.etapeId)?.plats.find((x) => x.platId === c.platId);
    if (!p) continue;
    total += p.supplement + p.groupes.flatMap((g) => g.options).filter((o) => c.options?.includes(o.id)).reduce((a, o) => a + o.supplement, 0);
  }
  return total;
}

/** Ce qu'il reste d'un panier gardé : la formule d'aujourd'hui, ses plats et options, et si tout est encore commandable. */
export interface FormuleResolue { cle: string; nom: string; quantite: number; plats: { etape: string; nom: string; options: OptionVue[] }[]; prix: number; dispo: boolean }
export function resoudre(p: { cle: string; formuleId: string; nom: string; quantite: number; choix: { etapeId: string; platId: string; options: string[] }[] }, formules: FormuleVue[], prixDe: (f: FormuleVue) => number): FormuleResolue {
  const f = formules.find((x) => x.id === p.formuleId);
  if (!f) return { cle: p.cle, nom: p.nom, quantite: p.quantite, plats: [], prix: 0, dispo: false };
  let dispo = true;
  const plats = p.choix.map((c) => {
    const e = f.etapes.find((x) => x.id === c.etapeId), plat = e?.plats.find((x) => x.platId === c.platId);
    const toutes = plat?.groupes.flatMap((g: GroupeVu) => g.options) ?? [], options = c.options.map((id) => toutes.find((o) => o.id === id)).filter((o): o is OptionVue => !!o);
    if (!e || !plat || options.length !== c.options.length) dispo = false;
    return { etape: e?.nom ?? "", nom: plat?.nom ?? "Un plat", options };
  });
  // une étape qui n'a plus tous ses choix rend le panier incomplet
  if (f.etapes.some((e) => p.choix.filter((c) => c.etapeId === e.id).length !== e.choix)) dispo = false;
  return { cle: p.cle, nom: f.nom, quantite: p.quantite, plats, dispo, prix: dispo ? totalFormule(prixDe(f), f, p.choix) * p.quantite : 0 };
}
