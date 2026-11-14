/**
 * Le calcul de la Paie (A30) : assembler le récapitulatif du mois, repérer les anomalies, écrire le fichier d'export. Aucune base de données ici.
 * Feedy prépare les éléments de paie, il ne calcule pas les fiches de paie (règle A30-R1) : rien ici ne multiplie une heure par un taux.
 */
import { enCsv, montantCsv } from "../gestion/csv.js";
import { ajouterJours, joursEntre, lundiDe } from "../equipe/temps.js";

export const MOIS = /^\d{4}-(0[1-9]|1[0-2])$/;
export const estMois = (m: unknown): m is string => typeof m === "string" && MOIS.test(m);

/** Le premier et le dernier jour d'un mois, et les lundis des semaines qui le touchent (la première semaine peut commencer le mois d'avant). */
export function bornesDuMois(mois: string): { premier: string; dernier: string; lundis: string[] } {
  const [a, m] = mois.split("-").map(Number), premier = `${mois}-01`, dernier = new Date(Date.UTC(a!, m!, 0)).toISOString().slice(0, 10);
  const lundis: string[] = [];
  for (let l = lundiDe(premier); l <= dernier; l = ajouterJours(l, 7)) lundis.push(l);
  return { premier, dernier, lundis };
}
/** Le mois est-il terminé à cette date (jour local du restaurant, « 2026-11-14 ») ? On ne clôture pas un mois en cours. */
export const moisTermine = (mois: string, aujourdhui: string): boolean => bornesDuMois(mois).dernier < aujourdhui;

/** Combien de jours d'une période tombent dans le mois. Jours calendaires : le planning de chacun dit seul quels jours étaient travaillés. */
export function joursDansMois(du: string, au: string, mois: string): number {
  const { premier, dernier } = bornesDuMois(mois), a = du > premier ? du : premier, b = au < dernier ? au : dernier;
  return a > b ? 0 : joursEntre(a, b) + 1;
}

export type SorteAbsence = "conge" | "maladie" | "absence" | "recuperation";
export interface Absences { conge: number; maladie: number; absence: number; recuperation: number }

export interface Entree {
  mois: string;
  /** Les heures validées du mois, personne par personne (Pointage). Minutes comptées dans le mois, dont les supplémentaires (rattachées au mois où la semaine finit). */
  heures: { ficheId: string; nom: string; minutes: number; supplementaires: number; jours: number }[];
  /** Toute l'équipe, avec son contrat. */
  fiches: { ficheId: string; nom: string; contrat: string | null }[];
  /** Les pointages du mois qui ne sont pas encore bons : jours non validés, jours sans départ. */
  pointages: { ficheId: string; jour: string; valide: boolean; enCours: boolean }[];
  conges: { ficheId: string; sorte: SorteAbsence; du: string; au: string; statut: string }[];
  pourboires: { ficheId: string; part: number }[];
  variables: { ficheId: string; sorte: "nuit" | "ferie" | "repas" | "prime"; quantite: number }[];
}
export interface LignePaie {
  ficheId: string; nom: string; contrat: string | null;
  joursTravailles: number;
  /** En minutes : le fichier les écrit en heures. */
  minutesNormales: number; minutesSupplementaires: number; minutesNuit: number;
  joursFeries: number; repas: number; primes: number;
  absences: Absences;
  pourboires: number;
}
export interface Recapitulatif { mois: string; lignes: LignePaie[]; totaux: Omit<LignePaie, "ficheId" | "nom" | "contrat" | "absences"> & { absences: Absences } }

const aucune = (): Absences => ({ conge: 0, maladie: 0, absence: 0, recuperation: 0 });

/**
 * Le récapitulatif du mois : une ligne par personne qui a travaillé, été absente ou touché une variable.
 * Heures normales = heures validées moins les supplémentaires (jamais en dessous de zéro : une semaine à cheval sur deux mois rattache ses supplémentaires au mois où elle finit).
 */
export function assembler(e: Entree): Recapitulatif {
  const par = new Map<string, LignePaie>();
  const ligne = (ficheId: string, nom?: string): LignePaie => {
    let l = par.get(ficheId);
    if (!l) {
      const f = e.fiches.find((x) => x.ficheId === ficheId);
      par.set(ficheId, l = { ficheId, nom: f?.nom ?? nom ?? "Ancien membre", contrat: f?.contrat ?? null, joursTravailles: 0, minutesNormales: 0, minutesSupplementaires: 0, minutesNuit: 0, joursFeries: 0, repas: 0, primes: 0, absences: aucune(), pourboires: 0 });
    }
    return l;
  };
  for (const h of e.heures) { const l = ligne(h.ficheId, h.nom); l.joursTravailles = h.jours; l.minutesSupplementaires = h.supplementaires; l.minutesNormales = Math.max(0, h.minutes - h.supplementaires); }
  for (const c of e.conges) if (c.statut === "accepte") { const n = joursDansMois(c.du, c.au, e.mois); if (n) ligne(c.ficheId).absences[c.sorte] += n; }
  for (const p of e.pourboires) if (p.part > 0) ligne(p.ficheId).pourboires += p.part;
  for (const v of e.variables) {
    const l = ligne(v.ficheId);
    if (v.sorte === "nuit") l.minutesNuit += v.quantite; else if (v.sorte === "ferie") l.joursFeries += v.quantite; else if (v.sorte === "repas") l.repas += v.quantite; else l.primes += v.quantite;
  }
  const lignes = [...par.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  const totaux = { joursTravailles: 0, minutesNormales: 0, minutesSupplementaires: 0, minutesNuit: 0, joursFeries: 0, repas: 0, primes: 0, pourboires: 0, absences: aucune() };
  for (const l of lignes) {
    for (const k of ["joursTravailles", "minutesNormales", "minutesSupplementaires", "minutesNuit", "joursFeries", "repas", "primes", "pourboires"] as const) totaux[k] += l[k];
    for (const k of Object.keys(totaux.absences) as (keyof Absences)[]) totaux.absences[k] += l.absences[k];
  }
  return { mois: e.mois, lignes, totaux };
}

export type SorteAnomalie = "semaine-non-validee" | "pointage-sans-depart" | "fiche-sans-contrat";
export interface Anomalie {
  sorte: SorteAnomalie; ficheId: string; nom: string;
  /** Une anomalie bloquante empêche la clôture ; une autre est un avertissement. */
  bloquante: boolean;
  message: string; jours?: string[];
}
const nomDuJour = (j: string) => j.split("-").reverse().join("/");

/** Les anomalies à régler avant d'envoyer la paie (A30-F4) : semaine non validée, pointage sans départ, fiche sans contrat. */
export function controler(e: Entree): Anomalie[] {
  const noms = new Map(e.fiches.map((f) => [f.ficheId, f.nom]));
  const nom = (id: string) => noms.get(id) ?? "Ancien membre";
  const sortie: Anomalie[] = [];
  const parPersonne = new Map<string, Entree["pointages"]>();
  for (const p of e.pointages) parPersonne.set(p.ficheId, [...(parPersonne.get(p.ficheId) ?? []), p]);
  for (const [ficheId, ps] of parPersonne) {
    const sans = ps.filter((p) => p.enCours).map((p) => p.jour).sort();
    if (sans.length) sortie.push({ sorte: "pointage-sans-depart", ficheId, nom: nom(ficheId), bloquante: true, jours: sans, message: `${nom(ficheId)} a un pointage sans départ le ${sans.map(nomDuJour).join(", ")}. Ajoutez l'heure de départ dans le Pointage.` });
    const semaines = [...new Set(ps.filter((p) => !p.valide && !p.enCours).map((p) => lundiDe(p.jour)))].sort();
    if (semaines.length) sortie.push({ sorte: "semaine-non-validee", ficheId, nom: nom(ficheId), bloquante: true, jours: semaines, message: `Les heures de ${nom(ficheId)} ne sont pas validées pour la semaine du ${semaines.map(nomDuJour).join(", ")}. Validez la semaine dans le Pointage.` });
  }
  // une fiche sans contrat gêne le prestataire de paie : on le dit pour tous ceux qui ont des heures ou des absences ce mois-ci
  const concernes = new Set([...e.heures.map((h) => h.ficheId), ...e.pointages.map((p) => p.ficheId), ...e.conges.filter((c) => c.statut === "accepte" && joursDansMois(c.du, c.au, e.mois) > 0).map((c) => c.ficheId)]);
  for (const f of e.fiches) if (concernes.has(f.ficheId) && !f.contrat?.trim())
    sortie.push({ sorte: "fiche-sans-contrat", ficheId: f.ficheId, nom: f.nom, bloquante: false, message: `La fiche de ${f.nom} n'a pas de contrat. Indiquez-le dans l'Équipe : le prestataire de paie en aura besoin.` });
  return sortie.sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.sorte.localeCompare(b.sorte));
}

/** Des minutes en heures décimales pour un tableur français : 450 minutes = « 7,50 ». */
export const heuresCsv = (minutes: number): string => montantCsv(Math.round((minutes * 100) / 60));

/**
 * Le format d'export générique : un fichier CSV, une ligne par personne, point-virgule entre les colonnes, heures décimales.
 * Les formats des prestataires de paie (secrétariats sociaux, logiciels) ne sont pas connus : ce fichier est un format de Feedy, à adapter quand un prestataire sera choisi.
 */
export const FORMAT_GENERIQUE = {
  nom: "generique",
  version: 1,
  description: "Une ligne par personne. Séparateur point-virgule, encodage UTF-8, décimale en virgule, heures en heures décimales (7,50 = 7 h 30), montants en euros sans symbole.",
  colonnes: ["Mois", "Employé", "Contrat", "Jours travaillés", "Heures normales", "Heures supplémentaires", "Heures de nuit", "Jours fériés travaillés", "Repas",
    "Jours de congé", "Jours de maladie", "Jours d'absence", "Jours de récupération", "Primes", "Pourboires"],
} as const;

export function exporter(r: Recapitulatif): string {
  const ligne = (l: Pick<LignePaie, "joursTravailles" | "minutesNormales" | "minutesSupplementaires" | "minutesNuit" | "joursFeries" | "repas" | "absences" | "primes" | "pourboires">) =>
    [l.joursTravailles, heuresCsv(l.minutesNormales), heuresCsv(l.minutesSupplementaires), heuresCsv(l.minutesNuit), l.joursFeries, l.repas, l.absences.conge, l.absences.maladie, l.absences.absence, l.absences.recuperation, montantCsv(l.primes), montantCsv(l.pourboires)];
  return enCsv([...FORMAT_GENERIQUE.colonnes], [...r.lignes.map((l) => [r.mois, l.nom, l.contrat, ...ligne(l)]), [r.mois, "Total", "", ...ligne(r.totaux)]]);
}
