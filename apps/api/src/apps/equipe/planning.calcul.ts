/** Les calculs du Planning : alertes (repos, durées, postes non couverts) et coût. Aucune base de données ici. */
import type { ReglesTravail } from "./pays.js";
import { ecrireDuree, ecrireJour, heureLocale, jourLocal, jourSemaine } from "./temps.js";

export interface CreneauCalc { id: string; ficheId: string | null; poste: string; debut: Date; fin: Date; pauseMinutes: number }
export type SorteAlerte = "repos-insuffisant" | "trop-d-heures-jour" | "trop-d-heures-semaine" | "poste-non-couvert" | "chevauchement" | "en-conge" | "indisponible";
export interface Alerte { sorte: SorteAlerte; ficheId: string | null; creneauId: string | null; jour: string; message: string }
export interface Indisponibilite { ficheId: string; jour: number | null; date: string | null; de: string | null; a: string | null }

const MIN = 60_000;
/** Les minutes travaillées d'un créneau, pause déduite. */
export const dureeCreneau = (c: Pick<CreneauCalc, "debut" | "fin" | "pauseMinutes">): number => Math.max(0, Math.round((c.fin.getTime() - c.debut.getTime()) / MIN) - c.pauseMinutes);

/**
 * Ce qui mérite l'attention du gérant dans un planning. Une alerte prévient, elle ne bloque jamais (règle A27-R1).
 * « semaine » borne le calcul des heures de la semaine ; les créneaux donnés autour ne servent qu'au repos entre deux journées.
 */
export function alertesPlanning(creneaux: CreneauCalc[], regles: Pick<ReglesTravail, "reposEntreJournees" | "maxJour" | "maxSemaine">, o: {
  fuseau: string; noms?: Record<string, string>; semaine?: { debut: Date; fin: Date };
  conges?: { ficheId: string; du: string; au: string }[]; indisponibilites?: Indisponibilite[];
}): Alerte[] {
  const alertes: Alerte[] = [], nom = (id: string) => o.noms?.[id] ?? "Cette personne";
  const dans = (c: CreneauCalc) => !o.semaine || (c.debut >= o.semaine.debut && c.debut < o.semaine.fin);
  const tries = [...creneaux].sort((a, b) => a.debut.getTime() - b.debut.getTime());

  for (const c of tries) if (!c.ficheId && dans(c))
    alertes.push({ sorte: "poste-non-couvert", ficheId: null, creneauId: c.id, jour: jourLocal(c.debut, o.fuseau),
      message: `Personne au poste « ${c.poste} » ${ecrireJour(jourLocal(c.debut, o.fuseau))}, de ${heureLocale(c.debut, o.fuseau)} à ${heureLocale(c.fin, o.fuseau)}.` });

  const parFiche = new Map<string, CreneauCalc[]>();
  for (const c of tries) if (c.ficheId) parFiche.set(c.ficheId, [...(parFiche.get(c.ficheId) ?? []), c]);
  for (const [ficheId, cs] of parFiche) {
    // les journées : les créneaux d'un même jour (un service du midi et un du soir font une journée)
    const journees: { jour: string; debut: Date; fin: Date; minutes: number; dans: boolean }[] = [];
    let semaine = 0;
    cs.forEach((c, i) => {
      const jour = jourLocal(c.debut, o.fuseau), d = journees.at(-1);
      if (d && d.jour === jour) { d.fin = c.fin > d.fin ? c.fin : d.fin; d.minutes += dureeCreneau(c); d.dans ||= dans(c); }
      else journees.push({ jour, debut: c.debut, fin: c.fin, minutes: dureeCreneau(c), dans: dans(c) });
      if (dans(c)) semaine += dureeCreneau(c);
      const avant = cs[i - 1];
      if (avant && avant.fin > c.debut && (dans(c) || dans(avant)))
        alertes.push({ sorte: "chevauchement", ficheId, creneauId: c.id, jour, message: `${nom(ficheId)} a deux créneaux qui se chevauchent ${ecrireJour(jour)}.` });
      if (dans(c)) {
        if (o.conges?.some((g) => g.ficheId === ficheId && g.du <= jour && jour <= g.au))
          alertes.push({ sorte: "en-conge", ficheId, creneauId: c.id, jour, message: `${nom(ficheId)} est en congé ${ecrireJour(jour)}.` });
        const de = heureLocale(c.debut, o.fuseau), a = jourLocal(c.fin, o.fuseau) === jour ? heureLocale(c.fin, o.fuseau) : "24:00";
        if (o.indisponibilites?.some((x) => x.ficheId === ficheId && (x.date ? x.date === jour : x.jour === jourSemaine(jour)) && (x.de ?? "00:00") < a && de < (x.a ?? "24:00")))
          alertes.push({ sorte: "indisponible", ficheId, creneauId: c.id, jour, message: `${nom(ficheId)} a dit ne pas être disponible ${ecrireJour(jour)}.` });
      }
    });
    journees.forEach((j, i) => {
      if (j.dans && j.minutes > regles.maxJour)
        alertes.push({ sorte: "trop-d-heures-jour", ficheId, creneauId: null, jour: j.jour, message: `${nom(ficheId)} travaille ${ecrireDuree(j.minutes)} ${ecrireJour(j.jour)} : c'est plus que ${ecrireDuree(regles.maxJour)}.` });
      const avant = journees[i - 1];
      if (!avant || !(j.dans || avant.dans)) return;
      const repos = Math.round((j.debut.getTime() - avant.fin.getTime()) / MIN);
      if (repos >= 0 && repos < regles.reposEntreJournees)
        alertes.push({ sorte: "repos-insuffisant", ficheId, creneauId: null, jour: j.jour,
          message: `${nom(ficheId)} n'a que ${ecrireDuree(repos)} de repos avant ${ecrireJour(j.jour)} : il en faut ${ecrireDuree(regles.reposEntreJournees)}.` });
    });
    if (semaine > regles.maxSemaine)
      alertes.push({ sorte: "trop-d-heures-semaine", ficheId, creneauId: null, jour: jourLocal(cs.find(dans)!.debut, o.fuseau), message: `${nom(ficheId)} travaille ${ecrireDuree(semaine)} cette semaine : c'est plus que ${ecrireDuree(regles.maxSemaine)}.` });
  }
  return alertes;
}

export interface Cout { total: number; minutes: number; parPoste: Record<string, number>; parFiche: Record<string, number>; sansTaux: string[] }
/** Le coût d'un planning : les minutes de chaque créneau au taux horaire du contrat de la personne, en centimes (règle A27-R3). */
export function coutPlanning(creneaux: CreneauCalc[], taux: Record<string, number | null | undefined>): Cout {
  const c: Cout = { total: 0, minutes: 0, parPoste: {}, parFiche: {}, sansTaux: [] };
  for (const x of creneaux) {
    if (!x.ficheId) continue;
    const minutes = dureeCreneau(x), t = taux[x.ficheId];
    c.minutes += minutes;
    if (t === null || t === undefined) { if (!c.sansTaux.includes(x.ficheId)) c.sansTaux.push(x.ficheId); continue; }
    // on additionne des minutes × taux, et on n'arrondit qu'à la fin : un centime ne se perd pas d'un créneau à l'autre
    c.parPoste[x.poste] = (c.parPoste[x.poste] ?? 0) + minutes * t;
    c.parFiche[x.ficheId] = (c.parFiche[x.ficheId] ?? 0) + minutes * t;
  }
  const arrondir = (r: Record<string, number>) => { for (const k of Object.keys(r)) r[k] = Math.round(r[k]! / 60); };
  c.total = Math.round(Object.values(c.parFiche).reduce((a, b) => a + b, 0) / 60);
  arrondir(c.parPoste); arrondir(c.parFiche);
  return c;
}
/** La part du coût du personnel dans le chiffre d'affaires prévu, en pour cent à une décimale. Rien si le chiffre n'est pas donné. */
export function partDuChiffre(cout: number, chiffrePrevu: number | null | undefined, partVisee: number | null | undefined): { part: number; partVisee: number | null; depasse: boolean } | null {
  if (!chiffrePrevu || chiffrePrevu <= 0) return null;
  const part = Math.round((cout * 1000) / chiffrePrevu) / 10;
  return { part, partVisee: partVisee ?? null, depasse: partVisee !== null && partVisee !== undefined && part > partVisee };
}
