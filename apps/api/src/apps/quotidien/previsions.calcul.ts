/**
 * Le calcul des prévisions (A41). Aucune base de données ici : on donne l'historique, les réservations, les jours fériés et les événements, on reçoit une fourchette.
 *
 * La méthode, volontairement simple et lisible : pour un jour donné, on prend les mêmes jours de la semaine des douze dernières semaines
 * (les jours fériés mis de côté, ils faussent la moyenne), on garde la valeur du milieu (la médiane) et on donne une fourchette du cinquième le plus bas
 * au cinquième le plus haut. Les réservations déjà prises sont un plancher. Un événement local déplace la fourchette du pourcentage que le gérant a choisi.
 * Pas de météo : `ajustements` est la prise où la brancher (le service y met ce que lui donne une source extérieure, quand il y en aura une).
 */
import { ajouterJours, jourDeLaSemaine, nomDuJour } from "../gestion/periode.js";

/** Ce qu'il faut d'historique avant de prévoir quoi que ce soit (règle A41-R1). */
export const HISTORIQUE_MINIMUM = { memesJours: 4, joursCouverts: 28, fenetreJours: 84 } as const;

/** Un jour vendu. Un jour sans addition n'est pas de l'historique : le restaurant était fermé. */
export interface JourVendu { jour: string; couverts: number; ca: number; additions: number }
export interface Ajustement { source: string; libelle: string; effet: number }
export interface Fourchette { bas: number; prevu: number; haut: number }
export type Confiance = "faible" | "moyenne" | "bonne";

export interface EntreePrevision {
  jour: string;
  /** Le jour d'aujourd'hui : l'historique s'arrête à la veille. */
  aujourdhui: string;
  historique: JourVendu[];
  /** Les couverts déjà réservés ce jour-là. */
  reservations: number;
  /** Les jours fériés connus, de l'historique jusqu'au jour prévu : « 2026-12-25 » vers son nom. */
  feries: ReadonlyMap<string, string>;
  evenements: { nom: string; effet: number }[];
  ajustements?: Ajustement[];
}
export type Prevision =
  | { prevu: true; jour: string; nomDuJour: string; couverts: Fourchette; ca: Fourchette; confiance: Confiance; observations: number; reservations: number; raisons: string[] }
  | { prevu: false; jour: string; nomDuJour: string; raison: "historique-insuffisant" | "ferme-habituellement"; message: string };

const NIVEAUX: Confiance[] = ["faible", "moyenne", "bonne"];
const baisser = (c: Confiance): Confiance => NIVEAUX[Math.max(0, NIVEAUX.indexOf(c) - 1)]!;

/** Un quantile par interpolation, sur des valeurs triées. */
export function quantile(tries: number[], q: number): number {
  if (!tries.length) return 0;
  const p = (tries.length - 1) * q, bas = Math.floor(p), haut = Math.ceil(p);
  return tries[bas]! + (tries[haut]! - tries[bas]!) * (p - bas);
}
const ecartRelatif = (v: number[]): number => {
  const m = v.reduce((a, b) => a + b, 0) / v.length;
  return m > 0 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / m : 1;
};
const croissant = (v: number[]) => [...v].sort((a, b) => a - b);

/** Le jour d'où l'on part : les derniers jours d'activité, pour savoir si l'historique couvre assez de temps. */
function joursCouverts(actifs: JourVendu[], aujourdhui: string): number {
  if (!actifs.length) return 0;
  const premier = actifs.reduce((m, j) => (j.jour < m ? j.jour : m), actifs[0]!.jour);
  return Math.round((Date.parse(aujourdhui) - Date.parse(premier)) / 86_400_000);
}

export function prevoir(e: EntreePrevision): Prevision {
  const nom = nomDuJour(e.jour), semaine = jourDeLaSemaine(e.jour), debut = ajouterJours(e.aujourdhui, -HISTORIQUE_MINIMUM.fenetreJours);
  const actifs = e.historique.filter((h) => h.additions > 0 && h.jour < e.aujourdhui && h.jour >= debut);
  const memesTous = actifs.filter((h) => jourDeLaSemaine(h.jour) === semaine), memes = memesTous.filter((h) => !e.feries.has(h.jour)).sort((a, b) => b.jour.localeCompare(a.jour)).slice(0, 12);
  const couverture = joursCouverts(actifs, e.aujourdhui);
  if (couverture < HISTORIQUE_MINIMUM.joursCouverts) {
    return { prevu: false, jour: e.jour, nomDuJour: nom, raison: "historique-insuffisant",
      message: `Pas encore de prévision : il faut au moins ${HISTORIQUE_MINIMUM.joursCouverts / 7} semaines de ventes dans Feedy, il y en a ${Math.floor(couverture / 7)}. Elle apparaîtra d'elle-même.` };
  }
  if (!memesTous.length) {
    return { prevu: false, jour: e.jour, nomDuJour: nom, raison: "ferme-habituellement", message: `Aucune vente un ${nom} depuis douze semaines : le restaurant semble fermé ce jour-là, donc pas de prévision.` };
  }
  if (memes.length < HISTORIQUE_MINIMUM.memesJours) {
    return { prevu: false, jour: e.jour, nomDuJour: nom, raison: "historique-insuffisant",
      message: `Pas encore de prévision pour ce ${nom} : il faut ${HISTORIQUE_MINIMUM.memesJours} ${nom}s de ventes (hors jours fériés), il y en a ${memes.length}.` };
  }

  const raisons: string[] = [`D'après les ${memes.length} derniers ${nom}s de ventes.`];
  const couverts = croissant(memes.map((m) => m.couverts)), ca = croissant(memes.map((m) => m.ca));
  let confiance: Confiance = memes.length >= 10 && ecartRelatif(couverts) <= 0.25 ? "bonne" : memes.length >= 6 && ecartRelatif(couverts) <= 0.4 ? "moyenne" : "faible";
  const etendre = (b: number, m: number, h: number, k: number): [number, number, number] => [m - (m - b) * k, m, m + (h - m) * k];

  // jour férié : on ne sait pas si le restaurant gagne ou perd du monde, donc on ne décale rien, on élargit
  const ferie = e.feries.get(e.jour), k = ferie ? 1.5 : 1;
  if (ferie) { confiance = baisser(confiance); raisons.push(`${ferie} : l'effet d'un jour férié n'est pas connu, la fourchette est élargie.`); }
  let [cb, cm, ch] = etendre(quantile(couverts, 0.2), quantile(couverts, 0.5), quantile(couverts, 0.8), k);
  let [ab, am, ah] = etendre(quantile(ca, 0.2), quantile(ca, 0.5), quantile(ca, 0.8), k);

  // événements locaux et ajustements extérieurs (météo, plus tard) : un pourcentage chacun
  const effets = [...e.evenements.map((x) => ({ libelle: x.nom, effet: x.effet })), ...(e.ajustements ?? []).map((x) => ({ libelle: x.libelle, effet: x.effet }))];
  if (e.evenements.length) confiance = baisser(confiance);
  const facteur = effets.reduce((f, x) => f * (1 + x.effet / 100), 1);
  for (const x of effets) raisons.push(`${x.libelle} : ${x.effet >= 0 ? "+" : ""}${x.effet} %.`);
  cb *= facteur; cm *= facteur; ch *= facteur; ab *= facteur; am *= facteur; ah *= facteur;

  // les réservations sont un plancher : on ne peut pas attendre moins de monde que ce qui est déjà réservé
  const [avantB, avantM, avantH] = [cb, cm, ch];
  if (e.reservations > 0) {
    cb = Math.max(cb, e.reservations); cm = Math.max(cm, cb); ch = Math.max(ch, cm);
    raisons.push(e.reservations > Math.round(avantH) ? `${e.reservations} couverts déjà réservés : c'est plus que d'habitude.` : `${e.reservations} couverts déjà réservés.`);
  }
  const rapport = (apres: number, avant: number) => (avant > 0 ? apres / avant : 1);
  ab *= rapport(cb, avantB); am *= rapport(cm, avantM); ah *= rapport(ch, avantH);
  const f = (b: number, m: number, h: number): Fourchette => ({ bas: Math.round(b), prevu: Math.round(m), haut: Math.round(h) });
  return { prevu: true, jour: e.jour, nomDuJour: nom, couverts: f(cb, cm, ch), ca: f(ab, am, ah), confiance, observations: memes.length, reservations: e.reservations, raisons };
}

/** Une prévision, mise en face de ce qui s'est passé (A41-F6). */
export interface Comparaison {
  jour: string;
  couverts: { prevu: number; bas: number; haut: number; reel: number; ecart: number; ecartPourcent: number | null; dansLaFourchette: boolean };
  ca: { prevu: number; bas: number; haut: number; reel: number; ecart: number; ecartPourcent: number | null; dansLaFourchette: boolean };
}
const ligne = (p: Fourchette, reel: number) => ({ prevu: p.prevu, bas: p.bas, haut: p.haut, reel, ecart: reel - p.prevu, ecartPourcent: p.prevu > 0 ? Math.round(((reel - p.prevu) * 1000) / p.prevu) / 10 : null, dansLaFourchette: reel >= p.bas && reel <= p.haut });
export function comparer(jour: string, prevu: { couverts: Fourchette; ca: Fourchette }, reel: { couverts: number; ca: number }): Comparaison {
  return { jour, couverts: ligne(prevu.couverts, reel.couverts), ca: ligne(prevu.ca, reel.ca) };
}
/** Le bilan de plusieurs jours : combien de fois la fourchette a tenu, et de combien on s'est trompé en moyenne sur les couverts. */
export function bilanDesComparaisons(l: Comparaison[]) {
  const pourcents = l.flatMap((c) => (c.couverts.ecartPourcent === null ? [] : [Math.abs(c.couverts.ecartPourcent)]));
  return { jours: l.length, dansLaFourchette: l.filter((c) => c.couverts.dansLaFourchette).length, erreurMoyennePourcent: pourcents.length ? Math.round((pourcents.reduce((a, b) => a + b, 0) * 10) / pourcents.length) / 10 : null };
}
