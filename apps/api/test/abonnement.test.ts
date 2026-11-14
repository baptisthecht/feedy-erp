/** L'Abonnement (A54), contre une vraie base : essai, forfait ou apps une à une, coupure qui respecte les dépendances, résiliation, export, et surtout l'impayé qui ne coupe rien avant sa date. */
import "reflect-metadata";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { coutDuMois, doitCouper, ordreDeCoupure, prixMensuel, situation } from "../src/apps/abonnement/abonnement.calcul.js";
import { DELAI_IMPAYE_JOURS, ESSAI_JOURS, GRACE_ESSAI_JOURS, TARIFS_EXEMPLE } from "../src/apps/abonnement/tarifs.js";
import { ajouterJours, momentLocal } from "../src/apps/gestion/periode.js";
import { MANIFESTES } from "../src/apps/manifestes.js";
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
    expect((await refus(f.abonnement.activerApp(r.ctx, r.e, "chiffres"))).code).toBe("pas-d-abonnement");
    const { essaiFin } = await f.abonnement.demarrerEssai(r.ctx, r.e);
    expect(essaiFin).toBe(ajouterJours(r.aujourdhui, ESSAI_JOURS - 1));
    expect((await refus(f.abonnement.demarrerEssai(r.ctx, r.e))).code).toBe("deja-commence");
    await f.abonnement.activerApp(r.ctx, r.e, "chiffres");
    await f.abonnement.activerApp(r.ctx, r.e, "controle");
    const x = await f.abonnement.etat(r.ctx, r.e);
    expect(x).toMatchObject({ etat: "essai", situation: "essai", formule: null, prixMensuel: 0, coutDuMois: { total: 0 } });
    expect(x.appsActives).toEqual(expect.arrayContaining(["chiffres", "controle"]));
    expect(x.mention).toContain("exemple");
    expect(x.appsActives).not.toContain("abonnement"); // on s'abonne sans avoir à activer quoi que ce soit
  });
});

describe("un forfait, ou des apps une à une (A54-F5, F6)", () => {
  it("choisit un forfait : ses apps sont activées avec celles dont elles ont besoin, le prix ne commence qu'après l'essai", async () => {
    const r = await restaurant();
    const x = await f.abonnement.choisirForfait(r.ctx, r.e, "essentiel");
    expect(x).toMatchObject({ formule: "forfait", forfait: "essentiel", mensuel: 1900, coupees: [] });
    expect(await actives(r)).toEqual(expect.arrayContaining(["chiffres", "clients", "avis"]));
    const pendant = await f.abonnement.etat(r.ctx, r.e);
    expect(pendant).toMatchObject({ etat: "essai", formule: "forfait", forfait: "essentiel", prixMensuel: 1900, coutDuMois: { total: 0 } });
    // bien après l'essai, le mois entier vaut le prix du forfait
    const plusTard = new Date(Date.now() + (ESSAI_JOURS + 40) * JOUR);
    expect((await f.abonnement.etat(r.ctx, r.e, plusTard))).toMatchObject({ situation: "actif", coutDuMois: { total: 1900, joursFactures: expect.any(Number) } });
    expect((await refus(f.abonnement.choisirForfait(r.ctx, r.e, "luxe"))).statut).toBe(404);
    const o = await f.abonnement.offres(r.ctx, r.e);
    expect(o.mention).toContain("exemple");
    expect(o.forfaits.map((x) => x.cle)).toEqual(["essentiel", "gestion", "complet"]);
    expect(o.apps.find((a) => a.cle === "chiffres")).toMatchObject({ prix: 800 });
    expect(o.apps.some((a) => a.cle === "carte" || a.cle === "abonnement")).toBe(false); // ce qui est compris n'a pas de prix
  });
  it("passe du forfait à la carte et inversement, sans rien couper par surprise (A54-F6, règle A54-R1)", async () => {
    const r = await restaurant();
    await f.abonnement.choisirForfait(r.ctx, r.e, "essentiel");
    const refuse = await refus(f.abonnement.choisirApps(r.ctx, r.e, ["chiffres"]));
    expect(refuse).toMatchObject({ statut: 409, code: "apps-a-couper" });
    expect((refuse.detail!.apps as string[]).sort()).toEqual(["avis", "clients"]);
    expect(await actives(r)).toEqual(expect.arrayContaining(["avis", "clients"])); // rien n'a bougé
    const x = await f.abonnement.choisirApps(r.ctx, r.e, ["chiffres"], { couper: true });
    expect(x).toMatchObject({ formule: "carte", apps: ["chiffres"], mensuel: 800 });
    expect(x.coupees.sort()).toEqual(["avis", "clients"]);
    expect(await actives(r)).toEqual(expect.not.arrayContaining(["avis"]));
    // retour au forfait : ses apps reviennent
    await f.abonnement.choisirForfait(r.ctx, r.e, "essentiel");
    expect(await actives(r)).toEqual(expect.arrayContaining(["chiffres", "clients", "avis"]));
    expect((await f.abonnement.etat(r.ctx, r.e)).prixMensuel).toBe(1900);
  });
  it("à la carte, une app avec celles dont elle a besoin : les deux se paient, la seconde est dite nécessaire", async () => {
    const r = await restaurant();
    const x = await f.abonnement.choisirApps(r.ctx, r.e, ["avis"]);
    expect(x.apps.sort()).toEqual(["avis", "clients"]);
    expect(x.lignes.map((l) => [l.cle, l.montant, l.role]).sort()).toEqual([["avis", 600, "choisie"], ["clients", 600, "necessaire"]]);
    expect(x.mensuel).toBe(1200);
    expect((await refus(f.abonnement.choisirApps(r.ctx, r.e, ["carte"]))).code).toBe("app-comprise");
    expect((await refus(f.abonnement.choisirApps(r.ctx, r.e, ["nexistepas"]))).statut).toBe(404);
  });
});

describe("activer ou couper une app (A54-F7, A54-C1)", () => {
  it("à la carte : l'app sert tout de suite, ses besoins sont proposés avec, le prix suit, couper garde les données", async () => {
    const r = await restaurant();
    await f.abonnement.choisirApps(r.ctx, r.e, []);
    const manque = await refus(f.abonnement.activerApp(r.ctx, r.e, "avis"));
    expect(manque).toMatchObject({ code: "apps-manquantes", detail: { manquent: ["clients"] } });
    const x = await f.abonnement.activerApp(r.ctx, r.e, "avis", { avecCeQuIlFaut: true });
    expect(x).toMatchObject({ activees: ["clients", "avis"], formule: "carte", prixMensuel: 1200 });
    expect((await f.avis.reglages(r.ctx, r.e)).heure).toBe(10); // elle sert tout de suite
    await f.avis.regler(r.ctx, r.e, { heure: 18 });
    expect(await refus(f.abonnement.couperApp(r.ctx, r.e, "clients"))).toMatchObject({ code: "app-utilisee" }); // avis en a besoin
    expect(await f.abonnement.couperApp(r.ctx, r.e, "avis")).toMatchObject({ coupee: "avis", prixMensuel: 600 });
    expect((await refus(f.avis.reglages(r.ctx, r.e))).code).toBe("app-coupee");
    await f.abonnement.activerApp(r.ctx, r.e, "avis");
    expect((await f.avis.reglages(r.ctx, r.e)).heure).toBe(18); // les données étaient restées
  });
  it("dans un forfait : une app payante qui n'en fait pas partie est refusée, une app comprise passe", async () => {
    const r = await restaurant();
    await f.abonnement.choisirForfait(r.ctx, r.e, "essentiel");
    expect(await refus(f.abonnement.activerApp(r.ctx, r.e, "comptabilite", { avecCeQuIlFaut: true }))).toMatchObject({ code: "hors-forfait", detail: { apps: ["comptabilite"] } });
    expect(await actives(r)).toEqual(expect.not.arrayContaining(["comptabilite"]));
    expect((await f.abonnement.activerApp(r.ctx, r.e, "reservations", { avecCeQuIlFaut: true }).catch((e) => e)).code).toBe("hors-forfait");
    await f.abonnement.choisirForfait(r.ctx, r.e, "gestion");
    expect(await actives(r)).toEqual(expect.arrayContaining(["comptabilite", "reservations", "factures"]));
    expect((await f.abonnement.etat(r.ctx, r.e)).prixMensuel).toBe(3900);
  });
});

describe("résilier et partir avec ses données (A54-F8, F9)", () => {
  it("résilie sans appeler personne : accès jusqu'à la fin de l'essai, apps encore en marche, prix arrêté ensuite", async () => {
    const r = await restaurant();
    await f.abonnement.choisirApps(r.ctx, r.e, ["chiffres"]);
    const { accesJusquAu, donnees } = await f.abonnement.resilier(r.ctx, r.e);
    expect(accesJusquAu).toBe(ajouterJours(r.aujourdhui, ESSAI_JOURS - 1)); // en essai : jusqu'à la fin de l'essai
    expect(donnees).toContain("données");
    expect((await refus(f.abonnement.resilier(r.ctx, r.e))).code).toBe("deja-resilie");
    expect(await f.abonnement.etat(r.ctx, r.e)).toMatchObject({ etat: "resilie", situation: "resilie-en-cours", accesJusquAu });
    expect(await actives(r)).toContain("chiffres"); // rien n'est coupé avant la fin de l'accès
    // le prix choisi pendant l'essai ne démarre jamais : la résiliation, décidée après, l'arrête
    expect((await f.abonnement.etat(r.ctx, r.e, new Date(Date.now() + (ESSAI_JOURS + 40) * JOUR))).coutDuMois?.total).toBe(0);
    expect((await refus(f.abonnement.activerApp(r.ctx, r.e, "controle"))).code).toBe("abonnement-resilie");
    // on peut revenir en choisissant une formule
    await f.abonnement.choisirForfait(r.ctx, r.e, "essentiel");
    expect(await f.abonnement.etat(r.ctx, r.e)).toMatchObject({ etat: "essai", accesJusquAu: null, formule: "forfait" });
  });
  it("un abonnement actif résilié garde son accès jusqu'à la fin du mois, et ne paie pas le mois suivant", async () => {
    const r = await restaurant();
    await f.abonnement.choisirForfait(r.ctx, r.e, "gestion");
    await f.socle.base.pourCompte(r.compteId, async (tx) => { // l'essai est fini, le forfait court depuis le début du mois
      await tx.execute(sql`UPDATE abonnements SET etat = 'actif', essai_fin = ${ajouterJours(r.aujourdhui, -2)}::date`);
      await tx.execute(sql`INSERT INTO abonnement_historique (compte_id, etablissement_id, sorte, tarifaire, depuis, mensuel) VALUES (${r.compteId}::uuid, ${r.e}::uuid, 'forfait', true, ${`${r.aujourdhui.slice(0, 7)}-01`}::date, 3900)`);
    });
    const { accesJusquAu } = await f.abonnement.resilier(r.ctx, r.e);
    expect(accesJusquAu).toBe(ajouterJours(`${ajouterJours(r.aujourdhui.slice(0, 7) + "-28", 5).slice(0, 7)}-01`, -1)); // le dernier jour du mois en cours
    const x = await f.abonnement.etat(r.ctx, r.e, new Date(`${accesJusquAu}T12:00:00Z`));
    expect(x).toMatchObject({ etat: "resilie", situation: "resilie-en-cours" });
    expect(x.coutDuMois?.total).toBe(3900); // le mois en cours reste dû en entier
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
    await f.abonnement.choisirApps(r.ctx, r.e, ["chiffres", "controle"]);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE abonnements SET essai_fin = ${ajouterJours(r.aujourdhui, -1)}::date`));
    const { limite } = await f.abonnement.marquerImpaye(r.compteId, r.e, { maintenant: t0 });
    expect(limite.getTime()).toBe(t0.getTime() + DELAI_IMPAYE_JOURS * JOUR);
    expect((await f.abonnement.marquerImpaye(r.compteId, r.e, { maintenant: new Date(t0.getTime() + 5 * JOUR) })).limite.getTime()).toBe(limite.getTime()); // le délai ne repart pas à zéro
    expect(await f.abonnement.etat(r.ctx, r.e, t0)).toMatchObject({ etat: "impaye", situation: "impaye-en-delai" });
    // avant la date : rien n'est coupé, même un jour avant
    for (const jours of [0, 5, DELAI_IMPAYE_JOURS - 1]) expect(await entretien(r, new Date(t0.getTime() + jours * JOUR))).toEqual({ coupees: [], reportees: 0 });
    expect(await actives(r)).toEqual(expect.arrayContaining(["chiffres", "controle"]));
    await f.socle.messagerie.envoyer(1000);
    const m = courrier.dernier(r.email)!;
    expect(m.sujet).toContain("Votre paiement Feedy n'a pas abouti");
    expect(m.corps).toContain("rien n'est coupé");
    expect(m.corps).toContain("l'encaissement de votre salle ne sera jamais bloqué");
    // le paiement arrive : plus aucun délai ne court
    await f.abonnement.marquerPaye(r.compteId, r.e);
    expect(await f.abonnement.etat(r.ctx, r.e)).toMatchObject({ etat: "actif", impayeLimite: null });
    expect(await entretien(r, new Date(t0.getTime() + 30 * JOUR))).toEqual({ coupees: [], reportees: 0 });
    expect(await actives(r)).toEqual(expect.arrayContaining(["chiffres", "controle"]));
  });
  it("après la date : coupe les apps payantes, garde l'encaissement, et n'attend pas la fin du service pour rien", async () => {
    const r = await restaurant(), t0 = new Date(), apres = new Date(t0.getTime() + (DELAI_IMPAYE_JOURS + 1) * JOUR);
    await f.abonnement.choisirApps(r.ctx, r.e, ["avis", "chiffres"]);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE abonnements SET essai_fin = ${ajouterJours(r.aujourdhui, -1)}::date`));
    await f.abonnement.marquerImpaye(r.compteId, r.e, { maintenant: t0 });
    const enCours = await r.service(false); // une table est ouverte : le service est en cours
    expect(await entretien(r, apres)).toEqual({ coupees: [], reportees: 1 });
    expect(await actives(r)).toEqual(expect.arrayContaining(["avis", "chiffres", "clients"]));
    await f.addition.encaisser(r.ctx, r.e, enCours, { montant: 1700, moyen: "especes" }); // on encaisse comme d'habitude
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET fermee_le = now() WHERE id = ${enCours}::uuid`));
    const x = await entretien(r, apres);
    expect(x.coupees).toHaveLength(1);
    expect(x.coupees[0]!.apps.sort()).toEqual(["avis", "chiffres", "clients"]);
    const reste = await actives(r);
    expect(reste).toEqual(expect.not.arrayContaining(["avis", "chiffres", "clients"]));
    expect(reste).toEqual(expect.arrayContaining(["addition", "plan-de-salle", "prise-de-commande", "carte"]));
    // l'encaissement marche encore après la coupure
    await r.service(true);
    expect((await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT count(*)::int AS n FROM paiements`))).rows[0]).toEqual({ n: 2 });
    // les données de ce qui a été coupé sont restées
    await f.socle.apps.activer(r.ctx, r.e, "avis", { avecCeQuIlFaut: true });
    expect(await f.avis.reglages(r.ctx, r.e)).toMatchObject({ heure: 10 });
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET fermee_le = now() WHERE fermee_le IS NULL`));
    expect(await entretien(r, apres)).toMatchObject({ coupees: [expect.objectContaining({ apps: ["avis", "clients"] })] }); // il coupe de nouveau ce qui a été rallumé : l'impayé court toujours
  });
  it("un essai fini sans choix laisse 7 jours avant de couper", async () => {
    const r = await restaurant();
    await f.abonnement.activerApp(r.ctx, r.e, "chiffres");
    const { essaiFin } = await f.abonnement.etat(r.ctx, r.e) as { essaiFin: string };
    const jour = (d: number) => new Date(`${ajouterJours(essaiFin, d)}T12:00:00Z`);
    expect((await f.abonnement.etat(r.ctx, r.e, jour(3)))).toMatchObject({ situation: "essai-termine" });
    expect(await entretien(r, jour(GRACE_ESSAI_JOURS))).toEqual({ coupees: [], reportees: 0 });
    expect(await actives(r)).toContain("chiffres");
    expect((await entretien(r, jour(GRACE_ESSAI_JOURS + 1))).coupees).toEqual([{ etablissementId: r.e, apps: ["chiffres"] }]);
    expect(await actives(r)).not.toContain("chiffres");
  });
  it("coupe à la fin de l'accès d'un abonnement résilié, pas avant", async () => {
    const r = await restaurant();
    await f.abonnement.choisirApps(r.ctx, r.e, ["chiffres"]);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE abonnements SET essai_fin = ${ajouterJours(r.aujourdhui, -2)}::date`));
    const { accesJusquAu } = await f.abonnement.resilier(r.ctx, r.e), jour = (d: number) => new Date(`${ajouterJours(accesJusquAu, d)}T12:00:00Z`);
    expect(await entretien(r, jour(0))).toEqual({ coupees: [], reportees: 0 });
    expect((await entretien(r, jour(1))).coupees).toEqual([{ etablissementId: r.e, apps: ["chiffres"] }]);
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
  it("n'utilise dans les forfaits que des apps qui existent et qui se paient (les prix sont un exemple à fixer)", () => {
    const payantes = new Set(MANIFESTES.filter((m) => m.phase >= 2 && !m.toujoursActive && m.cle !== "abonnement").map((m) => m.cle));
    for (const [cle, forfait] of Object.entries(TARIFS_EXEMPLE.forfaits)) {
      expect(new Set(forfait.apps).size, cle).toBe(forfait.apps.length);
      for (const a of forfait.apps) expect(payantes.has(a), `${cle} : ${a}`).toBe(true);
    }
    for (const cle of Object.keys(TARIFS_EXEMPLE.prixApps)) expect(payantes.has(cle), cle).toBe(true);
    const moins = (a: string, b: string) => TARIFS_EXEMPLE.forfaits[a]!.prix < TARIFS_EXEMPLE.forfaits[b]!.prix;
    expect(moins("essentiel", "gestion") && moins("gestion", "complet")).toBe(true);
  });
  it("calcule le prix d'un mois, au prorata des jours, en centimes entiers", () => {
    expect(prixMensuel({ formule: "forfait", forfait: "gestion", apps: [] }, TARIFS_EXEMPLE).mensuel).toBe(3900);
    expect(prixMensuel({ formule: "carte", apps: ["chiffres", "avis"] }, TARIFS_EXEMPLE).mensuel).toBe(1400);
    expect(prixMensuel({ formule: null, apps: [] }, TARIFS_EXEMPLE)).toEqual({ mensuel: 0, lignes: [] });
    expect(() => prixMensuel({ formule: "forfait", forfait: "x", apps: [] }, TARIFS_EXEMPLE)).toThrow("n'existe pas");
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
