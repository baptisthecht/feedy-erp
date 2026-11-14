/** Chiffres (A36), Contrôle (A43), Analyse de la carte (A42) et Brief du jour (A40), contre une vraie base. */
import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ajouterJours, momentLocal } from "../src/apps/gestion/periode.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { Refus } from "../src/socle/erreurs.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
const courrier = new TransportMemoire();
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
const APPS = ["commande-a-table", "paiement-a-table", "service", "plan-de-salle", "chiffres", "controle", "analyse-de-la-carte", "brief-du-jour"];
/** Un restaurant neuf, prêt pour le service, avec les quatre apps de pilotage. */
async function restaurant(apps = APPS) {
  const email = `gestion${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of apps) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  const frites = await f.carte.creerIngredient(ctx, e, { nom: "Pommes de terre" });
  const entrees = await f.carte.creerCategorie(ctx, e, "Entrées"), plats = await f.carte.creerCategorie(ctx, e, "Plats");
  const p = {
    burrata: await f.carte.creerPlat(ctx, e, { nom: "Burrata", prixSurPlace: 1400, categorieId: entrees, poste: "froid" }),
    tartare: await f.carte.creerPlat(ctx, e, { nom: "Tartare de bœuf", prixSurPlace: 1950, categorieId: plats, poste: "froid",
      groupes: [{ nom: "Accompagnement", choixMin: 1, options: [{ nom: "Frites maison", ingredientId: frites }, { nom: "Salade verte" }, { nom: "Frites et salade", supplement: 200, ingredientId: frites }] }] }),
    blanquette: await f.carte.creerPlat(ctx, e, { nom: "Blanquette de veau", prixSurPlace: 1700, categorieId: plats, poste: "chaud" }),
    curry: await f.carte.creerPlat(ctx, e, { nom: "Curry de légumes", prixSurPlace: 1600, categorieId: plats, poste: "chaud" }),
    eau: await f.carte.creerPlat(ctx, e, { nom: "Eau pétillante", prixSurPlace: 700, familleTva: "boisson", poste: "bar" }),
    vin: await f.carte.creerPlat(ctx, e, { nom: "Côtes-du-rhône, le verre", prixSurPlace: 650, familleTva: "alcool", poste: "bar" }),
  };
  const carte = await f.carte.carte(ctx, e);
  const option = (nom: string) => carte.flatMap((x) => x.groupes.flatMap((g) => g.options)).find((o) => o.nom === nom)!.id;
  const t12 = await f.plan.creerTable(ctx, e, { nom: "12", places: 4 }), t7 = await f.plan.creerTable(ctx, e, { nom: "7" }), t3 = await f.plan.creerTable(ctx, e, { nom: "3" });
  return { ...r, email, ctx, e, p, frites, option, t12, t7, t3, aujourdhui: momentLocal(new Date(), "Europe/Brussels").date };
}
type R = Awaited<ReturnType<typeof restaurant>>;
async function membre(r: R, role: string, nom = "Karim"): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom, email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
/** La table 12 des maquettes : trois couverts, 88,50 €, tout envoyé en cuisine. */
async function table12(r: R, ctx = r.ctx) {
  const c = await f.plan.ouvrir(ctx, r.e, r.t12.id, 3);
  const a = (platId: string, plus: object = {}) => f.commandes.ajouter(ctx, r.e, c, { platId, ...plus });
  const l = { burrata: await a(r.p.burrata), tartare: await a(r.p.tartare, { options: [r.option("Frites et salade")], couvert: 1 }), blanquette: await a(r.p.blanquette, { couvert: 2 }), curry: await a(r.p.curry, { couvert: 3 }),
    eau: await a(r.p.eau), vin: await a(r.p.vin, { quantite: 2 }) };
  await f.commandes.envoyer(ctx, r.e, c);
  return { c, l };
}
/** La table 7 : une burrata, un curry, une eau, envoyés en cuisine. */
async function table7(r: R, ctx = r.ctx) {
  const c = await f.plan.ouvrir(ctx, r.e, r.t7.id, 2);
  const l = { burrata: await f.commandes.ajouter(ctx, r.e, c, { platId: r.p.burrata }), curry: await f.commandes.ajouter(ctx, r.e, c, { platId: r.p.curry }), eau: await f.commandes.ajouter(ctx, r.e, c, { platId: r.p.eau }) };
  await f.commandes.envoyer(ctx, r.e, c);
  return { c, l };
}
/** Une soirée complète : la 12 de Karim avec 10 % de remise et un pourboire, la 7 avec un plat offert et un plat annulé. */
async function soiree(r: R) {
  const karim = await membre(r, "serveur");
  const { c: c12, l: l12 } = await table12(r, karim), { c: c7, l: l7 } = await table7(r);
  await f.addition.remise(r.ctx, r.e, c12, { sorte: "pourcent", valeur: 10, raison: "Habitués" });
  await f.addition.offrir(r.ctx, r.e, c7, l7.burrata, "Longue attente");
  await f.commandes.retirer(r.ctx, r.e, c7, l7.curry, "Erreur de saisie");
  await f.addition.encaisser(karim, r.e, c12, { montant: 7965, moyen: "carte", pourboire: 500 });
  await f.addition.encaisser(r.ctx, r.e, c7, { montant: 700, moyen: "especes" });
  return { karim, c12, l12, c7, l7 };
}
/** Fait reculer une commande dans le temps, comme si elle avait été ouverte plus tôt. */
const reculer = (r: R, commandeId: string, intervalle: string) => f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET ouverte_le = ouverte_le - ${intervalle}::interval WHERE id = ${commandeId}::uuid`));
const somme = <T>(l: T[], g: (x: T) => number) => l.reduce((t, x) => t + g(x), 0);

beforeAll(() => { f = creerFeedy(URL_APP, { transport: courrier, urlEquipe: "https://equipe.exemple" }); });
afterAll(() => f.socle.base.fermer());

describe("Chiffres (A36)", () => {
  it("le chiffre du jour est égal, au centime, au total des additions, toutes taxes et hors taxes (A36-R1, A36-C1)", async () => {
    const r = await restaurant(), { c12, c7 } = await soiree(r);
    const tickets = [(await f.commandes.commande(r.ctx, r.e, c12)).addition, (await f.commandes.commande(r.ctx, r.e, c7)).addition];
    const { chiffres, periode } = await f.chiffres.voir(r.ctx, r.e);
    expect(periode).toEqual({ du: r.aujourdhui, au: r.aujourdhui });
    expect(tickets.map((t) => t.total)).toEqual([7965, 700]);
    expect(chiffres.resume.total.ttc).toBe(somme(tickets, (t) => t.total));
    expect(chiffres.resume.total.tva).toBe(somme(tickets, (t) => somme(t.tva, (x) => x.tva)));
    expect(chiffres.resume.total.ht).toBe(somme(tickets, (t) => somme(t.tva, (x) => x.ht)));
    // le détail par taux de TVA est celui des tickets, taux par taux
    for (const x of chiffres.parTaux) expect(x.tva).toBe(somme(tickets, (t) => t.tva.find((y) => y.taux === x.taux)?.tva ?? 0));
    expect(chiffres.resume).toMatchObject({ additions: 2, couverts: 5, pourboires: 500, encaisse: 8665, resteAPayer: 0, remises: { nombre: 1, montant: 885 }, offerts: { nombre: 1, montant: 1400 }, annulations: { nombre: 1, montant: 1600 } });
    // les mêmes chiffres que l'app Service, qui les calcule de son côté
    expect((await f.service.vue(r.ctx, r.e)).chiffres).toMatchObject({ couverts: chiffres.resume.couverts, encaisse: chiffres.resume.encaisse, pourboires: chiffres.resume.pourboires });
  });
  it("par jour, service, catégorie, plat, serveur, moyen de paiement ; et chaque chiffre descend jusqu'à ses additions (A36-F1, A36-F7, A36-R2)", async () => {
    const r = await restaurant(), { karim, c12 } = await soiree(r);
    const { chiffres: c } = await f.chiffres.voir(r.ctx, r.e);
    expect(c.parJour).toEqual([expect.objectContaining({ jour: r.aujourdhui, ttc: 8665, additions: 2, couverts: 5 })]);
    expect(c.parServeur.map((s) => [s.nom, s.ttc, s.additions])).toEqual([["Karim", 7965, 1], ["Inès", 700, 1]]);
    expect(c.parMoyen).toEqual([{ moyen: "carte", nombre: 1, montant: 7965, pourboires: 500 }, { moyen: "especes", nombre: 1, montant: 700, pourboires: 0 }]);
    expect(c.parCategorie.map((x) => x.categorie).sort()).toEqual(["Entrées", "Plats", "Sans catégorie"]);
    expect(c.parPlat.find((p) => p.nom === "Côtes-du-rhône, le verre")).toMatchObject({ quantite: 2, ttc: 1170 }); // 13,00 € moins 10 %
    expect(somme(c.parService, (s) => s.ttc)).toBe(8665);
    const plats = await f.chiffres.additions(r.ctx, r.e, { categorie: "Plats" });
    expect(plats.total.ttc).toBe(c.parCategorie.find((x) => x.categorie === "Plats")!.ttc);
    expect(plats.additions).toEqual([expect.objectContaining({ commandeId: c12, table: "12", serveur: "Karim", ttc: 7965, remise: 885, reglee: true })]);
    const deKarim = await f.chiffres.additions(r.ctx, r.e, { serveurId: karim.membreId });
    expect([deKarim.total.ttc, deKarim.additions.length]).toEqual([7965, 1]);
    expect((await f.chiffres.additions(r.ctx, r.e, { moyen: "especes" })).total.encaisse).toBe(700);
  });
  it("les périodes suivent le fuseau de l'établissement, et deux périodes se comparent (A36-F5, A36-F6)", async () => {
    const r = await restaurant(), { c } = await table12(r), { c: c7 } = await table7(r);
    // la table 12 passe au 10 novembre, 23 h 30 en temps universel : à Bruxelles, c'est déjà le 11
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET ouverte_le = '2026-11-10T23:30:00Z' WHERE id = ${c}::uuid`));
    expect((await f.chiffres.voir(r.ctx, r.e, { du: "2026-11-10" })).chiffres.resume.total.ttc).toBe(0);
    const le11 = await f.chiffres.voir(r.ctx, r.e, { du: "2026-11-11" });
    expect(le11.chiffres.resume.total.ttc).toBe(8850);
    expect(le11.chiffres.parService.map((s) => s.service)).toEqual(["soir"]); // minuit et demi : encore le service du soir
    // la table 7 recule de sept jours : c'est le même jour de la semaine dernière
    await reculer(r, c7, "7 days");
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET ouverte_le = now() WHERE id = ${c}::uuid`));
    const compare = await f.chiffres.voir(r.ctx, r.e, { compare: "semaine" });
    expect(compare.comparaison).toMatchObject({ periode: { du: ajouterJours(r.aujourdhui, -7), au: ajouterJours(r.aujourdhui, -7) }, resume: { total: { ttc: 3700 } }, ecarts: { chiffre: { valeur: 5150, pourcent: 139.2 }, couverts: { valeur: 1 } } });
    const libre = await f.chiffres.voir(r.ctx, r.e, { du: ajouterJours(r.aujourdhui, -7), au: r.aujourdhui, du2: "2026-01-01", au2: "2026-01-07" });
    expect(libre.chiffres.resume.total.ttc).toBe(12550);
    expect(libre.chiffres.parJour).toHaveLength(8);
    expect(libre.comparaison!.ecarts.chiffre).toEqual({ valeur: 12550, pourcent: null });
    expect(await refus(f.chiffres.voir(r.ctx, r.e, { du: "11/11/2026" }))).toMatchObject({ code: "periode-invalide", message: "Indiquez les dates sous la forme 2026-11-14." });
  });
  it("le tableau de bord du jour : objectifs et même jour de la semaine dernière (A36-F12)", async () => {
    const r = await restaurant();
    await soiree(r);
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { chiffres: { objectifJour: 10000, objectifTicketMoyen: 4000 } } });
    const j = await f.chiffres.jour(r.ctx, r.e);
    expect(j).toMatchObject({ jour: r.aujourdhui, resume: { total: { ttc: 8665 } }, objectifs: { chiffreDuJour: { atteint: false, manque: 1335, pourcent: 87 }, ticketMoyen: { atteint: true } },
      semaineDerniere: { jour: ajouterJours(r.aujourdhui, -7), resume: { total: { ttc: 0 } }, ecarts: { chiffre: { valeur: 8665, pourcent: null } } } });
  });
  it("deux tables réunies font une seule visite : la commande absorbée ne compte ni dans les couverts ni dans le ticket moyen", async () => {
    const r = await restaurant(), { c } = await table12(r), { c: c7 } = await table7(r);
    await f.plan.joindre(r.ctx, r.e, c, r.t7.id);
    const { chiffres } = await f.chiffres.voir(r.ctx, r.e);
    expect(chiffres.resume).toMatchObject({ additions: 1, couverts: 5, total: { ttc: 12550 }, ticketMoyen: { parAddition: { ttc: 12550 }, parCouvert: { ttc: 2510 } } });
    expect((await f.chiffres.additions(r.ctx, r.e, {})).additions.map((a) => a.commandeId)).toEqual([c]);
    expect((await f.controle.voir(r.ctx, r.e)).tablesSansCommande.map((t) => t.commandeId)).not.toContain(c7);
  });
  it("chaque rôle ne voit que ce à quoi il a droit : seul le gérant par défaut, puis ceux à qui il le donne (A36-R4)", async () => {
    const r = await restaurant(), responsable = await membre(r, "responsable"), comptable = await membre(r, "comptable");
    for (const ctx of [responsable, comptable]) for (const lecture of [f.chiffres.voir(ctx, r.e), f.chiffres.jour(ctx, r.e), f.chiffres.additions(ctx, r.e, {}), f.chiffres.exporter(ctx, r.e, {}), f.controle.voir(ctx, r.e), f.controle.exporter(ctx, r.e, {}),
      f.controle.envoyerRapport(ctx, r.e), f.analyse.voir(ctx, r.e), f.analyse.exporter(ctx, r.e, {}), f.brief.voir(ctx, r.e, { sorte: "soir" }), f.brief.envoyer(ctx, r.e, { sorte: "soir" }), f.brief.liste(ctx, r.e)])
      expect(await refus(lecture)).toMatchObject({ statut: 403, code: "droit-manquant" });
    const role = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === "comptable")!;
    await f.socle.droits.reglerRole(r.ctx, role.id, ["chiffres.voir"]);
    const avecDroit = await f.socle.auth.contexte(comptable.utilisateurId, r.compteId);
    expect((await f.chiffres.voir(avecDroit, r.e)).chiffres.resume.total.ttc).toBe(0);
    expect((await refus(f.controle.voir(avecDroit, r.e))).detail).toEqual({ droit: "controle.voir" });
    // un autre restaurant ne voit rien de celui-ci
    const autre = await restaurant();
    expect((await refus(f.chiffres.voir(autre.ctx, r.e))).statut).toBe(404);
  });
  it("une app coupée ne répond pas, et dit où l'activer", async () => {
    const r = await restaurant(["plan-de-salle", "prise-de-commande", "chiffres"]);
    expect((await f.chiffres.voir(r.ctx, r.e)).chiffres.resume.additions).toBe(0);
    expect(await refus(f.controle.voir(r.ctx, r.e))).toMatchObject({ code: "app-coupee", message: "Le Contrôle n'est pas activée dans cet établissement. Activez-la dans les réglages." });
    expect((await refus(f.analyse.voir(r.ctx, r.e))).code).toBe("app-coupee");
    expect((await refus(f.brief.voir(r.ctx, r.e, { sorte: "matin" }))).code).toBe("app-coupee");
    await f.socle.apps.couper(r.ctx, r.e, "chiffres"); // personne n'en dépend ici : elle se coupe
    expect((await refus(f.chiffres.voir(r.ctx, r.e))).code).toBe("app-coupee");
    const r2 = await restaurant();
    expect((await refus(f.socle.apps.couper(r2.ctx, r2.e, "chiffres"))).code).toBe("app-utilisee"); // le Brief et l'Analyse en ont besoin
  });
});

describe("Contrôle (A43)", () => {
  it("annulations, remises et offerts par serveur, avec les mêmes montants que Chiffres, et le détail de chaque geste (A43-F1, A43-F4, A43-F8)", async () => {
    const r = await restaurant(), { karim } = await soiree(r);
    const c = await f.controle.voir(r.ctx, r.e), { chiffres } = await f.chiffres.voir(r.ctx, r.e);
    expect(c.moyenne).toMatchObject({ chiffre: chiffres.resume.total.ttc, remises: chiffres.resume.remises, offerts: chiffres.resume.offerts, annulations: chiffres.resume.annulations });
    expect(c.parServeur.map((s) => [s.nom, s.chiffre, s.remises.montant, s.remises.taux, s.offerts.montant, s.annulations.montant])).toEqual([["Karim", 7965, 885, 10, 0, 0], ["Inès", 700, 0, 0, 1400, 1600]]);
    expect(c.parServeur[0]!.serveurId).toBe(karim.membreId);
    expect(c.actions.map((a) => [a.sorte, a.auteur, a.serveur, a.table, a.plat, a.montant, a.raison, a.apresEncaissement])).toEqual([
      ["remise", "Inès", "Karim", "12", null, 885, "Habitués", false], ["offert", "Inès", "Inès", "7", "Burrata", 1400, "Longue attente", false], ["annulation", "Inès", "Inès", "7", "Curry de légumes", 1600, "Erreur de saisie", false]]);
    for (const a of c.actions) { expect(a.heure).toMatch(/^\d\d:\d\d$/); expect(a.jour).toBe(r.aujourdhui); }
    expect(c.parAuteur).toEqual([expect.objectContaining({ nom: "Inès", remises: { nombre: 1, montant: 885 }, offerts: { nombre: 1, montant: 1400 }, annulations: { nombre: 1, montant: 1600 } })]);
    expect(c.alertes.map((a) => a.sorte)).toEqual(["annulations", "offerts"]);
    expect(c.alertes[0]!.message).toMatch(/^Sur les tables de Inès, les annulations représentent 69,6\u00a0% des ventes \(16,00\u00a0€\), au-dessus du seuil de 5\u00a0%\./);
  });
  it("une annulation après encaissement apparaît avec son auteur, son heure et sa raison, et l'addition rouverte aussi (A43-C1, A43-F6)", async () => {
    const r = await restaurant(), responsable = await membre(r, "responsable", "Léa"), { c, l } = await table12(r);
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 8850 });
    const paiement = (await f.commandes.commande(r.ctx, r.e, c)).paiements[0]!.id;
    await f.addition.rembourser(responsable, r.e, c, paiement, "Le client conteste le curry");
    await f.commandes.retirer(responsable, r.e, c, l.curry, "Plat jamais servi");
    const x = await f.controle.voir(r.ctx, r.e);
    expect(x.actions.map((a) => [a.sorte, a.auteur, a.table, a.plat, a.montant, a.raison, a.apresEncaissement])).toEqual([
      ["remboursement", "Léa", "12", null, 8850, "Le client conteste le curry", false], ["annulation", "Léa", "12", "Curry de légumes", 1600, "Plat jamais servi", true]]);
    expect(x.actions[1]!.heure).toBe(momentLocal(x.actions[1]!.le, "Europe/Brussels").hhmm);
    expect(x.parServeur[0]!.rouvertes).toEqual({ nombre: 1, montant: 8850 });
    expect(x.alertes.find((a) => a.sorte === "additions-rouvertes")!.message).toBe("Une addition réglée a été rouverte sur la période (88,50\u00a0€ remboursés). Le détail donne l'heure, l'auteur et la raison.");
    expect((await f.controle.exporter(r.ctx, r.e, {})).csv).toContain(`Annulation;Léa;12;1;Inès;Curry de légumes;16,00;Plat jamais servi;oui`);
  });
  it("le journal que lit le Contrôle ne se modifie pas et ne s'efface pas, même par le gérant (A43-R1)", async () => {
    const r = await restaurant();
    await soiree(r);
    const code = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return ((e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code) as string; } };
    expect(await code(f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE journal SET donnees = '{}' WHERE action = 'commande.ligne.annulee'`)))).toBe("42501");
    expect(await code(f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`DELETE FROM journal WHERE action = 'addition.remise'`)))).toBe("42501");
    expect((await f.controle.voir(r.ctx, r.e)).actions).toHaveLength(3);
  });
  it("une table ouverte longtemps sans commande est signalée, d'après le seuil du restaurant (A43-F3, A43-F7)", async () => {
    const r = await restaurant(), c = await f.plan.ouvrir(r.ctx, r.e, r.t3.id, 2);
    expect((await f.controle.voir(r.ctx, r.e)).tablesSansCommande).toEqual([]);
    await reculer(r, c, "45 minutes");
    const x = await f.controle.voir(r.ctx, r.e);
    expect(x.tablesSansCommande).toEqual([expect.objectContaining({ commandeId: c, table: "3", serveur: "Inès", enCours: true })]);
    expect(x.alertes.map((a) => a.message)).toEqual([expect.stringMatching(/^La table 3 est ouverte depuis 4[56]\u00a0minutes sans commande envoyée en cuisine\. Vérifiez qu'elle est bien occupée, ou libérez-la\.$/)]);
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { controle: { tableSansCommandeMinutes: 60 } } });
    expect(await f.controle.voir(r.ctx, r.e)).toMatchObject({ seuils: { tableSansCommandeMinutes: 60, annulationsPourcent: 5 }, alertes: [] });
    // ouverte la veille et toujours là : on la voit même si la période ne commence qu'aujourd'hui
    await reculer(r, c, "1 day");
    expect((await f.controle.voir(r.ctx, r.e)).tablesSansCommande.map((t) => t.commandeId)).toEqual([c]);
  });
  it("le rapport de la semaine part au gérant, par e-mail, dans la même transaction que son événement (A43-F9)", async () => {
    const r = await restaurant(), { c12, c7 } = await soiree(r);
    for (const c of [c12, c7]) await reculer(r, c, "2 days");
    const rapport = await f.controle.envoyerRapport(r.ctx, r.e);
    expect(rapport).toMatchObject({ periode: { du: ajouterJours(r.aujourdhui, -7), au: ajouterJours(r.aujourdhui, -1) }, destinataires: [r.email], sujet: "Contrôle de la semaine\u00a0: 2 points à regarder" });
    await f.socle.messagerie.envoyer();
    const recu = courrier.dernier(r.email)!;
    expect(recu.corps).toContain("Sur 2 additions et 86,65\u00a0€ de ventes\u00a0: 1 annulation (16,00\u00a0€), 1 remise (8,85\u00a0€), 1 plat offert (14,00\u00a0€), 0 addition rouverte (0,00\u00a0€).");
    expect(recu.corps).toContain(`https://equipe.exemple/controle?du=${rapport.periode.du}&au=${rapport.periode.au}`);
    const ev = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT donnees FROM evenements WHERE type = 'controle.rapport.envoye'`));
    expect(ev.rows).toHaveLength(1);
  });
});

describe("Analyse de la carte (A42)", () => {
  it("chaque plat de la carte est rangé dans un des quatre groupes, avec la raison ; sans fiche technique, sur ses ventes seules, et il le dit (A42-C1, A42-R2)", async () => {
    const r = await restaurant();
    await soiree(r);
    const x = await f.analyse.voir(r.ctx, r.e);
    expect(x.periode).toEqual({ du: ajouterJours(r.aujourdhui, -29), au: r.aujourdhui });
    expect(x.plats.map((p) => p.nom).sort()).toEqual(["Blanquette de veau", "Burrata", "Curry de légumes", "Côtes-du-rhône, le verre", "Eau pétillante", "Tartare de bœuf"].sort());
    for (const p of x.plats) { expect(["a-garder", "a-pousser", "a-revoir", "a-retirer"]).toContain(p.groupe); expect(p.raison).toContain("Sans fiche technique\u00a0: classé sur ses ventes seules."); expect(p.surVentesSeules).toBe(true); }
    expect(x).toMatchObject({ sansCout: 6, avecCout: 0, avertissement: "Aucun plat n'a de fiche technique\u00a0: le classement repose sur les ventes seules, pas sur la marge." });
    expect(somme(Object.values(x.groupes), (g) => g)).toBe(6);
    expect(x.plats.find((p) => p.nom === "Eau pétillante")).toMatchObject({ quantite: 2, chiffre: { ttc: 1330 }, groupe: "a-revoir" }); // 6,30 € après remise sur la 12, 7,00 € sur la 7
    expect(x.annules).toEqual([{ platId: r.p.curry, nom: "Curry de légumes", annules: 1, envoyes: 2, taux: 50, raisons: [{ raison: "erreur de saisie", nombre: 1 }] }]);
    expect(x.ensemble).toEqual([]); // deux additions seulement : aucune paire ne revient deux fois
  });
  it("les coûts des fiches techniques se branchent par une fonction : le classement croise alors ventes et marge (A42-R1)", async () => {
    const r = await restaurant();
    await soiree(r);
    const g = creerFeedy(URL_APP, { transport: courrier });
    try {
      g.analyse.brancherCouts(async (_tx, etablissementId) => (etablissementId === r.e ? { [r.p.tartare]: 600, [r.p.blanquette]: 1300, [r.p.vin]: 150 } : {}));
      const x = await g.analyse.voir(r.ctx, r.e);
      expect(x).toMatchObject({ avecCout: 3, sansCout: 3, avertissement: "3 plats n'ont pas de fiche technique\u00a0: ils sont classés sur leurs ventes seules." });
      expect(x.plats.find((p) => p.nom === "Tartare de bœuf")).toMatchObject({ cout: 600, surVentesSeules: false, rentable: true, margeUnitaire: 1127 }); // 21,50 € moins 10 %, hors TVA à 12 % comme sur le ticket, moins 6,00 € de coût
      expect(x.plats.find((p) => p.nom === "Blanquette de veau")).toMatchObject({ cout: 1300, rentable: false, margeUnitaire: 66 });
      expect(x.plats.find((p) => p.nom === "Blanquette de veau")!.raison).toMatch(/rapporte 0,66\u00a0€ par portion, moins que la moyenne/);
      const prix = await g.analyse.prix(r.ctx, r.e, { platId: r.p.blanquette, prix: 1900 });
      expect(prix).toMatchObject({ plat: { nom: "Blanquette de veau", quantite: 1, cout: 1300 }, avant: { prixHt: 1518, marge: 218 }, apres: { prixHt: 1696, marge: 396 }, ecart: { marge: 178 }, ventesPourEgaler: 1 });
      expect((await refus(g.analyse.prix(r.ctx, r.e, { platId: r.p.blanquette, prix: 0 }))).code).toBe("prix-invalide");
    } finally { await g.socle.base.fermer(); }
  });
  it("les plats souvent commandés ensemble, et l'évolution d'une période sur l'autre (A42-F4, A42-F6)", async () => {
    const r = await restaurant(), { c } = await table7(r);
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 3700 });
    await f.plan.liberer(r.ctx, r.e, c);
    await reculer(r, c, "3 days");
    await table7(r);
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { analyse: { jours: 2 } } });
    const x = await f.analyse.voir(r.ctx, r.e);
    expect(x).toMatchObject({ periode: { du: ajouterJours(r.aujourdhui, -1), au: r.aujourdhui }, periodeAvant: { du: ajouterJours(r.aujourdhui, -3), au: ajouterJours(r.aujourdhui, -2) } });
    expect(x.plats.find((p) => p.nom === "Burrata")).toMatchObject({ quantite: 1, avant: { quantite: 1 }, evolution: 0 });
    const large = await f.analyse.voir(r.ctx, r.e, { du: ajouterJours(r.aujourdhui, -3), au: r.aujourdhui });
    expect(large.ensemble.map((p) => [p.a.nom, p.b.nom, p.additions, p.ensemble].join(" / ")).sort()).toEqual(["Burrata / Curry de légumes / 2 / 100", "Burrata / Eau pétillante / 2 / 100", "Curry de légumes / Eau pétillante / 2 / 100"].sort());
  });
});

describe("Brief du jour (A40)", () => {
  it("le soir, le bilan part au gérant par e-mail et se relit dans Feedy (A40-F2, A40-F3)", async () => {
    const r = await restaurant();
    await soiree(r);
    const b = await f.brief.envoyer(r.ctx, r.e, { sorte: "soir" });
    expect(b.destinataires).toEqual([r.email]);
    expect(b.lignes.map((l) => l.rubrique)).toEqual(["chiffre", "incidents", "tables"]);
    expect(b.lignes[0]!.texte).toMatch(/^Chiffre du jour\u00a0: 86,65\u00a0€ toutes taxes comprises \(\d+,\d\d\u00a0€ hors taxes\), 5 couverts, ticket moyen de 43,33\u00a0€\.$/);
    expect(b.lignes[1]!.texte).toBe("Incidents\u00a0: 1 plat annulé (16,00\u00a0€), 1 plat offert (14,00\u00a0€), 1 remise (8,85\u00a0€).");
    expect(b.lignes[2]!.texte).toBe("2 tables sont encore ouvertes (12, 7).");
    await f.socle.messagerie.envoyer();
    expect(courrier.dernier(r.email)).toMatchObject({ canal: "email", expediteur: "Feedy", sujet: `${b.sujet}, Le Comptoir des Halles`, corps: b.corps });
    expect(b.corps).toContain("  https://equipe.exemple/controle");
    // renvoyé à la demande, il remplace celui du jour : un seul brief du soir par jour dans Feedy
    await f.brief.envoyer(r.ctx, r.e, { sorte: "soir" });
    expect(await f.brief.liste(r.ctx, r.e)).toEqual([expect.objectContaining({ jour: r.aujourdhui, sorte: "soir", sujet: b.sujet, corps: b.corps, destinataires: [r.email], automatique: false })]);
    const ev = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT donnees FROM evenements WHERE type = 'brief-du-jour.brief.envoye'`));
    expect(ev.rows).toHaveLength(2);
  });
  it("le soir, la comparaison se fait avec le même jour de la semaine précédente (A40-F7)", async () => {
    const r = await restaurant(), { c } = await table7(r);
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 3700 });
    await f.plan.liberer(r.ctx, r.e, c);
    await reculer(r, c, "7 days");
    const { c: c12 } = await table12(r);
    await f.addition.encaisser(r.ctx, r.e, c12, { montant: 8850 });
    await f.plan.liberer(r.ctx, r.e, c12);
    const b = await f.brief.voir(r.ctx, r.e, { sorte: "soir" });
    expect(b.lignes.map((l) => l.rubrique)).toEqual(["chiffre", "comparaison"]); // rien d'autre : la soirée est normale
    expect(b.lignes[1]!.texte).toMatch(/ dernier\u00a0: 37,00\u00a0€ et 2 couverts, soit \+\u00a0139,2\u00a0% de chiffre aujourd'hui\.$/);
    expect(await f.brief.liste(r.ctx, r.e)).toEqual([]); // regarder n'envoie rien
  });
  it("le matin : ce qui attend le restaurant, et seulement ce qui sort de l'ordinaire (A40-F1, A40-F4, A40-R1)", async () => {
    const r = await restaurant();
    expect((await f.brief.voir(r.ctx, r.e, { sorte: "matin" })).lignes.map((l) => l.texte)).toEqual(["Rien de particulier ce matin."]);
    const { c } = await table7(r);
    await reculer(r, c, "1 day");
    await f.carte.declarerRupture(r.ctx, r.e, r.frites);
    const b = await f.brief.voir(r.ctx, r.e, { sorte: "matin" });
    expect(b.lignes.map((l) => [l.rubrique, l.chemin, l.texte])).toEqual([
      ["tables", "/plan", "1 table est restée ouverte depuis un service précédent\u00a0: 7. Encaissez ou libérez avant d'ouvrir."],
      ["reste", "/plan", "37,00\u00a0€ restent à encaisser sur les additions d'hier."],
      ["ruptures", "/ingredients", "1 ingrédient est en rupture\u00a0: pommes de terre. Commandez, ou remettez en stock à la livraison."]]);
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { fermetures: [{ du: r.aujourdhui, au: r.aujourdhui, raison: "Travaux" }] } });
    expect((await f.brief.voir(r.ctx, r.e, { sorte: "matin" })).lignes[0]!.texte).toBe("Le restaurant est noté fermé aujourd'hui (Travaux). Si c'est une erreur, corrigez les fermetures.");
    expect((await refus(f.brief.voir(r.ctx, r.e, { sorte: "matin", jour: "demain" }))).code).toBe("jour-invalide");
  });
  it("les apps à venir (réservations, météo) ajoutent leurs lignes par une fonction", async () => {
    const r = await restaurant(), g = creerFeedy(URL_APP, { transport: courrier });
    try {
      g.brief.brancher(async (_tx, q) => (q.etablissementId === r.e && q.sorte === "matin" ? [{ rubrique: "reservations", texte: "24 couverts réservés ce soir.", chemin: "/reservations", poids: 85 }] : []));
      expect((await g.brief.voir(r.ctx, r.e, { sorte: "matin" })).lignes).toEqual([{ rubrique: "reservations", texte: "24 couverts réservés ce soir.", chemin: "/reservations", poids: 85 }]);
      expect((await g.brief.voir(r.ctx, r.e, { sorte: "soir" })).lignes.map((l) => l.rubrique)).toEqual(["chiffre"]);
    } finally { await g.socle.base.fermer(); }
  });
  it("à l'heure réglée, le brief part tout seul, une seule fois, aux adresses choisies (A40-F8)", async () => {
    const r = await restaurant();
    await soiree(r);
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { brief: { matin: false, soir: "22:15", destinataires: ["direction@exemple.be"] } } });
    const a = (hhmm: string) => new Date(`${r.aujourdhui}T${hhmm}:00+01:00`); // Bruxelles en novembre
    const mes = async () => (await f.brief.liste(r.ctx, r.e)).map((b) => [b.sorte, b.automatique, b.destinataires.join()]);
    await f.brief.tour(a("22:14"));
    expect(await mes()).toEqual([]);
    await f.brief.tour(a("22:15"));
    expect(await mes()).toEqual([["soir", true, "direction@exemple.be"]]);
    await f.brief.tour(a("23:40"));
    expect(await mes()).toHaveLength(1); // ni doublon, ni brief du matin (coupé)
    await f.socle.messagerie.envoyer();
    expect(courrier.envoyes.filter((m) => m.destinataire === "direction@exemple.be")).toHaveLength(1);
    expect(courrier.dernier("direction@exemple.be")!.sujet).toMatch(/^Bilan du .+, Le Comptoir des Halles$/);
  });
});

describe("par HTTP", () => {
  let app: INestApplication;
  const http = () => request(app.getHttpServer());
  beforeAll(async () => { app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication(); await app.init(); });
  afterAll(() => app.close());

  it("les chiffres, leur détail et l'export pour un tableur ; un rôle sans le droit est refusé (A36-F11, A36-R4)", async () => {
    const r = await restaurant(), { karim } = await soiree(r);
    const jeton = (await http().post("/connexion").send({ email: r.email, motDePasse: "un-mot-de-passe-long" })).body.jeton as string;
    const moi = (t: request.Test) => t.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", r.compteId);
    const base = `/etablissements/${r.e}`;
    const chiffres = await moi(http().get(`${base}/chiffres?compare=semaine`));
    expect(chiffres.status).toBe(200);
    expect(chiffres.body).toMatchObject({ periode: { du: r.aujourdhui, au: r.aujourdhui }, monnaie: "EUR", chiffres: { resume: { total: { ttc: 8665 }, additions: 2 } }, comparaison: { ecarts: { chiffre: { valeur: 8665, pourcent: null } } } });
    expect((await moi(http().get(`${base}/chiffres/additions?heure=${momentLocal(new Date(), "Europe/Brussels").heure}&serveurId=${karim.membreId}`))).body.total.ttc).toBe(7965);
    const csv = await moi(http().get(`${base}/chiffres/export?vue=serveurs`));
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toBe("text/csv; charset=utf-8");
    expect(csv.headers["content-disposition"]).toBe(`attachment; filename="chiffres-serveurs-${r.aujourdhui}.csv"`);
    const [entetes, premiere] = csv.text.replace("\ufeff", "").split("\r\n");
    expect(entetes).toBe("Serveur;Additions;Couverts;Ticket moyen (toutes taxes comprises);Toutes taxes comprises;TVA;Hors taxes");
    expect(premiere).toMatch(/^Karim;1;3;79,65;79,65;\d+,\d\d;\d+,\d\d$/);
    expect((await moi(http().get(`${base}/chiffres/export?vue=additions`))).text.split("\r\n")).toHaveLength(4); // l'en-tête, deux additions, la ligne finale
    expect((await moi(http().get(`${base}/chiffres/export?vue=bilan`))).body).toMatchObject({ code: "vue-inconnue" });
    expect((await moi(http().get(`${base}/chiffres?du=hier`))).status).toBe(400);
    for (const chemin of ["chiffres/jour", "controle", "controle/export", "analyse-de-la-carte", "analyse-de-la-carte/export", "brief?sorte=soir", "briefs", `analyse-de-la-carte/prix?platId=${r.p.curry}&prix=1800`]) expect((await moi(http().get(`${base}/${chemin}`))).status).toBe(200);
    expect((await moi(http().post(`${base}/brief/envoyer`).send({ sorte: "matin" }))).body).toMatchObject({ sorte: "matin", destinataires: [r.email] });
    expect((await moi(http().post(`${base}/controle/rapport`))).status).toBe(200);
    expect((await moi(http().get(`${base}/brief`))).status).toBe(400);
    // Karim, serveur : aucun de ces écrans
    for (const lecture of [f.chiffres.exporter(karim, r.e, { vue: "plats" }), f.controle.voir(karim, r.e)]) expect((await refus(lecture)).statut).toBe(403);
    expect((await http().get(`${base}/chiffres`)).status).toBe(401);
  });
});
