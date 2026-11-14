import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { calculerAddition } from "../src/apps/salle/calcul.js";
import { PrestataireSimule } from "../src/apps/salle/prestataire.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { Refus } from "../src/socle/erreurs.js";
import type { Message } from "../src/socle/flux.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
const banque = new PrestataireSimule();
const courrier = new TransportMemoire();
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
/** Un restaurant prêt pour le service : toutes les apps de la phase 1, une carte, trois tables. */
async function restaurant() {
  const email = `salle${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["commande-a-table", "paiement-a-table", "service", "plan-de-salle"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  const boeuf = await f.carte.creerIngredient(ctx, e, { nom: "Bœuf" }), frites = await f.carte.creerIngredient(ctx, e, { nom: "Pommes de terre" });
  const entrees = await f.carte.creerCategorie(ctx, e, "Entrées"), plats = await f.carte.creerCategorie(ctx, e, "Plats");
  const p = {
    burrata: await f.carte.creerPlat(ctx, e, { nom: "Burrata", prixSurPlace: 1400, categorieId: entrees, poste: "froid" }),
    tartare: await f.carte.creerPlat(ctx, e, { nom: "Tartare de bœuf", prixSurPlace: 1950, categorieId: plats, poste: "froid", ingredients: [{ id: boeuf }],
      groupes: [{ nom: "Accompagnement", choixMin: 1, options: [{ nom: "Frites maison", ingredientId: frites }, { nom: "Salade verte" }, { nom: "Frites et salade", supplement: 200, ingredientId: frites }] }] }),
    blanquette: await f.carte.creerPlat(ctx, e, { nom: "Blanquette de veau", prixSurPlace: 1700, categorieId: plats, poste: "chaud" }),
    curry: await f.carte.creerPlat(ctx, e, { nom: "Curry de légumes", prixSurPlace: 1600, categorieId: plats, poste: "chaud" }),
    eau: await f.carte.creerPlat(ctx, e, { nom: "Eau pétillante", prixSurPlace: 700, familleTva: "boisson", poste: "bar" }),
    vin: await f.carte.creerPlat(ctx, e, { nom: "Côtes-du-rhône, le verre", prixSurPlace: 650, familleTva: "alcool", poste: "bar" }),
  };
  const carte = await f.carte.carte(ctx, e);
  const option = (nom: string) => carte.flatMap((x) => x.groupes.flatMap((g) => g.options)).find((o) => o.nom === nom)!.id;
  const t12 = await f.plan.creerTable(ctx, e, { nom: "12", places: 4 }), t7 = await f.plan.creerTable(ctx, e, { nom: "7" }), t3 = await f.plan.creerTable(ctx, e, { nom: "3" });
  return { ...r, ctx, e, p, boeuf, frites, option, t12, t7, t3 };
}
type R = Awaited<ReturnType<typeof restaurant>>;
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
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
const tableDuPlan = async (r: R, nom: string) => (await f.plan.plan(r.ctx, r.e)).tables.find((t) => t.nom === nom)!;

beforeAll(() => { f = creerFeedy(URL_APP, { prestataire: banque, transport: courrier }); });
afterAll(() => f.socle.base.fermer());

describe("le parcours d'une table, côté salle", () => {
  it("ouvre la table 12, envoie en cuisine, sert, encaisse 88,50 € en trois parts égales, et libère la table", async () => {
    const r = await restaurant();
    const { c } = await table12(r);
    // la cuisine reçoit un bon, avec l'option choisie en clair
    const [bon] = await f.commandes.bons(r.ctx, r.e);
    expect(bon).toMatchObject({ table: "12", envoi: 1, pret: false, enRetard: false });
    expect(bon!.lignes.map((l) => `${l.quantite} ${l.nom}`)).toEqual(["1 Burrata", "1 Tartare de bœuf", "1 Blanquette de veau", "1 Curry de légumes", "1 Eau pétillante", "2 Côtes-du-rhône, le verre"]);
    expect(bon!.lignes[1]!.options).toEqual(["Frites et salade"]);
    expect((await f.commandes.bons(r.ctx, r.e, { poste: "chaud" }))[0]!.lignes.map((l) => l.nom)).toEqual(["Blanquette de veau", "Curry de légumes"]);
    // la cuisine marque tout prêt : la table passe « à servir »
    await f.commandes.avancer(r.ctx, r.e, bon!.lignes.map((l) => l.id), "prete");
    expect((await tableDuPlan(r, "12")).etat).toBe("a-servir");
    await f.commandes.servir(r.ctx, r.e, c, bon!.lignes.map((l) => l.id));
    expect((await f.commandes.bons(r.ctx, r.e))).toEqual([]);
    // l'addition : 88,50 €, TVA belge par taux
    const { addition } = await f.commandes.commande(r.ctx, r.e, c);
    expect(addition).toMatchObject({ total: 8850, reste: 8850, tva: [{ taux: 120, ttc: 6850, tva: 734, ht: 6116 }, { taux: 210, ttc: 2000, tva: 347, ht: 1653 }] });
    for (const part of [2950, 2950]) expect(await f.addition.encaisser(r.ctx, r.e, c, { montant: part })).toMatchObject({ reglee: false });
    expect((await refus(f.addition.encaisser(r.ctx, r.e, c, { montant: 2951 }))).code).toBe("montant-trop-eleve");
    expect((await refus(f.plan.liberer(r.ctx, r.e, c))).code).toBe("reste-a-payer");
    expect(await f.addition.encaisser(r.ctx, r.e, c, { montant: 2950, pourboire: 422 })).toEqual({ reste: 0, reglee: true });
    expect((await refus(f.addition.encaisser(r.ctx, r.e, c, { montant: 1 }))).code).toBe("montant-trop-eleve");
    expect((await tableDuPlan(r, "12")).etat).toBe("reglee");
    await f.plan.liberer(r.ctx, r.e, c);
    expect(await tableDuPlan(r, "12")).toMatchObject({ etat: "libre", commande: null });
  });
  it("une saisie envoyée deux fois (réseau coupé) n'est enregistrée qu'une fois (A03-C2)", async () => {
    const r = await restaurant();
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t7.id, 2);
    const a = await f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.burrata, cle: "tablette-1:42" }), b = await f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.burrata, cle: "tablette-1:42" });
    expect(a).toBe(b);
    expect((await f.commandes.commande(r.ctx, r.e, c)).lignes).toHaveLength(1);
  });
  it("refuse un plat sans son choix obligatoire, un plat en rupture, une option retirée, une table déjà ouverte", async () => {
    const r = await restaurant();
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t7.id, 2);
    expect((await refus(f.plan.ouvrir(r.ctx, r.e, r.t7.id, 2))).code).toBe("table-occupee");
    expect((await refus(f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.tartare }))).code).toBe("choix-manquant");
    expect((await refus(f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.tartare, options: [r.option("Frites maison"), r.option("Salade verte")] }))).code).toBe("choix-en-trop");
    await f.carte.declarerRupture(r.ctx, r.e, r.frites);
    expect((await refus(f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.tartare, options: [r.option("Frites maison")] }))).code).toBe("option-indisponible");
    await f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.tartare, options: [r.option("Salade verte")] });
    await f.carte.declarerRupture(r.ctx, r.e, r.boeuf);
    const e = await refus(f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.tartare, options: [r.option("Salade verte")] }));
    expect(e).toMatchObject({ code: "plat-indisponible", message: "Tartare de bœuf n'est pas disponible : bœuf en rupture." });
    await f.carte.epuiser(r.ctx, r.e, r.p.curry);
    expect((await refus(f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.curry }))).message).toBe("Curry de légumes est épuisé aujourd'hui.");
  });
  it("une ligne non envoyée se modifie librement ; une ligne envoyée ne s'annule qu'avec une raison et le droit (A03-R1)", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur"), responsable = await membre(r, "responsable");
    const c = await f.plan.ouvrir(serveur, r.e, r.t7.id, 2);
    const l = await f.commandes.ajouter(serveur, r.e, c, { platId: r.p.burrata });
    await f.commandes.modifier(serveur, r.e, c, l, { quantite: 2, note: "sans basilic" });
    const brouillon = await f.commandes.ajouter(serveur, r.e, c, { platId: r.p.eau });
    await f.commandes.retirer(serveur, r.e, c, brouillon);
    await f.commandes.envoyer(serveur, r.e, c);
    expect((await refus(f.commandes.modifier(serveur, r.e, c, l, { quantite: 3 }))).code).toBe("ligne-envoyee");
    expect((await refus(f.commandes.retirer(serveur, r.e, c, l, "erreur de saisie"))).statut).toBe(403);
    expect((await refus(f.commandes.retirer(responsable, r.e, c, l))).code).toBe("raison-manquante");
    await f.commandes.retirer(responsable, r.e, c, l, "erreur de saisie");
    expect((await f.commandes.commande(r.ctx, r.e, c)).addition.total).toBe(0);
    const j = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT cible, donnees->>'raison' AS raison, (donnees->>'montant')::int AS montant FROM journal WHERE action = 'commande.ligne.annulee'`));
    expect(j.rows).toEqual([{ cible: "Burrata", raison: "erreur de saisie", montant: 2800 }]);
  });
  it("changer de table garde la commande, les envois et les paiements (A02-C2)", async () => {
    const r = await restaurant();
    const { c } = await table12(r);
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 2950 });
    await f.plan.ouvrir(r.ctx, r.e, r.t3.id, 2);
    expect((await refus(f.plan.changerDeTable(r.ctx, r.e, c, r.t3.id))).code).toBe("table-occupee");
    await f.plan.changerDeTable(r.ctx, r.e, c, r.t7.id);
    expect((await tableDuPlan(r, "12")).etat).toBe("libre");
    expect((await tableDuPlan(r, "7")).commande).toMatchObject({ id: c, total: 8850, reste: 5900, enCuisine: 6 });
    expect((await f.commandes.bons(r.ctx, r.e))[0]!.table).toBe("7");
  });
  it("libérer une table demande de dire ce qu'on fait des plats jamais envoyés", async () => {
    const r = await restaurant();
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t7.id, 2);
    await f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.eau });
    expect((await refus(f.plan.liberer(r.ctx, r.e, c))).code).toBe("lignes-non-envoyees");
    await f.plan.liberer(r.ctx, r.e, c, { abandonnerNonEnvoye: true });
    expect((await tableDuPlan(r, "7")).etat).toBe("libre");
  });
});

describe("tables regroupées", () => {
  it("joindre une table libre l'ajoute au groupe ; son code QR mène à la même commande ; tout se libère ensemble", async () => {
    const r = await restaurant();
    const { c } = await table12(r);
    await f.plan.joindre(r.ctx, r.e, c, r.t7.id);
    expect(await tableDuPlan(r, "7")).toMatchObject({ etat: "occupee", commande: { id: c, principale: false, tables: ["12", "7"], total: 8850 } });
    expect((await refus(f.plan.ouvrir(r.ctx, r.e, r.t7.id, 2))).code).toBe("table-occupee");
    expect((await refus(f.plan.joindre(r.ctx, r.e, c, r.t7.id))).code).toBe("deja-jointe");
    expect((await f.clients.etat(r.t7.jeton)).addition).toMatchObject({ total: 8850 }); // le client de la table 7 voit l'addition du groupe
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 8850 });
    await f.plan.liberer(r.ctx, r.e, c);
    expect((await tableDuPlan(r, "7")).etat).toBe("libre");
    expect((await tableDuPlan(r, "12")).etat).toBe("libre");
  });
  it("réunir deux tables occupées met tout sur une seule addition : plats, paiements, couverts", async () => {
    const r = await restaurant();
    const { c } = await table12(r);
    const autre = await f.plan.ouvrir(r.ctx, r.e, r.t7.id, 2);
    await f.commandes.ajouter(r.ctx, r.e, autre, { platId: r.p.burrata });
    await f.commandes.envoyer(r.ctx, r.e, autre);
    await f.addition.encaisser(r.ctx, r.e, autre, { montant: 400 });
    await f.plan.joindre(r.ctx, r.e, c, r.t7.id);
    const vu = await f.commandes.commande(r.ctx, r.e, c);
    expect(vu).toMatchObject({ couverts: 5, addition: { total: 10250, paye: 400, reste: 9850 } });
    expect((await f.commandes.commande(r.ctx, r.e, autre)).fermeeLe).not.toBeNull(); // l'ancienne commande est fermée, vide
    const bons = await f.commandes.bons(r.ctx, r.e);
    expect(bons.map((b) => [b.table, b.envoi, b.lignes.length])).toEqual([["12", 1, 6], ["12", 2, 1]]); // deux bons distincts, sur la même table
  });
  it("séparer une table demande de dire où va chaque plat, et refuse d'emporter ce qui est déjà payé", async () => {
    const r = await restaurant();
    const { c, l } = await table12(r);
    await f.plan.joindre(r.ctx, r.e, c, r.t7.id);
    expect((await refus(f.plan.separer(r.ctx, r.e, c, r.t12.id))).code).toBe("pas-jointe"); // la table principale reste
    expect((await refus(f.plan.separer(r.ctx, r.e, c, r.t7.id, { lignes: [l.curry], couverts: 3 }))).code).toBe("couverts-invalides");
    const { commandeId } = await f.plan.separer(r.ctx, r.e, c, r.t7.id, { lignes: [l.curry, l.eau], couverts: 1 });
    expect((await f.commandes.commande(r.ctx, r.e, c))).toMatchObject({ couverts: 2, addition: { total: 6550 } });
    expect((await f.commandes.commande(r.ctx, r.e, commandeId!))).toMatchObject({ couverts: 1, table: "7", addition: { total: 2300 } });
    // la table 3, jointe puis séparée sans plats, redevient libre
    await f.plan.joindre(r.ctx, r.e, c, r.t3.id);
    expect(await f.plan.separer(r.ctx, r.e, c, r.t3.id)).toEqual({ commandeId: null });
    expect((await tableDuPlan(r, "3")).etat).toBe("libre");
    // ce qui est payé ne part pas
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 6550 });
    await f.plan.joindre(r.ctx, r.e, c, r.t3.id);
    expect((await refus(f.plan.separer(r.ctx, r.e, c, r.t3.id, { lignes: [l.burrata], couverts: 1 }))).code).toBe("deja-paye");
  });
});

describe("remises et offerts", () => {
  it("demandent le droit et une raison, laissent une trace, et répartissent la remise sur la TVA", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur");
    const { c, l } = await table12(r);
    expect((await refus(f.addition.remise(serveur, r.e, c, { sorte: "pourcent", valeur: 10, raison: "attente" }))).statut).toBe(403);
    expect((await refus(f.addition.remise(r.ctx, r.e, c, { sorte: "pourcent", valeur: 10, raison: " " }))).code).toBe("raison-manquante");
    await f.addition.remise(r.ctx, r.e, c, { sorte: "pourcent", valeur: 10, raison: "Attente trop longue" });
    await f.addition.offrir(r.ctx, r.e, c, l.eau, "Geste commercial");
    const { addition } = await f.commandes.commande(r.ctx, r.e, c);
    // 88,50 - 7,00 offerts = 81,50 ; 10 % = 8,15 ; reste 73,35
    expect(addition).toMatchObject({ sousTotal: 8150, offerts: 700, remise: 815, total: 7335 });
    expect(addition.tva.reduce((a, t) => a + t.ttc, 0)).toBe(7335);
    const j = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT action FROM journal WHERE action LIKE 'addition.%' ORDER BY id`));
    expect(j.rows.map((x) => (x as { action: string }).action)).toEqual(["addition.remise", "addition.offert"]);
  });
  it("une remise ne peut pas faire descendre l'addition sous ce qui est déjà payé ; un paiement se rembourse, il ne s'efface pas", async () => {
    const r = await restaurant();
    const { c } = await table12(r);
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 8000 });
    expect((await refus(f.addition.remise(r.ctx, r.e, c, { sorte: "montant", valeur: 2000, raison: "geste" }))).code).toBe("remise-trop-forte");
    const [p] = (await f.commandes.commande(r.ctx, r.e, c)).paiements;
    await f.addition.rembourser(r.ctx, r.e, c, p!.id, "Erreur de montant");
    const apres = await f.commandes.commande(r.ctx, r.e, c);
    expect(apres.addition).toMatchObject({ paye: 0, reste: 8850 });
    expect(apres.paiements.map((x) => x.statut)).toEqual(["rembourse"]);
    await expect(f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`DELETE FROM paiements`))).rejects.toThrow();
  });
});

describe("côté clients, par le code QR de la table", () => {
  it("le client voit la carte du restaurant, à ses couleurs, sans rien de Feedy", async () => {
    const r = await restaurant();
    await f.socle.comptes.regler(r.ctx, r.e, { teinteClients: "lagon", reglages: { pourboireParDefaut: 10 } });
    const c = await f.clients.carteDe(r.t12.jeton);
    expect(c).toMatchObject({ restaurant: { nom: "Le Comptoir des Halles", teinte: "lagon" }, table: "12", peut: { commander: true, payer: true }, montre: { pourboireParDefaut: 10, pourboires: [5, 10, 15] } });
    expect(c.plats.map((p) => p.nom)).toContain("Burrata");
    expect((await refus(f.clients.carteDe("jeton-inconnu"))).statut).toBe(404);
  });
  it("le panier est commun à la table, et l'envoi part directement en cuisine", async () => {
    const r = await restaurant();
    const j = r.t12.jeton;
    await f.clients.ajouter(j, { platId: r.p.burrata, convive: "Camille" });
    const tartare = await f.clients.ajouter(j, { platId: r.p.tartare, options: [r.option("Frites maison")], convive: "Léo" });
    await f.clients.ajouter(j, { platId: r.p.curry, convive: "Léo" });
    expect((await f.clients.etat(j)).panier.map((l) => `${l.convive} : ${l.nom}`)).toEqual(["Camille : Burrata", "Léo : Tartare de bœuf", "Léo : Curry de légumes"]);
    expect((await tableDuPlan(r, "12")).commande).toMatchObject({ plats: 0, enCuisine: 0 }); // rien n'est dû tant que ce n'est pas envoyé
    await f.clients.retirer(j, tartare);
    expect(await f.clients.envoyer(j)).toEqual({ etat: "envoyee", plats: 2 });
    expect((await f.commandes.bons(r.ctx, r.e))[0]!.lignes.map((l) => l.nom)).toEqual(["Burrata", "Curry de légumes"]);
    const etat = await f.clients.etat(j);
    expect(etat).toMatchObject({ panier: [], etape: "recue", addition: { total: 3000, parConvive: { Camille: 1400, "Léo": 1600 } } });
    expect((await refus(f.clients.retirer(j, etat.commande[0]!.id))).code).toBe("deja-envoye");
    expect((await refus(f.clients.envoyer(j))).code).toBe("panier-vide");
  });
  it("selon le réglage du restaurant, la commande d'un client attend la validation d'un serveur", async () => {
    const r = await restaurant();
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { commandeClient: "validation" } });
    await f.clients.ajouter(r.t12.jeton, { platId: r.p.burrata });
    expect(await f.clients.envoyer(r.t12.jeton)).toEqual({ etat: "a-valider", plats: 1 });
    expect(await f.commandes.bons(r.ctx, r.e)).toEqual([]);
    const t = await tableDuPlan(r, "12");
    expect(t.commande!.aValider).toBe(1);
    expect((await f.service.vue(r.ctx, r.e)).aTraiter.map((x) => x.nom)).toEqual(["12"]);
    await f.commandes.envoyer(r.ctx, r.e, t.commande!.id);
    expect((await f.commandes.bons(r.ctx, r.e))[0]!.lignes.map((l) => l.nom)).toEqual(["Burrata"]);
    expect((await f.clients.etat(r.t12.jeton)).etape).toBe("recue");
  });
  it("un plat devenu indisponible entre-temps est signalé avant l'envoi", async () => {
    const r = await restaurant();
    await f.clients.ajouter(r.t12.jeton, { platId: r.p.tartare, options: [r.option("Salade verte")] });
    await f.clients.ajouter(r.t12.jeton, { platId: r.p.eau });
    await f.carte.declarerRupture(r.ctx, r.e, r.boeuf);
    const e = await refus(f.clients.envoyer(r.t12.jeton));
    expect(e).toMatchObject({ code: "plats-indisponibles", message: "Tartare de bœuf n'est plus disponible. Retirez-le pour envoyer le reste." });
    await f.clients.retirer(r.t12.jeton, (e.detail!.lignes as string[])[0]!);
    expect(await f.clients.envoyer(r.t12.jeton)).toEqual({ etat: "envoyee", plats: 1 });
  });
  it("le suivi plat par plat est un réglage ; après la libération, l'ancien lien ne montre plus l'ancienne commande (A09-C2)", async () => {
    const r = await restaurant();
    const j = r.t12.jeton;
    await f.clients.ajouter(j, { platId: r.p.eau });
    await f.clients.envoyer(j);
    const [bon] = await f.commandes.bons(r.ctx, r.e);
    await f.commandes.avancer(r.ctx, r.e, [bon!.lignes[0]!.id], "en-preparation");
    expect((await f.clients.etat(j)).commande[0]).toMatchObject({ nom: "Eau pétillante", etape: "en-preparation" });
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { suiviParPlat: false } });
    const sans = await f.clients.etat(j);
    expect(sans.commande[0]!.etape).toBeUndefined();
    expect(sans.etape).toBe("en-preparation");
    await f.addition.encaisser(r.ctx, r.e, bon!.commandeId, { montant: 700 });
    await f.plan.liberer(r.ctx, r.e, bon!.commandeId);
    expect(await f.clients.etat(j)).toMatchObject({ ouverte: false, commande: [], addition: null });
  });
  it("appeler un serveur ou demander l'addition met la table « à traiter », jusqu'à ce qu'on y réponde", async () => {
    const r = await restaurant();
    await table12(r);
    expect((await f.service.vue(r.ctx, r.e)).aTraiter).toEqual([]);
    await f.clients.appeler(r.t12.jeton, "serveur", "Une carafe d'eau, s'il vous plaît");
    let vue = await f.service.vue(r.ctx, r.e);
    expect(vue.aTraiter.map((t) => t.nom)).toEqual(["12"]);
    expect(vue.alertes.appels).toEqual([expect.objectContaining({ sorte: "serveur", table: "12", message: "Une carafe d'eau, s'il vous plaît" })]);
    await f.service.traiterAppel(r.ctx, r.e, vue.alertes.appels[0]!.id);
    expect((await f.service.vue(r.ctx, r.e)).aTraiter).toEqual([]);
    await f.clients.appeler(r.t12.jeton, "addition");
    vue = await f.service.vue(r.ctx, r.e);
    expect(vue.aTraiter[0]).toMatchObject({ nom: "12", etat: "addition-demandee" });
  });
});

describe("paiement à table", () => {
  it("trois convives paient chacun leur part depuis leur téléphone, et l'addition tombe à zéro sans le serveur (A10-C1)", async () => {
    const r = await restaurant();
    const { c } = await table12(r);
    const j = r.t12.jeton;
    for (const [convive, pourboire] of [["Camille", 0], ["Léo", 422], ["Inès", 0]] as const) {
      const p = await f.clients.commencerPaiement(j, { montant: 2950, pourboire, convive });
      banque.decider(p.secret.replace("secret_", ""), "reussi");
      expect((await f.clients.confirmerPaiement(j, p.paiementId)).statut).toBe("reussi");
    }
    const etat = await f.clients.etat(j);
    expect(etat.addition).toMatchObject({ total: 8850, paye: 8850, reste: 0, reglee: true });
    expect(etat.addition!.paiements.map((p) => [p.convive, p.montant, p.pourboire])).toEqual([["Camille", 2950, 0], ["Léo", 2950, 422], ["Inès", 2950, 0]]);
    expect((await tableDuPlan(r, "12")).etat).toBe("reglee");
    expect((await refus(f.clients.commencerPaiement(j, { montant: 100 }))).code).toBe("addition-reglee");
    // le pourboire est à part du chiffre d'affaires
    const vue = await f.service.vue(r.ctx, r.e);
    expect(vue.chiffres).toMatchObject({ couverts: 3, encaisse: 8850, pourboires: 422 });
    await f.plan.liberer(r.ctx, r.e, c);
  });
  it("deux personnes ne peuvent pas payer deux fois la même part : ce qui est en cours est réservé (A10-R2)", async () => {
    const r = await restaurant();
    await table12(r);
    const j = r.t12.jeton;
    const a = await f.clients.commencerPaiement(j, { montant: 5900 });
    expect((await f.clients.etat(j)).addition).toMatchObject({ reste: 8850, disponible: 2950 });
    expect((await refus(f.clients.commencerPaiement(j, { montant: 5900 }))).code).toBe("montant-trop-eleve");
    expect((await refus(f.plan.liberer(r.ctx, r.e, (await tableDuPlan(r, "12")).commande!.id))).code).toBe("reste-a-payer");
    // un paiement refusé ne change rien à l'addition, et libère la part
    banque.decider(a.secret.replace("secret_", ""), "echoue");
    expect(await f.clients.confirmerPaiement(j, a.paiementId)).toEqual({ statut: "echoue", reste: 8850, reglee: false });
    expect((await f.clients.etat(j)).addition!.disponible).toBe(8850);
    // un paiement abandonné libère sa part au bout de cinq minutes
    await f.clients.commencerPaiement(j, { montant: 8850 });
    expect((await f.clients.etat(j)).addition!.disponible).toBe(0);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE paiements SET expire_le = now() - interval '1 second' WHERE statut = 'en-cours'`));
    expect((await f.clients.etat(j)).addition!.disponible).toBe(8850);
  });
  it("un paiement fait par un client se voit sur l'addition du serveur, qui peut compléter à la caisse", async () => {
    const r = await restaurant();
    const { c } = await table12(r);
    const p = await f.clients.commencerPaiement(r.t12.jeton, { montant: 2950, convive: "Camille" });
    banque.decider(p.secret.replace("secret_", ""), "reussi");
    await f.clients.confirmerPaiement(r.t12.jeton, p.paiementId);
    expect(await f.clients.confirmerPaiement(r.t12.jeton, p.paiementId)).toMatchObject({ statut: "reussi", reste: 5900 }); // confirmer deux fois ne compte pas deux fois
    const vu = await f.commandes.commande(r.ctx, r.e, c);
    expect(vu.addition).toMatchObject({ paye: 2950, reste: 5900 });
    expect(vu.paiements[0]).toMatchObject({ origine: "client", moyen: "en-ligne", convive: "Camille", statut: "reussi" });
    expect(await f.addition.encaisser(r.ctx, r.e, c, { montant: 5900 })).toEqual({ reste: 0, reglee: true });
  });
});

describe("reçu et ouverture de la table", () => {
  it("le client reçoit son reçu par e-mail, au nom du restaurant, avec le pourboire à part", async () => {
    const r = await restaurant();
    await table12(r);
    const p = await f.clients.commencerPaiement(r.t12.jeton, { montant: 2950, pourboire: 295 });
    expect((await refus(f.clients.envoyerRecu(r.t12.jeton, p.paiementId, "camille@exemple.be"))).statut).toBe(404); // pas encore payé
    banque.decider(p.secret.replace("secret_", ""), "reussi");
    await f.clients.confirmerPaiement(r.t12.jeton, p.paiementId);
    expect((await refus(f.clients.envoyerRecu(r.t12.jeton, p.paiementId, "pas-une-adresse"))).code).toBe("email-invalide");
    await f.clients.envoyerRecu(r.t12.jeton, p.paiementId, "Camille@exemple.be");
    await f.socle.messagerie.envoyer(1000);
    const m = courrier.dernier("camille@exemple.be")!;
    expect(m).toMatchObject({ expediteur: "Le Comptoir des Halles", sujet: "Votre reçu, Le Comptoir des Halles" });
    expect(m.corps).toContain("Votre part : 29,50\u00a0€");
    expect(m.corps).toContain("Pourboire pour l'équipe : 2,95\u00a0€");
    expect(m.corps).toContain("Total payé : 32,45\u00a0€");
    expect(m.corps).not.toContain("Feedy");
  });
  it("le client voit si le restaurant est ouvert, d'après les horaires et les fermetures saisis", async () => {
    const r = await restaurant();
    expect((await f.clients.carteDe(r.t12.jeton)).restaurant.ouverture).toBeNull(); // pas d'horaires : on ne dit rien
    const tousLesJours = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), [["00:00", "23:59"]]]));
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { horaires: tousLesJours } });
    expect((await f.clients.carteDe(r.t12.jeton)).restaurant.ouverture).toMatchObject({ ouvert: true, jusqua: "23:59" });
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { fermetures: [{ du: "2000-01-01", au: "2999-12-31", raison: "Travaux" }] } });
    expect((await f.clients.carteDe(r.t12.jeton)).restaurant.ouverture).toEqual({ ouvert: false, raison: "Travaux", jusqua: "2999-12-31" });
    expect((await refus(f.socle.comptes.regler(r.ctx, r.e, { reglages: { horaires: { "2": [["14:00", "12:00"]] } } }))).code).toBe("horaires-invalides");
  });
  it("selon le réglage du restaurant, le client ne peut pas ouvrir lui-même sa table", async () => {
    const r = await restaurant();
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { clientOuvreLaTable: false } });
    expect(await refus(f.clients.ajouter(r.t12.jeton, { platId: r.p.eau }))).toMatchObject({ code: "table-fermee", message: "Votre table n'est pas encore ouverte. Un serveur va venir vous voir." });
    await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 2);
    await f.clients.ajouter(r.t12.jeton, { platId: r.p.eau });
    expect((await f.clients.etat(r.t12.jeton)).panier).toHaveLength(1);
  });
});

describe("service", () => {
  it("un serveur sans le droit ne voit l'encaissé nulle part, et ne voit que ses tables si son rôle le dit (A01-C2)", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur");
    const { c } = await table12(r);
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 1000 });
    expect((await f.service.vue(r.ctx, r.e)).chiffres).toMatchObject({ encaisse: 1000 });
    const vue = await f.service.vue(serveur, r.e);
    expect(vue.chiffres).not.toHaveProperty("encaisse");
    expect(vue.chiffres).not.toHaveProperty("pourboires");
    expect(vue.enCours.map((t) => t.nom)).toEqual(["12"]); // il a le droit de voir les tables des autres
    expect((await f.service.vue(serveur, r.e, { mesTables: true })).enCours).toEqual([]);
    const role = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === "serveur")!;
    await f.socle.droits.reglerRole(r.ctx, role.id, role.droits.filter((d) => d !== "prise-de-commande.tables-des-autres"));
    expect((await f.service.vue(await f.socle.auth.contexte(serveur.utilisateurId, r.compteId), r.e)).enCours).toEqual([]);
  });
  it("signale les plats en retard et les ruptures", async () => {
    const r = await restaurant();
    await table12(r);
    await f.carte.declarerRupture(r.ctx, r.e, r.frites);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commande_lignes SET envoyee_le = now() - interval '26 minutes' WHERE nom = 'Curry de légumes'`));
    const vue = await f.service.vue(r.ctx, r.e);
    expect(vue.alertes.retards).toEqual([{ table: "12", plat: "Curry de légumes", minutes: 26 }]);
    expect(vue.alertes.ruptures.map((x) => x.nom)).toEqual(["Pommes de terre"]);
    expect((await f.commandes.bons(r.ctx, r.e))[0]).toMatchObject({ enRetard: true, minutes: 26 });
  });
});

describe("temps réel et séparation", () => {
  it("un changement arrive sur les écrans de l'établissement en moins d'une demi-seconde, et nulle part ailleurs (G-20)", async () => {
    const r = await restaurant(), autre = await restaurant();
    await f.socle.evenements.traiter(5000);
    const recus: Message[] = [], ailleurs: Message[] = [];
    const fin = [f.flux.abonner(r.e, (m) => recus.push(m)), f.flux.abonner(autre.e, (m) => ailleurs.push(m))];
    const arreter = await f.socle.evenements.demarrer();
    try {
      const debut = Date.now();
      await f.clients.appeler(r.t12.jeton, "serveur").catch(() => {}); // table fermée : rien ne part
      const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 2);
      await f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.eau });
      await f.commandes.envoyer(r.ctx, r.e, c);
      const attendu = () => recus.some((m) => m.type === "prise-de-commande.commande.envoyee");
      while (!attendu() && Date.now() - debut < 3000) await new Promise((ok) => setTimeout(ok, 10));
      expect(attendu()).toBe(true);
      expect(Date.now() - debut).toBeLessThan(500);
      expect(recus.find((m) => m.type === "prise-de-commande.commande.envoyee")!.donnees).toMatchObject({ table: "12", plats: ["1 Eau pétillante"] });
      // la cuisine avance : l'événement porte la table, pour prévenir le téléphone des clients de cette table
      const [bon] = await f.commandes.bons(r.ctx, r.e);
      await f.commandes.avancer(r.ctx, r.e, [bon!.lignes[0]!.id], "en-preparation");
      const avance = () => recus.find((m) => m.type === "ecran-cuisine.plat.avance");
      const t0 = Date.now();
      while (!avance() && Date.now() - t0 < 3000) await new Promise((ok) => setTimeout(ok, 10));
      expect(avance()!.donnees).toMatchObject({ tableId: r.t12.id, etat: "en-preparation" });
      expect(ailleurs).toEqual([]);
    } finally { fin.forEach((x) => x()); await arreter(); }
  });
  it("le jeton d'une table ne donne accès qu'à cette table ; une commande d'un autre restaurant est introuvable", async () => {
    const a = await restaurant(), b = await restaurant();
    const { c } = await table12(a);
    expect((await f.clients.etat(b.t12.jeton)).ouverte).toBe(false);
    expect((await refus(f.commandes.commande(b.ctx, b.e, c))).statut).toBe(404);
    expect((await refus(f.addition.encaisser(b.ctx, b.e, c, { montant: 100 }))).statut).toBe(404);
    expect((await refus(f.clients.ajouter(b.t12.jeton, { platId: a.p.burrata }))).statut).toBe(404);
    expect((await refus(f.plan.ouvrir(a.ctx, a.e, b.t7.id, 2))).statut).toBe(404);
  });
  it("refuse tout tant que l'app n'est pas activée", async () => {
    const r = await restaurant();
    await f.socle.apps.couper(r.ctx, r.e, "paiement-a-table");
    await table12(r);
    expect((await refus(f.clients.commencerPaiement(r.t12.jeton, { montant: 100 }))).code).toBe("app-coupee");
    expect((await f.clients.carteDe(r.t12.jeton)).peut).toEqual({ commander: true, payer: false });
  });
});

describe("le calcul de l'addition, sans base de données", () => {
  const l = (prix: number, taux: number, plus: object = {}) => ({ id: "x", nom: "x", prixUnitaire: prix, quantite: 1, tauxTva: taux, etat: "servie", offert: false, convive: null, couvert: null, ...plus });
  it("ne compte que ce qui est envoyé, ni annulé, ni offert", () => {
    const a = calculerAddition({ lignes: [l(1000, 120), l(500, 120, { etat: "a-envoyer" }), l(700, 210, { etat: "annulee" }), l(300, 210, { offert: true })], remises: [], paiements: [] });
    expect(a).toMatchObject({ sousTotal: 1000, offerts: 300, total: 1000, reste: 1000, reglee: false });
  });
  it("répartit la remise sur chaque taux de TVA et chaque convive, sans perdre un centime", () => {
    const a = calculerAddition({ lignes: [l(3333, 120, { convive: "A" }), l(3333, 120, { convive: "B" }), l(3334, 210, { convive: "C" })], remises: [{ sorte: "montant", valeur: 1000 }, { sorte: "pourcent", valeur: 10 }], paiements: [] });
    expect(a.remise).toBe(1900);
    expect(a.total).toBe(8100);
    expect(a.tva.reduce((s, t) => s + t.ttc, 0)).toBe(8100);
    expect(Object.values(a.parConvive).reduce((s, x) => s + x, 0)).toBe(8100);
  });
  it("une addition vide n'est pas « réglée »", () => {
    expect(calculerAddition({ lignes: [], remises: [], paiements: [] })).toMatchObject({ total: 0, reste: 0, reglee: false });
  });
});

describe("par HTTP", () => {
  it("le client lit la carte, commande et paie sans compte ; la salle le voit ; le flux temps réel répond", async () => {
    const { Test } = await import("@nestjs/testing");
    const request = (await import("supertest")).default;
    await import("reflect-metadata");
    const app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication();
    await app.listen(0);
    const url = await app.getUrl();
    try {
      const r = await restaurant(), base = `/t/${r.t12.jeton}`, http = () => request(app.getHttpServer());
      const carte = await http().get(base);
      expect(carte.status).toBe(200);
      expect(carte.body).toMatchObject({ table: "12", restaurant: { nom: "Le Comptoir des Halles" } });
      expect((await http().post(`${base}/panier`).send({ platId: r.p.eau, convive: "Camille" })).status).toBe(201);
      expect((await http().post(`${base}/envoyer`)).body).toEqual({ etat: "envoyee", plats: 1 });
      const p = await http().post(`${base}/paiements`).send({ montant: 700, pourboire: 70, convive: "Camille" });
      expect(p.body.prestataire).toBe("simule");
      expect((await http().post(`${base}/paiements/${p.body.paiementId}/simuler`).send({ resultat: "reussi" })).status).toBe(204);
      expect((await http().post(`${base}/paiements/${p.body.paiementId}/confirmer`)).body).toEqual({ statut: "reussi", reste: 0, reglee: true });
      expect((await http().get(`${base}/etat`)).body.addition).toMatchObject({ reglee: true, paye: 700 });
      expect((await http().get("/t/inconnu")).status).toBe(404);
      const { jeton } = await f.socle.auth.connecter((await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT email FROM utilisateurs WHERE id = ${r.utilisateurId}::uuid`))).rows[0]!.email as string, "un-mot-de-passe-long");
      const moi = { Authorization: `Bearer ${jeton}`, "X-Feedy-Compte": r.compteId };
      const service = await http().get(`/etablissements/${r.e}/service`).set(moi);
      expect(service.body.aTraiter[0]).toMatchObject({ nom: "12", etat: "reglee" });
      expect((await http().get(`/etablissements/${r.e}/service`)).status).toBe(401);
      // le flux : la première ligne dit que la connexion est ouverte
      const coupe = new AbortController();
      const flux = await fetch(`${url}${base}/flux`, { signal: coupe.signal });
      expect(flux.headers.get("content-type")).toContain("text/event-stream");
      const lecteur = flux.body!.getReader();
      let recu = "";
      while (!recu.includes('"type":"connecte"')) recu += new TextDecoder().decode((await lecteur.read()).value);
      coupe.abort();
    } finally { await app.close(); }
  });
});
