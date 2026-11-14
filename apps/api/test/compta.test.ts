/** La Comptabilité (A37), contre une vraie base : le journal retombe sur les Chiffres, les écritures sont équilibrées, un mois clôturé ne bouge plus. */
import "reflect-metadata";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ajouterJours, momentLocal } from "../src/apps/gestion/periode.js";
import { reservations } from "../src/apps/accueil/schema.js";
import { lesComptes, comptesParDefaut } from "../src/apps/compta/comptes.js";
import { assembler, ecritures, enFec, type Journal, moisDe, periodeDuMois, totaux } from "../src/apps/compta/journal.calcul.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
const ID = (x: unknown) => x as string;
/** Un restaurant neuf (France par défaut) avec deux familles de produits, trois tables et la Comptabilité. */
async function restaurant(pays = "FR") {
  const r = await f.socle.comptes.inscrire({ compte: "Chez Marcel", etablissement: { nom: "Chez Marcel", pays }, gerant: { nom: "Inès", email: `compta${++n}-${Date.now()}@exemple.fr`, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["comptabilite", "addition", "plan-de-salle", "chiffres"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  await f.socle.comptes.regler(ctx, e, { numeroEntreprise: "FR 12 123 456 789" });
  const plats = await f.carte.creerCategorie(ctx, e, "Plats"), boissons = await f.carte.creerCategorie(ctx, e, "Boissons");
  const p = { plat: await f.carte.creerPlat(ctx, e, { nom: "Blanquette de veau", prixSurPlace: 1700, categorieId: plats }), vin: await f.carte.creerPlat(ctx, e, { nom: "Côtes-du-rhône", prixSurPlace: 650, familleTva: "alcool", categorieId: boissons }) };
  const tables = [await f.plan.creerTable(ctx, e, { nom: "1" }), await f.plan.creerTable(ctx, e, { nom: "2" }), await f.plan.creerTable(ctx, e, { nom: "3" })];
  /** Une table : un plat et deux verres, 30,00 € ; réglée par ce moyen, avec ce pourboire, ou laissée sans règlement. */
  const table = async (i: number, regle?: { moyen: string; pourboire?: number }) => {
    const c = await f.plan.ouvrir(ctx, e, tables[i]!.id, 2);
    await f.commandes.ajouter(ctx, e, c, { platId: p.plat });
    await f.commandes.ajouter(ctx, e, c, { platId: p.vin, quantite: 2 });
    await f.commandes.envoyer(ctx, e, c);
    if (regle) await f.addition.encaisser(ctx, e, c, { montant: 3000, ...regle });
    return c;
  };
  const date = (c: string, jour: string) => f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET ouverte_le = ${`${jour}T10:00:00Z`}::timestamptz WHERE id = ${c}::uuid`));
  return { ...r, ctx, e, table, date, aujourdhui: momentLocal(new Date(), "Europe/Paris").date };
}
type R = Awaited<ReturnType<typeof restaurant>>;
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.fr`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
/** Le mois précédent, et un jour de ce mois. */
const moisPasse = (r: R) => { const mois = ajouterJours(`${r.aujourdhui.slice(0, 7)}-01`, -1).slice(0, 7); return { mois, jour: `${mois}-15` }; };
beforeAll(() => { f = creerFeedy(URL_APP); });
afterAll(() => f.socle.base.fermer());

describe("le journal des ventes", () => {
  it("retombe au centime sur les Chiffres : jours, taux, moyens de paiement, pourboires (A37-F1, F6)", async () => {
    const r = await restaurant();
    await r.table(0, { moyen: "carte", pourboire: 300 }); await r.table(1, { moyen: "especes" }); await r.table(2);
    const j = await f.compta.journal(r.ctx, r.e, {}), c = (await f.chiffres.voir(r.ctx, r.e, {})).chiffres;
    expect(j.totaux.total).toEqual(c.resume.total);
    expect(j.totaux.parJour.map((x) => [x.jour, x.ttc, x.tva, x.ht])).toEqual(c.parJour.map((x) => [x.jour, x.ttc, x.tva, x.ht]));
    expect(j.totaux.parTaux).toEqual(c.parTaux.map((x) => ({ taux: x.taux, ttc: x.ttc, tva: x.tva, ht: x.ht })));
    expect(j.totaux.parMoyen.map((x) => [x.moyen, x.nombre, x.montant, x.pourboires])).toEqual(c.parMoyen.map((x) => [x.moyen, x.nombre, x.montant, x.pourboires]).sort((a, b) => Number(b[2]) - Number(a[2]) || String(a[0]).localeCompare(String(b[0]))));
    expect(j.totaux.total.ttc).toBe(9000); // trois tables à 30,00 €
    expect(j.totaux.parTaux.map((x) => x.taux)).toEqual([100, 200]); // plat à 10 %, vin à 20 % en France
    expect(j.ventes.map((v) => [v.categorie, v.taux, v.ttc]).sort()).toEqual([["Boissons", 200, 3900], ["Plats", 100, 5100]]);
    expect(j.mention).toContain("à valider par votre comptable");
  });
  it("garde les pourboires à part des ventes, et rapproche les encaissements : ventes = encaissé + reste à encaisser (A37-F3, F7)", async () => {
    const r = await restaurant();
    await r.table(0, { moyen: "carte", pourboire: 300 }); await r.table(1);
    const j = await f.compta.journal(r.ctx, r.e, {});
    expect(j.totaux.total.ttc).toBe(6000);
    expect(j.totaux.pourboires).toBe(300);
    expect(j.totaux.rapprochement).toEqual({ ventes: 6000, encaisse: 3000, resteAEncaisser: 3000, ecart: 0 });
    expect(j.pourboires).toHaveLength(1);
    const es = (await f.compta.ecritures(r.ctx, r.e, {})).ecritures;
    expect(es.map((x) => x.journal).sort()).toEqual(["OD", "VE"]); // les pourboires ont leur propre écriture
    expect(es.find((x) => x.journal === "VE")!.lignes.some((l) => l.libelle.includes("Pourboires"))).toBe(false);
  });
  it("écrit des écritures équilibrées, avec le reste à encaisser en compte d'attente", async () => {
    const r = await restaurant();
    await r.table(0, { moyen: "especes", pourboire: 200 }); await r.table(1, { moyen: "carte" }); await r.table(2);
    for (const e of (await f.compta.ecritures(r.ctx, r.e, {})).ecritures) expect(e.lignes.reduce((a, l) => a + l.debit, 0)).toBe(e.lignes.reduce((a, l) => a + l.credit, 0));
    const ve = (await f.compta.ecritures(r.ctx, r.e, {})).ecritures.find((x) => x.journal === "VE")!;
    expect(ve.lignes.filter((l) => l.debit).map((l) => [l.compte.numero, l.debit]).sort()).toEqual([["471000", 3000], ["530000", 3000], ["580000", 3000]]);
    expect(ve.lignes.filter((l) => l.credit).reduce((a, l) => a + l.credit, 0)).toBe(9000);
  });
  it("suit les acomptes de réservation à part des ventes (A37-F7)", async () => {
    const r = await restaurant();
    await r.table(0, { moyen: "carte" });
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.insert(reservations).values({ compteId: r.compteId, etablissementId: r.e, nom: "Famille Roux", couverts: 6, debut: new Date(), fin: new Date(Date.now() + 7200_000),
      origine: "equipe", etat: "en-attente", garantieSorte: "acompte", garantieMontant: 5000, garantieEtat: "reglee" }));
    const j = await f.compta.journal(r.ctx, r.e, {});
    expect(j.acomptes).toMatchObject([{ nom: "Famille Roux", montant: 5000, etat: "reglee" }]);
    expect(j.totaux.total.ttc).toBe(3000); // l'acompte n'est pas une vente
    expect(j.totaux.acomptes.find((a) => a.etat === "reglee")).toEqual({ etat: "reglee", nombre: 1, montant: 5000 });
  });
});

describe("l'export", () => {
  it("écrit un CSV à point-virgule et virgule décimale, réutilisant celui des Chiffres (A37-F2)", async () => {
    const r = await restaurant();
    await r.table(0, { moyen: "carte" });
    const v = await f.compta.exporter(r.ctx, r.e, { format: "ventes" }), lignes = v.contenu.trimEnd().split("\r\n");
    expect(v.nom).toBe(`compta-ventes-${r.aujourdhui}.csv`);
    expect(lignes[0]).toBe("﻿Jour;Famille de produits;Taux de TVA;Compte;Toutes taxes comprises;TVA;Hors taxes");
    expect(lignes.slice(1).sort()).toEqual([`${r.aujourdhui};Boissons;20;707000;13,00;2,17;10,83`, `${r.aujourdhui};Plats;10;707000;17,00;1,55;15,45`]);
    const e = (await f.compta.exporter(r.ctx, r.e, { format: "ecritures" })).contenu;
    expect(e).toContain(`${r.aujourdhui};VE;VE-${r.aujourdhui};580000;Encaissements à affecter;Encaissements carte;30,00;0,00`);
    expect((await refus(f.compta.exporter(r.ctx, r.e, { format: "excel" }))).code).toBe("format-inconnu");
    expect((await refus(f.compta.exporter(r.ctx, r.e, { du: "14/11/2026" }))).code).toBe("periode-invalide");
  });
  it("écrit le FEC français : 18 colonnes séparées par des tabulations, équilibré, nom à partir du SIREN (A37-R3)", async () => {
    const r = await restaurant();
    await r.table(0, { moyen: "carte", pourboire: 300 }); await r.table(1, { moyen: "especes" });
    const x = await f.compta.exporter(r.ctx, r.e, { format: "fec" }), lignes = x.contenu.replace(/\r\n$/, "").split("\r\n").map((l) => l.split("\t"));
    expect(x.nom).toBe(`123456789FEC${r.aujourdhui.replaceAll("-", "")}.txt`);
    expect(lignes[0]).toEqual(["JournalCode", "JournalLib", "EcritureNum", "EcritureDate", "CompteNum", "CompteLib", "CompAuxNum", "CompAuxLib", "PieceRef", "PieceDate", "EcritureLib", "Debit", "Credit", "EcritureLet", "DateLet", "ValidDate", "Montantdevise", "Idevise"]);
    for (const l of lignes) expect(l).toHaveLength(18);
    const num = (s: string) => Number(s.replace(",", "."));
    expect(lignes.slice(1).reduce((a, l) => a + num(l[11]!), 0)).toBeCloseTo(lignes.slice(1).reduce((a, l) => a + num(l[12]!), 0), 2);
    expect(lignes[1]![3]).toBe(r.aujourdhui.replaceAll("-", ""));
    expect(lignes[1]![15]).toBe(""); // pas de date de validation tant que le mois n'est pas clôturé
    expect(new Set(lignes.slice(1).map((l) => l[2])).size).toBe(2); // une écriture de ventes et une écriture de pourboires
  });
  it("refuse le FEC pour un établissement belge, en disant quoi faire", async () => {
    const r = await restaurant("BE");
    expect(await refus(f.compta.exporter(r.ctx, r.e, { format: "fec" }))).toMatchObject({ code: "fec-france-seulement", statut: 409 });
    await r.table(0, { moyen: "carte" });
    expect((await f.compta.exporter(r.ctx, r.e, { format: "ecritures" })).contenu).toContain(";700000;Ventes;"); // plan belge par défaut
  });
});

describe("les comptes réglables (A37-F5)", () => {
  it("se règlent par famille de produits et par taux, du plus précis au plus général, et reviennent au défaut quand on les retire", async () => {
    const r = await restaurant();
    await r.table(0, { moyen: "carte" });
    const compte = async (categorie: string) => (await f.compta.journal(r.ctx, r.e, {})).ventes.find((v) => v.categorie === categorie)!.compte.numero;
    expect(await compte("Boissons")).toBe("707000");
    await f.compta.regler(r.ctx, r.e, { cle: "vente:Boissons", numero: "707200", libelle: "Ventes de boissons" });
    await f.compta.regler(r.ctx, r.e, { cle: "vente:Boissons:200", numero: "707250", libelle: "Boissons alcoolisées" });
    await f.compta.regler(r.ctx, r.e, { cle: "tva", numero: "445712", libelle: "TVA collectée 20 %" });
    expect(await compte("Boissons")).toBe("707250");
    expect(await compte("Plats")).toBe("707000");
    expect((await f.compta.journal(r.ctx, r.e, {})).ventes[0]!.compteTva.numero).toBe("445712");
    expect((await f.compta.comptes(r.ctx, r.e)).regles.map((x) => x.cle)).toEqual(["tva", "vente:Boissons", "vente:Boissons:200"]);
    await f.compta.retirer(r.ctx, r.e, "vente:Boissons:200");
    expect(await compte("Boissons")).toBe("707200");
    expect((await refus(f.compta.regler(r.ctx, r.e, { cle: "vente:Boissons", numero: "7O7", libelle: "x" }))).code).toBe("numero-invalide");
    expect((await refus(f.compta.regler(r.ctx, r.e, { cle: "banque", numero: "512000", libelle: "x" }))).code).toBe("compte-inconnu");
    expect((await refus(f.compta.regler(r.ctx, r.e, { cle: "vente", numero: "707000", libelle: " " }))).code).toBe("libelle-manquant");
  });
  it("propose des comptes par défaut prudents, avec la mention, sans base de données", () => {
    expect(comptesParDefaut("FR").map((c) => c.cle)).toEqual(["vente", "tva", "paiement:especes", "paiement", "pourboire", "attente"]);
    expect(lesComptes("FR").paiement("carte").numero).toBe("580000");
    expect(lesComptes("FR").paiement("especes").numero).toBe("530000");
    expect(lesComptes("BE").vente("Plats", 120).numero).toBe("700000");
    expect(lesComptes("FR", new Map([["paiement", { numero: "511200", libelle: "Cartes à encaisser" }]])).paiement("carte").numero).toBe("511200");
  });
});

describe("la clôture mensuelle (A37-F8, règle A37-R2)", () => {
  it("fige le mois : plus de recalcul, même si une addition ou un compte change ensuite", async () => {
    const r = await restaurant(), { mois, jour } = moisPasse(r);
    const c = await r.table(0, { moyen: "carte", pourboire: 300 });
    await r.date(c, jour);
    const avant = await f.compta.journal(r.ctx, r.e, { mois });
    expect(avant.totaux.total.ttc).toBe(3000);
    expect((await refus(f.compta.cloturer(r.ctx, r.e, r.aujourdhui.slice(0, 7)))).code).toBe("mois-non-termine");
    expect((await refus(f.compta.cloturer(r.ctx, r.e, "novembre"))).code).toBe("mois-invalide");
    const cl = await f.compta.cloturer(r.ctx, r.e, mois);
    expect(cl).toMatchObject({ mois, totaux: { total: { ttc: 3000 } } });
    expect(cl.empreinte).toMatch(/^[0-9a-f]{64}$/);
    expect((await refus(f.compta.cloturer(r.ctx, r.e, mois))).code).toBe("deja-cloture");
    // une autre addition datée de ce mois, un compte changé : le mois figé ne bouge pas
    await r.date(await r.table(1, { moyen: "especes" }), jour);
    await f.compta.regler(r.ctx, r.e, { cle: "vente", numero: "706000", libelle: "Prestations" });
    const apres = await f.compta.journal(r.ctx, r.e, { mois });
    expect(apres).toEqual({ ...avant, clos: [mois] });
    expect(apres.ventes.every((v) => v.compte.numero === "707000")).toBe(true);
    const x = await f.compta.exporter(r.ctx, r.e, { mois, format: "fec" });
    expect(x.contenu).toContain(`\t${r.aujourdhui.slice(0, 4)}`); // la date de clôture sert de date de validation
    expect(x.contenu.split("\r\n")[1]!.split("\t")[15]).toMatch(/^\d{8}$/);
    // ce qui a bougé depuis se voit, sans toucher au mois figé
    expect(await f.compta.controler(r.ctx, r.e, mois)).toMatchObject({ identique: false, fige: { ttc: 3000 }, aujourdhui: { ttc: 6000 } });
    expect((await refus(f.compta.controler(r.ctx, r.e, "2001-01"))).code).toBe("mois-non-cloture");
    expect((await f.compta.clotures(r.ctx, r.e)).map((x) => [x.mois, x.totaux.total.ttc])).toEqual([[mois, 3000]]);
    // le mois courant, lui, reste vivant
    await r.table(2, { moyen: "carte" });
    expect((await f.compta.journal(r.ctx, r.e, { du: `${mois}-01`, au: r.aujourdhui })).totaux.total.ttc).toBe(6000); // 3000 figés + 3000 du jour
  });
  it("ne se modifie ni ne s'efface, même par le serveur", async () => {
    const r = await restaurant(), { mois, jour } = moisPasse(r);
    await r.date(await r.table(0, { moyen: "carte" }), jour);
    await f.compta.cloturer(r.ctx, r.e, mois);
    for (const requete of [sql`UPDATE compta_clotures SET donnees = '{}'::jsonb`, sql`DELETE FROM compta_clotures`])
      expect(await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(requete)).then(() => "accepté", codePg)).toBe("42501");
  });
  it("assemble un mois figé et un mois vivant sans les mélanger", () => {
    const base = { monnaie: "EUR", pays: "FR", paiements: [], pourboires: [], attentes: [], acomptes: [] };
    const compte = { numero: "707000", libelle: "Ventes" };
    const ligne = (jour: string, ttc: number) => ({ jour, categorie: "Plats", taux: 100, ttc, tva: 0, ht: ttc, compte, compteTva: compte });
    const fige: Journal = { ...base, periode: periodeDuMois("2026-10"), ventes: [ligne("2026-10-05", 1000)] };
    const vivant: Journal = { ...base, periode: { du: "2026-10-01", au: "2026-11-10" }, ventes: [ligne("2026-10-05", 9999), ligne("2026-11-02", 500)] }; // le vivant a dérivé en octobre : on l'ignore
    const a = assembler(vivant, [fige], { du: "2026-10-01", au: "2026-11-10" });
    expect(a.ventes.map((v) => [v.jour, v.ttc])).toEqual([["2026-10-05", 1000], ["2026-11-02", 500]]);
    expect(moisDe({ du: "2026-11-20", au: "2027-02-03" })).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(periodeDuMois("2028-02")).toEqual({ du: "2028-02-01", au: "2028-02-29" });
  });
});

describe("l'accès du comptable (A37-F4, F9)", () => {
  it("le comptable lit le journal et exporte, par défaut ; il ne règle ni ne clôture ; les autres rôles n'ont rien", async () => {
    const r = await restaurant(), comptable = await membre(r, "comptable"), serveur = await membre(r, "serveur"), { mois, jour } = moisPasse(r);
    await r.date(await r.table(0, { moyen: "carte" }), jour);
    expect(comptable.droits.has("comptabilite.voir")).toBe(true);
    expect((await f.compta.journal(comptable, r.e, { mois })).totaux.total.ttc).toBe(3000);
    expect((await f.compta.exporter(comptable, r.e, { mois, format: "fec" })).nom).toMatch(/FEC/);
    await f.compta.comptes(comptable, r.e); await f.compta.clotures(comptable, r.e);
    expect(await refus(f.compta.regler(comptable, r.e, { cle: "vente", numero: "707000", libelle: "Ventes" }))).toMatchObject({ statut: 403, detail: { droit: "comptabilite.regler" } });
    expect(await refus(f.compta.cloturer(comptable, r.e, mois))).toMatchObject({ statut: 403, detail: { droit: "comptabilite.cloturer" } });
    expect((await refus(f.compta.retirer(comptable, r.e, "vente"))).statut).toBe(403);
    expect((await refus(f.compta.journal(serveur, r.e, {}))).statut).toBe(403);
  });
  it("un autre restaurant ne voit rien, et l'app doit être activée", async () => {
    const r = await restaurant(), autre = await restaurant();
    await r.table(0, { moyen: "carte" });
    expect((await f.compta.journal(autre.ctx, autre.e, {})).totaux.total.ttc).toBe(0);
    expect((await refus(f.compta.journal(autre.ctx, ID(r.e), {}))).statut).toBe(404);
    await f.socle.apps.couper(r.ctx, r.e, "comptabilite");
    expect((await refus(f.compta.journal(r.ctx, r.e, {}))).code).toBe("app-coupee");
  });
});

describe("les écritures, sans base de données", () => {
  it("passe un montant négatif de l'autre côté et refuse une écriture déséquilibrée", () => {
    const compte = { numero: "707000", libelle: "Ventes" }, attente = { numero: "471000", libelle: "Attente" };
    const j: Journal = { periode: { du: "2026-11-14", au: "2026-11-14" }, monnaie: "EUR", pays: "FR", pourboires: [], acomptes: [],
      ventes: [{ jour: "2026-11-14", categorie: "Plats", taux: 100, ttc: 1100, tva: 100, ht: 1000, compte, compteTva: { numero: "445710", libelle: "TVA" } }],
      paiements: [{ jour: "2026-11-14", moyen: "carte", nombre: 1, montant: 1200, compte: { numero: "580000", libelle: "Encaissements" } }], attentes: [{ jour: "2026-11-14", montant: -100, compte: attente }] };
    const [e] = ecritures(j);
    expect(e!.lignes.map((l) => [l.compte.numero, l.debit, l.credit])).toEqual([["707000", 0, 1000], ["445710", 0, 100], ["580000", 1200, 0], ["471000", 0, 100]]);
    expect(totaux(j).rapprochement).toEqual({ ventes: 1100, encaisse: 1200, resteAEncaisser: -100, ecart: 0 });
    expect(() => ecritures({ ...j, attentes: [] })).toThrow("n'est pas équilibrée");
    expect(enFec([e!], () => null).split("\r\n")[1]!.split("\t")).toHaveLength(18);
  });
});
