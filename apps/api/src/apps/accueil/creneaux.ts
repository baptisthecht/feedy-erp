/**
 * Le moteur Créneaux (M6), pour les réservations et la file d'attente : plages horaires, capacité, durée.
 * Aucune base de données ici : tout se calcule à partir de ce qu'on lui donne, pour être testé seul et réutilisé hors connexion.
 * Les heures d'une journée sont comptées en minutes depuis minuit, à l'heure de l'établissement (750 = 12:30).
 */
import { ecrireMontant, type Fermeture, type Horaires, ouverture } from "@feedy/core";

export const enMinutes = (heure: string): number => Number(heure.slice(0, 2)) * 60 + Number(heure.slice(3, 5));
export const enHeure = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const heureValide = (h: unknown): h is string => typeof h === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
export const dateValide = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

// ---------- Les réglages du restaurant (etablissements.reglages.reservations, .fileAttente). Une valeur absente ou mal formée prend sa valeur par défaut.

export interface Garantie { sorte: "acompte" | "empreinte"; aPartirDe: number; montantParCouvert: number; jours: number[] | null; annulationGratuiteHeures: number }
export interface ReglagesReservations {
  /** L'écart entre deux créneaux proposés, en minutes. */
  pas: number;
  /** La durée d'un repas selon le nombre de couverts : la première ligne dont « jusqua » suffit, sinon la dernière. */
  durees: { jusqua: number; minutes: number }[];
  /** En ligne, on ne réserve pas à moins de tant de minutes. */
  delaiMinimum: number;
  /** En ligne, on ne réserve pas plus de tant de jours à l'avance. */
  horizonJours: number;
  groupeMaxEnLigne: number;
  /** La dernière réservation d'un service commence au moins tant de minutes avant sa fin. */
  dernierAccueil: number;
  /** À partir de combien d'absences un client est signalé à l'équipe. */
  absencesSignalees: number;
  garantie: Garantie | null;
  rappel: { heuresAvant: number; canaux: ("email" | "sms")[] } | null;
}
const entier = (x: unknown, defaut: number, min: number, max: number): number => (typeof x === "number" && Number.isInteger(x) && x >= min && x <= max ? x : defaut);
const objet = (x: unknown): Record<string, unknown> => (typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

export function lireReglagesReservations(brut: unknown): ReglagesReservations {
  const r = objet(brut), g = r.garantie === null || r.garantie === undefined ? null : objet(r.garantie), rappel = r.rappel === null ? null : objet(r.rappel);
  const durees = (Array.isArray(r.durees) ? r.durees : []).map(objet).filter((d) => entier(d.jusqua, 0, 1, 500) && entier(d.minutes, 0, 15, 600))
    .map((d) => ({ jusqua: d.jusqua as number, minutes: d.minutes as number })).sort((a, b) => a.jusqua - b.jusqua);
  const canaux = (Array.isArray(rappel?.canaux) ? rappel.canaux : ["email"]).filter((c): c is "email" | "sms" => c === "email" || c === "sms");
  return {
    pas: entier(r.pas, 15, 5, 120),
    durees: durees.length ? durees : [{ jusqua: 2, minutes: 90 }, { jusqua: 6, minutes: 120 }, { jusqua: 500, minutes: 150 }],
    delaiMinimum: entier(r.delaiMinimum, 60, 0, 7 * 24 * 60), horizonJours: entier(r.horizonJours, 60, 1, 730), groupeMaxEnLigne: entier(r.groupeMaxEnLigne, 8, 1, 500),
    dernierAccueil: entier(r.dernierAccueil, 60, 0, 600), absencesSignalees: entier(r.absencesSignalees, 2, 1, 50),
    garantie: g && (g.sorte === "acompte" || g.sorte === "empreinte") && entier(g.montantParCouvert, 0, 1, 100_000_00)
      ? { sorte: g.sorte, aPartirDe: entier(g.aPartirDe, 1, 1, 500), montantParCouvert: g.montantParCouvert as number,
          jours: Array.isArray(g.jours) && g.jours.length ? g.jours.filter((j): j is number => Number.isInteger(j) && j >= 1 && j <= 7) : null,
          annulationGratuiteHeures: entier(g.annulationGratuiteHeures, 24, 0, 30 * 24) }
      : null,
    rappel: rappel ? { heuresAvant: entier(rappel.heuresAvant, 24, 1, 72), canaux } : null,
  };
}
export interface ReglagesFile { delaiMinutes: number; groupeMax: number }
export function lireReglagesFile(brut: unknown): ReglagesFile {
  const r = objet(brut);
  return { delaiMinutes: entier(r.delaiMinutes, 10, 1, 120), groupeMax: entier(r.groupeMax, 8, 1, 500) };
}

export function dureeDuRepas(r: ReglagesReservations, couverts: number): number {
  return (r.durees.find((d) => couverts <= d.jusqua) ?? r.durees[r.durees.length - 1]!).minutes;
}

// ---------- Les créneaux d'une journée

export interface TablePlan { id: string; nom: string; places: number }
/** Une table prise, de « debut » à « fin » (fin non comprise), en minutes depuis minuit du jour étudié ; peut déborder sur la veille ou le lendemain. */
export interface Occupation { tableId: string; debut: number; fin: number }
export interface Jour {
  date: string;
  /** 1 = lundi … 7 = dimanche. */
  jour: number;
  horaires?: Horaires;
  fermetures?: Fermeture[];
  /** L'heure qu'il est, en minutes depuis minuit de ce jour-là : négative si le jour est à venir, plus de 1440 s'il est passé. */
  maintenant: number;
}
export interface RefusCreneau { code: string; message: string }

/**
 * Peut-on réserver à cette heure ? Une réservation n'est possible que pendant un service ouvert, assez tôt avant sa fin,
 * et pas dans le passé. En ligne, il faut en plus respecter le délai minimum. Rend ce qui ne va pas, ou null.
 */
export function refusDuCreneau(j: Jour, r: ReglagesReservations, minutes: number, o: { enLigne: boolean }): RefusCreneau | null {
  const o2 = ouverture(j.horaires, j.fermetures, { date: j.date, jour: j.jour, heure: enHeure(minutes) });
  if (!o2) return { code: "horaires-manquants", message: "Les horaires d'ouverture ne sont pas encore saisis. Indiquez-les dans les réglages de l'établissement pour ouvrir les réservations." };
  if (!o2.ouvert) return { code: "ferme", message: o2.raison ? `Le restaurant est fermé ce jour-là (${o2.raison}). Choisissez une autre date.` : "Le restaurant n'est pas ouvert à cette heure. Choisissez une heure pendant un service." };
  // « jusqua » est la fin du service en cours
  if (enMinutes(o2.jusqua!) - minutes < r.dernierAccueil) return { code: "trop-tard-dans-le-service", message: `Le service se termine à ${o2.jusqua}. Choisissez une heure plus tôt.` };
  if (minutes < j.maintenant) return { code: "creneau-passe", message: "Cette heure est déjà passée. Choisissez une heure à venir." };
  if (o.enLigne && minutes < j.maintenant + r.delaiMinimum) return { code: "trop-proche", message: "Il est trop tard pour réserver cette heure en ligne. Choisissez une heure plus tardive, ou appelez le restaurant." };
  return null;
}

/** La plus petite table assez grande qui reste libre pendant toute la durée (règle A11-R1). Rend null s'il n'y en a pas. */
export function tableLibre(tables: TablePlan[], occupations: Occupation[], couverts: number, debut: number, fin: number): TablePlan | null {
  return tables.filter((t) => t.places >= couverts && !occupations.some((o) => o.tableId === t.id && o.debut < fin && debut < o.fin))
    .sort((a, b) => a.places - b.places || a.nom.localeCompare(b.nom, "fr", { numeric: true }))[0] ?? null;
}
/** Cette table précise est-elle libre pendant toute la durée ? */
export const estLibre = (occupations: Occupation[], tableId: string, debut: number, fin: number): boolean => !occupations.some((o) => o.tableId === tableId && o.debut < fin && debut < o.fin);

export interface Creneau { heure: string; libre: boolean }
/**
 * Les créneaux d'une journée pour un nombre de couverts : toutes les heures où l'on peut réserver, et pour chacune s'il reste une table.
 * Un créneau complet est rendu aussi (libre : false), pour proposer la liste d'attente.
 */
export function creneauxDuJour(j: Jour, r: ReglagesReservations, tables: TablePlan[], occupations: Occupation[], couverts: number, o: { enLigne: boolean }): Creneau[] {
  const duree = dureeDuRepas(r, couverts), creneaux: Creneau[] = [];
  for (const [de, a] of j.horaires?.[String(j.jour)] ?? [])
    for (let m = enMinutes(de); m < enMinutes(a); m += r.pas)
      if (!refusDuCreneau(j, r, m, o)) creneaux.push({ heure: enHeure(m), libre: !!tableLibre(tables, occupations, couverts, m, m + duree) });
  return creneaux;
}
/** Quand l'heure demandée est complète : les heures libres les plus proches, la plus proche d'abord (fonction A11-F13). */
export function creneauxProches(creneaux: Creneau[], heure: string, combien = 3): string[] {
  const m = enMinutes(heure);
  return creneaux.filter((c) => c.libre && c.heure !== heure).sort((a, b) => Math.abs(enMinutes(a.heure) - m) - Math.abs(enMinutes(b.heure) - m) || a.heure.localeCompare(b.heure)).slice(0, combien).map((c) => c.heure);
}

// ---------- La garantie contre les absences (acompte ou empreinte de carte)

export interface GarantieDemandee { sorte: "acompte" | "empreinte"; montant: number; annulationGratuiteHeures: number; politique: string }
/** La garantie demandée pour cette réservation, avec la politique d'annulation à afficher avant de réserver (règle A11-R3). Rend null s'il n'y en a pas. */
export function garantieDemandee(r: ReglagesReservations, couverts: number, jour: number, monnaie = "€"): GarantieDemandee | null {
  const g = r.garantie;
  if (!g || couverts < g.aPartirDe || (g.jours && !g.jours.includes(jour))) return null;
  const montant = g.montantParCouvert * couverts, somme = ecrireMontant(montant, monnaie);
  const delai = g.annulationGratuiteHeures === 0 ? "avant l'heure de la réservation" : `au moins ${g.annulationGratuiteHeures} heure${g.annulationGratuiteHeures > 1 ? "s" : ""} avant`;
  const politique = g.sorte === "acompte"
    ? `Un acompte de ${somme} est demandé pour garantir la table. Il est déduit de l'addition. Il vous est rendu si vous annulez ${delai}. Passé ce délai, ou si vous ne venez pas, il reste acquis au restaurant.`
    : `Une empreinte de carte est demandée pour garantir la table. Rien n'est prélevé si vous venez, ou si vous annulez ${delai}. Passé ce délai, ou si vous ne venez pas, ${somme} peuvent être prélevés.`;
  return { sorte: g.sorte, montant, annulationGratuiteHeures: g.annulationGratuiteHeures, politique };
}

// ---------- Le temps d'attente de la file

export interface TableEnSalle { id: string; places: number; /** Depuis combien de minutes la table est occupée ; null si elle est libre. */ occupeeDepuis: number | null }
const mediane = (xs: number[]): number => { const t = [...xs].sort((a, b) => a - b), m = Math.floor(t.length / 2); return t.length % 2 ? t[m]! : (t[m - 1]! + t[m]!) / 2; };

/**
 * Le temps d'attente estimé d'un groupe, en minutes (règle A16-R1). Il vient du rythme réel des tables : la durée médiane des derniers repas,
 * et depuis combien de temps chaque table est occupée. Les groupes arrivés avant passent d'abord, chacun sur la première table de sa taille qui se libère.
 * Rend null quand on ne peut rien dire d'honnête : aucun repas terminé pour mesurer le rythme, ou aucune table assez grande.
 */
export function attenteEstimee(p: { couverts: number; devant: number[]; tables: TableEnSalle[]; dureesReelles: number[] }): number | null {
  if (!p.tables.some((t) => t.places >= p.couverts)) return null;
  const libres = p.tables.filter((t) => t.occupeeDepuis === null);
  // une table libre de la bonne taille et personne devant : pas d'attente, pas besoin de rythme
  if (!p.devant.length && libres.some((t) => t.places >= p.couverts)) return 0;
  if (!p.dureesReelles.length) return null;
  const duree = mediane(p.dureesReelles);
  // dans combien de minutes chaque table devrait se libérer ; une table qui dépasse déjà la durée habituelle est attendue « bientôt »
  const liberation = new Map(p.tables.map((t) => [t.id, t.occupeeDepuis === null ? 0 : Math.max(5, duree - t.occupeeDepuis)]));
  const prendre = (couverts: number): number | null => {
    const t = p.tables.filter((x) => x.places >= couverts).sort((a, b) => liberation.get(a.id)! - liberation.get(b.id)! || a.places - b.places)[0];
    if (!t) return null;
    const quand = liberation.get(t.id)!;
    liberation.set(t.id, quand + duree);
    return quand;
  };
  for (const c of p.devant) prendre(c);
  const quand = prendre(p.couverts);
  return quand === null ? null : Math.ceil(quand / 5) * 5;
}
