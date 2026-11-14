/**
 * Le calcul de la carte : à partir des plats, des ingrédients et des ruptures, dire ce qui est en vente, pourquoi,
 * et avec quels allergènes. Aucune base de données ici : la même règle servira hors connexion sur les appareils.
 */
import { ALLERGENES, type Allergene } from "@feedy/core";

export interface DonneesCarte {
  /** Le jour en cours dans le fuseau de l'établissement, « 2026-11-14 ». */
  aujourdhui: string;
  /** Le moment en cours dans le fuseau de l'établissement : jour de la semaine (1 = lundi) et heure « 13:05 ». Sans lui, tout est dans ses horaires. */
  maintenant?: { jour: number; heure: string };
  plats: { id: string; categorieId: string | null; nom: string; description: string; prixSurPlace: number; prixEmporter: number | null; prixLivraison: number | null;
           familleTva: string; poste: string | null; photo: string | null; enVente: boolean; epuiseLe: string | null; ordre: number; disponibilite?: { jours?: number[]; de?: string; a?: string } | null }[];
  traductions?: { objetId: string; langue: string; nom: string; description: string }[];
  ingredients: { id: string; nom: string; allergenes: string[]; enRupture: boolean }[];
  liens: { platId: string; ingredientId: string; indispensable: boolean }[];
  groupes: { id: string; platId: string; nom: string; choixMin: number; choixMax: number; ordre: number }[];
  options: { id: string; groupeId: string; nom: string; supplement: number; ingredientId: string | null; ordre: number }[];
  reactivations: { platId: string; ingredientId: string; remplacantId: string | null; message: string }[];
}
export type Etat = "en-vente" | "masque" | "hors-horaire" | "epuise" | "desactive";
export interface PlatVu {
  id: string; categorieId: string | null; nom: string; description: string; photo: string | null; poste: string | null; familleTva: string; ordre: number;
  prix: { surPlace: number; emporter: number; livraison: number };
  /** Les prix tels que le gérant les a saisis : vide quand le plat reprend le prix sur place. */
  prixSaisis: { emporter: number | null; livraison: number | null };
  /** Vrai quand le plat est marqué « épuisé aujourd'hui », même s'il est aussi masqué ou désactivé. */
  epuise: boolean;
  enVente: boolean;
  /** Les remplacements en cours : pour chaque ingrédient en rupture compensé, son message et son remplaçant. */
  reactivations: { ingredientId: string; remplacantId: string | null; message: string }[];
  /** Quand le plat est proposé. Vide : toujours. */
  disponibilite: { jours?: number[]; de?: string; a?: string } | null;
  /** Les langues dans lesquelles le plat est traduit. */
  traductions: Record<string, { nom: string; description: string }>;
  etat: Etat;
  commandable: boolean;
  /** Les ingrédients en rupture qui désactivent le plat. Vide si le plat est en vente. */
  ruptures: { ingredientId: string; nom: string }[];
  /** Le message du restaurant pour ses clients, quand un ingrédient est remplacé. */
  message: string | null;
  ingredients: { id: string; nom: string; indispensable: boolean; enRupture: boolean; remplacePar: string | null }[];
  allergenes: Allergene[];
  /** Faux tant qu'aucun ingrédient n'est renseigné : la carte doit le dire plutôt que laisser croire qu'il n'y en a pas. */
  allergenesRenseignes: boolean;
  /** Vrai quand le plat est réactivé sans ingrédient de remplacement : les allergènes peuvent avoir changé. */
  allergenesIncertains: boolean;
  groupes: { id: string; nom: string; choixMin: number; choixMax: number; options: { id: string; nom: string; supplement: number; disponible: boolean; allergenes: Allergene[]; ingredientId: string | null }[] }[];
}

const ORDRE = Object.keys(ALLERGENES) as Allergene[];
const trier = (a: Iterable<string>): Allergene[] => { const s = new Set(a); return ORDRE.filter((x) => s.has(x)); };

export function calculerCarte(d: DonneesCarte): PlatVu[] {
  const ing = new Map(d.ingredients.map((i) => [i.id, i]));
  return [...d.plats].sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, "fr")).map((p) => {
    const liens = d.liens.filter((l) => l.platId === p.id);
    const reacts = d.reactivations.filter((r) => r.platId === p.id && ing.get(r.ingredientId)?.enRupture);
    const allergenes = new Set<string>();
    const ruptures: PlatVu["ruptures"] = [];
    const messages: string[] = [];
    let incertains = false;
    const ingredients = liens.map((l) => {
      const i = ing.get(l.ingredientId)!;
      const r = i.enRupture ? reacts.find((x) => x.ingredientId === i.id) : undefined;
      const remplacant = r?.remplacantId ? ing.get(r.remplacantId) : undefined;
      if (r && remplacant && !remplacant.enRupture) {
        // remplacé : ce sont les allergènes du remplaçant qui comptent
        remplacant.allergenes.forEach((a) => allergenes.add(a));
        messages.push(r.message);
      } else {
        i.allergenes.forEach((a) => allergenes.add(a));
        if (r && !r.remplacantId) { incertains = true; messages.push(r.message); }
        else if (i.enRupture && l.indispensable) ruptures.push({ ingredientId: i.id, nom: i.nom });
      }
      return { id: i.id, nom: i.nom, indispensable: l.indispensable, enRupture: i.enRupture, remplacePar: r && remplacant && !remplacant.enRupture ? remplacant.nom : null };
    }).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
    const groupes = d.groupes.filter((g) => g.platId === p.id).sort((a, b) => a.ordre - b.ordre).map((g) => {
      const options = d.options.filter((o) => o.groupeId === g.id).sort((a, b) => a.ordre - b.ordre).map((o) => {
        const i = o.ingredientId ? ing.get(o.ingredientId) : undefined;
        return { id: o.id, nom: o.nom, supplement: o.supplement, disponible: !i?.enRupture, allergenes: trier(i?.allergenes ?? []), ingredientId: o.ingredientId, _ing: i };
      });
      // un choix obligatoire qu'on ne peut plus faire désactive le plat
      if (options.filter((o) => o.disponible).length < g.choixMin)
        for (const o of options) if (!o.disponible && o._ing && !ruptures.some((r) => r.ingredientId === o._ing!.id)) ruptures.push({ ingredientId: o._ing.id, nom: o._ing.nom });
      return { id: g.id, nom: g.nom, choixMin: g.choixMin, choixMax: g.choixMax, options: options.map(({ _ing, ...o }) => o) };
    });
    const dispo = p.disponibilite ?? null, m = d.maintenant;
    const dansHoraire = !dispo || !m || ((!dispo.jours?.length || dispo.jours.includes(m.jour)) && (!dispo.de || m.heure >= dispo.de) && (!dispo.a || m.heure < dispo.a));
    const etat: Etat = !p.enVente ? "masque" : !dansHoraire ? "hors-horaire" : ruptures.length ? "desactive" : p.epuiseLe === d.aujourdhui ? "epuise" : "en-vente";
    return {
      id: p.id, categorieId: p.categorieId, nom: p.nom, description: p.description, photo: p.photo, poste: p.poste, familleTva: p.familleTva, ordre: p.ordre,
      prix: { surPlace: p.prixSurPlace, emporter: p.prixEmporter ?? p.prixSurPlace, livraison: p.prixLivraison ?? p.prixSurPlace },
      prixSaisis: { emporter: p.prixEmporter, livraison: p.prixLivraison }, epuise: p.epuiseLe === d.aujourdhui, enVente: p.enVente,
      reactivations: reacts.map((r) => ({ ingredientId: r.ingredientId, remplacantId: r.remplacantId, message: r.message })),
      disponibilite: dispo, traductions: Object.fromEntries((d.traductions ?? []).filter((t) => t.objetId === p.id).map((t) => [t.langue, { nom: t.nom, description: t.description }])),
      etat, commandable: etat === "en-vente", ruptures, message: etat === "en-vente" && messages.length ? [...new Set(messages)].join(" ") : null,
      ingredients, allergenes: trier(allergenes), allergenesRenseignes: liens.length > 0, allergenesIncertains: incertains, groupes,
    };
  });
}

/**
 * Ce que voit le client du restaurant. Un plat masqué n'apparaît jamais. Un plat indisponible (épuisé, ou désactivé par une rupture)
 * est retiré ou montré en gris, selon le réglage du restaurateur. Les options indisponibles sont retirées.
 */
export function pourClients(plats: PlatVu[], platsIndisponibles: "masques" | "gris", langue?: string) {
  // un plat masqué ou hors de ses horaires (le plat du midi, le soir) n'apparaît jamais
  return plats.filter((p) => p.etat !== "masque" && p.etat !== "hors-horaire" && (p.commandable || platsIndisponibles === "gris")).map((p) => ({
    id: p.id, categorieId: p.categorieId, nom: (langue && p.traductions[langue]?.nom) || p.nom, description: (langue && p.traductions[langue] ? p.traductions[langue]!.description : p.description), photo: p.photo, prix: p.prix, commandable: p.commandable, message: p.message,
    allergenes: p.allergenes, allergenesRenseignes: p.allergenesRenseignes, allergenesIncertains: p.allergenesIncertains,
    groupes: p.groupes.map((g) => ({ ...g, options: g.options.filter((o) => o.disponible).map(({ disponible, ingredientId, ...o }) => o) })),
  }));
}

/** La phrase envoyée à toute l'équipe : « Parmesan en rupture. Désactivés : risotto aux cèpes, salade César. » */
export function phraseRupture(ingredient: string, desactives: string[], optionsRetirees: string[]): string {
  const bas = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
  const morceaux = [`${ingredient} en rupture.`];
  if (desactives.length) morceaux.push(`Désactivés : ${desactives.map(bas).join(", ")}.`);
  if (optionsRetirees.length) morceaux.push(`Options retirées : ${optionsRetirees.map(bas).join(", ")}.`);
  if (!desactives.length && !optionsRetirees.length) morceaux.push("Aucun plat n'est touché.");
  return morceaux.join(" ");
}
