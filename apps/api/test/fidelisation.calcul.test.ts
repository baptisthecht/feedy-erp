import { describe, expect, it } from "vitest";
import { composer, coutSms, dateLocale, estAnniversaire, jourMoisValide, peutRecevoir, prenomDe, remplir, segmentsSms } from "../src/apps/fidelisation/campagnes.calcul.js";
import { acompteDe, calculerDevis, lireLignes, resteAFaire, tachesDeBase } from "../src/apps/fidelisation/evenements.calcul.js";
import { ajouterMois, codeCarte, formaterCode, gagner, montantUtilisable, normaliserCode, prochainePeremption, remiseDe, solde, soldeCarte } from "../src/apps/fidelisation/fidelite.calcul.js";
import { codeBillet, montantRembourse, normaliserCodeBillet, prixBillet, venteFermee } from "../src/apps/fidelisation/soirees.calcul.js";
import { prixSms } from "../src/apps/fidelisation/tarifs-sms.js";

const d = (s: string) => new Date(`${s}T12:00:00Z`);

describe("fidélité : le gain (A15-R2)", () => {
  const points = { mode: "points" as const, pointsParEuro: 1, tamponsParVisite: 1, visiteMinimum: 0 };
  it("rapporte des points par euro entier payé, jamais sur un montant nul", () => {
    expect(gagner(points, 3060)).toBe(30);
    expect(gagner(points, 3099)).toBe(30);
    expect(gagner({ ...points, pointsParEuro: 2 }, 2750)).toBe(55);
    expect(gagner(points, 0)).toBe(0);
    expect(gagner(points, -500)).toBe(0);
    expect(gagner(points, 99)).toBe(0);
  });
  it("donne des tampons par visite, avec un montant minimum possible", () => {
    const t = { ...points, mode: "tampons" as const, tamponsParVisite: 2, visiteMinimum: 1500 };
    expect(gagner(t, 1500)).toBe(2);
    expect(gagner(t, 1499)).toBe(0);
    expect(gagner({ ...t, visiteMinimum: 0 }, 1)).toBe(2);
  });
});

describe("fidélité : le solde et la péremption", () => {
  it("ajoute des mois sans déborder", () => {
    expect(ajouterMois(new Date("2026-01-31T10:00:00Z"), 1).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(ajouterMois(new Date("2026-11-14T10:00:00Z"), 12).toISOString()).toBe("2027-11-14T10:00:00.000Z");
    expect(ajouterMois(new Date("2028-02-29T10:00:00Z"), 12).toISOString()).toBe("2029-02-28T10:00:00.000Z");
  });
  it("garde tout sans durée de validité, et fait périmer les gains trop vieux sinon", () => {
    const ms = [{ points: 20, le: d("2026-01-10") }, { points: 30, le: d("2026-08-10") }];
    expect(solde(ms, null, d("2030-01-01"))).toBe(50);
    expect(solde(ms, 12, d("2026-12-01"))).toBe(50);
    expect(solde(ms, 12, d("2027-02-01"))).toBe(30);
  });
  it("dépense d'abord les plus anciens points : ce qui périme est ce qui n'a pas été dépensé", () => {
    const ms = [{ points: 20, le: d("2026-01-10") }, { points: 30, le: d("2026-08-10") }, { points: -20, le: d("2026-09-01") }];
    expect(solde(ms, 12, d("2027-02-01"))).toBe(30);
    expect(solde(ms, 12, d("2027-12-01"))).toBe(0);
  });
  it("annonce les points qui vont périmer", () => {
    const ms = [{ points: 20, le: d("2026-01-10") }, { points: 30, le: d("2026-08-10") }];
    expect(prochainePeremption(ms, 12, d("2026-12-01"))).toEqual({ points: 20, le: d("2027-01-10") });
    expect(prochainePeremption(ms, null, d("2026-12-01"))).toBeNull();
    expect(prochainePeremption([{ points: 5, le: d("2026-01-10") }, { points: -5, le: d("2026-02-10") }], 12, d("2026-12-01"))).toBeNull();
  });
  it("calcule la réduction d'une récompense sans dépasser le reste dû", () => {
    expect(remiseDe({ sorte: "montant", valeur: 500 }, 3400)).toBe(500);
    expect(remiseDe({ sorte: "montant", valeur: 5000 }, 3400)).toBe(3400);
    expect(remiseDe({ sorte: "pourcent", valeur: 10 }, 3400)).toBe(340);
    expect(remiseDe({ sorte: "pourcent", valeur: 10 }, 0)).toBe(0);
  });
});

describe("cartes cadeaux : codes et montants (A15-R1, A15-C1)", () => {
  it("fait un code lisible de douze caractères sans lettres ambiguës", () => {
    const c = codeCarte(Uint8Array.from({ length: 12 }, (_, i) => i * 21));
    expect(c).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(c).not.toMatch(/[01OIL]/);
  });
  it("retrouve un code tapé à la main", () => {
    expect(normaliserCode("abcd efgh-jkmn")).toBe("ABCDEFGHJKMN");
    expect(formaterCode("abcd efgh jkmn")).toBe("ABCD-EFGH-JKMN");
  });
  it("laisse un solde juste au centime après un paiement en partie", () => {
    expect(soldeCarte([5000, -1234])).toBe(3766);
    expect(montantUtilisable(3766, 1400)).toEqual({ montant: 1400 });
    expect(montantUtilisable(1000, 1400)).toEqual({ montant: 1000 });
    expect(montantUtilisable(3766, 1400, 1234)).toEqual({ montant: 1234 });
    expect(montantUtilisable(3766, 1400, 2000)).toEqual({ montant: 1400 });
    expect(montantUtilisable(1000, 1400, 1001)).toEqual({ montant: 0, refus: "solde-insuffisant" });
    expect(montantUtilisable(1000, 0)).toEqual({ montant: 0, refus: "rien-a-payer" });
  });
});

describe("campagnes : SMS, anniversaires, fréquence, texte", () => {
  it("compte les SMS : 160 caractères, puis 153 par message ; 70 puis 67 avec un caractère hors alphabet", () => {
    expect(segmentsSms("")).toBe(0);
    expect(segmentsSms("a".repeat(160))).toBe(1);
    expect(segmentsSms("a".repeat(161))).toBe(2);
    expect(segmentsSms("a".repeat(306))).toBe(2);
    expect(segmentsSms("a".repeat(307))).toBe(3);
    expect(segmentsSms("Bonne année, à bientôt")).toBe(1);
    expect(segmentsSms("a".repeat(159) + "€")).toBe(2); // « € » compte double
    expect(segmentsSms("Merci ’")).toBe(1);
    expect(segmentsSms("é".repeat(70) + "’")).toBe(2);
    expect(segmentsSms("’".repeat(70))).toBe(1);
  });
  it("estime le coût : destinataires x segments x prix du segment, prix d'exemple par pays", () => {
    expect(coutSms(120, 2, 8)).toBe(1920);
    expect(prixSms("BE")).toBe(8);
    expect(prixSms("zz")).toBe(10);
  });
  it("fête l'anniversaire le bon jour, et le 29 février le 28 les années courantes", () => {
    expect(estAnniversaire(11, 14, { annee: 2026, mois: 11, jour: 14 })).toBe(true);
    expect(estAnniversaire(11, 14, { annee: 2026, mois: 11, jour: 15 })).toBe(false);
    expect(estAnniversaire(2, 29, { annee: 2027, mois: 2, jour: 28 })).toBe(true);
    expect(estAnniversaire(2, 29, { annee: 2027, mois: 3, jour: 1 })).toBe(false);
    expect(estAnniversaire(2, 29, { annee: 2028, mois: 2, jour: 29 })).toBe(true);
    expect(estAnniversaire(2, 29, { annee: 2028, mois: 2, jour: 28 })).toBe(false);
    expect(jourMoisValide(2, 30)).toBe(false);
    expect(jourMoisValide(2, 29)).toBe(true);
    expect(jourMoisValide(13, 1)).toBe(false);
    expect(jourMoisValide(4, 31)).toBe(false);
  });
  it("lit la date à l'heure du restaurant", () => {
    expect(dateLocale(new Date("2026-12-31T23:30:00Z"), "Europe/Brussels")).toEqual({ annee: 2027, mois: 1, jour: 1, heure: 0 });
  });
  it("limite le nombre de messages par client sur la période", () => {
    const maintenant = d("2026-11-14");
    expect(peutRecevoir([], 2, 30, maintenant)).toBe(true);
    expect(peutRecevoir([d("2026-11-01")], 2, 30, maintenant)).toBe(true);
    expect(peutRecevoir([d("2026-11-01"), d("2026-11-10")], 2, 30, maintenant)).toBe(false);
    expect(peutRecevoir([d("2026-09-01"), d("2026-09-10")], 2, 30, maintenant)).toBe(true);
  });
  it("écrit le message avec le prénom, vouvoie, et ajoute toujours le lien de désinscription", () => {
    expect(prenomDe("  Léa  Martin")).toBe("Léa");
    expect(remplir("Merci {prenom}, de la part de {restaurant}", { prenom: "Léa", restaurant: "La Table" })).toBe("Merci Léa, de la part de La Table");
    const mail = composer({ canal: "email", restaurant: "La Table", prenom: "Léa", corps: "Nous avons pensé à vous.", lien: "https://x.be/desinscription/abc", adresseReponse: "bonjour@latable.be" });
    expect(mail).toContain("Bonjour Léa,");
    expect(mail).toContain("https://x.be/desinscription/abc");
    expect(mail).toContain("bonjour@latable.be");
    expect(composer({ canal: "email", restaurant: "La Table", prenom: "", corps: "Texte", lien: "https://x.be/d/1" })).toMatch(/^Bonjour,/);
    expect(composer({ canal: "sms", restaurant: "La Table", prenom: "Léa", corps: "Votre table vous attend.", lien: "https://x.be/d/1" })).toContain("https://x.be/d/1");
  });
});

describe("soirées : prix, vente, remboursement, codes", () => {
  const options = [{ nom: "Accord mets et vins", supplement: 3500 }, { nom: "Menu végétarien", supplement: 0 }];
  it("calcule le prix d'un billet avec ses options", () => {
    expect(prixBillet(6500, 2, options, [])).toEqual({ montant: 13000, choix: [] });
    expect(prixBillet(6500, 2, options, [{ nom: "Accord mets et vins", quantite: 2 }, { nom: "Menu végétarien", quantite: 1 }]).montant).toBe(20000);
  });
  it("refuse une option inconnue, en trop, en double, ou un nombre de places invalide", () => {
    expect(() => prixBillet(6500, 2, options, [{ nom: "Caviar", quantite: 1 }])).toThrow(/n'existe pas/);
    expect(() => prixBillet(6500, 2, options, [{ nom: "Menu végétarien", quantite: 3 }])).toThrow(/1 à 2/);
    expect(() => prixBillet(6500, 2, options, [{ nom: "Menu végétarien", quantite: 1 }, { nom: "Menu végétarien", quantite: 1 }])).toThrow(/deux fois/);
    expect(() => prixBillet(6500, 0, options, [])).toThrow(/nombre de places/);
  });
  it("ferme la vente quand elle est terminée, que la soirée est passée ou annulée, ou pas publiée", () => {
    const s = { etat: "publiee", finVentes: d("2026-12-10"), debut: d("2026-12-12") };
    expect(venteFermee(s, d("2026-12-01"))).toBeNull();
    expect(venteFermee(s, d("2026-12-11"))?.code).toBe("ventes-closes");
    expect(venteFermee(s, d("2026-12-13"))?.code).toBe("soiree-passee");
    expect(venteFermee({ ...s, etat: "annulee" }, d("2026-12-01"))?.code).toBe("soiree-annulee");
    expect(venteFermee({ ...s, etat: "brouillon" }, d("2026-12-01"))?.code).toBe("soiree-fermee");
  });
  it("rembourse tout avant la date limite annoncée, rien après, rien si non remboursable", () => {
    const r = { regle: "remboursable" as const, limiteAnnulation: d("2026-12-10") };
    expect(montantRembourse(r, 13000, d("2026-12-09"))).toBe(13000);
    expect(montantRembourse(r, 13000, d("2026-12-10"))).toBe(13000);
    expect(montantRembourse(r, 13000, d("2026-12-11"))).toBe(0);
    expect(montantRembourse({ regle: "non-remboursable", limiteAnnulation: null }, 13000, d("2026-12-01"))).toBe(0);
  });
  it("fait un code de billet de huit caractères", () => {
    expect(codeBillet(Uint8Array.from({ length: 8 }, (_, i) => i * 30))).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(normaliserCodeBillet("abcd efgh")).toBe("ABCD-EFGH");
  });
});

describe("événements : devis, acompte, reste à faire", () => {
  const lignes = lireLignes([{ libelle: " Blanquette ", quantite: 10, prixUnitaire: 1700, taux: 120 }, { libelle: "Vin", quantite: 10, prixUnitaire: 650, taux: 210 }, { libelle: "Location de la salle", quantite: 1, prixUnitaire: 20000, taux: 210 }]);
  it("calcule la TVA par taux", () => {
    const t = calculerDevis(lignes);
    expect(t.totalTtc).toBe(43500);
    expect(t.tva.map((x) => [x.taux, x.ttc])).toEqual([[120, 17000], [210, 26500]]);
    for (const x of t.tva) expect(x.ht + x.tva).toBe(x.ttc);
    expect(t.totalHt + t.tva.reduce((a, x) => a + x.tva, 0)).toBe(43500);
    expect(lignes[0]!.libelle).toBe("Blanquette");
  });
  it("calcule l'acompte au centime", () => {
    expect(acompteDe(43500, 30)).toBe(13050);
    expect(acompteDe(43501, 30)).toBe(13050);
    expect(acompteDe(0, 30)).toBe(0);
    expect(acompteDe(43500, 0)).toBe(0);
  });
  it("refuse un devis vide ou une ligne mal écrite", () => {
    expect(() => lireLignes([])).toThrow(/au moins une ligne/);
    expect(() => lireLignes([{ libelle: " ", quantite: 1, prixUnitaire: 100, taux: 120 }])).toThrow(/libellé/);
    expect(() => lireLignes([{ libelle: "x", quantite: 0, prixUnitaire: 100, taux: 120 }])).toThrow(/quantité/);
    expect(() => lireLignes([{ libelle: "x", quantite: 1, prixUnitaire: 1.5, taux: 120 }])).toThrow(/centimes/);
    expect(() => lireLignes([{ libelle: "x", quantite: 1, prixUnitaire: 100, taux: 900 }])).toThrow(/TVA/);
  });
  it("liste ce qu'il reste à faire selon l'état, et rien pour un événement annulé", () => {
    const base = { dateEvenement: "2026-12-20", sorte: "groupe" as const };
    const a = resteAFaire({ ...base, etat: "demande", devis: null, acompte: null }, []);
    expect(a.map((p) => [p.cle, p.fait])).toEqual([["devis", false], ["acceptation", false], ["confirmation", false]]);
    const b = resteAFaire({ ...base, etat: "accepte", devis: { etat: "accepte" }, acompte: { etat: "a-recevoir", montant: 13050 } }, [{ id: "t1", libelle: "Appeler", echeance: null, fait: true }]);
    expect(b.map((p) => [p.cle, p.fait])).toEqual([["devis", true], ["acceptation", true], ["acompte", false], ["confirmation", false], ["tache-t1", true]]);
    expect(resteAFaire({ ...base, etat: "annule", devis: null, acompte: null }, [])).toEqual([]);
  });
  it("prépare les tâches de la confirmation, avec la livraison pour le traiteur", () => {
    expect(tachesDeBase("traiteur", "2026-12-20").map((t) => [t.libelle.slice(0, 8), t.echeance])).toEqual([["Faire va", "2026-12-13"], ["Organise", "2026-12-17"]]);
    expect(tachesDeBase("privatisation", "2026-12-20")).toHaveLength(2);
  });
});
