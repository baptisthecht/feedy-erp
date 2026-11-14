/** Le calcul des heures pointées : durée, pauses, retard, écart avec le planning, arrondi, heures supplémentaires. Aucune base de données ici. */

export interface PointageCalc { arrivee: Date; depart: Date | null; pauses: { debut: Date; fin: Date | null }[]; pauseCorrigee?: number | null }
export interface Prevu { debut: Date; fin: Date; pauseMinutes: number }
export interface ReglagesCalcul {
  /** Un retard de cette durée ou moins ne compte pas : la personne est comptée depuis l'heure prévue. En minutes. */
  toleranceRetard: number;
  /** Les heures comptées sont arrondies au plus proche multiple (5, 10, 15 minutes). 0 : pas d'arrondi. */
  arrondi: number;
}
export interface Heures {
  enCours: boolean;
  /** De l'arrivée au départ, sans rien retirer. */
  minutesPresence: number;
  minutesPause: number;
  /** Présence moins les pauses, tolérance de retard appliquée. */
  minutesTravaillees: number;
  /** Les minutes qui comptent : travaillées, puis arrondies. */
  minutesComptees: number;
  minutesPrevues: number | null;
  /** Retard à l'arrivée, au-delà de la tolérance. */
  retard: number;
  departAnticipe: number;
  /** Comptées moins prévues. Rien sans créneau prévu. */
  ecart: number | null;
}

const MIN = 60_000;
const minutes = (de: Date, a: Date) => Math.max(0, Math.floor((a.getTime() - de.getTime()) / MIN));
export const arrondir = (m: number, pas: number): number => pas > 0 ? Math.round(m / pas) * pas : m;

export function heuresPointees(p: PointageCalc, prevu: Prevu | null, r: ReglagesCalcul, maintenant: Date = new Date()): Heures {
  const fin = p.depart ?? (maintenant > p.arrivee ? maintenant : p.arrivee);
  const retardBrut = prevu ? minutes(prevu.debut, p.arrivee) : 0;
  const tolere = retardBrut > 0 && retardBrut <= r.toleranceRetard;
  const retard = tolere ? 0 : retardBrut;
  const debutCompte = tolere ? prevu!.debut : p.arrivee;
  const pausesPointees = p.pauses.reduce((s, x) => s + minutes(x.debut < p.arrivee ? p.arrivee : x.debut, (x.fin ?? fin) > fin ? fin : (x.fin ?? fin)), 0);
  const minutesPause = p.pauseCorrigee ?? pausesPointees;
  const minutesTravaillees = Math.max(0, minutes(debutCompte, fin) - minutesPause);
  const minutesComptees = arrondir(minutesTravaillees, r.arrondi);
  const minutesPrevues = prevu ? Math.max(0, minutes(prevu.debut, prevu.fin) - prevu.pauseMinutes) : null;
  return {
    enCours: !p.depart, minutesPresence: minutes(p.arrivee, fin), minutesPause, minutesTravaillees, minutesComptees, minutesPrevues, retard,
    departAnticipe: prevu && p.depart ? minutes(p.depart, prevu.fin) : 0,
    ecart: minutesPrevues === null || !p.depart ? null : minutesComptees - minutesPrevues,
  };
}

/** Le total d'une semaine et ses heures supplémentaires : ce qui dépasse la durée du contrat (ou, à défaut, le seuil du pays). */
export function totalSemaine(minutesParJour: number[], seuil: number): { minutes: number; supplementaires: number } {
  const total = minutesParJour.reduce((a, b) => a + b, 0);
  return { minutes: total, supplementaires: Math.max(0, total - seuil) };
}

export interface Position { lat: number; lon: number }
/** La distance entre deux points, en mètres. */
export function distance(a: Position, b: Position): number {
  const rad = (x: number) => (x * Math.PI) / 180, R = 6_371_000;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
/** La personne est-elle au restaurant ? (pointage sur téléphone, seulement sur place : fonction A28-F6) */
export const surPlace = (position: Position, lieu: Position & { rayon: number }): boolean => distance(position, lieu) <= lieu.rayon;
