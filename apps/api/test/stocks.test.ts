/** Les apps Fiches techniques (A20), Stocks (A25) et Achats (A26), contre une vraie base. Un restaurant neuf par test. */
import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { Refus } from "../src/socle/erreurs.js";
import type { Evenement } from "../src/socle/evenements.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
let n = 0;
const vus: Evenement[] = [];
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
const simple = (t: string) => t.replace(/ /g, " ");
const MOT_DE_PASSE = "un-mot-de-passe-long";

/** Un restaurant de burgers : la carte, les recettes, les prix d'achat, et les apps demandées (toute la chaîne par défaut). */
async function restaurant(apps: string[] = ["achats", "prise-de-commande", "plan-de-salle"]) {
  const email = `stocks${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir", etablissement: { nom: "Le Comptoir", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: MOT_DE_PASSE } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of apps) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  const ing = (nom: string, allergenes: string[] = []) => f.carte.creerIngredient(ctx, e, { nom, allergenes });
  const i = { pain: await ing("Pain à burger", ["gluten"]), boeuf: await ing("Bœuf"), cheddar: await ing("Cheddar", ["lait"]), sel: await ing("Sel"), poulet: await ing("Poulet") };
  const burgers = await f.carte.creerCategorie(ctx, e, "Burgers");
  const p = {
    classique: await f.carte.creerPlat(ctx, e, { nom: "Burger classique", prixSurPlace: 1800, categorieId: burgers, ingredients: [{ id: i.pain }, { id: i.boeuf }, { id: i.cheddar }, { id: i.sel, indispensable: false }],
      groupes: [{ nom: "Suppléments", choixMax: 2, options: [{ nom: "Double cheddar", supplement: 150, ingredientId: i.cheddar }, { nom: "Sans oignon" }] }] }),
    poulet: await f.carte.creerPlat(ctx, e, { nom: "Burger au poulet", prixSurPlace: 1750, categorieId: burgers, ingredients: [{ id: i.pain }, { id: i.poulet }] }),
    frites: await f.carte.creerPlat(ctx, e, { nom: "Frites", prixSurPlace: 500 }),
  };
  const option = async (nom: string) => (await f.carte.carte(ctx, e)).flatMap((x) => x.groupes.flatMap((g) => g.options)).find((o) => o.nom === nom)!.id;
  const ft = f.fichesTechniques;
  await ft.reglerIngredient(ctx, e, i.pain, { unite: "piece", prix: { centimes: 240, pour: 6 }, achat: { nom: "sachet de 6", facteur: 6 } });
  await ft.reglerIngredient(ctx, e, i.boeuf, { unite: "g", prix: { centimes: 1600, pour: 1000 } });
  await ft.reglerIngredient(ctx, e, i.cheddar, { unite: "g", prix: { centimes: 1000, pour: 1000 } });
  await ft.reglerIngredient(ctx, e, i.sel, { unite: "g", prix: { centimes: 100, pour: 1000 } });
  await ft.reglerIngredient(ctx, e, i.poulet, { unite: "g", prix: { centimes: 900, pour: 1000 } });
  await ft.composer(ctx, e, p.classique, { ingredients: [{ id: i.pain, quantite: 1 }, { id: i.boeuf, quantite: 150 }, { id: i.cheddar, quantite: 20 }, { id: i.sel, quantite: 2 }], options: [{ optionId: await option("Double cheddar"), quantite: 30 }] });
  await ft.composer(ctx, e, p.poulet, { ingredients: [{ id: i.pain, quantite: 1 }, { id: i.poulet, quantite: 120 }] });
  const x = { ...r, email, ctx, e, i, p, burgers, option };
  // le sel n'est pas suivi : inutile de le compter
  if (apps.includes("achats") || apps.includes("stocks")) for (const id of [i.pain, i.boeuf, i.cheddar, i.poulet]) await f.stocks.reglerSuivi(ctx, e, id, { suivi: true });
  return x;
}
type R = Awaited<ReturnType<typeof restaurant>>;
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Marc", email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
/** Met le stock au niveau donné, par un inventaire. */
async function compterTout(r: R, q: Partial<Record<keyof R["i"], number>>) {
  const inv = await f.stocks.ouvrirInventaire(r.ctx, r.e);
  for (const [nom, quantite] of Object.entries(q)) await f.stocks.compter(r.ctx, r.e, inv, { ingredientId: r.i[nom as keyof R["i"]], quantite: quantite! });
  return f.stocks.cloturerInventaire(r.ctx, r.e, inv);
}
const DEPART = { pain: 10, boeuf: 5000, cheddar: 1000, poulet: 2000 };
/** Ouvre une table, prend les plats, les envoie en cuisine, et laisse les apps réagir. */
async function vendre(r: R, plats: { platId: string; quantite?: number; options?: string[] }[], ctx = r.ctx) {
  const t = await f.plan.creerTable(r.ctx, r.e, { nom: `T${++n}` });
  const c = await f.plan.ouvrir(ctx, r.e, t.id, 2);
  const lignes: string[] = [];
  for (const p of plats) lignes.push(await f.commandes.ajouter(ctx, r.e, c, p));
  await f.commandes.envoyer(ctx, r.e, c);
  await f.socle.evenements.traiter(5000);
  return { c, lignes };
}
const stock = async (r: R) => Object.fromEntries((await f.stocks.stock(r.ctx, r.e)).map((a) => [a.nom, a]));
const quantites = async (r: R) => Object.fromEntries((await f.stocks.stock(r.ctx, r.e)).map((a) => [a.nom, a.quantite]));
const carte = async (r: R) => Object.fromEntries((await f.carte.carte(r.ctx, r.e)).map((p) => [p.nom, p]));
const evenements = (r: R, type: string) => vus.filter((e) => e.compteId === r.compteId && e.type === type).map((e) => e.donnees);
const journal = async (r: R, action: string) => (await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT cible, donnees, membre_id FROM journal WHERE action = ${action} ORDER BY id`))).rows as { cible: string; donnees: Record<string, unknown>; membre_id: string | null }[];

beforeAll(() => { f = creerFeedy(URL_APP); f.socle.evenements.observer((e) => { vus.push(e); }); });
afterAll(() => f.socle.base.fermer());

describe("les trois apps dans le registre", () => {
  it("existent avec leur numéro, en phase 2, et s'activent dans l'ordre : Carte, Fiches techniques, Stocks, Achats", async () => {
    const reg = f.socle.registre;
    expect(["fiches-techniques", "stocks", "achats"].map((c) => [reg.app(c).numero, reg.app(c).phase, reg.app(c).besoinDe])).toEqual([["A20", 2, ["carte"]], ["A25", 2, ["fiches-techniques"]], ["A26", 2, ["stocks"]]]);
    expect(reg.besoinsComplets("achats")).toEqual(["carte", "fiches-techniques", "stocks"]);
    expect(reg.app("stocks").ecoute).toEqual(["prise-de-commande.commande.envoyee", "prise-de-commande.ligne.annulee"]);
  });
});

describe("Fiches techniques (A20)", () => {
  it("la fiche ajoute les quantités aux ingrédients choisis dans la Carte, sans seconde liste d'ingrédients (A20-R1, A20-F1)", async () => {
    const r = await restaurant(["fiches-techniques"]);
    const fiche = await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique);
    expect(fiche.ingredients.map((l) => [l.nom, l.quantite, l.unite, l.indispensable])).toEqual([["Bœuf", 150, "g", true], ["Cheddar", 20, "g", true], ["Pain à burger", 1, "piece", true], ["Sel", 2, "g", false]]);
    // un ingrédient qui n'est pas sur le plat dans la Carte ne s'ajoute pas par la fiche
    const absent = await refus(f.fichesTechniques.composer(r.ctx, r.e, r.p.classique, { ingredients: [{ id: r.i.poulet, quantite: 100 }] }));
    expect(absent.code).toBe("ingredient-absent");
    expect(absent.message).toContain("dans la Carte");
    // les tables de la Carte ne sont pas doublées : les ingrédients de la fiche sont ceux de la Carte
    expect((await f.fichesTechniques.ingredients(r.ctx, r.e)).map((x) => x.id).sort()).toEqual((await f.carte.ingredients(r.ctx, r.e)).map((x) => x.id).sort());
    // une quantité doit être un entier positif, et l'ingrédient doit avoir son unité
    expect((await refus(f.fichesTechniques.composer(r.ctx, r.e, r.p.classique, { ingredients: [{ id: r.i.pain, quantite: 1.5 }] }))).code).toBe("quantite-invalide");
    const farine = await f.carte.creerIngredient(r.ctx, r.e, { nom: "Farine" });
    await f.carte.modifierPlat(r.ctx, r.e, r.p.frites, { ingredients: [{ id: farine }] });
    const sansUnite = await refus(f.fichesTechniques.composer(r.ctx, r.e, r.p.frites, { ingredients: [{ id: farine, quantite: 10 }] }));
    expect([sansUnite.code, sansUnite.message]).toEqual(["unite-manquante", "Indiquez d'abord l'unité de Farine : grammes, millilitres ou pièces."]);
    expect((await refus(f.fichesTechniques.reglerIngredient(r.ctx, r.e, farine, { rendement: 90 }))).code).toBe("unite-manquante");
  });
  it("les quantités tiennent quand la Carte réécrit les ingrédients du plat, et ne comptent plus pour un ingrédient retiré du plat", async () => {
    const r = await restaurant(["fiches-techniques"]);
    await f.carte.modifierPlat(r.ctx, r.e, r.p.poulet, { ingredients: [{ id: r.i.poulet }] });
    expect((await f.fichesTechniques.fiche(r.ctx, r.e, r.p.poulet)).ingredients.map((l) => [l.nom, l.quantite])).toEqual([["Poulet", 120]]);
    await f.carte.modifierPlat(r.ctx, r.e, r.p.poulet, { ingredients: [{ id: r.i.pain }, { id: r.i.poulet }, { id: r.i.cheddar }] });
    const fiche = await f.fichesTechniques.fiche(r.ctx, r.e, r.p.poulet);
    expect(fiche.ingredients.map((l) => [l.nom, l.quantite])).toEqual([["Cheddar", null], ["Pain à burger", 1], ["Poulet", 120]]);
    expect(fiche).toMatchObject({ complet: false, manquants: ["Cheddar : quantité à indiquer"] });
  });
  it("le coût d'un plat est la somme de ses ingrédients au dernier prix d'achat, avec sa marge hors taxes (A20-R2, A20-F2)", async () => {
    const r = await restaurant(["fiches-techniques"]);
    const fiche = await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique);
    // 1 pain (2,40 € les 6) = 40 ; 150 g de bœuf à 16 € le kilo = 240 ; 20 g de cheddar à 10 € le kilo = 20 ; 2 g de sel = 0
    expect(fiche.ingredients.map((l) => l.cout)).toEqual([240, 20, 40, 0]);
    expect(fiche).toMatchObject({ cout: 300, complet: true, prix: { ttc: 1800, ht: 1607, tauxTva: 120 }, marge: 1307, tauxMarge: 813, partCout: 187 });
    const toutes = await f.fichesTechniques.fichesDe(r.ctx, r.e);
    expect(toutes.map((x) => [x.nom, x.cout])).toEqual([["Burger classique", 300], ["Burger au poulet", 40 + 108], ["Frites", 0]]);
  });
  it("changer le prix d'achat du bœuf met à jour le coût et la marge de tous les plats qui en contiennent (A20-C1, A20-F6)", async () => {
    const r = await restaurant(["fiches-techniques"]);
    const tartare = await f.carte.creerPlat(r.ctx, r.e, { nom: "Tartare", prixSurPlace: 1950, ingredients: [{ id: r.i.boeuf }] });
    await f.fichesTechniques.composer(r.ctx, r.e, tartare, { ingredients: [{ id: r.i.boeuf, quantite: 180 }] });
    const avant = Object.fromEntries((await f.fichesTechniques.fichesDe(r.ctx, r.e)).map((x) => [x.nom, [x.cout, x.marge]]));
    expect(avant).toMatchObject({ "Burger classique": [300, 1307], Tartare: [288, 1741 - 288], "Burger au poulet": [148, 1562 - 148] });
    await f.fichesTechniques.reglerIngredient(r.ctx, r.e, r.i.boeuf, { prix: { centimes: 2000, pour: 1000 } });
    const apres = Object.fromEntries((await f.fichesTechniques.fichesDe(r.ctx, r.e)).map((x) => [x.nom, [x.cout, x.marge]]));
    expect(apres).toMatchObject({ "Burger classique": [360, 1247], Tartare: [360, 1741 - 360], "Burger au poulet": [148, 1562 - 148] });
    // l'ancien et le nouveau prix sont gardés, et les autres apps sont prévenues des plats touchés
    expect((await journal(r, "fiches-techniques.prix")).at(-1)).toMatchObject({ cible: "Bœuf", donnees: { avant: { centimes: 1600, pour: 1000 }, apres: { centimes: 2000, pour: 1000 } } });
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "fiches-techniques.cout.change").at(-1)).toMatchObject({ ingredient: "Bœuf", plats: expect.arrayContaining([r.p.classique, tartare]) });
  });
  it("le rendement compte les pertes à la préparation dans le coût (A20-F5)", async () => {
    const r = await restaurant(["fiches-techniques"]);
    await f.fichesTechniques.reglerIngredient(r.ctx, r.e, r.i.boeuf, { rendement: 75 });
    const fiche = await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique);
    expect(fiche.ingredients[0]).toMatchObject({ quantite: 150, rendement: 75, brut: 200, cout: 320 });
    expect((await refus(f.fichesTechniques.reglerIngredient(r.ctx, r.e, r.i.boeuf, { rendement: 0 }))).code).toBe("rendement-invalide");
  });
  it("les allergènes d'un plat viennent de ses ingrédients, par la Carte : la fiche n'y ajoute rien (A20-R3)", async () => {
    const r = await restaurant(["fiches-techniques"]);
    expect((await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique)).allergenes).toEqual((await carte(r))["Burger classique"]!.allergenes);
    await f.carte.reglerAllergenes(r.ctx, r.e, r.i.boeuf, ["sulfites"]);
    const fiche = await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique);
    expect(fiche.allergenes).toEqual((await carte(r))["Burger classique"]!.allergenes);
    expect(fiche.allergenes).toContain("sulfites");
  });
  it("les options d'un plat ont leurs propres ingrédients, avec leur quantité et leur coût (A20-R4)", async () => {
    const r = await restaurant(["fiches-techniques"]);
    const fiche = await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique);
    expect(fiche.options.map((o) => [o.nom, o.ingredient, o.quantite, o.cout, o.marge])).toEqual([["Double cheddar", "Cheddar", 30, 30, 134 - 30], ["Sans oignon", null, null, 0, 0]]);
    const sans = await refus(f.fichesTechniques.composer(r.ctx, r.e, r.p.classique, { options: [{ optionId: await r.option("Sans oignon"), quantite: 5 }] }));
    expect(sans.code).toBe("option-sans-ingredient");
    expect((await refus(f.fichesTechniques.composer(r.ctx, r.e, r.p.poulet, { options: [{ optionId: await r.option("Double cheddar"), quantite: 5 }] }))).code).toBe("option-inconnue");
  });
  it("garde les étapes et les photos de dressage (A20-F3)", async () => {
    const r = await restaurant(["fiches-techniques"]);
    await f.fichesTechniques.composer(r.ctx, r.e, r.p.classique, { etapes: [{ texte: " Saisir le steak 2 minutes de chaque côté. " }, { texte: "Dresser sur le pain toasté.", photo: "fichier-123" }] });
    const fiche = await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique);
    expect(fiche.etapes).toEqual([{ texte: "Saisir le steak 2 minutes de chaque côté.", photo: null }, { texte: "Dresser sur le pain toasté.", photo: "fichier-123" }]);
    expect(fiche.ingredients).toHaveLength(4); // les quantités ne bougent pas quand on n'écrit que les étapes
    expect((await refus(f.fichesTechniques.composer(r.ctx, r.e, r.p.classique, { etapes: [{ texte: "  " }] }))).code).toBe("etape-vide");
  });
  it("conseille un prix de vente pour la marge visée de la catégorie, ou celle de l'établissement (A20-F7)", async () => {
    const r = await restaurant(["fiches-techniques"]);
    expect((await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique)).prixConseille).toBeNull();
    await f.fichesTechniques.reglerMarge(r.ctx, r.e, null, 60);
    await f.fichesTechniques.reglerMarge(r.ctx, r.e, r.burgers, 70);
    expect(await f.fichesTechniques.marges(r.ctx, r.e)).toEqual({ etablissement: 60, categories: [{ categorieId: r.burgers, nom: "Burgers", marge: 70 }] });
    expect(await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique)).toMatchObject({ margeVisee: 70, prixConseille: { ht: 1000, ttc: 1120 } });
    expect(await f.fichesTechniques.fiche(r.ctx, r.e, r.p.frites)).toMatchObject({ margeVisee: 60 }); // sans catégorie : la marge de l'établissement
    await f.fichesTechniques.reglerMarge(r.ctx, r.e, r.burgers, null);
    expect((await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique)).margeVisee).toBe(60);
    expect((await refus(f.fichesTechniques.reglerMarge(r.ctx, r.e, null, 100))).code).toBe("marge-invalide");
  });
  it("la cuisine lit la recette sans voir les coûts, et ne la modifie pas sans le droit", async () => {
    const r = await restaurant(["fiches-techniques"]);
    const cuisine = await membre(r, "cuisine");
    const fiche = await f.fichesTechniques.fiche(cuisine, r.e, r.p.classique);
    expect(fiche.ingredients.map((l) => [l.quantite, l.cout])).toEqual([[150, null], [20, null], [1, null], [2, null]]);
    expect(fiche).toMatchObject({ cout: null, marge: null, tauxMarge: null, prixConseille: null });
    expect((await f.fichesTechniques.ingredients(cuisine, r.e)).every((i) => i.prix === null)).toBe(true);
    expect((await f.fichesTechniques.ingredients(r.ctx, r.e)).find((i) => i.nom === "Pain à burger")).toMatchObject({ unite: "piece", prix: { centimes: 240, pour: 6 }, achat: { nom: "sachet de 6", facteur: 6 } });
    expect((await refus(f.fichesTechniques.composer(cuisine, r.e, r.p.classique, { etapes: [] }))).code).toBe("droit-manquant");
    expect((await refus(f.fichesTechniques.reglerIngredient(cuisine, r.e, r.i.boeuf, { prix: null }))).code).toBe("droit-manquant");
  });
  it("refuse de changer l'unité d'un ingrédient déjà compté dans une recette", async () => {
    const r = await restaurant(["fiches-techniques"]);
    const x = await refus(f.fichesTechniques.reglerIngredient(r.ctx, r.e, r.i.boeuf, { unite: "piece" }));
    expect([x.code, x.statut]).toEqual(["unite-utilisee", 409]);
    expect((await refus(f.fichesTechniques.reglerIngredient(r.ctx, r.e, r.i.boeuf, { unite: "litre" as never }))).code).toBe("unite-inconnue");
    expect((await refus(f.fichesTechniques.reglerIngredient(r.ctx, r.e, r.i.boeuf, { prix: { centimes: 12.5, pour: 1 } }))).code).toBe("prix-invalide");
  });
});

describe("Stocks (A25) : les ventes", () => {
  it("chaque vente retire du stock les ingrédients de la recette, options comprises ; une annulation les remet (A25-R1, A25-F1, M4-3)", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    const serveur = await membre(r, "responsable");
    const { c, lignes } = await vendre(r, [{ platId: r.p.classique, quantite: 2, options: [await r.option("Double cheddar")] }, { platId: r.p.poulet }, { platId: r.p.frites }], serveur);
    // 2 classiques au double cheddar : 2 pains, 300 g de bœuf, 2 × (20 + 30) g de cheddar ; 1 poulet : 1 pain, 120 g de poulet
    expect(await quantites(r)).toEqual({ "Pain à burger": 7, "Bœuf": 4700, Cheddar: 900, Poulet: 1880, Sel: 0 });
    // chaque mouvement est daté et signé par celui qui a envoyé la commande ; le sel, non suivi, n'en a pas
    const ms = await f.stocks.mouvements(r.ctx, r.e, { sorte: "vente" });
    expect(ms.map((m) => [m.ingredient, m.quantite]).sort()).toEqual([["Bœuf", -300], ["Cheddar", -100], ["Pain à burger", -1], ["Pain à burger", -2], ["Poulet", -120]]);
    expect(ms.every((m) => m.par === serveur.membreId && m.parNom === "Marc" && m.le instanceof Date && m.ligneId !== null)).toBe(true);
    expect(ms.find((m) => m.ingredient === "Bœuf")).toMatchObject({ valeur: -480, stockApres: 4700 });
    // l'annulation des deux classiques remet exactement ce qui était sorti
    await f.commandes.retirer(r.ctx, r.e, c, lignes[0]!, "Erreur de table");
    await f.socle.evenements.traiter(5000);
    expect(await quantites(r)).toEqual({ "Pain à burger": 9, "Bœuf": 5000, Cheddar: 1000, Poulet: 1880, Sel: 0 });
    const remis = (await f.stocks.mouvements(r.ctx, r.e, { ingredientId: r.i.boeuf }))[0]!;
    expect(remis).toMatchObject({ sorte: "vente", quantite: 300, raison: "Annulation : Erreur de table", ligneId: lignes[0] });
  });
  it("une ligne retirée avant l'envoi en cuisine ne touche pas au stock", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    const t = await f.plan.creerTable(r.ctx, r.e, { nom: "9" }), c = await f.plan.ouvrir(r.ctx, r.e, t.id, 1);
    const l = await f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.poulet });
    await f.commandes.retirer(r.ctx, r.e, c, l);
    await f.socle.evenements.traiter(5000);
    expect(await quantites(r)).toMatchObject({ "Pain à burger": 10, Poulet: 2000 });
  });
  it("vendre le dernier pain à burger rend tous les burgers indisponibles sans action de l'équipe, et la prévient (A25-C1, A25-R2, A25-F2, M4-4)", async () => {
    const r = await restaurant();
    await compterTout(r, { ...DEPART, pain: 2 });
    await vendre(r, [{ platId: r.p.classique }]);
    expect((await carte(r))["Burger au poulet"]).toMatchObject({ etat: "en-vente", commandable: true });
    await vendre(r, [{ platId: r.p.poulet }]); // le dernier pain
    const c = await carte(r);
    expect(c["Burger classique"]).toMatchObject({ etat: "desactive", commandable: false, ruptures: [{ nom: "Pain à burger" }] });
    expect(c["Burger au poulet"]).toMatchObject({ etat: "desactive", commandable: false });
    expect(c["Frites"]!.etat).toBe("en-vente");
    expect((await stock(r))["Pain à burger"]).toMatchObject({ quantite: 0, enRupture: true });
    // côté clients (carte QR, commande), les burgers ne sont plus proposés
    expect((await f.carte.carteDesClients(r.compteId, r.e)).map((p) => p.nom)).toEqual(["Frites"]);
    // on ne peut plus en prendre
    const t = await f.plan.creerTable(r.ctx, r.e, { nom: "8" }), cmd = await f.plan.ouvrir(r.ctx, r.e, t.id, 1);
    expect((await refus(f.commandes.ajouter(r.ctx, r.e, cmd, { platId: r.p.classique }))).code).toBe("plat-indisponible");
    // toute l'équipe reçoit la phrase de la Carte ; personne ne l'a signée : c'est le stock qui parle
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "carte.ingredient.rupture")).toEqual([expect.objectContaining({ ingredient: "Pain à burger", message: "Pain à burger en rupture. Désactivés : burger classique, burger au poulet.", par: null })]);
    expect(await journal(r, "carte.ingredient.rupture")).toEqual([expect.objectContaining({ cible: "Pain à burger", membre_id: null })]);
  });
  it("une option dont l'ingrédient tombe à zéro est retirée, le plat reste en vente", async () => {
    const r = await restaurant();
    await compterTout(r, { ...DEPART, cheddar: 20 });
    await f.carte.modifierPlat(r.ctx, r.e, r.p.classique, { ingredients: [{ id: r.i.pain }, { id: r.i.boeuf }, { id: r.i.cheddar, indispensable: false }] });
    await vendre(r, [{ platId: r.p.classique }]);
    const c = (await carte(r))["Burger classique"]!;
    expect(c.commandable).toBe(true);
    expect(c.groupes[0]!.options.map((o) => [o.nom, o.disponible])).toEqual([["Double cheddar", false], ["Sans oignon", true]]);
  });
  it("le stock peut être faux : la cuisine remet un produit à la main, les ventes continuent sous zéro, et elle peut déclarer une rupture sans attendre (A25-R3)", async () => {
    const r = await restaurant();
    await compterTout(r, { ...DEPART, pain: 1 });
    await vendre(r, [{ platId: r.p.poulet }]);
    expect((await carte(r))["Burger classique"]!.etat).toBe("desactive");
    // il restait un sachet au frigo : la cuisine remet le pain, sans inventaire
    const cuisine = await membre(r, "cuisine");
    await f.carte.declarerRetour(cuisine, r.e, r.i.pain);
    expect((await carte(r))["Burger classique"]!.etat).toBe("en-vente");
    await vendre(r, [{ platId: r.p.classique, quantite: 2 }]);
    expect((await stock(r))["Pain à burger"]).toMatchObject({ quantite: -2, enRupture: false });
    expect((await carte(r))["Burger classique"]!.etat).toBe("en-vente"); // pas de seconde rupture : le stock ne sait plus
    // à l'inverse : le stock dit qu'il reste du bœuf, la cuisine voit que non
    await f.carte.declarerRupture(cuisine, r.e, r.i.boeuf);
    expect((await stock(r))["Bœuf"]).toMatchObject({ quantite: 4700, enRupture: true });
    expect((await carte(r))["Burger classique"]!.etat).toBe("desactive");
  });
  it("un ingrédient qui n'est pas suivi n'est jamais compté ni mis en rupture par le stock", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.poulet, { suivi: false });
    await vendre(r, [{ platId: r.p.poulet, quantite: 30 }]);
    expect(await quantites(r)).toMatchObject({ Poulet: 2000, Sel: 0 });
    expect((await carte(r))["Burger au poulet"]!.etat).toBe("desactive"); // le pain, lui, est tombé à zéro
    const x = await refus(f.stocks.noterSortie(r.ctx, r.e, { ingredientId: r.i.sel, sorte: "perte", quantite: 10 }));
    expect([x.code, x.message]).toEqual(["non-suivi", "Sel n'est pas suivi en stock. Activez son suivi dans les réglages des Stocks."]);
    // sans unité, un ingrédient ne peut pas être suivi
    const farine = await f.carte.creerIngredient(r.ctx, r.e, { nom: "Farine" });
    expect((await refus(f.stocks.reglerSuivi(r.ctx, r.e, farine, { suivi: true }))).code).toBe("unite-manquante");
  });
  it("sans l'app Stocks, une vente ne touche à rien et l'app refuse de répondre", async () => {
    const r = await restaurant(["fiches-techniques", "prise-de-commande", "plan-de-salle"]);
    await vendre(r, [{ platId: r.p.classique }]);
    const ms = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT 1 FROM stock_mouvements`));
    expect(ms.rows).toEqual([]);
    expect((await refus(f.stocks.stock(r.ctx, r.e))).code).toBe("app-coupee");
    expect((await refus(f.achats.fournisseurs(r.ctx, r.e))).code).toBe("app-coupee");
  });
});

describe("Stocks (A25) : mouvements, alertes, valeur", () => {
  it("note une perte, une casse ou un repas du personnel, avec son auteur et sa date (A25-R4, A25-F4, A25-F13, M4-7)", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    const cuisine = await membre(r, "serveur"); // la cuisine et le responsable peuvent noter une perte, pas un serveur
    expect((await refus(f.stocks.noterSortie(cuisine, r.e, { ingredientId: r.i.boeuf, sorte: "perte", quantite: 400 }))).code).toBe("droit-manquant");
    expect(await f.stocks.noterSortie(r.ctx, r.e, { ingredientId: r.i.boeuf, sorte: "perte", quantite: 400, raison: " Chambre froide en panne " })).toEqual({ quantite: 4600, rupture: null });
    await f.stocks.noterSortie(r.ctx, r.e, { ingredientId: r.i.pain, sorte: "casse", quantite: 2 });
    await f.stocks.noterSortie(r.ctx, r.e, { ingredientId: r.i.poulet, sorte: "repas-personnel", quantite: 360 });
    const ms = await f.stocks.mouvements(r.ctx, r.e);
    expect(ms.slice(0, 3).map((m) => [m.sorte, m.ingredient, m.quantite, m.valeur, m.stockApres, m.raison, m.parNom])).toEqual([
      ["repas-personnel", "Poulet", -360, -324, 1640, null, "Inès"], ["casse", "Pain à burger", -2, -80, 8, null, "Inès"], ["perte", "Bœuf", -400, -640, 4600, "Chambre froide en panne", "Inès"]]);
    expect(ms.every((m) => m.le instanceof Date && m.par === r.ctx.membreId)).toBe(true);
    // toutes les sortes de mouvement existent : inventaire (le stock de départ), vente, réception
    expect([...new Set(ms.map((m) => m.sorte))].sort()).toEqual(["casse", "inventaire", "perte", "repas-personnel"]);
    expect((await journal(r, "stocks.perte"))[0]).toMatchObject({ cible: "Bœuf", donnees: { quantite: 400, raison: "Chambre froide en panne" } });
    // l'historique se lit par ingrédient, page par page
    expect((await f.stocks.mouvements(r.ctx, r.e, { ingredientId: r.i.boeuf })).map((m) => m.sorte)).toEqual(["perte", "inventaire"]);
    expect(await f.stocks.mouvements(r.ctx, r.e, { avant: ms.at(-1)!.id })).toEqual([]);
    expect((await refus(f.stocks.noterSortie(r.ctx, r.e, { ingredientId: r.i.boeuf, sorte: "perte", quantite: 0 }))).code).toBe("quantite-invalide");
    expect((await refus(f.stocks.noterSortie(r.ctx, r.e, { ingredientId: r.i.boeuf, sorte: "vol" as never, quantite: 1 }))).code).toBe("sorte-inconnue");
  });
  it("une perte qui vide le stock met l'ingrédient en rupture, comme une vente", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    const s = await f.stocks.noterSortie(r.ctx, r.e, { ingredientId: r.i.poulet, sorte: "perte", quantite: 2000, raison: "Date dépassée" });
    expect(s).toEqual({ quantite: 0, rupture: "Poulet en rupture. Désactivés : burger au poulet." });
    expect((await carte(r))["Burger au poulet"]!.etat).toBe("desactive");
  });
  it("un mouvement ne se modifie pas et ne s'efface pas : la base le refuse", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    await expect(f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE stock_mouvements SET quantite = 0`))).rejects.toThrow();
    await expect(f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`DELETE FROM stock_mouvements`))).rejects.toThrow();
    await expect(f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`DELETE FROM stock_ecarts`))).rejects.toThrow();
  });
  it("prévient quand un ingrédient passe sous son seuil, et le montre comme bas (A25-F5, A25-F11)", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.pain, { seuil: 8, aRecommander: 24 });
    await vendre(r, [{ platId: r.p.poulet }]);
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "stocks.ingredient.bas")).toEqual([]);
    expect((await stock(r))["Pain à burger"]).toMatchObject({ quantite: 9, seuil: 8, aRecommander: 24, bas: false, lisible: "9 pièces" });
    await vendre(r, [{ platId: r.p.poulet }]);
    await vendre(r, [{ platId: r.p.poulet }]); // déjà sous le seuil : pas de seconde alerte
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "stocks.ingredient.bas").map((d) => simple(d.message as string))).toEqual(["Pain à burger : il en reste 8 pièces. Pensez à en recommander."]);
    expect((await stock(r))["Pain à burger"]).toMatchObject({ quantite: 7, bas: true });
    expect((await refus(f.stocks.reglerSuivi(r.ctx, r.e, r.i.pain, { seuil: -1 }))).code).toBe("seuil-invalide");
  });
  it("donne la valeur du stock au coût moyen pondéré, au total et par lieu (A25-F6, A25-R5, A25-F8, M4-8)", async () => {
    const r = await restaurant();
    const frigo = await f.stocks.creerLieu(r.ctx, r.e, "Frigo"), reserve = await f.stocks.creerLieu(r.ctx, r.e, " Réserve ");
    expect((await refus(f.stocks.creerLieu(r.ctx, r.e, "Frigo"))).code).toBe("nom-pris");
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.boeuf, { lieuId: frigo });
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.cheddar, { lieuId: frigo });
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.pain, { lieuId: reserve });
    await compterTout(r, DEPART); // valorisé au dernier prix d'achat : pain 400, bœuf 8000, cheddar 1000, poulet 1800
    // une livraison de bœuf plus chère : 5 kg à 20 € le kilo. Coût moyen : (8000 + 10000) / 10 kg = 18 € le kilo
    const dupont = await f.achats.creerFournisseur(r.ctx, r.e, { nom: "Boucherie Dupont" });
    await f.achats.recevoirSansCommande(r.ctx, r.e, { fournisseurId: dupont, lignes: [{ ingredientId: r.i.boeuf, conditionnement: "kilo", facteur: 1000, prix: 2000, recue: 5 }] });
    await f.stocks.noterSortie(r.ctx, r.e, { ingredientId: r.i.boeuf, sorte: "perte", quantite: 1000 }); // sort au coût moyen : 1800
    const v = await f.stocks.valeur(r.ctx, r.e);
    expect(v.total).toBe(400 + 16_200 + 1000 + 1800);
    expect(v.methode).toBe("cout-moyen-pondere");
    expect(v.parLieu).toEqual(expect.arrayContaining([{ lieuId: frigo, lieu: "Frigo", valeur: 17_200 }, { lieuId: reserve, lieu: "Réserve", valeur: 400 }, { lieuId: null, lieu: null, valeur: 1800 }]));
    expect(v.articles.find((a) => a.nom === "Bœuf")).toMatchObject({ quantite: 9000, valeur: 16_200 });
    expect(await f.stocks.lieux(r.ctx, r.e)).toEqual([{ id: frigo, nom: "Frigo" }, { id: reserve, nom: "Réserve" }]);
    // retirer un lieu ne retire pas ce qu'il contient
    await f.stocks.supprimerLieu(r.ctx, r.e, frigo);
    expect((await stock(r))["Bœuf"]).toMatchObject({ quantite: 9000, lieuId: null, lieu: null });
    // la valeur ne se montre qu'à qui en a le droit
    const cuisine = await membre(r, "cuisine");
    expect((await refus(f.stocks.valeur(cuisine, r.e))).code).toBe("droit-manquant");
    expect((await f.stocks.stock(cuisine, r.e)).every((a) => a.valeur === null)).toBe(true);
    expect((await stock(r))["Bœuf"]!.valeur).toBe(16_200);
  });
  it("les données d'un restaurant ne se voient pas d'un autre", async () => {
    const a = await restaurant(), b = await restaurant();
    await compterTout(a, DEPART);
    expect((await f.stocks.stock(b.ctx, b.e)).every((x) => x.quantite === 0)).toBe(true);
    for (const table of ["stock_articles", "stock_mouvements", "stock_recettes", "stock_ecarts", "stock_inventaires"]) {
      const vues = await f.socle.base.pourCompte(b.compteId, (tx) => tx.execute(sql`SELECT compte_id FROM ${sql.identifier(table)}`));
      expect(vues.rows.every((x) => (x as { compte_id: string }).compte_id === b.compteId)).toBe(true);
    }
    expect((await refus(f.stocks.stock(b.ctx, a.e))).code).toBe("introuvable");
    expect((await refus(f.fichesTechniques.fiche(b.ctx, a.e, a.p.classique))).code).toBe("introuvable");
    expect((await refus(f.stocks.noterSortie(b.ctx, b.e, { ingredientId: a.i.boeuf, sorte: "perte", quantite: 1 }))).code).toBe("introuvable");
    expect((await refus(f.achats.commandes(b.ctx, a.e))).code).toBe("introuvable");
  });
});

describe("Stocks (A25) : l'inventaire", () => {
  it("après un inventaire, l'écart en quantité et en valeur est donné par produit (A25-C2, A25-F3, A25-F10)", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    const inv = await f.stocks.ouvrirInventaire(r.ctx, r.e);
    await f.stocks.compter(r.ctx, r.e, inv, { ingredientId: r.i.boeuf, quantite: 4200 });
    await f.stocks.compter(r.ctx, r.e, inv, { ingredientId: r.i.pain, quantite: 12 });
    await f.stocks.compter(r.ctx, r.e, inv, { ingredientId: r.i.cheddar, quantite: 1000 });
    const res = await f.stocks.cloturerInventaire(r.ctx, r.e, inv);
    expect(res.ecarts).toEqual([
      { ingredientId: r.i.boeuf, ingredient: "Bœuf", unite: "g", attendu: 5000, compte: 4200, ecart: -800, valeur: -1280 },
      { ingredientId: r.i.cheddar, ingredient: "Cheddar", unite: "g", attendu: 1000, compte: 1000, ecart: 0, valeur: 0 },
      { ingredientId: r.i.pain, ingredient: "Pain à burger", unite: "piece", attendu: 10, compte: 12, ecart: 2, valeur: 80 },
    ]);
    expect(res.valeur).toBe(-1200);
    expect(res.nonComptes).toEqual([{ ingredientId: r.i.poulet, ingredient: "Poulet" }]);
    // le stock prend ce qui a été compté ; ce qui n'a pas été compté ne bouge pas
    expect(await quantites(r)).toMatchObject({ "Bœuf": 4200, "Pain à burger": 12, Cheddar: 1000, Poulet: 2000 });
    expect((await f.stocks.mouvements(r.ctx, r.e, { ingredientId: r.i.boeuf }))[0]).toMatchObject({ sorte: "inventaire", quantite: -800, valeur: -1280, stockApres: 4200, origineId: inv, par: r.ctx.membreId });
    // les écarts restent consultables, et la clôture est au journal
    expect(await f.stocks.ecarts(r.ctx, r.e, inv)).toMatchObject({ inventaireId: inv, valeur: -1200, ecarts: res.ecarts });
    expect((await f.stocks.inventaires(r.ctx, r.e))[0]).toMatchObject({ id: inv, produits: 3, valeur: -1200 });
    expect((await journal(r, "stocks.inventaire.cloture")).at(-1)).toMatchObject({ donnees: { produits: 3, valeur: -1200 } });
    expect((await refus(f.stocks.compter(r.ctx, r.e, inv, { ingredientId: r.i.pain, quantite: 1 }))).code).toBe("inventaire-cloture");
  });
  it("se fait à plusieurs, lieu par lieu : un produit compté dans deux lieux est additionné (A25-F9, A25-F8)", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    const frigo = await f.stocks.creerLieu(r.ctx, r.e, "Frigo"), bar = await f.stocks.creerLieu(r.ctx, r.e, "Bar");
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.cheddar, { lieuId: frigo });
    const cuisine = await membre(r, "serveur"); // un serveur ne fait pas l'inventaire tant qu'on ne lui en donne pas le droit
    expect((await refus(f.stocks.ouvrirInventaire(cuisine, r.e))).code).toBe("droit-manquant");
    const roleCuisine = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === "serveur")!;
    await f.socle.droits.reglerRole(r.ctx, roleCuisine.id, [...roleCuisine.droits, "stocks.inventaire"]);
    const marc = await f.socle.auth.contexte(cuisine.utilisateurId, r.compteId);
    const inv = await f.stocks.ouvrirInventaire(r.ctx, r.e);
    // un seul inventaire à la fois : tout le monde compte dans le même
    const deux = await refus(f.stocks.ouvrirInventaire(marc, r.e));
    expect([deux.code, deux.statut]).toEqual(["inventaire-en-cours", 409]);
    await f.stocks.compter(r.ctx, r.e, inv, { ingredientId: r.i.cheddar, lieuId: frigo, quantite: 700 });
    await f.stocks.compter(marc, r.e, inv, { ingredientId: r.i.cheddar, lieuId: bar, quantite: 150 });
    await f.stocks.compter(marc, r.e, inv, { ingredientId: r.i.pain, quantite: 9 });
    await f.stocks.compter(marc, r.e, inv, { ingredientId: r.i.pain, quantite: 11 }); // recompter remplace
    await f.stocks.compter(marc, r.e, inv, { ingredientId: r.i.boeuf, quantite: 1 });
    await f.stocks.compter(marc, r.e, inv, { ingredientId: r.i.boeuf, quantite: null }); // erreur de saisie : on retire le comptage
    const enCours = (await f.stocks.inventaire(marc, r.e))!;
    expect(enCours.id).toBe(inv);
    expect(enCours.articles.map((a) => [a.nom, a.lieu, a.attendu, a.compte])).toEqual([["Bœuf", null, 5000, null], ["Cheddar", "Frigo", 1000, 850], ["Pain à burger", null, 10, 11], ["Poulet", null, 2000, null]]);
    expect(enCours.articles[1]!.comptages.map((c) => [c.lieuId, c.quantite, c.parNom]).sort()).toEqual([[bar, 150, "Marc"], [frigo, 700, "Inès"]].sort());
    expect((await refus(f.stocks.compter(marc, r.e, inv, { ingredientId: r.i.sel, quantite: 3 }))).code).toBe("non-suivi");
    expect((await refus(f.stocks.compter(marc, r.e, inv, { ingredientId: r.i.pain, quantite: -1 }))).code).toBe("quantite-invalide");
    const res = await f.stocks.cloturerInventaire(marc, r.e, inv);
    expect(res.ecarts.map((x) => [x.ingredient, x.attendu, x.compte, x.ecart, x.valeur])).toEqual([["Cheddar", 1000, 850, -150, -150], ["Pain à burger", 10, 11, 1, 40]]);
    expect(await f.stocks.inventaire(r.ctx, r.e)).toBeNull();
  });
  it("un inventaire abandonné ne change rien ; un inventaire vide ne se clôture pas", async () => {
    const r = await restaurant();
    await compterTout(r, DEPART);
    const inv = await f.stocks.ouvrirInventaire(r.ctx, r.e);
    expect((await refus(f.stocks.cloturerInventaire(r.ctx, r.e, inv))).code).toBe("rien-compte");
    await f.stocks.compter(r.ctx, r.e, inv, { ingredientId: r.i.pain, quantite: 0 });
    await f.stocks.annulerInventaire(r.ctx, r.e, inv);
    expect(await quantites(r)).toMatchObject({ "Pain à burger": 10 });
    expect((await refus(f.stocks.cloturerInventaire(r.ctx, r.e, inv))).code).toBe("introuvable");
    await f.stocks.ouvrirInventaire(r.ctx, r.e); // on peut en rouvrir un
  });
  it("un ingrédient en rupture revient en vente après un inventaire qui en trouve ; compté à zéro, il passe en rupture (A25-R2)", async () => {
    const r = await restaurant();
    await compterTout(r, { ...DEPART, pain: 1 });
    await vendre(r, [{ platId: r.p.classique }]);
    expect((await carte(r))["Burger au poulet"]!.etat).toBe("desactive");
    const res = await compterTout(r, { pain: 12 });
    expect(res).toMatchObject({ retours: ["Pain à burger est de retour. De nouveau en vente : burger classique, burger au poulet."], ruptures: [] });
    expect((await compterTout(r, { poulet: 0 })).ruptures).toEqual(["Poulet en rupture. Désactivés : burger au poulet."]);
    const c = await carte(r);
    expect([c["Burger classique"]!.etat, c["Burger au poulet"]!.etat]).toEqual(["en-vente", "desactive"]);
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "carte.ingredient.retour")).toEqual([expect.objectContaining({ ingredient: "Pain à burger", remis: ["Burger classique", "Burger au poulet"] })]);
  });
});

describe("Achats (A26)", () => {
  /** Deux fournisseurs et leurs catalogues. */
  async function fournisseurs(r: R) {
    const metro = await f.achats.creerFournisseur(r.ctx, r.e, { nom: " Metro ", email: "commandes@metro.exemple", joursCommande: [1, 4], joursLivraison: [2, 5], minimum: 5000 });
    const dupont = await f.achats.creerFournisseur(r.ctx, r.e, { nom: "Boucherie Dupont", telephone: "02 555 12 34" });
    await f.achats.reglerOffre(r.ctx, r.e, metro, { ingredientId: r.i.pain, reference: "P24", conditionnement: "carton de 24", facteur: 24, prix: 960 });
    await f.achats.reglerOffre(r.ctx, r.e, metro, { ingredientId: r.i.boeuf, reference: "B5", conditionnement: "colis de 5 kg", facteur: 5000, prix: 8500 });
    await f.achats.reglerOffre(r.ctx, r.e, dupont, { ingredientId: r.i.boeuf, conditionnement: "kilo", facteur: 1000, prix: 1600 });
    return { metro, dupont };
  }
  it("tient les fournisseurs et leur catalogue : références, conditionnements, prix, jours, minimum (A26-F1, A26-F5)", async () => {
    const r = await restaurant();
    const { metro, dupont } = await fournisseurs(r);
    const fs = await f.achats.fournisseurs(r.ctx, r.e);
    expect(fs.map((x) => x.nom)).toEqual(["Boucherie Dupont", "Metro"]);
    expect(fs[1]).toMatchObject({ id: metro, email: "commandes@metro.exemple", joursCommande: [1, 4], joursLivraison: [2, 5], minimum: 5000,
      catalogue: [{ ingredientId: r.i.boeuf, ingredient: "Bœuf", unite: "g", reference: "B5", conditionnement: "colis de 5 kg", facteur: 5000, prix: 8500 }, { ingredientId: r.i.pain, ingredient: "Pain à burger", unite: "piece", reference: "P24", conditionnement: "carton de 24", facteur: 24, prix: 960 }] });
    // changer un prix du catalogue remplace l'offre ; un produit sans unité n'entre pas au catalogue
    await f.achats.reglerOffre(r.ctx, r.e, metro, { ingredientId: r.i.pain, reference: "P24", conditionnement: "carton de 24", facteur: 24, prix: 1008 });
    await f.achats.modifierFournisseur(r.ctx, r.e, dupont, { minimum: 3000, joursLivraison: [3] });
    const apres = await f.achats.fournisseurs(r.ctx, r.e);
    expect(apres[1]!.catalogue.find((o) => o.ingredient === "Pain à burger")!.prix).toBe(1008);
    expect(apres[0]).toMatchObject({ minimum: 3000, joursLivraison: [3], telephone: "02 555 12 34" });
    const farine = await f.carte.creerIngredient(r.ctx, r.e, { nom: "Farine" });
    expect((await refus(f.achats.reglerOffre(r.ctx, r.e, metro, { ingredientId: farine, conditionnement: "sac", facteur: 1000, prix: 100 }))).code).toBe("unite-manquante");
    expect((await refus(f.achats.reglerOffre(r.ctx, r.e, metro, { ingredientId: r.i.pain, conditionnement: " ", facteur: 24, prix: 100 }))).code).toBe("conditionnement-invalide");
    expect((await refus(f.achats.creerFournisseur(r.ctx, r.e, { nom: " " }))).code).toBe("nom-manquant");
    expect((await refus(f.achats.creerFournisseur(r.ctx, r.e, { nom: "X", joursLivraison: [8] }))).code).toBe("jour-invalide");
    expect((await refus(f.achats.creerFournisseur(r.ctx, r.e, { nom: "X", email: "pas-une-adresse" }))).code).toBe("email-invalide");
    // un fournisseur supprimé part à la Corbeille et peut en revenir
    await f.achats.supprimerFournisseur(r.ctx, r.e, dupont);
    expect((await f.achats.fournisseurs(r.ctx, r.e)).map((x) => x.nom)).toEqual(["Metro"]);
    expect((await f.achats.fournisseurs(r.ctx, r.e, { corbeille: true })).map((x) => x.nom)).toEqual(["Boucherie Dupont"]);
    await f.achats.supprimerFournisseur(r.ctx, r.e, dupont, false);
    expect(await f.achats.fournisseurs(r.ctx, r.e)).toHaveLength(2);
    // seules les personnes autorisées gèrent les fournisseurs et commandent
    const responsable = await membre(r, "responsable");
    expect((await refus(f.achats.creerFournisseur(responsable, r.e, { nom: "Y" }))).code).toBe("droit-manquant");
    expect((await refus(f.achats.creerCommande(responsable, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, quantite: 1 }] }))).code).toBe("droit-manquant");
  });
  it("compare le prix d'un même produit chez plusieurs fournisseurs (A26-F7)", async () => {
    const r = await restaurant();
    await fournisseurs(r);
    const c = await f.achats.comparer(r.ctx, r.e, r.i.boeuf);
    expect(c).toMatchObject({ ingredient: "Bœuf", unite: "g", mesure: "kilo", dernierPrix: { centimes: 1600, pour: 1000 } });
    expect(c.offres.map((o) => [o.fournisseur, o.conditionnement, o.prix, o.prixRamene, o.moinsCher])).toEqual([["Boucherie Dupont", "kilo", 1600, 1600, true], ["Metro", "colis de 5 kg", 8500, 1700, false]]);
  });
  it("propose les commandes d'après le stock, les seuils et les ventes de la semaine (A26-F2, A26-R3)", async () => {
    const r = await restaurant();
    const { metro, dupont } = await fournisseurs(r);
    await compterTout(r, { ...DEPART, boeuf: 3000 });
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.boeuf, { seuil: 2000, aRecommander: 3000 });
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.pain, { seuil: 3, aRecommander: 24 });
    await f.stocks.reglerSuivi(r.ctx, r.e, r.i.poulet, { seuil: 2500 });
    expect((await f.achats.proposition(r.ctx, r.e)).fournisseurs).toEqual([]); // le poulet est sous son seuil, mais personne ne le vend
    const { c, lignes } = await vendre(r, [{ platId: r.p.classique, quantite: 8 }, { platId: r.p.classique, quantite: 3 }]);
    await f.commandes.retirer(r.ctx, r.e, c, lignes[1]!, "Erreur"); // une vente annulée ne compte pas dans la consommation
    await f.socle.evenements.traiter(5000);
    // bœuf : stock 1800, seuil 2000, 1200 g vendus : besoin = max(3000, 2000 + 1200 - 1800) = 3000 g, soit 3 kilos chez Dupont, le moins cher
    // pain : stock 2, seuil 3, 8 vendus : besoin = max(24, 3 + 8 - 2) = 24, soit 1 carton chez Metro, sous son minimum de 50 €
    const p = await f.achats.proposition(r.ctx, r.e);
    expect(p.joursObserves).toBe(7);
    expect(p.fournisseurs).toEqual([
      { fournisseurId: dupont, nom: "Boucherie Dupont", total: 4800, minimum: 0, sousLeMinimum: false,
        lignes: [{ ingredientId: r.i.boeuf, nom: "Bœuf", unite: "g", stock: 1800, seuil: 2000, besoin: 3000, reference: null, conditionnement: "kilo", facteur: 1000, quantite: 3, prix: 1600, total: 4800 }] },
      { fournisseurId: metro, nom: "Metro", total: 960, minimum: 5000, sousLeMinimum: true,
        lignes: [{ ingredientId: r.i.pain, nom: "Pain à burger", unite: "piece", stock: 2, seuil: 3, besoin: 24, reference: "P24", conditionnement: "carton de 24", facteur: 24, quantite: 1, prix: 960, total: 960 }] },
    ]);
    expect(p.sansFournisseur).toEqual([{ ingredientId: r.i.poulet, nom: "Poulet", unite: "g", stock: 2000, seuil: 2500, besoin: 500 }]);
  });
  it("prépare une commande, la passe, et donne le texte à envoyer au fournisseur ou à lire au téléphone (A26-F6)", async () => {
    const r = await restaurant();
    const { metro } = await fournisseurs(r);
    const id = await f.achats.creerCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, quantite: 2 }, { ingredientId: r.i.boeuf, quantite: 1 }], note: "Livraison avant 10 h." });
    // un brouillon se modifie ; un produit hors catalogue demande son conditionnement et son prix
    expect((await refus(f.achats.modifierCommande(r.ctx, r.e, id, { lignes: [{ ingredientId: r.i.poulet, quantite: 1 }] }))).code).toBe("hors-catalogue");
    await f.achats.modifierCommande(r.ctx, r.e, id, { lignes: [{ ingredientId: r.i.pain, quantite: 2 }, { ingredientId: r.i.boeuf, quantite: 1 }, { ingredientId: r.i.poulet, quantite: 4, conditionnement: "kilo", facteur: 1000, prix: 900 }] });
    const c = await f.achats.passerCommande(r.ctx, r.e, id);
    expect(c).toMatchObject({ numero: 1, etat: "passee", total: 1920 + 8500 + 3600, sousLeMinimum: false, fournisseur: { nom: "Metro", email: "commandes@metro.exemple" }, ecarts: [], hausses: [], facture: null });
    expect(c.message.objet).toBe("Commande n° 1 – Le Comptoir");
    expect(simple(c.message.texte)).toBe(["Bonjour,", "", "Voici notre commande n° 1 pour Le Comptoir :", "", "- 2 × carton de 24 de pain à burger (réf. P24)", "- 1 × colis de 5 kg de bœuf (réf. B5)", "- 4 × kilo de poulet", "",
      "Total estimé : 140,20 € hors taxes.", "", "Livraison avant 10 h.", "", "Merci de nous confirmer la date de livraison.", "", "Bonne journée,", "Le Comptoir"].join("\n"));
    // une commande passée ne se modifie plus, et ne touche pas au stock
    const fige = await refus(f.achats.modifierCommande(r.ctx, r.e, id, { note: "Plus tard" }));
    expect([fige.code, fige.statut]).toEqual(["commande-passee", 409]);
    expect(await quantites(r)).toMatchObject({ "Pain à burger": 0 });
    expect((await f.achats.commandes(r.ctx, r.e)).map((x) => [x.numero, x.etat, x.fournisseur, x.total, x.totalRecu])).toEqual([[1, "passee", "Metro", 14_020, null]]);
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "achats.commande.passee")).toEqual([expect.objectContaining({ numero: 1, fournisseur: "Metro", total: 14_020 })]);
    // une autre commande, annulée
    const autre = await f.achats.creerCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, quantite: 1 }] });
    expect((await f.achats.commande(r.ctx, r.e, autre))).toMatchObject({ numero: 2, etat: "brouillon", sousLeMinimum: true });
    await f.achats.annulerCommande(r.ctx, r.e, autre);
    expect((await refus(f.achats.passerCommande(r.ctx, r.e, autre))).code).toBe("commande-annulee");
    expect((await refus(f.achats.creerCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [] }))).code).toBe("commande-vide");
    expect((await refus(f.achats.creerCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, quantite: 1 }, { ingredientId: r.i.pain, quantite: 2 }] }))).code).toBe("produit-en-double");
  });
  it("une réception entre en stock et met à jour le prix d'achat, donc le coût des plats (A26-R1, A26-F3)", async () => {
    const r = await restaurant();
    const { metro } = await fournisseurs(r);
    await compterTout(r, DEPART);
    const id = await f.achats.creerCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, quantite: 2 }, { ingredientId: r.i.boeuf, quantite: 1 }] });
    expect((await refus(f.achats.recevoir(r.ctx, r.e, id, { lignes: [] }))).code).toBe("commande-brouillon"); // on ne reçoit qu'une commande passée
    const c = await f.achats.passerCommande(r.ctx, r.e, id);
    const [pain, boeuf] = c.lignes;
    const recu = await f.achats.recevoir(r.ctx, r.e, id, { lignes: [{ ligneId: pain!.id, recue: 2 }, { ligneId: boeuf!.id, recue: 1 }] });
    expect(recu).toMatchObject({ etat: "recue", totalRecu: 1920 + 8500, ecarts: [], retours: [] });
    // 2 cartons de 24 pains et 5 kg de bœuf sont entrés
    expect(await quantites(r)).toMatchObject({ "Pain à burger": 58, "Bœuf": 10_000 });
    expect((await f.stocks.mouvements(r.ctx, r.e, { sorte: "reception" })).map((m) => [m.ingredient, m.quantite, m.valeur, m.raison, m.origineId, m.parNom]).sort())
      .toEqual([["Bœuf", 5000, 8500, "Commande n° 1", id, "Inès"], ["Pain à burger", 48, 1920, "Commande n° 1", id, "Inès"]]);
    // le prix payé devient le dernier prix d'achat : le bœuf passe de 16 € à 17 € le kilo, le burger de 3,00 € à 3,15 € de coût
    expect((await f.fichesTechniques.ingredients(r.ctx, r.e)).find((i) => i.nom === "Bœuf")!.prix).toEqual({ centimes: 8500, pour: 5000 });
    expect(await f.fichesTechniques.fiche(r.ctx, r.e, r.p.classique)).toMatchObject({ cout: 40 + 255 + 20, marge: 1607 - 315 });
    expect((await journal(r, "fiches-techniques.prix")).at(-1)).toMatchObject({ cible: "Bœuf", donnees: { avant: { centimes: 1600, pour: 1000 }, apres: { centimes: 8500, pour: 5000 } } });
    // le pain est au même prix (9,60 € les 24 = 2,40 € les 6) : pas de changement de prix noté
    expect((await journal(r, "fiches-techniques.prix")).filter((j) => j.cible === "Pain à burger")).toHaveLength(1);
    // la valeur du stock suit : 400 + 1920 de pain, 8000 + 8500 de bœuf
    expect((await stock(r))["Bœuf"]!.valeur).toBe(16_500);
    expect((await stock(r))["Pain à burger"]!.valeur).toBe(2320);
    expect((await refus(f.achats.recevoir(r.ctx, r.e, id, { lignes: [] }))).code).toBe("commande-recue"); // une seule réception par commande
    const responsable = await membre(r, "serveur"); // recevoir une livraison est permis au responsable et à la cuisine, pas à un serveur
    expect((await refus(f.achats.recevoirSansCommande(responsable, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, recue: 1 }] }))).code).toBe("droit-manquant");
  });
  it("une livraison reçue remet en vente les plats qui étaient indisponibles faute d'ingrédient (A26-C1, A25-R2)", async () => {
    const r = await restaurant();
    const { metro } = await fournisseurs(r);
    await compterTout(r, { ...DEPART, pain: 1 });
    await vendre(r, [{ platId: r.p.poulet }]);
    const avant = await carte(r);
    expect([avant["Burger classique"]!.etat, avant["Burger au poulet"]!.etat]).toEqual(["desactive", "desactive"]);
    // la livraison arrive, sans commande passée dans Feedy : le prix et le conditionnement viennent du catalogue
    const recu = await f.achats.recevoirSansCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, recue: 1 }] });
    expect(recu.retours).toEqual(["Pain à burger est de retour. De nouveau en vente : burger classique, burger au poulet."]);
    expect(recu).toMatchObject({ etat: "recue", sansCommande: true, ecarts: [], totalRecu: 960 });
    const apres = await carte(r);
    expect([apres["Burger classique"]!.commandable, apres["Burger au poulet"]!.commandable]).toEqual([true, true]);
    expect((await stock(r))["Pain à burger"]).toMatchObject({ quantite: 24, enRupture: false });
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "carte.ingredient.retour")).toEqual([expect.objectContaining({ ingredient: "Pain à burger", remis: ["Burger classique", "Burger au poulet"] })]);
    expect(evenements(r, "achats.livraison.recue")).toEqual([expect.objectContaining({ fournisseur: "Metro", retours: recu.retours })]);
    // une rupture déclarée à la main alors que le stock disait qu'il en restait revient aussi à la livraison
    await f.carte.declarerRupture(r.ctx, r.e, r.i.boeuf);
    await f.achats.recevoirSansCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.boeuf, recue: 1 }] });
    expect((await stock(r))["Bœuf"]).toMatchObject({ quantite: 10_000, enRupture: false });
  });
  it("signale un écart entre la commande, la livraison et la facture, et un prix qui augmente (A26-R2, A26-F4, A26-F9)", async () => {
    const r = await restaurant();
    const { metro } = await fournisseurs(r);
    const id = await f.achats.creerCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, quantite: 2 }, { ingredientId: r.i.boeuf, quantite: 2 }] });
    const c = await f.achats.passerCommande(r.ctx, r.e, id);
    // il manque un carton de pain, le bœuf a augmenté, et du cheddar est arrivé sans avoir été commandé
    const recu = await f.achats.recevoir(r.ctx, r.e, id, { lignes: [{ ligneId: c.lignes[0]!.id, recue: 1 }, { ligneId: c.lignes[1]!.id, recue: 2, prix: 9000 }],
      ajouts: [{ ingredientId: r.i.cheddar, conditionnement: "bloc de 2 kg", facteur: 2000, prix: 1800, recue: 1 }] });
    expect(recu.ecarts.map((x) => [x.sorte, x.ingredient, x.attendu, x.constate])).toEqual([["quantite", "Pain à burger", 2, 1], ["prix", "Bœuf", 8500, 9000], ["non-commande", "Cheddar", 0, 1]]);
    expect(recu.ecarts[0]!.message).toBe("Pain à burger : 2 × carton de 24 commandé, 1 reçu.");
    expect(recu.totalRecu).toBe(960 + 18_000 + 1800);
    // le bœuf était à 16 € le kilo (80 € les 5 kg), il arrive à 90 € : alerte. Le cheddar baisse (20 € puis 18 € les 2 kg) : pas d'alerte.
    expect(recu.hausses.map((h) => ({ ...h, message: simple(h.message) }))).toEqual([{ ingredient: "Bœuf", avant: 8000, apres: 9000, message: "Bœuf augmente : 80,00 € puis 90,00 € par colis de 5 kg." }]);
    expect(await quantites(r)).toMatchObject({ "Pain à burger": 24, "Bœuf": 10_000, Cheddar: 2000 });
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "achats.ecart.signale")).toEqual([expect.objectContaining({ numero: 1, fournisseur: "Metro", message: "Metro, commande n° 1 : 3 écarts à vérifier." })]);
    expect(evenements(r, "achats.prix.augmente")).toEqual([expect.objectContaining({ ingredient: "Bœuf", avant: 8000, apres: 9000, fournisseur: "Metro" })]);
    // la facture : conforme à ce qui a été reçu, puis non
    expect((await refus(f.achats.facturer(r.ctx, r.e, id, { numero: "F-2026-118", date: "14/11/2026", montant: 20_760 }))).code).toBe("date-invalide");
    const juste = await f.achats.facturer(r.ctx, r.e, id, { numero: "F-2026-118", date: "2026-11-14", montant: 20_760 });
    expect(juste.facture).toEqual({ numero: "F-2026-118", date: "2026-11-14", montant: 20_760 });
    expect(juste.ecarts.filter((x) => x.sorte === "facture")).toEqual([]);
    const fausse = await f.achats.facturer(r.ctx, r.e, id, { numero: "F-2026-118", date: "2026-11-14", montant: 21_720 }); // le carton manquant est facturé
    expect(fausse.ecarts.filter((x) => x.sorte === "facture").map((x) => [x.attendu, x.constate, simple(x.message)])).toEqual([[20_760, 21_720, "La facture est de 217,20 € hors taxes, la livraison reçue vaut 207,60 €."]]);
    await f.socle.evenements.traiter(5000);
    expect(evenements(r, "achats.ecart.signale").at(-1)).toMatchObject({ message: "Metro, commande n° 1 : un écart à vérifier.", ecarts: [expect.objectContaining({ sorte: "facture" })] });
    expect((await f.achats.commande(r.ctx, r.e, id)).ecarts).toHaveLength(4);
    // la facture ne se saisit qu'après la réception
    const autre = await f.achats.creerCommande(r.ctx, r.e, { fournisseurId: metro, lignes: [{ ingredientId: r.i.pain, quantite: 1 }] });
    expect((await refus(f.achats.facturer(r.ctx, r.e, autre, { numero: "X", date: "2026-11-14", montant: 1 }))).code).toBe("commande-brouillon");
  });
});

describe("par HTTP", () => {
  let app: INestApplication;
  beforeAll(async () => { app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication(); await app.init(); });
  afterAll(() => app.close());

  it("la chaîne entière : fiche, stock, perte, inventaire, fournisseur, commande, réception", async () => {
    const r = await restaurant();
    const jeton = (await request(app.getHttpServer()).post("/connexion").send({ email: r.email, motDePasse: MOT_DE_PASSE })).body.jeton as string;
    const moi = (t: request.Test) => t.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", r.compteId);
    const http = () => request(app.getHttpServer()), base = `/etablissements/${r.e}`;
    expect((await http().get(`${base}/stocks`)).status).toBe(401);

    const fiche = await moi(http().get(`${base}/fiches-techniques/plats/${r.p.classique}`));
    expect(fiche.status).toBe(200);
    expect(fiche.body).toMatchObject({ nom: "Burger classique", cout: 300, marge: 1307, complet: true });
    const mal = await moi(http().put(`${base}/fiches-techniques/plats/${r.p.classique}`)).send({ ingredients: [{ id: r.i.pain, quantite: 0 }] });
    expect([mal.status, mal.body.code]).toEqual([400, "requete-invalide"]);
    const ecrite = await moi(http().put(`${base}/fiches-techniques/plats/${r.p.poulet}`)).send({ ingredients: [{ id: r.i.pain, quantite: 1 }, { id: r.i.poulet, quantite: 140 }], etapes: [{ texte: "Griller le poulet." }] });
    expect(ecrite.status).toBe(200);
    expect(ecrite.body).toMatchObject({ cout: 40 + 126, etapes: [{ texte: "Griller le poulet.", photo: null }] });
    expect((await moi(http().put(`${base}/fiches-techniques/ingredients/${r.i.boeuf}`)).send({ prix: { centimes: 1800, pour: 1000 } })).status).toBe(204);
    expect((await moi(http().get(`${base}/fiches-techniques`))).body.map((x: { cout: number }) => x.cout)).toEqual([330, 166, 0]);
    expect((await moi(http().put(`${base}/fiches-techniques/marges`)).send({ categorieId: null, marge: 70 })).status).toBe(204);
    expect((await moi(http().get(`${base}/fiches-techniques/marges`))).body.etablissement).toBe(70);
    expect((await moi(http().get(`${base}/fiches-techniques/ingredients`))).body).toHaveLength(5);

    expect((await moi(http().put(`${base}/stocks/ingredients/${r.i.pain}`)).send({ seuil: 5, aRecommander: 24 })).status).toBe(204);
    const lieu = await moi(http().post(`${base}/stocks/lieux`)).send({ nom: "Réserve" });
    expect(lieu.status).toBe(201);
    const inv = await moi(http().post(`${base}/stocks/inventaire`));
    expect(inv.status).toBe(201);
    expect((await moi(http().put(`${base}/stocks/inventaires/${inv.body.id}/comptages`)).send({ ingredientId: r.i.pain, lieuId: lieu.body.id, quantite: 10 })).status).toBe(204);
    expect((await moi(http().get(`${base}/stocks/inventaire`))).body.inventaire.articles.find((a: { nom: string }) => a.nom === "Pain à burger").compte).toBe(10);
    const cloture = await moi(http().post(`${base}/stocks/inventaires/${inv.body.id}/cloture`));
    expect(cloture.status).toBe(200);
    expect(cloture.body.ecarts).toEqual([{ ingredientId: r.i.pain, ingredient: "Pain à burger", unite: "piece", attendu: 0, compte: 10, ecart: 10, valeur: 400 }]);
    expect((await moi(http().get(`${base}/stocks/inventaire`))).body).toEqual({ inventaire: null });
    expect((await moi(http().get(`${base}/stocks/inventaires/${inv.body.id}`))).body.valeur).toBe(400);
    const perte = await moi(http().post(`${base}/stocks/mouvements`)).send({ ingredientId: r.i.pain, sorte: "casse", quantite: 10 });
    expect([perte.status, perte.body]).toEqual([200, { quantite: 0, rupture: "Pain à burger en rupture. Désactivés : burger classique, burger au poulet." }]);
    const refuse = await moi(http().post(`${base}/stocks/mouvements`)).send({ ingredientId: r.i.sel, sorte: "perte", quantite: 1 });
    expect([refuse.status, refuse.body.code]).toEqual([409, "non-suivi"]);
    expect((await moi(http().get(`${base}/stocks/mouvements?ingredientId=${r.i.pain}&limite=1`))).body).toEqual([expect.objectContaining({ sorte: "casse", quantite: -10, stockApres: 0, parNom: "Inès" })]);
    expect((await moi(http().get(`${base}/stocks`))).body.find((a: { nom: string }) => a.nom === "Pain à burger")).toMatchObject({ quantite: 0, enRupture: true, bas: true });
    expect((await moi(http().get(`${base}/stocks/valeur`))).body.total).toBe(0);

    const metro = await moi(http().post(`${base}/achats/fournisseurs`)).send({ nom: "Metro", minimum: 1000 });
    expect(metro.status).toBe(201);
    expect((await moi(http().put(`${base}/achats/fournisseurs/${metro.body.id}/catalogue/${r.i.pain}`)).send({ conditionnement: "carton de 24", facteur: 24, prix: 960 })).status).toBe(204);
    expect((await moi(http().get(`${base}/achats/prix/${r.i.pain}`))).body.offres).toEqual([expect.objectContaining({ fournisseur: "Metro", prixRamene: 40, moinsCher: true })]);
    const proposition = await moi(http().get(`${base}/achats/proposition`));
    expect(proposition.body.fournisseurs[0]).toMatchObject({ nom: "Metro", lignes: [expect.objectContaining({ nom: "Pain à burger", besoin: 24, quantite: 1 })] });
    const commande = await moi(http().post(`${base}/achats/commandes`)).send({ fournisseurId: metro.body.id, lignes: [{ ingredientId: r.i.pain, quantite: 1 }] });
    expect(commande.status).toBe(201);
    const passee = await moi(http().post(`${base}/achats/commandes/${commande.body.id}/passer`));
    expect([passee.status, passee.body.etat, passee.body.message.objet]).toEqual([200, "passee", "Commande n° 1 – Le Comptoir"]);
    const recue = await moi(http().post(`${base}/achats/commandes/${commande.body.id}/reception`)).send({ lignes: [{ ligneId: passee.body.lignes[0].id, recue: 1 }] });
    expect([recue.status, recue.body.etat, recue.body.retours]).toEqual([200, "recue", ["Pain à burger est de retour. De nouveau en vente : burger classique, burger au poulet."]]);
    const facture = await moi(http().put(`${base}/achats/commandes/${commande.body.id}/facture`)).send({ numero: "F-1", date: "2026-11-14", montant: 1000 });
    expect(facture.body.ecarts.map((x: { sorte: string }) => x.sorte)).toEqual(["facture"]);
    expect((await moi(http().get(`${base}/achats/commandes?etat=recue`))).body).toEqual([expect.objectContaining({ numero: 1, fournisseur: "Metro", totalRecu: 960, factureNumero: "F-1" })]);
    const libre = await moi(http().post(`${base}/achats/livraisons`)).send({ fournisseurId: metro.body.id, lignes: [{ ingredientId: r.i.pain, recue: 2 }] });
    expect([libre.status, libre.body.sansCommande]).toEqual([200, true]);
    expect((await moi(http().get(`${base}/stocks`))).body.find((a: { nom: string }) => a.nom === "Pain à burger").quantite).toBe(72);
    expect((await moi(http().delete(`${base}/achats/fournisseurs/${metro.body.id}`))).status).toBe(204);
    expect((await moi(http().get(`${base}/achats/fournisseurs?corbeille=1`))).body.map((x: { nom: string }) => x.nom)).toEqual(["Metro"]);
  });
});
