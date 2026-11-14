import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Caisse } from "../src/apps/caisse/caisse.js";
import type { Certification, ModuleFiscal } from "../src/apps/caisse/fiscal.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
const sans = (t: string) => t.replace(/[  ]/g, " ");

/** Un restaurant belge : un plat à 17,00 € (12 %), un vin à 6,50 € (21 %), des tables. Une table commandée vaut 17,00 + 2 x 6,50 = 30,00 €. */
async function restaurant() {
  const r = await f.socle.comptes.inscrire({ compte: "Chez Inès", etablissement: { nom: "Chez Inès", pays: "BE" }, gerant: { nom: "Inès", email: `caisse${++n}-${Date.now()}@exemple.be`, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["caisse", "plan-de-salle"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  const plat = await f.carte.creerPlat(ctx, e, { nom: "Blanquette de veau", prixSurPlace: 1700, prixEmporter: 1700 }), vin = await f.carte.creerPlat(ctx, e, { nom: "Côtes-du-rhône", prixSurPlace: 650, familleTva: "alcool" });
  const boisson = await f.carte.creerPlat(ctx, e, { nom: "Limonade", prixSurPlace: 400, prixEmporter: 400, familleTva: "boisson" });
  const tables = await Promise.all([1, 2, 3, 4].map((i) => f.plan.creerTable(ctx, e, { nom: String(i) })));
  const table = async (i: number) => {
    const c = await f.plan.ouvrir(ctx, e, tables[i]!.id, 2);
    await f.commandes.ajouter(ctx, e, c, { platId: plat });
    await f.commandes.ajouter(ctx, e, c, { platId: vin, quantite: 2 });
    await f.commandes.envoyer(ctx, e, c);
    return c;
  };
  const sql_ = <T>(q: ReturnType<typeof sql>) => f.socle.base.pourCompte(r.compteId, async (tx) => (await tx.execute(q)).rows as T[]);
  return { ...r, ctx, e, plat, vin, boisson, table, sql: sql_ };
}
const avecSession = async (fond = 5000) => { const r = await restaurant(); const s = await f.caisse.ouvrirSession(r.ctx, r.e, { fond }); return { ...r, s }; };

beforeAll(() => { f = creerFeedy(URL_APP); });
afterAll(() => f.socle.base.fermer());

describe("caisse : sessions (A05-F6, A05-F8)", () => {
  it("on n'encaisse pas sans session ouverte, et la session ne s'ouvre qu'une fois par personne et par poste", async () => {
    const r = await restaurant(), c = await r.table(0);
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3000 }] }))).code).toBe("aucune-session");
    const s = await f.caisse.ouvrirSession(r.ctx, r.e, { fond: 10000 });
    expect(s).toMatchObject({ fond: 10000, poste: null });
    expect(s.conformite.certifie).toBe(false);
    expect((await refus(f.caisse.ouvrirSession(r.ctx, r.e, { fond: 0 }))).code).toBe("session-deja-ouverte");
    await f.caisse.ouvrirSession(r.ctx, r.e, { fond: 2000, poste: "Terrasse" });
    expect((await refus(f.caisse.ouvrirSession(r.ctx, r.e, { fond: 0, poste: "Terrasse" }))).code).toBe("session-deja-ouverte");
    expect((await refus(f.caisse.ouvrirSession(r.ctx, r.e, { fond: -5 }))).code).toBe("fond-invalide");
  });
  it("le fond par défaut vient des réglages", async () => {
    const r = await restaurant();
    await f.caisse.regler(r.ctx, r.e, { fondDeCaisse: 15000 });
    expect((await f.caisse.ouvrirSession(r.ctx, r.e)).fond).toBe(15000);
  });
  it("la fermeture compte le tiroir : l'écart est rendu, publié et noté au journal", async () => {
    const r = await avecSession(10000), c = await r.table(0);
    await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "especes", montant: 3000, remis: 5000 }] });
    const en = await f.caisse.sessionEnCours(r.ctx, r.e);
    expect(en.especesAttendues).toBe(13000);
    const ferme = await f.caisse.fermerSession(r.ctx, r.e, r.s.id, { compte: 12500, note: "Un rendu faux" });
    expect(ferme).toMatchObject({ attendu: 13000, compte: 12500, ecart: -500, note: "Un rendu faux" });
    expect(sans(ferme.message)).toBe("Il manque 5,00 € dans le tiroir.");
    expect((await r.sql<{ n: number }>(sql`SELECT count(*)::int AS n FROM journal WHERE action = 'caisse.ecart' AND donnees->>'ecart' = '-500'`))[0]!.n).toBe(1);
    expect((await refus(f.caisse.fermerSession(r.ctx, r.e, r.s.id, { compte: 0 }))).code).toBe("aucune-session");
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, await r.table(1), { paiements: [{ moyen: "carte", montant: 3000 }] }))).code).toBe("aucune-session");
  });
  it("un tiroir juste ne note pas d'écart", async () => {
    const r = await avecSession(5000);
    expect((await f.caisse.fermerSession(r.ctx, r.e, undefined, { compte: 5000 })).ecart).toBe(0);
    expect((await r.sql<{ n: number }>(sql`SELECT count(*)::int AS n FROM journal WHERE action = 'caisse.ecart'`))[0]!.n).toBe(0);
  });
});

describe("caisse : encaissement par l'Addition et tickets (A05-F1, A05-R1)", () => {
  it("paiement mixte : un ticket, la TVA par taux, le rendu, l'addition réglée, pas certifié", async () => {
    const r = await avecSession(), c = await r.table(0);
    const x = await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "titres-restaurant", montant: 800 }, { moyen: "carte", montant: 1000 }, { moyen: "especes", montant: 1200, remis: 2000 }] });
    expect(x).toMatchObject({ reglee: true, reste: 0 });
    expect(x.ticket).toMatchObject({ numero: 1, sorte: "vente", total: 3000, certification: { certifie: false, module: "aucun" } });
    expect(x.ticket.conformite.certifie).toBe(false);
    expect(x.ticket.paiements.map((p) => [p.moyen, p.montant, p.rendu])).toEqual([["titres-restaurant", 800, 0], ["carte", 1000, 0], ["especes", 1200, 800]]);
    expect(x.ticket.tva.map((t) => [t.taux, t.ttc])).toEqual([[120, 1700], [210, 1300]]);
    expect(x.ticket.tva.reduce((a, t) => a + t.ttc, 0)).toBe(3000);
    expect(x.ticket.paiementIds).toHaveLength(3);
    expect(x.ticket.lignes.map((l) => l.libelle)).toEqual(["Blanquette de veau", "Côtes-du-rhône"]);
    const texte = sans(x.ticket.texte);
    expect(texte).toContain("TICKET n° 1");
    expect(texte).toContain("rendu 8,00 €");
    expect(texte).toContain("NON CERTIFIÉ");
    expect(sans(x.ticket.conserverJusquAu)).toBe(`${new Date().getFullYear() + 7}-${new Date().toISOString().slice(5, 10)}`);
    const d = await f.commandes.commande(r.ctx, r.e, c);
    expect(d.addition).toMatchObject({ reglee: true, paye: 3000 });
  });
  it("un encaissement refusé ne consomme aucun numéro, ne laisse aucun paiement", async () => {
    const r = await avecSession(), c = await r.table(0);
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3500 }] }))).code).toBe("montant-trop-eleve");
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "titres-restaurant", montant: 3000 }] }))).code).toBe("titres-plafond");
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 1000 }, { moyen: "especes", montant: 2500 }] }))).code).toBe("montant-trop-eleve");
    expect((await f.commandes.commande(r.ctx, r.e, c)).addition.paye).toBe(0);
    expect((await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3000 }] })).ticket.numero).toBe(1);
  });
  it("une part de l'addition a son propre ticket, avec sa part de TVA ; payer deux fois est refusé", async () => {
    const r = await avecSession(), c = await r.table(0);
    const a = await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 1000, pourboire: 100 }] });
    expect(a).toMatchObject({ reste: 2000, reglee: false });
    expect(a.ticket).toMatchObject({ numero: 1, total: 1000, pourboire: 100 });
    expect(a.ticket.tva.reduce((s, t) => s + t.ttc, 0)).toBe(1000);
    const b = await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "especes", montant: 2000 }] });
    expect(b).toMatchObject({ reste: 0, reglee: true });
    expect(b.ticket.numero).toBe(2);
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 100 }] }))).code).toBe("montant-trop-eleve");
  });
  it("les moyens se règlent : un moyen non accepté est refusé", async () => {
    const r = await avecSession(), c = await r.table(0);
    expect((await f.caisse.regler(r.ctx, r.e, { moyens: ["carte"], entete: "Bienvenue", pied: "À bientôt" })).moyens).toEqual(["carte"]);
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "especes", montant: 3000 }] }))).code).toBe("moyen-refuse");
    const t = (await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3000 }] })).ticket.texte;
    expect(t).toContain("Bienvenue");
    expect(t).toContain("À bientôt");
    expect((await refus(f.caisse.regler(r.ctx, r.e, { moyens: ["bitcoin"] }))).code).toBe("moyens-invalides");
    expect((await refus(f.caisse.regler(r.ctx, r.e, { heureCloture: "25h" }))).code).toBe("heure-invalide");
  });
  it("les titres-restaurant : plafond du pays, pas de monnaie rendue", async () => {
    const r = await avecSession(), c = await r.table(0);
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "titres-restaurant", montant: 900 }] }))).code).toBe("titres-plafond");
    expect((await refus(f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "titres-restaurant", montant: 800, remis: 1000 }] }))).code).toBe("remis-invalide");
    expect((await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "titres-restaurant", montant: 800 }] })).ticket.paiements[0]).toMatchObject({ rendu: 0 });
  });
});

describe("caisse : vente au comptoir (A05-F2, A05-R4)", () => {
  it("une commande de canal comptoir, envoyée en cuisine, payée, avec son ticket", async () => {
    const r = await avecSession();
    const v = await f.caisse.comptoir(r.ctx, r.e, { lignes: [{ platId: r.plat }, { platId: r.boisson, quantite: 2 }], paiements: [{ moyen: "especes", montant: 2500, remis: 3000 }] });
    expect(v).toMatchObject({ canal: "comptoir", reglee: true });
    expect(v.ticket).toMatchObject({ numero: 1, total: 2500 });
    expect(v.ticket!.tva.map((t) => t.taux)).toEqual([120, 210]);
    const d = await f.commandes.commande(r.ctx, r.e, v.commandeId);
    expect(d).toMatchObject({ canal: "comptoir", tableId: null });
    expect(d.lignes.every((l) => l.etat === "envoyee")).toBe(true);
    expect(d.fermeeLe).not.toBeNull();
  });
  it("sans paiement, la vente reste à encaisser ensuite ; à emporter, la TVA est celle de l'emporté", async () => {
    const r = await avecSession();
    const sur = await f.caisse.comptoir(r.ctx, r.e, { lignes: [{ platId: r.boisson }] });
    expect(sur.ticket).toBeUndefined();
    expect(sur.addition).toMatchObject({ total: 400, reste: 400 });
    const t1 = await f.caisse.encaisser(r.ctx, r.e, sur.commandeId, { paiements: [{ moyen: "carte", montant: 400 }] });
    expect(t1.ticket.tva[0]!.taux).toBe(210);
    const emp = await f.caisse.comptoir(r.ctx, r.e, { lieu: "emporter", lignes: [{ platId: r.boisson }, { platId: r.plat }], paiements: [{ moyen: "carte", montant: 2100 }] });
    expect(emp.ticket!.tva.map((t) => t.taux)).toEqual([60]);
  });
  it("refuse une vente vide, un paiement sans session", async () => {
    const r = await restaurant();
    expect((await refus(f.caisse.comptoir(r.ctx, r.e, { lignes: [] }))).code).toBe("commande-vide");
    expect((await refus(f.caisse.comptoir(r.ctx, r.e, { lignes: [{ platId: r.plat }], paiements: [{ moyen: "carte", montant: 1700 }] }))).code).toBe("aucune-session");
  });
  it("des ventes en même temps : numéros sans trou ni doublon, chaîne intacte (A05-R1)", async () => {
    const r = await avecSession();
    const ventes = await Promise.all([1, 2, 3, 4].map(() => f.caisse.comptoir(r.ctx, r.e, { lignes: [{ platId: r.boisson }], paiements: [{ moyen: "carte", montant: 400 }] })));
    expect(ventes.map((v) => v.ticket!.numero).sort()).toEqual([1, 2, 3, 4]);
    const autre = await avecSession();
    expect((await f.caisse.comptoir(autre.ctx, autre.e, { lignes: [{ platId: autre.boisson }], paiements: [{ moyen: "carte", montant: 400 }] })).ticket!.numero).toBe(1); // chaque établissement a sa suite
    expect((await f.caisse.exporter(r.ctx, r.e)).controle).toEqual({ ok: true, probleme: null });
  });
});

describe("caisse : rien ne se supprime (A05-R1, A05-R2, A05-F7)", () => {
  it("les tickets, duplicatas, mouvements et clôtures ne se modifient ni ne s'effacent (rôle de l'application)", async () => {
    const r = await avecSession(), c = await r.table(0);
    const { ticket } = await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "especes", montant: 3000 }] });
    await f.caisse.duplicata(r.ctx, r.e, ticket.id);
    await f.caisse.mouvement(r.ctx, r.e, { sorte: "apport", montant: 1000, raison: "Monnaie" });
    await f.caisse.fermerSession(r.ctx, r.e, undefined, { compte: 9000 });
    await f.caisse.cloturerJournee(r.ctx, r.e);
    for (const t of ["caisse_tickets SET total = 1", "caisse_duplicatas SET rang = 9", "caisse_mouvements SET montant = 1", "caisse_clotures SET cumul = 1"])
      expect(await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql.raw(`UPDATE ${t}`))).then(() => "accepté", codePg), t).toBe("42501");
    for (const t of ["caisse_tickets", "caisse_duplicatas", "caisse_mouvements", "caisse_clotures"])
      expect(await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql.raw(`DELETE FROM ${t}`))).then(() => "accepté", codePg), t).toBe("42501");
  });
  it("l'annulation est un ticket inverse : l'original reste, l'addition se rouvre, une seule annulation", async () => {
    const r = await avecSession(), c = await r.table(0);
    const v = (await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 2000 }, { moyen: "especes", montant: 1000, pourboire: 100 }] })).ticket;
    expect((await refus(f.caisse.annuler(r.ctx, r.e, v.id, " "))).code).toBe("raison-manquante");
    const a = await f.caisse.annuler(r.ctx, r.e, v.id, "Erreur de saisie");
    expect(a).toMatchObject({ numero: 2, sorte: "annulation", total: -3000, pourboire: -100, corrige: v.id, corrigeNumero: 1, raison: "Erreur de saisie" });
    expect(a.tva.map((t) => t.ttc)).toEqual(v.tva.map((t) => -t.ttc));
    expect(sans(a.texte)).toContain("TICKET D'ANNULATION n° 2");
    expect(sans(a.texte)).toContain("Corrige le ticket n° 1");
    expect((await f.caisse.ticket(r.ctx, r.e, v.id)).total).toBe(3000);
    expect((await f.commandes.commande(r.ctx, r.e, c)).addition).toMatchObject({ reglee: false, reste: 3000 });
    expect((await refus(f.caisse.annuler(r.ctx, r.e, v.id, "Encore"))).code).toBe("deja-corrige");
    expect((await refus(f.caisse.annuler(r.ctx, r.e, a.id, "Annuler l'annulation"))).code).toBe("ticket-non-annulable");
    // on peut ré-encaisser l'addition rouverte
    expect((await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3000 }] })).ticket.numero).toBe(3);
    const x = (await f.caisse.rapportX(r.ctx, r.e)).rapport;
    expect(x).toMatchObject({ tickets: 3, ventes: { nombre: 2, total: 6000 }, annulations: { nombre: 1, total: -3000 }, total: 3000 });
  });
  it("le remboursement partiel suit le moyen du paiement d'origine et ne dépasse pas ce qui a été payé", async () => {
    const r = await avecSession(), c = await r.table(0);
    const v = (await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 2000 }, { moyen: "especes", montant: 1000 }] })).ticket;
    expect((await refus(f.caisse.rembourser(r.ctx, r.e, v.id, { montant: 500, moyen: "especes", raison: " " }))).code).toBe("raison-manquante");
    expect((await refus(f.caisse.rembourser(r.ctx, r.e, v.id, { montant: 500, moyen: "titres-restaurant", raison: "Plat froid" }))).code).toBe("moyen-non-utilise");
    expect((await refus(f.caisse.rembourser(r.ctx, r.e, v.id, { montant: 2500, moyen: "carte", raison: "Plat froid" }))).code).toBe("remboursement-trop-eleve");
    const rb = await f.caisse.rembourser(r.ctx, r.e, v.id, { montant: 1500, moyen: "carte", raison: "Plat froid" });
    expect(rb).toMatchObject({ sorte: "remboursement", total: -1500, corrigeNumero: 1 });
    expect(rb.tva.reduce((a, t) => a + t.ttc, 0)).toBe(-1500);
    expect((await refus(f.caisse.rembourser(r.ctx, r.e, v.id, { montant: 600, moyen: "carte", raison: "Encore" }))).code).toBe("remboursement-trop-eleve");
    expect((await refus(f.caisse.annuler(r.ctx, r.e, v.id, "Tout annuler"))).code).toBe("deja-corrige");
    await f.caisse.rembourser(r.ctx, r.e, v.id, { montant: 500, moyen: "carte", raison: "Solde" });
    // les espèces sorties du tiroir se comptent à la fermeture
    await f.caisse.rembourser(r.ctx, r.e, v.id, { montant: 300, moyen: "especes", raison: "Geste" });
    expect((await f.caisse.sessionEnCours(r.ctx, r.e)).especesAttendues).toBe(5000 + 1000 - 300);
  });
  it("le contrôle repère une chaîne rompue", async () => {
    const r = await avecSession();
    for (let i = 0; i < 3; i++) await f.caisse.comptoir(r.ctx, r.e, { lignes: [{ platId: r.boisson }], paiements: [{ moyen: "carte", montant: 400 }] });
    const ex = await f.caisse.exporter(r.ctx, r.e);
    expect(ex.tickets.map((t) => t.numero)).toEqual([1, 2, 3]);
    expect(ex.controle.ok).toBe(true);
    const { controlerChaine } = await import("../src/apps/caisse/calcul.js");
    expect(controlerChaine(ex.tickets.filter((t) => t.numero !== 2)).ok).toBe(false);
  });
});

describe("caisse : duplicata (A05-F9)", () => {
  it("marqué DUPLICATA, numéroté, compté dans le rapport, sans changer le ticket", async () => {
    const r = await avecSession(), c = await r.table(0);
    const { ticket } = await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3000 }] });
    expect(ticket.texte).not.toContain("DUPLICATA");
    const d1 = await f.caisse.duplicata(r.ctx, r.e, ticket.id), d2 = await f.caisse.duplicata(r.ctx, r.e, ticket.id);
    expect(d1.duplicata).toBe(1);
    expect(d1.texte.startsWith("*** DUPLICATA n° 1 ***")).toBe(true);
    expect(d2.texte.startsWith("*** DUPLICATA n° 2 ***")).toBe(true);
    expect(d2).toMatchObject({ numero: ticket.numero, total: 3000, duplicatas: 2 });
    expect((await f.caisse.rapportX(r.ctx, r.e)).rapport.duplicatas).toBe(2);
    expect((await f.caisse.ticket(r.ctx, r.e, ticket.id)).duplicatas).toBe(2);
    expect((await refus(f.caisse.duplicata(r.ctx, r.e, "00000000-0000-4000-8000-000000000000"))).code).toBe("introuvable");
  });
});

describe("caisse : espèces hors vente et tiroir", () => {
  it("apport et retrait avec raison, dans le tiroir attendu ; un retrait ne dépasse pas le tiroir", async () => {
    const r = await avecSession(10000);
    expect((await refus(f.caisse.mouvement(r.ctx, r.e, { sorte: "retrait", montant: 500, raison: " " }))).code).toBe("raison-manquante");
    await f.caisse.mouvement(r.ctx, r.e, { sorte: "apport", montant: 3000, raison: "Monnaie de la banque" });
    await f.caisse.mouvement(r.ctx, r.e, { sorte: "retrait", montant: 4000, raison: "Dépôt en banque" });
    expect((await f.caisse.sessionEnCours(r.ctx, r.e)).especesAttendues).toBe(9000);
    expect((await refus(f.caisse.mouvement(r.ctx, r.e, { sorte: "retrait", montant: 9001, raison: "Trop" }))).code).toBe("tiroir-insuffisant");
    expect((await f.caisse.rapportX(r.ctx, r.e)).rapport).toMatchObject({ mouvements: { apports: 3000, retraits: 4000 }, especes: -1000 });
    expect((await f.caisse.fermerSession(r.ctx, r.e, undefined, { compte: 9000 })).ecart).toBe(0);
  });
  it("ouvrir le tiroir sans vente est noté au journal et n'encaisse rien", async () => {
    const r = await avecSession();
    expect(await f.caisse.ouvrirTiroir(r.ctx, r.e, "Rendre la monnaie")).toMatchObject({ ouvert: true });
    const l = await r.sql<{ donnees: { raison: string } }>(sql`SELECT donnees FROM journal WHERE action = 'caisse.tiroir-ouvert'`);
    expect(l.map((x) => x.donnees.raison)).toEqual(["Rendre la monnaie"]);
    expect((await f.caisse.rapportX(r.ctx, r.e)).rapport.tickets).toBe(0);
  });
});

describe("caisse : rapports X et Z (A05-F3, A05-F10)", () => {
  it("le X ne clôture rien ; le Z fige la journée, la numérote, refuse tant qu'un tiroir est ouvert", async () => {
    const r = await avecSession(), [c1, c2] = [await r.table(0), await r.table(1)];
    await f.caisse.encaisser(r.ctx, r.e, c1, { paiements: [{ moyen: "carte", montant: 3000 }] });
    await f.caisse.encaisser(r.ctx, r.e, c2, { paiements: [{ moyen: "especes", montant: 3000, pourboire: 200, remis: 4000 }] });
    const x1 = await f.caisse.rapportX(r.ctx, r.e), x2 = await f.caisse.rapportX(r.ctx, r.e);
    expect(x2.rapport).toEqual(x1.rapport);
    expect(x1).toMatchObject({ sorte: "X", apresZ: null, rapport: { tickets: 2, total: 6000, pourboires: 200, premier: 1, dernier: 2 } });
    expect(x1.rapport.parMoyen).toEqual([{ moyen: "carte", encaisse: 3000, pourboires: 0, nombre: 1 }, { moyen: "especes", encaisse: 3000, pourboires: 200, nombre: 1 }]);
    expect(x1.rapport.parTaux.map((t) => [t.taux, t.ttc])).toEqual([[120, 3400], [210, 2600]]);
    expect(sans(x1.texte)).toContain("RAPPORT X");
    expect(x1.conformite.certifie).toBe(false);
    expect((await refus(f.caisse.cloturerJournee(r.ctx, r.e))).code).toBe("sessions-ouvertes");
    await f.caisse.fermerSession(r.ctx, r.e, undefined, { compte: 5000 + 3200 });
    const z1 = await f.caisse.cloturerJournee(r.ctx, r.e);
    expect(z1).toMatchObject({ numero: 1, premierTicket: 1, dernierTicket: 2, cumul: 6000, rapport: x1.rapport, certification: { certifie: false } });
    expect(sans(z1.texte)).toContain("RAPPORT Z n° 1");
    expect(sans(z1.texte)).toContain("NON CERTIFIÉ");
    // la journée suivante repart de zéro ; le Z figé ne bouge pas
    expect((await f.caisse.rapportX(r.ctx, r.e)).rapport.tickets).toBe(0);
    await f.caisse.ouvrirSession(r.ctx, r.e, { fond: 1000 });
    await f.caisse.comptoir(r.ctx, r.e, { lignes: [{ platId: r.boisson }], paiements: [{ moyen: "carte", montant: 400 }] });
    expect(await f.caisse.rapportX(r.ctx, r.e)).toMatchObject({ apresZ: 1, rapport: { tickets: 1, premier: 3, total: 400 } });
    await f.caisse.fermerSession(r.ctx, r.e, undefined, { compte: 1000 });
    const z2 = await f.caisse.cloturerJournee(r.ctx, r.e);
    expect(z2).toMatchObject({ numero: 2, premierTicket: 3, dernierTicket: 3, cumul: 6400 });
    expect((await f.caisse.cloture(r.ctx, r.e, z1.id)).rapport).toEqual(z1.rapport);
    expect((await f.caisse.clotures(r.ctx, r.e)).clotures.map((z) => [z.numero, z.total])).toEqual([[2, 400], [1, 6000]]);
    // une journée sans vente se clôture aussi, sans trou dans les numéros
    expect(await f.caisse.cloturerJournee(r.ctx, r.e)).toMatchObject({ numero: 3, cumul: 6400, rapport: { tickets: 0 } });
    expect((await f.caisse.exporter(r.ctx, r.e)).clotures.map((z) => z.numero)).toEqual([1, 2, 3]);
  });
  it("une annulation faite après le Z compte dans la journée suivante : la journée close ne bouge pas", async () => {
    const r = await avecSession(), c = await r.table(0);
    const { ticket } = await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3000 }] });
    await f.caisse.fermerSession(r.ctx, r.e, undefined, { compte: 5000 });
    const z = await f.caisse.cloturerJournee(r.ctx, r.e);
    await f.caisse.ouvrirSession(r.ctx, r.e, { fond: 0 });
    await f.caisse.annuler(r.ctx, r.e, ticket.id, "Client mécontent");
    expect((await f.caisse.cloture(r.ctx, r.e, z.id)).rapport).toMatchObject({ total: 3000, annulations: { nombre: 0 } });
    expect((await f.caisse.rapportX(r.ctx, r.e)).rapport).toMatchObject({ total: -3000, annulations: { nombre: 1, total: -3000 } });
  });
  it("le X d'une session ne montre que cette session", async () => {
    const r = await avecSession(), p = await f.caisse.ouvrirSession(r.ctx, r.e, { fond: 0, poste: "Terrasse" });
    await f.caisse.comptoir(r.ctx, r.e, { lignes: [{ platId: r.boisson }], paiements: [{ moyen: "carte", montant: 400 }] });
    await f.caisse.comptoir(r.ctx, r.e, { lignes: [{ platId: r.plat }], paiements: [{ moyen: "carte", montant: 1700 }], sessionId: p.id });
    expect((await f.caisse.rapportX(r.ctx, r.e, { sessionId: p.id })).rapport).toMatchObject({ tickets: 1, total: 1700 });
    expect((await f.caisse.rapportX(r.ctx, r.e, { sessionId: r.s.id })).rapport).toMatchObject({ tickets: 1, total: 400 });
    expect((await f.caisse.rapportX(r.ctx, r.e)).rapport.total).toBe(2100);
  });
});

describe("caisse : le point d'extension fiscal (A05-F4, A05-R3)", () => {
  it("un module branché signe les tickets et les clôtures ; sans module, tout est « non certifié »", async () => {
    const r = await avecSession();
    const vus: string[] = [];
    const module: ModuleFiscal = {
      nom: "essai",
      async signerTicket(t): Promise<Certification> { vus.push(`ticket ${t.numero}`); return { certifie: true, module: "essai", signature: `SIG-${t.numero}`, avertissement: null }; },
      async cloturerJournee(z): Promise<Certification> { vus.push(`z ${z.numero}`); return { certifie: true, module: "essai", signature: `Z-${z.numero}`, avertissement: null }; },
    };
    const certifiee = new Caisse(f.socle.base, f.socle.evenements, f.commandes, f.addition, module);
    const v = await certifiee.comptoir(r.ctx, r.e, { lignes: [{ platId: r.boisson }], paiements: [{ moyen: "carte", montant: 400 }] });
    expect(v.ticket!.certification).toEqual({ certifie: true, module: "essai", signature: "SIG-1", avertissement: null });
    expect(sans(v.ticket!.texte)).not.toContain("NON CERTIFIÉ");
    await certifiee.fermerSession(r.ctx, r.e, undefined, { compte: 5000 });
    expect((await certifiee.cloturerJournee(r.ctx, r.e)).certification.signature).toBe("Z-1");
    expect(vus).toEqual(["ticket 1", "z 1"]);
    // la caisse du serveur n'a aucun module : elle le dit partout
    const s = await avecSession();
    const w = await f.caisse.comptoir(s.ctx, s.e, { lignes: [{ platId: s.boisson }], paiements: [{ moyen: "carte", montant: 400 }] });
    expect(w.ticket!.certification).toMatchObject({ certifie: false, module: "aucun", signature: null });
    expect(w.ticket!.certification.avertissement).toContain("n'est pas certifiée");
    expect(w.conformite.avertissement).toContain("n'est pas certifiée");
    expect((await f.caisse.exporter(s.ctx, s.e)).conformite.certifie).toBe(false);
  });
  it("un module qui échoue annule tout l'encaissement", async () => {
    const r = await avecSession(), c = await r.table(0);
    const casse = new Caisse(f.socle.base, f.socle.evenements, f.commandes, f.addition, { nom: "casse", signerTicket: async () => { throw new Refus(409, "boite-noire-absente", "La boîte noire ne répond pas."); }, cloturerJournee: async () => { throw new Error("non"); } });
    expect((await refus(casse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3000 }] }))).code).toBe("boite-noire-absente");
    expect((await f.commandes.commande(r.ctx, r.e, c)).addition.paye).toBe(0);
    expect((await f.caisse.encaisser(r.ctx, r.e, c, { paiements: [{ moyen: "carte", montant: 3000 }] })).ticket.numero).toBe(1);
  });
});
