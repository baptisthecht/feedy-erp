/** Les calculs de Chiffres, Contrôle, Analyse de la carte et Brief du jour : des fonctions pures, testées sans base de données. */
import { describe, expect, it } from "vitest";
import { analyserCarte, effetPrix, type PlatCarte, platsAnnules, platsEnsemble } from "../src/apps/gestion/analyse.calcul.js";
import { briefsDus, composerMatin, composerSoir, LIGNES_AU_PLUS, lireReglage } from "../src/apps/gestion/brief.calcul.js";
import { additionsDe, calculerChiffres, type CommandeLue, comparer, detaillerAddition, estAbsorbee, type LigneLue, type Montant, objectifs, resumer } from "../src/apps/gestion/chiffres.calcul.js";
import { type ActionLue, calculerControle, ecrireRapport, lireSeuils, SEUILS_PAR_DEFAUT } from "../src/apps/gestion/controle.calcul.js";
import { enCsv, montantCsv } from "../src/apps/gestion/csv.js";
import { momentLocal, periodeDeComparaison, serviceDe, verifierPeriode } from "../src/apps/gestion/periode.js";
import { calculerAddition } from "../src/apps/salle/calcul.js";

const FUSEAU = "Europe/Brussels", R = { fuseau: FUSEAU, maintenant: new Date("2026-11-14T23:00:00Z") };
let n = 0;
/** Une heure de Bruxelles en novembre (UTC+1). */
const a = (hhmm: string, jour = "2026-11-14") => new Date(new Date(`${jour}T${hhmm}:00Z`).getTime() - 3600_000);
const ligne = (nom: string, prix: number, plus: Partial<LigneLue> = {}): LigneLue => ({
  id: `l${++n}`, platId: nom, nom, prixUnitaire: prix, quantite: 1, tauxTva: 120, etat: "servie", offert: false, convive: null, couvert: null, categorie: "Plats", raison: null, envoyeeLe: null, preteLe: null, ...plus });
const commande = (plus: Partial<CommandeLue> = {}): CommandeLue => ({ id: `c${++n}`, numero: n, canal: "table", table: "12", zone: "Salle", serveurId: "karim", couverts: 2, ouverteLe: a("12:30"), fermeeLe: null, lignes: [], remises: [], paiements: [], ...plus });
const paye = (montant: number, moyen = "carte", pourboire = 0) => ({ montant, pourboire, moyen, statut: "reussi", expireLe: null, creeLe: a("13:30") });
const somme = <T>(l: T[], f: (x: T) => number) => l.reduce((t, x) => t + f(x), 0);
/** Un samedi : la 12 à midi avec une remise de 10 %, la 7 le soir avec un plat annulé et un plat offert, un comptoir. */
const samedi = (): CommandeLue[] => [
  commande({ couverts: 3, lignes: [ligne("Burrata", 1400, { categorie: "Entrées", envoyeeLe: a("12:35"), preteLe: a("12:45") }), ligne("Tartare", 2150, { envoyeeLe: a("12:35"), preteLe: a("12:55") }), ligne("Vin", 650, { quantite: 2, tauxTva: 210, categorie: null, envoyeeLe: a("13:05") })],
    remises: [{ sorte: "pourcent", valeur: 10 }], paiements: [paye(2000), paye(2365, "especes", 300)], fermeeLe: a("14:00") }),
  commande({ table: "7", zone: null, serveurId: "lea", ouverteLe: a("20:10"), lignes: [ligne("Tartare", 2150, { envoyeeLe: a("20:15") }), ligne("Curry", 1600, { etat: "annulee", raison: "Erreur de saisie", envoyeeLe: a("20:15") }), ligne("Burrata", 1400, { offert: true, raison: "attente", categorie: "Entrées", envoyeeLe: a("20:15") }), ligne("Dessert", 800, { etat: "a-envoyer" })] }),
  commande({ canal: "comptoir", table: null, zone: null, serveurId: null, couverts: 1, ouverteLe: a("21:00"), lignes: [ligne("Curry", 1600, { envoyeeLe: a("21:01") })], paiements: [paye(1600)] }),
];

describe("les périodes, dans le fuseau du restaurant", () => {
  it("un instant se lit à l'heure du restaurant, changement d'heure compris", () => {
    expect(momentLocal(new Date("2026-11-14T23:30:00Z"), FUSEAU)).toEqual({ date: "2026-11-15", heure: 0, hhmm: "00:30", jour: 7 });
    expect(momentLocal(new Date("2026-07-01T21:59:00Z"), FUSEAU)).toMatchObject({ date: "2026-07-01", hhmm: "23:59", jour: 3 });
    expect(momentLocal(new Date("2026-03-29T01:30:00Z"), FUSEAU).hhmm).toBe("03:30"); // la nuit du passage à l'heure d'été
    expect(momentLocal(new Date("2026-11-14T23:30:00Z"), "America/Montreal").date).toBe("2026-11-14");
  });
  it("midi ou soir : d'après les horaires quand ils existent, sinon d'après la coupure", () => {
    const m = (hhmm: string) => ({ date: "2026-11-14", heure: Number(hhmm.slice(0, 2)), hhmm, jour: 6 });
    expect([serviceDe(m("12:30")), serviceDe(m("15:59")), serviceDe(m("16:00")), serviceDe(m("00:40"))]).toEqual(["midi", "midi", "soir", "soir"]);
    const horaires = { "6": [["11:30", "15:00"], ["18:00", "23:00"]] as [string, string][] };
    expect([serviceDe(m("15:40"), horaires), serviceDe(m("17:10"), horaires), serviceDe(m("11:00"), horaires)]).toEqual(["midi", "soir", "midi"]);
    expect(serviceDe(m("17:00"), undefined, "17:30")).toBe("midi");
  });
  it("comparer deux périodes : la précédente, la semaine d'avant, l'an dernier sur les mêmes jours de la semaine", () => {
    const p = { du: "2026-11-09", au: "2026-11-15" };
    expect(periodeDeComparaison(p, "precedente")).toEqual({ du: "2026-11-02", au: "2026-11-08" });
    expect(periodeDeComparaison({ du: "2026-11-14", au: "2026-11-14" }, "semaine")).toEqual({ du: "2026-11-07", au: "2026-11-07" });
    expect(periodeDeComparaison({ du: "2026-11-14", au: "2026-11-14" }, "annee")).toEqual({ du: "2025-11-15", au: "2025-11-15" }); // un samedi aussi
  });
  it("une période mal écrite est refusée en disant comment faire", () => {
    expect(verifierPeriode({ du: "2026-11-01", au: "2026-11-30" })).toBeNull();
    expect(verifierPeriode({ du: "14/11/2026", au: "2026-11-30" })).toBe("Indiquez les dates sous la forme 2026-11-14.");
    expect(verifierPeriode({ du: "2026-02-30", au: "2026-03-01" })).toMatch(/sous la forme/);
    expect(verifierPeriode({ du: "2026-11-30", au: "2026-11-01" })).toMatch(/échangez/);
    expect(verifierPeriode({ du: "2024-01-01", au: "2026-11-01" })).toMatch(/trop longue/);
  });
});

describe("Chiffres : un chiffre est le même partout (A36-R1, A36-C1)", () => {
  it("le total d'une addition est celui de calculerAddition, et ses lignes le recomposent au centime, toutes taxes et hors taxes", () => {
    for (const c of samedi()) {
      const d = detaillerAddition(c, R), ticket = calculerAddition({ lignes: c.lignes, remises: c.remises, paiements: c.paiements });
      expect(d.ttc).toBe(ticket.total);
      expect(d.tva).toBe(somme(ticket.tva, (t) => t.tva));
      expect([somme(d.lignes, (l) => l.ttc), somme(d.lignes, (l) => l.tva), somme(d.lignes, (l) => l.ht)]).toEqual([d.ttc, d.tva, d.ht]);
      for (const t of ticket.tva) expect(somme(d.lignes.filter((l) => l.ligne.tauxTva === t.taux), (l) => l.tva)).toBe(t.tva);
    }
    // 14,00 + 21,50 + 13,00 = 48,50 ; remise de 10 % = 4,85 ; il reste 43,65
    expect(detaillerAddition(samedi()[0]!, R)).toMatchObject({ ttc: 4365, remises: { nombre: 1, montant: 485 } });
  });
  it("un plat est dû une fois envoyé, ni annulé ni offert ; le pourboire est à part du chiffre", () => {
    const c = calculerChiffres(samedi(), { ...R, periode: { du: "2026-11-14", au: "2026-11-14" }, places: 20 });
    expect(c.resume.total).toEqual({ ttc: 4365 + 2150 + 1600, tva: c.resume.total.tva, ht: 8115 - c.resume.total.tva });
    expect(c.resume).toMatchObject({ additions: 3, couverts: 6, pourboires: 300, encaisse: 5965, resteAPayer: 2150,
      remises: { nombre: 1, montant: 485 }, offerts: { nombre: 1, montant: 1400 }, annulations: { nombre: 1, montant: 1600 } });
    expect(c.resume.ticketMoyen).toEqual({ parAddition: { ttc: 2705, ht: Math.round(c.resume.total.ht / 3) }, parCouvert: { ttc: 1353, ht: Math.round(c.resume.total.ht / 6) } });
    expect(c.resume.encaisse + c.resume.resteAPayer).toBe(c.resume.total.ttc);
  });
  it("chaque découpage retombe sur le total : jour, heure, service, canal, zone, catégorie, plat, serveur, taux de TVA (A36-F1, A36-F7)", () => {
    const c = calculerChiffres(samedi(), { ...R, periode: { du: "2026-11-13", au: "2026-11-15" }, noms: { karim: "Karim", lea: "Léa" } });
    for (const decoupage of [c.parJour, c.parHeure, c.parService, c.parCanal, c.parZone, c.parCategorie, c.parPlat, c.parServeur, c.parTaux] as Montant[][])
      expect([somme(decoupage, (x) => x.ttc), somme(decoupage, (x) => x.tva), somme(decoupage, (x) => x.ht)]).toEqual([c.resume.total.ttc, c.resume.total.tva, c.resume.total.ht]);
    expect(c.parJour.map((j) => [j.jour, j.ttc, j.additions, j.couverts])).toEqual([["2026-11-13", 0, 0, 0], ["2026-11-14", 8115, 3, 6], ["2026-11-15", 0, 0, 0]]);
    expect(c.parService.map((s) => [s.service, s.ttc, s.additions])).toEqual([["midi", 4365, 1], ["soir", 3750, 2]]);
    expect(c.parHeure.map((h) => h.heure)).toEqual([12, 13, 20, 21]); // le vin de 13 h 05 est compté à 13 h
    expect(c.parPlat.find((p) => p.platId === "Tartare")).toMatchObject({ quantite: 2, categorie: "Plats" });
    expect(c.parCategorie.map((x) => x.categorie).sort()).toEqual(["Entrées", "Plats", "Sans catégorie"]);
    expect(c.parServeur.map((s) => [s.nom, s.additions, s.ticketMoyen])).toEqual([["Karim", 1, 4365], ["Léa", 1, 2150], ["Sans serveur", 1, 1600]]);
    expect(c.parMoyen).toEqual([{ moyen: "carte", nombre: 2, montant: 3600, pourboires: 0 }, { moyen: "especes", nombre: 1, montant: 2365, pourboires: 300 }]);
    expect(c.parZone.map((z) => z.zone).sort()).toEqual(["Salle", "Sans zone"]);
  });
  it("attente en cuisine, durée d'occupation des tables, taux de remplissage (A36-F3, A36-F9)", () => {
    const r = calculerChiffres(samedi(), { ...R, periode: { du: "2026-11-14", au: "2026-11-14" }, places: 20 }).resume;
    expect(r.attenteCuisine).toEqual({ minutes: 15, plats: 2 }); // 10 et 20 minutes
    expect(r.occupation).toEqual({ minutes: 90, tables: 1 });
    expect(r.remplissage).toEqual({ pourcent: 13, places: 20, services: 2 }); // 5 couverts à table sur 2 services de 20 places
    expect(resumer([], 20).remplissage.pourcent).toBeNull();
  });
  it("chaque chiffre s'explique : les additions qui le composent, et la part de chacune (A36-R2)", () => {
    const cs = samedi(), c = calculerChiffres(cs, { ...R, periode: { du: "2026-11-14", au: "2026-11-14" } });
    const part = (f: Parameters<typeof additionsDe>[1]) => somme(additionsDe(cs, f, R), (x) => x.part.ttc);
    expect(part({})).toBe(c.resume.total.ttc);
    for (const x of c.parCategorie) expect(part({ categorie: x.categorie })).toBe(x.ttc);
    for (const x of c.parPlat) expect(part({ platId: x.platId })).toBe(x.ttc);
    for (const x of c.parHeure) expect(part({ heure: x.heure })).toBe(x.ttc);
    for (const x of c.parService) expect(part({ service: x.service })).toBe(x.ttc);
    for (const x of c.parServeur) expect(part({ serveurId: x.serveurId })).toBe(x.ttc);
    for (const x of c.parTaux) expect(somme(additionsDe(cs, { tauxTva: x.taux }, R), (v) => v.part.ht)).toBe(x.ht);
    for (const x of c.parMoyen) expect(somme(additionsDe(cs, { moyen: x.moyen }, R), (v) => v.encaisse)).toBe(x.montant);
    expect(additionsDe(cs, { platId: "Tartare" }, R).map((v) => [v.table, v.part.ttc, v.ttc])).toEqual([["12", 1935, 4365], ["7", 2150, 2150]]);
  });
  it("une commande absorbée par un regroupement de tables n'est pas une visite", () => {
    const absorbee = commande({ table: null, fermeeLe: a("12:40"), couverts: 4 });
    expect(estAbsorbee(absorbee)).toBe(true);
    expect([estAbsorbee(commande({ fermeeLe: a("12:40") })), estAbsorbee(commande({ table: null })), estAbsorbee(commande({ canal: "comptoir", table: null, fermeeLe: a("12:40") }))]).toEqual([false, false, false]);
  });
  it("compare deux périodes et mesure les objectifs (A36-F5, A36-F6)", () => {
    const p = { du: "2026-11-14", au: "2026-11-14" }, jour = calculerChiffres(samedi(), { ...R, periode: p }).resume, avant = calculerChiffres(samedi().slice(0, 1), { ...R, periode: p }).resume;
    expect(comparer(jour, avant)).toMatchObject({ chiffre: { valeur: 3750, pourcent: 85.9 }, additions: { valeur: 2, pourcent: 200 }, couverts: { valeur: 3, pourcent: 100 } });
    expect(comparer(jour, resumer([])).chiffre).toEqual({ valeur: 8115, pourcent: null }); // rien à quoi comparer : pas de pourcentage inventé
    expect(objectifs(jour, { objectifJour: 10000, objectifTicketMoyen: 2500 })).toEqual({ chiffreDuJour: { objectif: 10000, atteint: false, manque: 1885, pourcent: 81 }, ticketMoyen: { objectif: 2500, atteint: true, manque: 0, pourcent: 108 } });
    expect(objectifs(jour, undefined)).toEqual({ chiffreDuJour: null, ticketMoyen: null });
  });
});

describe("Contrôle : signaler un écart sans accuser (A43)", () => {
  const journal = (action: string, commandeId: string, membreId: string, le: Date, donnees: Record<string, unknown>, cible: string | null = null): ActionLue => ({ id: ++n, action, commandeId, membreId, le, donnees, cible });
  const noms = { karim: "Karim", lea: "Léa", ines: "Inès" };
  it("annulations, remises et offerts par serveur, comparés à la moyenne ; les montants sont ceux de Chiffres (A43-F1, A43-F8)", () => {
    const cs = samedi(), c = calculerControle(cs, [], { ...R, noms }), chiffres = calculerChiffres(cs, { ...R, periode: { du: "2026-11-14", au: "2026-11-14" } }).resume;
    expect(c.moyenne).toMatchObject({ chiffre: chiffres.total.ttc, annulations: chiffres.annulations, remises: chiffres.remises, offerts: chiffres.offerts });
    const lea = c.parServeur.find((s) => s.nom === "Léa")!, karim = c.parServeur.find((s) => s.nom === "Karim")!;
    expect(lea).toMatchObject({ chiffre: 2150, annulations: { nombre: 1, montant: 1600, taux: 42.7 }, offerts: { nombre: 1, montant: 1400, taux: 39.4 }, remises: { nombre: 0, taux: 0 } });
    expect(karim.remises).toEqual({ nombre: 1, montant: 485, taux: 10 });
    expect(c.moyenne.annulations.taux).toBe(16.5);
    expect(lea.ecarts.annulations).toBe(26.2);
    expect(karim.ecarts.annulations).toBe(-16.5);
  });
  it("une alerte part quand un seuil réglable est dépassé, et pas avant (A43-F3)", () => {
    const sortes = (seuils = SEUILS_PAR_DEFAUT) => calculerControle(samedi(), [], { ...R, noms, seuils }).alertes.map((x) => `${x.sorte}:${x.serveurId}`);
    expect(sortes()).toEqual(["annulations:lea", "offerts:lea"]); // la remise de Karim, 10 %, est au seuil : pas d'alerte
    expect(sortes(lireSeuils({ remisesPourcent: 8, annulationsPourcent: 50, offertsPourcent: 50 }))).toEqual(["remises:karim"]);
    expect(lireSeuils({ remisesPourcent: -3, offertsPourcent: "beaucoup", autre: 1 })).toEqual(SEUILS_PAR_DEFAUT);
  });
  it("les phrases disent ce qu'on voit et quoi regarder, jamais ce qu'il faut en penser (A43-R2)", () => {
    const cs = [...samedi(), commande({ table: "3", ouverteLe: a("21:00"), lignes: [ligne("Curry", 1600, { etat: "a-envoyer" })] }), commande({ table: "9", ouverteLe: a("19:00"), fermeeLe: a("19:50") })];
    const rouverte = journal("addition.remboursement", cs[0]!.id, "ines", a("13:40"), { montant: 2000, raison: "Erreur de table" }, cs[0]!.id);
    const c = calculerControle(cs, [rouverte], { ...R, noms });
    expect(c.alertes.find((x) => x.sorte === "annulations")!.message).toBe("Sur les tables de Léa, les annulations représentent 42,7 % des ventes (16,00 €), au-dessus du seuil de 5 %. La moyenne de l'équipe est de 16,5 %. Le détail des annulations donne l'heure et la raison de chacune : il y a souvent une explication.");
    expect(c.alertes.filter((x) => x.sorte === "table-sans-commande").map((x) => x.message)).toEqual([
      "La table 3 est ouverte depuis 180 minutes sans commande envoyée en cuisine. Vérifiez qu'elle est bien occupée, ou libérez-la.", "La table 9 est restée ouverte 50 minutes sans aucune commande, puis a été libérée."]);
    expect(c.alertes.find((x) => x.sorte === "additions-rouvertes")!.message).toBe("Une addition réglée a été rouverte sur la période (20,00 € remboursés). Le détail donne l'heure, l'auteur et la raison.");
    for (const x of c.alertes) expect(x.message).not.toMatch(/fraude|vol\b|suspect|faute|coupable|trich|anormal|abus|soupçon/i);
    const rapport = ecrireRapport(c, { etablissement: "Le Comptoir des Halles", du: "2026-11-08", au: "2026-11-14", lien: "https://equipe.exemple/controle" });
    expect(rapport.sujet).toBe("Contrôle de la semaine : 5 points à regarder");
    expect(rapport.corps).toContain("Ils ne disent pas pourquoi");
    expect(rapport.corps).not.toMatch(/fraude|suspect|coupable/i);
    expect(ecrireRapport(calculerControle([], [], R), { etablissement: "X", du: "2026-11-08", au: "2026-11-14", lien: "" }).sujet).toBe("Contrôle de la semaine : rien à signaler");
  });
  it("le détail de chaque geste : heure, auteur, raison, et s'il vient après un encaissement (A43-F4, A43-C1)", () => {
    const cs = samedi(), c12 = cs[0]!.id;
    const c = calculerControle(cs, [
      journal("addition.remise", c12, "ines", a("12:50"), { sorte: "pourcent", valeur: 5, raison: "Habitué", remise: 242 }, c12),
      journal("addition.remise", c12, "ines", a("13:00"), { sorte: "pourcent", valeur: 5, raison: "Attente", remise: 485 }, c12),
      journal("commande.ligne.annulee", c12, "ines", a("13:45"), { commandeId: c12, raison: "Plat renvoyé", montant: 2150 }, "Tartare"),
      journal("membre.ajoute", c12, "ines", a("13:50"), {}),
    ], { ...R, noms });
    expect(c.actions.map((x) => [x.sorte, x.heure, x.auteur, x.serveur, x.table, x.plat, x.montant, x.raison, x.apresEncaissement])).toEqual([
      ["remise", "12:50", "Inès", "Karim", "12", null, 242, "Habitué", false], ["remise", "13:00", "Inès", "Karim", "12", null, 243, "Attente", false],
      ["annulation", "13:45", "Inès", "Karim", "12", "Tartare", 2150, "Plat renvoyé", true]]);
    expect(c.parAuteur).toEqual([{ membreId: "ines", nom: "Inès", annulations: { nombre: 1, montant: 2150 }, remises: { nombre: 2, montant: 485 }, offerts: { nombre: 0, montant: 0 }, remboursements: { nombre: 0, montant: 0 } }]);
  });
  it("une table ouverte longtemps sans commande : au-delà du seuil seulement (A43-F7)", () => {
    const tables = (minutes: number) => calculerControle([commande({ table: "3", ouverteLe: a("23:30") })], [], { ...R, seuils: { ...SEUILS_PAR_DEFAUT, tableSansCommandeMinutes: minutes } }).tablesSansCommande.map((t) => [t.table, t.minutes, t.enCours]);
    expect(tables(30)).toEqual([["3", 30, true]]);
    expect(tables(31)).toEqual([]);
  });
});

describe("Analyse de la carte (A42)", () => {
  const plat = (id: string, prixTtc: number): PlatCarte => ({ id, nom: id, categorie: "Plats", prixTtc, prixHt: Math.round(prixTtc / 1.12), enVente: true });
  const carte = [plat("Tartare", 2150), plat("Curry", 1600), plat("Homard", 4500), plat("Soupe", 700)];
  const vente = (platId: string, quantite: number, prixTtc: number) => ({ platId, quantite, ttc: quantite * prixTtc, ht: quantite * Math.round(prixTtc / 1.12) });
  const ventes = [vente("Tartare", 40, 2150), vente("Curry", 50, 1600), vente("Homard", 6, 4500), vente("Soupe", 4, 700)];
  it("quatre groupes d'après la quantité vendue et la marge, avec la raison de chacun (A42-R1, A42-F5, A42-C1)", () => {
    const x = analyserCarte({ plats: carte, ventes, couts: { Tartare: 700, Curry: 1100, Homard: 1800, Soupe: 500 } });
    expect(x.plats.map((p) => [p.nom, p.groupe, p.populaire, p.rentable])).toEqual([["Tartare", "a-garder", true, true], ["Homard", "a-pousser", false, true], ["Curry", "a-revoir", true, false], ["Soupe", "a-retirer", false, false]]);
    expect(x.groupes).toEqual({ "a-garder": 1, "a-pousser": 1, "a-revoir": 1, "a-retirer": 1 });
    expect(x).toMatchObject({ avecCout: 4, sansCout: 0, avertissement: null, reperes: { quantite: 18, marge: 791 } });
    const curry = x.plats.find((p) => p.nom === "Curry")!;
    expect(curry).toMatchObject({ cout: 1100, margeUnitaire: 329, margeTotale: 16450, surVentesSeules: false, libelle: "À revoir" });
    expect(curry.raison).toBe("Se vend bien (50 ventes, repère : 18) et rapporte 3,29 € par portion, moins que la moyenne (7,91 €).");
    expect(curry.suggestion).toBe("Il se vend bien mais rapporte peu : à 21,20 € au lieu de 16,00 €, il rapporterait autant que la moyenne. Sinon, revoyez sa recette.");
    for (const p of x.plats) { expect(p.raison.length).toBeGreaterThan(20); expect(p.suggestion.length).toBeGreaterThan(20); }
  });
  it("un plat sans fiche technique est classé sur ses ventes seules, et le dit (A42-R2)", () => {
    const x = analyserCarte({ plats: carte, ventes });
    expect(x.avertissement).toBe("Aucun plat n'a de fiche technique : le classement repose sur les ventes seules, pas sur la marge.");
    expect(x.plats.map((p) => [p.nom, p.groupe])).toEqual([["Curry", "a-garder"], ["Tartare", "a-garder"], ["Homard", "a-retirer"], ["Soupe", "a-retirer"]]);
    for (const p of x.plats) { expect(p.surVentesSeules).toBe(true); expect(p.margeUnitaire).toBeNull(); expect(p.raison).toContain("Sans fiche technique : classé sur ses ventes seules."); }
    const mixte = analyserCarte({ plats: carte, ventes, couts: { Tartare: 700, Homard: 1800 } });
    expect(mixte.avertissement).toBe("2 plats n'ont pas de fiche technique : ils sont classés sur leurs ventes seules.");
    expect(mixte.plats.filter((p) => p.surVentesSeules).map((p) => p.nom).sort()).toEqual(["Curry", "Soupe"]);
  });
  it("un plat de la carte jamais commandé est classé lui aussi, et l'évolution se lit d'une période sur l'autre (A42-C1, A42-F4)", () => {
    const x = analyserCarte({ plats: [...carte, plat("Risotto", 1800)], ventes, avant: [vente("Tartare", 32, 2150), vente("Risotto", 3, 1800)] });
    expect(x.plats).toHaveLength(5);
    expect(x.plats.find((p) => p.nom === "Risotto")).toMatchObject({ groupe: "a-retirer", quantite: 0, avant: { quantite: 3 }, evolution: -100 });
    expect(x.plats.find((p) => p.nom === "Risotto")!.raison).toMatch(/^Aucune vente sur la période/);
    expect(x.plats.find((p) => p.nom === "Tartare")).toMatchObject({ evolution: 25 });
    expect(x.plats.find((p) => p.nom === "Curry")).toMatchObject({ avant: { quantite: 0 }, evolution: null });
    expect(analyserCarte({ plats: [], ventes: [] })).toMatchObject({ plats: [], avertissement: null });
  });
  it("les plats souvent commandés ensemble, et les plats souvent annulés avec leurs raisons (A42-F6, A42-F7)", () => {
    const cs = [...samedi(), commande({ lignes: [ligne("Burrata", 1400), ligne("Tartare", 2150), ligne("Tartare", 2150)] }), commande({ lignes: [ligne("Curry", 1600, { etat: "annulee", raison: "erreur de saisie", quantite: 2 }), ligne("Curry", 1600, { envoyeeLe: a("12:00") })] })];
    expect(platsEnsemble(cs)).toEqual([{ a: { platId: "Burrata", nom: "Burrata" }, b: { platId: "Tartare", nom: "Tartare" }, additions: 2, part: 40, ensemble: 100 }]);
    expect(platsEnsemble(cs, { minimum: 1 }).length).toBeGreaterThan(1);
    expect(platsAnnules(cs)).toEqual([{ platId: "Curry", nom: "Curry", annules: 3, envoyes: 5, taux: 60, raisons: [{ raison: "erreur de saisie", nombre: 2 }] }]);
  });
  it("l'effet d'un changement de prix, à ventes égales (A42-F3)", () => {
    expect(effetPrix({ quantite: 50, prixTtc: 1600, nouveauPrixTtc: 1800, tauxTva: 120, cout: 1100 })).toMatchObject({
      avant: { prixHt: 1429, chiffreHt: 71450, marge: 16450 }, apres: { prixHt: 1607, chiffreHt: 80350, marge: 25350 }, ecart: { chiffreHt: 8900, marge: 8900 }, ventesPourEgaler: 33, surVentesSeules: false });
    expect(effetPrix({ quantite: 50, prixTtc: 1600, nouveauPrixTtc: 1400, tauxTva: 120 })).toMatchObject({ ecart: { chiffreHt: -8950, marge: null }, ventesPourEgaler: 58, surVentesSeules: true });
    expect(effetPrix({ quantite: 50, prixTtc: 1600, nouveauPrixTtc: 1100, tauxTva: 120, cout: 1100 }).ventesPourEgaler).toBeNull(); // vendu sous son coût : aucun volume ne rattrape la marge
  });
});

describe("Brief du jour (A40)", () => {
  const p = { du: "2026-11-14", au: "2026-11-14" }, jour = calculerChiffres(samedi(), { ...R, periode: p }).resume, calme = calculerChiffres(samedi().slice(0, 1), { ...R, periode: p }).resume;
  const base = { etablissement: "Le Comptoir des Halles", jour: "2026-11-14", lien: "https://equipe.exemple" };
  const mots = (t: string) => t.split(/\s+/).filter(Boolean).length;
  it("le soir : chiffre, couverts, incidents, et le même jour de la semaine précédente (A40-F2, A40-F7)", () => {
    const b = composerSoir({ ...base, resume: jour, reference: calme, objectifJour: 10000, tempsVise: 12, additionsRouvertes: 1, tablesOuvertes: ["7"] });
    expect(b.sujet).toBe("Bilan du samedi 14 novembre");
    expect(b.lignes.map((l) => [l.rubrique, l.chemin])).toEqual([["chiffre", "/chiffres"], ["comparaison", "/chiffres"], ["incidents", "/controle"], ["tables", "/plan"], ["attente", "/chiffres"], ["objectif", "/chiffres"]]);
    expect(b.lignes.map((l) => l.texte)).toEqual([
      "Chiffre du jour : 81,15 € toutes taxes comprises (71,69 € hors taxes), 6 couverts, ticket moyen de 27,05 €.",
      "Samedi dernier : 43,65 € et 3 couverts, soit + 85,9 % de chiffre aujourd'hui.",
      "Incidents : 1 plat annulé (16,00 €), 1 plat offert (14,00 €), 1 remise (4,85 €), 1 addition rouverte.",
      "1 table est encore ouverte (7), 21,50 € restent à encaisser.",
      "Attente moyenne en cuisine : 15 minutes, pour 12 visées.",
      "L'objectif du jour (100,00 €) n'est pas atteint : il manque 18,85 €."]);
  });
  it("le brief est court : ce qui est normal n'y figure pas (A40-R1)", () => {
    const sansHistoire = calculerChiffres([commande({ lignes: [ligne("Tartare", 2150, { envoyeeLe: a("12:35"), preteLe: a("12:45") })], paiements: [paye(2150)], fermeeLe: a("13:30") })], { ...R, periode: p }).resume;
    const b = composerSoir({ ...base, resume: sansHistoire, reference: null, objectifJour: 2000, tempsVise: 15, additionsRouvertes: 0, tablesOuvertes: [] });
    expect(b.lignes.map((l) => l.rubrique)).toEqual(["chiffre"]); // ni incident, ni retard, ni table ouverte, objectif atteint : une seule ligne
    expect(composerSoir({ ...base, resume: resumer([]), reference: calme, objectifJour: null, tempsVise: 15, additionsRouvertes: 0, tablesOuvertes: [] }).lignes.map((l) => l.texte)).toEqual(["Aucune vente aujourd'hui."]);
    const matin = composerMatin({ ...base, reference: null, fermeture: null, ruptures: [], tablesOubliees: [], resteHier: 0 });
    expect(matin.lignes.map((l) => l.texte)).toEqual(["Rien de particulier ce matin."]);
  });
  it("le matin : ce qui attend le restaurant, et les apps à venir s'y branchent (A40-F1, A40-F4)", () => {
    const b = composerMatin({ ...base, reference: calme, fermeture: null, ruptures: ["Bœuf", "Burrata"], tablesOubliees: ["7"], resteHier: 2150,
      extras: [{ rubrique: "reservations", texte: "24 couverts réservés ce soir, dont une table de 10 à 20 h.", chemin: "/reservations", poids: 85 }] });
    expect(b.sujet).toBe("Brief du samedi 14 novembre");
    expect(b.lignes.map((l) => l.texte)).toEqual([
      "1 table est restée ouverte depuis un service précédent : 7. Encaissez ou libérez avant d'ouvrir.", "24 couverts réservés ce soir, dont une table de 10 à 20 h.", "21,50 € restent à encaisser sur les additions d'hier.",
      "2 ingrédients sont en rupture : bœuf, burrata. Commandez, ou remettez en stock à la livraison.", "Pour repère, samedi dernier : 3 couverts, 43,65 € toutes taxes comprises."]);
    expect(composerMatin({ ...base, reference: calme, fermeture: { raison: "Congés annuels" }, ruptures: [], tablesOubliees: [], resteHier: 0 }).lignes.map((l) => l.rubrique)).toEqual(["fermeture"]);
  });
  it("chaque ligne mène à l'écran qui permet d'agir, et le brief le plus chargé se lit en moins d'une minute (A40-R2, A40-C1)", () => {
    const extras = Array.from({ length: 12 }, (_, i) => ({ rubrique: `extra${i}`, texte: `Point numéro ${i} à regarder avant le service de ce soir.`, chemin: "/service", poids: 50 - i }));
    const b = composerMatin({ ...base, reference: calme, fermeture: null, ruptures: ["Bœuf", "Burrata", "Homard", "Citron", "Persil", "Crème"], tablesOubliees: ["7", "12"], resteHier: 2150, extras });
    expect(b.lignes).toHaveLength(LIGNES_AU_PLUS + 1);
    expect(b.lignes.at(-1)!.texte).toBe("Et 8 autres points dans Feedy.");
    expect(b.lignes[0]!.rubrique).toBe("tables"); // le plus important d'abord
    for (const l of b.lignes) { expect(l.chemin).toMatch(/^\/[a-z-]+$/); expect(b.corps).toContain(`- ${l.texte}\n  https://equipe.exemple${l.chemin}`); }
    expect(mots(b.lignes.map((l) => l.texte).join(" "))).toBeLessThan(200); // moins d'une minute à 200 mots par minute
  });
  it("on choisit ce qu'on reçoit et à quelle heure ; un brief ne part pas deux fois (A40-F8)", () => {
    expect(lireReglage(undefined)).toEqual({ matin: "08:00", soir: "23:00", destinataires: null });
    expect(lireReglage({ matin: "07:15", soir: false, destinataires: [" Ines@Exemple.be ", "pas une adresse", 3] })).toEqual({ matin: "07:15", soir: null, destinataires: ["ines@exemple.be"] });
    expect(lireReglage({ matin: "25:00" }).matin).toBe("08:00");
    const r = lireReglage({});
    expect([briefsDus(r, "07:59", []), briefsDus(r, "08:00", []), briefsDus(r, "23:10", ["matin"]), briefsDus(r, "23:10", ["matin", "soir"])]).toEqual([[], ["matin"], ["soir"], []]);
    expect(briefsDus(lireReglage({ soir: false }), "23:30", ["matin"])).toEqual([]);
  });
});

describe("l'export pour un tableur", () => {
  it("point-virgule, virgule décimale, guillemets doublés, et une formule n'est jamais exécutée", () => {
    expect(montantCsv(8850)).toBe("88,50");
    expect([montantCsv(5), montantCsv(-1205), montantCsv(123456)]).toEqual(["0,05", "-12,05", "1234,56"]);
    expect(enCsv(["Plat", "Montant"], [["Côtes-du-rhône ; le \"verre\"", "6,50"], ["=SOMME(A1)", "-12,05"], [null, 3]])).toBe("﻿Plat;Montant\r\n\"Côtes-du-rhône ; le \"\"verre\"\"\";6,50\r\n'=SOMME(A1);-12,05\r\n;3\r\n");
  });
});
