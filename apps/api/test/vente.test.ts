/** Vendre hors de la table : Commande en ligne (A12), Écran commande prête (A17), Écran du passe (A23). */
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrestataireSimule } from "../src/apps/salle/prestataire.js";
import { concerneLesCommandes } from "../src/apps/vente/vue.js";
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
const TOUS_LES_JOURS = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), [["00:00", "23:59"]]]));

/**
 * Un restaurant qui vend en ligne : ouvert toute la journée, retrait et livraison, deux zones.
 * Sans délai de préparation et avec des créneaux de 5 minutes : une commande « dès que possible » part tout de suite en cuisine, à toute heure où les tests tournent.
 */
async function restaurant(reglages: object = {}) {
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès", email: `vente${++n}-${Date.now()}@exemple.be`, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["commande-en-ligne", "ecran-commande-prete", "ecran-du-passe", "plan-de-salle", "addition"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  await f.socle.comptes.regler(ctx, e, { reglages: { horaires: TOUS_LES_JOURS }, adresse: "3 rue des Halles", codePostal: "1000", ville: "Bruxelles" });
  const pain = await f.carte.creerIngredient(ctx, e, { nom: "Pain" });
  const p = {
    burger: await f.carte.creerPlat(ctx, e, { nom: "Burger maison", prixSurPlace: 1500, prixEmporter: 1400, prixLivraison: 1600, poste: "chaud", ingredients: [{ id: pain }] }),
    salade: await f.carte.creerPlat(ctx, e, { nom: "Salade César", prixSurPlace: 1200, poste: "froid" }),
    eau: await f.carte.creerPlat(ctx, e, { nom: "Eau pétillante", prixSurPlace: 300, familleTva: "boisson", poste: "bar" }),
    vin: await f.carte.creerPlat(ctx, e, { nom: "Côtes-du-rhône, la bouteille", prixSurPlace: 2400, familleTva: "alcool", poste: "bar" }),
  };
  await f.enLigne.regler(ctx, e, { livraison: true, delaiPreparation: 0, delaiLivraison: 0, pasCreneau: 5, minimum: 1000,
    zones: [{ nom: "Centre", codesPostaux: ["1000", "1050"], frais: 300 }, { nom: "Uccle", codesPostaux: ["1180"], frais: 600, minimum: 3000 }], ...reglages });
  const { lien } = await f.enLigne.reglages(ctx, e);
  return { ...r, ctx, e, p, pain, lien };
}
type R = Awaited<ReturnType<typeof restaurant>>;
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
const camille = () => ({ nom: "Camille Dupont", telephone: "0470 12 34 56", email: `camille${++n}-${Date.now()}@exemple.be` });
/** Camille commande à emporter : un burger et une eau, dès que possible. */
function commander(r: R, plus: Partial<Parameters<Feedy["enLigne"]["commander"]>[1]> = {}) {
  return f.enLigne.commander(r.lien, { mode: "retrait", lignes: [{ platId: r.p.burger }, { platId: r.p.eau }], client: camille(), ...plus });
}
async function payer(suivi: string) {
  await f.enLigne.simuler(suivi, "reussi");
  return f.enLigne.confirmerPaiement(suivi);
}
const lignesDe = (r: R, suivi: string) => f.socle.base.pourCompte(r.compteId, async (tx) => (await tx.execute(sql`SELECT l.id, l.nom, l.prix_unitaire, l.taux_tva, l.etat, c.id AS commande_id FROM commande_lignes l JOIN commandes c ON c.id = l.commande_id WHERE c.jeton_suivi = ${suivi} ORDER BY l.cree_le`)).rows as { id: string; nom: string; prix_unitaire: number; taux_tva: number; etat: string; commande_id: string }[]);
const paiementsDe = (r: R, suivi: string) => f.socle.base.pourCompte(r.compteId, async (tx) => (await tx.execute(sql`SELECT p.montant, p.statut, p.moyen FROM paiements p JOIN commandes c ON c.id = p.commande_id WHERE c.jeton_suivi = ${suivi} ORDER BY p.cree_le`)).rows as { montant: number; statut: string; moyen: string }[]);
const dernierMessage = async (email: string) => { await f.socle.messagerie.envoyer(500); return courrier.dernier(email)!; };

beforeAll(() => { f = creerFeedy(URL_APP, { prestataire: banque, transport: courrier, urlPublic: "https://commande.exemple.be" }); });
afterAll(() => f.socle.base.fermer());

describe("commande en ligne : du client à la cuisine", () => {
  it("une commande payée en ligne apparaît en cuisine sans aucune saisie de l'équipe, et entre dans les mêmes chiffres (A12-C1, A12-R1)", async () => {
    const r = await restaurant();
    const c = await commander(r);
    expect(c).toMatchObject({ mode: "retrait", total: 1700, frais: 0, aPayer: 1700, paiement: { prestataire: "simule" } });
    // tant que ce n'est pas payé, rien ne part en cuisine
    expect(await f.commandes.bons(r.ctx, r.e)).toEqual([]);
    expect((await f.enLigne.suivi(c.suivi)).etape).toBe("a-payer");
    expect(await f.enLigne.confirmerPaiement(c.suivi)).toEqual({ statut: "en-cours", etape: "a-payer" });
    expect(await payer(c.suivi)).toEqual({ statut: "reussi", etape: "acceptee" });
    // le même bon que pour une table, sur le même écran cuisine
    const [bon] = await f.commandes.bons(r.ctx, r.e);
    expect(bon).toMatchObject({ canal: "emporter", table: null, envoi: 1, numero: c.numero });
    expect(bon!.lignes.map((l) => `${l.quantite} ${l.nom} (${l.poste})`)).toEqual(["1 Burger maison (chaud)", "1 Eau pétillante (bar)"]);
    // la même addition, réglée par le même chemin qu'un paiement à table
    const detail = await f.commandes.commande(r.ctx, r.e, bon!.commandeId);
    expect(detail.addition).toMatchObject({ total: 1700, paye: 1700, reste: 0, reglee: true });
    expect(detail.regleeLe).not.toBeNull();
    expect(await paiementsDe(r, c.suivi)).toEqual([{ montant: 1700, statut: "reussi", moyen: "en-ligne" }]);
    const types = (await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT type FROM evenements WHERE etablissement_id = ${r.e}::uuid`))).rows.map((x) => x.type);
    expect(types).toEqual(expect.arrayContaining(["commande-en-ligne.commande.recue", "commande-en-ligne.commande.acceptee", "prise-de-commande.commande.envoyee", "addition.paiement.recu", "addition.reglee"]));
    // confirmer deux fois ne change rien
    expect(await f.enLigne.confirmerPaiement(c.suivi)).toEqual({ statut: "reussi", etape: "acceptee" });
    expect((await f.commandes.bons(r.ctx, r.e))).toHaveLength(1);
  });

  it("les prix sont ceux du canal et la TVA celle du lieu de consommation ; à table, rien ne change (A12-R2)", async () => {
    const r = await restaurant();
    const emporter = await commander(r, { lignes: [{ platId: r.p.burger }, { platId: r.p.eau }, { platId: r.p.vin }] });
    // Belgique : un plat et une boisson à emporter à 6 %, l'alcool à 21 % ; le burger à son prix à emporter, le reste au prix sur place faute d'un autre
    expect((await lignesDe(r, emporter.suivi)).map((l) => [l.nom, l.prix_unitaire, l.taux_tva])).toEqual([["Burger maison", 1400, 60], ["Eau pétillante", 300, 60], ["Côtes-du-rhône, la bouteille", 2400, 210]]);
    const livraison = await commander(r, { mode: "livraison", adresse: { rue: "8 rue du Midi", codePostal: "1050", ville: "Ixelles" } });
    expect((await lignesDe(r, livraison.suivi)).map((l) => [l.nom, l.prix_unitaire, l.taux_tva])).toEqual([["Burger maison", 1600, 60], ["Eau pétillante", 300, 60]]);
    // à table : le prix sur place et la TVA sur place, comme avant
    const t = await f.plan.creerTable(r.ctx, r.e, { nom: "12" }), table = await f.plan.ouvrir(r.ctx, r.e, t.id, 2);
    for (const platId of [r.p.burger, r.p.eau]) await f.commandes.ajouter(r.ctx, r.e, table, { platId });
    expect((await f.commandes.commande(r.ctx, r.e, table)).lignes.map((l) => [l.nom, l.prixUnitaire, l.tauxTva])).toEqual([["Burger maison", 1500, 120], ["Eau pétillante", 300, 210]]);
    // l'addition d'une commande à emporter donne la TVA par taux, comme les autres
    await payer(emporter.suivi);
    const id = (await lignesDe(r, emporter.suivi))[0]!.commande_id;
    expect((await f.commandes.commande(r.ctx, r.e, id)).addition.tva).toEqual([{ taux: 60, ttc: 1700, tva: 96, ht: 1604 }, { taux: 210, ttc: 2400, tva: 417, ht: 1983 }]);
  });

  it("retrait ou livraison : zones par code postal, frais de livraison, minimum de commande (A12-F1, F3, F10)", async () => {
    const r = await restaurant();
    const adresse = { rue: "8 rue du Midi", codePostal: "1050", ville: "Ixelles" };
    const c = await commander(r, { mode: "livraison", adresse });
    expect(c).toMatchObject({ mode: "livraison", total: 1900, frais: 300, aPayer: 2200 });
    expect(await f.enLigne.suivi(c.suivi)).toMatchObject({ mode: "livraison", adresseLivraison: "8 rue du Midi, 1050 Ixelles", frais: 300, aPayer: 2200, etapes: ["acceptee", "en-preparation", "prete", "partie"] });
    expect(await refus(commander(r, { mode: "livraison", adresse: { ...adresse, codePostal: "4000" } }))).toMatchObject({ code: "hors-zone", message: "Le restaurant ne livre pas au code postal 4000. Vous pouvez choisir le retrait sur place." });
    expect((await refus(commander(r, { mode: "livraison" }))).code).toBe("adresse-manquante");
    // le minimum du restaurant (10 €), et celui d'une zone plus lointaine (30 €)
    expect(await refus(commander(r, { lignes: [{ platId: r.p.eau }] }))).toMatchObject({ code: "minimum-non-atteint", message: "Le minimum de commande est de 10,00\u00a0€. Il manque 7,00\u00a0€ : ajoutez un plat." });
    expect((await refus(commander(r, { mode: "livraison", adresse: { ...adresse, codePostal: "1180" } }))).code).toBe("minimum-non-atteint");
    expect(await commander(r, { mode: "livraison", adresse: { ...adresse, codePostal: "1180" }, lignes: [{ platId: r.p.burger, quantite: 2 }] })).toMatchObject({ total: 3200, frais: 600 });
    // une commande refusée ne laisse rien derrière elle
    expect((await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT count(*)::int AS n FROM commandes WHERE etablissement_id = ${r.e}::uuid`))).rows[0]).toEqual({ n: 2 });
    // un mode que le restaurant ne propose pas
    await f.enLigne.regler(r.ctx, r.e, { livraison: false });
    expect(await refus(commander(r, { mode: "livraison", adresse }))).toMatchObject({ code: "mode-indisponible", message: "Le restaurant ne propose pas la livraison. Choisissez le retrait sur place." });
    expect((await f.enLigne.boutique(r.lien)).commande).toMatchObject({ retrait: true, livraison: false, zones: [], minimum: 1000 });
  });

  it("le nom, le téléphone et l'e-mail du client sont demandés, et gardés sur la commande", async () => {
    const r = await restaurant(), client = camille();
    expect((await refus(commander(r, { client: { ...client, nom: " " } }))).code).toBe("nom-manquant");
    expect((await refus(commander(r, { client: { ...client, telephone: "abc" } }))).code).toBe("telephone-invalide");
    expect((await refus(commander(r, { client: { ...client, email: "camille" } }))).code).toBe("email-invalide");
    expect((await refus(commander(r, { lignes: [] }))).code).toBe("panier-vide");
    const c = await commander(r, { client, allergies: "Arachides" });
    await payer(c.suivi);
    expect((await f.enLigne.commandes(r.ctx, r.e))[0]).toMatchObject({ numero: c.numero, mode: "retrait", etape: "acceptee", client, allergies: "Arachides", total: 1700, enCuisine: true });
    expect((await f.commandes.bons(r.ctx, r.e))[0]!.allergies).toBe("Arachides"); // l'allergie arrive en toutes lettres sur le bon
  });

  it("la carte en ligne suit les plats épuisés, les ruptures d'ingrédients et les horaires (A12-R4)", async () => {
    const r = await restaurant();
    const noms = async () => (await f.enLigne.boutique(r.lien)).plats.map((p) => p.nom);
    expect(await noms()).toContain("Burger maison");
    expect((await f.enLigne.boutique(r.lien)).plats.find((p) => p.nom === "Burger maison")!.prix).toEqual({ surPlace: 1500, emporter: 1400, livraison: 1600 });
    await f.carte.declarerRupture(r.ctx, r.e, r.pain);
    expect(await noms()).not.toContain("Burger maison");
    expect(await refus(commander(r))).toMatchObject({ code: "plat-indisponible", message: "Burger maison n'est pas disponible : pain en rupture." });
    await f.carte.epuiser(r.ctx, r.e, r.p.salade);
    expect(await noms()).toEqual(["Eau pétillante", "Côtes-du-rhône, la bouteille"]);
    expect((await refus(commander(r, { lignes: [{ platId: r.p.salade }] }))).code).toBe("plat-indisponible");
    // les horaires : une fermeture exceptionnelle ferme la commande en ligne ; sans horaires saisis, elle n'ouvre pas
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { fermetures: [{ du: "2000-01-01", au: "2999-12-31", raison: "Travaux" }] } });
    expect(await f.enLigne.boutique(r.lien)).toMatchObject({ commande: { ouverte: false, raison: "aucun-creneau" }, creneaux: { retrait: [], livraison: [] }, restaurant: { ouverture: { ouvert: false, raison: "Travaux" } } });
    expect(await refus(commander(r, { lignes: [{ platId: r.p.vin }] }))).toMatchObject({ code: "aucun-creneau", message: "Il n'y a plus de créneau disponible pour le moment. Réessayez un peu plus tard." });
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { fermetures: [], horaires: {} } });
    expect((await f.enLigne.boutique(r.lien)).commande).toMatchObject({ ouverte: false, raison: "horaires-manquants" });
    expect((await f.enLigne.reglages(r.ctx, r.e)).manque).toEqual(["horaires"]);
  });
});

describe("créneaux : commander pour plus tard, sans noyer la cuisine", () => {
  it("une commande pour plus tard attend son heure, puis part en cuisine toute seule (A12-F2, F8)", async () => {
    const r = await restaurant({ delaiPreparation: 20, pasCreneau: 15 });
    const { creneaux } = await f.enLigne.boutique(r.lien), demain = creneaux.retrait.at(-1)!;
    expect(creneaux.retrait.length).toBeGreaterThan(90); // demain entier, de 00:30 à 23:45, plus ce qui reste d'aujourd'hui
    const c = await commander(r, { pour: { date: demain.date, heure: demain.heure } });
    expect(await payer(c.suivi)).toEqual({ statut: "reussi", etape: "acceptee" });
    expect(await f.commandes.bons(r.ctx, r.e)).toEqual([]);              // acceptée, mais la cuisine ne la voit pas encore
    expect(await f.enLigne.tour()).toMatchObject({ lancees: 0 });
    expect((await paiementsDe(r, c.suivi))[0]!.statut).toBe("en-cours"); // le paiement entre dans l'addition quand la commande part en cuisine
    const prevue = new Date(c.prevueLe!).getTime();
    expect(await f.enLigne.tour(prevue - 36 * 60000)).toMatchObject({ lancees: 0 });
    // à l'heure de s'y mettre : le créneau, moins le délai de préparation et un créneau de marge
    expect(await f.enLigne.tour(prevue - 35 * 60000)).toMatchObject({ lancees: 1 });
    expect((await f.commandes.bons(r.ctx, r.e))[0]).toMatchObject({ numero: c.numero, canal: "emporter" });
    expect((await paiementsDe(r, c.suivi))[0]!.statut).toBe("reussi");
    expect(await f.enLigne.tour(prevue)).toMatchObject({ lancees: 0 });  // une seule fois
    // un créneau que le restaurant ne propose pas
    expect(await refus(commander(r, { pour: { date: demain.date, heure: "23:52" } }))).toMatchObject({ code: "creneau-indisponible", message: "Ce créneau n'est plus proposé. Choisissez-en un autre." });
  });

  it("le nombre de commandes par créneau est limité ; une commande jamais payée rend sa place au bout d'un quart d'heure (A12-F9)", async () => {
    const r = await restaurant({ parCreneau: 1, delaiPreparation: 20, pasCreneau: 15 });
    const pour = (await f.enLigne.boutique(r.lien)).creneaux.retrait.at(-1)!;
    const complet = async () => (await f.enLigne.boutique(r.lien)).creneaux.retrait.at(-1)!.complet;
    const premiere = await commander(r, { pour });
    expect(await complet()).toBe(true);
    const e = await refus(commander(r, { pour }));
    expect(e).toMatchObject({ code: "creneau-complet", message: "Ce créneau est complet. Choisissez-en un autre." });
    expect((e.detail!.libres as unknown[]).length).toBeGreaterThan(0);
    // sans créneau choisi, le client prend le premier qui a de la place
    expect(new Date((await commander(r)).prevueLe!).getTime()).toBeLessThan(new Date(premiere.prevueLe!).getTime());
    // le paiement échoue : rien en cuisine, et le client peut réessayer
    await f.enLigne.simuler(premiere.suivi, "echoue");
    expect(await f.enLigne.confirmerPaiement(premiere.suivi)).toEqual({ statut: "echoue", etape: "a-payer" });
    const encore = await f.enLigne.recommencerPaiement(premiere.suivi);
    expect(encore.paiementId).not.toBe(premiere.paiement.paiementId);
    expect(await f.enLigne.tour()).toMatchObject({ abandonnees: 0 });
    // un quart d'heure sans paiement : la commande est abandonnée, le créneau est rendu
    expect((await f.enLigne.tour(Date.now() + 16 * 60000)).abandonnees).toBeGreaterThanOrEqual(1);
    expect(await complet()).toBe(false);
    expect((await f.enLigne.suivi(premiere.suivi)).etape).toBe("expiree");
    expect((await refus(f.enLigne.recommencerPaiement(premiere.suivi))).code).toBe("commande-expiree");
    expect(await f.commandes.bons(r.ctx, r.e)).toEqual([]);
    await payer((await commander(r, { pour })).suivi);
    expect(await complet()).toBe(true);
  });

  it("un client qui a payé sans revenir sur la page est pris en compte quand même", async () => {
    const r = await restaurant();
    const c = await commander(r);
    await f.enLigne.simuler(c.suivi, "reussi");
    expect((await f.enLigne.tour()).payees).toBeGreaterThanOrEqual(1);
    expect((await f.enLigne.suivi(c.suivi))).toMatchObject({ etape: "acceptee", paiement: "paye" });
    expect(await f.commandes.bons(r.ctx, r.e)).toHaveLength(1);
  });
});

describe("côté restaurant : accepter, refuser, mettre en pause (A12-F6)", () => {
  it("avec l'acceptation une par une, la commande attend ; acceptée, elle part en cuisine", async () => {
    const r = await restaurant({ acceptation: "manuelle" }), client = camille();
    const c = await commander(r, { client });
    expect(await payer(c.suivi)).toEqual({ statut: "reussi", etape: "en-attente" });
    expect(await f.commandes.bons(r.ctx, r.e)).toEqual([]);
    expect((await dernierMessage(client.email)).corps).toContain("Le restaurant doit encore la confirmer");
    const [vue] = await f.enLigne.commandes(r.ctx, r.e);
    expect(vue).toMatchObject({ etape: "en-attente", enCuisine: false, lignes: [{ nom: "Burger maison", etat: "a-envoyer" }, { nom: "Eau pétillante", etat: "a-envoyer" }] });
    // il faut le droit
    const cuisine = await membre(r, "cuisine");
    expect(await refus(f.enLigne.accepter(cuisine, r.e, vue!.id))).toMatchObject({ statut: 403, detail: { droit: "commande-en-ligne.traiter" } });
    await f.enLigne.accepter(r.ctx, r.e, vue!.id);
    await f.enLigne.accepter(r.ctx, r.e, vue!.id); // deux fois : une seule commande en cuisine
    expect(await f.commandes.bons(r.ctx, r.e)).toHaveLength(1);
    expect((await f.enLigne.suivi(c.suivi)).etape).toBe("acceptee");
    expect((await paiementsDe(r, c.suivi))[0]!.statut).toBe("reussi");
    // une fois en cuisine, elle ne se refuse plus ici
    expect((await refus(f.enLigne.refuser(r.ctx, r.e, vue!.id, "Trop tard"))).code).toBe("deja-en-cuisine");
  });

  it("une commande refusée est remboursée sans action du client, qui est prévenu (A12-R3)", async () => {
    const r = await restaurant({ acceptation: "manuelle" }), client = camille();
    const c = await commander(r, { client, mode: "livraison", adresse: { rue: "8 rue du Midi", codePostal: "1000" } });
    await payer(c.suivi);
    const [vue] = await f.enLigne.commandes(r.ctx, r.e);
    await f.enLigne.refuser(r.ctx, r.e, vue!.id, "Nous n'avons plus de pain ce soir.");
    expect(await paiementsDe(r, c.suivi)).toEqual([{ montant: 1900, statut: "rembourse", moyen: "en-ligne" }]);
    expect(await f.enLigne.suivi(c.suivi)).toMatchObject({ etape: "refusee", paiement: "rembourse", raisonRefus: "Nous n'avons plus de pain ce soir." });
    expect(await f.enLigne.confirmerPaiement(c.suivi)).toEqual({ statut: "rembourse", etape: "refusee" });
    expect(await f.commandes.bons(r.ctx, r.e)).toEqual([]);
    const m = await dernierMessage(client.email);
    expect(m).toMatchObject({ expediteur: "Le Comptoir des Halles", sujet: `Votre commande n°\u00a0${c.numero} ne peut pas être préparée, Le Comptoir des Halles` });
    expect(m.corps).toContain("La raison : Nous n'avons plus de pain ce soir.");
    expect(m.corps).toContain("Votre paiement de 22,00\u00a0€ vous est remboursé. Vous n'avez rien à faire."); // les plats et les frais de livraison
    // le refus laisse une trace, et la commande ne revient pas
    const trace = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT donnees FROM journal WHERE action = 'commande-en-ligne.refusee' AND etablissement_id = ${r.e}::uuid`));
    expect(trace.rows[0]!.donnees).toMatchObject({ numero: c.numero, rembourse: 2200 });
    expect((await refus(f.enLigne.accepter(r.ctx, r.e, vue!.id))).statut).toBe(404);
    expect(await f.enLigne.tour()).toMatchObject({ lancees: 0 });
  });

  it("en pause, plus aucune commande n'entre ; les commandes déjà reçues continuent", async () => {
    const r = await restaurant();
    const avant = await commander(r);
    expect(await f.enLigne.pause(r.ctx, r.e)).toEqual({ enPause: true, jusqua: null });
    expect((await f.enLigne.boutique(r.lien))).toMatchObject({ commande: { ouverte: false, raison: "pause", message: "Le restaurant ne prend pas de commande en ligne pour le moment. Revenez un peu plus tard." }, creneaux: { retrait: [] } });
    expect(await refus(commander(r))).toMatchObject({ code: "commandes-en-pause", statut: 409 });
    expect(await payer(avant.suivi)).toEqual({ statut: "reussi", etape: "acceptee" });
    expect((await f.enLigne.reprendre(r.ctx, r.e)).enPause).toBe(false);
    await commander(r);
    // une pause d'une durée donnée finit toute seule
    expect((await f.enLigne.pause(r.ctx, r.e, 30)).jusqua!.getTime()).toBeGreaterThan(Date.now() + 29 * 60000);
    expect((await f.enLigne.reglages(r.ctx, r.e)).pause.enPause).toBe(true);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE vente_reglages SET pause_jusqua = now() - interval '1 minute' WHERE etablissement_id = ${r.e}::uuid`));
    expect((await f.enLigne.reglages(r.ctx, r.e)).pause).toEqual({ enPause: false, jusqua: null });
    expect((await f.enLigne.boutique(r.lien)).commande.ouverte).toBe(true);
    expect((await refus(f.enLigne.pause(await membre(r, "cuisine"), r.e))).statut).toBe(403);
  });

  it("les réglages demandent le droit, sont vérifiés, et disent quoi corriger", async () => {
    const r = await restaurant();
    expect(await refus(f.enLigne.regler(r.ctx, r.e, { zones: [] }))).toMatchObject({ code: "reglages-invalides", message: "Pour proposer la livraison, ajoutez au moins une zone avec ses codes postaux et ses frais." });
    expect((await refus(f.enLigne.regler(await membre(r, "serveur"), r.e, { minimum: 0 }))).statut).toBe(403);
    expect(await f.enLigne.regler(r.ctx, r.e, { minimum: 1500 })).toMatchObject({ minimum: 1500, livraison: true, pasCreneau: 5 });
    expect(await f.enLigne.reglages(r.ctx, r.e)).toMatchObject({ lien: r.lien, adresse: `https://commande.exemple.be/c/${r.lien}`, manque: [], reglages: { minimum: 1500 } });
  });
});

describe("le client suit sa commande et est prévenu à chaque étape (A12-F5, F11)", () => {
  it("acceptée, en préparation, prête, retirée : le suivi avance et un e-mail part à chaque étape, au nom du restaurant", async () => {
    const r = await restaurant(), client = camille();
    const c = await commander(r, { client });
    await payer(c.suivi);
    const sujets = async () => { await f.socle.evenements.traiter(5000); await f.socle.messagerie.envoyer(500); return courrier.envoyes.filter((m) => m.destinataire === client.email).map((m) => m.sujet.replace(/^Votre commande n°\u00a0\d+ /, "").replace(/, Le Comptoir des Halles$/, "")); };
    expect(await sujets()).toEqual(["est acceptée"]);
    const acceptee = courrier.dernier(client.email)!;
    expect(acceptee.expediteur).toBe("Le Comptoir des Halles");
    expect(acceptee.corps).toContain("Bonjour Camille,");
    expect(acceptee.corps).toMatch(/Elle sera prête à retirer (aujourd'hui|le .+) à \d\d:\d\d\./);
    expect(acceptee.corps).toContain(`https://commande.exemple.be/suivi/${c.suivi}`);
    // la cuisine fait ses gestes habituels, rien de plus
    const [bon] = await f.commandes.bons(r.ctx, r.e), [burger, eau] = bon!.lignes;
    await f.commandes.avancer(r.ctx, r.e, [burger!.id], "en-preparation");
    expect((await f.enLigne.suivi(c.suivi)).etape).toBe("en-preparation");
    expect(await sujets()).toEqual(["est acceptée", "est en préparation"]);
    await f.commandes.avancer(r.ctx, r.e, [eau!.id], "prete");
    expect((await f.enLigne.suivi(c.suivi)).etape).toBe("en-preparation"); // un plat prêt sur deux : pas encore prête
    expect(await sujets()).toHaveLength(2);                                 // et pas deux fois le même message
    await f.commandes.avancer(r.ctx, r.e, [burger!.id], "prete");
    expect((await f.enLigne.suivi(c.suivi)).etape).toBe("prete");
    expect(await sujets()).toEqual(["est acceptée", "est en préparation", "est prête"]);
    expect(courrier.dernier(client.email)!.corps).toContain("Vous pouvez venir la retirer : 3 rue des Halles, 1000 Bruxelles.");
    // la cuisine rappelle le bon puis le remet prêt : le client n'est pas prévenu une deuxième fois
    await f.commandes.avancer(r.ctx, r.e, [burger!.id], "envoyee");
    await f.commandes.avancer(r.ctx, r.e, [burger!.id], "prete");
    expect(await sujets()).toHaveLength(3);
    // le client vient la chercher
    await f.enLigne.remettre(r.ctx, r.e, bon!.commandeId);
    expect(await f.enLigne.suivi(c.suivi)).toMatchObject({ etape: "retiree", paiement: "paye", lignes: [{ nom: "Burger maison", quantite: 1, prix: 1400 }, { nom: "Eau pétillante", prix: 300 }] });
    expect(await sujets()).toEqual(["est acceptée", "est en préparation", "est prête", "a été retirée"]);
    expect(await f.commandes.bons(r.ctx, r.e)).toEqual([]);
    for (const m of courrier.envoyes.filter((x) => x.destinataire === client.email)) expect(m.corps).not.toMatch(/!|Feedy/);
  });

  it("en livraison, la commande « part » ; une commande pas encore en cuisine ne se remet pas", async () => {
    const r = await restaurant({ acceptation: "manuelle" }), client = camille();
    const c = await commander(r, { client, mode: "livraison", adresse: { rue: "8 rue du Midi", codePostal: "1050", ville: "Ixelles" } });
    await payer(c.suivi);
    const [vue] = await f.enLigne.commandes(r.ctx, r.e);
    expect((await refus(f.enLigne.remettre(r.ctx, r.e, vue!.id))).code).toBe("pas-en-cuisine");
    await f.enLigne.accepter(r.ctx, r.e, vue!.id);
    expect((await dernierMessage(client.email)).corps).toMatch(/Elle sera livrée (aujourd'hui|le .+) à \d\d:\d\d\./);
    await f.enLigne.remettre(r.ctx, r.e, vue!.id);
    expect((await f.enLigne.suivi(c.suivi)).etape).toBe("partie");
    const m = await dernierMessage(client.email);
    expect(m.sujet).toContain("est partie");
    expect(m.corps).toContain("Elle arrive à cette adresse : 8 rue du Midi, 1050 Ixelles.");
    expect((await f.enLigne.commandes(r.ctx, r.e))[0]).toMatchObject({ etape: "partie" });
  });
});

describe("séparation", () => {
  it("un lien ne montre que son restaurant, un lien de suivi que sa commande ; rien ne marche tant que l'app n'est pas activée", async () => {
    const a = await restaurant(), b = await restaurant();
    const c = await commander(a);
    await payer(c.suivi);
    expect(await f.enLigne.commandes(b.ctx, b.e)).toEqual([]);
    const id = (await f.enLigne.commandes(a.ctx, a.e))[0]!.id;
    expect((await refus(f.enLigne.refuser(b.ctx, b.e, id))).statut).toBe(404);
    expect((await refus(f.enLigne.remettre(b.ctx, b.e, id))).statut).toBe(404);
    expect((await refus(f.ecrans.retirer(b.ctx, b.e, id))).statut).toBe(404);
    expect((await refus(commander(b, { lignes: [{ platId: a.p.burger }] }))).statut).toBe(404); // le plat d'un autre restaurant
    expect((await refus(f.enLigne.boutique("inconnu"))).statut).toBe(404);
    expect((await refus(f.enLigne.suivi("inconnu"))).statut).toBe(404);
    expect((await refus(f.ecrans.ecran("inconnu"))).statut).toBe(404);
    // une commande de table n'est pas une commande en ligne
    const t = await f.plan.creerTable(a.ctx, a.e, { nom: "3" }), table = await f.plan.ouvrir(a.ctx, a.e, t.id, 2);
    expect((await refus(f.enLigne.accepter(a.ctx, a.e, table))).statut).toBe(404);
    expect((await refus(f.ecrans.retirer(a.ctx, a.e, table))).code).toBe("commande-a-table");
    await f.socle.apps.couper(a.ctx, a.e, "commande-en-ligne");
    expect((await refus(f.enLigne.boutique(a.lien))).code).toBe("app-coupee");
    expect((await refus(commander(a))).code).toBe("app-coupee");
    expect((await refus(f.enLigne.commandes(a.ctx, a.e))).code).toBe("app-coupee");
    await f.socle.apps.couper(a.ctx, a.e, "ecran-du-passe");
    expect((await refus(f.ecrans.passe(a.ctx, a.e))).code).toBe("app-coupee");
  });
});

describe("écran commande prête (A17)", () => {
  it("deux colonnes, des numéros ou des prénoms et rien d'autre ; une commande retirée disparaît (A17-F4, F5, R1)", async () => {
    const r = await restaurant();
    const { jeton } = await f.ecrans.pretes(r.ctx, r.e);
    const un = await commander(r), deux = await commander(r, { client: { ...camille(), nom: "Karim Benali" } });
    expect(await f.ecrans.ecran(jeton)).toMatchObject({ enPreparation: [], pretes: [] }); // pas payées : pas en cuisine, pas à l'écran
    await payer(un.suivi); await payer(deux.suivi);
    // une livraison et une table ne sont pas appelées à l'écran
    await payer((await commander(r, { mode: "livraison", adresse: { rue: "8 rue du Midi", codePostal: "1000" } })).suivi);
    const t = await f.plan.creerTable(r.ctx, r.e, { nom: "12" }), table = await f.plan.ouvrir(r.ctx, r.e, t.id, 2);
    await f.commandes.ajouter(r.ctx, r.e, table, { platId: r.p.salade });
    await f.commandes.envoyer(r.ctx, r.e, table);
    const ecran = await f.ecrans.ecran(jeton);
    expect(ecran).toEqual({ restaurant: { nom: "Le Comptoir des Halles", teinte: "sapin", logo: null, langue: expect.any(String) }, afficher: "numero", son: false,
      enPreparation: [{ affiche: String(un.numero) }, { affiche: String(deux.numero) }], pretes: [] });
    // la cuisine marque la première prête : elle change de colonne
    const bons = await f.commandes.bons(r.ctx, r.e), bon = bons.find((b) => b.numero === un.numero)!;
    await f.commandes.avancer(r.ctx, r.e, [bon.lignes[0]!.id], "prete");
    expect((await f.ecrans.ecran(jeton)).pretes).toEqual([]); // un plat sur deux
    await f.commandes.avancer(r.ctx, r.e, [bon.lignes[1]!.id], "prete");
    const apres = await f.ecrans.ecran(jeton);
    expect(apres.enPreparation).toEqual([{ affiche: String(deux.numero) }]);
    expect(apres.pretes).toEqual([{ affiche: String(un.numero), depuis: expect.any(Date) }]);
    // rien d'autre ne sort : ni plat, ni montant, ni nom entier, ni téléphone, ni e-mail
    expect(JSON.stringify(apres)).not.toMatch(/Burger|Eau|1400|Dupont|Benali|0470|exemple\.be/);
    // le restaurant préfère les prénoms
    expect((await refus(f.ecrans.reglerEcran(await membre(r, "serveur"), r.e, { afficher: "prenom" }))).statut).toBe(403);
    expect(await f.ecrans.reglerEcran(r.ctx, r.e, { afficher: "prenom", son: true })).toEqual({ afficher: "prenom", son: true });
    expect(await f.ecrans.ecran(jeton)).toMatchObject({ afficher: "prenom", son: true, enPreparation: [{ affiche: "Karim" }], pretes: [{ affiche: "Camille" }] });
    // l'équipe voit les mêmes colonnes avec de quoi marquer la commande retirée ; il faut le droit
    const equipe = await f.ecrans.pretes(r.ctx, r.e);
    expect(equipe.pretes).toMatchObject([{ id: bon.commandeId, numero: un.numero, affiche: "Camille" }]);
    expect(await refus(f.ecrans.retirer(await membre(r, "cuisine"), r.e, bon.commandeId))).toMatchObject({ statut: 403, detail: { droit: "ecran-commande-prete.retirer" } });
    await f.ecrans.retirer(r.ctx, r.e, bon.commandeId);
    expect(await f.ecrans.ecran(jeton)).toMatchObject({ enPreparation: [{ affiche: "Karim" }], pretes: [] });
    expect((await f.commandes.bons(r.ctx, r.e)).map((b) => b.numero)).not.toContain(un.numero);
    expect((await refus(f.ecrans.retirer(r.ctx, r.e, bon.commandeId))).statut).toBe(404); // déjà retirée
    // retirée à l'écran, le client en ligne est prévenu aussi
    await f.socle.evenements.traiter(5000);
    expect((await f.enLigne.suivi(un.suivi)).etape).toBe("retiree");
    expect((await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT etape_prevenue FROM commandes WHERE jeton_suivi = ${un.suivi}`))).rows[0]).toEqual({ etape_prevenue: "retiree" });
  });

  it("une commande marquée prête en cuisine s'affiche en moins d'une demi-seconde (A17-C1, F1)", async () => {
    const r = await restaurant(), autre = await restaurant();
    const { jeton } = await f.ecrans.pretes(r.ctx, r.e);
    const c = await commander(r);
    await payer(c.suivi);
    const [bon] = await f.commandes.bons(r.ctx, r.e);
    await f.socle.evenements.traiter(5000);
    // l'écran s'abonne comme le fait sa route : il n'apprend que « quelque chose a changé », puis relit ses colonnes
    const reveils: Message[] = [], ailleurs: Message[] = [];
    const fin = [f.flux.abonner(await f.ecrans.etablissementDe(jeton), (m) => { if (concerneLesCommandes(m.type)) reveils.push(m); }), f.flux.abonner(autre.e, (m) => ailleurs.push(m))];
    const arreter = await f.socle.evenements.demarrer();
    try {
      const debut = Date.now();
      await f.commandes.avancer(r.ctx, r.e, bon!.lignes.map((l) => l.id), "prete");
      while (!reveils.length && Date.now() - debut < 3000) await new Promise((ok) => setTimeout(ok, 5));
      const ecran = await f.ecrans.ecran(jeton);
      expect(Date.now() - debut).toBeLessThan(500);
      expect(ecran.pretes).toEqual([{ affiche: String(c.numero), depuis: expect.any(Date) }]);
      expect(ailleurs).toEqual([]);
    } finally { fin.forEach((x) => x()); await arreter(); }
  });
});

describe("écran du passe (A23)", () => {
  it("par table, tous postes confondus : ce qui est prêt, ce qui manque et à quel poste ; la salle est prévenue au dernier plat, en moins d'une demi-seconde (A23-R1, C1, F1 à F5)", async () => {
    const r = await restaurant();
    const t12 = await f.plan.creerTable(r.ctx, r.e, { nom: "12" }), t7 = await f.plan.creerTable(r.ctx, r.e, { nom: "7" });
    const c12 = await f.plan.ouvrir(r.ctx, r.e, t12.id, 2), c7 = await f.plan.ouvrir(r.ctx, r.e, t7.id, 2);
    const l12 = { burger: await f.commandes.ajouter(r.ctx, r.e, c12, { platId: r.p.burger }), salade: await f.commandes.ajouter(r.ctx, r.e, c12, { platId: r.p.salade }) };
    await f.commandes.envoyer(r.ctx, r.e, c12);
    const l7 = await f.commandes.ajouter(r.ctx, r.e, c7, { platId: r.p.salade });
    await f.commandes.envoyer(r.ctx, r.e, c7);
    const emporter = await commander(r);
    await payer(emporter.suivi);
    await f.socle.evenements.traiter(5000);
    const signaux: Message[] = [];
    const fin = f.flux.abonner(r.e, (m) => { if (m.type === "ecran-cuisine.bon.pret") signaux.push(m); });
    const arreter = await f.socle.evenements.demarrer();
    try {
      let passe = await f.ecrans.passe(r.ctx, r.e);
      expect(passe.map((d) => [d.table ?? d.client, d.pret, d.postesManquants])).toEqual([["12", false, ["chaud", "froid"]], ["7", false, ["froid"]], ["Camille", false, ["chaud", "bar"]]]);
      // le poste froid sort la salade de la 12 : la table n'est pas prête, il manque le burger, au chaud
      await f.commandes.avancer(r.ctx, r.e, [l12.salade], "prete");
      await f.commandes.avancer(r.ctx, r.e, [l12.burger], "en-preparation");
      await f.commandes.avancer(r.ctx, r.e, [l7], "prete");
      passe = await f.ecrans.passe(r.ctx, r.e);
      expect(passe[0]).toMatchObject({ table: "7", pret: true, rang: 1, manquants: [] });
      expect(passe[1]).toMatchObject({ table: "12", envoi: 1, canal: "table", pret: false, rang: null, prets: [{ nom: "Salade César", poste: "froid" }], manquants: [{ nom: "Burger maison", poste: "chaud", etat: "en-preparation" }], postesManquants: ["chaud"] });
      expect(passe[2]).toMatchObject({ canal: "emporter", client: "Camille", numero: emporter.numero, table: null, pret: false });
      const t0 = Date.now();
      while (!signaux.length && Date.now() - t0 < 1000) await new Promise((ok) => setTimeout(ok, 5));
      expect(signaux.map((m) => m.donnees.table)).toEqual(["7"]); // la 12 n'a pas été annoncée
      // le dernier plat de la 12 est prêt : la salle est prévenue
      const debut = Date.now();
      await f.commandes.avancer(r.ctx, r.e, [l12.burger], "prete");
      while (signaux.length < 2 && Date.now() - debut < 3000) await new Promise((ok) => setTimeout(ok, 5));
      expect(Date.now() - debut).toBeLessThan(500);
      expect(signaux[1]!.donnees).toMatchObject({ table: "12", tableId: t12.id, envoi: 1, commandeId: c12 });
      // ordre de départ : la 7, prête la première, part avant la 12
      passe = await f.ecrans.passe(r.ctx, r.e);
      expect(passe.map((d) => [d.table ?? d.client, d.rang])).toEqual([["7", 1], ["12", 2], ["Camille", null]]);
      // une table servie quitte le passe
      await f.commandes.servir(r.ctx, r.e, c7, [l7]);
      expect((await f.ecrans.passe(r.ctx, r.e)).map((d) => d.table ?? d.client)).toEqual(["12", "Camille"]);
      expect(await refus(f.ecrans.passe(await membre(r, "comptable"), r.e))).toMatchObject({ statut: 403, detail: { droit: "ecran-du-passe.voir" } });
    } finally { fin(); await arreter(); }
  });
});

describe("par HTTP", () => {
  it("le client commande, paie et suit sa commande sans compte ; l'équipe la traite ; les écrans et leurs flux répondent", async () => {
    const { Test } = await import("@nestjs/testing");
    const request = (await import("supertest")).default;
    await import("reflect-metadata");
    const app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication();
    await app.listen(0);
    const url = await app.getUrl();
    try {
      const r = await restaurant({ acceptation: "manuelle" }), http = () => request(app.getHttpServer());
      const boutique = await http().get(`/c/${r.lien}`);
      expect(boutique.status).toBe(200);
      expect(boutique.body).toMatchObject({ restaurant: { nom: "Le Comptoir des Halles" }, commande: { ouverte: true, retrait: true, livraison: true } });
      expect(boutique.body.creneaux.retrait[0]).toMatchObject({ complet: false });
      expect((await http().get("/c/inconnu")).status).toBe(404);
      expect((await http().post(`/c/${r.lien}/commandes`).send({ mode: "retrait", lignes: [], client: camille() })).body).toMatchObject({ code: "panier-vide" });
      const c = await http().post(`/c/${r.lien}/commandes`).send({ mode: "retrait", lignes: [{ platId: r.p.burger, quantite: 2 }], client: camille(), pour: boutique.body.creneaux.retrait[0] });
      expect(c.status).toBe(201);
      expect(c.body).toMatchObject({ total: 2800, frais: 0, aPayer: 2800, paiement: { prestataire: "simule" } });
      const suivi = `/suivi/${c.body.suivi}`;
      expect((await http().post(`${suivi}/paiement/simuler`).send({ resultat: "reussi" })).status).toBe(204);
      expect((await http().post(`${suivi}/paiement/confirmer`)).body).toEqual({ statut: "reussi", etape: "en-attente" });
      // l'équipe
      const { jeton } = await f.socle.auth.connecter((await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT email FROM utilisateurs WHERE id = ${r.utilisateurId}::uuid`))).rows[0]!.email as string, "un-mot-de-passe-long");
      const moi = { Authorization: `Bearer ${jeton}`, "X-Feedy-Compte": r.compteId }, equipe = `/etablissements/${r.e}`;
      expect((await http().get(`${equipe}/commande-en-ligne/commandes`)).status).toBe(401);
      expect((await http().get(`${equipe}/commande-en-ligne`).set(moi)).body).toMatchObject({ lien: r.lien, pause: { enPause: false }, reglages: { acceptation: "manuelle" } });
      const liste = await http().get(`${equipe}/commande-en-ligne/commandes`).set(moi);
      expect(liste.body).toMatchObject([{ numero: c.body.numero, etape: "en-attente", total: 2800 }]);
      expect((await http().post(`${equipe}/commande-en-ligne/commandes/${liste.body[0].id}/accepter`).set(moi)).status).toBe(204);
      expect((await http().get(suivi)).body).toMatchObject({ etape: "acceptee", numero: c.body.numero, paiement: "paye", lignes: [{ nom: "Burger maison", quantite: 2, prix: 2800 }] });
      expect((await http().put(`${equipe}/commande-en-ligne/reglages`).set(moi).send({ parCreneau: 0 })).body).toMatchObject({ code: "reglages-invalides" });
      expect((await http().post(`${equipe}/commande-en-ligne/pause`).set(moi).send({ minutes: 20 })).body).toMatchObject({ enPause: true });
      expect((await http().delete(`${equipe}/commande-en-ligne/pause`).set(moi)).body).toEqual({ enPause: false, jusqua: null });
      // l'écran commande prête et le passe
      const pretes = await http().get(`${equipe}/commandes-pretes`).set(moi);
      expect(pretes.body).toMatchObject({ reglages: { afficher: "numero", son: false }, enPreparation: [{ id: liste.body[0].id, affiche: String(c.body.numero) }], pretes: [] });
      expect((await http().get(`/pretes/${pretes.body.jeton}`)).body).toMatchObject({ restaurant: { nom: "Le Comptoir des Halles" }, enPreparation: [{ affiche: String(c.body.numero) }], pretes: [] });
      expect((await http().get("/pretes/inconnu")).status).toBe(404);
      expect((await http().put(`${equipe}/commandes-pretes/reglages`).set(moi).send({ afficher: "prenom" })).body).toEqual({ afficher: "prenom", son: false });
      expect((await http().get(`${equipe}/passe`).set(moi)).body).toMatchObject([{ canal: "emporter", client: "Camille", pret: false, postesManquants: ["chaud"], manquants: [{ nom: "Burger maison", quantite: 2 }] }]);
      expect((await http().post(`${equipe}/commandes-pretes/${liste.body[0].id}/retirer`).set(moi)).status).toBe(204);
      expect((await http().get(suivi)).body.etape).toBe("retiree");
      expect((await http().get(`/pretes/${pretes.body.jeton}`)).body).toMatchObject({ enPreparation: [], pretes: [] });
      // les flux publics : la première ligne dit que la connexion est ouverte
      for (const chemin of [`/c/${r.lien}/flux`, `${suivi}/flux`, `/pretes/${pretes.body.jeton}/flux`]) {
        const coupe = new AbortController();
        try {
          const flux = await fetch(`${url}${chemin}`, { signal: coupe.signal });
          expect(flux.headers.get("content-type")).toContain("text/event-stream");
          const lecteur = flux.body!.getReader();
          let recu = "";
          while (!recu.includes('"type":"connecte"')) recu += new TextDecoder().decode((await lecteur.read()).value);
        } finally { coupe.abort(); }
      }
    } finally { await app.close(); }
  });
});
