/**
 * Les règles des Hôtels (A48), sans base de données : quels repas la formule comprend, un repas compris est-il encore à prendre,
 * le nom correspond-il au séjour, quel séjour est en cours, la note de la chambre.
 */
import type { Formule, Repas } from "./schema.js";

export const FORMULES: { cle: Formule; libelle: string }[] = [
  { cle: "chambre-seule", libelle: "Chambre seule" }, { cle: "petit-dejeuner", libelle: "Petit-déjeuner compris" },
  { cle: "demi-pension", libelle: "Demi-pension" }, { cle: "pension-complete", libelle: "Pension complète" },
];
export const REPAS: { cle: Repas; libelle: string }[] = [{ cle: "petit-dejeuner", libelle: "Petit-déjeuner" }, { cle: "dejeuner", libelle: "Déjeuner" }, { cle: "diner", libelle: "Dîner" }];
/** Les repas que comprend chaque formule : le petit-déjeuner, puis le dîner en demi-pension, puis le déjeuner en pension complète. */
const COMPRIS: Record<Formule, Repas[]> = { "chambre-seule": [], "petit-dejeuner": ["petit-dejeuner"], "demi-pension": ["petit-dejeuner", "diner"], "pension-complete": ["petit-dejeuner", "dejeuner", "diner"] };
export const repasCompris = (f: Formule): Repas[] => COMPRIS[f];

/** Ce repas est-il compris dans le séjour, ou en supplément ? Un repas compris ne l'est qu'une fois par jour (règle A48-R2) ; la deuxième commande du jour est un supplément. */
export function decider(o: { formule: Formule; repas: Repas | null; dejaPris: { jour: string; repas: Repas | null }[]; jour: string }): { compris: boolean; raison: string } {
  if (!o.repas) return { compris: false, raison: "Aucun repas du séjour n'est demandé : la commande est en supplément." };
  if (!COMPRIS[o.formule].includes(o.repas)) return { compris: false, raison: "Ce repas n'est pas compris dans la formule du séjour : il est en supplément." };
  if (o.dejaPris.some((p) => p.jour === o.jour && p.repas === o.repas)) return { compris: false, raison: "Ce repas a déjà été pris aujourd'hui : il est en supplément." };
  return { compris: true, raison: "Repas compris dans le séjour." };
}

/** Sans accents, en minuscules, espaces simples : « Éloïse  DE-Vries » devient « eloise de vries ». */
export const normaliser = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/**
 * Règle A48-R1 : le nom saisi correspond au séjour. On accepte le nom complet, ou le nom de famille seul, ou les mots du nom dans le désordre ;
 * pas un prénom qui ne dit pas qui paie ni un morceau trop court.
 */
export function nomCorrespond(saisi: string, enregistre: string): boolean {
  const a = normaliser(saisi).split(" ").filter(Boolean), b = normaliser(enregistre).split(" ").filter(Boolean);
  if (!a.length || !b.length || a.join("").length < 3) return false;
  if (a.join(" ") === b.join(" ")) return true;
  const famille = b[b.length - 1]!;
  return a.every((m) => b.includes(m)) && a.includes(famille);
}

export interface SejourLu { id: string; chambreId: string; arrivee: string; depart: string; termine: boolean }
/** Le séjour en cours d'une chambre un jour donné : arrivé, pas parti, pas terminé. Le jour du départ compte encore (le client règle avant de partir). */
export function sejourEnCours<T extends SejourLu>(sejours: T[], chambreId: string, jour: string): T | undefined {
  return sejours.filter((s) => s.chambreId === chambreId && !s.termine && s.arrivee <= jour && jour <= s.depart).sort((a, b) => b.arrivee.localeCompare(a.arrivee))[0];
}

export interface PorteeLue { id: string; sorte: "porte" | "compris"; montant: number; repas: Repas | null; jour: string; libelle: string; le: Date; envoye: boolean }
/** La note de la chambre : ce qui a été porté dessus (ventes), à part ce qui était compris dans le séjour (jamais additionné aux ventes). */
export function noteDeChambre(portees: PorteeLue[]) {
  const portes = portees.filter((p) => p.sorte === "porte"), compris = portees.filter((p) => p.sorte === "compris");
  const parRepas = Object.fromEntries(REPAS.map((r) => [r.cle, compris.filter((p) => p.repas === r.cle).length]));
  return { lignes: portes, total: portes.reduce((a, p) => a + p.montant, 0), compris: { repas: compris, nombre: compris.length, valeur: compris.reduce((a, p) => a + p.montant, 0), parRepas }, nonEnvoyees: portes.filter((p) => !p.envoye).length };
}
