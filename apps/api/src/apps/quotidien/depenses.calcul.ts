/**
 * Le calcul des dépenses (A39). Aucune base de données ici. Tous les montants sont en centimes, hors taxes.
 * C'est un outil de pilotage, pas la comptabilité officielle (règle A39-R2) : il ne remplace ni le plan comptable, ni la déclaration de TVA, ni le comptable.
 */
import { ajouterJours } from "../gestion/periode.js";

export type SorteCharge = "fixe" | "variable";
export type Frequence = "mensuelle" | "trimestrielle" | "annuelle";
export interface CategorieLue { id: string; nom: string; sorte: SorteCharge }
export interface ChargeLue { id: string; categorieId: string; libelle: string; montant: number; jour: string }
export interface RecurrenteLue { id: string; categorieId: string; libelle: string; montant: number; frequence: Frequence; jourDuMois: number; debut: string; fin: string | null }
export interface ChargeVue { origine: "saisie" | "recurrente"; id: string; categorieId: string; categorie: string; sorte: SorteCharge; libelle: string; montant: number; jour: string }

/** Les catégories proposées à un établissement neuf (réglage « catégories de charges », A39). */
export const CATEGORIES_PAR_DEFAUT: { nom: string; sorte: SorteCharge }[] = [
  { nom: "Loyer", sorte: "fixe" }, { nom: "Assurances", sorte: "fixe" }, { nom: "Abonnements", sorte: "fixe" }, { nom: "Frais bancaires", sorte: "fixe" },
  { nom: "Énergie", sorte: "variable" }, { nom: "Eau", sorte: "variable" }, { nom: "Entretien et réparations", sorte: "variable" }, { nom: "Communication", sorte: "variable" }, { nom: "Autres charges", sorte: "variable" },
];

export const moisValide = (m: unknown): m is string => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export const moisDe = (jour: string): string => jour.slice(0, 7);
export const joursDuMois = (mois: string): number => new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).getUTCDate();
export const periodeDuMois = (mois: string): { du: string; au: string } => ({ du: `${mois}-01`, au: `${mois}-${String(joursDuMois(mois)).padStart(2, "0")}` });
export const moisPrecedent = (mois: string): string => moisDe(ajouterJours(`${mois}-01`, -1));
const rangDuMois = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));

/** Les charges qui reviennent, rendues pour un mois : une ligne par échéance qui tombe dans ce mois. */
export function recurrentesDuMois(mois: string, rec: RecurrenteLue[]): ChargeLue[] {
  const jour = (r: RecurrenteLue) => `${mois}-${String(r.jourDuMois).padStart(2, "0")}`;
  return rec.filter((r) => {
    const ecart = rangDuMois(mois) - rangDuMois(moisDe(r.debut));
    if (ecart < 0 || jour(r) < r.debut || (r.fin !== null && jour(r) > r.fin)) return false;
    return r.frequence === "mensuelle" || (r.frequence === "trimestrielle" && ecart % 3 === 0) || (r.frequence === "annuelle" && ecart % 12 === 0);
  }).map((r) => ({ id: r.id, categorieId: r.categorieId, libelle: r.libelle, montant: r.montant, jour: jour(r) }));
}
/** Toutes les charges d'un mois : celles qu'on a saisies et celles qui reviennent, chacune avec sa catégorie. */
export function chargesDuMois(mois: string, saisies: ChargeLue[], rec: RecurrenteLue[], categories: CategorieLue[]): ChargeVue[] {
  const cat = new Map(categories.map((c) => [c.id, c])), vue = (origine: ChargeVue["origine"]) => (c: ChargeLue): ChargeVue => ({ origine, id: c.id, categorieId: c.categorieId, categorie: cat.get(c.categorieId)?.nom ?? "Sans catégorie", sorte: cat.get(c.categorieId)?.sorte ?? "variable", libelle: c.libelle, montant: c.montant, jour: c.jour });
  return [...saisies.filter((c) => moisDe(c.jour) === mois).map(vue("saisie")), ...recurrentesDuMois(mois, rec).map(vue("recurrente"))].sort((a, b) => a.jour.localeCompare(b.jour) || a.libelle.localeCompare(b.libelle, "fr"));
}

export interface EntreeResultat {
  ventes: { ttc: number; tva: number; ht: number; additions: number };
  matieres: { commandeId: string; numero: number; fournisseur: string; jour: string; total: number; facture: { numero: string; montant: number | null } | null }[];
  personnel: { montant: number; source: "saisie" | "planning" | "aucune"; detail: Record<string, number>; sansTaux: string[] };
  charges: ChargeVue[];
}
/**
 * Le résultat du mois (règle A39-R1) : ventes - matières - personnel - autres charges, avec le détail de chaque ligne.
 * Les ventes sont le chiffre d'affaires hors taxes des Chiffres ; les matières, les livraisons reçues au prix reçu, hors taxes (Achats) ;
 * le personnel, la paie saisie ou à défaut le coût du planning ; les autres charges, par catégorie. Ce qui s'affiche s'additionne au centime.
 */
export function calculerResultat(e: EntreeResultat) {
  const matieres = e.matieres.reduce((s, m) => s + m.total, 0), autres = e.charges.reduce((s, c) => s + c.montant, 0);
  const parCategorie = new Map<string, { categorieId: string; categorie: string; sorte: SorteCharge; montant: number; lignes: ChargeVue[] }>();
  for (const c of e.charges) {
    const x = parCategorie.get(c.categorieId) ?? { categorieId: c.categorieId, categorie: c.categorie, sorte: c.sorte, montant: 0, lignes: [] };
    x.montant += c.montant; x.lignes.push(c); parCategorie.set(c.categorieId, x);
  }
  const resultat = e.ventes.ht - matieres - e.personnel.montant - autres;
  return {
    lignes: {
      ventes: { montant: e.ventes.ht, ttc: e.ventes.ttc, tva: e.ventes.tva, additions: e.ventes.additions },
      matieres: { montant: matieres, livraisons: e.matieres },
      personnel: { montant: e.personnel.montant, source: e.personnel.source, detail: e.personnel.detail, sansTaux: e.personnel.sansTaux },
      autresCharges: { montant: autres, parCategorie: [...parCategorie.values()].sort((a, b) => b.montant - a.montant || a.categorie.localeCompare(b.categorie, "fr")) },
    },
    resultat, margePourcent: e.ventes.ht > 0 ? Math.round((resultat * 1000) / e.ventes.ht) / 10 : null,
  };
}
export type ResultatDuMois = ReturnType<typeof calculerResultat>;

/**
 * Le seuil de rentabilité du mois (fonction A39-F7) : les charges fixes (personnel compris) divisées par la part de chaque euro vendu qui reste après les matières et les charges variables.
 * Le taux est celui des ventes du mois jusqu'à aujourd'hui. On compare les ventes au seuil au prorata des jours écoulés : à la mi-mois, on sait si l'on est au-dessus ou en dessous (A39-C1).
 */
export function seuilDeRentabilite(o: { mois: string; aujourdhui: string; ventes: number; matieres: number; chargesVariables: number; chargesFixes: number }) {
  const total = joursDuMois(o.mois), ecoules = o.aujourdhui < `${o.mois}-01` ? 0 : o.aujourdhui > periodeDuMois(o.mois).au ? total : Number(o.aujourdhui.slice(8));
  const base = { mois: o.mois, joursEcoules: ecoules, joursDuMois: total, chargesFixes: o.chargesFixes, ventes: o.ventes };
  if (ecoules === 0) return { ...base, calculable: false as const, raison: "Le mois n'a pas commencé : pas encore de ventes pour calculer un seuil." };
  if (o.ventes <= 0) return { ...base, calculable: false as const, raison: "Pas encore de ventes ce mois-ci : le seuil se calcule dès les premières ventes." };
  const marge = o.ventes - o.matieres - o.chargesVariables, taux = Math.round((marge * 1000) / o.ventes);
  if (marge <= 0) return { ...base, calculable: false as const, raison: "Les matières et les charges variables dépassent déjà les ventes : aucun niveau de ventes ne couvre les charges fixes à ce rythme." };
  const seuilMois = Math.ceil((o.chargesFixes * 1000) / taux), seuilAuJour = Math.ceil((seuilMois * ecoules) / total);
  return {
    ...base, calculable: true as const, margeSurCoutsVariablesPermille: taux, seuilMois, seuilAuJour,
    position: o.ventes >= seuilAuJour ? ("au-dessus" as const) : ("en-dessous" as const), ecart: o.ventes - seuilAuJour,
    projectionFinDeMois: Math.round((o.ventes * total) / ecoules),
  };
}

export interface SortieDatee { jour: string; libelle: string; montant: number }
/**
 * Une prévision de trésorerie simple, semaine par semaine : le solde saisi, les ventes et les achats de la moyenne des quatre dernières semaines, le personnel d'un mois moyen,
 * les charges saisies en moyenne, et les charges qui reviennent à leur date. Pas de TVA, pas d'emprunts, pas d'encaissements différés : un repère, pas un plan de financement.
 */
export function projeterTresorerie(o: { solde: number; aujourdhui: string; semaines: number; ventesHebdo: number; matieresHebdo: number; personnelHebdo: number; chargesSaisiesHebdo: number; echeances: SortieDatee[] }) {
  let solde = o.solde;
  const semaines = Array.from({ length: o.semaines }, (_, i) => {
    const du = ajouterJours(o.aujourdhui, i * 7), au = ajouterJours(du, 6), echues = o.echeances.filter((x) => x.jour >= du && x.jour <= au);
    const charges = echues.reduce((s, x) => s + x.montant, 0), sorties = o.matieresHebdo + o.personnelHebdo + o.chargesSaisiesHebdo + charges;
    solde += o.ventesHebdo - sorties;
    return { du, au, entrees: o.ventesHebdo, sorties: { matieres: o.matieresHebdo, personnel: o.personnelHebdo, chargesMoyennes: o.chargesSaisiesHebdo, chargesQuiReviennent: charges, total: sorties }, echeances: echues, soldeFin: solde };
  });
  return { soldeDepart: o.solde, semaines, premiereSemaineNegative: semaines.find((s) => s.soldeFin < 0)?.du ?? null };
}
