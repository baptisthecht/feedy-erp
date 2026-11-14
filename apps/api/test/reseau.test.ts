/** Paie, Groupe, Connexions, Plateformes de livraison, Marques virtuelles, contre une vraie base. */
import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifierSignature } from "../src/apps/reseau/connexions.calcul.js";
import { ExpediteurMemoire } from "../src/apps/reseau/expediteur.js";
import { PlateformeSimulee } from "../src/apps/reseau/plateforme.js";
import { instant } from "../src/apps/equipe/temps.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
const exp = new ExpediteurMemoire(), sim1 = new PlateformeSimulee("simulee"), sim2 = new PlateformeSimulee("simulee-2");
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
beforeAll(() => { f = creerFeedy(URL_APP, { transport: new TransportMemoire(), reseau: { expediteur: exp, connecteurs: [sim1, sim2] } }); });
afterAll(() => f.socle.base.fermer());
const R = () => f.reseau;
async function distribuer() { for (;;) { const r = await f.socle.evenements.traiter(); if (!r.traites) break; } await R().connexions.attendre(); await R().plateformes.attendre(); }
const APPS = ["paie", "groupe", "connexions", "plateformes", "marques-virtuelles", "chiffres", "plan-de-salle", "addition"];
async function restaurant(apps = APPS) {
  const email = `reseau${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir", etablissement: { nom: "Les Halles", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  let ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId);
  const e = r.etablissementId;
  for (const a of [...apps, "carte"]) await f.socle.apps.activer(ctx, e, a, { avecCeQuIlFaut: true });
  const frites = await f.carte.creerIngredient(ctx, e, { nom: "Pommes de terre", allergenes: [] });
  const cat = await f.carte.creerCategorie(ctx, e, "Plats");
  const p = {
    burger: await f.carte.creerPlat(ctx, e, { nom: "Burger", prixSurPlace: 1500, prixLivraison: 1600, categorieId: cat, poste: "chaud", ingredients: [{ id: frites }] }),
    pizza: await f.carte.creerPlat(ctx, e, { nom: "Pizza", prixSurPlace: 1300, categorieId: cat, poste: "chaud", ingredients: [{ id: frites }],
      groupes: [{ nom: "Taille", choixMin: 1, options: [{ nom: "Grande", supplement: 300 }, { nom: "Normale" }] }] }),
    tarte: await f.carte.creerPlat(ctx, e, { nom: "Tarte", prixSurPlace: 600, categorieId: cat, poste: "froid" }),
  };
  return { ...r, email, ctx, e, p, frites, apps, async rafraichir() { ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId); return ctx; } };
}
type Rest = Awaited<ReturnType<typeof restaurant>>;
async function membre(r: Rest, role: string, droits: string[] = [], nom = "Léa"): Promise<Contexte> {
  const roles = await f.socle.droits.roles(r.ctx), ro = roles.find((x) => x.cle === role)!;
  if (droits.length) await f.socle.droits.reglerRole(r.ctx, ro.id, [...new Set([...ro.droits, ...droits])]);
  const email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom, email, roleId: ro.id, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
const sql_ = (r: { compteId: string }, q: ReturnType<typeof sql>) => f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(q));
const total = async (r: Rest, e = r.e) => (await f.chiffres.voir(r.ctx, e)).chiffres.resume.total.ttc;

// ---------------------------------------------------------------- Paie
const F = "Europe/Brussels", t = (j: string, h: string) => instant(j, h, F);
async function equipePaie() {
  const r = await restaurant(["paie", "pointage", "chiffres"]);
  const lea = await membre(r, "serveur", [], "Léa"), tom = await membre(r, "serveur", [], "Tom");
  const fl = (await f.equipe.maFiche(lea, r.e)).id, ft = (await f.equipe.maFiche(tom, r.e)).id;
  await f.equipe.modifierFiche(r.ctx, r.e, fl, { contrat: "CDI", minutesSemaine: 2400 });
  return { ...r, lea, tom, fl, ft };
}
const jours = ["2026-10-05", "2026-10-06", "2026-10-07", "2026-10-08", "2026-10-09"];
async function heuresLea(r: Awaited<ReturnType<typeof equipePaie>>) {
  for (const j of jours) await f.pointage.modifier(r.ctx, r.e, { ficheId: r.fl, arrivee: t(j, "10:00"), depart: t(j, "18:30") }, "Saisie");
  await f.pointage.validerSemaine(r.ctx, r.e, "2026-10-05");
}
describe("Paie (A30)", () => {
  it("le récapitulatif reprend le Pointage et l'Équipe sans les recalculer : heures, supplémentaires, jours, congés", async () => {
    const r = await equipePaie();
    await heuresLea(r);
    const c = await f.equipe.demanderConge(r.lea, r.e, { du: "2026-10-19", au: "2026-10-21" });
    await f.equipe.deciderConge(r.ctx, r.e, c, { accepte: true });
    const recap = await R().paie.recapitulatif(r.ctx, r.e, "2026-10"), pt = await f.pointage.heuresValidees(r.ctx, r.e, "2026-10");
    expect(recap.lignes).toHaveLength(1);
    expect(recap.lignes[0]).toMatchObject({ nom: "Léa", contrat: "CDI", joursTravailles: 5, minutesNormales: 2400, minutesSupplementaires: 150, absences: { conge: 3 } });
    expect(recap.lignes[0]!.minutesNormales + recap.lignes[0]!.minutesSupplementaires).toBe(pt.personnes[0]!.minutes); // le total est celui du Pointage
    expect(recap.cloture).toBe(false);
  });
  it("le contrôle signale semaine non validée, pointage sans départ, fiche sans contrat (A30-F4)", async () => {
    const r = await equipePaie();
    await f.pointage.modifier(r.ctx, r.e, { ficheId: r.ft, arrivee: t("2026-10-13", "10:00"), depart: t("2026-10-13", "14:00") }, "Saisie");
    await f.pointage.modifier(r.ctx, r.e, { ficheId: r.fl, arrivee: t("2026-10-14", "10:00"), depart: null }, "Oubli du départ");
    const c = await R().paie.controle(r.ctx, r.e, "2026-10");
    expect(c.pret).toBe(false);
    expect(c.anomalies.map((a) => [a.nom, a.sorte, a.bloquante])).toEqual([["Léa", "pointage-sans-depart", true], ["Tom", "fiche-sans-contrat", false], ["Tom", "semaine-non-validee", true]]);
  });
  it("clôture : refusée avec anomalies ou mois en cours ; ensuite plus de variable, récapitulatif figé, export figé ; réouverture motivée (A30-F5)", async () => {
    const r = await equipePaie();
    await f.pointage.modifier(r.ctx, r.e, { ficheId: r.ft, arrivee: t("2026-10-13", "10:00"), depart: t("2026-10-13", "14:00") }, "Saisie");
    await heuresLea(r);
    expect((await refus(R().paie.cloturer(r.ctx, r.e, "2026-10", { maintenant: new Date("2026-11-02T10:00:00Z") }))).code).toBe("anomalies-bloquantes");
    await f.pointage.validerSemaine(r.ctx, r.e, "2026-10-12");
    expect((await refus(R().paie.cloturer(r.ctx, r.e, "2026-10", { maintenant: new Date("2026-10-15T10:00:00Z") }))).code).toBe("mois-en-cours");
    await R().paie.ajouterVariable(r.ctx, r.e, { ficheId: r.fl, mois: "2026-10", sorte: "prime", quantite: 5000 });
    expect(await R().paie.cloturer(r.ctx, r.e, "2026-10", { maintenant: new Date("2026-11-02T10:00:00Z") })).toEqual({ mois: "2026-10", lignes: 2 });
    expect((await refus(R().paie.ajouterVariable(r.ctx, r.e, { ficheId: r.fl, mois: "2026-10", sorte: "repas", quantite: 3 }))).code).toBe("mois-cloture");
    const figee = await R().paie.recapitulatif(r.ctx, r.e, "2026-10");
    await f.pointage.annulerValidation(r.ctx, r.e, "2026-10-05", "Erreur");
    await f.pointage.modifier(r.ctx, r.e, { ficheId: r.fl, arrivee: t("2026-10-30", "10:00"), depart: t("2026-10-30", "12:00") }, "Ajout");
    expect(await R().paie.recapitulatif(r.ctx, r.e, "2026-10")).toEqual(figee); // le calcul en direct a changé, le mois clôturé non
    expect((await R().paie.exporter(r.ctx, r.e, "2026-10")).provisoire).toBe(false);
    expect((await refus(R().paie.rouvrir(r.ctx, r.e, "2026-10", " "))).code).toBe("motif-manquant");
    await R().paie.rouvrir(r.ctx, r.e, "2026-10", "Heures corrigées");
    await R().paie.ajouterVariable(r.ctx, r.e, { ficheId: r.fl, mois: "2026-10", sorte: "repas", quantite: 3 });
    expect((await R().paie.historique(r.ctx, r.e, "2026-10")).map((h) => h.sorte)).toEqual(["cloture", "reouverture"]);
    expect(await sql_(r, sql`UPDATE paie_clotures SET mois = 'x'`).then(() => "accepté", codePg)).toBe("42501");
    expect(await sql_(r, sql`DELETE FROM paie_clotures`).then(() => "accepté", codePg)).toBe("42501");
  });
  it("les variables saisies entrent dans le récapitulatif et le fichier ; export provisoire seulement sans anomalie bloquante (A30-F2, A30-R2)", async () => {
    const r = await equipePaie();
    await heuresLea(r);
    for (const [sorte, quantite] of [["nuit", 120], ["ferie", 1], ["repas", 18], ["prime", 5000]] as const) await R().paie.ajouterVariable(r.ctx, r.e, { ficheId: r.fl, mois: "2026-10", sorte, quantite });
    expect((await refus(R().paie.ajouterVariable(r.ctx, r.e, { ficheId: r.fl, mois: "2026-10", sorte: "nuit", quantite: -1 }))).code).toBe("quantite-invalide");
    expect((await refus(R().paie.ajouterVariable(r.ctx, r.e, { ficheId: "00000000-0000-0000-0000-000000000000", mois: "2026-10", sorte: "nuit", quantite: 1 }))).statut).toBe(404);
    const x = await R().paie.exporter(r.ctx, r.e, "2026-10");
    expect(x).toMatchObject({ nom: "paie-2026-10-provisoire.csv", provisoire: true });
    expect(x.csv.replace("﻿", "").split("\r\n")[1]).toBe("2026-10;Léa;CDI;5;40,00;2,50;2,00;1;18;0;0;0;0;50,00;0,00");
    await f.pointage.modifier(r.ctx, r.e, { ficheId: r.ft, arrivee: t("2026-10-13", "10:00"), depart: t("2026-10-13", "14:00") }, "Saisie");
    expect((await refus(R().paie.exporter(r.ctx, r.e, "2026-10"))).code).toBe("anomalies-bloquantes");
  });
  it("un comptable qui a le droit de voir la paie la voit ; un serveur non ; régler demande le droit de gérer", async () => {
    const r = await equipePaie();
    await heuresLea(r);
    const compta = await membre(r, "comptable", ["paie.voir"], "Cora");
    expect((await R().paie.recapitulatif(compta, r.e, "2026-10")).lignes).toHaveLength(1);
    expect((await refus(R().paie.recapitulatif(r.tom, r.e, "2026-10"))).statut).toBe(403);
    expect((await refus(R().paie.regler(compta, r.e, { prestataire: "Securex" }))).statut).toBe(403);
    await R().paie.regler(r.ctx, r.e, { prestataire: " Securex " });
    expect(await R().paie.reglages(compta, r.e)).toMatchObject({ prestataire: "Securex", format: "generique" });
    expect((await refus(R().paie.regler(r.ctx, r.e, { format: "winbooks" }))).code).toBe("format-inconnu");
  });
});

// ---------------------------------------------------------------- Groupe
async function groupe() {
  const r = await restaurant(["groupe", "chiffres", "plan-de-salle", "addition", "carte"]);
  const e2 = await f.socle.comptes.creerEtablissement(r.ctx, { nom: "Le Quai", pays: "BE" }), e3 = await f.socle.comptes.creerEtablissement(r.ctx, { nom: "La Gare", pays: "BE" });
  const ctx = await r.rafraichir();
  for (const e of [e2, e3]) for (const a of ["plan-de-salle", "addition", "carte"]) await f.socle.apps.activer(ctx, e, a, { avecCeQuIlFaut: true });
  await f.socle.apps.activer(ctx, e2, "chiffres"); // e3 n'a pas Chiffres
  return { ...r, ctx, e2, e3 };
}
async function vendre(ctx: Contexte, e: string, nom: string, montantPlat: number) {
  const plat = await f.carte.creerPlat(ctx, e, { nom, prixSurPlace: montantPlat }), table = await f.plan.creerTable(ctx, e, { nom: "1" });
  const c = await f.plan.ouvrir(ctx, e, table.id, 2);
  await f.commandes.ajouter(ctx, e, c, { platId: plat });
  await f.commandes.envoyer(ctx, e, c);
  await f.addition.encaisser(ctx, e, c, { montant: montantPlat });
}
describe("Groupe (A44)", () => {
  it("compare les établissements et consolide ; chaque chiffre est celui de Chiffres (A44-F1, A44-F4, A44-C1)", async () => {
    const g = await groupe();
    await vendre(g.ctx, g.e, "Plat A", 3000);
    await vendre(g.ctx, g.e2, "Plat B", 1000);
    const c = await R().groupe.comparer(g.ctx, g.e);
    expect(c.etablissements.map((x) => [x.nom, x.ttc, x.rang])).toEqual([["Les Halles", await total(g), 1], ["Le Quai", await total(g, g.e2), 2]]);
    expect(c.etablissements[0]!.ttc).toBe(3000);
    expect(c.consolide).toEqual([expect.objectContaining({ monnaie: "EUR", etablissements: 2, ttc: 4000, additions: 2 })]);
    expect(c.indisponibles.map((x) => x.nom)).toEqual(["La Gare"]); // Chiffres y est coupé : signalé, les autres s'affichent
  });
  it("un utilisateur ne voit que les établissements auxquels il a accès (A44-R2)", async () => {
    const g = await groupe();
    const roleId = (await f.socle.droits.roles(g.ctx)).find((x) => x.cle === "responsable")!.id, role = (await f.socle.droits.roles(g.ctx)).find((x) => x.cle === "responsable")!;
    await f.socle.droits.reglerRole(g.ctx, roleId, [...role.droits, "groupe.voir", "chiffres.voir"]);
    const email = `resp${++n}-${Date.now()}@exemple.be`;
    await f.socle.droits.ajouterMembre(g.ctx, { nom: "Paul", email, roleId, etablissements: [g.e, g.e2] });
    const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
    const paul = await f.socle.auth.contexte((u.rows[0] as { id: string }).id, g.compteId);
    expect((await R().groupe.etablissements(paul, g.e)).map((x) => x.nom)).toEqual(["Le Quai", "Les Halles"]);
    expect((await R().groupe.comparer(paul, g.e)).etablissements.map((x) => x.nom).sort()).toEqual(["Le Quai", "Les Halles"]);
    expect((await refus(R().groupe.comparer(paul, g.e, { etablissements: [g.e3] }))).statut).toBe(404);
  });
  it("copie une carte : catégories, ingrédients avec allergènes, plats avec options ; les prix peuvent différer ensuite ; rien n'est écrasé ni dupliqué (A44-F2, A44-F6)", async () => {
    const g = await groupe();
    const lait = await f.carte.creerIngredient(g.ctx, g.e, { nom: "Lait", allergenes: ["lait"] });
    const plat = await f.carte.creerPlat(g.ctx, g.e, { nom: "Gratin", prixSurPlace: 1800, ingredients: [{ id: lait }], groupes: [{ nom: "Cuisson", choixMin: 1, options: [{ nom: "Doré", supplement: 100 }, { nom: "Clair" }] }] });
    expect((await refus(R().groupe.copierCarte(g.ctx, g.e, { de: g.e, vers: g.e }))).code).toBe("meme-etablissement");
    const rep = await R().groupe.copierCarte(g.ctx, g.e, { de: g.e, vers: g.e2 });
    expect(rep.copies).toBe(4); // Burger, Pizza, Tarte, Gratin
    const vue = (await f.carte.carte(g.ctx, g.e2)).find((x) => x.nom === "Gratin")!;
    expect(vue).toMatchObject({ prix: { surPlace: 1800 }, allergenes: ["lait"] });
    expect(vue.groupes[0]!.options.map((o) => [o.nom, o.supplement])).toEqual([["Doré", 100], ["Clair", 0]]);
    await f.carte.modifierPlat(g.ctx, g.e2, vue.id, { prixSurPlace: 2000 });
    expect((await f.carte.platVu(g.ctx, g.e, plat)).prix.surPlace).toBe(1800);
    const encore = await R().groupe.copierCarte(g.ctx, g.e, { de: g.e, vers: g.e2 });
    expect(encore.copies).toBe(0);
    expect(encore.dejaPresents).toHaveLength(4);
    expect((await f.carte.carte(g.ctx, g.e2)).filter((x) => x.nom === "Gratin")).toHaveLength(1);
    expect((await f.carte.carte(g.ctx, g.e2)).find((x) => x.nom === "Gratin")!.prix.surPlace).toBe(2000);
  });
  it("pousse un prix à plusieurs établissements d'un coup ; signale ceux qui n'ont pas le plat (A44-F7)", async () => {
    const g = await groupe();
    await R().groupe.copierCarte(g.ctx, g.e, { de: g.e, vers: g.e2, platIds: [g.p.burger] });
    const res = await R().groupe.pousserPrix(g.ctx, g.e, { nom: " burger ", prixSurPlace: 1700, vers: [g.e, g.e2, g.e3] });
    expect(res.modifies.map((x) => x.nom).sort()).toEqual(["Le Quai", "Les Halles"]);
    expect(res.sansPlat.map((x) => x.nom)).toEqual(["La Gare"]);
    for (const e of [g.e, g.e2]) expect((await f.carte.carte(g.ctx, e)).find((x) => x.nom === "Burger")!.prix.surPlace).toBe(1700);
    expect((await refus(R().groupe.pousserPrix(g.ctx, g.e, { nom: "Burger", prixSurPlace: -5, vers: [g.e] }))).code).toBe("prix-invalide");
    expect((await refus(R().groupe.pousserPrix(g.ctx, g.e, { nom: "Burger", vers: [g.e] }))).code).toBe("prix-manquant");
    const serveur = await membre(g, "serveur");
    expect((await refus(R().groupe.pousserPrix(serveur, g.e, { nom: "Burger", prixSurPlace: 1, vers: [g.e] }))).statut).toBe(403);
  });
});

// ---------------------------------------------------------------- Connexions
describe("Connexions (A52)", () => {
  it("un jeton est montré une fois, gardé haché, révocable, avec sa portée (A52-F7)", async () => {
    const r = await restaurant();
    const j = await R().connexions.creerJeton(r.ctx, r.e, { nom: "Tableau de bord", portee: "lecture" });
    expect(j.jeton).toMatch(/^fdy_/);
    const brut = (await sql_(r, sql`SELECT * FROM connexions_jetons`)).rows;
    expect(JSON.stringify(brut)).not.toContain(j.jeton);
    expect(JSON.stringify(await R().connexions.jetons(r.ctx, r.e))).not.toContain(j.jeton);
    expect(await R().connexions.verifierJeton(j.jeton)).toMatchObject({ etablissementId: r.e, portee: "lecture" });
    expect((await R().connexions.jetons(r.ctx, r.e))[0]!.derniereUtilisation).not.toBeNull();
    await R().connexions.revoquerJeton(r.ctx, r.e, j.id);
    expect((await refus(R().connexions.verifierJeton(j.jeton))).statut).toBe(401);
    expect((await refus(R().connexions.verifierJeton("fdy_inconnu"))).statut).toBe(401);
    expect((await refus(R().connexions.creerJeton(r.ctx, r.e, { nom: "x", portee: "tout" as never }))).code).toBe("portee-invalide");
    expect((await refus(R().connexions.creerJeton(await membre(r, "serveur"), r.e, { nom: "x", portee: "lecture" }))).statut).toBe(403);
  });
  it("un abonnement refuse les adresses locales et les événements inconnus ; le secret n'est montré qu'à la création", async () => {
    const r = await restaurant();
    for (const url of ["http://exemple.fr/x", "https://localhost/x", "https://10.0.0.1/x"]) expect((await refus(R().connexions.creerAbonnement(r.ctx, r.e, { url, types: ["carte.plat.epuise"] }))).code).toBe("url-invalide");
    expect((await refus(R().connexions.creerAbonnement(r.ctx, r.e, { url: "https://exemple.fr/x", types: ["n.existe.pas"] }))).code).toBe("type-inconnu");
    expect((await refus(R().connexions.creerAbonnement(r.ctx, r.e, { url: "https://exemple.fr/x", types: ["connexions.connexion.coupee"] }))).code).toBe("type-inconnu");
    const a = await R().connexions.creerAbonnement(r.ctx, r.e, { url: "https://exemple.fr/x", types: ["carte.plat.epuise"] });
    expect(a.secret).toMatch(/^whsec_/);
    expect(JSON.stringify(await R().connexions.abonnements(r.ctx, r.e))).not.toContain(a.secret);
  });
  it("chaque événement voulu est envoyé une fois, signé avec le secret de l'abonnement ; les autres types et les autres établissements ne reçoivent rien", async () => {
    const r = await restaurant(), autre = await restaurant();
    exp.envois.length = 0;
    const a = await R().connexions.creerAbonnement(r.ctx, r.e, { url: "https://exemple.fr/feedy", types: ["carte.plat.epuise"] });
    await R().connexions.creerAbonnement(r.ctx, r.e, { url: "https://autre.fr/feedy", types: ["carte.ingredient.rupture"] });
    await R().connexions.creerAbonnement(autre.ctx, autre.e, { url: "https://voisin.fr/feedy", types: ["carte.plat.epuise"] });
    await f.carte.epuiser(r.ctx, r.e, r.p.tarte);
    await distribuer();
    expect(await R().connexions.tour()).toMatchObject({ envoyes: 1, echecs: 0 });
    const e = exp.envois.filter((x) => x.url.includes("exemple.fr/feedy"));
    expect(e).toHaveLength(1);
    expect(exp.envois.some((x) => x.url.includes("autre.fr") || x.url.includes("voisin.fr"))).toBe(false);
    expect(JSON.parse(e[0]!.corps)).toMatchObject({ type: "carte.plat.epuise", etablissementId: r.e, donnees: { platId: r.p.tarte } });
    const secret = (await sql_(r, sql`SELECT secret FROM connexions_abonnements WHERE id = ${a.id}::uuid`)).rows[0] as { secret: string };
    expect(verifierSignature(secret.secret, e[0]!.corps, e[0]!.entetes["feedy-signature"]!)).toBe(true);
    expect(await R().connexions.tour()).toMatchObject({ envoyes: 0 }); // jamais deux fois
  });
  it("reprises espacées, abandon après cinq essais, arrêt après dix échecs d'affilée ; une adresse en panne ne bloque pas l'autre (A52-R2)", async () => {
    const r = await restaurant();
    const mauvaise = "https://panne.fr/feedy", bonne = "https://bonne.fr/feedy";
    exp.envois.length = 0; exp.repondre(mauvaise, 500); exp.repondre(bonne, 200);
    const am = await R().connexions.creerAbonnement(r.ctx, r.e, { url: mauvaise, types: ["carte.plat.epuise"] });
    await R().connexions.creerAbonnement(r.ctx, r.e, { url: bonne, types: ["carte.plat.epuise"] });
    await f.carte.epuiser(r.ctx, r.e, r.p.tarte); await f.carte.epuiser(r.ctx, r.e, r.p.tarte, false); await f.carte.epuiser(r.ctx, r.e, r.p.burger);
    await distribuer();
    const T0 = Date.now(), bilan = await R().connexions.tour(new Date(T0));
    expect(bilan.envoyes).toBe(3);
    expect(bilan.echecs).toBe(3);
    expect(exp.envois.filter((x) => x.url === bonne)).toHaveLength(3); // la bonne adresse est servie malgré l'autre
    const envois = () => R().connexions.envois(r.ctx, r.e, am.id);
    expect((await envois()).every((x) => x.tentatives === 1 && x.statut === "attente")).toBe(true);
    expect((await R().connexions.tour(new Date(T0 + 30_000))).echecs).toBe(0); // trop tôt : un délai d'une minute
    exp.repondre(mauvaise, new Error("connexion refusée"));
    for (let i = 1; i <= 8; i++) await R().connexions.tour(new Date(T0 + i * 3 * 3_600_000));
    const ab = (await R().connexions.abonnements(r.ctx, r.e)).find((x) => x.id === am.id)!;
    expect(ab).toMatchObject({ actif: false, echecsConsecutifs: 10 });
    expect(ab.arreteLe).not.toBeNull();
    expect((await envois()).every((x) => x.statut === "abandonne")).toBe(true);
    expect((await sql_(r, sql`SELECT 1 FROM evenements WHERE type = 'connexions.abonnement.arrete'`)).rows.length).toBeGreaterThan(0);
    await f.carte.epuiser(r.ctx, r.e, r.p.pizza, false); await f.carte.epuiser(r.ctx, r.e, r.p.pizza); await distribuer();
    expect((await envois()).length).toBe(3); // arrêtée : plus rien n'est mis en file
    await R().connexions.reprendre(r.ctx, r.e, am.id);
    expect((await refus(R().connexions.reprendre(r.ctx, r.e, am.id))).code).toBe("pas-arretee");
    exp.repondre(mauvaise, 200);
    await f.carte.epuiser(r.ctx, r.e, r.p.tarte); await distribuer();
    await R().connexions.tour(new Date(T0 + 40 * 3_600_000));
    expect((await R().connexions.abonnements(r.ctx, r.e)).find((x) => x.id === am.id)).toMatchObject({ actif: true, echecsConsecutifs: 0 });
  });
  it("le registre dit l'état de chaque connexion, et couper une connexion coupe la plateforme (A52-F8, A52-F9, A52-R1, A52-C1)", async () => {
    const r = await restaurant();
    expect((await refus(R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: false }))).code).toBe("accord-manquant");
    const p = await R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: true });
    const l = await R().connexions.liste(r.ctx, r.e);
    expect(l.resume).toEqual({ fonctionnent: 1, enPanne: 0, coupees: 0 });
    expect(l.connexions[0]).toMatchObject({ service: "simulee", simulee: true, etat: "active" });
    expect(l.connexions[0]!.lit.length).toBeGreaterThan(0);
    expect(l.connexions[0]!.ecrit.length).toBeGreaterThan(0);
    expect(l.connexions[0]!.accordLe).toBeInstanceOf(Date);
    await R().connexions.couper(r.ctx, r.e, l.connexions[0]!.id);
    expect((await R().connexions.liste(r.ctx, r.e)).resume.coupees).toBe(1);
    expect((await R().plateformes.liste(r.ctx, r.e))[0]).toMatchObject({ id: p.id, active: false });
    expect((await refus(R().plateformes.recevoir(r.compteId, r.e, "simulee", { reference: "X", lignes: [{ platId: r.p.burger, quantite: 1 }] }))).code).toBe("plateforme-non-reliee");
    expect((await refus(R().connexions.retablir(r.ctx, r.e, l.connexions[0]!.id, { accord: false }))).code).toBe("accord-manquant");
    await R().connexions.retablir(r.ctx, r.e, l.connexions[0]!.id, { accord: true });
    expect((await R().connexions.liste(r.ctx, r.e)).resume.fonctionnent).toBe(1);
    expect((await R().connexions.catalogue(r.ctx, r.e)).filter((c) => !c.branche).every((c) => c.raison)).toBe(true);
  });
});

// ---------------------------------------------------------------- Plateformes
async function livraison(opts: { auto?: boolean; commissionBp?: number } = {}) {
  const r = await restaurant();
  const l = await R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: true, avecCarte: true, commissionBp: opts.commissionBp ?? 2500, acceptationAuto: opts.auto });
  const cible = { compteId: r.compteId, etablissementId: r.e };
  return { ...r, lien: l.id, cible };
}
const cmd = (platId: string, ref = `ref-${++n}`, quantite = 1) => ({ reference: ref, client: { nom: "Sam" }, lignes: [{ platId, quantite }] });
describe("Plateformes de livraison (A06)", () => {
  it("relie une plateforme simulée en le disant ; refuse une plateforme sans connecteur ; la carte part à la plateforme", async () => {
    const r = await restaurant();
    expect((await refus(R().plateformes.relier(r.ctx, r.e, { plateforme: "uber-eats", accord: true }))).code).toBe("plateforme-non-branchee");
    expect((await refus(R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: true, commissionBp: 20000 }))).code).toBe("commission-invalide");
    const rep = await R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: true, avecCarte: true });
    expect(rep).toMatchObject({ simulee: true, message: expect.stringContaining("simulée") });
    expect(sim1.carte({ compteId: r.compteId, etablissementId: r.e }).map((x) => [x.nom, x.enVente])).toEqual(expect.arrayContaining([["Burger", true], ["Pizza", true], ["Tarte", true]]));
    expect((await refus(R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: true }))).code).toBe("deja-reliee");
  });
  it("une commande de plateforme devient une commande Feedy comme une autre : cuisine, chiffres, prix de la plateforme, paiement de la plateforme (A06-R1, A06-F3, A06-F5, A06-F7)", async () => {
    const r = await livraison();
    await R().plateformes.reglerPlat(r.ctx, r.e, r.lien, { platId: r.p.burger, prix: 1900 });
    const avant = await total(r);
    const rec = await R().plateformes.simulerCommande(r.ctx, r.e, r.lien, { ...cmd(r.p.burger, "UE-1", 2), lignes: [{ platId: r.p.burger, quantite: 2 }, { platId: r.p.pizza, quantite: 1, options: [(await f.carte.carte(r.ctx, r.e)).find((x) => x.nom === "Pizza")!.groupes[0]!.options.find((o) => o.nom === "Grande")!.id] }] });
    expect(rec).toMatchObject({ statut: "recue", deja: false });
    expect((await R().plateformes.simulerCommande(r.ctx, r.e, r.lien, cmd(r.p.burger, "UE-1"))).deja).toBe(true); // jamais deux fois
    expect(await total(r)).toBe(avant); // pas encore acceptée : rien dans les chiffres
    expect((await refus(R().plateformes.accepter(r.ctx, r.e, rec.id, { delaiMinutes: 999 }))).code).toBe("delai-invalide");
    const ok = await R().plateformes.accepter(r.ctx, r.e, rec.id, { delaiMinutes: 25 });
    expect(ok).toMatchObject({ delaiMinutes: 25, plateformeInformee: true, simulee: true });
    expect(sim1.decisions(r.cible).at(-1)).toMatchObject({ reference: "UE-1", decision: "acceptee", delai: 25 });
    expect((await refus(R().plateformes.accepter(r.ctx, r.e, rec.id))).code).toBe("deja-decidee");
    expect(ok.total).toBe(2 * 1900 + 1300 + 300); // les prix de la plateforme, l'option comprise
    expect(await total(r)).toBe(avant + ok.total);
    const chiffres = await f.chiffres.voir(r.ctx, r.e);
    expect(chiffres.chiffres.parCanal.find((x) => x.canal === "livraison")!.ttc).toBe(ok.total);
    expect(chiffres.chiffres.resume.resteAPayer).toBe(0);
    const bons = await f.commandes.bons(r.ctx, r.e);
    expect(bons.find((b) => b.commandeId === ok.commandeId)).toMatchObject({ canal: "livraison" });
    const [c] = (await sql_(r, sql`SELECT canal, origine, enseigne FROM commandes WHERE id = ${ok.commandeId}::uuid`)).rows as { canal: string; origine: string; enseigne: string | null }[];
    expect(c).toEqual({ canal: "livraison", origine: "plateforme:simulee", enseigne: null });
    await R().plateformes.remettre(r.ctx, r.e, ok.commandeId);
    expect((await sql_(r, sql`SELECT fermee_le FROM commandes WHERE id = ${ok.commandeId}::uuid`)).rows[0]).not.toEqual({ fermee_le: null });
  });
  it("refuser exige une raison ; une pause refuse tout ; l'acceptation automatique accepte, et refuse ce qui est épuisé (A06-F6, A06-F5)", async () => {
    const r = await livraison({ auto: true });
    const a = await R().plateformes.simulerCommande(r.ctx, r.e, r.lien, cmd(r.p.burger));
    expect(a.statut).toBe("acceptee");
    expect(sim1.decisions(r.cible).at(-1)).toMatchObject({ decision: "acceptee", delai: 20 });
    await f.carte.epuiser(r.ctx, r.e, r.p.tarte);
    const b = await R().plateformes.simulerCommande(r.ctx, r.e, r.lien, cmd(r.p.tarte));
    expect(b.statut).toBe("refusee");
    expect(sim1.decisions(r.cible).at(-1)).toMatchObject({ decision: "refusee", raison: expect.stringContaining("épuisé") });
    expect((await R().plateformes.commandes(r.ctx, r.e, { statut: "refusee" }))[0]!.raisonRefus).toContain("épuisé");
    await R().plateformes.mettreEnPause(r.ctx, r.e, r.lien, { raison: "Coup de feu" });
    expect((await R().plateformes.simulerCommande(r.ctx, r.e, r.lien, cmd(r.p.burger))).statut).toBe("refusee");
    await R().plateformes.reprendre(r.ctx, r.e, r.lien);
    expect((await R().plateformes.simulerCommande(r.ctx, r.e, r.lien, cmd(r.p.burger))).statut).toBe("acceptee");
    const manuel = await livraison();
    const c = await R().plateformes.simulerCommande(manuel.ctx, manuel.e, manuel.lien, cmd(manuel.p.burger));
    expect((await refus(R().plateformes.refuser(manuel.ctx, manuel.e, c.id, { raison: " " }))).code).toBe("raison-manquante");
    expect(await R().plateformes.refuser(manuel.ctx, manuel.e, c.id, { raison: "Cuisine fermée" })).toEqual({ plateformeInformee: true });
    expect((await refus(R().plateformes.simulerCommande(manuel.ctx, manuel.e, manuel.lien, { reference: "Z", lignes: [{ platId: "00000000-0000-0000-0000-000000000000", quantite: 1 }] }))).code).toBe("plat-inconnu");
  });
  it("un plat épuisé ou un ingrédient en rupture retire le plat de toutes les plateformes reliées, et l'y remet au retour (A06-R2, A06-C1)", async () => {
    const r = await restaurant();
    const l1 = (await R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: true, avecCarte: true })).id, l2 = (await R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee-2", accord: true, avecCarte: true })).id;
    const cible = { compteId: r.compteId, etablissementId: r.e };
    await R().plateformes.reglerPlat(r.ctx, r.e, l2, { platId: r.p.tarte, propose: false }); // la tarte n'est pas sur la deuxième plateforme
    const dit = (c: PlateformeSimulee, p: string) => c.enVente(cible, p);
    await f.carte.epuiser(r.ctx, r.e, r.p.burger);
    await distribuer();
    expect([dit(sim1, r.p.burger), dit(sim2, r.p.burger), dit(sim1, r.p.pizza)]).toEqual([false, false, true]);
    await f.carte.epuiser(r.ctx, r.e, r.p.burger, false);
    await f.carte.reactiver(r.ctx, r.e, r.p.burger, { ingredientId: r.frites, message: "ok" }).catch(() => {});
    await distribuer();
    expect([dit(sim1, r.p.burger), dit(sim2, r.p.burger)]).toEqual([true, true]);
    await f.carte.declarerRupture(r.ctx, r.e, r.frites); // burger et pizza contiennent l'ingrédient
    await distribuer();
    expect([sim1, sim2].map((s) => [dit(s, r.p.burger), dit(s, r.p.pizza)])).toEqual([[false, false], [false, false]]);
    expect(dit(sim1, r.p.tarte)).toBe(true);
    await f.carte.declarerRetour(r.ctx, r.e, r.frites);
    await distribuer();
    expect([sim1, sim2].map((s) => [dit(s, r.p.burger), dit(s, r.p.pizza)])).toEqual([[true, true], [true, true]]);
    expect((await R().plateformes.carteDe(r.ctx, r.e, l2)).find((x) => x.platId === r.p.tarte)).toMatchObject({ propose: false, enVente: false });
    expect(l1).not.toBe(l2);
  });
  it("une plateforme qui ne répond plus est notée en panne, le reste continue, et ce qui n'est pas parti est rejoué (A06-R3, A52-R2)", async () => {
    const r = await restaurant();
    await R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: true, avecCarte: true });
    await R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee-2", accord: true, avecCarte: true });
    const cible = { compteId: r.compteId, etablissementId: r.e };
    sim1.declarerPanne(true);
    await f.carte.epuiser(r.ctx, r.e, r.p.burger); // Feedy continue de fonctionner
    await distribuer();
    expect(sim2.enVente(cible, r.p.burger)).toBe(false); // l'autre plateforme est servie
    expect(sim1.enVente(cible, r.p.burger)).toBe(true); // celle-ci n'a rien reçu
    const liste = await R().plateformes.liste(r.ctx, r.e);
    expect(liste.find((x) => x.plateforme === "simulee")).toMatchObject({ etat: "panne", enAttente: 1 });
    expect(liste.find((x) => x.plateforme === "simulee")!.derniereErreur).toContain("ne répond pas");
    expect((await R().connexions.liste(r.ctx, r.e)).resume).toEqual({ fonctionnent: 1, enPanne: 1, coupees: 0 });
    expect((await sql_(r, sql`SELECT 1 FROM evenements WHERE type = 'plateformes.plateforme.en-panne'`)).rows.length).toBeGreaterThan(0);
    sim1.declarerPanne(false);
    await R().plateformes.tour();
    expect(sim1.enVente(cible, r.p.burger)).toBe(false);
    expect((await R().plateformes.liste(r.ctx, r.e)).find((x) => x.plateforme === "simulee")).toMatchObject({ etat: "ok", enAttente: 0 });
    expect((await R().connexions.liste(r.ctx, r.e)).resume.enPanne).toBe(0);
  });
  it("la ronde relève les commandes posées chez la plateforme ; une panne à la relève est notée sans arrêter les autres", async () => {
    const r = await livraison({ auto: true });
    sim1.poser(r.cible, cmd(r.p.burger, "POLL-1"));
    expect((await R().plateformes.tour()).recues).toBeGreaterThanOrEqual(1);
    expect((await R().plateformes.commandes(r.ctx, r.e)).map((c) => c.reference)).toContain("POLL-1");
    sim1.declarerPanne(true);
    expect((await R().plateformes.tour()).enPanne).toBeGreaterThanOrEqual(1);
    expect((await R().plateformes.liste(r.ctx, r.e))[0]!.etat).toBe("panne");
    sim1.declarerPanne(false);
  });
  it("chiffres par plateforme, commission comprise, à côté du reste du restaurant (A06-F4)", async () => {
    const r = await livraison({ commissionBp: 2500, auto: true });
    await R().plateformes.simulerCommande(r.ctx, r.e, r.lien, cmd(r.p.burger, "C1", 1)); // 16,00 € au prix livraison de la carte
    await R().plateformes.simulerCommande(r.ctx, r.e, r.lien, cmd(r.p.tarte, "C2", 1)); // 6,00 €
    await vendre(r.ctx, r.e, "Plat salle", 3000);
    const c = await R().plateformes.chiffres(r.ctx, r.e);
    expect(c.plateformes[0]).toMatchObject({ plateforme: "simulee", commandes: 2, ttc: 2200, commission: 550, net: 1650, commissionBp: 2500 });
    expect(c.restaurant.ttc).toBe(3000);
    expect(c.plateformes[0]!.ttc + c.restaurant.ttc).toBe(await total(r)); // le même total que Chiffres
    await R().plateformes.regler(r.ctx, r.e, r.lien, { commissionBp: 1800 });
    expect((await R().plateformes.chiffres(r.ctx, r.e)).plateformes[0]!.commission).toBe(396);
    expect((await refus(R().plateformes.regler(r.ctx, r.e, r.lien, { delaiPreparation: 0 }))).code).toBe("delai-invalide");
  });
});

// ---------------------------------------------------------------- Marques virtuelles
const TOUJOURS = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), [["00:00", "23:59"]] as [string, string][]]));
async function marques() {
  const r = await restaurant();
  const a = await R().marques.creer(r.ctx, r.e, { nom: "Burger Bros", horaires: TOUJOURS, emballage: "Boîte kraft", consignes: "Sauce à part" });
  const b = await R().marques.creer(r.ctx, r.e, { nom: "Ciao Pizza" });
  await R().marques.reglerPlat(r.ctx, r.e, a, { platId: r.p.burger, nom: "Big Bro", prix: 1400 });
  await R().marques.reglerPlat(r.ctx, r.e, b, { platId: r.p.pizza, nom: "Margherita", prix: 1100 });
  await R().marques.reglerPlat(r.ctx, r.e, b, { platId: r.p.burger, nom: "Burger italien", prix: 1450 });
  return { ...r, a, b };
}
describe("Marques virtuelles (A47)", () => {
  it("une enseigne a son nom et ses prix ; sa commande porte son nom sur le bon de cuisine, même cuisine, mêmes chiffres, chiffres ventilés (A47-F1, F2, F3, F5, F6, R2)", async () => {
    const r = await marques();
    expect((await refus(R().marques.creer(r.ctx, r.e, { nom: "burger bros" }))).code).toBe("nom-pris");
    expect((await R().marques.carteDe(r.ctx, r.e, r.a)).plats).toEqual([expect.objectContaining({ nom: "Big Bro", nomDansLaCarte: "Burger", prix: 1400, disponible: true })]);
    const c = await R().marques.commander(r.ctx, r.e, r.a, { client: { nom: "Sam" }, lignes: [{ platId: r.p.burger, quantite: 2 }] });
    expect(c).toMatchObject({ enseigne: "Burger Bros", total: 2800 });
    expect((await refus(R().marques.commander(r.ctx, r.e, r.a, { lignes: [{ platId: r.p.pizza }] }))).code).toBe("plat-hors-enseigne");
    await R().marques.commander(r.ctx, r.e, r.b, { lignes: [{ platId: r.p.pizza, options: [(await f.carte.carte(r.ctx, r.e)).find((x) => x.nom === "Pizza")!.groupes[0]!.options[1]!.id] }] });
    await vendre(r.ctx, r.e, "Plat salle", 3000);
    expect((await f.commandes.bons(r.ctx, r.e)).some((b) => b.commandeId === c.commandeId)).toBe(true); // le même écran de cuisine
    const bon = (await R().marques.bons(r.ctx, r.e)).find((b) => b.commandeId === c.commandeId)!;
    expect(bon).toMatchObject({ enseigne: "Burger Bros", emballage: "Boîte kraft", consignes: "Sauce à part", origine: null });
    const ch = await R().marques.chiffres(r.ctx, r.e);
    expect(ch.enseignes.map((x) => [x.enseigne, x.commandes, x.ttc])).toEqual([["Burger Bros", 1, 2800], ["Ciao Pizza", 1, expect.any(Number)]]);
    expect(ch.enseignes.reduce((s, x) => s + x.ttc, 0) + ch.sansEnseigne.ttc).toBe(ch.restaurant.ttc);
    expect(ch.restaurant.ttc).toBe(await total(r));
    expect(ch.sansEnseigne.ttc).toBe(3000);
  });
  it("une enseigne n'accepte de commande que dans ses horaires, et tant qu'elle est active (A47-F4)", async () => {
    const r = await marques();
    await R().marques.modifier(r.ctx, r.e, r.a, { horaires: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), [["03:00", "03:01"]]])) });
    expect((await refus(R().marques.commander(r.ctx, r.e, r.a, { lignes: [{ platId: r.p.burger }] }))).code).toBe("enseigne-fermee");
    expect((await R().marques.liste(r.ctx, r.e)).find((x) => x.id === r.a)!.ouverte).toBe(false);
    expect((await refus(R().marques.modifier(r.ctx, r.e, r.a, { horaires: { "9": [["10:00", "11:00"]] } }))).code).toBe("horaires-invalides");
    await R().marques.modifier(r.ctx, r.e, r.a, { horaires: null, active: false });
    expect((await refus(R().marques.commander(r.ctx, r.e, r.a, { lignes: [{ platId: r.p.burger }] }))).code).toBe("enseigne-inactive");
  });
  it("une rupture d'ingrédient retire les plats concernés de toutes les enseignes (A47-C1, A47-R1)", async () => {
    const r = await marques();
    await f.carte.declarerRupture(r.ctx, r.e, r.frites);
    for (const [id, nb] of [[r.a, 1], [r.b, 2]] as const) {
      const carte = (await R().marques.carteDe(r.ctx, r.e, id)).plats;
      expect(carte).toHaveLength(nb);
      expect(carte.every((x) => !x.disponible && x.raison?.includes("rupture"))).toBe(true);
    }
    expect((await refus(R().marques.commander(r.ctx, r.e, r.a, { lignes: [{ platId: r.p.burger }] }))).code).toBe("plat-indisponible");
    await f.carte.declarerRetour(r.ctx, r.e, r.frites);
    expect((await R().marques.carteDe(r.ctx, r.e, r.b)).plats.every((x) => x.disponible)).toBe(true);
    await f.carte.epuiser(r.ctx, r.e, r.p.burger);
    expect((await R().marques.carteDe(r.ctx, r.e, r.a)).plats[0]).toMatchObject({ disponible: false, raison: "Épuisé aujourd'hui." });
    expect((await refus(R().marques.commander(await membre(r, "serveur"), r.e, r.a, { lignes: [{ platId: r.p.pizza }] }))).statut).toBe(403);
  });
  it("une commande de plateforme pour une enseigne porte le nom de l'enseigne et ses prix", async () => {
    const r = await marques();
    const l = (await R().plateformes.relier(r.ctx, r.e, { plateforme: "simulee", accord: true, avecCarte: true, acceptationAuto: true })).id;
    await R().marques.modifier(r.ctx, r.e, r.b, { plateformes: ["simulee"] });
    expect((await refus(R().plateformes.simulerCommande(r.ctx, r.e, l, { ...cmd(r.p.tarte), enseigneId: r.b }))).code).toBe("plat-hors-enseigne");
    const grande = (await f.carte.carte(r.ctx, r.e)).find((v) => v.nom === "Pizza")!.groupes[0]!.options.find((o) => o.nom === "Normale")!.id;
    const x = await R().plateformes.simulerCommande(r.ctx, r.e, l, { ...cmd(r.p.pizza), lignes: [{ platId: r.p.pizza, quantite: 1, options: [grande] }], enseigneId: r.b });
    expect(x.statut).toBe("acceptee");
    const bon = (await R().marques.bons(r.ctx, r.e)).find((b) => b.enseigne === "Ciao Pizza")!;
    expect(bon).toMatchObject({ origine: "plateforme:simulee", canal: "livraison" });
    expect((await R().marques.chiffres(r.ctx, r.e)).enseignes.find((e) => e.enseigne === "Ciao Pizza")!.ttc).toBe(1100);
  });
});

// ---------------------------------------------------------------- HTTP
describe("par HTTP", () => {
  let app: INestApplication;
  beforeAll(async () => { app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication(); await app.init(); });
  afterAll(() => app.close());
  it("le gérant relie une plateforme, exporte la paie ; un développeur se présente avec son jeton", async () => {
    const r = await equipePaie();
    for (const a of ["plateformes", "connexions"]) await f.socle.apps.activer(r.ctx, r.e, a, { avecCeQuIlFaut: true });
    const jeton = (await f.socle.auth.connecter(r.email, "un-mot-de-passe-long")).jeton;
    const moi = (x: request.Test) => x.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", r.compteId);
    const base = `/etablissements/${r.e}`, http = () => request(app.getHttpServer());
    await heuresLea(r);
    const csv = await moi(http().get(`${base}/paie/mois/2026-10/export`)).expect(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.headers["x-feedy-provisoire"]).toBe("true");
    expect(csv.text).toContain("Léa;CDI;5;40,00;2,50");
    expect((await moi(http().get(`${base}/paie/mois/2026-13`)).expect(400)).body.code).toBe("mois-invalide");
    await moi(http().post(`${base}/plateformes`).send({ plateforme: "uber-eats", accord: true })).expect(409);
    const rel = await moi(http().post(`${base}/plateformes`).send({ plateforme: "simulee", accord: true })).expect(201);
    expect(rel.body).toMatchObject({ simulee: true });
    expect((await moi(http().get(`${base}/connexions`)).expect(200)).body.resume).toEqual({ fonctionnent: 1, enPanne: 0, coupees: 0 });
    const j = (await moi(http().post(`${base}/connexions/jetons`).send({ nom: "Dev", portee: "lecture" })).expect(201)).body;
    await http().get("/developpeurs/moi").set("Authorization", `Bearer ${j.jeton}`).expect(200).expect({ etablissementId: r.e, portee: "lecture" });
    await http().get("/developpeurs/moi").set("Authorization", "Bearer fdy_faux").expect(401);
    await http().get("/developpeurs/moi").expect(401);
  });
});
