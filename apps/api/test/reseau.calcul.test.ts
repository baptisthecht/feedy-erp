/** Les calculs du réseau, sans base : Paie, Groupe, Connexions, Plateformes de livraison, Marques virtuelles. */
import { describe, expect, it } from "vitest";
import { apresEchec, ARRET_APRES, corpsDe, MAX_TENTATIVES, signer, urlAutorisee, verifierSignature } from "../src/apps/reseau/connexions.calcul.js";
import { comparer, consolider, separer, type ChiffresEtablissement } from "../src/apps/reseau/groupe.calcul.js";
import { carteDeLEnseigne, enseigneOuverte, parEnseigne } from "../src/apps/reseau/marques.calcul.js";
import { assembler, bornesDuMois, controler, type Entree, exporter, FORMAT_GENERIQUE, heuresCsv, joursDansMois, moisTermine } from "../src/apps/reseau/paie.calcul.js";
import { aDire, aVendre, commission, parPlateforme } from "../src/apps/reseau/plateformes.calcul.js";

const entree = (p: Partial<Entree> = {}): Entree => ({ mois: "2026-10", heures: [], fiches: [], pointages: [], conges: [], pourboires: [], variables: [], ...p });

describe("Paie : le mois et ses semaines", () => {
  it("un mois commence par le lundi de sa première semaine, qui peut tomber le mois d'avant", () => {
    expect(bornesDuMois("2026-10")).toEqual({ premier: "2026-10-01", dernier: "2026-10-31", lundis: ["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"] });
    expect(bornesDuMois("2028-02").dernier).toBe("2028-02-29");
  });
  it("on ne clôture qu'un mois terminé", () => {
    expect(moisTermine("2026-10", "2026-10-31")).toBe(false);
    expect(moisTermine("2026-10", "2026-11-01")).toBe(true);
  });
  it("un congé ne compte que les jours qui tombent dans le mois", () => {
    expect(joursDansMois("2026-09-28", "2026-10-02", "2026-10")).toBe(2);
    expect(joursDansMois("2026-10-30", "2026-11-03", "2026-10")).toBe(2);
    expect(joursDansMois("2026-10-10", "2026-10-10", "2026-10")).toBe(1);
    expect(joursDansMois("2026-11-02", "2026-11-04", "2026-10")).toBe(0);
  });
  it("les minutes deviennent des heures décimales pour un tableur français", () => {
    expect([heuresCsv(450), heuresCsv(0), heuresCsv(2400), heuresCsv(20)]).toEqual(["7,50", "0,00", "40,00", "0,33"]);
  });
});

describe("Paie : le récapitulatif (A30-F3, A30-R1)", () => {
  it("heures normales = validées moins supplémentaires ; congés acceptés seulement ; pourboires et variables ajoutés", () => {
    const r = assembler(entree({
      heures: [{ ficheId: "lea", nom: "Léa", minutes: 2550, supplementaires: 150, jours: 5 }],
      fiches: [{ ficheId: "lea", nom: "Léa", contrat: "CDI" }, { ficheId: "tom", nom: "Tom", contrat: "CDD" }],
      conges: [{ ficheId: "lea", sorte: "conge", du: "2026-10-19", au: "2026-10-21", statut: "accepte" }, { ficheId: "lea", sorte: "maladie", du: "2026-10-26", au: "2026-10-26", statut: "accepte" },
        { ficheId: "tom", sorte: "conge", du: "2026-10-05", au: "2026-10-09", statut: "demande" }, { ficheId: "lea", sorte: "conge", du: "2026-10-12", au: "2026-10-12", statut: "refuse" }],
      pourboires: [{ ficheId: "lea", part: 4210 }, { ficheId: "tom", part: 0 }],
      variables: [{ ficheId: "lea", sorte: "nuit", quantite: 120 }, { ficheId: "lea", sorte: "nuit", quantite: 60 }, { ficheId: "lea", sorte: "ferie", quantite: 1 }, { ficheId: "lea", sorte: "repas", quantite: 18 }, { ficheId: "lea", sorte: "prime", quantite: 5000 }],
    }));
    expect(r.lignes).toEqual([{ ficheId: "lea", nom: "Léa", contrat: "CDI", joursTravailles: 5, minutesNormales: 2400, minutesSupplementaires: 150, minutesNuit: 180, joursFeries: 1, repas: 18, primes: 5000,
      absences: { conge: 3, maladie: 1, absence: 0, recuperation: 0 }, pourboires: 4210 }]);
    expect(r.totaux).toMatchObject({ joursTravailles: 5, minutesNormales: 2400, minutesSupplementaires: 150, pourboires: 4210, absences: { conge: 3, maladie: 1 } });
  });
  it("une semaine à cheval ne rend jamais des heures normales négatives, et une personne sans heure mais avec une variable figure au récapitulatif", () => {
    const r = assembler(entree({ heures: [{ ficheId: "a", nom: "A", minutes: 100, supplementaires: 300, jours: 1 }], fiches: [{ ficheId: "b", nom: "Bao", contrat: null }], variables: [{ ficheId: "b", sorte: "prime", quantite: 100 }] }));
    expect(r.lignes.map((l) => [l.nom, l.minutesNormales, l.primes])).toEqual([["A", 0, 0], ["Bao", 0, 100]]);
  });
});

describe("Paie : le contrôle avant l'envoi (A30-F4)", () => {
  const fiches = [{ ficheId: "lea", nom: "Léa", contrat: "CDI" }, { ficheId: "tom", nom: "Tom", contrat: null }, { ficheId: "sam", nom: "Sam", contrat: " " }, { ficheId: "zoe", nom: "Zoé", contrat: null }];
  it("signale la semaine non validée, le pointage sans départ et la fiche sans contrat, en disant quoi faire", () => {
    const a = controler(entree({ fiches, heures: [{ ficheId: "lea", nom: "Léa", minutes: 600, supplementaires: 0, jours: 2 }],
      pointages: [{ ficheId: "lea", jour: "2026-10-05", valide: true, enCours: false }, { ficheId: "tom", jour: "2026-10-13", valide: false, enCours: false }, { ficheId: "tom", jour: "2026-10-14", valide: false, enCours: false },
        { ficheId: "sam", jour: "2026-10-20", valide: false, enCours: true }] }));
    expect(a.map((x) => [x.nom, x.sorte, x.bloquante])).toEqual([["Sam", "fiche-sans-contrat", false], ["Sam", "pointage-sans-depart", true], ["Tom", "fiche-sans-contrat", false], ["Tom", "semaine-non-validee", true]]);
    expect(a.find((x) => x.sorte === "semaine-non-validee")).toMatchObject({ jours: ["2026-10-12"], message: "Les heures de Tom ne sont pas validées pour la semaine du 12/10/2026. Validez la semaine dans le Pointage." });
    expect(a.find((x) => x.sorte === "pointage-sans-depart")!.message).toContain("Sam a un pointage sans départ le 20/10/2026");
  });
  it("une personne sans heure ce mois-ci n'est pas signalée pour son contrat ; un mois propre ne signale rien", () => {
    expect(controler(entree({ fiches }))).toEqual([]);
    expect(controler(entree({ fiches: [fiches[0]!], heures: [{ ficheId: "lea", nom: "Léa", minutes: 60, supplementaires: 0, jours: 1 }], pointages: [{ ficheId: "lea", jour: "2026-10-05", valide: true, enCours: false }] }))).toEqual([]);
  });
});

describe("Paie : l'export générique (A30-F2, A30-R2)", () => {
  it("une ligne par personne et un total, point-virgule, heures décimales, montants sans symbole", () => {
    const r = assembler(entree({ heures: [{ ficheId: "lea", nom: "Léa", minutes: 2550, supplementaires: 150, jours: 5 }], fiches: [{ ficheId: "lea", nom: "Léa", contrat: "CDI" }],
      conges: [{ ficheId: "lea", sorte: "conge", du: "2026-10-19", au: "2026-10-21", statut: "accepte" }], pourboires: [{ ficheId: "lea", part: 4210 }], variables: [{ ficheId: "lea", sorte: "prime", quantite: 5000 }] }));
    const lignes = exporter(r).replace("﻿", "").trimEnd().split("\r\n");
    expect(lignes[0]).toBe(FORMAT_GENERIQUE.colonnes.join(";"));
    expect(lignes[1]).toBe("2026-10;Léa;CDI;5;40,00;2,50;0,00;0;0;3;0;0;0;50,00;42,10");
    expect(lignes[2]).toBe("2026-10;Total;;5;40,00;2,50;0,00;0;0;3;0;0;0;50,00;42,10");
  });
});

describe("Connexions : signer un message automatique (A52-F7)", () => {
  const corps = corpsDe({ id: 7, type: "carte.plat.epuise", etablissementId: "e1", creeLe: new Date("2026-11-14T12:00:00Z"), donnees: { platId: "p1" } });
  it("le destinataire refait la signature : bon secret et bon texte, oui ; autre secret, texte changé, message trop ancien ou en-tête mal formé, non", () => {
    const t = 1_800_000_000, s = signer("whsec_abc", corps, t);
    expect(s).toMatch(/^t=1800000000,v1=[0-9a-f]{64}$/);
    expect(verifierSignature("whsec_abc", corps, s, { maintenant: t + 10 })).toBe(true);
    expect(verifierSignature("whsec_autre", corps, s, { maintenant: t + 10 })).toBe(false);
    expect(verifierSignature("whsec_abc", `${corps} `, s, { maintenant: t + 10 })).toBe(false);
    expect(verifierSignature("whsec_abc", corps, s, { maintenant: t + 3600 })).toBe(false);
    expect(verifierSignature("whsec_abc", corps, "n'importe quoi", { maintenant: t })).toBe(false);
    expect(signer("whsec_abc", corps, t)).toBe(s); // la même entrée donne toujours la même signature
  });
  it("le message dit l'événement, l'établissement, l'heure et ses données", () => {
    expect(JSON.parse(corps)).toEqual({ id: 7, type: "carte.plat.epuise", etablissementId: "e1", creeLe: "2026-11-14T12:00:00.000Z", donnees: { platId: "p1" } });
  });
});
describe("Connexions : les reprises (A52-R2)", () => {
  it("cinq essais au plus, de plus en plus espacés ; dix échecs d'affilée arrêtent l'adresse", () => {
    expect([1, 2, 3, 4].map((n) => apresEchec(n, n).prochaineDansMinutes)).toEqual([1, 5, 30, 120]);
    expect(apresEchec(MAX_TENTATIVES, 5)).toEqual({ abandonner: true, arreter: false, prochaineDansMinutes: null });
    expect(apresEchec(1, ARRET_APRES)).toEqual({ abandonner: true, arreter: true, prochaineDansMinutes: null });
    expect(apresEchec(1, ARRET_APRES - 1).abandonner).toBe(false);
  });
});
describe("Connexions : l'adresse d'un abonnement", () => {
  it("https vers un nom public ; refuse l'adresse locale ou privée, l'identifiant dans l'adresse, le texte qui n'en est pas une", () => {
    expect(urlAutorisee("https://exemple.fr/feedy")).toBeNull();
    for (const mauvaise of ["http://exemple.fr/feedy", "https://localhost/x", "https://127.0.0.1/x", "https://10.0.0.5/x", "https://192.168.1.1/x", "https://172.20.0.1/x", "https://169.254.169.254/latest", "https://[::1]/x",
      "https://machine/x", "https://base.internal/x", "https://nas.local/x", "https://user:mdp@exemple.fr/x", "ftp://exemple.fr/x", "pas une adresse"]) expect(urlAutorisee(mauvaise), mauvaise).toEqual(expect.any(String));
    expect(urlAutorisee("https://172.32.0.1/x")).toBeNull(); // hors de la plage privée 172.16-31
    expect(urlAutorisee("http://localhost:3000/x", { local: true })).toBeNull();
  });
});

describe("Groupe : comparer et consolider (A44-F1, A44-F4)", () => {
  const resume = (ttc: number, additions: number, couverts = additions, remises = 0) => ({ total: { ttc, tva: Math.round(ttc * 0.1), ht: ttc - Math.round(ttc * 0.1) }, additions, couverts, ticketMoyen: { parAddition: additions ? { ttc: Math.round(ttc / additions), ht: 0 } : null, parCouvert: null },
    remises: { nombre: 0, montant: remises }, offerts: { nombre: 0, montant: 0 }, annulations: { nombre: 0, montant: 0 }, pourboires: 0 }) as unknown as ChiffresEtablissement["resume"];
  const lus: ChiffresEtablissement[] = [{ etablissementId: "a", nom: "Les Halles", monnaie: "EUR", resume: resume(30000, 10) }, { etablissementId: "b", nom: "Le Quai", monnaie: "EUR", resume: resume(10000, 5, 6, 500) }, { etablissementId: "c", nom: "Zurich", monnaie: "CHF", resume: resume(8000, 2) }];
  it("classe par chiffre d'affaires au sein de chaque monnaie, avec la part de chacun", () => {
    const l = comparer(lus);
    expect(l.map((x) => [x.nom, x.rang, x.part, x.ticketMoyen])).toEqual([["Zurich", 1, 100, 4000], ["Les Halles", 1, 75, 3000], ["Le Quai", 2, 25, 2000]]);
  });
  it("la consolidation additionne chaque établissement, une ligne par monnaie, ticket moyen recalculé sur les sommes", () => {
    expect(consolider(lus)).toEqual([
      { monnaie: "CHF", etablissements: 1, ttc: 8000, ht: 7200, tva: 800, additions: 2, couverts: 2, remises: 0, offerts: 0, annulations: 0, pourboires: 0, ticketMoyen: 4000 },
      { monnaie: "EUR", etablissements: 2, ttc: 40000, ht: 36000, tva: 4000, additions: 15, couverts: 16, remises: 500, offerts: 0, annulations: 0, pourboires: 0, ticketMoyen: 2667 }]);
  });
  it("une copie de carte laisse de côté les plats que l'autre établissement a déjà, sans tenir compte des majuscules", () => {
    const { aCopier, deja } = separer([{ nom: "Burrata" }, { nom: "Tartare" }, { nom: " curry " }], [{ nom: "BURRATA" }, { nom: "Curry" }]);
    expect([aCopier.map((x) => x.nom), deja.map((x) => x.nom)]).toEqual([["Tartare"], ["Burrata", " curry "]]);
  });
});

describe("Plateformes : commission, ce qu'on dit aux plateformes, chiffres", () => {
  it("la commission est un taux en centièmes de pourcent, arrondi au centime", () => {
    expect([commission(10000, 2500), commission(1999, 2500), commission(1000, 0), commission(3333, 1550)]).toEqual([2500, 500, 0, 517]);
  });
  it("épuisé, en rupture, hors horaire ou masqué : pas en vente ; seul un plat commandable l'est", () => {
    expect([aVendre({ commandable: true }), aVendre({ commandable: false }), aVendre(undefined)]).toEqual([true, false, false]);
  });
  it("on retire ce qui n'est plus en vente, on remet ce qui l'est de nouveau, on ne répète rien à qui sait déjà", () => {
    expect(aDire([{ platId: "a", aVendre: false, publie: true }, { platId: "b", aVendre: true, publie: false }, { platId: "c", aVendre: true, publie: true }, { platId: "d", aVendre: false, publie: false },
      { platId: "e", aVendre: false, publie: null }, { platId: "f", aVendre: true, publie: null }])).toEqual({ retirer: ["a", "e"], remettre: ["b", "f"] });
  });
  it("sans commande, chaque plateforme figure avec des zéros", () => {
    const r = parPlateforme([], [{ plateforme: "simulee", libelle: "Simulée", commissionBp: 2500 }], { fuseau: "Europe/Brussels", periode: { du: "2026-11-14", au: "2026-11-14" } });
    expect(r.plateformes).toEqual([{ plateforme: "simulee", libelle: "Simulée", commissionBp: 2500, commandes: 0, ttc: 0, ht: 0, tva: 0, commission: 0, net: 0, ticketMoyen: null }]);
    expect(r.total).toEqual({ commandes: 0, ttc: 0, commission: 0, net: 0 });
  });
});

describe("Marques virtuelles : horaires, carte de l'enseigne, chiffres", () => {
  const moment = (jour: number, hhmm: string) => ({ date: "2026-11-14", heure: Number(hhmm.slice(0, 2)), hhmm, jour });
  it("une enseigne n'est ouverte que dans ses horaires à elle ; sans horaires, elle l'est toujours", () => {
    const h = { "5": [["18:00", "23:00"]] as [string, string][] };
    expect(enseigneOuverte(h, moment(5, "19:30"))).toEqual({ ouverte: true, jusqua: "23:00" });
    expect(enseigneOuverte(h, moment(5, "15:00")).ouverte).toBe(false);
    expect(enseigneOuverte(h, moment(6, "19:30")).ouverte).toBe(false);
    expect(enseigneOuverte(null, moment(2, "04:00")).ouverte).toBe(true);
  });
  it("la carte de l'enseigne reprend le nom et le prix de l'enseigne ; épuisé ou en rupture, le plat y est indisponible comme partout ; supprimé, il n'y est plus", () => {
    const carte = [{ id: "p1", nom: "Burrata", commandable: true, etat: "en-vente", ruptures: [] }, { id: "p2", nom: "Poulet rôti", commandable: false, etat: "desactive", ruptures: [{ nom: "Poulet" }] },
      { id: "p3", nom: "Tarte", commandable: false, etat: "epuise", ruptures: [] }];
    const l = carteDeLEnseigne([{ platId: "p1", nom: "Mozza & tomates", prix: 1200, ordre: 1 }, { platId: "p2", nom: "Chicken Box", prix: 1500, ordre: 2 }, { platId: "p3", nom: "Pie", prix: 600, ordre: 3 }, { platId: "p9", nom: "Fantôme", prix: 100, ordre: 4 }], carte);
    expect(l.map((x) => [x.nom, x.prix, x.disponible, x.raison])).toEqual([["Mozza & tomates", 1200, true, null], ["Chicken Box", 1500, false, "poulet en rupture."], ["Pie", 600, false, "Épuisé aujourd'hui."]]);
  });
  it("sans commande, chaque enseigne figure avec des zéros et le restaurant aussi", () => {
    const r = parEnseigne([], ["Burger Bros", "Ciao Pizza"], { fuseau: "Europe/Brussels", periode: { du: "2026-11-14", au: "2026-11-14" } });
    expect(r.enseignes.map((x) => [x.enseigne, x.ttc])).toEqual([["Burger Bros", 0], ["Ciao Pizza", 0]]);
    expect(r.restaurant.ttc).toBe(0);
  });
});
