/** L'Abonnement (A54), contre une vraie base : essai, forfait ou apps une à une, coupure qui respecte les dépendances, résiliation, export, et surtout l'impayé qui ne coupe rien avant sa date. */
import "reflect-metadata";
import { OFFRES, SOCLE } from "@feedy/core";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { coutDuMois, doitCouper, ordreDeCoupure, prixMensuel, situation } from "../src/apps/abonnement/abonnement.calcul.js";
import { DELAI_IMPAYE_JOURS, ESSAI_JOURS, GRACE_ESSAI_JOURS, TARIFS_EXEMPLE } from "../src/apps/abonnement/tarifs.js";
import { ajouterJours, momentLocal } from "../src/apps/gestion/periode.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
const courrier = new TransportMemoire();
let n = 0;
const JOUR = 86_400_000;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
/** Un restaurant neuf, avec la salle et l'addition (de quoi encaisser), sans abonnement. */
async function restaurant(commencer = true) {
  const email = `abo${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Bistrot", etablissement: { nom: "Le Bistrot", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["addition", "plan-de-salle"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  if (commencer) await f.abonnement.demarrerEssai(ctx, e);
  const plat = await f.carte.creerPlat(ctx, e, { nom: "Blanquette", prixSurPlace: 1700 }), table = await f.plan.creerTable(ctx, e, { nom: "1" });
  /** Ouvre une table, envoie un plat, et l'encaisse si on le demande. */
  const service = async (encaisser: boolean) => {
    const c = await f.plan.ouvrir(ctx, e, table.id, 1);
    await f.commandes.ajouter(ctx, e, c, { platId: plat }); await f.commandes.envoyer(ctx, e, c);
    if (encaisser) await f.addition.encaisser(ctx, e, c, { montant: 1700, moyen: "carte" });
    return c;
  };
  return { ...r, email, ctx, e, service, aujourdhui: momentLocal(new Date(), "Europe/Brussels").date };
}
type R = Awaited<ReturnType<typeof restaurant>>;
const entretien = (r: R, quand: Date) => f.abonnement.entretien(quand, { seulement: r.e });
const actives = (r: R) => f.socle.apps.actives(r.ctx, r.e);
/** Les modules d'une app (une des neuf), triés. */
const modulesDe = (cle: string) => [...OFFRES.find((o) => o.cle === cle)!.modules].sort();
const modulesDes = (...cles: string[]) => cles.flatMap(modulesDe).sort();
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
beforeAll(() => { f = creerFeedy(URL_APP, { transport: courrier }); });
afterAll(() => f.socle.base.fermer());

describe("l'essai", () => {
  it("commence une fois, dure 30 jours et ne coûte rien ; on y active des apps librement (A54-F4)", async () => {
    const r = await restaurant(false);
    expect(await f.abonnement.etat(r.ctx, r.e)).toMatchObject({ commence: false, essaiJours: 30 });
    expect((await refus(f.abonnement.choisirForfait(r.ctx, r.e, "essentiel"))).code).toBe("pas-d-abonnement");
    expect((await refus(f.abonnement.activerApp(r.ctx, r.e, "pilotage"))).code).toBe("pas-d-abonnement");
    const { essaiFin } = await f.abonnement.demarrerEssai(r.ctx, r.e);
    expect(essaiFin).toBe(ajouterJours(r.aujourdhui, ESSAI_JOURS - 1));
    expect((await refus(f.abonnement.demarrerEssai(r.ctx, r.e))).code).toBe("deja-commence");
    await f.abonnement.activerApp(r.ctx, r.e, "pilotage", { avecCeQuIlFaut: true });
    await f.abonnement.activerApp(r.ctx, r.e, "equipe", { avecCeQuIlFaut: true });
    const x = await f.abonnement.etat(r.ctx, r.e);
    expect(x).toMatchObject({ etat: "essai", situation: "essai", formule: null, prixMensuel: 0, coutDuMois: { total: 0 } });
    expect(x.appsActives).toEqual(expect.arrayContaining([...modulesDe("pilotage"), ...modulesDe("equipe")]));
    expect(x.apps!.filter((a) => a.active).map((a) => a.cle)).toEqual(["equipe", "pilotage"]);
    expect(x.mention).toContain("exemple");
    expect(x.appsActives).toContain("abonnement"); // le socle est en marche dès l'inscription : on s'abonne sans rien activer
  });
});

describe("un forfait, ou des apps une à une (A54-F5, F6)", () => {
  it("choisit un forfait : les modules de ses apps sont activés, le prix ne commence qu'après l'essai", async () => {
    const r = await restaurant();
    const x = await f.abonnement.choisirForfait(r.ctx, r.e, "service");
    expect(x).toMatchObject({ formule: "forfait", forfait: "service", mensuel: 5900, coupees: [] });
    expect(await actives(r)).toEqual(expect.arrayContaining(modulesDes("caisse", "qr-a-table", "reservations")));
    const pendant = await f.abonnement.etat(r.ctx, r.e);
    expect(pendant).toMatchObject({ etat: "essai", formule: "forfait", forfait: "service", prixMensuel: 5900, coutDuMois: { total: 0 }, lignes: [{ cle: "service", montant: 5900 }] });
    // ce que l'écran affiche : ce qui est compris dans le forfait en cours, et ce qui est en marche
    expect(pendant.apps!.filter((a) => a.dansLeForfait).map((a) => a.cle)).toEqual(["caisse", "qr-a-table", "reservations"]);
    expect(pendant.apps!.find((a) => a.cle === "caisse")).toMatchObject({ active: true, dansLeForfait: true, prix: 1500, modules: [{ cle: "caisse", nom: expect.any(String) }, { cle: "factures" }, { cle: "comptabilite" }] });
    expect(pendant.apps!.find((a) => a.cle === "cuisine")).toMatchObject({ active: false, dansLeForfait: false });
    // bien après l'essai, le mois entier vaut le prix du forfait
    const plusTard = new Date(Date.now() + (ESSAI_JOURS + 40) * JOUR);
    expect((await f.abonnement.etat(r.ctx, r.e, plusTard))).toMatchObject({ situation: "actif", coutDuMois: { total: 5900, joursFactures: expect.any(Number) } });
    expect((await refus(f.abonnement.choisirForfait(r.ctx, r.e, "luxe"))).statut).toBe(404);
    const o = await f.abonnement.offres(r.ctx, r.e);
    expect(o.mention).toContain("exemple");
    expect(o.forfaits.map((x) => x.cle)).toEqual(["essentiel", "service", "complet"]);
    expect(o.forfaits[1]!.apps.map((a) => a.cle)).toEqual(["caisse", "qr-a-table", "reservations"]);
    expect(o.apps).toHaveLength(9);
    expect(o.apps.find((a) => a.cle === "caisse")).toMatchObject({ nom: "Caisse", prix: 1500 });
    expect(o.socle).toMatchObject({ cle: "socle", nom: SOCLE.nom, prix: 2900 });
    expect(o.socle.modules.map((m) => m.cle)).toEqual(SOCLE.modules);
    expect(o.socle.modules.find((m) => m.cle === "carte")!.nom).toBeTruthy();
  });
  it("le forfait Essentiel, c'est le socle seul : aucune app n'est activée, le prix est celui du socle", async () => {
    const r = await restaurant();
    const x = await f.abonnement.choisirForfait(r.ctx, r.e, "essentiel");
    expect(x).toMatchObject({ mensuel: 2900, coupees: [] });
    expect((await f.abonnement.etat(r.ctx, r.e)).apps!.some((a) => a.active)).toBe(false);
  });
  it("passe du forfait à la carte et inversement, sans rien couper par surprise (A54-F6, règle A54-R1)", async () => {
    const r = await restaurant();
    await f.abonnement.choisirForfait(r.ctx, r.e, "service");
    const refuse = await refus(f.abonnement.choisirApps(r.ctx, r.e, ["caisse"]));
    expect(refuse).toMatchObject({ statut: 409, code: "apps-a-couper" });
    expect((refuse.detail!.apps as string[]).sort()).toEqual(modulesDes("qr-a-table", "reservations"));
    expect(await actives(r)).toEqual(expect.arrayContaining(modulesDe("reservations"))); // rien n'a bougé
    const x = await f.abonnement.choisirApps(r.ctx, r.e, ["caisse"], { couper: true });
    expect(x).toMatchObject({ formule: "carte", appsChoisies: ["caisse"], mensuel: 4400 });
    expect(x.coupees.sort()).toEqual(modulesDes("qr-a-table", "reservations"));
    const reste = await actives(r);
    expect(reste).toEqual(expect.not.arrayContaining(["reservations"]));
    expect(reste).toEqual(expect.arrayContaining(["addition", "plan-de-salle"])); // le socle ne se coupe jamais par un changement de formule
    // retour au forfait : ses apps reviennent
    await f.abonnement.choisirForfait(r.ctx, r.e, "service");
    expect(await actives(r)).toEqual(expect.arrayContaining(modulesDes("caisse", "qr-a-table", "reservations")));
    expect((await f.abonnement.etat(r.ctx, r.e)).prixMensuel).toBe(5900);
  });
  it("à la carte : le socle plus les apps choisies, tous leurs modules activés, le prix ligne par ligne", async () => {
    const r = await restaurant();
    const x = await f.abonnement.choisirApps(r.ctx, r.e, ["fidelisation", "caisse", "fidelisation"]);
    expect(x.appsChoisies).toEqual(["fidelisation", "caisse"]);
    expect(x.lignes.map((l) => [l.cle, l.montant])).toEqual([["socle", 2900], ["fidelisation", 1000], ["caisse", 1500]]);
    expect(x.mensuel).toBe(5400);
    expect(await actives(r)).toEqual(expect.arrayContaining(modulesDes("fidelisation", "caisse")));
    const e = await f.abonnement.etat(r.ctx, r.e);
    expect(e).toMatchObject({ appsChoisies: ["fidelisation", "caisse"], prixMensuel: 5400 });
    expect(e.apps!.filter((a) => a.choisie).map((a) => a.cle)).toEqual(["caisse", "fidelisation"]);
    expect((await refus(f.abonnement.choisirApps(r.ctx, r.e, ["socle"]))).code).toBe("app-comprise");
    expect((await refus(f.abonnement.choisirApps(r.ctx, r.e, ["nexistepas"]))).statut).toBe(404);
    expect((await refus(f.abonnement.choisirApps(r.ctx, r.e, ["avis"]))).statut).toBe(404); // un module isolé ne se choisit plus
  });
});

describe("activer ou couper une app (A54-F7, A54-C1)", () => {
  it("à la carte : l'app sert tout de suite avec tous ses modules, le prix suit, couper garde les données et jamais le socle", async () => {
    const r = await restaurant();
    await f.abonnement.choisirApps(r.ctx, r.e, []);
    expect((await f.abonnement.etat(r.ctx, r.e)).prixMensuel).toBe(2900); // le socle seul
    // une app n'a besoin que du socle, déjà en marche : elle s'active sans rien demander d'autre
    const x = await f.abonnement.activerApp(r.ctx, r.e, "fidelisation");
    expect(x).toMatchObject({ activees: expect.arrayContaining(modulesDe("fidelisation")), formule: "carte", appsChoisies: ["fidelisation"], prixMensuel: 3900 });
    expect((await f.avis.reglages(r.ctx, r.e)).heure).toBe(10); // elle sert tout de suite
    await f.avis.regler(r.ctx, r.e, { heure: 18 });
    expect(await refus(f.abonnement.couperApp(r.ctx, r.e, "socle"))).toMatchObject({ code: "app-du-socle" });
    expect(await f.abonnement.couperApp(r.ctx, r.e, "fidelisation")).toMatchObject({ coupee: "fidelisation", prixMensuel: 2900, appsChoisies: [] });
    const reste = await actives(r);
    expect(reste).toEqual(expect.not.arrayContaining(modulesDe("fidelisation")));
    expect(reste).toContain("clients"); // le socle reste
    expect((await refus(f.avis.reglages(r.ctx, r.e))).code).toBe("app-coupee");
    await f.abonnement.activerApp(r.ctx, r.e, "fidelisation");
    expect((await f.avis.reglages(r.ctx, r.e)).heure).toBe(18); // les données étaient restées
    expect((await refus(f.abonnement.activerApp(r.ctx, r.e, "avis"))).statut).toBe(404); // pas de module isolé
  });
  it("dans un forfait : une app qui n'en fait pas partie est refusée avec un message qui dit quoi faire, une app comprise passe", async () => {
    const r = await restaurant();
    await f.abonnement.choisirForfait(r.ctx, r.e, "essentiel");
    const e = await refus(f.abonnement.activerApp(r.ctx, r.e, "caisse", { avecCeQuIlFaut: true }));
    expect(e).toMatchObject({ code: "hors-forfait", detail: { apps: ["caisse"] } });
    expect(e.message).toMatch(/Passez à la carte ou à un forfait/);
    expect(await actives(r)).toEqual(expect.not.arrayContaining(["comptabilite"]));
    await f.abonnement.choisirForfait(r.ctx, r.e, "service");
    expect((await refus(f.abonnement.activerApp(r.ctx, r.e, "cuisine", { avecCeQuIlFaut: true }))).code).toBe("hors-forfait");
    await f.abonnement.couperApp(r.ctx, r.e, "reservations"); // couper une app du forfait : le prix ne bouge pas
    expect(await actives(r)).toEqual(expect.not.arrayContaining(["reservations"]));
    await f.abonnement.activerApp(r.ctx, r.e, "reservations", { avecCeQuIlFaut: true });
    expect(await actives(r)).toEqual(expect.arrayContaining(modulesDe("reservations")));
    expect((await f.abonnement.etat(r.ctx, r.e)).prixMensuel).toBe(5900);
    await f.abonnement.choisirForfait(r.ctx, r.e, "complet");
    expect(await actives(r)).toEqual(expect.arrayContaining(OFFRES.flatMap((o) => [...o.modules])));
    expect((await f.abonnement.etat(r.ctx, r.e)).prixMensuel).toBe(12900);
  });
});

describe("résilier et partir avec ses données (A54-F8, F9)", () => {
  it("résilie sans appeler personne : accès jusqu'à la fin de l'essai, apps encore en marche, prix arrêté ensuite", async () => {
    const r = await restaurant();
    await f.abonnement.choisirApps(r.ctx, r.e, ["pilotage"]);
    const { accesJusquAu, donnees } = await f.abonnement.resilier(r.ctx, r.e);
    expect(accesJusquAu).toBe(ajouterJours(r.aujourdhui, ESSAI_JOURS - 1)); // en essai : jusqu'à la fin de l'essai
    expect(donnees).toContain("données");
    expect((await refus(f.abonnement.resilier(r.ctx, r.e))).code).toBe("deja-resilie");
    expect(await f.abonnement.etat(r.ctx, r.e)).toMatchObject({ etat: "resilie", situation: "resilie-en-cours", accesJusquAu });
    expect(await actives(r)).toContain("controle"); // rien n'est coupé avant la fin de l'accès
    // le prix choisi pendant l'essai ne démarre jamais : la résiliation, décidée après, l'arrête
    expect((await f.abonnement.etat(r.ctx, r.e, new Date(Date.now() + (ESSAI_JOURS + 40) * JOUR))).coutDuMois?.total).toBe(0);
    expect((await refus(f.abonnement.activerApp(r.ctx, r.e, "pilotage"))).code).toBe("abonnement-resilie");
    // on peut revenir en choisissant une formule
    await f.abonnement.choisirForfait(r.ctx, r.e, "essentiel", { couper: true });
    expect(await f.abonnement.etat(r.ctx, r.e)).toMatchObject({ etat: "essai", accesJusquAu: null, formule: "forfait" });
  });
  it("un abonnement actif résilié garde son accès jusqu'à la fin du mois, et ne paie pas le mois suivant", async () => {
    const r = await restaurant();
    await f.abonnement.choisirForfait(r.ctx, r.e, "service");
    await f.socle.base.pourCompte(r.compteId, async (tx) => { // l'essai est fini, le forfait court depuis le début du mois
      await tx.execute(sql`UPDATE abonnements SET etat = 'actif', essai_fin = ${ajouterJours(r.aujourdhui, -2)}::date`);
      await tx.execute(sql`INSERT INTO abonnement_historique (compte_id, etablissement_id, sorte, tarifaire, depuis, mensuel) VALUES (${r.compteId}::uuid, ${r.e}::uuid, 'forfait', true, ${`${r.aujourdhui.slice(0, 7)}-01`}::date, 5900)`);
    });
    const { accesJusquAu } = await f.abonnement.resilier(r.ctx, r.e);
    expect(accesJusquAu).toBe(ajouterJours(`${ajouterJours(r.aujourdhui.slice(0, 7) + "-28", 5).slice(0, 7)}-01`, -1)); // le dernier jour du mois en cours
    const x = await f.abonnement.etat(r.ctx, r.e, new Date(`${accesJusquAu}T12:00:00Z`));
    expect(x).toMatchObject({ etat: "resilie", situation: "resilie-en-cours" });
    expect(x.coutDuMois?.total).toBe(5900); // le mois en cours reste dû en entier
    expect((await f.abonnement.etat(r.ctx, r.e, new Date(`${ajouterJours(accesJusquAu, 5)}T12:00:00Z`))).coutDuMois?.total).toBe(0);
  });
  it("donne toutes les données du compte en JSON, sans secrets, sans celles d'un autre restaurant (A54-F9)", async () => {
    const r = await restaurant(), autre = await restaurant();
    await r.service(true); await autre.service(true);
    await f.abonnement.resilier(r.ctx, r.e);
    const x = await f.abonnement.exporterDonnees(r.ctx, r.e); // même résilié
    expect(x.compteId).toBe(r.compteId);
    expect(x.tables.commandes).toHaveLength(1);
    expect(x.tables.paiements).toHaveLength(1);
    expect(x.tables.plan_tables).toHaveLength(1);
    expect(x.tables.etablissements).toMatchObject([{ nom: "Le Bistrot", pays: "BE" }]);
    expect(x.tables.abonnements).toHaveLength(1);
    expect(Object.keys(x.tables)).toEqual(expect.arrayContaining(["commande_lignes", "journal", "membres", "carte_plats"]));
    expect(Object.keys(x.tables)).not.toContain("evenements");
    for (const lignes of Object.values(x.tables)) for (const l of lignes) for (const colonne of Object.keys(l as object)) expect(colonne).not.toMatch(/hash|empreinte|secret|mot_de_passe|totp|jeton/i);
    expect(JSON.stringify(x)).not.toContain(autre.compteId);
    expect(x.lignes).toBeGreaterThan(10);
    expect((await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT count(*)::int AS n FROM journal WHERE action = 'abonnement.export'`))).rows[0]).toEqual({ n: 1 });
  });
});

describe("l'impayé : un délai avant toute coupure, et jamais l'encaissement (A54-R2)", () => {
  it("ne coupe rien avant la date limite, avertit le gérant, et le paiement remet tout en ordre", async () => {
    const r = await restaurant(), t0 = new Date();
    await f.abonnement.choisirApps(r.ctx, r.e, ["pilotage", "equipe"]);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE abonnements SET essai_fin = ${ajouterJours(r.aujourdhui, -1)}::date`));
    const { limite } = await f.abonnement.marquerImpaye(r.compteId, r.e, { maintenant: t0 });
    expect(limite.getTime()).toBe(t0.getTime() + DELAI_IMPAYE_JOURS * JOUR);
    expect((await f.abonnement.marquerImpaye(r.compteId, r.e, { maintenant: new Date(t0.getTime() + 5 * JOUR) })).limite.getTime()).toBe(limite.getTime()); // le délai ne repart pas à zéro
    expect(await f.abonnement.etat(r.ctx, r.e, t0)).toMatchObject({ etat: "impaye", situation: "impaye-en-delai" });
    // avant la date : rien n'est coupé, même un jour avant
    for (const jours of [0, 5, DELAI_IMPAYE_JOURS - 1]) expect(await entretien(r, new Date(t0.getTime() + jours * JOUR))).toEqual({ coupees: [], reportees: 0 });
    expect(await actives(r)).toEqual(expect.arrayContaining(["controle", "planning"]));
    await f.socle.messagerie.envoyer(1000);
    const m = courrier.dernier(r.email)!;
    expect(m.sujet).toContain("Votre paiement Feedy n'a pas abouti");
    expect(m.corps).toContain("rien n'est coupé");
    expect(m.corps).toContain("l'encaissement de votre salle ne sera jamais bloqué");
    // le paiement arrive : plus aucun délai ne court
    await f.abonnement.marquerPaye(r.compteId, r.e);
    expect(await f.abonnement.etat(r.ctx, r.e)).toMatchObject({ etat: "actif", impayeLimite: null });
    expect(await entretien(r, new Date(t0.getTime() + 30 * JOUR))).toEqual({ coupees: [], reportees: 0 });
    expect(await actives(r)).toEqual(expect.arrayContaining(["controle", "planning"]));
  });
  it("après la date : coupe les apps payantes, garde l'encaissement, et n'attend pas la fin du service pour rien", async () => {
    const r = await restaurant(), t0 = new Date(), apres = new Date(t0.getTime() + (DELAI_IMPAYE_JOURS + 1) * JOUR);
    await f.abonnement.choisirApps(r.ctx, r.e, ["fidelisation", "pilotage"]);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE abonnements SET essai_fin = ${ajouterJours(r.aujourdhui, -1)}::date`));
    await f.abonnement.marquerImpaye(r.compteId, r.e, { maintenant: t0 });
    const enCours = await r.service(false); // une table est ouverte : le service est en cours
    expect(await entretien(r, apres)).toEqual({ coupees: [], reportees: 1 });
    expect(await actives(r)).toEqual(expect.arrayContaining(["avis", "controle", "clients"]));
    await f.addition.encaisser(r.ctx, r.e, enCours, { montant: 1700, moyen: "especes" }); // on encaisse comme d'habitude
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET fermee_le = now() WHERE id = ${enCours}::uuid`));
    const x = await entretien(r, apres);
    expect(x.coupees).toHaveLength(1);
    expect(x.coupees[0]!.apps.sort()).toEqual(modulesDes("fidelisation", "pilotage"));
    const reste = await actives(r);
    expect(reste).toEqual(expect.not.arrayContaining(["avis", "controle"]));
    expect(reste).toEqual(expect.arrayContaining(["addition", "plan-de-salle", "prise-de-commande", "carte", "clients"])); // le socle et l'encaissement restent
    // l'encaissement marche encore après la coupure
    await r.service(true);
    expect((await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT count(*)::int AS n FROM paiements`))).rows[0]).toEqual({ n: 2 });
    // les données de ce qui a été coupé sont restées
    await f.socle.apps.activer(r.ctx, r.e, "avis", { avecCeQuIlFaut: true });
    expect(await f.avis.reglages(r.ctx, r.e)).toMatchObject({ heure: 10 });
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET fermee_le = now() WHERE fermee_le IS NULL`));
    expect(await entretien(r, apres)).toMatchObject({ coupees: [expect.objectContaining({ apps: ["avis"] })] }); // il coupe de nouveau ce qui a été rallumé : l'impayé court toujours
  });
  it("un essai fini sans choix laisse 7 jours avant de couper", async () => {
    const r = await restaurant();
    await f.abonnement.activerApp(r.ctx, r.e, "pilotage", { avecCeQuIlFaut: true });
    const { essaiFin } = await f.abonnement.etat(r.ctx, r.e) as { essaiFin: string };
    const jour = (d: number) => new Date(`${ajouterJours(essaiFin, d)}T12:00:00Z`);
    expect((await f.abonnement.etat(r.ctx, r.e, jour(3)))).toMatchObject({ situation: "essai-termine" });
    expect(await entretien(r, jour(GRACE_ESSAI_JOURS))).toEqual({ coupees: [], reportees: 0 });
    expect(await actives(r)).toContain("controle");
    const coupees = (await entretien(r, jour(GRACE_ESSAI_JOURS + 1))).coupees;
    expect(coupees).toHaveLength(1);
    expect(coupees[0]!.apps.sort()).toEqual(modulesDe("pilotage"));
    expect(await actives(r)).not.toContain("controle");
  });
  it("coupe à la fin de l'accès d'un abonnement résilié, pas avant", async () => {
    const r = await restaurant();
    await f.abonnement.choisirApps(r.ctx, r.e, ["pilotage"]);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE abonnements SET essai_fin = ${ajouterJours(r.aujourdhui, -2)}::date`));
    const { accesJusquAu } = await f.abonnement.resilier(r.ctx, r.e), jour = (d: number) => new Date(`${ajouterJours(accesJusquAu, d)}T12:00:00Z`);
    expect(await entretien(r, jour(0))).toEqual({ coupees: [], reportees: 0 });
    expect((await entretien(r, jour(1))).coupees.map((c) => [...c.apps].sort())).toEqual([modulesDe("pilotage")]);
  });
});

describe("les droits et la séparation", () => {
  it("demande le droit ; un autre restaurant ne voit rien ; l'historique ne se modifie jamais", async () => {
    const r = await restaurant(), autre = await restaurant(), serveur = await membre(r, "serveur"), comptable = await membre(r, "comptable");
    for (const ctx of [serveur, comptable]) {
      expect(await refus(f.abonnement.etat(ctx, r.e))).toMatchObject({ statut: 403, detail: { droit: "abonnement.voir" } });
      expect(await refus(f.abonnement.resilier(ctx, r.e))).toMatchObject({ statut: 403, detail: { droit: "abonnement.gerer" } });
      expect((await refus(f.abonnement.exporterDonnees(ctx, r.e))).statut).toBe(403);
    }
    expect((await refus(f.abonnement.etat(autre.ctx, r.e))).statut).toBe(404);
    expect((await f.abonnement.etat(autre.ctx, autre.e)).commence).toBe(true);
    for (const requete of [sql`UPDATE abonnement_historique SET mensuel = 0`, sql`DELETE FROM abonnement_historique`])
      expect(await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(requete)).then(() => "accepté", codePg)).toBe("42501");
  });
});

describe("les prix et les états, sans base de données", () => {
  it("n'utilise dans les forfaits et les prix que des apps qui existent (les prix sont un exemple à fixer)", () => {
    const cles = OFFRES.map((o) => o.cle);
    expect(Object.keys(TARIFS_EXEMPLE.prixOffres).sort()).toEqual([...cles].sort()); // un prix pour chacune des neuf apps, et rien d'autre
    expect(TARIFS_EXEMPLE.prixSocle).toBeGreaterThan(0);
    for (const [cle, forfait] of Object.entries(TARIFS_EXEMPLE.forfaits)) {
      expect(new Set(forfait.offres).size, cle).toBe(forfait.offres.length);
      for (const a of forfait.offres) expect(cles.includes(a), `${cle} : ${a}`).toBe(true);
    }
    expect(Object.keys(TARIFS_EXEMPLE.forfaits)).toEqual(["essentiel", "service", "complet"]);
    const { essentiel, service, complet } = TARIFS_EXEMPLE.forfaits;
    expect(essentiel!.offres).toEqual([]); // le socle seul
    expect(essentiel!.prix).toBe(TARIFS_EXEMPLE.prixSocle);
    expect(service!.offres).toEqual(["caisse", "qr-a-table", "reservations"]);
    expect(complet!.offres.sort()).toEqual([...cles].sort());
    expect(essentiel!.prix < service!.prix && service!.prix < complet!.prix).toBe(true);
    // un forfait coûte moins que les mêmes apps à la carte
    for (const f of [service!, complet!]) expect(f.prix).toBeLessThan(prixMensuel({ formule: "carte", offres: f.offres }, TARIFS_EXEMPLE).mensuel);
  });
  it("calcule le prix d'un mois, au prorata des jours, en centimes entiers", () => {
    expect(prixMensuel({ formule: "forfait", forfait: "service", offres: [] }, TARIFS_EXEMPLE).mensuel).toBe(5900);
    const carte = prixMensuel({ formule: "carte", offres: ["caisse", "reservations"] }, TARIFS_EXEMPLE);
    expect(carte.mensuel).toBe(5600); // le socle, plus chaque app choisie
    expect(carte.lignes.map((l) => l.cle)).toEqual(["socle", "caisse", "reservations"]);
    expect(prixMensuel({ formule: "carte", offres: [] }, TARIFS_EXEMPLE).mensuel).toBe(2900);
    expect(prixMensuel({ formule: null, offres: [] }, TARIFS_EXEMPLE)).toEqual({ mensuel: 0, lignes: [] });
    expect(() => prixMensuel({ formule: "forfait", forfait: "x", offres: [] }, TARIFS_EXEMPLE)).toThrow("n'existe pas");
    expect(() => prixMensuel({ formule: "carte", offres: ["avis"] }, TARIFS_EXEMPLE)).toThrow("n'existe pas");
    expect(() => prixMensuel({ formule: "carte", offres: ["socle"] }, TARIFS_EXEMPLE)).toThrow("n'existe pas");
    expect(coutDuMois([{ du: "2026-01-01", mensuel: 1900 }], "2026-11")).toEqual({ mois: "2026-11", total: 1900, jours: 30, joursFactures: 30 });
    // 10 jours à 30,00 € puis 20 jours à 60,00 € dans un mois de 30 jours : (3000 × 10 + 6000 × 20) / 30
    expect(coutDuMois([{ du: "2026-11-01", mensuel: 3000 }, { du: "2026-11-11", mensuel: 6000 }], "2026-11").total).toBe(5000);
    expect(coutDuMois([{ du: "2026-11-01", mensuel: 0 }, { du: "2026-11-21", mensuel: 3000 }], "2026-11")).toMatchObject({ total: 1000, joursFactures: 10 }); // la fin d'un essai
    expect(coutDuMois([{ du: "2026-11-01", mensuel: 3000 }, { du: "2026-12-01", mensuel: 0 }], "2026-11").total).toBe(3000); // la résiliation commence le mois suivant
    expect(coutDuMois([{ du: "2026-11-01", mensuel: 3000 }, { du: "2026-11-16", mensuel: 1000 }, { du: "2026-11-16", mensuel: 2000 }], "2026-11").total).toBe(2500); // à date égale, le dernier décidé l'emporte
    expect(coutDuMois([{ du: "2026-12-01", mensuel: 3000 }], "2026-11").total).toBe(0);
    expect(Number.isInteger(coutDuMois([{ du: "2026-02-01", mensuel: 1999 }, { du: "2026-02-10", mensuel: 777 }], "2026-02").total)).toBe(true);
  });
  it("ne laisse couper que les situations échues, jamais avant (règle A54-R2)", () => {
    const t = new Date("2026-11-14T12:00:00Z"), auj = "2026-11-14", base = { formule: null, essaiFin: null, impayeLimite: null, accesJusquAu: null };
    expect(situation({ ...base, etat: "actif" }, t, auj)).toBe("actif");
    expect(situation({ ...base, etat: "impaye", impayeLimite: new Date("2026-11-14T12:00:01Z") }, t, auj)).toBe("impaye-en-delai");
    expect(situation({ ...base, etat: "impaye", impayeLimite: t }, t, auj)).toBe("impaye-a-couper");
    expect(situation({ ...base, etat: "essai", essaiFin: "2026-11-14" }, t, auj)).toBe("essai");
    expect(situation({ ...base, etat: "essai", essaiFin: "2026-11-13" }, t, auj)).toBe("essai-termine");
    expect(situation({ ...base, etat: "essai", essaiFin: "2026-11-06" }, t, auj)).toBe("essai-a-couper");
    expect(situation({ ...base, etat: "essai", essaiFin: "2026-11-06", formule: "carte" }, t, auj)).toBe("actif"); // un choix a été fait : la formule prend le relais
    expect(situation({ ...base, etat: "resilie", accesJusquAu: "2026-11-14" }, t, auj)).toBe("resilie-en-cours");
    expect(situation({ ...base, etat: "resilie", accesJusquAu: "2026-11-13" }, t, auj)).toBe("resilie-a-couper");
    expect(["essai", "essai-termine", "actif", "impaye-en-delai", "resilie-en-cours"].some((s) => doitCouper(s as never))).toBe(false);
  });
  it("coupe d'abord les apps dont plus rien ne dépend", () => {
    const dependantes = (c: string) => ({ clients: ["avis"], avis: [], chiffres: ["brief-du-jour"], "brief-du-jour": [] }[c] ?? []);
    expect(ordreDeCoupure(["clients", "avis", "chiffres", "brief-du-jour"], dependantes)).toEqual(["avis", "brief-du-jour", "clients", "chiffres"]);
    expect(() => ordreDeCoupure(["a", "b"], (c) => (c === "a" ? ["b"] : ["a"]))).toThrow("en boucle");
  });
});
