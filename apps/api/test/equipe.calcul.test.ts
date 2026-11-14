/** Les calculs purs de la famille Équipe : aucune base de données ici. */
import { describe, expect, it } from "vitest";
import { alertesContrats, repartirPourboires } from "../src/apps/equipe/equipe.calcul.js";
import { reglesTravail } from "../src/apps/equipe/pays.js";
import { alertesPlanning, coutPlanning, type CreneauCalc, dureeCreneau, partDuChiffre } from "../src/apps/equipe/planning.calcul.js";
import { arrondir, distance, heuresPointees, surPlace, totalSemaine } from "../src/apps/equipe/pointage.calcul.js";
import { etatTache, prevue, type TacheCalc } from "../src/apps/equipe/taches.calcul.js";
import { ajouterJours, ecrireDuree, heureLocale, instant, jourLocal, jourSemaine, lundiDe } from "../src/apps/equipe/temps.js";
import { concerne, secteurDe } from "../src/apps/equipe/annonces.js";

const F = "Europe/Brussels";
const t = (jour: string, heure: string) => instant(jour, heure, F);
const somme = (xs: { part: number }[]) => xs.reduce((s, x) => s + x.part, 0);

describe("le temps au restaurant", () => {
  it("retrouve le jour et l'heure dans le fuseau, été comme hiver", () => {
    expect(t("2026-11-16", "09:00").toISOString()).toBe("2026-11-16T08:00:00.000Z");
    expect(t("2026-07-06", "09:00").toISOString()).toBe("2026-07-06T07:00:00.000Z");
    expect(jourLocal(new Date("2026-11-16T23:30:00Z"), F)).toBe("2026-11-17");
    expect(heureLocale(new Date("2026-11-16T23:30:00Z"), F)).toBe("00:30");
  });
  it("connaît le lundi d'une semaine et écrit une durée", () => {
    expect(jourSemaine("2026-11-16")).toBe(1);
    expect(jourSemaine("2026-11-22")).toBe(7);
    expect(lundiDe("2026-11-22")).toBe("2026-11-16");
    expect(ajouterJours("2026-11-30", 1)).toBe("2026-12-01");
    expect([ecrireDuree(45), ecrireDuree(480), ecrireDuree(455)]).toEqual(["45 min", "8 h", "7 h 35"]);
  });
});

describe("pourboires (A29-R2)", () => {
  const equipe = [{ ficheId: "a", minutes: 600, poste: "Salle" }, { ficheId: "b", minutes: 300, poste: "Cuisine" }, { ficheId: "c", minutes: 100, poste: "Plonge" }];
  it("parts égales : la somme fait exactement le total, au centime", () => {
    const r = repartirPourboires(10000, "egal", equipe);
    expect(r.parts.map((p) => p.part)).toEqual([3334, 3333, 3333]);
    expect(somme(r.parts)).toBe(10000);
  });
  it("selon les heures : au prorata des minutes travaillées", () => {
    const r = repartirPourboires(10001, "heures", equipe);
    expect(r.parts.map((p) => p.part)).toEqual([6001, 3000, 1000]);
    expect(somme(r.parts)).toBe(10001);
  });
  it("selon le poste : chaque poste a son poids, 1 quand il n'en a pas", () => {
    const r = repartirPourboires(9000, "poste", equipe, { Salle: 2, Cuisine: 1.5 });
    expect(r.parts.map((p) => p.part)).toEqual([4000, 3000, 2000]);
  });
  it("sans aucune heure pointée, revient aux parts égales et le dit ; sans personne, ne rend rien", () => {
    const r = repartirPourboires(100, "heures", equipe.map((p) => ({ ...p, minutes: 0 })));
    expect(r).toMatchObject({ repli: true });
    expect(somme(r.parts)).toBe(100);
    expect(repartirPourboires(100, "egal", [])).toEqual({ parts: [], repli: false });
  });
  it("la somme fait toujours le total, quels que soient les montants", () => {
    for (const total of [0, 1, 7, 999, 12345]) for (const regle of ["egal", "heures", "poste"] as const) expect(somme(repartirPourboires(total, regle, equipe, { Salle: 3 }).parts)).toBe(total);
  });
});

describe("fins de contrat (A29-F7)", () => {
  it("prévient avant la fin d'un contrat ou d'une période d'essai, pas après, pas trop tôt, pas pour quelqu'un qui est parti", () => {
    const a = alertesContrats([
      { id: "1", nom: "Léa", fin: "2026-11-24", finEssai: null }, { id: "2", nom: "Tom", fin: null, finEssai: "2026-11-15" }, { id: "3", nom: "Zoé", fin: "2027-03-01", finEssai: null },
      { id: "4", nom: "Max", fin: "2026-11-10", finEssai: null }, { id: "5", nom: "Ana", fin: "2026-11-20", finEssai: null, departLe: "2026-11-01" },
    ], "2026-11-14", 30);
    expect(a.map((x) => [x.nom, x.sorte, x.dansJours])).toEqual([["Tom", "fin-essai", 1], ["Léa", "fin-contrat", 10]]);
    expect(a[0]!.message).toBe("La période d'essai de Tom se termine demain.");
  });
});

describe("règles du pays (A27-R1, A28-R2)", () => {
  it("donne des valeurs prudentes pour la Belgique et la France, avec la mention à faire valider", () => {
    for (const p of ["BE", "FR"]) {
      const r = reglesTravail(p);
      expect(r.reposEntreJournees).toBe(11 * 60);
      expect(r.avertissement).toContain("à faire valider par un juriste");
      expect(r.enregistrement.obligatoire).toBe(true);
      expect(r.documents.map((d) => d.cle)).toContain("contrat");
    }
    expect(reglesTravail("FR").seuilHeuresSup).toBe(35 * 60);
    expect(reglesTravail("be").seuilHeuresSup).toBe(38 * 60);
  });
});

describe("alertes du planning (A27-F7)", () => {
  const regles = reglesTravail("BE"), noms = { lea: "Léa", tom: "Tom" };
  const c = (id: string, ficheId: string | null, jour: string, de: string, a: string, pauseMinutes = 0, poste = "Salle"): CreneauCalc => ({ id, ficheId, poste, debut: t(jour, de), fin: t(a < de ? ajouterJours(jour, 1) : jour, a), pauseMinutes });
  const sortes = (cs: CreneauCalc[], o = {}) => alertesPlanning(cs, regles, { fuseau: F, noms, ...o }).map((a) => a.sorte);

  it("la durée d'un créneau retire la pause", () => { expect(dureeCreneau(c("1", "lea", "2026-11-16", "10:00", "18:00", 30))).toBe(450); });
  it("repos insuffisant : moins de 11 heures entre deux journées", () => {
    const a = alertesPlanning([c("1", "lea", "2026-11-16", "17:00", "23:30"), c("2", "lea", "2026-11-17", "09:00", "15:00")], regles, { fuseau: F, noms });
    expect(a.map((x) => x.sorte)).toEqual(["repos-insuffisant"]);
    expect(a[0]!.message).toBe("Léa n'a que 9 h 30 de repos avant mardi 17 novembre : il en faut 11 h.");
  });
  it("pas d'alerte avec 11 heures de repos, ni pour la coupure entre le midi et le soir d'une même journée", () => {
    expect(sortes([c("1", "lea", "2026-11-16", "17:00", "22:00"), c("2", "lea", "2026-11-17", "09:00", "15:00")])).toEqual([]);
    expect(sortes([c("1", "lea", "2026-11-16", "11:00", "15:00"), c("2", "lea", "2026-11-16", "18:00", "22:00")])).toEqual([]);
  });
  it("trop d'heures dans la journée, trop d'heures dans la semaine", () => {
    expect(sortes([c("1", "lea", "2026-11-16", "08:00", "18:30")])).toEqual(["trop-d-heures-jour"]);
    const semaine = ["16", "17", "18", "19", "20", "21"].map((j, i) => c(String(i), "tom", `2026-11-${j}`, "09:00", "16:00"));
    const a = alertesPlanning(semaine, regles, { fuseau: F, noms });
    expect(a.map((x) => x.sorte)).toEqual(["trop-d-heures-semaine"]);
    expect(a[0]!.message).toContain("Tom travaille 42 h cette semaine");
  });
  it("poste non couvert : un créneau sans personne", () => {
    const a = alertesPlanning([c("1", null, "2026-11-16", "18:00", "23:00", 0, "Bar")], regles, { fuseau: F });
    expect(a).toEqual([expect.objectContaining({ sorte: "poste-non-couvert", creneauId: "1", message: "Personne au poste « Bar » lundi 16 novembre, de 18:00 à 23:00." })]);
  });
  it("chevauchement, congé accepté, indisponibilité déclarée", () => {
    expect(sortes([c("1", "lea", "2026-11-16", "10:00", "15:00"), c("2", "lea", "2026-11-16", "14:00", "18:00")])).toEqual(["chevauchement"]);
    expect(sortes([c("1", "lea", "2026-11-18", "10:00", "15:00")], { conges: [{ ficheId: "lea", du: "2026-11-17", au: "2026-11-19" }] })).toEqual(["en-conge"]);
    const mercrediSoir = [{ ficheId: "lea", jour: 3, date: null, de: "18:00", a: null }];
    expect(sortes([c("1", "lea", "2026-11-18", "19:00", "23:00")], { indisponibilites: mercrediSoir })).toEqual(["indisponible"]);
    expect(sortes([c("1", "lea", "2026-11-18", "10:00", "15:00")], { indisponibilites: mercrediSoir })).toEqual([]);
  });
  it("le repos se vérifie aussi avec la veille de la semaine, sans compter ses heures dans la semaine", () => {
    const semaine = { debut: t("2026-11-16", "00:00"), fin: t("2026-11-23", "00:00") };
    const a = alertesPlanning([c("0", "lea", "2026-11-15", "18:00", "23:59"), c("1", "lea", "2026-11-16", "08:00", "12:00")], regles, { fuseau: F, noms, semaine });
    expect(a.map((x) => x.sorte)).toEqual(["repos-insuffisant"]);
  });
});

describe("coût du planning (A27-R3)", () => {
  const c = (ficheId: string | null, de: string, a: string, poste: string, pauseMinutes = 0): CreneauCalc => ({ id: de, ficheId, poste, debut: t("2026-11-16", de), fin: t("2026-11-16", a), pauseMinutes });
  it("compte chaque créneau au taux du contrat de la personne, pause déduite", () => {
    const r = coutPlanning([c("lea", "10:00", "18:00", "Salle", 30), c("tom", "09:00", "14:20", "Cuisine"), c(null, "18:00", "23:00", "Bar"), c("zoe", "18:00", "22:00", "Salle")], { lea: 1450, tom: 1600, zoe: null });
    expect(r).toEqual({ total: 10875 + 8533, minutes: 450 + 320 + 240, parPoste: { Salle: 10875, Cuisine: 8533 }, parFiche: { lea: 10875, tom: 8533 }, sansTaux: ["zoe"] });
  });
  it("compare au chiffre d'affaires prévu et à la part visée", () => {
    expect(partDuChiffre(19408, 60000, 30)).toEqual({ part: 32.3, partVisee: 30, depasse: true });
    expect(partDuChiffre(15000, 60000, 30)).toEqual({ part: 25, partVisee: 30, depasse: false });
    expect(partDuChiffre(15000, null, 30)).toBeNull();
  });
});

describe("calcul des heures pointées (A28)", () => {
  const J = "2026-11-16", r = { toleranceRetard: 5, arrondi: 0 };
  const prevu = { debut: t(J, "10:00"), fin: t(J, "18:00"), pauseMinutes: 30 };
  it("durée : du départ moins l'arrivée, moins les pauses", () => {
    const h = heuresPointees({ arrivee: t(J, "10:00"), depart: t(J, "18:10"), pauses: [{ debut: t(J, "13:00"), fin: t(J, "13:30") }, { debut: t(J, "16:00"), fin: t(J, "16:10") }] }, null, r);
    expect(h).toEqual({ enCours: false, minutesPresence: 490, minutesPause: 40, minutesTravaillees: 450, minutesComptees: 450, minutesPrevues: null, retard: 0, departAnticipe: 0, ecart: null });
  });
  it("tolérance de retard : dans la tolérance, la personne est comptée depuis l'heure prévue ; au-delà, le retard compte en entier", () => {
    expect(heuresPointees({ arrivee: t(J, "10:04"), depart: t(J, "18:00"), pauses: [] }, prevu, r)).toMatchObject({ retard: 0, minutesTravaillees: 480 });
    expect(heuresPointees({ arrivee: t(J, "10:05"), depart: t(J, "18:00"), pauses: [] }, prevu, r)).toMatchObject({ retard: 0, minutesTravaillees: 480 });
    expect(heuresPointees({ arrivee: t(J, "10:06"), depart: t(J, "18:00"), pauses: [] }, prevu, r)).toMatchObject({ retard: 6, minutesTravaillees: 474 });
    expect(heuresPointees({ arrivee: t(J, "10:06"), depart: t(J, "18:00"), pauses: [] }, prevu, { ...r, toleranceRetard: 10 })).toMatchObject({ retard: 0, minutesTravaillees: 480 });
  });
  it("écart avec le planning : les minutes comptées moins les minutes prévues", () => {
    const pause = [{ debut: t(J, "13:00"), fin: t(J, "13:30") }];
    expect(heuresPointees({ arrivee: t(J, "10:00"), depart: t(J, "18:45"), pauses: pause }, prevu, r)).toMatchObject({ minutesPrevues: 450, minutesComptees: 495, ecart: 45, departAnticipe: 0 });
    expect(heuresPointees({ arrivee: t(J, "10:20"), depart: t(J, "17:30"), pauses: pause }, prevu, r)).toMatchObject({ retard: 20, departAnticipe: 30, minutesComptees: 400, ecart: -50 });
    expect(heuresPointees({ arrivee: t(J, "09:50"), depart: t(J, "18:00"), pauses: pause }, prevu, r)).toMatchObject({ retard: 0, minutesComptees: 460, ecart: 10 });
  });
  it("arrondi : au plus proche multiple", () => {
    expect([arrondir(452, 15), arrondir(458, 15), arrondir(452, 5), arrondir(452, 0)]).toEqual([450, 465, 450, 452]);
    expect(heuresPointees({ arrivee: t(J, "10:00"), depart: t(J, "17:38"), pauses: [] }, null, { toleranceRetard: 0, arrondi: 15 })).toMatchObject({ minutesTravaillees: 458, minutesComptees: 465 });
  });
  it("un pointage en cours compte jusqu'à maintenant, pause ouverte comprise ; il n'a pas encore d'écart", () => {
    const h = heuresPointees({ arrivee: t(J, "10:00"), depart: null, pauses: [{ debut: t(J, "12:00"), fin: null }] }, prevu, r, t(J, "12:20"));
    expect(h).toMatchObject({ enCours: true, minutesPresence: 140, minutesPause: 20, minutesTravaillees: 120, ecart: null });
  });
  it("une pause corrigée remplace les pauses pointées", () => {
    expect(heuresPointees({ arrivee: t(J, "10:00"), depart: t(J, "18:00"), pauses: [{ debut: t(J, "13:00"), fin: t(J, "13:10") }], pauseCorrigee: 45 }, null, r)).toMatchObject({ minutesPause: 45, minutesTravaillees: 435 });
  });
  it("heures supplémentaires : ce qui dépasse le seuil de la semaine", () => {
    expect(totalSemaine([480, 480, 480, 480, 480], 38 * 60)).toEqual({ minutes: 2400, supplementaires: 120 });
    expect(totalSemaine([480, 480], 38 * 60)).toEqual({ minutes: 960, supplementaires: 0 });
  });
  it("sur place : dans le rayon autour du restaurant", () => {
    const grandPlace = { lat: 50.8467, lon: 4.3525 };
    expect(distance(grandPlace, grandPlace)).toBe(0);
    expect(surPlace({ lat: 50.8469, lon: 4.3527 }, { ...grandPlace, rayon: 100 })).toBe(true);
    expect(surPlace({ lat: 50.8503, lon: 4.3517 }, { ...grandPlace, rayon: 100 })).toBe(false);
  });
});

describe("tâches du jour (A31-F5, A31-F7)", () => {
  const base: TacheCalc = { id: "1", recurrence: "jour", jourSemaine: null, jourMois: null, date: null, heureLimite: null };
  it("revient chaque jour, chaque semaine le jour dit, chaque mois le jour dit (ou le dernier jour d'un mois plus court)", () => {
    expect(prevue(base, "2026-11-16")).toBe(true);
    const lundi = { ...base, recurrence: "semaine" as const, jourSemaine: 1 };
    expect([prevue(lundi, "2026-11-16"), prevue(lundi, "2026-11-17")]).toEqual([true, false]);
    const le31 = { ...base, recurrence: "mois" as const, jourMois: 31 };
    expect([prevue(le31, "2026-12-31"), prevue(le31, "2026-11-30"), prevue(le31, "2026-11-29"), prevue(le31, "2027-02-28")]).toEqual([true, true, false, true]);
  });
  it("une tâche à faire une fois reste à faire les jours suivants tant qu'elle n'est pas faite ; une tâche n'existe pas avant sa création", () => {
    const une = { ...base, recurrence: "une-fois" as const, date: "2026-11-16" };
    expect([prevue(une, "2026-11-15"), prevue(une, "2026-11-16"), prevue(une, "2026-11-18"), prevue(une, "2026-11-18", { faite: true })]).toEqual([false, true, true, false]);
    expect(prevue({ ...base, creeLe: "2026-11-17" }, "2026-11-16")).toBe(false);
  });
  it("en retard : l'heure limite est passée, ou le jour, ou la date", () => {
    const m = { jour: "2026-11-16", heure: "11:45" }, avecLimite = { ...base, heureLimite: "11:30" };
    expect(etatTache(avecLimite, false, "2026-11-16", m)).toBe("en-retard");
    expect(etatTache(avecLimite, true, "2026-11-16", m)).toBe("faite");
    expect(etatTache(avecLimite, false, "2026-11-16", { ...m, heure: "11:30" })).toBe("a-faire");
    expect(etatTache(base, false, "2026-11-16", m)).toBe("a-faire");
    expect(etatTache(base, false, "2026-11-16", m, "11:00")).toBe("en-retard"); // l'heure limite de sa liste
    expect(etatTache(base, false, "2026-11-15", m)).toBe("en-retard");
    expect(etatTache({ ...base, recurrence: "une-fois", date: "2026-11-14" }, false, "2026-11-16", m)).toBe("en-retard");
  });
});

describe("à qui va une annonce (A32-F4)", () => {
  it("la salle, la cuisine ou tout le monde ; une personne sans secteur les voit toutes", () => {
    expect([concerne("tous", "salle"), concerne("salle", "salle"), concerne("cuisine", "salle"), concerne("cuisine", null)]).toEqual([true, true, false, true]);
    expect([secteurDe(null, "serveur"), secteurDe(null, "cuisine"), secteurDe(null, "gerant"), secteurDe("cuisine", "serveur")]).toEqual(["salle", "cuisine", null, "cuisine"]);
  });
});
