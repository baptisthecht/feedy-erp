import "reflect-metadata";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calculerCarte, phraseRupture, pourClients } from "../src/apps/carte/vue.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { Refus } from "../src/socle/erreurs.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
/** Un restaurant avec la Carte activée et un petit garde-manger. */
async function restaurant() {
  const email = `carte${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir", etablissement: { nom: "Le Comptoir", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  await f.socle.apps.activer(ctx, e, "carte");
  const ing = async (nom: string, allergenes: string[] = []) => f.carte.creerIngredient(ctx, e, { nom, allergenes });
  const i = {
    pain: await ing("Pain à burger", ["gluten", "sesame"]), boeuf: await ing("Bœuf"), cheddar: await ing("Cheddar", ["lait"]), emmental: await ing("Emmental", ["lait"]),
    cajou: await ing("Crème de cajou", ["fruits-a-coque"]), poulet: await ing("Poulet"), oeuf: await ing("Œuf", ["oeufs"]), frites: await ing("Pommes de terre"),
  };
  const p = {
    classique: await f.carte.creerPlat(ctx, e, { nom: "Burger classique", prixSurPlace: 1800, ingredients: [{ id: i.pain }, { id: i.boeuf }, { id: i.cheddar }] }),
    poulet: await f.carte.creerPlat(ctx, e, { nom: "Burger au poulet", prixSurPlace: 1750, ingredients: [{ id: i.pain }, { id: i.poulet }] }),
    tartare: await f.carte.creerPlat(ctx, e, { nom: "Tartare de bœuf", prixSurPlace: 1950, ingredients: [{ id: i.boeuf }, { id: i.oeuf }],
      groupes: [{ nom: "Suppléments", options: [{ nom: "Cheddar fondu", supplement: 150, ingredientId: i.cheddar }, { nom: "Œuf en plus", supplement: 100, ingredientId: i.oeuf }] }] }),
  };
  return { ...r, ctx, e, i, p };
}
type R = Awaited<ReturnType<typeof restaurant>>;
const carte = async (r: R) => Object.fromEntries((await f.carte.carte(r.ctx, r.e)).map((p) => [p.nom, p]));
const clients = async (r: R) => f.carte.carteDesClients(r.compteId, r.e);
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Marc", email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}

beforeAll(() => { f = creerFeedy(URL_APP, { stockage: join(tmpdir(), `feedy-test-${Date.now()}`) }); });
afterAll(() => f.socle.base.fermer());

describe("plats", () => {
  it("un plat créé avec un nom et un prix est vendable ; le reste est facultatif (A24-C2)", async () => {
    const r = await restaurant();
    await f.carte.creerPlat(r.ctx, r.e, { nom: "  Soupe du jour ", prixSurPlace: 750 });
    const soupe = (await carte(r))["Soupe du jour"]!;
    expect(soupe).toMatchObject({ etat: "en-vente", commandable: true, prix: { surPlace: 750, emporter: 750, livraison: 750 }, allergenes: [], allergenesRenseignes: false });
  });
  it("refuse un plat sans nom, sans prix, ou avec un prix qui n'est pas un nombre entier de centimes", async () => {
    const r = await restaurant();
    expect((await refus(f.carte.creerPlat(r.ctx, r.e, { nom: " ", prixSurPlace: 100 }))).code).toBe("nom-manquant");
    expect((await refus(f.carte.creerPlat(r.ctx, r.e, { nom: "X" } as never))).code).toBe("prix-manquant");
    expect((await refus(f.carte.creerPlat(r.ctx, r.e, { nom: "X", prixSurPlace: 19.5 }))).code).toBe("prix-invalide");
    expect((await refus(f.carte.creerPlat(r.ctx, r.e, { nom: "X", prixSurPlace: -100 }))).code).toBe("prix-invalide");
    expect((await refus(f.carte.creerPlat(r.ctx, r.e, { nom: "X", prixSurPlace: 100, groupes: [{ nom: "Cuisson", choixMin: 2, options: [{ nom: "À point" }] }] }))).code).toBe("groupe-invalide");
  });
  it("garde l'ancien et le nouveau prix dans le journal", async () => {
    const r = await restaurant();
    await f.carte.modifierPlat(r.ctx, r.e, r.p.classique, { prixSurPlace: 1900, prixEmporter: 1700 });
    expect((await carte(r))["Burger classique"]!.prix).toEqual({ surPlace: 1900, emporter: 1700, livraison: 1900 });
    const j = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT cible, donnees FROM journal WHERE action = 'carte.plat.prix'`));
    expect(j.rows).toEqual([{ cible: "Burger classique", donnees: { avant: 1800, apres: 1900 } }]);
  });
  it("un plat supprimé part à la Corbeille et peut en revenir", async () => {
    const r = await restaurant();
    await f.carte.supprimerPlat(r.ctx, r.e, r.p.poulet);
    expect(Object.keys(await carte(r))).not.toContain("Burger au poulet");
    expect((await f.carte.corbeille(r.ctx, r.e)).map((p) => p.nom)).toEqual(["Burger au poulet"]);
    await f.carte.restaurerPlat(r.ctx, r.e, r.p.poulet);
    expect(Object.keys(await carte(r))).toContain("Burger au poulet");
  });
  it("« épuisé aujourd'hui » vaut pour la journée, puis le plat revient tout seul (A24-R4)", async () => {
    const r = await restaurant();
    await f.carte.epuiser(r.ctx, r.e, r.p.tartare);
    expect((await carte(r))["Tartare de bœuf"]).toMatchObject({ etat: "epuise", commandable: false });
    // le lendemain : la date d'épuisement est celle d'hier
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE carte_plats SET epuise_le = epuise_le - 1 WHERE id = ${r.p.tartare}::uuid`));
    expect((await carte(r))["Tartare de bœuf"]).toMatchObject({ etat: "en-vente", commandable: true });
  });
});

describe("allergènes", () => {
  it("ceux d'un plat se calculent d'après ses ingrédients, dans l'ordre de la liste des 14", async () => {
    const r = await restaurant();
    const c = await carte(r);
    expect(c["Burger classique"]!.allergenes).toEqual(["gluten", "lait", "sesame"]);
    expect(c["Tartare de bœuf"]!.allergenes).toEqual(["oeufs"]);
    expect(c["Tartare de bœuf"]!.groupes[0]!.options.map((o) => [o.nom, o.allergenes])).toEqual([["Cheddar fondu", ["lait"]], ["Œuf en plus", ["oeufs"]]]);
  });
  it("changer les allergènes d'un ingrédient change ceux de tous les plats qui en contiennent", async () => {
    const r = await restaurant();
    await f.carte.reglerAllergenes(r.ctx, r.e, r.i.pain, ["gluten", "sesame", "soja"]);
    const c = await carte(r);
    expect(c["Burger classique"]!.allergenes).toEqual(["gluten", "soja", "lait", "sesame"]);
    expect(c["Burger au poulet"]!.allergenes).toEqual(["gluten", "soja", "sesame"]);
    expect((await refus(f.carte.reglerAllergenes(r.ctx, r.e, r.i.pain, ["kryptonite"]))).code).toBe("allergene-inconnu");
  });
});

describe("ruptures", () => {
  it("une rupture de pain à burger désactive tous les burgers, pas le reste, et prévient l'équipe (A24-C1)", async () => {
    const r = await restaurant();
    while ((await f.socle.evenements.traiter(1000)).traites) { /* on vide tout ce qui attend */ }
    const recus: Record<string, unknown>[] = [];
    f.socle.evenements.ecouter("service", "carte.ingredient.rupture", async (_tx, e) => { if (e.compteId === r.compteId) recus.push(e.donnees); });
    await f.socle.apps.activer(r.ctx, r.e, "service");
    const res = await f.carte.declarerRupture(r.ctx, r.e, r.i.pain);
    expect(res.message).toBe("Pain à burger en rupture. Désactivés : burger classique, burger au poulet.");
    const c = await carte(r);
    expect(c["Burger classique"]).toMatchObject({ etat: "desactive", commandable: false, ruptures: [{ nom: "Pain à burger" }] });
    expect(c["Burger au poulet"]!.etat).toBe("desactive");
    expect(c["Tartare de bœuf"]!.etat).toBe("en-vente");
    while ((await f.socle.evenements.traiter(1000)).traites) { /* on vide tout ce qui attend */ }
    expect(recus).toEqual([expect.objectContaining({ ingredient: "Pain à burger", message: res.message, plats: [expect.objectContaining({ nom: "Burger classique" }), expect.objectContaining({ nom: "Burger au poulet" })] })]);
    expect((await refus(f.carte.declarerRupture(r.ctx, r.e, r.i.pain))).code).toBe("deja-en-rupture");
  });
  it("côté client, un plat désactivé est retiré ou montré en gris, selon le réglage du restaurateur", async () => {
    const r = await restaurant();
    await f.carte.declarerRupture(r.ctx, r.e, r.i.pain);
    expect((await clients(r)).map((p) => p.nom)).toEqual(["Tartare de bœuf"]);
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { platsIndisponibles: "gris" } });
    expect((await clients(r)).map((p) => [p.nom, p.commandable])).toEqual([["Burger classique", false], ["Burger au poulet", false], ["Tartare de bœuf", true]]);
    await f.carte.modifierPlat(r.ctx, r.e, r.p.poulet, { enVente: false });
    expect((await clients(r)).map((p) => p.nom)).not.toContain("Burger au poulet"); // un plat masqué n'apparaît jamais
  });
  it("un ingrédient facultatif ne désactive pas le plat : seule l'option est retirée", async () => {
    const r = await restaurant();
    const res = await f.carte.declarerRupture(r.ctx, r.e, r.i.cheddar);
    expect(res.message).toBe("Cheddar en rupture. Désactivés : burger classique. Options retirées : cheddar fondu (Tartare de bœuf).");
    const c = await carte(r);
    expect(c["Tartare de bœuf"]).toMatchObject({ etat: "en-vente", commandable: true });
    expect(c["Tartare de bœuf"]!.groupes[0]!.options.map((o) => [o.nom, o.disponible])).toEqual([["Cheddar fondu", false], ["Œuf en plus", true]]);
    expect((await clients(r)).find((p) => p.nom === "Tartare de bœuf")!.groupes[0]!.options.map((o) => o.nom)).toEqual(["Œuf en plus"]);
    await f.carte.modifierPlat(r.ctx, r.e, r.p.classique, { ingredients: [{ id: r.i.pain }, { id: r.i.boeuf }, { id: r.i.cheddar, indispensable: false }] });
    expect((await carte(r))["Burger classique"]!.etat).toBe("en-vente");
  });
  it("un choix obligatoire qu'on ne peut plus faire désactive le plat", async () => {
    const r = await restaurant();
    await f.carte.creerPlat(r.ctx, r.e, { nom: "Croque", prixSurPlace: 1200, groupes: [{ nom: "Fromage", choixMin: 1, options: [{ nom: "Cheddar", ingredientId: r.i.cheddar }, { nom: "Emmental", ingredientId: r.i.emmental }] }] });
    await f.carte.declarerRupture(r.ctx, r.e, r.i.cheddar);
    expect((await carte(r))["Croque"]!.etat).toBe("en-vente");
    await f.carte.declarerRupture(r.ctx, r.e, r.i.emmental);
    expect((await carte(r))["Croque"]).toMatchObject({ etat: "desactive", ruptures: [{ nom: "Cheddar" }, { nom: "Emmental" }] });
  });
  it("au retour de l'ingrédient, les plats reviennent en vente tout seuls", async () => {
    const r = await restaurant();
    await f.carte.declarerRupture(r.ctx, r.e, r.i.pain);
    expect((await f.carte.declarerRetour(r.ctx, r.e, r.i.pain)).remis).toEqual(["Burger classique", "Burger au poulet"]);
    expect((await carte(r))["Burger classique"]).toMatchObject({ etat: "en-vente", ruptures: [], message: null });
    expect((await f.carte.declarerRetour(r.ctx, r.e, r.i.pain)).remis).toEqual([]);
  });
});

describe("réactivation avec un message", () => {
  it("remet le plat en vente avec le message, et recalcule les allergènes d'après le remplaçant", async () => {
    const r = await restaurant();
    await f.carte.declarerRupture(r.ctx, r.e, r.i.cheddar);
    const vu = await f.carte.reactiver(r.ctx, r.e, r.p.classique, { ingredientId: r.i.cheddar, remplacantId: r.i.cajou, message: "Le cheddar est remplacé par une crème de cajou aujourd'hui." });
    expect(vu).toMatchObject({ etat: "en-vente", commandable: true, message: "Le cheddar est remplacé par une crème de cajou aujourd'hui.", allergenesIncertains: false });
    expect(vu.allergenes).toEqual(["gluten", "fruits-a-coque", "sesame"]); // plus de lait, des fruits à coque
    expect(vu.ingredients.find((i) => i.nom === "Cheddar")).toMatchObject({ enRupture: true, remplacePar: "Crème de cajou" });
    const client = (await clients(r)).find((p) => p.nom === "Burger classique")!;
    expect(client).toMatchObject({ commandable: true, message: vu.message, allergenes: ["gluten", "fruits-a-coque", "sesame"] });
  });
  it("sans ingrédient de remplacement, garde les allergènes connus et prévient qu'ils peuvent avoir changé", async () => {
    const r = await restaurant();
    await f.carte.declarerRupture(r.ctx, r.e, r.i.cheddar);
    const vu = await f.carte.reactiver(r.ctx, r.e, r.p.classique, { ingredientId: r.i.cheddar, message: "Servi sans cheddar aujourd'hui." });
    expect(vu).toMatchObject({ etat: "en-vente", allergenesIncertains: true, allergenes: ["gluten", "lait", "sesame"] });
  });
  it("refuse sans message, pour un ingrédient qui ne manque pas, ou avec un remplaçant lui-même en rupture", async () => {
    const r = await restaurant();
    expect((await refus(f.carte.reactiver(r.ctx, r.e, r.p.classique, { ingredientId: r.i.cheddar, message: "x" }))).code).toBe("pas-en-rupture");
    await f.carte.declarerRupture(r.ctx, r.e, r.i.cheddar);
    await f.carte.declarerRupture(r.ctx, r.e, r.i.emmental);
    expect((await refus(f.carte.reactiver(r.ctx, r.e, r.p.classique, { ingredientId: r.i.cheddar, message: "  " }))).code).toBe("message-manquant");
    expect((await refus(f.carte.reactiver(r.ctx, r.e, r.p.classique, { ingredientId: r.i.cheddar, remplacantId: r.i.emmental, message: "Avec de l'emmental." }))).code).toBe("remplacant-en-rupture");
    expect((await refus(f.carte.reactiver(r.ctx, r.e, r.p.poulet, { ingredientId: r.i.cheddar, message: "x" }))).code).toBe("ingredient-absent");
  });
  it("si le remplaçant tombe à son tour en rupture, le plat est de nouveau désactivé", async () => {
    const r = await restaurant();
    await f.carte.declarerRupture(r.ctx, r.e, r.i.cheddar);
    await f.carte.reactiver(r.ctx, r.e, r.p.classique, { ingredientId: r.i.cheddar, remplacantId: r.i.emmental, message: "Le cheddar est remplacé par de l'emmental aujourd'hui." });
    const res = await f.carte.declarerRupture(r.ctx, r.e, r.i.emmental);
    expect(res.desactives).toEqual(["Burger classique"]);
    expect((await carte(r))["Burger classique"]).toMatchObject({ etat: "desactive", message: null });
  });
  it("au retour de l'ingrédient, le message disparaît et les allergènes d'origine reviennent", async () => {
    const r = await restaurant();
    await f.carte.declarerRupture(r.ctx, r.e, r.i.cheddar);
    await f.carte.reactiver(r.ctx, r.e, r.p.classique, { ingredientId: r.i.cheddar, remplacantId: r.i.cajou, message: "Crème de cajou aujourd'hui." });
    await f.carte.declarerRetour(r.ctx, r.e, r.i.cheddar);
    expect((await carte(r))["Burger classique"]).toMatchObject({ etat: "en-vente", message: null, allergenes: ["gluten", "lait", "sesame"] });
  });
});

describe("droits et séparation", () => {
  it("la cuisine peut déclarer une rupture, mais pas changer un prix ; le comptable ne peut ni l'un ni l'autre", async () => {
    const r = await restaurant();
    const cuisine = await membre(r, "cuisine"), comptable = await membre(r, "comptable");
    await f.carte.declarerRupture(cuisine, r.e, r.i.pain);
    expect((await refus(f.carte.modifierPlat(cuisine, r.e, r.p.classique, { prixSurPlace: 100 }))).statut).toBe(403);
    expect((await refus(f.carte.declarerRetour(comptable, r.e, r.i.pain))).statut).toBe(403);
    expect((await f.carte.carte(comptable, r.e)).length).toBe(3); // lire la carte ne demande aucun droit
  });
  it("refuse tout tant que la Carte n'est pas activée dans l'établissement", async () => {
    const r = await restaurant();
    await f.socle.apps.couper(r.ctx, r.e, "carte");
    expect((await refus(f.carte.carte(r.ctx, r.e))).code).toBe("app-coupee");
    expect((await refus(f.carte.carteDesClients(r.compteId, r.e))).code).toBe("app-coupee");
    await f.socle.apps.activer(r.ctx, r.e, "carte");
    expect((await f.carte.carte(r.ctx, r.e)).length).toBe(3); // couper une app ne supprime pas ses données (G-06)
  });
  it("un restaurant ne peut ni voir ni utiliser les ingrédients d'un autre", async () => {
    const a = await restaurant(), b = await restaurant();
    expect((await refus(f.carte.creerPlat(a.ctx, a.e, { nom: "Intrus", prixSurPlace: 100, ingredients: [{ id: b.i.pain }] }))).statut).toBe(404);
    expect((await refus(f.carte.declarerRupture(a.ctx, a.e, b.i.pain))).statut).toBe(404);
    expect((await refus(f.carte.carte(a.ctx, b.e))).statut).toBe(404);
  });
});

describe("le calcul, sans base de données", () => {
  const plat = { id: "p", categorieId: null, nom: "Risotto", description: "", prixSurPlace: 1800, prixEmporter: null, prixLivraison: null, familleTva: "plat", poste: null, photo: null, enVente: true, epuiseLe: null, ordre: 1 };
  const parmesan = { id: "i1", nom: "Parmesan", allergenes: ["lait"], enRupture: true }, pecorino = { id: "i2", nom: "Pecorino", allergenes: ["lait"], enRupture: false };
  const base = { aujourdhui: "2026-11-14", plats: [plat], ingredients: [parmesan, pecorino], liens: [{ platId: "p", ingredientId: "i1", indispensable: true }], groupes: [], options: [], reactivations: [] };
  it("désactive, puis réactive avec le message", () => {
    expect(calculerCarte(base)[0]).toMatchObject({ etat: "desactive", message: null });
    const vu = calculerCarte({ ...base, reactivations: [{ platId: "p", ingredientId: "i1", remplacantId: "i2", message: "Le parmesan est remplacé par du pecorino aujourd'hui." }] });
    expect(vu[0]).toMatchObject({ etat: "en-vente", message: "Le parmesan est remplacé par du pecorino aujourd'hui.", allergenes: ["lait"] });
    expect(pourClients(vu, "masques")).toHaveLength(1);
    expect(pourClients(calculerCarte(base), "masques")).toHaveLength(0);
    expect(pourClients(calculerCarte(base), "gris")[0]).toMatchObject({ commandable: false });
  });
  it("écrit la phrase envoyée à l'équipe", () => {
    expect(phraseRupture("Parmesan", ["Risotto aux cèpes", "Salade César"], [])).toBe("Parmesan en rupture. Désactivés : risotto aux cèpes, salade César.");
    expect(phraseRupture("Safran", [], [])).toBe("Safran en rupture. Aucun plat n'est touché.");
  });
});

describe("par HTTP", () => {
  let app: INestApplication;
  beforeAll(async () => { app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication(); await app.init(); });
  afterAll(() => app.close());
  it("un gérant crée un ingrédient et un plat, déclare la rupture, puis réactive le plat avec un message", async () => {
    const r = await restaurant();
    const { jeton } = await f.socle.auth.connecter((await f.socle.auth.parJeton((await f.socle.auth.connecter(await emailDe(r), "un-mot-de-passe-long")).jeton)).email, "un-mot-de-passe-long");
    const h = (t: request.Test) => t.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", r.compteId);
    const base = `/etablissements/${r.e}/carte`, http = () => request(app.getHttpServer());
    const ing = await h(http().post(`${base}/ingredients`)).send({ nom: "Parmesan", allergenes: ["lait"] });
    expect(ing.status).toBe(201);
    const pecorino = await h(http().post(`${base}/ingredients`)).send({ nom: "Pecorino", allergenes: ["lait"] });
    const plat = await h(http().post(`${base}/plats`)).send({ nom: "Risotto aux cèpes", prixSurPlace: 1800, ingredients: [{ id: ing.body.id }] });
    expect(plat.status).toBe(201);
    expect((await h(http().post(`${base}/plats`)).send({ nom: "Sans prix" })).body).toMatchObject({ code: "requete-invalide", detail: { champs: ["prixSurPlace"] } });
    const rupture = await h(http().post(`${base}/ingredients/${ing.body.id}/rupture`));
    expect(rupture.body.message).toBe("Parmesan en rupture. Désactivés : risotto aux cèpes.");
    const reac = await h(http().put(`${base}/plats/${plat.body.id}/reactivation`)).send({ ingredientId: ing.body.id, remplacantId: pecorino.body.id, message: "Le parmesan est remplacé par du pecorino aujourd'hui." });
    expect(reac.body).toMatchObject({ etat: "en-vente", message: "Le parmesan est remplacé par du pecorino aujourd'hui." });
    const vue = await h(http().get(base));
    expect(vue.body.find((p: { nom: string }) => p.nom === "Risotto aux cèpes")).toMatchObject({ commandable: true, allergenes: ["lait"] });
    expect((await http().get(base)).status).toBe(401);
  });
});
async function emailDe(r: R): Promise<string> {
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT email FROM utilisateurs WHERE id = ${r.utilisateurId}::uuid`));
  return (u.rows[0] as { email: string }).email;
}

describe("compléments de la carte", () => {
  it("un plat du midi n'est proposé que dans ses horaires : hors horaire, l'équipe le voit, le client non", async () => {
    const r = await restaurant();
    const m = (await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT extract(isodow FROM now() AT TIME ZONE fuseau)::int AS jour, to_char(now() AT TIME ZONE fuseau, 'HH24:MI') AS heure FROM etablissements`))).rows[0] as { jour: number; heure: string };
    const autreJour = (m.jour % 7) + 1;
    const midi = await f.carte.creerPlat(r.ctx, r.e, { nom: "Formule du midi", prixSurPlace: 1500, disponibilite: { jours: [autreJour] } });
    expect((await carte(r))["Formule du midi"]).toMatchObject({ etat: "hors-horaire", commandable: false });
    expect((await clients(r)).map((p) => p.nom)).not.toContain("Formule du midi");
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { platsIndisponibles: "gris" } });
    expect((await clients(r)).map((p) => p.nom)).not.toContain("Formule du midi"); // même en gris, il n'a rien à faire sur la carte
    await f.carte.modifierPlat(r.ctx, r.e, midi, { disponibilite: { jours: [m.jour] } });
    expect((await carte(r))["Formule du midi"]!.etat).toBe("en-vente");
    await f.carte.modifierPlat(r.ctx, r.e, midi, { disponibilite: null });
    expect((await carte(r))["Formule du midi"]!.disponibilite).toBeNull();
    expect((await refus(f.carte.modifierPlat(r.ctx, r.e, midi, { disponibilite: { de: "14:30", a: "12:00" } }))).code).toBe("disponibilite-invalide");
    expect((await refus(f.carte.modifierPlat(r.ctx, r.e, midi, { disponibilite: { de: "midi" } }))).code).toBe("disponibilite-invalide");
  });
  it("le calcul des horaires, sans base de données", () => {
    const plat = (d: object) => ({ id: "p", categorieId: null, nom: "Brunch", description: "", prixSurPlace: 1, prixEmporter: null, prixLivraison: null, familleTva: "plat", poste: null, photo: null, enVente: true, epuiseLe: null, ordre: 1, disponibilite: d });
    const etat = (d: object, jour: number, heure: string) => calculerCarte({ aujourdhui: "2026-11-14", maintenant: { jour, heure }, plats: [plat(d)], ingredients: [], liens: [], groupes: [], options: [], reactivations: [] })[0]!.etat;
    const brunch = { jours: [6, 7], de: "10:00", a: "15:00" };
    expect(etat(brunch, 6, "10:00")).toBe("en-vente");
    expect(etat(brunch, 7, "14:59")).toBe("en-vente");
    expect(etat(brunch, 7, "15:00")).toBe("hors-horaire");
    expect(etat(brunch, 6, "09:59")).toBe("hors-horaire");
    expect(etat(brunch, 5, "12:00")).toBe("hors-horaire");
    expect(etat({ de: "19:00" }, 2, "20:00")).toBe("en-vente");
  });
  it("une copie reprend les ingrédients et les choix, et arrive hors vente", async () => {
    const r = await restaurant();
    await f.carte.dupliquer(r.ctx, r.e, r.p.tartare);
    const c = await carte(r), copie = c["Tartare de bœuf (copie)"]!;
    expect(copie).toMatchObject({ etat: "masque", allergenes: ["oeufs"], prix: { surPlace: 1950 } });
    expect(copie.groupes.map((g) => [g.nom, g.options.map((o) => o.nom)])).toEqual([["Suppléments", ["Cheddar fondu", "Œuf en plus"]]]);
    expect(copie.groupes[0]!.options[0]!.id).not.toBe(c["Tartare de bœuf"]!.groupes[0]!.options[0]!.id);
  });
  it("les plats se rangent dans l'ordre où on les a glissés", async () => {
    const r = await restaurant();
    await f.carte.ordonner(r.ctx, r.e, "plats", [r.p.tartare, r.p.poulet, r.p.classique]);
    expect((await f.carte.carte(r.ctx, r.e)).map((p) => p.nom)).toEqual(["Tartare de bœuf", "Burger au poulet", "Burger classique"]);
  });
  it("le client lit la carte dans sa langue quand elle est traduite, en français sinon", async () => {
    const r = await restaurant();
    const plats = await f.carte.creerCategorie(r.ctx, r.e, "Plats");
    await f.carte.modifierPlat(r.ctx, r.e, r.p.tartare, { categorieId: plats, description: "Coupé au couteau" });
    await f.carte.traduire(r.ctx, r.e, "plat", r.p.tartare, "nl", { nom: "Rundertartaar", description: "Met het mes gesneden" });
    await f.carte.traduire(r.ctx, r.e, "categorie", plats, "nl", { nom: "Hoofdgerechten" });
    expect((await carte(r))["Tartare de bœuf"]!.traductions).toEqual({ nl: { nom: "Rundertartaar", description: "Met het mes gesneden" } });
    await f.socle.apps.activer(r.ctx, r.e, "carte-qr", { avecCeQuIlFaut: true });
    await f.socle.apps.activer(r.ctx, r.e, "plan-de-salle");
    const t = await f.plan.creerTable(r.ctx, r.e, { nom: "1" });
    const nl = await f.clients.carteDe(t.jeton, "nl"), fr = await f.clients.carteDe(t.jeton);
    expect(nl.langues).toEqual(["nl"]);
    expect(nl.categories.map((c) => c.nom)).toEqual(["Hoofdgerechten"]);
    expect(nl.plats.find((p) => p.id === r.p.tartare)).toMatchObject({ nom: "Rundertartaar", description: "Met het mes gesneden" });
    expect(nl.plats.find((p) => p.id === r.p.poulet)!.nom).toBe("Burger au poulet"); // pas traduit : le français reste
    expect(fr.plats.find((p) => p.id === r.p.tartare)!.nom).toBe("Tartare de bœuf");
    await f.carte.traduire(r.ctx, r.e, "plat", r.p.tartare, "nl", { nom: "" });
    expect((await carte(r))["Tartare de bœuf"]!.traductions).toEqual({});
    expect((await refus(f.carte.traduire(r.ctx, r.e, "plat", r.p.tartare, "néerlandais", { nom: "x" }))).code).toBe("langue-invalide");
  });
  it("un ingrédient ou une catégorie se renomme ; un ingrédient qui sert encore ne se supprime pas", async () => {
    const r = await restaurant();
    await f.carte.renommerIngredient(r.ctx, r.e, r.i.pain, "Pain brioché");
    expect((await carte(r))["Burger classique"]!.ingredients.map((i) => i.nom)).toContain("Pain brioché");
    expect((await refus(f.carte.renommerIngredient(r.ctx, r.e, r.i.pain, "Cheddar"))).code).toBe("nom-pris");
    const e = await refus(f.carte.supprimerIngredient(r.ctx, r.e, r.i.cheddar));
    expect(e).toMatchObject({ code: "ingredient-utilise", message: "Cet ingrédient sert encore dans les plats Burger classique et les options « Cheddar fondu ». Retirez-le d'abord." });
    expect((await f.carte.ingredients(r.ctx, r.e)).find((i) => i.nom === "Cheddar")).toMatchObject({ plats: ["Burger classique"], options: ["Cheddar fondu (Tartare de bœuf)"] });
    // la vue d'un plat dit à quel ingrédient chaque option est liée : on peut renvoyer les groupes sans perdre ces liens
    expect((await f.carte.platVu(r.ctx, r.e, r.p.tartare)).groupes[0]!.options.map((o) => o.ingredientId)).toEqual([r.i.cheddar, r.i.oeuf]);
    await f.carte.supprimerIngredient(r.ctx, r.e, r.i.emmental);
    const cat = await f.carte.creerCategorie(r.ctx, r.e, "Burgers");
    await f.carte.modifierPlat(r.ctx, r.e, r.p.classique, { categorieId: cat });
    await f.carte.supprimerCategorie(r.ctx, r.e, cat);
    expect((await f.carte.platVu(r.ctx, r.e, r.p.classique)).categorieId).toBeNull(); // le plat reste, sans catégorie
  });
  it("une photo se dépose, se relit, et tout ce qui n'est pas une image est refusé", async () => {
    const r = await restaurant();
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
    const { adresse, id } = await f.socle.fichiers.deposer(r.ctx, r.e, jpeg);
    expect(adresse).toBe(`/fichiers/${id}`);
    const lu = await f.socle.fichiers.lire(id);
    expect(lu.type).toBe("image/jpeg");
    expect(lu.donnees.equals(jpeg)).toBe(true);
    await f.carte.modifierPlat(r.ctx, r.e, r.p.classique, { photo: adresse });
    expect((await f.carte.platVu(r.ctx, r.e, r.p.classique)).photo).toBe(adresse);
    expect((await refus(f.socle.fichiers.deposer(r.ctx, r.e, Buffer.from("<script>alert(1)</script>")))).code).toBe("fichier-refuse");
    expect((await refus(f.socle.fichiers.deposer(r.ctx, r.e, Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(5 * 1024 * 1024 + 1)])))).code).toBe("fichier-trop-lourd");
    expect((await refus(f.socle.fichiers.deposer(await membre(r, "cuisine"), r.e, jpeg))).statut).toBe(403);
    expect((await refus(f.socle.fichiers.lire("../../etc/passwd"))).statut).toBe(404);
    expect((await refus(f.socle.fichiers.lire("00000000-0000-0000-0000-000000000000"))).statut).toBe(404);
  });
});
