/** Lire l'état d'une table : son mot, sa couleur, son icône. Sert au Service et au Plan de salle. Jamais la couleur seule. */
import { Armchair, BellRing, Check, CircleCheck, CookingPot, type LucideIcon, Receipt, Smartphone, TriangleAlert, Utensils } from "lucide-react";
import { couverts, type TableVue } from "./formes";

export interface Etiquette { texte: string; sorte: "positive" | "warning" | "alert"; icone: LucideIcon }
export interface TableLue { mot: string; detail: string; etiquettes: Etiquette[]; icone: LucideIcon; pastel: number; /** La classe d'état du plan (fd-spot). */ spot: string; aEnvoyer: boolean }

export function lireTable(t: TableVue, enRetard = false): TableLue {
  const c = t.commande;
  if (!c) return { mot: "Libre", detail: `${t.places} places`, etiquettes: [], icone: Armchair, pastel: 7, spot: "", aEnvoyer: false };
  let lue: Omit<TableLue, "detail" | "aEnvoyer"> & { suite: string };
  if (t.etat === "reglee") lue = { mot: "Réglée", suite: "réglée, à libérer", etiquettes: [{ texte: "Réglée", sorte: "positive", icone: CircleCheck }], icone: CircleCheck, pastel: 1, spot: " st-spot-reglee" };
  else if (t.etat === "addition-demandee") lue = { mot: "Addition", suite: "addition demandée", etiquettes: [{ texte: "Addition", sorte: "warning", icone: Receipt }], icone: Receipt, pastel: 3, spot: " is-bill" };
  else if (t.etat === "a-servir") lue = { mot: "Prêt", suite: "à servir", etiquettes: [{ texte: "Prêt", sorte: "positive", icone: Check }], icone: Check, pastel: 1, spot: " is-ready" };
  else if (enRetard) lue = { mot: "En retard", suite: `plats depuis ${c.minutes} min`, etiquettes: [], icone: TriangleAlert, pastel: 6, spot: " is-late" };
  else if (c.aEnvoyer > 0) lue = { mot: "À envoyer", suite: "à envoyer", etiquettes: [], icone: Utensils, pastel: 2, spot: " is-busy" };
  else if (c.enCuisine > 0) lue = { mot: "En cuisine", suite: "en cuisine", etiquettes: [], icone: CookingPot, pastel: 4, spot: " is-busy" };
  else lue = { mot: "Occupée", suite: `depuis ${c.minutes} min`, etiquettes: [], icone: Utensils, pastel: 2, spot: " is-busy" };
  const etiquettes = [...lue.etiquettes];
  if (enRetard) etiquettes.unshift({ texte: "En retard", sorte: "alert", icone: TriangleAlert });
  if (c.aValider > 0) etiquettes.push({ texte: "À valider", sorte: "warning", icone: Smartphone });
  if (c.appels > 0) etiquettes.push({ texte: "Appel", sorte: "warning", icone: BellRing });
  const suite = c.aValider > 0 && t.etat === "occupee" ? "commande d’un client à valider" : c.appels > 0 && t.etat === "occupee" && !enRetard ? "un client vous appelle" : lue.suite;
  return { mot: lue.mot, detail: `${couverts(c.couverts)}, ${suite}`, etiquettes, icone: lue.icone, pastel: lue.pastel, spot: lue.spot, aEnvoyer: c.aEnvoyer > 0 };
}

/** Où mène une table ouverte : l'addition quand elle est demandée ou réglée, la prise de commande sinon. */
export const versTable = (t: TableVue) => !t.commande ? "/plan" : t.etat === "reglee" || t.etat === "addition-demandee" ? `/commandes/${t.commande.id}/addition` : `/commandes/${t.commande.id}`;
