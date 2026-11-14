import { describe, expect, it } from "vitest";
import { conserverJusqua, controlerChaine, ecartDeCaisse, empreinteTicket, especesAttendues, inverserPaiements, inverserTva, plafondTitres, rapport, renduMonnaie, texteTicket, tvaDuMontant, verifierPaiements, type PaiementVerifie } from "../src/apps/caisse/calcul.js";
import { Refus } from "../src/socle/erreurs.js";

const TOUS = ["carte", "especes", "titres-restaurant"];
const sans = (t: string) => t.replace(/[\u00a0\u202f]/g, " ");
const code = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof Refus) return e.code; throw e; } return "accepte"; };

describe("caisse : rendu de monnaie (A05-F8)", () => {
  it("rend ce qui dépasse, rien de plus", () => {
    expect(renduMonnaie(1850, 2000)).toBe(150);
    expect(renduMonnaie(1850, 1850)).toBe(0);
    expect(code(() => renduMonnaie(1850, 1800))).toBe("remis-insuffisant");
  });
});
describe("caisse : paiements (A05-F1, A05-R5)", () => {
  const o = { reste: 2700, acceptes: TOUS, plafondTitres: 2500 };
  it("espèces : le rendu est calculé, pourboire compris", () => {
    expect(verifierPaiements([{ moyen: "especes", montant: 2700, pourboire: 100, remis: 3000 }], o)).toEqual([{ moyen: "especes", montant: 2700, pourboire: 100, remis: 3000, rendu: 200 }]);
    expect(verifierPaiements([{ moyen: "especes", montant: 2700 }], o)[0]).toMatchObject({ remis: 2700, rendu: 0 });
  });
  it("paiement mixte : titres, puis carte, puis espèces", () => {
    const p = verifierPaiements([{ moyen: "titres-restaurant", montant: 800 }, { moyen: "carte", montant: 1000 }, { moyen: "especes", montant: 900, remis: 1000 }], o);
    expect(p.map((x) => [x.moyen, x.montant, x.rendu])).toEqual([["titres-restaurant", 800, 0], ["carte", 1000, 0], ["especes", 900, 100]]);
  });
  it("les titres-restaurant ne rendent pas la monnaie ni ne dépassent ce qui reste à payer", () => {
    expect(code(() => verifierPaiements([{ moyen: "titres-restaurant", montant: 800 }], { ...o, reste: 500 }))).toBe("titres-sans-monnaie");
    expect(code(() => verifierPaiements([{ moyen: "titres-restaurant", montant: 800, remis: 1000 }], o))).toBe("remis-invalide");
    expect(code(() => verifierPaiements([{ moyen: "titres-restaurant", montant: 800, pourboire: 100 }], o))).toBe("pourboire-titres");
  });
  it("les titres-restaurant restent sous le plafond du pays ; un pays inconnu n'en accepte aucun", () => {
    expect(code(() => verifierPaiements([{ moyen: "titres-restaurant", montant: 2600 }], { ...o, reste: 5000 }))).toBe("titres-plafond");
    expect(plafondTitres("fr")).toBe(2500);
    expect(plafondTitres("ES")).toBe(0);
    expect(code(() => verifierPaiements([{ moyen: "titres-restaurant", montant: 100 }], { ...o, plafondTitres: plafondTitres("ES") }))).toBe("titres-plafond");
  });
  it("refuse un moyen refusé par le restaurant, inconnu, un total trop haut, un compte qui n'y est pas", () => {
    expect(code(() => verifierPaiements([{ moyen: "carte", montant: 100 }], { ...o, acceptes: ["especes"] }))).toBe("moyen-refuse");
    expect(code(() => verifierPaiements([{ moyen: "cheque", montant: 100 }], o))).toBe("moyen-inconnu");
    expect(code(() => verifierPaiements([{ moyen: "carte", montant: 2000 }, { moyen: "especes", montant: 800 }], o))).toBe("montant-trop-eleve");
    expect(code(() => verifierPaiements([{ moyen: "especes", montant: 2700, remis: 2000 }], o))).toBe("remis-insuffisant");
    expect(code(() => verifierPaiements([], o))).toBe("paiement-manquant");
    expect(code(() => verifierPaiements([{ moyen: "carte", montant: 0 }], o))).toBe("montant-invalide");
    expect(code(() => verifierPaiements([{ moyen: "carte", montant: 100, remis: 200 }], o))).toBe("remis-invalide");
  });
});
describe("caisse : écart de tiroir (A05-F8)", () => {
  const ticket = (paiements: Partial<PaiementVerifie>[]) => ({ paiements: paiements.map((p) => ({ moyen: "especes", montant: 0, pourboire: 0, remis: 0, rendu: 0, ...p }) as PaiementVerifie) });
  it("attendu : fond + espèces (rendu déjà retiré) + apports - retraits ; la carte n'entre pas", () => {
    const attendu = especesAttendues({ fond: 10000, tickets: [ticket([{ montant: 2700, pourboire: 100, remis: 3000, rendu: 200 }]), ticket([{ moyen: "carte", montant: 5000 }]), ticket([{ montant: -500 }])], mouvements: [{ sorte: "apport", montant: 2000 }, { sorte: "retrait", montant: 1500 }] });
    expect(attendu).toBe(10000 + 2800 - 500 + 2000 - 1500);
  });
  it("l'écart est compté moins attendu, avec un message", () => {
    expect(ecartDeCaisse(12800, 12800)).toMatchObject({ ecart: 0, message: "Le tiroir est juste." });
    expect(ecartDeCaisse(12800, 12300)).toMatchObject({ ecart: -500 });
    expect(sans(ecartDeCaisse(12800, 12300).message)).toBe("Il manque 5,00 € dans le tiroir.");
    expect(sans(ecartDeCaisse(12800, 12900).message)).toBe("Il y a 1,00 € de trop dans le tiroir.");
    expect(code(() => ecartDeCaisse(100, -1))).toBe("compte-invalide");
  });
});
describe("caisse : TVA d'un encaissement (A05-R4)", () => {
  const addition = [{ taux: 120, ttc: 1530 }, { taux: 210, ttc: 1170 }];
  it("répartit le montant sur les taux sans perdre un centime", () => {
    const t = tvaDuMontant(addition, 2700);
    expect(t.reduce((a, x) => a + x.ttc, 0)).toBe(2700);
    expect(t).toEqual([{ taux: 120, ttc: 1530, ht: 1366, tva: 164 }, { taux: 210, ttc: 1170, ht: 967, tva: 203 }]);
    const part = tvaDuMontant(addition, 1000);
    expect(part.reduce((a, x) => a + x.ttc, 0)).toBe(1000);
    expect(part.every((x) => x.ttc === x.ht + x.tva)).toBe(true);
  });
  it("l'écriture inverse reprend tout, au signe près", () => {
    const t = tvaDuMontant(addition, 2700);
    expect(inverserTva(t).map((x) => [x.ttc, x.ht, x.tva])).toEqual([[-1530, -1366, -164], [-1170, -967, -203]]);
    expect(tvaDuMontant(addition, -2700)).toEqual(inverserTva(t));
    expect(inverserPaiements([{ moyen: "especes", montant: 2700, pourboire: 100, remis: 3000, rendu: 200 }])).toEqual([{ moyen: "especes", montant: -2700, pourboire: -100, remis: -2800, rendu: 0 }]);
  });
});
describe("caisse : rapport X et Z (A05-F10)", () => {
  const t = (numero: number, sorte: "vente" | "annulation" | "remboursement", total: number, moyen: PaiementVerifie["moyen"], taux = 120, pourboire = 0) => ({
    numero, sorte, total, pourboire, tva: [{ taux, ttc: total, ht: total - Math.round((total * taux) / (1000 + taux)), tva: Math.round((total * taux) / (1000 + taux)) }],
    paiements: [{ moyen, montant: total - pourboire, pourboire, remis: total, rendu: 0 }] as PaiementVerifie[] });
  it("totaux par moyen de paiement, par taux, ventes, annulations, mouvements, duplicatas", () => {
    const r = rapport([t(1, "vente", 2700, "carte"), t(2, "vente", 1100, "especes", 210, 100), t(3, "annulation", -1100, "especes", 210, -100), t(4, "remboursement", -300, "carte")], [{ sorte: "apport", montant: 5000 }, { sorte: "retrait", montant: 2000 }], 2);
    expect(r).toMatchObject({ tickets: 4, premier: 1, dernier: 4, ventes: { nombre: 2, total: 3800 }, annulations: { nombre: 1, total: -1100 }, remboursements: { nombre: 1, total: -300 }, total: 2400, pourboires: 0, duplicatas: 2, mouvements: { apports: 5000, retraits: 2000 } });
    expect(r.parMoyen).toEqual([{ moyen: "carte", encaisse: 2400, pourboires: 0, nombre: 2 }, { moyen: "especes", encaisse: 0, pourboires: 0, nombre: 2 }]);
    expect(r.parTaux.map((x) => [x.taux, x.ttc])).toEqual([[120, 2400], [210, 0]]);
    expect(r.especes).toBe(3000);
    expect(r.parMoyen.reduce((a, m) => a + m.encaisse + m.pourboires, 0)).toBe(r.parTaux.reduce((a, x) => a + x.ttc, 0));
  });
  it("une journée sans vente donne un rapport à zéro", () => {
    expect(rapport([])).toMatchObject({ tickets: 0, premier: null, dernier: null, total: 0, parMoyen: [], parTaux: [], especes: 0 });
  });
});
describe("caisse : chaîne des tickets (A05-R1)", () => {
  const suite = () => {
    const base = [{ numero: 1, sorte: "vente", total: 1000, pourboire: 0, emisLe: new Date("2026-11-14T10:00:00Z"), paiements: [{ moyen: "carte" }], tva: [] }, { numero: 2, sorte: "vente", total: 500, pourboire: 0, emisLe: new Date("2026-11-14T10:05:00Z"), paiements: [{ moyen: "carte" }], tva: [] }];
    let avant = "";
    return base.map((b) => { const empreinte = empreinteTicket(avant, b), x = { ...b, precedente: avant, empreinte }; avant = empreinte; return x; });
  };
  it("une suite intacte est acceptée", () => { expect(controlerChaine(suite())).toEqual({ ok: true, probleme: null }); });
  it("un ticket modifié, un trou ou un ticket retiré cassent le contrôle", () => {
    const s = suite();
    expect(controlerChaine([{ ...s[0]!, total: 1 }, s[1]!]).probleme).toContain("n° 1 a été modifié");
    expect(controlerChaine([s[1]!]).probleme).toContain("Il manque le ticket n° 1");
    expect(controlerChaine([s[0]!, { ...s[1]!, numero: 3 }]).probleme).toContain("Il manque le ticket n° 2");
  });
  it("durée d'archivage selon le pays", () => {
    expect(conserverJusqua(new Date("2026-11-14T10:00:00Z"), "FR")).toBe("2032-11-14");
    expect(conserverJusqua(new Date("2026-11-14T10:00:00Z"), "BE")).toBe("2033-11-14");
  });
});
describe("caisse : texte du ticket (A05-F9)", () => {
  const ticket = { numero: 12, sorte: "vente" as const, emisLe: new Date("2026-11-14T10:00:00Z"), lignes: [{ libelle: "Blanquette", quantite: 1, prixUnitaire: 1700, taux: 120 }], remise: 0, tva: tvaDuMontant([{ taux: 120, ttc: 1700 }], 1700), total: 1700,
    paiements: [{ moyen: "especes" as const, montant: 1700, pourboire: 0, remis: 2000, rendu: 300 }], certifie: false, vendeur: { nom: "Chez Inès" } };
  it("dit qu'il n'est pas certifié, montre le rendu et la TVA", () => {
    const x = sans(texteTicket(ticket, { pied: "Merci !" }));
    expect(x).toContain("TICKET n° 12");
    expect(x).toContain("rendu 3,00 €");
    expect(x).toContain("TVA 12 %");
    expect(x).toContain("Merci !");
    expect(x).toContain("TICKET NON CERTIFIÉ");
    expect(x).not.toContain("DUPLICATA");
  });
  it("un duplicata est marqué en tête, avec son rang", () => { expect(texteTicket(ticket, { duplicata: 2 }).startsWith("*** DUPLICATA n° 2 ***")).toBe(true); });
});
