/** Les calculs purs de l'accueil : coordonnées, créneaux, garantie, temps d'attente. Aucune base de données ici. */
import { describe, expect, it } from "vitest";
import { normaliserEmail, normaliserTelephone } from "../src/apps/accueil/contacts.js";
import { attenteEstimee, creneauxDuJour, creneauxProches, dateValide, dureeDuRepas, garantieDemandee, type Jour, lireReglagesFile, lireReglagesReservations, refusDuCreneau, tableLibre } from "../src/apps/accueil/creneaux.js";

const reglages = lireReglagesReservations(undefined);
const tables = [{ id: "t2", nom: "2", places: 2 }, { id: "t4", nom: "4", places: 4 }, { id: "t6", nom: "6", places: 6 }];
/** Un samedi à venir : midi et soir. */
const samedi: Jour = { date: "2026-11-21", jour: 6, horaires: { "6": [["12:00", "14:30"], ["19:00", "22:30"]] }, maintenant: -5000 };
const heures = (j: Jour, couverts: number, occupations: { tableId: string; debut: number; fin: number }[] = [], enLigne = true) =>
  creneauxDuJour(j, reglages, tables, occupations, couverts, { enLigne }).filter((c) => c.libre).map((c) => c.heure);

describe("reconnaître une personne (moteur Clients, M7-1)", () => {
  it("l'e-mail est comparé sans majuscules ni espaces ; un e-mail mal formé n'est pas gardé", () => {
    expect(normaliserEmail("  Lea.Martin@Exemple.BE ")).toBe("lea.martin@exemple.be");
    expect(normaliserEmail("lea.martin")).toBeNull();
    expect(normaliserEmail("")).toBeNull();
    expect(normaliserEmail(null)).toBeNull();
  });
  it("le téléphone prend une seule forme, quelle que soit la façon de l'écrire", () => {
    for (const ecrit of ["0475 12 34 56", "0475/12.34.56", "+32 475 12 34 56", "0032475123456", "+32 (0)475 12 34 56"]) expect(normaliserTelephone(ecrit, "BE")).toBe("+32475123456");
    expect(normaliserTelephone("06 12 34 56 78", "FR")).toBe("+33612345678");
    expect(normaliserTelephone("12", "BE")).toBeNull();
    expect(normaliserTelephone("appelez-moi", "BE")).toBeNull();
    expect(normaliserTelephone(undefined, "BE")).toBeNull();
  });
});

describe("les réglages des réservations et de la file", () => {
  it("prennent leurs valeurs par défaut quand rien n'est saisi ou que c'est mal formé", () => {
    expect(reglages).toMatchObject({ pas: 15, delaiMinimum: 60, groupeMaxEnLigne: 8, dernierAccueil: 60, absencesSignalees: 2, garantie: null, rappel: { heuresAvant: 24, canaux: ["email"] } });
    expect(lireReglagesReservations({ pas: "vite", groupeMaxEnLigne: -3, garantie: { sorte: "cheque" } })).toMatchObject({ pas: 15, groupeMaxEnLigne: 8, garantie: null });
    expect(lireReglagesReservations({ rappel: null }).rappel).toBeNull();
    expect(lireReglagesFile({ delaiMinutes: 5 })).toEqual({ delaiMinutes: 5, groupeMax: 8 });
  });
  it("la durée du repas dépend du nombre de couverts (A11-F2)", () => {
    expect([1, 2, 3, 6, 7, 20].map((n) => dureeDuRepas(reglages, n))).toEqual([90, 90, 120, 120, 150, 150]);
    const r = lireReglagesReservations({ durees: [{ jusqua: 4, minutes: 75 }, { jusqua: 10, minutes: 135 }] });
    expect([2, 5, 30].map((n) => dureeDuRepas(r, n))).toEqual([75, 135, 135]);
  });
  it("reconnaît une date qui existe", () => {
    expect(dateValide("2026-11-21")).toBe(true);
    expect(dateValide("2026-02-31")).toBe(false);
    expect(dateValide("21/11/2026")).toBe(false);
  });
});

describe("les créneaux d'un jour (moteur Créneaux, M6 ; règle A11-R1)", () => {
  it("ne propose que des heures pendant un service ouvert, assez tôt avant sa fin", () => {
    // midi : de 12:00 à 13:30 (le service finit à 14:30, dernière réservation une heure avant) ; soir : de 19:00 à 21:30
    expect(heures(samedi, 2)).toEqual(["12:00", "12:15", "12:30", "12:45", "13:00", "13:15", "13:30", "19:00", "19:15", "19:30", "19:45", "20:00", "20:15", "20:30", "20:45", "21:00", "21:15", "21:30"]);
    expect(refusDuCreneau(samedi, reglages, 16 * 60, { enLigne: true })?.code).toBe("ferme");
    expect(refusDuCreneau(samedi, reglages, 22 * 60, { enLigne: true })).toMatchObject({ code: "trop-tard-dans-le-service", message: "Le service se termine à 22:30. Choisissez une heure plus tôt." });
  });
  it("un jour sans service, une fermeture exceptionnelle ou des horaires jamais saisis ne proposent rien (M6-2)", () => {
    expect(heures({ ...samedi, jour: 1 }, 2)).toEqual([]);
    expect(refusDuCreneau({ ...samedi, jour: 1 }, reglages, 20 * 60, { enLigne: false })?.code).toBe("ferme");
    const conges = { ...samedi, fermetures: [{ du: "2026-11-20", au: "2026-11-22", raison: "Congés annuels" }] };
    expect(heures(conges, 2)).toEqual([]);
    expect(refusDuCreneau(conges, reglages, 20 * 60, { enLigne: false })?.message).toBe("Le restaurant est fermé ce jour-là (Congés annuels). Choisissez une autre date.");
    expect(refusDuCreneau({ ...samedi, horaires: undefined }, reglages, 20 * 60, { enLigne: false })?.code).toBe("horaires-manquants");
  });
  it("une heure passée n'est jamais proposée ; en ligne, il faut en plus respecter le délai minimum", () => {
    const a19h30: Jour = { ...samedi, maintenant: 19 * 60 + 30 };
    expect(heures(a19h30, 2, [], true)[0]).toBe("20:30"); // une heure de délai en ligne
    expect(heures(a19h30, 2, [], false)[0]).toBe("19:30"); // l'équipe peut réserver pour tout de suite
    expect(refusDuCreneau(a19h30, reglages, 19 * 60, { enLigne: false })?.code).toBe("creneau-passe");
    expect(refusDuCreneau(a19h30, reglages, 20 * 60, { enLigne: true })?.code).toBe("trop-proche");
    expect(heures({ ...samedi, maintenant: 3000 }, 2)).toEqual([]); // le jour est passé
  });
  it("une heure n'est libre que s'il reste une table assez grande pendant toute la durée du repas", () => {
    // la table de 6 est prise de 20:00 à 22:00 : six personnes ne peuvent ni arriver pendant, ni commencer un repas de deux heures qui la croiserait
    const prise = [{ tableId: "t6", debut: 20 * 60, fin: 22 * 60 }];
    expect(heures(samedi, 6, prise).filter((h) => h >= "19:00")).toEqual([]);
    expect(heures(samedi, 6, [{ tableId: "t6", debut: 21 * 60, fin: 23 * 60 }]).filter((h) => h >= "19:00")).toEqual(["19:00"]);
    // deux personnes ont encore les tables de 2 et de 4
    expect(heures(samedi, 2, prise)).toContain("20:00");
    // une table qui se libère à 20:00 est libre à 20:00 : la fin n'est pas comprise
    expect(heures(samedi, 6, [{ tableId: "t6", debut: 18 * 60, fin: 20 * 60 }]).filter((h) => h >= "19:00")[0]).toBe("20:00");
    // un créneau complet est rendu, marqué complet, pour proposer la liste d'attente
    expect(creneauxDuJour(samedi, reglages, tables, prise, 6, { enLigne: true }).find((c) => c.heure === "20:00")).toEqual({ heure: "20:00", libre: false });
    // personne ne tient à neuf
    expect(heures(samedi, 9)).toEqual([]);
  });
  it("donne la plus petite table qui convient, pour garder les grandes aux groupes", () => {
    expect(tableLibre(tables, [], 2, 1200, 1290)?.id).toBe("t2");
    expect(tableLibre(tables, [{ tableId: "t2", debut: 1200, fin: 1290 }], 2, 1230, 1320)?.id).toBe("t4");
    expect(tableLibre(tables, [], 5, 1200, 1320)?.id).toBe("t6");
    expect(tableLibre(tables, [{ tableId: "t6", debut: 1200, fin: 1320 }], 5, 1200, 1320)).toBeNull();
  });
  it("quand l'heure demandée est complète, propose les heures libres les plus proches (A11-F13)", () => {
    const creneaux = creneauxDuJour(samedi, reglages, tables, [{ tableId: "t6", debut: 20 * 60, fin: 22 * 60 }], 6, { enLigne: true });
    expect(creneauxProches(creneaux, "20:00")).toEqual(["13:30", "13:15", "13:00"]);
    const soir = creneauxDuJour(samedi, reglages, tables, [{ tableId: "t6", debut: 20 * 60 + 30, fin: 22 * 60 + 30 }], 6, { enLigne: true });
    expect(creneauxProches(soir, "20:30", 2)).toEqual(["13:30", "13:15"]);
    expect(creneauxProches(creneauxDuJour(samedi, reglages, tables, [{ tableId: "t2", debut: 1200, fin: 1290 }, { tableId: "t4", debut: 1200, fin: 1290 }, { tableId: "t6", debut: 1200, fin: 1290 }], 2, { enLigne: true }), "20:00", 2)).toEqual(["21:30", "13:30"]);
  });
});

describe("la garantie contre les absences (A11-F4, règle A11-R3)", () => {
  it("n'est demandée qu'à partir du nombre de couverts et les jours choisis, avec sa politique d'annulation écrite", () => {
    const r = lireReglagesReservations({ garantie: { sorte: "acompte", aPartirDe: 6, montantParCouvert: 1000, jours: [5, 6], annulationGratuiteHeures: 48 } });
    expect(garantieDemandee(r, 4, 6)).toBeNull();
    expect(garantieDemandee(r, 6, 2)).toBeNull();
    const g = garantieDemandee(r, 6, 6)!;
    expect(g).toMatchObject({ sorte: "acompte", montant: 6000, annulationGratuiteHeures: 48 });
    expect(g.politique).toContain("Il vous est rendu si vous annulez au moins 48 heures avant.");
    expect(g.politique).toMatch(/60,00/);
    const e = garantieDemandee(lireReglagesReservations({ garantie: { sorte: "empreinte", montantParCouvert: 2000 } }), 2, 1)!;
    expect(e).toMatchObject({ sorte: "empreinte", montant: 4000, annulationGratuiteHeures: 24 });
    expect(e.politique).toContain("Rien n'est prélevé si vous venez");
  });
});

describe("le temps d'attente de la file (règle A16-R1)", () => {
  const salle = (occupees: (number | null)[]) => [{ id: "a", places: 2, occupeeDepuis: occupees[0]! }, { id: "b", places: 4, occupeeDepuis: occupees[1]! }];
  it("vient du rythme réel des tables : sans repas terminé pour le mesurer, on ne donne aucun chiffre", () => {
    expect(attenteEstimee({ couverts: 2, devant: [], tables: salle([10, 10]), dureesReelles: [] })).toBeNull();
    expect(attenteEstimee({ couverts: 6, devant: [], tables: salle([10, 10]), dureesReelles: [60] })).toBeNull(); // aucune table assez grande
  });
  it("une table libre de la bonne taille et personne devant : pas d'attente", () => {
    expect(attenteEstimee({ couverts: 2, devant: [], tables: salle([null, 30]), dureesReelles: [] })).toBe(0);
  });
  it("compte le temps qu'il reste à la table qui se libère la première, d'après la durée médiane des derniers repas", () => {
    // médiane de 50, 60, 90 : 60 minutes. La table de 2 est occupée depuis 40 minutes, celle de 4 depuis 15.
    const base = { tables: salle([40, 15]), dureesReelles: [90, 50, 60] };
    expect(attenteEstimee({ couverts: 2, devant: [], ...base })).toBe(20);
    expect(attenteEstimee({ couverts: 4, devant: [], ...base })).toBe(45);
    // un rythme plus lent allonge l'attente : ce n'est pas un chiffre fixe
    expect(attenteEstimee({ couverts: 2, devant: [], tables: salle([40, 15]), dureesReelles: [100, 100] })).toBe(60);
  });
  it("les groupes arrivés avant passent d'abord, chacun sur la première table de sa taille", () => {
    const base = { tables: salle([40, 15]), dureesReelles: [60] };
    // un groupe de 2 devant prend la table de 2 dans 20 minutes : le suivant aura celle de 4 dans 45 minutes
    expect(attenteEstimee({ couverts: 2, devant: [2], ...base })).toBe(45);
    // deux groupes de 2 devant : la table de 2 reviendra dans 20 + 60 minutes
    expect(attenteEstimee({ couverts: 2, devant: [2, 2], ...base })).toBe(80);
    // un groupe de 4 devant ne prend pas la table de 2
    expect(attenteEstimee({ couverts: 2, devant: [4], ...base })).toBe(20);
  });
  it("une table qui dépasse déjà la durée habituelle est attendue bientôt, pas « tout de suite »", () => {
    expect(attenteEstimee({ couverts: 2, devant: [], tables: salle([75, 75]), dureesReelles: [60] })).toBe(5);
  });
});
