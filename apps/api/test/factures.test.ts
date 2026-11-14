import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inverser, lignesDepuisAddition, totaux, ubl } from "../src/apps/factures/document.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
const courrier = new TransportMemoire();
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
const CLIENT = { nom: "Cabinet Janssens", adresse: "Avenue Louise 54", codePostal: "1050", ville: "Bruxelles", numeroTva: "BE 0456.789.123", email: "Compta@cabinet-janssens.be" };
/** Un restaurant, une table réglée : 17,00 € de plat (12 %) et 13,00 € de vin (21 %), avec 10 % de remise : 27,00 €. */
async function restaurant() {
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès", email: `fact${++n}-${Date.now()}@exemple.be`, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["addition", "plan-de-salle", "factures"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  await f.socle.comptes.regler(ctx, e, { adresse: "Rue du Marché aux Herbes 14", codePostal: "1000", ville: "Bruxelles", numeroEntreprise: "BE 0123.456.789", reglages: { mentionsFacture: "Payable à réception." } });
  const plat = await f.carte.creerPlat(ctx, e, { nom: "Blanquette de veau", prixSurPlace: 1700 }), vin = await f.carte.creerPlat(ctx, e, { nom: "Côtes-du-rhône", prixSurPlace: 650, familleTva: "alcool" });
  const tables = [await f.plan.creerTable(ctx, e, { nom: "1" }), await f.plan.creerTable(ctx, e, { nom: "2" })];
  const table = async (i: number, regler = true) => {
    const c = await f.plan.ouvrir(ctx, e, tables[i]!.id, 2);
    await f.commandes.ajouter(ctx, e, c, { platId: plat });
    await f.commandes.ajouter(ctx, e, c, { platId: vin, quantite: 2 });
    await f.commandes.envoyer(ctx, e, c);
    await f.addition.remise(ctx, e, c, { sorte: "pourcent", valeur: 10, raison: "Client fidèle" });
    if (regler) await f.addition.encaisser(ctx, e, c, { montant: 2700 });
    return c;
  };
  return { ...r, ctx, e, table };
}
beforeAll(() => { f = creerFeedy(URL_APP, { transport: courrier }); });
afterAll(() => f.socle.base.fermer());

describe("factures", () => {
  it("reprend l'addition : plats, remise répartie, TVA par taux, mentions (A38-R3)", async () => {
    const r = await restaurant();
    const { id, numero } = await f.factures.emettre(r.ctx, r.e, await r.table(0), CLIENT);
    expect(numero).toMatch(/^\d{4}-0001$/);
    const d = await f.factures.detail(r.ctx, r.e, id);
    expect(d.lignes.map((l) => [l.libelle, l.quantite, l.prixUnitaire, l.taux])).toEqual([["Blanquette de veau", 1, 1700, 120], ["Côtes-du-rhône", 2, 650, 210], ["Remise (TVA 12 %)", 1, -170, 120], ["Remise (TVA 21 %)", 1, -130, 210]]);
    expect(d.totaux).toEqual({ tva: [{ taux: 120, ht: 1366, tva: 164, ttc: 1530 }, { taux: 210, ht: 967, tva: 203, ttc: 1170 }], totalTtc: 2700, totalHt: 2333 });
    expect(d.client).toMatchObject({ nom: "Cabinet Janssens", numeroTva: "BE 0456.789.123", email: "compta@cabinet-janssens.be" });
    expect(d.vendeur).toMatchObject({ nom: "Le Comptoir des Halles", numeroTva: "BE 0123.456.789" });
    expect(d.texte).toContain("Total toutes taxes comprises : 27,00 €");
    expect(d.texte).toContain("Payable à réception.");
    expect(d.suivi.map((s) => s.sorte)).toEqual(["payee"]);
    expect(d.ubl).toContain("<cbc:PayableAmount currencyID=\"EUR\">27.00</cbc:PayableAmount>");
  });
  it("numérote sans trou ni doublon, même quand deux factures partent en même temps (A38-R1)", async () => {
    const r = await restaurant();
    const [a, b] = [await r.table(0), await r.table(1)];
    const numeros = (await Promise.all([f.factures.emettre(r.ctx, r.e, a, CLIENT), f.factures.emettre(r.ctx, r.e, b, CLIENT)])).map((x) => x.numero.slice(5)).sort();
    expect(numeros).toEqual(["0001", "0002"]);
    // une émission qui échoue ne consomme pas de numéro
    await refus(f.factures.emettre(r.ctx, r.e, a, CLIENT));
    const autre = await restaurant();
    expect((await f.factures.emettre(autre.ctx, autre.e, await autre.table(0), CLIENT)).numero.slice(5)).toBe("0001"); // chaque établissement a sa suite
  });
  it("refuse une addition non réglée, une deuxième facture, un client sans nom", async () => {
    const r = await restaurant();
    expect((await refus(f.factures.emettre(r.ctx, r.e, await r.table(0, false), CLIENT))).code).toBe("addition-non-reglee");
    const c = await r.table(1);
    expect((await refus(f.factures.emettre(r.ctx, r.e, c, { nom: " " }))).code).toBe("client-manquant");
    const { numero } = await f.factures.emettre(r.ctx, r.e, c, CLIENT);
    expect(await refus(f.factures.emettre(r.ctx, r.e, c, CLIENT))).toMatchObject({ code: "deja-facturee", detail: { numero } });
  });
  it("une facture émise ne se modifie pas : elle se corrige par un avoir, puis se refait", async () => {
    const r = await restaurant();
    const c = await r.table(0);
    const fa = await f.factures.emettre(r.ctx, r.e, c, CLIENT);
    expect(await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE factures SET total_ttc = 1`)).then(() => "accepté", codePg)).toBe("42501");
    expect(await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`DELETE FROM factures`)).then(() => "accepté", codePg)).toBe("42501");
    expect((await refus(f.factures.avoir(r.ctx, r.e, fa.id, " "))).code).toBe("raison-manquante");
    const av = await f.factures.avoir(r.ctx, r.e, fa.id, "Mauvais numéro de TVA");
    expect(av.numero.slice(5)).toBe("0002");
    const d = await f.factures.detail(r.ctx, r.e, av.id);
    expect(d).toMatchObject({ sorte: "avoir", corrige: fa.numero, raison: "Mauvais numéro de TVA", totaux: { totalTtc: -2700, totalHt: -2333 } });
    expect(d.texte).toContain(`Annule la facture n° ${fa.numero} : Mauvais numéro de TVA`);
    expect((await refus(f.factures.avoir(r.ctx, r.e, fa.id, "encore"))).code).toBe("deja-annulee");
    const refaite = await f.factures.emettre(r.ctx, r.e, c, { ...CLIENT, numeroTva: "BE 0999.999.999" });
    const liste = await f.factures.liste(r.ctx, r.e);
    expect(liste.map((x) => [x.numero.slice(5), x.sorte, x.annuleePar?.slice(5) ?? null, x.corrige?.slice(5) ?? null])).toEqual([["0003", "facture", null, null], ["0002", "avoir", null, "0001"], ["0001", "facture", "0002", null]]);
    expect(refaite.numero.slice(5)).toBe("0003");
  });
  it("part par e-mail au nom du restaurant, et l'envoi est noté sans toucher à la facture", async () => {
    const r = await restaurant();
    const { id, numero } = await f.factures.emettre(r.ctx, r.e, await r.table(0), CLIENT);
    expect(await f.factures.envoyer(r.ctx, r.e, id)).toEqual({ email: "compta@cabinet-janssens.be" });
    await f.socle.messagerie.envoyer(1000);
    const m = courrier.dernier("compta@cabinet-janssens.be")!;
    expect(m).toMatchObject({ expediteur: "Le Comptoir des Halles", sujet: `Facture n° ${numero}, Le Comptoir des Halles` });
    expect(m.corps).toContain("TVA 12 % : 13,66 € hors taxes, 1,64 € de TVA");
    expect((await f.factures.liste(r.ctx, r.e))[0]).toMatchObject({ payee: true, envoyee: true });
    const sans = await f.factures.emettre(r.ctx, r.e, await r.table(1), { nom: "Sans adresse" });
    expect((await refus(f.factures.envoyer(r.ctx, r.e, sans.id))).code).toBe("email-manquant");
  });
  it("demande le droit, et l'app activée ; un autre restaurant ne voit rien", async () => {
    const r = await restaurant(), autre = await restaurant();
    const { id } = await f.factures.emettre(r.ctx, r.e, await r.table(0), CLIENT);
    expect((await refus(f.factures.detail(autre.ctx, autre.e, id))).statut).toBe(404);
    expect(await f.factures.liste(autre.ctx, autre.e)).toEqual([]);
    const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === "serveur")!.id, email = `srv${++n}-${Date.now()}@exemple.be`;
    await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
    const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
    const serveur = await f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
    expect((await refus(f.factures.liste(serveur, r.e))).statut).toBe(403);
    await f.socle.apps.couper(r.ctx, r.e, "factures");
    expect((await refus(f.factures.liste(r.ctx, r.e))).code).toBe("app-coupee");
  });
});

describe("le contenu d'une facture, sans base de données", () => {
  const l = (nom: string, prix: number, taux: number, plus: object = {}) => ({ nom, quantite: 1, prixUnitaire: prix, tauxTva: taux, etat: "servie", offert: false, ...plus });
  it("ne facture que ce qui est dû, et la somme des lignes fait le total de l'addition", () => {
    const lignes = lignesDepuisAddition([l("Plat", 3333, 120), l("Vin", 3334, 210), l("Offert", 900, 120, { offert: true }), l("Annulé", 500, 120, { etat: "annulee" })], 1000);
    const t = totaux(lignes);
    expect(t.totalTtc).toBe(3333 + 3334 - 1000);
    expect(t.tva.reduce((a, x) => a + x.ht + x.tva, 0)).toBe(t.totalTtc);
    expect(totaux(inverser(lignes)).totalTtc).toBe(-t.totalTtc);
  });
  it("écrit un fichier électronique bien formé, facture ou avoir", () => {
    const lignes = lignesDepuisAddition([l("Plat <du jour> & co", 1120, 120)], 0), base = { numero: "2026-0007", emiseLe: new Date("2026-11-14T12:00:00Z"), vendeur: { nom: "Le Comptoir", numeroTva: "BE 0123.456.789" }, client: { nom: "Cabinet" }, mentions: "" };
    const facture = ubl({ ...base, sorte: "facture", lignes, totaux: totaux(lignes) });
    expect(facture).toContain("<cbc:ID>2026-0007</cbc:ID><cbc:IssueDate>2026-11-14</cbc:IssueDate><cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>");
    expect(facture).toContain("<cbc:Name>Plat &lt;du jour&gt; &amp; co</cbc:Name>");
    expect(facture).toContain('<cbc:TaxAmount currencyID="EUR">1.20</cbc:TaxAmount>');
    expect(facture).toContain("<cbc:CompanyID>BE0123456789</cbc:CompanyID>");
    const avoir = ubl({ ...base, sorte: "avoir", corrige: "2026-0003", lignes: inverser(lignes), totaux: totaux(inverser(lignes)) });
    expect(avoir).toContain("<CreditNote ");
    expect(avoir).toContain('<cbc:PayableAmount currencyID="EUR">11.20</cbc:PayableAmount>'); // un avoir s'écrit en montants positifs
    expect(avoir).toContain("<cac:InvoiceDocumentReference><cbc:ID>2026-0003</cbc:ID>");
    // autant de balises ouvertes que fermées
    for (const x of [facture, avoir]) expect((x.match(/<[a-zA-Z]/g) ?? []).length).toBe((x.match(/<\//g) ?? []).length);
  });
});
