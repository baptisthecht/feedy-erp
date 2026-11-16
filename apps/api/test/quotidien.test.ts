/** Prévisions (A41), Mise en place (A21), Hygiène (A22), Anti-gaspillage (A45) et Dépenses (A39), contre une vraie base. Un restaurant neuf par test. */
import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { instant } from "../src/apps/equipe/temps.js";
import { ajouterJours, jourDeLaSemaine, momentLocal } from "../src/apps/gestion/periode.js";
import { MANIFESTES } from "../src/apps/manifestes.js";
import { seuilDeRentabilite } from "../src/apps/quotidien/depenses.calcul.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
let n = 0;
const MOT_DE_PASSE = "un-mot-de-passe-long", FUSEAU = "Europe/Brussels";
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
const aujourdhui = () => momentLocal(new Date(), FUSEAU).date;
const mois = () => aujourdhui().slice(0, 7);
const TOUTES = ["previsions", "mise-en-place", "hygiene", "anti-gaspillage", "depenses", "achats", "plan-de-salle", "prise-de-commande", "chiffres", "planning"];

/** Un restaurant avec sa carte, ses recettes, ses prix d'achat et ses stocks suivis. */
async function restaurant(apps = TOUTES) {
  const email = `quotidien${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir", etablissement: { nom: "Le Comptoir", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: MOT_DE_PASSE } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["carte", "fiches-techniques", ...apps]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  const ing = (nom: string) => f.carte.creerIngredient(ctx, e, { nom });
  const i = { boeuf: await ing("Bœuf"), oeuf: await ing("Œuf"), veau: await ing("Veau"), sel: await ing("Sel") };
  const p = {
    tartare: await f.carte.creerPlat(ctx, e, { nom: "Tartare", prixSurPlace: 1900, poste: "froid", ingredients: [{ id: i.boeuf }, { id: i.oeuf }] }),
    blanquette: await f.carte.creerPlat(ctx, e, { nom: "Blanquette", prixSurPlace: 1700, poste: "chaud", ingredients: [{ id: i.veau }, { id: i.oeuf }] }),
  };
  const ft = f.fichesTechniques;
  await ft.reglerIngredient(ctx, e, i.boeuf, { unite: "g", prix: { centimes: 1600, pour: 1000 } });
  await ft.reglerIngredient(ctx, e, i.oeuf, { unite: "piece", prix: { centimes: 30, pour: 1 } });
  await ft.reglerIngredient(ctx, e, i.veau, { unite: "g", prix: { centimes: 2200, pour: 1000 } });
  await ft.reglerIngredient(ctx, e, i.sel, { unite: "g" }); // pas de prix d'achat
  await ft.composer(ctx, e, p.tartare, { ingredients: [{ id: i.boeuf, quantite: 150 }, { id: i.oeuf, quantite: 1 }] });
  await ft.composer(ctx, e, p.blanquette, { ingredients: [{ id: i.veau, quantite: 200 }, { id: i.oeuf, quantite: 1 }] });
  if (apps.includes("anti-gaspillage")) for (const id of [i.boeuf, i.oeuf, i.veau, i.sel]) await f.stocks.reglerSuivi(ctx, e, id, { suivi: true });
  return { ...r, email, ctx, e, i, p };
}
type R = Awaited<ReturnType<typeof restaurant>>;
async function membre(r: R, role: string, nom = "Karim"): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom, email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
/** Une vente passée, écrite directement avec sa date : les ventes d'hier ne se prennent pas en cuisine aujourd'hui. */
async function vendre(r: R, jour: string, couverts: number, lignes: { platId: string; nom: string; prix: number; quantite: number }[]) {
  const debut = instant(jour, "12:30", FUSEAU), fin = new Date(debut.getTime() + 3_600_000);
  await f.socle.base.pourCompte(r.compteId, async (tx) => {
    const c = await tx.execute(sql`INSERT INTO commandes (compte_id, etablissement_id, canal, couverts, numero, ouverte_le, fermee_le)
      VALUES (${r.compteId}::uuid, ${r.e}::uuid, 'comptoir', ${couverts}, ${++n}, ${debut.toISOString()}::timestamptz, ${fin.toISOString()}::timestamptz) RETURNING id`);
    const id = (c.rows[0] as { id: string }).id;
    for (const l of lignes) await tx.execute(sql`INSERT INTO commande_lignes (compte_id, commande_id, plat_id, nom, prix_unitaire, famille_tva, taux_tva, quantite, etat, envoyee_le)
      VALUES (${r.compteId}::uuid, ${id}::uuid, ${l.platId}::uuid, ${l.nom}, ${l.prix}, 'plat', 120, ${l.quantite}, 'servie', ${debut.toISOString()}::timestamptz)`);
  });
}
const TARTARE = (r: R, quantite: number) => ({ platId: r.p.tartare, nom: "Tartare", prix: 1900, quantite }), BLANQUETTE = (r: R, quantite: number) => ({ platId: r.p.blanquette, nom: "Blanquette", prix: 1700, quantite });
/** Douze semaines de ventes, sauf le lundi : le samedi 80 couverts, les autres jours 40. */
async function troisMois(r: R) {
  for (let k = 1; k <= 84; k++) {
    const jour = ajouterJours(aujourdhui(), -k), s = jourDeLaSemaine(jour);
    if (s !== 1) await vendre(r, jour, s === 6 ? 80 : 40, [TARTARE(r, 10), BLANQUETTE(r, 5)]);
  }
}
/** Une réservation : une confirmée tient une table. */
async function reserver(r: R, jour: string, couverts: number, etat: "confirmee" | "annulee" = "confirmee") {
  const table = await f.plan.creerTable(r.ctx, r.e, { nom: `R${++n}` });
  await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`INSERT INTO resa_reservations (compte_id, etablissement_id, table_id, nom, couverts, debut, fin, origine, etat)
    VALUES (${r.compteId}::uuid, ${r.e}::uuid, ${table.id}::uuid, 'Groupe', ${couverts}, ${instant(jour, "19:00", FUSEAU).toISOString()}::timestamptz, ${instant(jour, "22:00", FUSEAU).toISOString()}::timestamptz, 'equipe', ${etat})`));
}
const sql_ = <T = Record<string, unknown>>(r: R, requete: ReturnType<typeof sql>) => f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(requete)).then((x) => x.rows as T[]);
const evenementsDe = async (r: R, type: string) => (await sql_<{ donnees: Record<string, unknown> }>(r, sql`SELECT donnees FROM evenements WHERE type = ${type} ORDER BY id`)).map((x) => x.donnees);

beforeAll(() => { f = creerFeedy(URL_APP); });
afterAll(() => f.socle.base.fermer());

describe("les cinq apps", () => {
  it("sont déclarées en phase 3 avec leur numéro, et ne dépendent que d'apps qui existent", () => {
    const connues = new Set(MANIFESTES.map((m) => m.cle));
    const quotidien = MANIFESTES.filter((m) => ["mise-en-place", "hygiene", "anti-gaspillage", "depenses", "previsions"].includes(m.cle));
    expect(quotidien.map((m) => [m.cle, m.numero, m.phase]).sort()).toEqual([["anti-gaspillage", "A45", 3], ["depenses", "A39", 3], ["hygiene", "A22", 3], ["mise-en-place", "A21", 3], ["previsions", "A41", 3]]);
    for (const m of quotidien) for (const b of m.besoinDe) expect(connues.has(b), `${m.cle} : ${b}`).toBe(true);
  });
});

describe("prévisions (A41)", () => {
  it("dit qu'il n'y a pas de prévision tant que l'historique est insuffisant (A41-R1)", async () => {
    const r = await restaurant();
    const p = await f.previsions.semaine(r.ctx, r.e);
    expect(p.jours).toHaveLength(7);
    expect(p.jours.every((j) => !j.prevu && j.raison === "historique-insuffisant")).toBe(true);
    expect(p.jours[0]).toMatchObject({ jour: aujourdhui() });
    expect(p.meteo).toMatchObject({ branchee: false });
    expect(p.joursFeries).toMatchObject({ pays: "BE", connu: true });
    expect(p.joursFeries.avertissement).toContain("à vérifier");
  });
  it("prévoit les sept jours après trois mois, tient compte des réservations et des événements, et se compare à la réalité (A41-C1, F4, F6)", async () => {
    const r = await restaurant();
    await troisMois(r);
    const p = await f.previsions.semaine(r.ctx, r.e);
    expect(p.jours.map((j) => j.jour)).toEqual(Array.from({ length: 7 }, (_, k) => ajouterJours(aujourdhui(), k)));
    for (const j of p.jours) {
      const s = jourDeLaSemaine(j.jour);
      if (s === 1) expect(j).toMatchObject({ prevu: false, raison: "ferme-habituellement" });
      else expect(j).toMatchObject({ prevu: true, couverts: { bas: s === 6 ? 80 : 40, prevu: s === 6 ? 80 : 40, haut: s === 6 ? 80 : 40 } });
    }
    const demain = p.jours.find((j) => j.prevu && j.jour > aujourdhui())!, autre = p.jours.find((j) => j.prevu && j.jour > demain.jour)!;
    if (!demain.prevu || !autre.prevu) throw new Error("des prévisions étaient attendues");
    // un événement local, choisi à la main
    const ev = await f.previsions.ajouterEvenement(r.ctx, r.e, { jour: demain.jour, nom: "Marché de Noël", effet: 50 });
    expect(await f.previsions.evenementsLocaux(r.ctx, r.e)).toMatchObject([{ jour: demain.jour, nom: "Marché de Noël", effet: 50 }]);
    // une grosse réservation sur un autre jour
    await reserver(r, autre.jour, 200);
    await reserver(r, autre.jour, 500, "annulee");
    const q = await f.previsions.semaine(r.ctx, r.e);
    const avecEvenement = q.jours.find((j) => j.jour === demain.jour)!, avecReservation = q.jours.find((j) => j.jour === autre.jour)!;
    if (!avecEvenement.prevu || !avecReservation.prevu) throw new Error("des prévisions étaient attendues");
    expect(avecEvenement.couverts.prevu).toBe(Math.round(demain.couverts.prevu * 1.5));
    expect(avecEvenement.raisons.join(" ")).toContain("Marché de Noël : +50 %");
    expect(avecReservation.couverts).toEqual({ bas: 200, prevu: 200, haut: 200 }); // l'annulée ne compte pas
    await f.previsions.supprimerEvenement(r.ctx, r.e, ev.id);
    expect(await f.previsions.evenementsLocaux(r.ctx, r.e)).toEqual([]);
    expect((await refus(f.previsions.supprimerEvenement(r.ctx, r.e, ev.id))).code).toBe("introuvable");

    // la comparaison : on rejoue la prévision d'il y a trois jours, puis on la met face aux ventes
    await f.previsions.semaine(r.ctx, r.e, new Date(Date.now() - 3 * 86_400_000));
    const c = await f.previsions.comparaison(r.ctx, r.e);
    expect(c.comparaisons.length).toBeGreaterThanOrEqual(1);
    expect(c.bilan).toMatchObject({ jours: c.comparaisons.length, dansLaFourchette: c.comparaisons.length, erreurMoyennePourcent: 0 });
    expect(c.comparaisons.every((x) => x.couverts.ecart === 0 && x.couverts.reel === x.couverts.prevu)).toBe(true);
    expect(c.sansPrevision.length + c.comparaisons.length).toBe(14);
  });
  it("refuse un événement mal écrit, et les droits comptent", async () => {
    const r = await restaurant();
    expect((await refus(f.previsions.ajouterEvenement(r.ctx, r.e, { jour: "demain", nom: "Match", effet: 10 }))).code).toBe("date-invalide");
    expect((await refus(f.previsions.ajouterEvenement(r.ctx, r.e, { jour: "2026-12-01", nom: " ", effet: 10 }))).code).toBe("nom-manquant");
    expect((await refus(f.previsions.ajouterEvenement(r.ctx, r.e, { jour: "2026-12-01", nom: "Match", effet: 1000 }))).code).toBe("effet-invalide");
    const serveur = await membre(r, "serveur");
    expect((await refus(f.previsions.semaine(serveur, r.e))).code).toBe("droit-manquant");
    const autre = await restaurant(["plan-de-salle"]);
    expect((await refus(f.previsions.semaine(autre.ctx, autre.e))).code).toBe("app-coupee");
  });
  it("laisse la prise pour brancher la météo", async () => {
    const r = await restaurant();
    await troisMois(r);
    f.previsions.brancherAjustements(async (_e, jours) => new Map(jours.map((j) => [j, [{ source: "meteo", libelle: "Pluie", effet: -10 }]])));
    try {
      const j = (await f.previsions.semaine(r.ctx, r.e)).jours.find((x) => x.prevu)!;
      if (!j.prevu) throw new Error("une prévision était attendue");
      expect(j.raisons.join(" ")).toContain("Pluie : -10 %");
    } finally { f.previsions.brancherAjustements(null); }
  });
});

describe("mise en place (A21)", () => {
  /** Huit semaines de ventes les mêmes jours que ce soir : 20 couverts, dix tartares et cinq blanquettes. */
  async function memesJours(r: R, semaines = 8) {
    for (let k = 1; k <= semaines; k++) await vendre(r, ajouterJours(aujourdhui(), -7 * k), 20, [TARTARE(r, 10), BLANQUETTE(r, 5)]);
  }
  const ligne = (l: Awaited<ReturnType<typeof f.miseEnPlace.liste>>, produit: string) => l.postes.flatMap((p) => p.lignes).find((x) => x.produit === produit)!;

  it("calcule la liste par poste d'après les fiches, les prévisions et les ventes des mêmes jours (A21-F1, F4, F5, R1)", async () => {
    const r = await restaurant();
    await memesJours(r);
    const l = await f.miseEnPlace.liste(r.ctx, r.e);
    expect(l).toMatchObject({ jour: aujourdhui(), couverts: 20, source: "previsions", message: null });
    // 20 couverts : dix tartares et cinq blanquettes
    expect(l.postes.map((p) => [p.poste, p.lignes.map((x) => [x.produit, x.aPreparer, x.unite])])).toEqual([
      ["chaud", [["Veau", 1000, "g"]]],
      ["froid", [["Bœuf", 1500, "g"], ["Œuf", 15, "piece"]]], // l'œuf va au poste qui en consomme le plus
    ]);
    expect(ligne(l, "Bœuf").aPreparerLisible).toBe("1,5 kg");
    expect(l.avancement).toEqual({ faites: 0, total: 3 });
    // la même liste, sans la refaire
    expect((await f.miseEnPlace.liste(r.ctx, r.e)).postes).toEqual(l.postes);
    expect((await evenementsDe(r, "mise-en-place.liste.prete"))).toHaveLength(1);
  });
  it("part des ventes des mêmes jours quand il n'y a pas assez d'historique pour une prévision, et des réservations au minimum", async () => {
    const r = await restaurant();
    await memesJours(r, 2);
    const l = await f.miseEnPlace.liste(r.ctx, r.e);
    expect(l).toMatchObject({ couverts: 20, source: "ventes" });
    expect(ligne(l, "Bœuf").aPreparer).toBe(1500);
    await reserver(r, aujourdhui(), 40);
    const m = await f.miseEnPlace.recalculer(r.ctx, r.e);
    expect(m).toMatchObject({ couverts: 40, source: "ventes" });
    expect(ligne(m, "Bœuf").aPreparer).toBe(3000);
  });
  it("le dit quand il n'y a rien pour calculer", async () => {
    const r = await restaurant();
    const l = await f.miseEnPlace.liste(r.ctx, r.e);
    expect(l).toMatchObject({ couverts: null, source: "aucune", postes: [], avancement: { faites: 0, total: 0 } });
    expect(l.message).toContain("rien à calculer");
  });
  it("déduit ce qui reste de la veille tant que ça se conserve (A21-F6)", async () => {
    const r = await restaurant();
    await memesJours(r);
    const hier = ajouterJours(aujourdhui(), -1), ancien = ajouterJours(aujourdhui(), -5);
    await f.miseEnPlace.noterReste(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 400, jour: hier });
    await f.miseEnPlace.noterReste(r.ctx, r.e, { ingredientId: r.i.veau, quantite: 900, jour: ancien }); // trop vieux : 48 heures de conservation
    await f.miseEnPlace.noterReste(r.ctx, r.e, { ingredientId: r.i.oeuf, quantite: 99, jour: hier }); // plus que le besoin : on ne descend pas sous zéro
    const l = await f.miseEnPlace.recalculer(r.ctx, r.e);
    expect(ligne(l, "Bœuf")).toMatchObject({ besoin: 1500, reste: 400, aPreparer: 1100 });
    expect(ligne(l, "Veau")).toMatchObject({ besoin: 1000, reste: 0, aPreparer: 1000 });
    expect(ligne(l, "Œuf")).toMatchObject({ besoin: 15, reste: 15, aPreparer: 0 });
    // une durée de conservation plus longue pour le veau : le reste de l'avant-veille compte
    await f.miseEnPlace.reglerPreparation(r.ctx, r.e, r.i.veau, { conservationHeures: 24 * 7 });
    expect(ligne(await f.miseEnPlace.recalculer(r.ctx, r.e), "Veau")).toMatchObject({ reste: 900, aPreparer: 100 });
    expect((await refus(f.miseEnPlace.noterReste(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: -1 }))).code).toBe("quantite-invalide");
    expect((await refus(f.miseEnPlace.noterReste(r.ctx, r.e, { ingredientId: "00000000-0000-4000-8000-000000000000", quantite: 1 }))).code).toBe("introuvable");
  });
  it("coche ce qui est fait, qui et quand, répartit par personne, et ne touche pas à ce qui est fait en recalculant (A21-F2, F5)", async () => {
    const r = await restaurant();
    await memesJours(r);
    const karim = await membre(r, "cuisine", "Karim");
    const l = await f.miseEnPlace.liste(r.ctx, r.e), boeuf = ligne(l, "Bœuf");
    expect(await f.miseEnPlace.cocher(r.ctx, r.e, boeuf.id)).toEqual({ fait: true });
    await f.miseEnPlace.affecter(r.ctx, r.e, ligne(l, "Veau").id, karim.membreId);
    const apres = await f.miseEnPlace.liste(r.ctx, r.e);
    expect(ligne(apres, "Bœuf")).toMatchObject({ fait: true, faitParNom: "Inès", faitPar: r.ctx.membreId });
    expect(ligne(apres, "Bœuf").faitLe).toBeInstanceOf(Date);
    expect(apres.avancement).toEqual({ faites: 1, total: 3 });
    expect(apres.parPersonne).toMatchObject([{ membreId: karim.membreId, nom: "Karim", lignes: [ligne(l, "Veau").id] }]);
    expect(ligne(apres, "Veau")).toMatchObject({ affecteANom: "Karim" });
    // un reste noté après coup ne change pas la ligne déjà faite, mais change celle qui ne l'est pas
    await f.miseEnPlace.noterReste(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 500, jour: ajouterJours(aujourdhui(), -1) });
    await f.miseEnPlace.noterReste(r.ctx, r.e, { ingredientId: r.i.veau, quantite: 500, jour: ajouterJours(aujourdhui(), -1) });
    const m = await f.miseEnPlace.recalculer(r.ctx, r.e);
    expect(ligne(m, "Bœuf")).toMatchObject({ fait: true, aPreparer: 1500 });
    expect(ligne(m, "Veau")).toMatchObject({ fait: false, aPreparer: 500, affecteANom: "Karim" });
    await f.miseEnPlace.cocher(r.ctx, r.e, boeuf.id, false);
    expect(ligne(await f.miseEnPlace.liste(r.ctx, r.e), "Bœuf")).toMatchObject({ fait: false, faitLe: null, faitParNom: null });
    await f.miseEnPlace.affecter(r.ctx, r.e, ligne(l, "Veau").id, null);
    expect((await f.miseEnPlace.liste(r.ctx, r.e)).parPersonne).toEqual([]);
    expect((await refus(f.miseEnPlace.cocher(r.ctx, r.e, "00000000-0000-4000-8000-000000000000"))).code).toBe("introuvable");
    expect(await evenementsDe(r, "mise-en-place.ligne.faite")).toHaveLength(1);
  });
  it("imprime des étiquettes avec une date limite d'après la durée de conservation réglée (A21-F3, A21-R2)", async () => {
    const r = await restaurant();
    await memesJours(r);
    const boeuf = ligne(await f.miseEnPlace.liste(r.ctx, r.e), "Bœuf");
    const maintenant = new Date("2026-11-14T09:30:00+01:00");
    const par48 = await f.miseEnPlace.etiqueter(r.ctx, r.e, { ligneId: boeuf.id }, maintenant);
    expect(par48).toMatchObject({ produit: "Bœuf", conservationHeures: 48, par: "Inès" });
    expect(par48.limiteLe.toISOString()).toBe(new Date("2026-11-16T09:30:00+01:00").toISOString());
    expect(par48.texte).toBe("Bœuf\nPréparé le : 14/11/2026 à 09:30\nÀ consommer avant le : 16/11/2026 à 09:30\nPréparé par : Inès");
    await f.miseEnPlace.reglerPreparation(r.ctx, r.e, r.i.boeuf, { conservationHeures: 72 });
    expect((await f.miseEnPlace.etiqueter(r.ctx, r.e, { ligneId: boeuf.id }, maintenant)).texte).toContain("À consommer avant le : 17/11/2026 à 09:30");
    await f.miseEnPlace.reglerConservationParDefaut(r.ctx, r.e, 24);
    const libre = await f.miseEnPlace.etiqueter(r.ctx, r.e, { produit: "Sauce tartare" }, maintenant);
    expect(libre).toMatchObject({ produit: "Sauce tartare", conservationHeures: 24 });
    expect(libre.texte).toContain("À consommer avant le : 15/11/2026 à 09:30");
    expect((await f.miseEnPlace.reglages(r.ctx, r.e))).toEqual({ conservationDefautHeures: 24, preparations: [{ ingredientId: r.i.boeuf, conservationHeures: 72, poste: null, exclu: false }] });
    expect((await refus(f.miseEnPlace.etiqueter(r.ctx, r.e, {}))).code).toBe("produit-manquant");
    expect((await refus(f.miseEnPlace.etiqueter(r.ctx, r.e, { produit: "X", conservationHeures: 0 }))).code).toBe("duree-invalide");
    expect((await refus(f.miseEnPlace.reglerConservationParDefaut(r.ctx, r.e, 99_999))).code).toBe("duree-invalide");
    // les étiquettes imprimées restent : on ne les modifie pas
    const code = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE mep_etiquettes SET produit = 'autre'`)).then(() => "accepté", codePg);
    expect(code).toBe("42501");
  });
  it("règle le poste et peut écarter un produit de la liste", async () => {
    const r = await restaurant();
    await memesJours(r);
    await f.miseEnPlace.reglerPreparation(r.ctx, r.e, r.i.oeuf, { poste: "Garde-manger" });
    await f.miseEnPlace.reglerPreparation(r.ctx, r.e, r.i.veau, { exclu: true });
    const l = await f.miseEnPlace.recalculer(r.ctx, r.e);
    expect(l.postes.map((p) => [p.poste, p.lignes.map((x) => x.produit)])).toEqual([["froid", ["Bœuf"]], ["Garde-manger", ["Œuf"]]]);
    expect((await refus(f.miseEnPlace.reglerPreparation(r.ctx, r.e, "00000000-0000-4000-8000-000000000000", { exclu: true }))).code).toBe("introuvable");
  });
  it("prépare la liste du matin sans action du gérant (A21-C1)", async () => {
    const r = await restaurant();
    await memesJours(r);
    expect((await sql_<{ n: string }>(r, sql`SELECT count(*) AS n FROM mep_lignes`))[0]!.n).toBe("0");
    const t = await f.miseEnPlace.tour();
    expect(t.echecs).toBe(0);
    expect(t.preparees).toBeGreaterThanOrEqual(1);
    expect((await sql_<{ n: string }>(r, sql`SELECT count(*) AS n FROM mep_lignes WHERE jour = ${aujourdhui()}::date`))[0]!.n).toBe("3");
    expect((await f.miseEnPlace.tour()).preparees).toBe(0); // déjà prête : rien à refaire
  });
  it("demande le bon droit et l'app active", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur");
    expect((await refus(f.miseEnPlace.liste(serveur, r.e))).code).toBe("droit-manquant");
    expect((await refus(f.miseEnPlace.cocher(serveur, r.e, "00000000-0000-4000-8000-000000000000"))).code).toBe("droit-manquant");
    expect((await refus(f.miseEnPlace.liste(r.ctx, r.e, "bientôt"))).code).toBe("date-invalide");
    const autre = await restaurant(["plan-de-salle"]);
    expect((await refus(f.miseEnPlace.liste(autre.ctx, autre.e))).code).toBe("app-coupee");
  });
});

describe("hygiène (A22)", () => {
  const maintenant = () => new Date();
  async function frigo(r: R, o: { nom?: string; seuilMax?: number } = {}) { return (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: o.nom ?? "Frigo bar", sorte: "frigo", seuilMax: o.seuilMax })).id; }

  it("propose les seuils du pays, à faire valider, et les règle appareil par appareil (A22-R2)", async () => {
    const r = await restaurant();
    expect(await f.hygiene.seuils(r.ctx, r.e)).toMatchObject({ pays: "BE", connu: true, frigo: { min: 0, max: 7 }, congelateur: { max: -18 }, friteuse: { max: 25 } });
    expect((await f.hygiene.seuils(r.ctx, r.e)).avertissement).toContain("à faire valider");
    const a = await frigo(r), z = (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: "Congélateur", sorte: "congelateur" })).id, h = (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: "Friteuse", sorte: "friteuse" })).id;
    expect(await f.hygiene.appareils(r.ctx, r.e)).toEqual([
      { id: z, nom: "Congélateur", sorte: "congelateur", seuilMin: -30, seuilMax: -18, heures: ["09:00", "17:00"], jours: [], actif: true },
      { id: a, nom: "Frigo bar", sorte: "frigo", seuilMin: 0, seuilMax: 7, heures: ["09:00", "17:00"], jours: [], actif: true },
      { id: h, nom: "Friteuse", sorte: "friteuse", seuilMin: null, seuilMax: 25, heures: ["09:00", "17:00"], jours: [], actif: true },
    ]);
    await f.hygiene.modifierAppareil(r.ctx, r.e, a, { seuilMax: 4, heures: ["08:00", "12:00", "20:00"], jours: [1, 2, 3, 4, 5] });
    expect((await f.hygiene.appareils(r.ctx, r.e)).find((x) => x.id === a)).toMatchObject({ seuilMax: 4, heures: ["08:00", "12:00", "20:00"], jours: [1, 2, 3, 4, 5] });
    expect((await refus(f.hygiene.creerAppareil(r.ctx, r.e, { nom: " ", sorte: "frigo" }))).code).toBe("nom-manquant");
    expect((await refus(f.hygiene.creerAppareil(r.ctx, r.e, { nom: "X", sorte: "frigo", heures: ["8h"] }))).code).toBe("plan-invalide");
    expect((await refus(f.hygiene.creerAppareil(r.ctx, r.e, { nom: "X", sorte: "frigo", seuilMin: 9, seuilMax: 4 }))).code).toBe("seuils-inverses");
    expect((await refus(f.hygiene.modifierAppareil(r.ctx, r.e, "00000000-0000-4000-8000-000000000000", { actif: false }))).code).toBe("introuvable");
    await f.hygiene.modifierAppareil(r.ctx, r.e, a, { actif: false });
    expect((await refus(f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: 3 }))).code).toBe("appareil-desactive");
  });
  it("juge le relevé d'après les seuils ; hors norme, le commentaire et l'action corrective sont obligatoires (A22-F6)", async () => {
    const r = await restaurant();
    const a = await frigo(r, { seuilMax: 4 });
    expect(await f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: 3.5 })).toMatchObject({ conforme: true, message: null });
    // hors norme sans explication : refusé, rien n'est écrit
    const sans = await refus(f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: 6.5 }));
    expect(sans.code).toBe("hors-norme-sans-action");
    expect(sans.message).toContain("Trop chaud : 6,5 °C pour un maximum de 4,0 °C.");
    expect((await refus(f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: 6.5, commentaire: "Porte restée ouverte" }))).code).toBe("hors-norme-sans-action");
    expect((await f.hygiene.historique(r.ctx, r.e)).releves).toHaveLength(1);
    // avec les deux, c'est écrit, noté au journal, et l'équipe est prévenue
    const ok = await f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: 6.5, commentaire: "Porte restée ouverte", actionCorrective: "Porte fermée, produits jetés", photo: "fichier-123" });
    expect(ok).toMatchObject({ conforme: false });
    const h = await f.hygiene.historique(r.ctx, r.e);
    expect(h.releves.map((x) => [x.libelle, x.valeur, x.conforme, x.commentaire, x.actionCorrective, x.photo, x.par])).toEqual([
      ["Frigo bar", 3.5, true, null, null, null, "Inès"], ["Frigo bar", 6.5, false, "Porte restée ouverte", "Porte fermée, produits jetés", "fichier-123", "Inès"]]);
    expect(await evenementsDe(r, "hygiene.releve.hors-norme")).toMatchObject([{ libelle: "Frigo bar", valeur: 6.5 }]);
    expect((await sql_<{ n: string }>(r, sql`SELECT count(*) AS n FROM journal WHERE action = 'hygiene.releve.hors-norme'`))[0]!.n).toBe("1");
    expect((await refus(f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: Number.NaN }))).code).toBe("mesure-invalide");
    // un congélateur trop chaud, une huile trop dégradée
    const z = (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: "Congélateur", sorte: "congelateur" })).id, friteuse = (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: "Friteuse", sorte: "friteuse" })).id;
    expect((await refus(f.hygiene.releverAppareil(r.ctx, r.e, z, { valeur: -12 }))).code).toBe("hors-norme-sans-action");
    expect(await f.hygiene.releverAppareil(r.ctx, r.e, z, { valeur: -21 })).toMatchObject({ conforme: true });
    expect((await refus(f.hygiene.releverAppareil(r.ctx, r.e, friteuse, { valeur: 28 }))).message).toContain("Changez l'huile");
    expect(await f.hygiene.releverAppareil(r.ctx, r.e, friteuse, { valeur: 28, commentaire: "Huile foncée", actionCorrective: "Huile changée", huileChangee: true })).toMatchObject({ conforme: false });
    const huile = (await f.hygiene.historique(r.ctx, r.e)).releves.find((x) => x.sorte === "huile")!;
    expect(huile).toMatchObject({ valeur: 28, donnees: { huileChangee: true } });
  });
  it("tient un plan de nettoyage, le refroidissement et la remise en température (A22-F2, F8)", async () => {
    const r = await restaurant();
    const t = (await f.hygiene.creerTache(r.ctx, r.e, { nom: "Plan de travail", zone: "Cuisine" })).id;
    expect(await f.hygiene.plan(r.ctx, r.e)).toEqual([{ id: t, nom: "Plan de travail", zone: "Cuisine", heures: ["22:00"], jours: [], actif: true }]);
    expect(await f.hygiene.nettoyer(r.ctx, r.e, t, {})).toMatchObject({ conforme: true });
    expect((await refus(f.hygiene.nettoyer(r.ctx, r.e, t, { conforme: false }))).code).toBe("hors-norme-sans-action");
    expect(await f.hygiene.nettoyer(r.ctx, r.e, t, { conforme: false, commentaire: "Produit manquant", actionCorrective: "Refait demain à l'ouverture" })).toMatchObject({ conforme: false });
    await f.hygiene.modifierTache(r.ctx, r.e, t, { actif: false });
    expect((await refus(f.hygiene.nettoyer(r.ctx, r.e, t, {}))).code).toBe("tache-desactivee");
    expect((await refus(f.hygiene.creerTache(r.ctx, r.e, { nom: "" }))).code).toBe("nom-manquant");

    const fin = new Date(Date.now() - 600_000), debut = (min: number) => new Date(fin.getTime() - min * 60_000).toISOString();
    expect(await f.hygiene.refroidir(r.ctx, r.e, { produit: "Fond de veau", tempDebut: 65, debutLe: debut(100), tempFin: 8, finLe: fin.toISOString() })).toMatchObject({ conforme: true });
    expect((await refus(f.hygiene.refroidir(r.ctx, r.e, { produit: "Fond de veau", tempDebut: 65, debutLe: debut(200), tempFin: 14, finLe: fin.toISOString() }))).message).toMatch(/14,0 °C.*200 minutes/);
    expect(await f.hygiene.refroidir(r.ctx, r.e, { produit: "Fond de veau", tempDebut: 65, debutLe: debut(200), tempFin: 14, finLe: fin.toISOString(), commentaire: "Grand volume", actionCorrective: "Jeté" })).toMatchObject({ conforme: false });
    expect(await f.hygiene.remettreEnTemperature(r.ctx, r.e, { produit: "Lasagnes", temp: 72, debutLe: debut(30), finLe: fin.toISOString() })).toMatchObject({ conforme: true });
    expect((await refus(f.hygiene.remettreEnTemperature(r.ctx, r.e, { produit: "Lasagnes", temp: 55, debutLe: debut(30), finLe: fin.toISOString() }))).code).toBe("hors-norme-sans-action");
    expect((await refus(f.hygiene.refroidir(r.ctx, r.e, { produit: " ", tempDebut: 65, debutLe: debut(100), tempFin: 8, finLe: fin.toISOString() }))).code).toBe("produit-manquant");
    expect((await refus(f.hygiene.refroidir(r.ctx, r.e, { produit: "X", tempDebut: 65, debutLe: "hier", tempFin: 8, finLe: fin.toISOString() }))).code).toBe("heure-invalide");
    const types = (await f.hygiene.historique(r.ctx, r.e)).releves.map((x) => x.sorte);
    expect(types.filter((x) => x === "refroidissement")).toHaveLength(2);
    expect(types).toContain("remise-en-temperature");
  });
  it("garde la traçabilité des produits reçus : lot, date limite, fournisseur (A22-F3)", async () => {
    const r = await restaurant();
    await f.hygiene.recevoir(r.ctx, r.e, { produit: "Crème fraîche", lot: "L-2026-441", dlc: "2026-11-20", fournisseur: "Laiterie du Val", quantite: "2 x 5 l", photo: "fichier-9" });
    await f.hygiene.recevoir(r.ctx, r.e, { produit: "Bœuf haché", lot: "B-77", dlc: "2026-11-16", fournisseur: "Boucherie Dupont", ingredientId: r.i.boeuf });
    expect((await f.hygiene.produitsRecus(r.ctx, r.e)).map((x) => [x.produit, x.lot, x.dlc, x.fournisseur, x.parNom])).toEqual([["Bœuf haché", "B-77", "2026-11-16", "Boucherie Dupont", "Inès"], ["Crème fraîche", "L-2026-441", "2026-11-20", "Laiterie du Val", "Inès"]]);
    expect((await f.hygiene.produitsRecus(r.ctx, r.e, { lot: "441" })).map((x) => x.produit)).toEqual(["Crème fraîche"]);
    expect((await f.hygiene.produitsRecus(r.ctx, r.e, { fournisseur: "dupont" })).map((x) => x.produit)).toEqual(["Bœuf haché"]);
    expect((await refus(f.hygiene.recevoir(r.ctx, r.e, { produit: "X", lot: " ", dlc: "2026-11-20", fournisseur: "Y" }))).code).toBe("lot-manquant");
    expect((await refus(f.hygiene.recevoir(r.ctx, r.e, { produit: "X", lot: "1", dlc: "demain", fournisseur: "Y" }))).code).toBe("date-invalide");
    expect((await refus(f.hygiene.recevoir(r.ctx, r.e, { produit: "X", lot: "1", dlc: "2026-11-20", fournisseur: " " }))).code).toBe("fournisseur-manquant");
  });
  it("ne modifie jamais un relevé : on ajoute une correction, datée et signée (A22-R1)", async () => {
    const r = await restaurant();
    const a = await frigo(r), karim = await membre(r, "gerant", "Karim");
    const releve = await f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: 3 });
    const reception = await f.hygiene.recevoir(r.ctx, r.e, { produit: "Crème", lot: "L1", dlc: "2026-11-20", fournisseur: "Laiterie" });
    // le rôle de l'application ne peut ni modifier ni effacer : la base le refuse
    for (const requete of [sql`UPDATE hyg_releves SET valeur = 1`, sql`DELETE FROM hyg_releves`, sql`UPDATE hyg_receptions SET lot = 'x'`, sql`DELETE FROM hyg_receptions`,
      sql`UPDATE hyg_corrections SET texte = 'x'`, sql`DELETE FROM hyg_corrections`, sql`TRUNCATE hyg_releves`]) {
      expect(await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(requete)).then(() => "accepté", codePg), String(requete)).toBe("42501");
    }
    // même un relevé hors norme sans explication est refusé par la base, pas seulement par le code
    const brut = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`INSERT INTO hyg_releves (compte_id, etablissement_id, sorte, libelle, conforme, par_nom) VALUES (${r.compteId}::uuid, ${r.e}::uuid, 'temperature', 'Frigo', false, 'Inès')`)).then(() => "accepté", codePg);
    expect(brut).toBe("23514");

    const c = await f.hygiene.corriger(karim, r.e, { cible: "releve", id: releve.id, texte: "J'avais lu 8 au lieu de 3, c'est 3,5", valeurCorrigee: 3.5 });
    expect(c).toMatchObject({ signePar: "Karim" });
    await f.hygiene.corriger(karim, r.e, { cible: "reception", id: reception.id, texte: "Lot mal recopié : L1 est L-1" });
    const h = await f.hygiene.historique(r.ctx, r.e);
    expect(h.releves[0]).toMatchObject({ valeur: 3, conforme: true, corrections: [{ texte: "J'avais lu 8 au lieu de 3, c'est 3,5", valeurCorrigee: 3.5, par: "Karim" }] }); // l'original ne bouge pas
    expect(h.releves[0]!.corrections[0]!.le).toBeInstanceOf(Date);
    expect(h.produitsRecus[0]).toMatchObject({ lot: "L1", corrections: [{ texte: "Lot mal recopié : L1 est L-1", par: "Karim" }] });
    expect((await refus(f.hygiene.corriger(karim, r.e, { cible: "releve", id: releve.id, texte: " " }))).code).toBe("texte-manquant");
    expect((await refus(f.hygiene.corriger(karim, r.e, { cible: "releve", id: "00000000-0000-4000-8000-000000000000", texte: "x" }))).code).toBe("introuvable");
    expect((await refus(f.hygiene.corriger(karim, r.e, { cible: "reception", id: releve.id, texte: "x" }))).code).toBe("introuvable"); // un relevé n'est pas un produit reçu
    // un autre restaurant ne voit rien de tout cela
    const autre = await restaurant();
    expect((await refus(f.hygiene.corriger(autre.ctx, autre.e, { cible: "releve", id: releve.id, texte: "x" }))).code).toBe("introuvable");
    expect((await f.hygiene.historique(autre.ctx, autre.e)).releves).toEqual([]);
  });
  it("rappelle ce qui est dû et en retard (A22-F5)", async () => {
    const r = await restaurant();
    const du = (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: "Frigo bar", sorte: "frigo", heures: ["00:00"] })).id;
    const tard = (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: "Frigo réserve", sorte: "frigo", heures: ["23:59"] })).id;
    const autreJour = (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: "Frigo du dimanche", sorte: "frigo", heures: ["00:00"], jours: [(jourDeLaSemaine(aujourdhui()) % 7) + 1] })).id;
    const tache = (await f.hygiene.creerTache(r.ctx, r.e, { nom: "Sol", heures: ["00:00"] })).id;
    // créés avant minuit, pour qu'on leur doive le relevé de minuit
    await sql_(r, sql`UPDATE hyg_appareils SET cree_le = now() - interval '3 days'`);
    await sql_(r, sql`UPDATE hyg_taches SET cree_le = now() - interval '3 days'`);
    const avant = await f.hygiene.rappels(r.ctx, r.e);
    const dus = [...avant.enRetard, ...avant.aFaire].map((x) => [x.type, x.id]).sort();
    expect(dus).toEqual([["appareil", du], ["nettoyage", tache]].sort());
    expect(avant.faits).toEqual([]);
    expect(avant.enRetard.concat(avant.aFaire).some((x) => x.id === tard || x.id === autreJour)).toBe(false); // 23 h 59 pas encore passé ; pas ce jour-là
    // le relevé est fait : il passe dans les faits
    await f.hygiene.releverAppareil(r.ctx, r.e, du, { valeur: 3 });
    await f.hygiene.nettoyer(r.ctx, r.e, tache, {});
    const apres = await f.hygiene.rappels(r.ctx, r.e);
    expect([...apres.enRetard, ...apres.aFaire]).toEqual([]);
    expect(apres.faits.map((x) => x.id).sort()).toEqual([du, tache].sort());
    // un retard se voit : une heure dite passée de plus d'une heure
    expect((await f.hygiene.rappels(r.ctx, r.e, instant(aujourdhui(), "23:59", FUSEAU))).enRetard.map((x) => x.id)).toEqual([]);
    const heureDite = (await f.hygiene.creerAppareil(r.ctx, r.e, { nom: "Frigo bar 2", sorte: "frigo", heures: ["06:00"] })).id;
    await sql_(r, sql`UPDATE hyg_appareils SET cree_le = now() - interval '3 days' WHERE id = ${heureDite}::uuid`);
    const tot = await f.hygiene.rappels(r.ctx, r.e, instant(aujourdhui(), "06:30", FUSEAU)), tard2 = await f.hygiene.rappels(r.ctx, r.e, instant(aujourdhui(), "08:00", FUSEAU));
    expect(tot.aFaire.map((x) => x.id)).toContain(heureDite);
    expect(tard2.enRetard.map((x) => x.id)).toContain(heureDite);
  });
  it("rend l'historique de trois mois en moins d'une minute, et l'exporte en CSV (A22-C1, A22-F4)", async () => {
    const r = await restaurant();
    const a = await frigo(r, { nom: "Frigo; bar" });
    await f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: 3 });
    await f.hygiene.releverAppareil(r.ctx, r.e, a, { valeur: 9, commentaire: "Panne", actionCorrective: "Dépanneur appelé" });
    const reception = await f.hygiene.recevoir(r.ctx, r.e, { produit: "Crème", lot: "L1", dlc: "2026-11-20", fournisseur: "Laiterie" });
    await f.hygiene.corriger(r.ctx, r.e, { cible: "reception", id: reception.id, texte: "Lot L-1" });
    // trois mois de relevés : 5 appareils, deux fois par jour
    await sql_(r, sql`INSERT INTO hyg_releves (compte_id, etablissement_id, sorte, cible_id, libelle, valeur, conforme, fait_le, par_nom)
      SELECT ${r.compteId}::uuid, ${r.e}::uuid, 'temperature', ${a}::uuid, 'Appareil ' || k, 3.0, true, now() - (d || ' days')::interval - (h || ' hours')::interval, 'Inès'
      FROM generate_series(1, 5) k, generate_series(1, 85) d, (VALUES (3), (10)) AS hh(h)`);
    const debut = Date.now();
    const h = await f.hygiene.historique(r.ctx, r.e, { du: ajouterJours(aujourdhui(), -90), au: aujourdhui() });
    expect(Date.now() - debut).toBeLessThan(5000);
    expect(h.releves.length).toBe(2 + 5 * 85 * 2);
    expect(h.releves.every((x, i, l) => i === 0 || l[i - 1]!.faitLe <= x.faitLe)).toBe(true);
    const e = await f.hygiene.exporter(r.ctx, r.e, { du: ajouterJours(aujourdhui(), -1), au: aujourdhui() });
    expect(e.nom).toBe(`hygiene-${ajouterJours(aujourdhui(), -1)}-${aujourdhui()}.csv`);
    const lignes = e.csv.trimEnd().split("\r\n");
    expect(lignes[0]).toBe("﻿Date;Type;Élément;Valeur;Conforme;Commentaire;Action corrective;Fait par;Corrections");
    expect(lignes.length).toBeGreaterThanOrEqual(1 + 4);
    expect(lignes.find((l) => l.includes("\"Frigo; bar\"") && l.includes(";non;Panne;Dépanneur appelé;Inès;"))).toBeDefined();
    expect(lignes.find((l) => l.includes(";Produit reçu;")) ?? "").toContain("Lot L-1");
    expect((await refus(f.hygiene.historique(r.ctx, r.e, { du: "2026-12-01", au: "2026-11-01" }))).code).toBe("periode-invalide");
  });
  it("demande le bon droit", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur"), a = await frigo(r);
    expect((await refus(f.hygiene.releverAppareil(serveur, r.e, a, { valeur: 3 }))).code).toBe("droit-manquant");
    expect((await refus(f.hygiene.rappels(serveur, r.e))).code).toBe("droit-manquant");
    expect((await refus(f.hygiene.creerAppareil(serveur, r.e, { nom: "X", sorte: "frigo" }))).code).toBe("droit-manquant");
    const autre = await restaurant(["plan-de-salle"]);
    expect((await refus(f.hygiene.rappels(autre.ctx, autre.e))).code).toBe("app-coupee");
  });
});

describe("anti-gaspillage (A45)", () => {
  /** 5 kg de bœuf reçus à 16 € le kilo : 5 000 g en stock, 80 € d'achats. */
  async function avecStock(r: R) {
    const fournisseur = await f.achats.creerFournisseur(r.ctx, r.e, { nom: "Boucherie Dupont" });
    return f.achats.recevoirSansCommande(r.ctx, r.e, { fournisseurId: fournisseur, lignes: [{ ingredientId: r.i.boeuf, conditionnement: "kilo", facteur: 1000, prix: 1600, recue: 5 }, { ingredientId: r.i.oeuf, conditionnement: "pièce", facteur: 1, prix: 30, recue: 100 }] });
  }
  const stockDe = async (r: R, nom: string) => (await f.stocks.stock(r.ctx, r.e)).find((x) => x.nom === nom)!;

  it("saisit une perte qui sort du stock, pour une raison, au prix d'achat (A45-F5, F6, R1)", async () => {
    const r = await restaurant();
    await avecStock(r);
    expect((await stockDe(r, "Bœuf")).quantite).toBe(5000);
    expect(f.antiGaspillage.raisons().map((x) => x.cle)).toEqual(["perime", "trop-prepare", "erreur", "retour-de-salle", "casse"]);
    const p = await f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 500, raison: "perime", commentaire: "Au fond du frigo" });
    expect(p).toMatchObject({ produit: "Bœuf", stock: 4500, rupture: null });
    expect((await stockDe(r, "Bœuf")).quantite).toBe(4500);
    await f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 250, raison: "casse" });
    const mouvements = (await f.stocks.mouvements(r.ctx, r.e, { ingredientId: r.i.boeuf })).filter((m) => m.sorte === "perte" || m.sorte === "casse");
    expect(mouvements.map((m) => [m.sorte, m.quantite, m.raison])).toEqual([["casse", -250, "Gaspillage : casse"], ["perte", -500, "Gaspillage : périmé (Au fond du frigo)"]]);
    const l = await f.antiGaspillage.pertes(r.ctx, r.e);
    expect(l.map((x) => [x.produit, x.quantite, x.raison, x.raisonLibelle, x.cout, x.par])).toEqual([["Bœuf", 250, "casse", "Casse", 400, "Inès"], ["Bœuf", 500, "perime", "Périmé", 800, "Inès"]]);
    expect(await evenementsDe(r, "anti-gaspillage.perte.notee")).toHaveLength(2);
    expect((await sql_<{ n: string }>(r, sql`SELECT count(*) AS n FROM journal WHERE action = 'anti-gaspillage.perte'`))[0]!.n).toBe("2");
    // une perte qui vide le stock déclare la rupture, comme le fait le stock
    const vide = await f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 4250, raison: "erreur" });
    expect(vide.stock).toBe(0);
    expect(vide.rupture).not.toBeNull();
  });
  it("refuse une perte mal écrite ou sur un produit non suivi, sans rien écrire (A45-R1)", async () => {
    const r = await restaurant();
    await avecStock(r);
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.veau, { suivi: false });
    expect((await refus(f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.veau, quantite: 100, raison: "perime" }))).code).toBe("non-suivi");
    expect((await refus(f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 0, raison: "perime" }))).code).toBe("quantite-invalide");
    expect((await refus(f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 1.5, raison: "perime" }))).code).toBe("quantite-invalide");
    expect((await refus(f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 10, raison: "vol" as never }))).code).toBe("raison-inconnue");
    expect((await refus(f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: "00000000-0000-4000-8000-000000000000", quantite: 10, raison: "perime" }))).code).toBe("introuvable");
    expect(await f.antiGaspillage.pertes(r.ctx, r.e)).toEqual([]);
    expect((await stockDe(r, "Bœuf")).quantite).toBe(5000);
  });
  it("chiffre les pertes par semaine, par produit et par raison, et leur part dans les achats (A45-F1, F2, F7, C1)", async () => {
    const r = await restaurant();
    await avecStock(r); // achats : 5 kg à 16 € + 100 œufs à 0,30 € = 110 €
    await f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 500, raison: "perime" }); // 8 €
    await f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.boeuf, quantite: 250, raison: "trop-prepare" }); // 4 €
    await f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.oeuf, quantite: 10, raison: "casse" }); // 3 €
    const c = await f.antiGaspillage.couts(r.ctx, r.e);
    expect(c).toMatchObject({ total: 1500, nombre: 3, monnaie: "EUR", sansPrix: [], partDesAchats: { achats: 11_000, pourcent: 13.6 }, prixAchatHorsTaxes: true });
    expect(c.parProduit.map((x) => [x.produit, x.cout, x.quantite])).toEqual([["Bœuf", 1200, 750], ["Œuf", 300, 10]]);
    expect(c.parRaison.map((x) => [x.raison, x.libelle, x.cout])).toEqual([["perime", "Périmé", 800], ["trop-prepare", "Trop préparé", 400], ["casse", "Casse", 300]]);
    expect(c.parSemaine.length).toBeGreaterThanOrEqual(4); // quatre semaines de sept jours touchent quatre ou cinq semaines civiles
    expect(c.parSemaine.reduce((s, x) => s + x.total, 0)).toBe(1500);
    expect(c.parSemaine.at(-1)).toMatchObject({ total: 1500, nombre: 3 });
    expect(c.parSemaine.slice(0, -1).every((x) => x.total === 0)).toBe(true); // les semaines sans perte sont montrées aussi
    expect(c.pistes[0]).toContain("Périmé est la première cause (53 %");
    // une période sans perte
    const vide = await f.antiGaspillage.couts(r.ctx, r.e, { du: "2020-01-06", au: "2020-01-19" });
    expect(vide).toMatchObject({ total: 0, parSemaine: [{ lundi: "2020-01-06", total: 0 }, { lundi: "2020-01-13", total: 0 }], partDesAchats: null, pistes: [] });
  });
  it("nomme les produits perdus sans prix d'achat", async () => {
    const r = await restaurant();
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.sel, { suivi: true });
    const inv = await f.stocks.ouvrirInventaire(r.ctx, r.e);
    await f.stocks.compter(r.ctx, r.e, inv, { ingredientId: r.i.sel, quantite: 1000 });
    await f.stocks.cloturerInventaire(r.ctx, r.e, inv);
    await f.antiGaspillage.noterPerte(r.ctx, r.e, { ingredientId: r.i.sel, quantite: 100, raison: "erreur" });
    expect(await f.antiGaspillage.couts(r.ctx, r.e)).toMatchObject({ total: 0, sansPrix: ["Sel"], parProduit: [{ produit: "Sel", cout: 0, pertes: 1 }] });
  });
  it("propose pour le plat du jour les produits proches de leur date limite, d'après la traçabilité (A45-F3, R2)", async () => {
    const r = await restaurant();
    const jour = (n: number) => ajouterJours(aujourdhui(), n);
    await f.hygiene.recevoir(r.ctx, r.e, { produit: "Bœuf haché", lot: "B1", dlc: jour(1), fournisseur: "Dupont", ingredientId: r.i.boeuf });
    await f.hygiene.recevoir(r.ctx, r.e, { produit: "veau", lot: "V1", dlc: jour(2), fournisseur: "Dupont" }); // par le nom, sans lien
    await f.hygiene.recevoir(r.ctx, r.e, { produit: "Veau", lot: "V0", dlc: jour(-1), fournisseur: "Dupont" }); // déjà périmé : à sortir, pas à cuisiner
    await f.hygiene.recevoir(r.ctx, r.e, { produit: "Œufs", lot: "O1", dlc: jour(10), fournisseur: "Ferme" }); // loin
    await f.hygiene.recevoir(r.ctx, r.e, { produit: "Beurre", lot: "BU1", dlc: jour(-20), fournisseur: "Laiterie" }); // oublié depuis longtemps
    const x = await f.antiGaspillage.procheDeLaLimite(r.ctx, r.e);
    expect(x.lots.map((l) => [l.produit, l.lot, l.joursRestants])).toEqual([["Veau", "V0", -1], ["Bœuf haché", "B1", 1], ["veau", "V1", 2]]);
    expect(x.platsDuJour).toEqual([{ platId: r.p.blanquette, nom: "Blanquette", produits: ["veau"] }, { platId: r.p.tartare, nom: "Tartare", produits: ["Bœuf haché"] }].sort((a, b) => a.nom.localeCompare(b.nom, "fr")));
    expect(x.avertissement).toContain("Feedy ne sait pas");
    expect((await f.antiGaspillage.procheDeLaLimite(r.ctx, r.e, { jours: 0 })).lots.map((l) => l.lot)).toEqual(["V0"]);
    expect((await refus(f.antiGaspillage.procheDeLaLimite(r.ctx, r.e, { jours: 99 }))).code).toBe("jours-invalides");
  });
  it("demande le bon droit et les Stocks actifs", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur");
    expect((await refus(f.antiGaspillage.noterPerte(serveur, r.e, { ingredientId: r.i.boeuf, quantite: 1, raison: "perime" }))).code).toBe("droit-manquant");
    expect((await refus(f.antiGaspillage.couts(serveur, r.e))).code).toBe("droit-manquant");
    const autre = await restaurant(["plan-de-salle"]);
    expect((await refus(f.antiGaspillage.couts(autre.ctx, autre.e))).code).toBe("app-coupee");
  });
});

describe("dépenses (A39)", () => {
  const avecAchats = async (r: R) => {
    const fournisseur = await f.achats.creerFournisseur(r.ctx, r.e, { nom: "Boucherie Dupont" });
    return f.achats.recevoirSansCommande(r.ctx, r.e, { fournisseurId: fournisseur, lignes: [{ ingredientId: r.i.boeuf, conditionnement: "kilo", facteur: 1000, prix: 1600, recue: 5 }] }); // 80 €
  };
  const categorie = async (r: R, nom: string) => (await f.depenses.categories(r.ctx, r.e)).find((c) => c.nom === nom)!.id;

  it("propose des catégories de charges et se règle (A39-F1)", async () => {
    const r = await restaurant();
    const cs = await f.depenses.categories(r.ctx, r.e);
    expect(cs.find((c) => c.nom === "Loyer")).toMatchObject({ sorte: "fixe", actif: true });
    expect(cs.find((c) => c.nom === "Énergie")).toMatchObject({ sorte: "variable" });
    await f.depenses.creerCategorie(r.ctx, r.e, { nom: "Licences musique", sorte: "fixe" });
    expect((await refus(f.depenses.creerCategorie(r.ctx, r.e, { nom: "Loyer", sorte: "fixe" }))).code).toBe("categorie-existe");
    expect((await refus(f.depenses.creerCategorie(r.ctx, r.e, { nom: "X", sorte: "autre" as never }))).code).toBe("sorte-inconnue");
    const energie = await categorie(r, "Énergie");
    await f.depenses.modifierCategorie(r.ctx, r.e, energie, { sorte: "fixe", nom: "Électricité et gaz" });
    expect((await f.depenses.categories(r.ctx, r.e)).find((c) => c.id === energie)).toMatchObject({ nom: "Électricité et gaz", sorte: "fixe" });
    expect((await refus(f.depenses.modifierCategorie(r.ctx, r.e, energie, { nom: "Loyer" }))).code).toBe("categorie-existe");
    await f.depenses.modifierCategorie(r.ctx, r.e, energie, { actif: false });
    expect((await refus(f.depenses.saisirCharge(r.ctx, r.e, { categorieId: energie, libelle: "Facture", montant: 100 }))).code).toBe("categorie-desactivee");
    // chaque restaurant a ses catégories
    const autre = await restaurant();
    expect(await f.depenses.categories(autre.ctx, autre.e)).toHaveLength(cs.length);
    expect((await refus(f.depenses.saisirCharge(autre.ctx, autre.e, { categorieId: energie, libelle: "Facture", montant: 100 }))).code).toBe("introuvable");
  });
  it("saisit des charges hors taxes, met à la corbeille et restaure, et fait revenir les charges qui reviennent (A39-F1, F5, F6)", async () => {
    const r = await restaurant();
    const energie = await categorie(r, "Énergie"), loyer = await categorie(r, "Loyer");
    const c = await f.depenses.saisirCharge(r.ctx, r.e, { categorieId: energie, libelle: " Électricité d'octobre ", montant: 42_000, justificatif: "photo-1" });
    await f.depenses.saisirCharge(r.ctx, r.e, { categorieId: energie, libelle: "Octobre dernier", montant: 5_000, jour: `${ajouterJours(`${mois()}-01`, -5)}` });
    await f.depenses.creerRecurrente(r.ctx, r.e, { categorieId: loyer, libelle: "Loyer du local", montant: 150_000, frequence: "mensuelle", debut: ajouterJours(`${mois()}-01`, -100), jourDuMois: 3 });
    await f.depenses.creerRecurrente(r.ctx, r.e, { categorieId: loyer, libelle: "Assurance annuelle", montant: 90_000, frequence: "annuelle", debut: ajouterJours(`${mois()}-01`, -400), jourDuMois: 10 });
    const m = await f.depenses.charges(r.ctx, r.e);
    expect(m.mois).toBe(mois());
    expect(m.charges.map((x) => [x.origine, x.libelle, x.categorie, x.sorte, x.montant]).sort()).toEqual([["recurrente", "Loyer du local", "Loyer", "fixe", 150_000], ["saisie", "Électricité d'octobre", "Énergie", "variable", 42_000]].sort());
    expect([m.fixes, m.variables, m.total]).toEqual([150_000, 42_000, 192_000]);
    expect(m.avertissement).toContain("pas la comptabilité officielle");
    // un mois passé : seule la charge de ce mois-là
    const avant = await f.depenses.charges(r.ctx, r.e, ajouterJours(`${mois()}-01`, -5).slice(0, 7));
    expect(avant.charges.map((x) => x.libelle)).toContain("Octobre dernier");
    // corbeille
    await f.depenses.supprimerCharge(r.ctx, r.e, c.id);
    expect((await f.depenses.charges(r.ctx, r.e)).total).toBe(150_000);
    expect((await refus(f.depenses.supprimerCharge(r.ctx, r.e, c.id))).code).toBe("introuvable");
    await f.depenses.restaurerCharge(r.ctx, r.e, c.id);
    expect((await f.depenses.charges(r.ctx, r.e)).total).toBe(192_000);
    // la charge qui revient s'arrête
    const [loyerRec] = (await f.depenses.recurrentes(r.ctx, r.e)).filter((x) => x.libelle === "Loyer du local");
    await f.depenses.modifierRecurrente(r.ctx, r.e, loyerRec!.id, { actif: false });
    expect((await f.depenses.charges(r.ctx, r.e)).total).toBe(42_000);
    for (const mauvais of [{ montant: -1 }, { montant: 1.5 }]) expect((await refus(f.depenses.saisirCharge(r.ctx, r.e, { categorieId: energie, libelle: "x", ...mauvais }))).code).toBe("montant-invalide");
    expect((await refus(f.depenses.saisirCharge(r.ctx, r.e, { categorieId: energie, libelle: " ", montant: 1 }))).code).toBe("libelle-manquant");
    expect((await refus(f.depenses.saisirCharge(r.ctx, r.e, { categorieId: energie, libelle: "x", montant: 1, jour: "hier" }))).code).toBe("date-invalide");
    expect((await refus(f.depenses.creerRecurrente(r.ctx, r.e, { categorieId: loyer, libelle: "x", montant: 1, frequence: "mensuelle", debut: "2026-01-01", jourDuMois: 31 }))).code).toBe("jour-invalide");
    expect((await refus(f.depenses.creerRecurrente(r.ctx, r.e, { categorieId: loyer, libelle: "x", montant: 1, frequence: "mensuelle", debut: "2026-01-01", fin: "2025-01-01" }))).code).toBe("date-invalide");
    expect((await sql_<{ n: string }>(r, sql`SELECT count(*) AS n FROM journal WHERE action LIKE 'depenses.%'`))[0]!.n).not.toBe("0");
  });
  it("reprend les factures de fournisseurs des Achats sans ressaisie (A39-F4)", async () => {
    const r = await restaurant();
    const livraison = await avecAchats(r);
    expect((await f.depenses.factures(r.ctx, r.e)).factures).toEqual([]); // pas encore de facture saisie dans les Achats
    await f.achats.facturer(r.ctx, r.e, livraison.id, { numero: "F-2026-0042", date: aujourdhui(), montant: 8_100 });
    const x = await f.depenses.factures(r.ctx, r.e);
    expect(x.factures).toEqual([{ commandeId: livraison.id, commande: livraison.numero, fournisseur: "Boucherie Dupont", numero: "F-2026-0042", date: aujourdhui(), montant: 8_100, recu: 8_000, ecart: 100 }]);
    expect(x).toMatchObject({ total: 8_100, horsTaxes: true });
    expect((await f.depenses.factures(r.ctx, r.e, { du: "2020-01-01", au: "2020-01-31" })).factures).toEqual([]);
    expect((await refus(f.depenses.factures(r.ctx, r.e, { du: "2026-12-01", au: "2026-11-01" }))).code).toBe("periode-invalide");
  });
  it("calcule le résultat du mois : ventes - matières - personnel - autres charges, avec le détail de chaque ligne (A39-F2, R1)", async () => {
    const r = await restaurant();
    await vendre(r, aujourdhui(), 4, [TARTARE(r, 4), BLANQUETTE(r, 2)]); // 4 x 19 + 2 x 17 = 110 € TTC, TVA 12 %
    await avecAchats(r); // matières : 80 €
    const energie = await categorie(r, "Énergie"), loyer = await categorie(r, "Loyer");
    await f.depenses.saisirCharge(r.ctx, r.e, { categorieId: energie, libelle: "Électricité", montant: 4_000 });
    await f.depenses.creerRecurrente(r.ctx, r.e, { categorieId: loyer, libelle: "Loyer", montant: 15_000, frequence: "mensuelle", debut: `${mois()}-01` });
    await f.depenses.saisirPersonnel(r.ctx, r.e, mois(), 20_000);
    const x = await f.depenses.resultat(r.ctx, r.e);
    const chiffres = (await f.chiffres.voir(r.ctx, r.e, { du: `${mois()}-01`, au: aujourdhui() })).chiffres.resume.total;
    // les ventes sont celles des Chiffres, au centime : un chiffre est le même partout
    expect(x.lignes.ventes).toMatchObject({ montant: chiffres.ht, ttc: chiffres.ttc, tva: chiffres.tva, additions: 1 });
    expect(chiffres.ttc).toBe(11_000);
    expect(x.lignes.matieres).toMatchObject({ montant: 8_000, livraisons: [{ fournisseur: "Boucherie Dupont", total: 8_000, facture: null }] });
    expect(x.lignes.personnel).toMatchObject({ montant: 20_000, source: "saisie" });
    expect(x.lignes.autresCharges.montant).toBe(19_000);
    expect(x.lignes.autresCharges.parCategorie.map((c) => [c.categorie, c.montant])).toEqual([["Loyer", 15_000], ["Énergie", 4_000]]);
    expect(x.resultat).toBe(chiffres.ht - 8_000 - 20_000 - 19_000);
    expect(x.avertissement).toContain("pas la comptabilité officielle");
    expect(x.monnaie).toBe("EUR");
    // sans saisie, le personnel vient du coût du planning
    await f.depenses.saisirPersonnel(r.ctx, r.e, mois(), null);
    expect((await f.depenses.resultat(r.ctx, r.e)).lignes.personnel).toMatchObject({ montant: 0, source: "aucune" });
    const sam = await f.equipe.creerFiche(r.ctx, r.e, { nom: "Sam", poste: "Cuisine", contrat: "CDI", tauxHoraire: 1450 }), sans = await f.equipe.creerFiche(r.ctx, r.e, { nom: "Léo", poste: "Salle" });
    await f.planning.creerCreneau(r.ctx, r.e, { ficheId: sam, poste: "Cuisine", debut: instant(aujourdhui(), "10:00", FUSEAU), fin: instant(aujourdhui(), "15:00", FUSEAU), pauseMinutes: 60 }); // 4 h à 14,50 €
    await f.planning.creerCreneau(r.ctx, r.e, { ficheId: sans, poste: "Salle", debut: instant(aujourdhui(), "10:00", FUSEAU), fin: instant(aujourdhui(), "14:00", FUSEAU) });
    const p = (await f.depenses.resultat(r.ctx, r.e)).lignes.personnel;
    expect(p).toMatchObject({ montant: 5_800, source: "planning", detail: { Cuisine: 5_800 }, sansTaux: ["Léo"] });
    await f.depenses.saisirPersonnel(r.ctx, r.e, mois(), 10_000); // la paie réelle l'emporte
    expect((await f.depenses.resultat(r.ctx, r.e)).lignes.personnel).toMatchObject({ montant: 10_000, source: "saisie" });
    expect((await refus(f.depenses.saisirPersonnel(r.ctx, r.e, "novembre", 1))).code).toBe("mois-invalide");
    expect((await refus(f.depenses.resultat(r.ctx, r.e, "2026-13"))).code).toBe("mois-invalide");
    // le mois d'avant est vide
    const vide = await f.depenses.resultat(r.ctx, r.e, "2020-01");
    expect(vide).toMatchObject({ resultat: 0, margePourcent: null, lignes: { ventes: { montant: 0 }, matieres: { montant: 0 } } });
  });
  it("dit à la mi-mois si l'on est au-dessus ou en dessous du seuil de rentabilité (A39-F7, A39-C1)", async () => {
    const r = await restaurant();
    await vendre(r, aujourdhui(), 50, [{ platId: r.p.tartare, nom: "Tartare", prix: 500_000, quantite: 1 }]); // 5 000 € TTC
    await avecAchats(r); // 80 € de matières
    const energie = await categorie(r, "Énergie"), loyer = await categorie(r, "Loyer");
    await f.depenses.saisirCharge(r.ctx, r.e, { categorieId: energie, libelle: "Électricité", montant: 42_000 });
    await f.depenses.creerRecurrente(r.ctx, r.e, { categorieId: loyer, libelle: "Loyer", montant: 150_000, frequence: "mensuelle", debut: `${mois()}-01` });
    await f.depenses.saisirPersonnel(r.ctx, r.e, mois(), 100_000);
    const s = await f.depenses.seuil(r.ctx, r.e);
    if (!s.calculable) throw new Error("un seuil était attendu");
    const ventesHt = (await f.chiffres.voir(r.ctx, r.e, { du: `${mois()}-01`, au: aujourdhui() })).chiffres.resume.total.ht;
    expect(s).toMatchObject({ mois: mois(), ventes: ventesHt, chargesFixes: 250_000, personnel: { montant: 100_000, source: "saisie" }, position: "au-dessus" });
    expect(s.margeSurCoutsVariablesPermille).toBe(Math.round(((ventesHt - 8_000 - 42_000) * 1000) / ventesHt));
    expect(s.seuilMois).toBe(Math.ceil((250_000 * 1000) / s.margeSurCoutsVariablesPermille));
    expect(seuilDeRentabilite({ mois: mois(), aujourdhui: aujourdhui(), ventes: ventesHt, matieres: 8_000, chargesVariables: 42_000, chargesFixes: 250_000 })).toEqual({ ...s, personnel: undefined, monnaie: undefined, avertissement: undefined, aujourdhui: undefined });
    expect(s.ecart).toBe(ventesHt - s.seuilAuJour);
    // un restaurant qui vend trop peu pour ses charges fixes
    const q = await restaurant();
    await vendre(q, aujourdhui(), 2, [TARTARE(q, 1)]);
    await f.depenses.creerRecurrente(q.ctx, q.e, { categorieId: await categorie(q, "Loyer"), libelle: "Loyer", montant: 3_000_000, frequence: "mensuelle", debut: `${mois()}-01` });
    expect(await f.depenses.seuil(q.ctx, q.e)).toMatchObject({ calculable: true, position: "en-dessous" });
    // pas de ventes : le dire
    const v = await restaurant();
    expect(await f.depenses.seuil(v.ctx, v.e)).toMatchObject({ calculable: false });
    expect(((await f.depenses.seuil(v.ctx, v.e)) as { raison: string }).raison).toContain("Pas encore de ventes");
  });
  it("prévoit la trésorerie à partir du solde saisi (A39-F3)", async () => {
    const r = await restaurant();
    expect((await refus(f.depenses.tresorerie(r.ctx, r.e))).code).toBe("solde-manquant");
    await f.depenses.reglerSolde(r.ctx, r.e, { solde: 1_000_000 });
    await f.depenses.creerRecurrente(r.ctx, r.e, { categorieId: await categorie(r, "Loyer"), libelle: "Loyer", montant: 150_000, frequence: "mensuelle", debut: ajouterJours(aujourdhui(), -200), jourDuMois: 28 });
    const t = await f.depenses.tresorerie(r.ctx, r.e, { semaines: 6 });
    expect(t).toMatchObject({ aujourdhui: aujourdhui(), soldeDepart: 1_000_000, soldeAncien: false, monnaie: "EUR" });
    expect(t.semaines).toHaveLength(6);
    expect(t.semaines[0]).toMatchObject({ du: aujourdhui(), au: ajouterJours(aujourdhui(), 6) });
    const echeances = t.semaines.flatMap((s) => s.echeances);
    expect(echeances.length).toBeGreaterThanOrEqual(1);
    expect(echeances.every((x) => x.libelle === "Loyer" && x.montant === 150_000 && x.jour.endsWith("-28"))).toBe(true);
    // sans ventes ni achats, le solde ne fait que baisser des charges qui reviennent
    expect(t.semaines.at(-1)!.soldeFin).toBe(1_000_000 - 150_000 * echeances.length);
    expect(t.avertissement).toContain("ni TVA");
    await f.depenses.reglerSolde(r.ctx, r.e, { solde: -5_000, le: ajouterJours(aujourdhui(), -30) });
    expect(await f.depenses.tresorerie(r.ctx, r.e, { semaines: 2 })).toMatchObject({ soldeAncien: true, soldeDepart: -5_000 });
    expect((await f.depenses.tresorerie(r.ctx, r.e, { semaines: 2 })).premiereSemaineNegative).toBe(aujourdhui());
    expect((await refus(f.depenses.tresorerie(r.ctx, r.e, { semaines: 100 }))).code).toBe("semaines-invalides");
    expect((await refus(f.depenses.reglerSolde(r.ctx, r.e, { solde: 1.5 }))).code).toBe("montant-invalide");
  });
  it("demande le bon droit, l'app active, et chaque restaurant a ses chiffres", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur");
    expect((await refus(f.depenses.resultat(serveur, r.e))).code).toBe("droit-manquant");
    expect((await refus(f.depenses.saisirCharge(serveur, r.e, { categorieId: await categorie(r, "Loyer"), libelle: "x", montant: 1 }))).code).toBe("droit-manquant");
    expect((await refus(f.depenses.creerCategorie(serveur, r.e, { nom: "X", sorte: "fixe" }))).code).toBe("droit-manquant");
    const comptable = await membre(r, "comptable");
    expect(await f.depenses.resultat(comptable, r.e)).toBeTruthy(); // le comptable lit le résultat du mois d'office
    expect((await refus(f.depenses.saisirPersonnel(comptable, r.e, mois(), 1000))).code).toBe("droit-manquant"); // mais ne saisit rien
    const autre = await restaurant(["plan-de-salle"]);
    expect((await refus(f.depenses.resultat(autre.ctx, autre.e))).code).toBe("app-coupee");
    expect((await refus(f.depenses.resultat(r.ctx, autre.e))).code).toBe("introuvable");
  });
});

describe("par HTTP", () => {
  let app: INestApplication;
  beforeAll(async () => { app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication(); await app.init(); });
  afterAll(() => app.close());

  it("les cinq apps répondent, avec leurs droits et leurs fichiers", async () => {
    const r = await restaurant();
    const jeton = (await request(app.getHttpServer()).post("/connexion").send({ email: r.email, motDePasse: MOT_DE_PASSE })).body.jeton as string;
    const moi = (t: request.Test) => t.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", r.compteId);
    const http = () => request(app.getHttpServer()), base = `/etablissements/${r.e}`;
    expect((await http().get(`${base}/previsions`)).status).toBe(401);

    const p = await moi(http().get(`${base}/previsions`));
    expect(p.status).toBe(200);
    expect(p.body.jours).toHaveLength(7);
    expect(p.body.jours[0]).toMatchObject({ prevu: false, raison: "historique-insuffisant" });
    const ev = await moi(http().post(`${base}/previsions/evenements`)).send({ jour: ajouterJours(aujourdhui(), 2), nom: "Match", effet: -20 });
    expect(ev.status).toBe(201);
    expect((await moi(http().get(`${base}/previsions/evenements`))).body).toMatchObject([{ nom: "Match", effet: -20 }]);
    expect((await moi(http().delete(`${base}/previsions/evenements/${ev.body.id}`))).status).toBe(204);
    expect((await moi(http().post(`${base}/previsions/evenements`)).send({ jour: "x", nom: "Match", effet: "beaucoup" })).body.code).toBe("requete-invalide");

    expect((await moi(http().get(`${base}/mise-en-place`))).body).toMatchObject({ jour: aujourdhui(), couverts: null, postes: [] });

    const a = await moi(http().post(`${base}/hygiene/appareils`)).send({ nom: "Frigo bar", sorte: "frigo" });
    expect(a.status).toBe(201);
    const mauvais = await moi(http().post(`${base}/hygiene/appareils/${a.body.id}/releves`)).send({ valeur: 12 });
    expect([mauvais.status, mauvais.body.code]).toEqual([400, "hors-norme-sans-action"]);
    const bon = await moi(http().post(`${base}/hygiene/appareils/${a.body.id}/releves`)).send({ valeur: 12, commentaire: "Panne", actionCorrective: "Réparateur appelé" });
    expect(bon.status).toBe(201);
    expect(bon.body).toMatchObject({ conforme: false });
    const rec = await moi(http().post(`${base}/hygiene/produits-recus`)).send({ produit: "Crème", lot: "L1", dlc: ajouterJours(aujourdhui(), 2), fournisseur: "Laiterie" });
    expect(rec.status).toBe(201);
    expect((await moi(http().post(`${base}/hygiene/corrections`)).send({ cible: "releve", id: bon.body.id, texte: "Lecture confirmée" })).body).toMatchObject({ signePar: "Inès" });
    expect((await moi(http().get(`${base}/hygiene/historique`))).body.releves[0].corrections).toHaveLength(1);
    expect((await moi(http().get(`${base}/hygiene/rappels`))).body).toHaveProperty("enRetard");
    const csv = await moi(http().get(`${base}/hygiene/historique/export`));
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.headers["content-disposition"]).toContain("hygiene-");
    expect(csv.text).toContain("Frigo bar;12;non;Panne;Réparateur appelé");
    expect((await moi(http().get(`${base}/hygiene/seuils`))).body.avertissement).toContain("à faire valider");

    expect((await moi(http().get(`${base}/anti-gaspillage/raisons`))).body).toHaveLength(5);
    expect((await moi(http().get(`${base}/anti-gaspillage/couts`))).body).toMatchObject({ total: 0, partDesAchats: null });
    expect((await moi(http().get(`${base}/anti-gaspillage/proches-de-la-limite`))).body.lots).toHaveLength(1);
    expect((await moi(http().post(`${base}/anti-gaspillage/pertes`)).send({ ingredientId: r.i.boeuf, quantite: 100, raison: "vol" })).body.code).toBe("requete-invalide");

    const cats = (await moi(http().get(`${base}/depenses/categories`))).body as { id: string; nom: string }[];
    const loyer = cats.find((c) => c.nom === "Loyer")!.id;
    const ch = await moi(http().post(`${base}/depenses/charges`)).send({ categorieId: loyer, libelle: "Loyer", montant: 150_000 });
    expect(ch.status).toBe(201);
    expect((await moi(http().get(`${base}/depenses/charges`))).body).toMatchObject({ total: 150_000 });
    expect((await moi(http().put(`${base}/depenses/personnel/${mois()}`)).send({ montant: 100_000 })).status).toBe(204);
    expect((await moi(http().get(`${base}/depenses/resultat`))).body).toMatchObject({ resultat: -250_000, lignes: { personnel: { montant: 100_000, source: "saisie" } } });
    expect((await moi(http().get(`${base}/depenses/seuil`))).body.calculable).toBe(false);
    expect((await moi(http().get(`${base}/depenses/tresorerie`))).body.code).toBe("solde-manquant");
    expect((await moi(http().put(`${base}/depenses/solde`)).send({ solde: 500_000 })).status).toBe(204);
    expect((await moi(http().get(`${base}/depenses/tresorerie?semaines=3`))).body.semaines).toHaveLength(3);
    expect((await moi(http().delete(`${base}/depenses/charges/${ch.body.id}`))).status).toBe(204);
    expect((await moi(http().get(`${base}/depenses/factures`))).body).toMatchObject({ factures: [], horsTaxes: true });
  });
});
