/** Les calculs purs du quotidien : prévisions (A41), mise en place (A21), hygiène (A22), anti-gaspillage (A45), dépenses (A39). Aucune base de données. */
import { describe, expect, it } from "vitest";
import { instant } from "../src/apps/equipe/temps.js";
import { ajouterJours, jourDeLaSemaine } from "../src/apps/gestion/periode.js";
import { CATEGORIES_PAR_DEFAUT, calculerResultat, chargesDuMois, joursDuMois, moisPrecedent, periodeDuMois, projeterTresorerie, recurrentesDuMois, seuilDeRentabilite, type RecurrenteLue } from "../src/apps/quotidien/depenses.calcul.js";
import { bilanDesPertes, coutPerte, lotsProches, pistes, propositionsPlatDuJour } from "../src/apps/quotidien/gaspillage.calcul.js";
import { csvHistorique, echeances, evaluerHuile, evaluerRefroidissement, evaluerRemise, evaluerTemperature, planValide } from "../src/apps/quotidien/hygiene.calcul.js";
import { seuilsDe } from "../src/apps/quotidien/hygiene.pays.js";
import { feriesEntre, joursFeries, paques } from "../src/apps/quotidien/jours-feries.js";
import { besoinsDesPlats, couvertsAttendus, dateLimite, deduireRestes, parPoste, portionsParPlat, resteUtilisable, texteEtiquette } from "../src/apps/quotidien/mise-en-place.calcul.js";
import { bilanDesComparaisons, comparer, type JourVendu, prevoir, quantile } from "../src/apps/quotidien/previsions.calcul.js";

const AUJ = "2026-11-14"; // un samedi
/** Douze semaines de ventes : `valeur(jour)` rend les couverts du jour, ou null quand le restaurant est fermé. */
function historique(valeur: (jour: string) => number | null, ca = 60): JourVendu[] {
  return Array.from({ length: 84 }, (_, i) => {
    const jour = ajouterJours(AUJ, -84 + i), c = valeur(jour);
    return { jour, couverts: c ?? 0, ca: (c ?? 0) * ca * 100, additions: c === null ? 0 : Math.max(1, Math.round(c / 3)) };
  });
}
const sansFeries = new Map<string, string>();
const entree = (jour: string, h: JourVendu[], o: Partial<Parameters<typeof prevoir>[0]> = {}) => ({ jour, aujourdhui: AUJ, historique: h, reservations: 0, feries: sansFeries, evenements: [], ...o });
/** Le lundi est fermé ; le samedi 80 couverts ; les autres jours 40. */
const habituel = historique((j) => (jourDeLaSemaine(j) === 1 ? null : jourDeLaSemaine(j) === 6 ? 80 : 40));

describe("jours fériés (données à vérifier)", () => {
  it("calcule Pâques et les fêtes qui en dépendent", () => {
    expect(paques(2026)).toBe("2026-04-05");
    expect(paques(2027)).toBe("2027-03-28");
    const be = new Map(joursFeries("BE", 2026).map((f) => [f.nom, f.jour]));
    expect(be.get("Lundi de Pâques")).toBe("2026-04-06");
    expect(be.get("Ascension")).toBe("2026-05-14");
    expect(be.get("Lundi de Pentecôte")).toBe("2026-05-25");
    expect(be.get("Fête nationale")).toBe("2026-07-21");
    expect(be.has("Victoire 1945")).toBe(false);
    const fr = new Map(joursFeries("FR", 2026).map((f) => [f.nom, f.jour]));
    expect(fr.get("Fête nationale")).toBe("2026-07-14");
    expect(fr.get("Victoire 1945")).toBe("2026-05-08");
  });
  it("donne les jours fériés entre deux dates, d'une année à l'autre, et rien pour un pays inconnu", () => {
    expect([...feriesEntre("BE", "2026-12-20", "2027-01-05").keys()]).toEqual(["2026-12-25", "2027-01-01"]);
    expect(feriesEntre("XX", "2026-01-01", "2026-12-31").size).toBe(0);
  });
});

describe("prévisions (A41)", () => {
  it("ne prévoit rien tant que l'historique est insuffisant, et le dit (A41-R1)", () => {
    const peu = historique((j) => (j >= ajouterJours(AUJ, -14) ? 50 : null));
    const p = prevoir(entree("2026-11-21", peu));
    expect(p).toMatchObject({ prevu: false, raison: "historique-insuffisant" });
    if (!p.prevu) expect(p.message).toContain("semaines");
    expect(prevoir(entree("2026-11-21", [])).prevu).toBe(false);
  });
  it("ne prévoit pas un jour où le restaurant est fermé d'habitude", () => {
    const p = prevoir(entree("2026-11-16", habituel)); // un lundi
    expect(p).toMatchObject({ prevu: false, raison: "ferme-habituellement" });
  });
  it("attend quatre mêmes jours de la semaine avant de prévoir ce jour-là", () => {
    const nouveau = historique((j) => (jourDeLaSemaine(j) === 1 ? null : jourDeLaSemaine(j) === 7 ? (j >= ajouterJours(AUJ, -14) ? 70 : null) : 40));
    const p = prevoir(entree("2026-11-22", nouveau)); // un dimanche : deux dimanches de ventes seulement
    expect(p).toMatchObject({ prevu: false, raison: "historique-insuffisant" });
    if (!p.prevu) expect(p.message).toContain("2");
  });
  it("donne une fourchette et une confiance d'après les mêmes jours (A41-F2, F5, R2)", () => {
    const p = prevoir(entree("2026-11-21", habituel)); // samedi : 80 partout
    expect(p).toMatchObject({ prevu: true, couverts: { bas: 80, prevu: 80, haut: 80 }, confiance: "bonne", observations: 12 });
    // ça varie : la fourchette s'ouvre autour du milieu
    const varie = historique((j) => (jourDeLaSemaine(j) === 6 ? 60 + (Number(j.slice(8)) % 5) * 10 : 40));
    const v = prevoir(entree("2026-11-21", varie));
    if (!v.prevu) throw new Error("une prévision était attendue");
    expect(v.couverts.bas).toBeLessThan(v.couverts.prevu);
    expect(v.couverts.haut).toBeGreaterThan(v.couverts.prevu);
    expect(v.ca.bas).toBeLessThan(v.ca.haut);
    expect(["moyenne", "bonne"]).toContain(v.confiance);
  });
  it("baisse la confiance quand les ventes sont très irrégulières", () => {
    const fou = historique((j) => (jourDeLaSemaine(j) === 6 ? (Number(j.slice(8)) % 2 ? 20 : 120) : 40));
    const p = prevoir(entree("2026-11-21", fou));
    if (!p.prevu) throw new Error("une prévision était attendue");
    expect(p.confiance).toBe("faible");
  });
  it("met les jours fériés de côté dans l'historique", () => {
    const feries = feriesEntre("BE", ajouterJours(AUJ, -90), "2026-11-25"); // le mercredi 11 novembre est férié
    const h = historique((j) => (jourDeLaSemaine(j) === 1 ? null : j === "2026-11-11" ? 500 : 40));
    const p = prevoir(entree("2026-11-18", h, { feries })); // un mercredi
    expect(p).toMatchObject({ prevu: true, couverts: { prevu: 40 } });
    const sans = prevoir(entree("2026-11-18", h));
    expect(sans).toMatchObject({ prevu: true, observations: 12 }); // sans la liste des fériés, le 11 compte
    expect(p).toMatchObject({ observations: 11 });
  });
  it("élargit la fourchette et baisse la confiance un jour férié, sans décaler (A41-F1)", () => {
    const h = historique((j) => (jourDeLaSemaine(j) === 1 ? null : jourDeLaSemaine(j) === 5 ? 50 + (Number(j.slice(8)) % 3) * 6 : 40));
    const feries = feriesEntre("BE", ajouterJours(AUJ, -90), "2026-12-31");
    const normal = prevoir(entree("2026-12-18", h, { feries })), noel = prevoir(entree("2026-12-25", h, { feries })); // deux vendredis
    if (!normal.prevu || !noel.prevu) throw new Error("des prévisions étaient attendues");
    expect(noel.couverts.prevu).toBe(normal.couverts.prevu);
    expect(noel.couverts.haut - noel.couverts.bas).toBeGreaterThan(normal.couverts.haut - normal.couverts.bas);
    expect(noel.confiance).not.toBe(normal.confiance);
    expect(noel.raisons.join(" ")).toContain("Noël");
  });
  it("applique un événement local choisi à la main, avec moins de confiance (A41-F4)", () => {
    const sans = prevoir(entree("2026-11-21", habituel)), avec = prevoir(entree("2026-11-21", habituel, { evenements: [{ nom: "Match des Diables rouges", effet: -25 }] }));
    if (!sans.prevu || !avec.prevu) throw new Error("des prévisions étaient attendues");
    expect(avec.couverts.prevu).toBe(60);
    expect(avec.ca.prevu).toBe(Math.round(sans.ca.prevu * 0.75));
    expect(avec.confiance).toBe("moyenne");
    expect(avec.raisons.join(" ")).toContain("Match des Diables rouges : -25 %");
  });
  it("prend les ajustements extérieurs (la météo, un jour) par la prise prévue", () => {
    const p = prevoir(entree("2026-11-21", habituel, { ajustements: [{ source: "meteo", libelle: "Pluie", effet: -10 }] }));
    if (!p.prevu) throw new Error("une prévision était attendue");
    expect(p.couverts.prevu).toBe(72);
  });
  it("traite les réservations comme un plancher", () => {
    const p = prevoir(entree("2026-11-21", habituel, { reservations: 95 }));
    if (!p.prevu) throw new Error("une prévision était attendue");
    expect(p.couverts).toEqual({ bas: 95, prevu: 95, haut: 95 });
    expect(p.ca.prevu).toBe(Math.round((80 * 60 * 100 * 95) / 80));
    expect(p.raisons.join(" ")).toContain("plus que d'habitude");
    const peu = prevoir(entree("2026-11-21", habituel, { reservations: 30 }));
    if (!peu.prevu) throw new Error("une prévision était attendue");
    expect(peu.couverts.prevu).toBe(80);
  });
  it("calcule un quantile par interpolation", () => {
    expect(quantile([10, 20, 30, 40], 0.5)).toBe(25);
    expect(quantile([10, 20, 30, 40, 50], 0.2)).toBeCloseTo(18);
    expect(quantile([], 0.5)).toBe(0);
  });
  it("compare la prévision à ce qui s'est passé (A41-F6)", () => {
    const prevu = { couverts: { bas: 70, prevu: 80, haut: 90 }, ca: { bas: 400_000, prevu: 480_000, haut: 560_000 } };
    const a = comparer("2026-11-07", prevu, { couverts: 92, ca: 500_000 }), b = comparer("2026-11-08", prevu, { couverts: 76, ca: 470_000 });
    expect(a.couverts).toMatchObject({ ecart: 12, ecartPourcent: 15, dansLaFourchette: false });
    expect(a.ca.dansLaFourchette).toBe(true);
    expect(b.couverts).toMatchObject({ ecart: -4, ecartPourcent: -5, dansLaFourchette: true });
    expect(bilanDesComparaisons([a, b])).toEqual({ jours: 2, dansLaFourchette: 1, erreurMoyennePourcent: 10 });
    expect(bilanDesComparaisons([])).toEqual({ jours: 0, dansLaFourchette: 0, erreurMoyennePourcent: null });
  });
});

describe("mise en place (A21)", () => {
  it("part de la prévision, sinon des ventes des mêmes jours, toujours au moins les réservations (A21-R1)", () => {
    expect(couvertsAttendus({ prevu: 80, memesJours: [50, 60], reservations: 40 })).toEqual({ couverts: 80, source: "previsions" });
    expect(couvertsAttendus({ prevu: 80, memesJours: [], reservations: 95 })).toEqual({ couverts: 95, source: "previsions" });
    expect(couvertsAttendus({ prevu: null, memesJours: [50, 60, 70], reservations: 40 })).toEqual({ couverts: 60, source: "ventes" });
    expect(couvertsAttendus({ prevu: null, memesJours: [50], reservations: 66 })).toEqual({ couverts: 66, source: "ventes" });
    expect(couvertsAttendus({ prevu: null, memesJours: [], reservations: 12 })).toEqual({ couverts: 12, source: "reservations" });
    expect(couvertsAttendus({ prevu: null, memesJours: [], reservations: 0 })).toEqual({ couverts: null, source: "aucune" });
  });
  it("répartit les couverts en portions d'après la part de chaque plat", () => {
    const m = portionsParPlat(100, [{ platId: "tartare", quantite: 30 }, { platId: "curry", quantite: 10 }], 50);
    expect(m.get("tartare")).toBe(60);
    expect(m.get("curry")).toBe(20);
    expect(portionsParPlat(100, [{ platId: "x", quantite: 3 }], 0).size).toBe(0);
  });
  const fiches = [
    { platId: "tartare", nom: "Tartare", poste: "froid", ingredients: [{ ingredientId: "boeuf", nom: "Bœuf haché", unite: "g" as const, brut: 150 }, { ingredientId: "oeuf", nom: "Œuf", unite: "piece" as const, brut: 1 }] },
    { platId: "blanquette", nom: "Blanquette", poste: "chaud", ingredients: [{ ingredientId: "veau", nom: "Veau", unite: "g" as const, brut: 200 }, { ingredientId: "oeuf", nom: "Œuf", unite: "piece" as const, brut: 1 }, { ingredientId: "sel", nom: "Sel", unite: null, brut: null }] },
  ];
  it("calcule ce qu'il faut de chaque ingrédient d'après les fiches, et dit ce qui manque", () => {
    const { besoins, incomplets } = besoinsDesPlats(new Map([["tartare", 10], ["blanquette", 5.5]]), fiches);
    expect(besoins).toEqual([
      { ingredientId: "oeuf", produit: "Œuf", unite: "piece", poste: "froid", besoin: 16 }, // 10 + 5,5 = 15,5, arrondi au-dessus ; le poste du plat qui en consomme le plus
      { ingredientId: "boeuf", produit: "Bœuf haché", unite: "g", poste: "froid", besoin: 1500 },
      { ingredientId: "veau", produit: "Veau", unite: "g", poste: "chaud", besoin: 1100 },
    ].sort((a, b) => a.poste.localeCompare(b.poste, "fr") || a.produit.localeCompare(b.produit, "fr")));
    expect(incomplets).toEqual(["Blanquette : Sel"]);
    expect(besoinsDesPlats(new Map(), fiches).besoins).toEqual([]);
  });
  it("déduit ce qui reste de la veille, jamais en dessous de zéro (A21-F6)", () => {
    const l = deduireRestes([{ ingredientId: "a", produit: "Fond", unite: "ml", poste: "chaud", besoin: 2000 }, { ingredientId: "b", produit: "Sauce", unite: "ml", poste: "chaud", besoin: 300 }, { ingredientId: "c", produit: "Pain", unite: "piece", poste: "froid", besoin: 20 }],
      new Map([["a", 500], ["b", 900]]));
    expect(l.map((x) => [x.produit, x.reste, x.aPreparer])).toEqual([["Fond", 500, 1500], ["Sauce", 300, 0], ["Pain", 0, 20]]);
  });
  it("ne déduit un reste que s'il se conserve encore", () => {
    expect(resteUtilisable("2026-11-13", "2026-11-14", 48)).toBe(true);
    expect(resteUtilisable("2026-11-13", "2026-11-14", 1)).toBe(true); // fin de service à 23 h 59, ouverture à minuit : une minute
    expect(resteUtilisable("2026-11-11", "2026-11-14", 48)).toBe(false);
    expect(resteUtilisable("2026-11-14", "2026-11-14", 48)).toBe(false);
    expect(resteUtilisable("2026-11-15", "2026-11-14", 48)).toBe(false);
  });
  it("range par poste, « Sans poste » à la fin", () => {
    expect(parPoste([{ poste: "Sans poste", n: 1 }, { poste: "froid", n: 2 }, { poste: "chaud", n: 3 }, { poste: "froid", n: 4 }]).map((g) => [g.poste, g.lignes.length])).toEqual([["chaud", 1], ["froid", 2], ["Sans poste", 1]]);
  });
  it("écrit l'étiquette : produit, préparation, date limite, qui l'a préparée (A21-R2)", () => {
    const prepare = instant("2026-11-14", "09:30", "Europe/Brussels");
    expect(dateLimite(prepare, 48).toISOString()).toBe(instant("2026-11-16", "09:30", "Europe/Brussels").toISOString());
    expect(texteEtiquette({ produit: "Fond de veau", prepareLe: prepare, limiteLe: dateLimite(prepare, 72), par: "Inès", fuseau: "Europe/Brussels" }))
      .toBe("Fond de veau\nPréparé le : 14/11/2026 à 09:30\nÀ consommer avant le : 17/11/2026 à 09:30\nPréparé par : Inès");
  });
});

describe("hygiène (A22)", () => {
  it("juge une température d'après les seuils", () => {
    expect(evaluerTemperature(3.5, 0, 4).conforme).toBe(true);
    expect(evaluerTemperature(4, 0, 4).conforme).toBe(true);
    expect(evaluerTemperature(6.5, 0, 4)).toEqual({ conforme: false, message: "Trop chaud : 6,5 °C pour un maximum de 4,0 °C." });
    expect(evaluerTemperature(-1, 0, 4).message).toContain("Trop froid");
    expect(evaluerTemperature(-12, -30, -18)).toMatchObject({ conforme: false });
    expect(evaluerTemperature(-20, -30, -18).conforme).toBe(true);
    expect(evaluerTemperature(-40, null, -18).conforme).toBe(true);
  });
  it("juge l'huile, le refroidissement et la remise en température (A22-F8)", () => {
    expect(evaluerHuile(22, 25).conforme).toBe(true);
    expect(evaluerHuile(27.5, 25).message).toContain("Changez l'huile");
    const t0 = new Date("2026-11-14T10:00:00Z"), apres = (min: number) => new Date(t0.getTime() + min * 60000);
    expect(evaluerRefroidissement({ tempDebut: 65, debutLe: t0, tempFin: 8, finLe: apres(100) }, { arrivee: 10, minutesMax: 120 }).conforme).toBe(true);
    expect(evaluerRefroidissement({ tempDebut: 65, debutLe: t0, tempFin: 14, finLe: apres(150) }, { arrivee: 10, minutesMax: 120 }).message).toMatch(/14,0 °C.*150 minutes/);
    expect(evaluerRefroidissement({ tempDebut: 65, debutLe: apres(10), tempFin: 8, finLe: t0 }, { arrivee: 10, minutesMax: 120 }).message).toContain("avant son début");
    expect(evaluerRemise({ temp: 70, debutLe: t0, finLe: apres(45) }, { atteindre: 63, minutesMax: 60 }).conforme).toBe(true);
    expect(evaluerRemise({ temp: 58, debutLe: t0, finLe: apres(90) }, { atteindre: 63, minutesMax: 60 }).message).toMatch(/58,0 °C.*90 minutes/);
  });
  it("donne des seuils par pays, marqués à faire valider", () => {
    expect(seuilsDe("be")).toMatchObject({ pays: "BE", connu: true, frigo: { max: 7 } });
    expect(seuilsDe("FR").frigo.max).toBe(4);
    expect(seuilsDe("CH")).toMatchObject({ connu: false });
    expect(seuilsDe("BE").avertissement).toContain("à faire valider");
  });
  it("dit ce qui est dû et en retard (A22-F5)", () => {
    const f = "Europe/Brussels", plan = { heures: ["09:00", "17:00"], jours: [] as number[] }, a = (h: string) => instant(AUJ, h, f);
    expect(echeances(plan, [], a("08:00"), f)).toEqual([]);
    expect(echeances(plan, [], a("09:30"), f).map((x) => [x.heure, x.etat])).toEqual([["09:00", "a-faire"]]);
    expect(echeances(plan, [], a("10:30"), f).map((x) => [x.heure, x.etat])).toEqual([["09:00", "en-retard"]]);
    expect(echeances(plan, [a("09:10")], a("17:20"), f).map((x) => [x.heure, x.etat])).toEqual([["09:00", "fait"], ["17:00", "a-faire"]]);
    expect(echeances(plan, [a("09:10")], a("18:30"), f).map((x) => [x.heure, x.etat])).toEqual([["09:00", "fait"], ["17:00", "en-retard"]]);
    // un relevé fait un peu en avance compte pour l'heure dite
    expect(echeances({ heures: ["17:00"], jours: [] }, [a("16:30")], a("16:45"), f).map((x) => [x.heure, x.etat])).toEqual([["17:00", "fait"]]);
    // le relevé de 9 h ne compte pas pour celui de 17 h
    expect(echeances(plan, [a("09:10")], a("17:30"), f).find((x) => x.heure === "17:00")?.etat).toBe("a-faire");
  });
  it("respecte les jours du plan et la date de création de l'appareil", () => {
    const f = "Europe/Brussels", maintenant = instant(AUJ, "20:00", f); // samedi
    expect(echeances({ heures: ["09:00"], jours: [1, 2, 3] }, [], maintenant, f)).toEqual([]);
    expect(echeances({ heures: ["09:00"], jours: [6] }, [], maintenant, f)).toHaveLength(1);
    expect(echeances({ heures: ["09:00", "17:00"], jours: [] }, [], maintenant, f, instant(AUJ, "12:00", f)).map((x) => x.heure)).toEqual(["17:00"]);
  });
  it("vérifie un plan de relevés", () => {
    expect(planValide(["08:00", "16:30"], [1, 7])).toBeNull();
    expect(planValide(["8h"], [])).toContain("08:00");
    expect(planValide(["08:00"], [0])).toContain("1 (lundi)");
  });
  it("écrit l'historique en CSV, corrections jointes", () => {
    const f = "Europe/Brussels", csv = csvHistorique([
      { le: instant("2026-11-14", "10:00", f), type: "Température", element: "Frigo bar", valeur: "6,5", conforme: false, commentaire: "Porte restée ouverte", actionCorrective: "Porte fermée, relevé refait", par: "Karim", corrections: [] },
      { le: instant("2026-11-13", "09:00", f), type: "Température", element: "Frigo bar", valeur: "3,0", conforme: true, commentaire: null, actionCorrective: null, par: "Inès",
        corrections: [{ texte: "Erreur de saisie", valeurCorrigee: 3.5, le: instant("2026-11-14", "11:00", f), par: "Inès" }] },
    ], f).split("\r\n");
    expect(csv[0]).toBe("﻿Date;Type;Élément;Valeur;Conforme;Commentaire;Action corrective;Fait par;Corrections");
    expect(csv[1]).toBe("2026-11-13 09:00;Température;Frigo bar;3,0;oui;;;Inès;2026-11-14 11:00, Inès : Erreur de saisie (valeur corrigée : 3,5)"); // trié du plus ancien au plus récent
    expect(csv[2]).toBe("2026-11-14 10:00;Température;Frigo bar;6,5;non;Porte restée ouverte;Porte fermée, relevé refait;Karim;");
  });
});

describe("anti-gaspillage (A45)", () => {
  const f = "Europe/Brussels", p = (produit: string, raison: "perime" | "trop-prepare" | "erreur" | "retour-de-salle" | "casse", cout: number | null, jour: string, quantite = 100) =>
    ({ ingredientId: produit.toLowerCase(), produit, unite: "g", quantite, raison, cout, le: instant(jour, "15:00", f) });
  it("chiffre une perte au prix d'achat", () => {
    expect(coutPerte(500, { centimes: 1800, pour: 1000 })).toBe(900);
    expect(coutPerte(500, null)).toBeNull();
  });
  const pertes = [p("Crème", "trop-prepare", 300, "2026-11-02"), p("Crème", "perime", 200, "2026-11-04"), p("Veau", "perime", 1200, "2026-11-04"), p("Veau", "erreur", 800, "2026-11-11"), p("Sel", "casse", null, "2026-11-12")];
  it("fait le bilan par semaine, par produit et par raison, et tout retombe sur le total (A45-C1)", () => {
    const b = bilanDesPertes(pertes, { fuseau: f, du: "2026-11-02", au: "2026-11-15", achats: 25_000 });
    expect(b.total).toBe(2500);
    expect(b.parSemaine.map((s) => [s.lundi, s.total])).toEqual([["2026-11-02", 1700], ["2026-11-09", 800]]);
    expect(b.parProduit.map((x) => [x.produit, x.cout])).toEqual([["Veau", 2000], ["Crème", 500], ["Sel", 0]]);
    expect(b.parRaison.map((x) => [x.raison, x.cout])).toEqual([["perime", 1400], ["erreur", 800], ["trop-prepare", 300], ["casse", 0]]);
    expect(b.parProduit.reduce((s, x) => s + x.cout, 0)).toBe(2500);
    expect(b.parRaison.reduce((s, x) => s + x.cout, 0)).toBe(2500);
    expect(b.parSemaine.reduce((s, x) => s + x.total, 0)).toBe(2500);
    expect(b.parSemaine[0]!.parRaison.map((x) => x.raison)).toEqual(["perime", "trop-prepare"]);
    expect(b.sansPrix).toEqual(["Sel"]);
    expect(b.partDesAchats).toEqual({ achats: 25_000, pourcent: 10 });
  });
  it("montre aussi les semaines sans perte, et pas de part sans achats", () => {
    const b = bilanDesPertes([p("Crème", "perime", 300, "2026-11-16")], { fuseau: f, du: "2026-11-02", au: "2026-11-22", achats: null });
    expect(b.parSemaine.map((s) => [s.lundi, s.total])).toEqual([["2026-11-02", 0], ["2026-11-09", 0], ["2026-11-16", 300]]);
    expect(b.partDesAchats).toBeNull();
  });
  it("propose des pistes d'après la raison et le produit qui coûtent le plus", () => {
    const b = bilanDesPertes(pertes, { fuseau: f, du: "2026-11-02", au: "2026-11-15", achats: null });
    const l = pistes(b);
    expect(l[0]).toContain("Périmé est la première cause (56 %");
    expect(l[1]).toContain("Veau pèse 80 %");
    expect(pistes(bilanDesPertes([], { fuseau: f, du: "2026-11-02", au: "2026-11-15", achats: null }))).toEqual([]);
  });
  it("repère les produits proches de leur date limite et propose des plats (A45-R2)", () => {
    const lots = [
      { id: "1", produit: "Crème", ingredientId: "creme", lot: "L1", dlc: "2026-11-15", fournisseur: "Laiterie" },
      { id: "2", produit: "Veau", ingredientId: null, lot: "L2", dlc: "2026-11-13", fournisseur: "Boucher" },
      { id: "3", produit: "Poireaux", ingredientId: null, lot: "L3", dlc: "2026-11-20", fournisseur: "Maraîcher" },
      { id: "4", produit: "Œufs", ingredientId: null, lot: "L4", dlc: "2026-11-01", fournisseur: "Ferme" },
      { id: "5", produit: "Beurre", ingredientId: "beurre", lot: "L5", dlc: "2026-11-17", fournisseur: "Laiterie" },
    ];
    const proches = lotsProches(lots, AUJ, 3);
    expect(proches.map((x) => [x.produit, x.joursRestants])).toEqual([["Veau", -1], ["Crème", 1], ["Beurre", 3]]);
    const plats = [
      { platId: "p1", nom: "Blanquette", ingredients: [{ ingredientId: "x", nom: "veau" }, { ingredientId: "creme", nom: "Crème" }] },
      { platId: "p2", nom: "Gratin", ingredients: [{ ingredientId: "beurre", nom: "Beurre" }] },
      { platId: "p3", nom: "Salade", ingredients: [{ ingredientId: "y", nom: "Laitue" }] },
    ];
    // le veau est déjà périmé : il n'est pas proposé ; la blanquette n'est retenue que pour la crème
    expect(propositionsPlatDuJour(proches, plats)).toEqual([{ platId: "p1", nom: "Blanquette", produits: ["Crème"] }, { platId: "p2", nom: "Gratin", produits: ["Beurre"] }]);
  });
});

describe("dépenses (A39)", () => {
  const rec = (x: Partial<RecurrenteLue>): RecurrenteLue => ({ id: "r", categorieId: "loyer", libelle: "Loyer", montant: 150_000, frequence: "mensuelle", jourDuMois: 1, debut: "2026-01-01", fin: null, ...x });
  it("compte les jours et les périodes d'un mois", () => {
    expect(joursDuMois("2026-02")).toBe(28);
    expect(joursDuMois("2028-02")).toBe(29);
    expect(periodeDuMois("2026-11")).toEqual({ du: "2026-11-01", au: "2026-11-30" });
    expect(moisPrecedent("2026-01")).toBe("2025-12");
    expect(CATEGORIES_PAR_DEFAUT.some((c) => c.nom === "Loyer" && c.sorte === "fixe")).toBe(true);
  });
  it("fait revenir les charges à leur fréquence, entre leur début et leur fin (A39-F5)", () => {
    expect(recurrentesDuMois("2026-11", [rec({})])).toEqual([{ id: "r", categorieId: "loyer", libelle: "Loyer", montant: 150_000, jour: "2026-11-01" }]);
    expect(recurrentesDuMois("2025-12", [rec({})])).toEqual([]);
    expect(recurrentesDuMois("2026-12", [rec({ fin: "2026-11-30" })])).toEqual([]);
    expect(recurrentesDuMois("2026-11", [rec({ jourDuMois: 28, fin: "2026-11-15" })])).toEqual([]);
    const trim = rec({ frequence: "trimestrielle", debut: "2026-02-10", jourDuMois: 10 });
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((m) => recurrentesDuMois(`2026-${String(m).padStart(2, "0")}`, [trim]).length).join(",")).toBe("2,5,8,11");
    const an = rec({ frequence: "annuelle", debut: "2025-03-05", jourDuMois: 5 });
    expect(recurrentesDuMois("2026-03", [an])).toHaveLength(1);
    expect(recurrentesDuMois("2026-04", [an])).toHaveLength(0);
    expect(recurrentesDuMois("2025-03", [an])).toHaveLength(1);
  });
  it("réunit les charges saisies et celles qui reviennent, avec leur catégorie", () => {
    const cats = [{ id: "loyer", nom: "Loyer", sorte: "fixe" as const }, { id: "energie", nom: "Énergie", sorte: "variable" as const }];
    const l = chargesDuMois("2026-11", [{ id: "c1", categorieId: "energie", libelle: "Électricité", montant: 42_000, jour: "2026-11-05" }, { id: "c2", categorieId: "energie", libelle: "Octobre", montant: 9_000, jour: "2026-10-30" }], [rec({})], cats);
    expect(l.map((x) => [x.origine, x.categorie, x.sorte, x.montant])).toEqual([["recurrente", "Loyer", "fixe", 150_000], ["saisie", "Énergie", "variable", 42_000]]);
  });
  it("calcule le résultat du mois : ventes - matières - personnel - autres charges, au centime (A39-R1)", () => {
    const r = calculerResultat({
      ventes: { ttc: 3_630_000, tva: 630_000, ht: 3_000_000, additions: 410 },
      matieres: [{ commandeId: "a", numero: 12, fournisseur: "Boucher", jour: "2026-11-03", total: 600_000, facture: { numero: "F-1", montant: 610_000 } }, { commandeId: "b", numero: 13, fournisseur: "Maraîcher", jour: "2026-11-10", total: 250_000, facture: null }],
      personnel: { montant: 1_100_000, source: "planning", detail: { cuisine: 700_000, salle: 400_000 }, sansTaux: [] },
      charges: [{ origine: "recurrente", id: "r", categorieId: "loyer", categorie: "Loyer", sorte: "fixe", libelle: "Loyer", montant: 150_000, jour: "2026-11-01" }, { origine: "saisie", id: "c", categorieId: "energie", categorie: "Énergie", sorte: "variable", libelle: "Électricité", montant: 42_000, jour: "2026-11-05" },
        { origine: "saisie", id: "d", categorieId: "energie", categorie: "Énergie", sorte: "variable", libelle: "Gaz", montant: 8_000, jour: "2026-11-06" }],
    });
    expect(r.lignes.ventes.montant).toBe(3_000_000);
    expect(r.lignes.matieres.montant).toBe(850_000);
    expect(r.lignes.personnel.montant).toBe(1_100_000);
    expect(r.lignes.autresCharges.montant).toBe(200_000);
    expect(r.lignes.autresCharges.parCategorie.map((c) => [c.categorie, c.montant, c.lignes.length])).toEqual([["Loyer", 150_000, 1], ["Énergie", 50_000, 2]]);
    expect(r.resultat).toBe(3_000_000 - 850_000 - 1_100_000 - 200_000);
    expect(r.resultat).toBe(850_000);
    expect(r.margePourcent).toBe(28.3);
    expect(calculerResultat({ ventes: { ttc: 0, tva: 0, ht: 0, additions: 0 }, matieres: [], personnel: { montant: 0, source: "aucune", detail: {}, sansTaux: [] }, charges: [] })).toMatchObject({ resultat: 0, margePourcent: null });
  });
  it("donne le seuil de rentabilité et dit si l'on est au-dessus ou en dessous à la mi-mois (A39-C1, A39-F7)", () => {
    // 30 jours, au 15 : 1 500 000 de ventes ; matières et charges variables : 600 000 + 150 000 ; charges fixes du mois : 1 500 000
    const base = { mois: "2026-11", aujourdhui: "2026-11-15", matieres: 600_000, chargesVariables: 150_000, chargesFixes: 1_500_000 };
    const a = seuilDeRentabilite({ ...base, ventes: 1_500_000 });
    if (!a.calculable) throw new Error("un seuil était attendu");
    expect(a.margeSurCoutsVariablesPermille).toBe(500);
    expect(a.seuilMois).toBe(3_000_000);
    expect(a.seuilAuJour).toBe(1_500_000);
    expect(a).toMatchObject({ position: "au-dessus", ecart: 0, projectionFinDeMois: 3_000_000, joursEcoules: 15, joursDuMois: 30 });
    const b = seuilDeRentabilite({ ...base, ventes: 1_200_000, matieres: 480_000, chargesVariables: 120_000 });
    if (!b.calculable) throw new Error("un seuil était attendu");
    expect(b).toMatchObject({ position: "en-dessous", seuilMois: 3_000_000, ecart: -300_000 });
    expect(seuilDeRentabilite({ ...base, ventes: 0 })).toMatchObject({ calculable: false });
    expect(seuilDeRentabilite({ ...base, ventes: 1_000_000, matieres: 900_000, chargesVariables: 200_000 })).toMatchObject({ calculable: false });
    expect(seuilDeRentabilite({ ...base, aujourdhui: "2026-10-31", ventes: 0 })).toMatchObject({ calculable: false, joursEcoules: 0 });
    // un mois fini : tous les jours comptent
    expect(seuilDeRentabilite({ ...base, aujourdhui: "2026-12-05", ventes: 3_200_000, matieres: 1_280_000, chargesVariables: 320_000 })).toMatchObject({ calculable: true, joursEcoules: 30, position: "au-dessus" });
  });
  it("projette la trésorerie semaine par semaine", () => {
    const t = projeterTresorerie({ solde: 1_000_000, aujourdhui: "2026-11-14", semaines: 3, ventesHebdo: 700_000, matieresHebdo: 200_000, personnelHebdo: 300_000, chargesSaisiesHebdo: 50_000,
      echeances: [{ jour: "2026-11-20", libelle: "Assurance", montant: 100_000 }, { jour: "2026-12-01", libelle: "Loyer", montant: 600_000 }, { jour: "2027-02-01", libelle: "Loin", montant: 1 }] });
    expect(t.semaines.map((s) => [s.du, s.au, s.sorties.chargesQuiReviennent, s.soldeFin])).toEqual([["2026-11-14", "2026-11-20", 100_000, 1_050_000], ["2026-11-21", "2026-11-27", 0, 1_200_000], ["2026-11-28", "2026-12-04", 600_000, 750_000]]);
    expect(t.premiereSemaineNegative).toBeNull();
    const pire = projeterTresorerie({ solde: 100_000, aujourdhui: "2026-11-14", semaines: 2, ventesHebdo: 100_000, matieresHebdo: 100_000, personnelHebdo: 100_000, chargesSaisiesHebdo: 0, echeances: [] });
    expect(pire.semaines[0]!.soldeFin).toBe(0);
    expect(pire.premiereSemaineNegative).toBe("2026-11-21");
    expect(pire.semaines[1]!.soldeFin).toBe(-100_000);
  });
});
