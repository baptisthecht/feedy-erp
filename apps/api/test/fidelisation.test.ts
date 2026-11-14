import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dateLocale } from "../src/apps/fidelisation/campagnes.calcul.js";
import { identifiantPublic } from "../src/apps/accueil/outils.js";
import { reservations } from "../src/apps/accueil/schema.js";
import { additionDe } from "../src/apps/salle/outils.js";
import { PrestataireSimule } from "../src/apps/salle/prestataire.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
const courrier = new TransportMemoire();
const prestataire = new PrestataireSimule();
const JOUR = 86_400_000;
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
beforeAll(() => { f = creerFeedy(URL_APP, { transport: courrier, prestataire, urlPublic: "https://clients.exemple.be" }); });
afterAll(() => f.socle.base.fermer());

/** Un restaurant neuf avec les quatre apps, une carte, et de quoi ouvrir des additions. */
async function restaurant() {
  const email = `fidel${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "La Table de Léo", etablissement: { nom: "La Table de Léo", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["fidelite", "campagnes", "soirees", "evenements", "addition", "plan-de-salle", "reservations"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  const plat = await f.carte.creerPlat(ctx, e, { nom: "Blanquette de veau", prixSurPlace: 1700 }), vin = await f.carte.creerPlat(ctx, e, { nom: "Côtes-du-rhône", prixSurPlace: 650, familleTva: "alcool" });
  const lieu = { compteId: r.compteId, etablissementId: e, pays: "BE" };
  const tableResa = (await f.plan.creerTable(ctx, e, { nom: "Resa" })).id;
  const pc = <T>(fn: Parameters<typeof f.socle.base.pourCompte<T>>[1]) => f.socle.base.pourCompte(r.compteId, fn);
  const jeton = await pc((tx) => identifiantPublic(tx, lieu));
  /** Une fiche client, avec ses accords canal par canal. */
  const client = (o: { nom?: string; email?: string | null; telephone?: string | null; accords?: { email?: boolean; sms?: boolean } } = {}) => pc(async (tx) => {
    const x = await f.accueil.clients.retrouverDans(tx, lieu, { nom: o.nom ?? "Léa Martin", email: o.email === undefined ? `cl${++n}-${Date.now()}@exemple.be` : o.email, telephone: o.telephone });
    if (o.accords?.email !== undefined) await f.accueil.clients.consentirDans(tx, r.compteId, x!.id, "email", o.accords.email, "test");
    if (o.accords?.sms !== undefined) await f.accueil.clients.consentirDans(tx, r.compteId, x!.id, "sms", o.accords.sms, "test");
    return x!.id;
  });
  const telephone = () => `0475${String(100000 + ++n)}`;
  /** Une addition ouverte : 2 blanquettes (34,00 €), plus un vin (6,50 €) si demandé, avec le vin offert et 10 % de remise si demandé (total 30,60 €). */
  const addition = async (o: { vin?: boolean } = {}) => {
    const t = await f.plan.creerTable(ctx, e, { nom: `T${++n}` });
    const c = await f.plan.ouvrir(ctx, e, t.id, 2);
    await f.commandes.ajouter(ctx, e, c, { platId: plat, quantite: 2 });
    if (o.vin) await f.commandes.ajouter(ctx, e, c, { platId: vin });
    await f.commandes.envoyer(ctx, e, c);
    if (o.vin) {
      const l = (await pc((tx) => tx.execute(sql`SELECT id FROM commande_lignes WHERE commande_id = ${c}::uuid AND nom = 'Côtes-du-rhône'`))).rows[0] as { id: string };
      await f.addition.offrir(ctx, e, c, l.id, "Geste du chef");
      await f.addition.remise(ctx, e, c, { sorte: "pourcent", valeur: 10, raison: "Client fidèle" });
    }
    return c;
  };
  const lire = (c: string) => pc(async (tx) => (await additionDe(tx, c)).addition);
  const sql_ = (q: ReturnType<typeof sql>) => pc((tx) => tx.execute(q)).then((x) => x.rows as Record<string, unknown>[]);
  return { ...r, email, ctx, e, plat, vin, tableResa, jeton, lieu, pc, client, telephone, addition, lire, sql_ };
}
type R = Awaited<ReturnType<typeof restaurant>>;
async function traiter() { for (;;) { const t = await f.socle.evenements.traiter(); expect(t.echecs).toBe(0); if (!t.traites) return; } }
async function courriers(adresse: string) { await f.socle.messagerie.envoyer(1000); return courrier.envoyes.filter((m) => m.destinataire === adresse); }
const lienDe = (corps: string, chemin: string) => corps.match(new RegExp(`/${chemin}/([\\w-]+)`))?.[1]!;
async function regler(r: R, c: string, montant: number, pourboire = 0) { await f.addition.encaisser(r.ctx, r.e, c, { montant, pourboire }); await traiter(); }

describe("fidélité : gagner des points (A15-F1, F5, F6, R2)", () => {
  it("donne des points sur ce qui est payé : ni les plats offerts, ni la remise, ni le pourboire", async () => {
    const r = await restaurant();
    const tel = r.telephone(), fiche = await r.client({ email: null, telephone: tel });
    const c = await r.addition({ vin: true }); // 34,00 + 6,50 offert, moins 10 % = 30,60 €
    expect((await r.lire(c)).total).toBe(3060);
    expect(await f.fidelite.rattacher(r.ctx, r.e, c, { telephone: tel })).toEqual({ ficheId: fiche, gagnes: 0 });
    await regler(r, c, 3060, 500);
    const carte = await f.fidelite.carte(r.ctx, r.e, { telephone: tel });
    expect(carte).toMatchObject({ ficheId: fiche, mode: "points", solde: 30 });
    expect(carte.historique).toHaveLength(1);
    // un événement rejoué ne donne rien de plus
    expect(await r.pc((tx) => f.fidelite.crediterDans(tx, r.compteId, c))).toBeNull();
    expect((await f.fidelite.carte(r.ctx, r.e, { telephone: tel })).solde).toBe(30);
  });
  it("retrouve le client par son e-mail, et donne les points après coup si on rattache une addition déjà réglée", async () => {
    const r = await restaurant();
    const c = await r.addition();
    await regler(r, c, 3400);
    const rat = await f.fidelite.rattacher(r.ctx, r.e, c, { email: "Lea.Martin@Exemple.be", nom: "Léa Martin" });
    expect(rat.gagnes).toBe(34);
    expect((await f.fidelite.carte(r.ctx, r.e, { email: "lea.martin@exemple.be" })).solde).toBe(34);
    expect((await refus(f.fidelite.rattacher(r.ctx, r.e, c, { email: "autre@exemple.be" }))).code).toBe("deja-credite");
    expect((await refus(f.fidelite.rattacher(r.ctx, r.e, await r.addition(), {}))).code).toBe("coordonnees-manquantes");
    expect((await refus(f.fidelite.carte(r.ctx, r.e, { email: "inconnu@exemple.be" }))).code).toBe("introuvable");
  });
  it("donne aussi les points au client d'une réservation, sans rien faire en caisse", async () => {
    const r = await restaurant();
    const fiche = await r.client({ email: `resa${++n}@exemple.be` }), c = await r.addition();
    await r.pc((tx) => tx.insert(reservations).values({ compteId: r.compteId, etablissementId: r.e, clientId: fiche, nom: "Léa", couverts: 2, debut: new Date(), fin: new Date(Date.now() + 7_200_000), origine: "equipe", etat: "arrivee", commandeId: c, tableId: r.tableResa }));
    await regler(r, c, 3400);
    expect((await f.fidelite.carte(r.ctx, r.e, { ficheId: fiche })).solde).toBe(34);
  });
  it("n'écrit rien pour une addition sans client", async () => {
    const r = await restaurant();
    await regler(r, await r.addition(), 3400);
    expect(await r.sql_(sql`SELECT 1 FROM fid_mouvements`)).toHaveLength(0);
  });
  it("suit la règle réglée par le restaurant : des tampons par visite, avec un minimum", async () => {
    const r = await restaurant();
    const tel = r.telephone();
    await f.fidelite.regler(r.ctx, r.e, { mode: "tampons", tamponsParVisite: 1 });
    const c1 = await r.addition();
    await f.fidelite.rattacher(r.ctx, r.e, c1, { telephone: tel, nom: "Léa" });
    await regler(r, c1, 3400);
    expect((await f.fidelite.carte(r.ctx, r.e, { telephone: tel })).solde).toBe(1);
    await f.fidelite.regler(r.ctx, r.e, { visiteMinimum: 10000 });
    const c2 = await r.addition();
    await f.fidelite.rattacher(r.ctx, r.e, c2, { telephone: tel });
    await regler(r, c2, 3400);
    expect((await f.fidelite.carte(r.ctx, r.e, { telephone: tel })).solde).toBe(1);
    expect((await refus(f.fidelite.regler(r.ctx, r.e, { pointsParEuro: 0 }))).code).toBe("pointsParEuro-invalide");
    expect((await f.fidelite.reglages(r.ctx, r.e)).mode).toBe("tampons");
  });
  it("fait périmer les points après la durée de validité du restaurant", async () => {
    const r = await restaurant();
    const tel = r.telephone();
    await f.fidelite.regler(r.ctx, r.e, { validiteMois: 6 });
    const c = await r.addition();
    await f.fidelite.rattacher(r.ctx, r.e, c, { telephone: tel, nom: "Léa" });
    await regler(r, c, 3400);
    const carte = await f.fidelite.carte(r.ctx, r.e, { telephone: tel });
    expect(carte).toMatchObject({ solde: 34, periment: { points: 34 } });
    expect(Math.abs(carte.periment!.le.getTime() - (Date.now() + 182 * JOUR))).toBeLessThan(3 * JOUR);
    // un ancien gain de 50 points, vieux de huit mois, a déjà péri : il ne compte plus
    await r.sql_(sql`INSERT INTO fid_mouvements (compte_id, etablissement_id, fiche_id, sorte, points, cree_le) VALUES (${r.compteId}::uuid, ${r.e}::uuid, ${carte.ficheId}::uuid, 'gain', 50, now() - interval '8 months')`);
    expect((await f.fidelite.carte(r.ctx, r.e, { telephone: tel })).solde).toBe(34);
    await f.fidelite.regler(r.ctx, r.e, { validiteMois: null });
    expect((await f.fidelite.carte(r.ctx, r.e, { telephone: tel })).solde).toBe(84);
  });
});

describe("fidélité : les récompenses (A15-F2, R3)", () => {
  /** Un client qui a payé une addition de 34,00 € : 34 points. */
  async function clientAvecPoints(r: R) {
    const tel = r.telephone(), c = await r.addition();
    await f.fidelite.rattacher(r.ctx, r.e, c, { telephone: tel, nom: "Léa" });
    await regler(r, c, 3400);
    return (await f.fidelite.carte(r.ctx, r.e, { telephone: tel })).ficheId;
  }
  it("utilise une récompense : points retirés, réduction sur l'addition avec sa raison, trace gardée", async () => {
    const r = await restaurant();
    const fiche = await clientAvecPoints(r);
    const rec = await f.fidelite.creerRecompense(r.ctx, r.e, { nom: "5 € de réduction", cout: 10, sorte: "montant", valeur: 500 });
    const c = await r.addition();
    const x = await f.fidelite.utiliserRecompense(r.ctx, r.e, c, { ficheId: fiche, recompenseId: rec });
    expect(x).toMatchObject({ remise: 500, reste: 2900, soldeRestant: 24 });
    expect((await r.lire(c)).total).toBe(2900);
    expect((await r.sql_(sql`SELECT raison, valeur FROM commande_remises WHERE commande_id = ${c}::uuid`))[0]).toEqual({ raison: "Récompense fidélité : 5 € de réduction", valeur: 500 });
    const trace = await f.fidelite.utilisations(r.ctx, r.e, { commandeId: c });
    expect(trace).toHaveLength(1);
    expect(trace[0]).toMatchObject({ nom: "5 € de réduction", cout: 10, remise: 500, commandeId: c, ficheId: fiche });
    expect((await f.fidelite.carte(r.ctx, r.e, { ficheId: fiche })).solde).toBe(24);
  });
  it("refuse sans assez de points, sur une addition réglée, ou une récompense qui couvrirait tout", async () => {
    const r = await restaurant();
    const fiche = await clientAvecPoints(r);
    const chere = await f.fidelite.creerRecompense(r.ctx, r.e, { nom: "Un repas", cout: 100, sorte: "pourcent", valeur: 100 });
    const petite = await f.fidelite.creerRecompense(r.ctx, r.e, { nom: "Un café", cout: 5, sorte: "montant", valeur: 300 });
    const c = await r.addition();
    expect((await refus(f.fidelite.utiliserRecompense(r.ctx, r.e, c, { ficheId: fiche, recompenseId: chere }))).code).toBe("solde-insuffisant");
    const totale = await f.fidelite.creerRecompense(r.ctx, r.e, { nom: "Tout offert", cout: 5, sorte: "pourcent", valeur: 100 });
    expect((await refus(f.fidelite.utiliserRecompense(r.ctx, r.e, c, { ficheId: fiche, recompenseId: totale }))).code).toBe("recompense-impossible");
    await regler(r, c, 3400);
    expect((await refus(f.fidelite.utiliserRecompense(r.ctx, r.e, c, { ficheId: fiche, recompenseId: petite }))).code).toBe("addition-reglee");
    await f.fidelite.retirerRecompense(r.ctx, r.e, petite);
    expect((await f.fidelite.recompenses(r.ctx, r.e)).map((x) => x.nom).sort()).toEqual(["Tout offert", "Un repas"]);
    expect((await refus(f.fidelite.creerRecompense(r.ctx, r.e, { nom: "", cout: 5, sorte: "montant", valeur: 100 }))).code).toBe("nom-manquant");
  });
  it("ne dépense pas deux fois les mêmes points quand deux serveurs agissent en même temps", async () => {
    const r = await restaurant();
    const fiche = await clientAvecPoints(r);
    const rec = await f.fidelite.creerRecompense(r.ctx, r.e, { nom: "Un dessert offert", cout: 30, sorte: "montant", valeur: 800 });
    const [a, b] = [await r.addition(), await r.addition()];
    const res = await Promise.allSettled([f.fidelite.utiliserRecompense(r.ctx, r.e, a, { ficheId: fiche, recompenseId: rec }), f.fidelite.utiliserRecompense(r.ctx, r.e, b, { ficheId: fiche, recompenseId: rec })]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(((res.find((x) => x.status === "rejected") as PromiseRejectedResult).reason as Refus).code).toBe("solde-insuffisant");
    expect((await f.fidelite.carte(r.ctx, r.e, { ficheId: fiche })).solde).toBe(4); // 34 - 30, une seule fois
  });
  it("garde le registre des points en ajout seul", async () => {
    const r = await restaurant();
    await clientAvecPoints(r);
    expect(await r.pc((tx) => tx.execute(sql`UPDATE fid_mouvements SET points = 1000`)).then(() => "accepté", codePg)).toBe("42501");
    expect(await r.pc((tx) => tx.execute(sql`DELETE FROM fid_mouvements`)).then(() => "accepté", codePg)).toBe("42501");
    expect(await r.pc((tx) => tx.execute(sql`DELETE FROM fid_utilisations`)).then(() => "accepté", codePg)).toBe("42501");
  });
  it("donne au client son solde par un lien reçu à l'adresse de sa fiche, sans dire si l'adresse est connue (A15-F8)", async () => {
    const r = await restaurant();
    const adresse = `fid-lien${++n}@exemple.be`, tel = r.telephone();
    await r.client({ email: adresse, telephone: tel, nom: "Léa Martin" });
    const c = await r.addition();
    await f.fidelite.rattacher(r.ctx, r.e, c, { email: adresse });
    await regler(r, c, 3400);
    const inconnu = `inconnu${++n}@exemple.be`;
    expect(await f.fidelite.demanderLien(r.jeton, { telephone: tel })).toEqual({ envoye: true });
    expect(await f.fidelite.demanderLien(r.jeton, { email: inconnu })).toEqual({ envoye: true });
    const mails = await courriers(adresse);
    expect(mails).toHaveLength(1);
    expect(await courriers(inconnu)).toHaveLength(0);
    const lien = lienDe(mails.at(-1)!.corps, "fidelite");
    const page = await f.fidelite.carteParLien(lien);
    expect(page).toMatchObject({ prenom: "Léa", mode: "points", solde: 34, restaurant: { nom: "La Table de Léo" } });
    expect(page.historique).toHaveLength(1);
    expect((await refus(f.fidelite.carteParLien("faux-lien"))).code).toBe("introuvable");
    await r.sql_(sql`UPDATE fid_acces SET expire_le = now() - interval '1 minute'`);
    expect((await refus(f.fidelite.carteParLien(lien))).code).toBe("introuvable");
  });
});

describe("cartes cadeaux (A15-R1, A15-C1)", () => {
  it("se dépense en plusieurs fois, et le solde restant est juste au centime", async () => {
    const r = await restaurant();
    const carte = await f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 5000, acheteurNom: "Paul", acheteurEmail: `paul${++n}@exemple.be`, destinataireNom: "Marie", destinataireEmail: `marie${n}@exemple.be`, message: "Bon anniversaire" });
    expect(carte.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const c1 = await r.addition();
    expect(await f.fidelite.utiliserCarte(r.ctx, r.e, c1, { code: carte.code.toLowerCase(), montant: 1234 })).toEqual({ utilise: 1234, soldeRestant: 3766, reste: 2166, reglee: false });
    expect((await f.fidelite.detailCarte(r.ctx, r.e, carte.id)).solde).toBe(3766);
    expect(await f.fidelite.utiliserCarte(r.ctx, r.e, c1, { code: carte.code })).toEqual({ utilise: 2166, soldeRestant: 1600, reste: 0, reglee: true });
    expect((await r.sql_(sql`SELECT moyen, montant FROM paiements WHERE commande_id = ${c1}::uuid ORDER BY montant`)).map((p) => [p.moyen, p.montant])).toEqual([["carte-cadeau", 1234], ["carte-cadeau", 2166]]);
    const c2 = await r.addition();
    expect(await f.fidelite.utiliserCarte(r.ctx, r.e, c2, { code: carte.code })).toMatchObject({ utilise: 1600, soldeRestant: 0, reste: 1800 });
    expect((await refus(f.fidelite.utiliserCarte(r.ctx, r.e, c2, { code: carte.code }))).code).toBe("carte-vide");
    const d = await f.fidelite.detailCarte(r.ctx, r.e, carte.id);
    expect(d.mouvements.map((m) => [m.sorte, m.montant])).toEqual([["achat", 5000], ["utilisation", -1234], ["utilisation", -2166], ["utilisation", -1600]]);
  });
  it("se suit à part des ventes : vendu, dépensé, encore dû, expiré", async () => {
    const r = await restaurant();
    const a = await f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 5000 }), b = await f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 3000 }), vieille = await f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 2000 });
    await f.fidelite.utiliserCarte(r.ctx, r.e, await r.addition(), { code: a.code, montant: 1500 });
    await r.sql_(sql`UPDATE fid_cartes SET expire_le = now() - interval '1 day' WHERE id = ${vieille.id}::uuid`);
    expect(await f.fidelite.suivi(r.ctx, r.e)).toEqual({ vendues: 10000, nombreVendues: 3, utilisees: 1500, annulees: 0, encours: 3500 + 3000, expirees: 2000 });
    await f.fidelite.annulerCarte(r.ctx, r.e, b.id, "Vendue par erreur");
    expect(await f.fidelite.suivi(r.ctx, r.e)).toMatchObject({ annulees: 3000, encours: 3500 });
    expect((await refus(f.fidelite.annulerCarte(r.ctx, r.e, b.id, "encore"))).code).toBe("deja-annulee");
    expect((await f.fidelite.cartes(r.ctx, r.e)).map((c) => [c.valeur, c.solde, c.etat]).sort()).toEqual([[2000, 2000, "expiree"], [3000, 0, "annulee"], [5000, 3500, "active"]]);
    expect(await f.fidelite.suivi(r.ctx, r.e, { du: new Date(Date.now() + JOUR) })).toMatchObject({ vendues: 0, utilisees: 0 });
  });
  it("refuse une carte inconnue, annulée, expirée, un montant au-dessus du solde, une addition réglée, sans toucher au solde", async () => {
    const r = await restaurant();
    const carte = await f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 5000 });
    const c = await r.addition();
    expect((await refus(f.fidelite.utiliserCarte(r.ctx, r.e, c, { code: "AAAA-AAAA-AAAA" }))).code).toBe("introuvable");
    expect((await refus(f.fidelite.utiliserCarte(r.ctx, r.e, c, { code: carte.code, montant: 5001 }))).code).toBe("solde-insuffisant");
    expect((await refus(f.fidelite.utiliserCarte(r.ctx, r.e, c, { code: carte.code, montant: 0 }))).code).toBe("montant-invalide");
    await regler(r, c, 3400);
    expect((await refus(f.fidelite.utiliserCarte(r.ctx, r.e, c, { code: carte.code }))).code).toBe("addition-reglee");
    await r.sql_(sql`UPDATE fid_cartes SET expire_le = now() - interval '1 second' WHERE id = ${carte.id}::uuid`);
    expect((await refus(f.fidelite.utiliserCarte(r.ctx, r.e, await r.addition(), { code: carte.code }))).code).toBe("carte-expiree");
    expect((await f.fidelite.detailCarte(r.ctx, r.e, carte.id)).solde).toBe(5000);
    const autre = await f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 1000 });
    await f.fidelite.annulerCarte(r.ctx, r.e, autre.id, "Perdue");
    expect((await refus(f.fidelite.utiliserCarte(r.ctx, r.e, await r.addition(), { code: autre.code }))).code).toBe("carte-annulee");
    expect((await refus(f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 100 }))).code).toBe("valeur-invalide");
  });
  it("ne rend jamais un solde négatif, même quand deux additions la demandent en même temps", async () => {
    const r = await restaurant();
    const carte = await f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 5000 });
    const [a, b] = [await r.addition(), await r.addition()];
    const res = await Promise.allSettled([f.fidelite.utiliserCarte(r.ctx, r.e, a, { code: carte.code, montant: 3000 }), f.fidelite.utiliserCarte(r.ctx, r.e, b, { code: carte.code, montant: 3000 })]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(((res.find((x) => x.status === "rejected") as PromiseRejectedResult).reason as Refus).code).toBe("solde-insuffisant");
    expect((await f.fidelite.detailCarte(r.ctx, r.e, carte.id)).solde).toBe(2000);
    // et la base le refuse d'elle-même, si un service se trompait
    expect(await r.pc((tx) => tx.execute(sql`INSERT INTO fid_cartes_mouvements (compte_id, etablissement_id, carte_id, sorte, montant) VALUES (${r.compteId}::uuid, ${r.e}::uuid, ${carte.id}::uuid, 'utilisation', -2001)`)).then(() => "accepté", codePg)).toBe("23514");
  });
  it("garde les mouvements en ajout seul", async () => {
    const r = await restaurant();
    await f.fidelite.vendreCarte(r.ctx, r.e, { valeur: 5000 });
    expect(await r.pc((tx) => tx.execute(sql`UPDATE fid_cartes_mouvements SET montant = 1`)).then(() => "accepté", codePg)).toBe("42501");
    expect(await r.pc((tx) => tx.execute(sql`DELETE FROM fid_cartes_mouvements`)).then(() => "accepté", codePg)).toBe("42501");
  });
  it("s'achète en ligne : payée avant d'exister, code envoyé à l'acheteur et au destinataire, activée une seule fois (A15-F7)", async () => {
    const r = await restaurant();
    const acheteur = `acheteur${++n}@exemple.be`, destinataire = `dest${n}@exemple.be`;
    const achat = await f.fidelite.acheterEnLigne(r.jeton, { valeur: 7500, acheteurNom: "Paul Durand", acheteurEmail: acheteur, destinataireNom: "Marie", destinataireEmail: destinataire, message: "Pour vous deux" });
    expect(achat).toMatchObject({ montant: 7500, prestataire: "simule" });
    expect(await f.fidelite.confirmerAchat(r.jeton, achat.achatId)).toEqual({ statut: "en-cours" });
    expect((await refus(f.fidelite.utiliserCarte(r.ctx, r.e, await r.addition(), { code: "AAAA-AAAA-AAAA" }))).code).toBe("introuvable");
    expect(await f.fidelite.cartes(r.ctx, r.e)).toHaveLength(0); // pas payée : pas encore une carte
    prestataire.decider(achat.secret.replace("secret_", ""), "reussi");
    const ok = await f.fidelite.confirmerAchat(r.jeton, achat.achatId);
    expect(ok).toMatchObject({ statut: "reussi", valeur: 7500 });
    expect(await f.fidelite.confirmerAchat(r.jeton, achat.achatId)).toMatchObject({ statut: "reussi", code: ok.code });
    expect((await r.sql_(sql`SELECT count(*)::int AS n FROM fid_cartes_mouvements`))[0]!.n).toBe(1);
    expect((await courriers(acheteur)).filter((m) => m.corps.includes(ok.code!))).toHaveLength(1);
    const cadeau = (await courriers(destinataire)).find((m) => m.corps.includes(ok.code!));
    expect(cadeau?.corps).toContain("Pour vous deux");
    expect(cadeau?.expediteur).toBe("La Table de Léo");
    expect(await f.fidelite.soldeParCode(r.jeton, ok.code!.toLowerCase())).toMatchObject({ valeur: 7500, solde: 7500, expiree: false, restaurant: "La Table de Léo" });
    expect((await refus(f.fidelite.soldeParCode(r.jeton, "AAAA-AAAA-AAAA"))).code).toBe("introuvable");
    // un paiement refusé n'active rien
    const rate = await f.fidelite.acheterEnLigne(r.jeton, { valeur: 2000, acheteurEmail: acheteur });
    prestataire.decider(rate.secret.replace("secret_", ""), "echoue");
    expect(await f.fidelite.confirmerAchat(r.jeton, rate.achatId)).toEqual({ statut: "echoue" });
    expect(await f.fidelite.cartes(r.ctx, r.e)).toHaveLength(1);
    expect((await refus(f.fidelite.acheterEnLigne(r.jeton, { valeur: 2000 }))).code).toBe("email-manquant");
  });
});

describe("campagnes : consentement et désinscription (A34-R1, R2, F7)", () => {
  it("n'écrit qu'aux clients qui ont accepté le canal, avec le lien de désinscription dans chaque message", async () => {
    const r = await restaurant();
    const oui = `oui${++n}@exemple.be`, non = `non${n}@exemple.be`, jamais = `jamais${n}@exemple.be`, sansMail = r.telephone();
    await r.client({ email: oui, accords: { email: true } }); await r.client({ email: non, accords: { email: false } }); await r.client({ email: jamais });
    await r.client({ email: null, telephone: sansMail, accords: { sms: true } });
    const id = await f.campagnes.creer(r.ctx, r.e, { nom: "Nouvelle carte", canal: "email", groupe: "tous", sujet: "La nouvelle carte de {restaurant}", corps: "Venez la découvrir, {prenom}." });
    expect(await f.campagnes.estimer(r.ctx, r.e, { campagneId: id })).toMatchObject({ destinataires: 1, candidats: 1, sms: null });
    expect(await f.campagnes.envoyer(r.ctx, r.e, id)).toMatchObject({ envoyes: 1, sansAccord: 0 });
    await f.socle.messagerie.envoyer(1000);
    for (const a of [non, jamais]) expect(courrier.envoyes.filter((m) => m.destinataire === a)).toHaveLength(0);
    const m = courrier.dernier(oui)!;
    expect(m).toMatchObject({ canal: "email", expediteur: "La Table de Léo", sujet: "La nouvelle carte de La Table de Léo" });
    expect(m.corps).toContain("Bonjour Léa,");
    expect(m.corps).toMatch(/https:\/\/clients\.exemple\.be\/desinscription\/[\w-]+/);
    expect((await f.campagnes.liste(r.ctx, r.e))[0]).toMatchObject({ etat: "envoyee", envoyes: 1 });
    expect((await refus(f.campagnes.envoyer(r.ctx, r.e, id))).code).toBe("etat-invalide");
  });
  it("cesse tout envoi dès la désinscription, y compris pour une campagne déjà programmée", async () => {
    const r = await restaurant();
    const a = `a${++n}@exemple.be`, b = `b${n}@exemple.be`;
    const fa = await r.client({ email: a, accords: { email: true } }); await r.client({ email: b, accords: { email: true } });
    await f.campagnes.regler(r.ctx, r.e, { frequenceMax: 20 });
    const premiere = await f.campagnes.creer(r.ctx, r.e, { nom: "Première", canal: "email", groupe: "tous", sujet: "Bonjour", corps: "Un premier message." });
    await f.campagnes.envoyer(r.ctx, r.e, premiere);
    const lien = lienDe((await courriers(a)).at(-1)!.corps, "desinscription");
    expect(await f.campagnes.pageDesinscription(lien)).toEqual({ restaurant: "La Table de Léo", canal: "email", dejaFait: false });
    const programmee = await f.campagnes.creer(r.ctx, r.e, { nom: "Programmée", canal: "email", groupe: "tous", sujet: "Encore", corps: "Un second message." });
    const quand = new Date(Date.now() + 3_600_000);
    await f.campagnes.programmer(r.ctx, r.e, programmee, quand);
    expect(await f.campagnes.desinscrire(lien)).toEqual({ desinscrit: true, restaurant: "La Table de Léo", canal: "email" });
    expect(await f.campagnes.desinscrire(lien)).toMatchObject({ desinscrit: true }); // on peut cliquer deux fois
    expect((await f.accueil.clients.fiche(r.ctx, r.e, fa)).consentements.email).toMatchObject({ accord: false, source: "desinscription" });
    expect(await f.campagnes.pageDesinscription(lien)).toMatchObject({ dejaFait: true });
    // tout de suite : une nouvelle campagne n'a plus ce client, et celle qui était programmée ne part pas vers lui
    const avant = (await courriers(a)).length;
    const nouvelle = await f.campagnes.creer(r.ctx, r.e, { nom: "Nouvelle", canal: "email", groupe: "tous", sujet: "Hop", corps: "Encore un message." });
    expect(await f.campagnes.envoyer(r.ctx, r.e, nouvelle)).toMatchObject({ envoyes: 1 });
    expect(await f.campagnes.tour(new Date(quand.getTime() + 60_000))).toEqual({ campagnes: 1, messages: 1 });
    expect((await courriers(a)).length).toBe(avant);
    expect((await courriers(b)).length).toBe(3);
    expect((await f.campagnes.resultats(r.ctx, r.e, premiere)).desinscrits).toBe(1);
    expect((await refus(f.campagnes.desinscrire("faux-lien"))).code).toBe("introuvable");
  });
  it("écrit les SMS avec canal « sms » et le lien dans le texte, aux seuls clients qui ont accepté les SMS", async () => {
    const r = await restaurant();
    const t1 = r.telephone(), t2 = r.telephone();
    await r.client({ email: null, telephone: t1, accords: { sms: true } }); await r.client({ email: null, telephone: t2, accords: { sms: false } });
    await r.client({ email: `mailseul${++n}@exemple.be`, accords: { email: true } });
    const id = await f.campagnes.creer(r.ctx, r.e, { nom: "SMS", canal: "sms", groupe: "tous", corps: "Votre table vous attend, {prenom}." });
    const est = await f.campagnes.estimer(r.ctx, r.e, { campagneId: id });
    expect(est.destinataires).toBe(1);
    expect(est.sms).toMatchObject({ prixParSegment: 8, exemple: true });
    expect(est.sms!.segments).toBeGreaterThanOrEqual(1);
    expect(est.sms!.cout).toBe(est.sms!.segments * 8);
    await f.campagnes.envoyer(r.ctx, r.e, id);
    await f.socle.messagerie.envoyer(1000);
    const tel = (await r.sql_(sql`SELECT telephone FROM client_fiches WHERE telephone IS NOT NULL AND email IS NULL ORDER BY cree_le`)).map((x) => x.telephone as string);
    const sms = courrier.envoyes.filter((m) => m.canal === "sms" && tel.includes(m.destinataire));
    expect(sms).toHaveLength(1);
    expect(sms[0]!.corps).toMatch(/desinscription\/[\w-]+/);
    expect(sms[0]!.destinataire).toBe(tel[0]);
  });
});

describe("campagnes : groupes, fréquence, envoi automatique, résultat", () => {
  async function fiche(r: R, nom: string, visites: { il_y_a: number }[] = [], accord = true) {
    const email = `${nom.toLowerCase()}${++n}-${Date.now()}@exemple.be`, id = await r.client({ nom, email, accords: { email: accord } });
    for (const v of visites) await r.pc((tx) => tx.insert(reservations).values({ compteId: r.compteId, etablissementId: r.e, clientId: id, nom, couverts: 2, debut: new Date(Date.now() - v.il_y_a * JOUR), fin: new Date(Date.now() - v.il_y_a * JOUR + 7_200_000), origine: "equipe", etat: "arrivee", tableId: r.tableResa }));
    return { id, email };
  }
  const qui = async (adresses: string[]) => { await f.socle.messagerie.envoyer(1000); return adresses.filter((a) => courrier.envoyes.some((m) => m.destinataire === a)).sort(); };
  it("calcule les groupes : habitués, perdus de vue, anniversaire, tous les consentants (A34-F2)", async () => {
    const r = await restaurant();
    await f.campagnes.regler(r.ctx, r.e, { frequenceMax: 50 });
    const h = await fiche(r, "Hugo", [{ il_y_a: 5 }, { il_y_a: 40 }, { il_y_a: 90 }]), et = await fiche(r, "Etienne"), p = await fiche(r, "Paul", [{ il_y_a: 120 }]);
    const q = await fiche(r, "Quentin", [{ il_y_a: 10 }]), z = await fiche(r, "Zoe"), sans = await fiche(r, "Sans", [{ il_y_a: 300 }], false);
    await f.accueil.clients.modifier(r.ctx, r.e, et.id, { etiquettes: ["habitué"] });
    const aujourdhui = dateLocale(new Date(), "Europe/Brussels");
    await f.campagnes.definirAnniversaire(r.ctx, r.e, z.id, { mois: aujourdhui.mois, jour: aujourdhui.jour });
    await f.campagnes.definirAnniversaire(r.ctx, r.e, q.id, { mois: aujourdhui.mois === 1 ? 2 : 1, jour: 15 });
    const tous = [h, et, p, q, z, sans].map((x) => x.email);
    const envoyer = async (groupe: "habitues" | "perdus" | "anniversaire" | "tous") => { const id = await f.campagnes.creer(r.ctx, r.e, { nom: groupe, canal: "email", groupe, sujet: "Bonjour", corps: `Message ${groupe}.` }); await f.campagnes.envoyer(r.ctx, r.e, id); };
    const lus = async (groupe: string) => { await f.socle.messagerie.envoyer(1000); return tous.filter((a) => courrier.envoyes.some((m) => m.destinataire === a && m.corps.includes(`Message ${groupe}.`))).sort(); };
    await envoyer("habitues"); expect(await lus("habitues")).toEqual([h.email, et.email].sort());
    await envoyer("perdus"); expect(await lus("perdus")).toEqual([p.email]);
    await envoyer("anniversaire"); expect(await lus("anniversaire")).toEqual([z.email]);
    await envoyer("tous"); expect(await lus("tous")).toEqual([h, et, p, q, z].map((x) => x.email).sort());
    expect((await refus(f.campagnes.definirAnniversaire(r.ctx, r.e, z.id, { mois: 2, jour: 30 }))).code).toBe("date-invalide");
  });
  it("limite le nombre de messages par client sur la période réglée (réglage du restaurant)", async () => {
    const r = await restaurant();
    const c = await fiche(r, "Clara");
    await f.campagnes.regler(r.ctx, r.e, { frequenceMax: 1, frequenceJours: 30, expediteurNom: "Chez Léo", adresseReponse: "Bonjour@latable.be" });
    const a = await f.campagnes.creer(r.ctx, r.e, { nom: "A", canal: "email", groupe: "tous", sujet: "Un", corps: "Premier message." });
    const b = await f.campagnes.creer(r.ctx, r.e, { nom: "B", canal: "email", groupe: "tous", sujet: "Deux", corps: "Deuxième message." });
    expect(await f.campagnes.envoyer(r.ctx, r.e, a)).toMatchObject({ envoyes: 1 });
    expect(await f.campagnes.estimer(r.ctx, r.e, { campagneId: b })).toMatchObject({ destinataires: 0, frequenceAtteinte: 1 });
    expect(await f.campagnes.envoyer(r.ctx, r.e, b)).toMatchObject({ envoyes: 0, frequenceAtteinte: 1 });
    const m = (await courriers(c.email))[0]!;
    expect(m.expediteur).toBe("Chez Léo");
    expect(m.corps).toContain("bonjour@latable.be");
    expect((await refus(f.campagnes.regler(r.ctx, r.e, { frequenceMax: 0 }))).code).toBe("frequenceMax-invalide");
  });
  it("envoie seule une campagne d'anniversaire aux clients concernés et consentants, une seule fois, pas avant son heure (A34-C1)", async () => {
    const r = await restaurant();
    const maintenant = new Date(`${new Date().toISOString().slice(0, 10)}T11:00:00Z`), jourJ = dateLocale(maintenant, "Europe/Brussels");
    const concerne = await fiche(r, "Anna"), sansAccord = await fiche(r, "Bea", [], false), autreJour = await fiche(r, "Carl");
    for (const x of [concerne, sansAccord]) await f.campagnes.definirAnniversaire(r.ctx, r.e, x.id, { mois: jourJ.mois, jour: jourJ.jour });
    await f.campagnes.definirAnniversaire(r.ctx, r.e, autreJour.id, { mois: jourJ.mois === 12 ? 1 : jourJ.mois + 1, jour: 3 });
    const id = await f.campagnes.creer(r.ctx, r.e, { nom: "Joyeux anniversaire", canal: "email", groupe: "anniversaire", sujet: "Joyeux anniversaire", corps: "Joyeux anniversaire, {prenom}.", automatique: true, heure: 10 });
    expect((await refus(f.campagnes.envoyer(r.ctx, r.e, id))).code).toBe("campagne-automatique");
    expect((await refus(f.campagnes.creer(r.ctx, r.e, { nom: "x", canal: "email", groupe: "tous", sujet: "x", corps: "x", automatique: true }))).code).toBe("automatique-impossible");
    expect(await f.campagnes.tour(maintenant)).toEqual({ campagnes: 0, messages: 0 }); // pas activée
    await f.campagnes.activer(r.ctx, r.e, id);
    expect(await f.campagnes.tour(new Date(`${maintenant.toISOString().slice(0, 10)}T05:00:00Z`))).toEqual({ campagnes: 0, messages: 0 }); // 6 h ou 7 h à Bruxelles : avant l'heure
    expect(await f.campagnes.tour(maintenant)).toEqual({ campagnes: 1, messages: 1 });
    expect(await qui([concerne.email, sansAccord.email, autreJour.email])).toEqual([concerne.email]);
    expect(await f.campagnes.tour(new Date(maintenant.getTime() + 3_600_000))).toEqual({ campagnes: 0, messages: 0 }); // une seule fois
    await f.campagnes.mettreEnPause(r.ctx, r.e, id);
    expect((await f.campagnes.liste(r.ctx, r.e))[0]).toMatchObject({ etat: "en-pause", automatique: true, envoyes: 1 });
  });
  it("envoie une campagne programmée à son heure, une seule fois", async () => {
    const r = await restaurant();
    const c = await fiche(r, "Dora");
    const id = await f.campagnes.creer(r.ctx, r.e, { nom: "Programmée", canal: "email", groupe: "tous", sujet: "Bonjour", corps: "Message programmé." });
    expect((await refus(f.campagnes.programmer(r.ctx, r.e, id, new Date(Date.now() - 1000)))).code).toBe("date-passee");
    const quand = new Date(Date.now() + 3_600_000);
    await f.campagnes.programmer(r.ctx, r.e, id, quand);
    expect(await f.campagnes.tour(new Date(quand.getTime() - 60_000))).toEqual({ campagnes: 0, messages: 0 });
    expect(await f.campagnes.tour(new Date(quand.getTime() + 60_000))).toEqual({ campagnes: 1, messages: 1 });
    expect(await f.campagnes.tour(new Date(quand.getTime() + 120_000))).toEqual({ campagnes: 0, messages: 0 });
    expect(await qui([c.email])).toEqual([c.email]);
    expect((await refus(f.campagnes.programmer(r.ctx, r.e, id, new Date(Date.now() + 9e6)))).code).toBe("etat-invalide");
  });
  it("mesure le résultat en réservations et en chiffre d'affaires obtenus après le message (A34-R3)", async () => {
    const r = await restaurant();
    const venu = await fiche(r, "Eva"), annule = await fiche(r, "Fred"), tard = await fiche(r, "Gina"), silencieux = await fiche(r, "Hana");
    const id = await f.campagnes.creer(r.ctx, r.e, { nom: "Retrouvailles", canal: "email", groupe: "tous", sujet: "Bonjour", corps: "Revenez nous voir." });
    await f.campagnes.envoyer(r.ctx, r.e, id);
    const resa = (clientId: string, o: { etat?: "en-attente" | "arrivee" | "annulee"; creeLe?: Date; depense?: number; couverts?: number } = {}) => r.pc((tx) => tx.insert(reservations).values({ compteId: r.compteId, etablissementId: r.e, clientId, nom: "x", couverts: o.couverts ?? 2, debut: new Date(Date.now() + 2 * JOUR), fin: new Date(Date.now() + 2 * JOUR + 7_200_000), origine: "en-ligne", tableId: r.tableResa, etat: o.etat ?? "en-attente", depense: o.depense ?? null, ...(o.creeLe && { creeLe: o.creeLe }) }));
    await resa(venu.id, { etat: "arrivee", depense: 8000, couverts: 4 });
    await resa(venu.id, { etat: "en-attente", couverts: 2 });
    await resa(annule.id, { etat: "annulee" });
    await resa(tard.id, { creeLe: new Date(Date.now() + 10 * JOUR) });
    await resa(tard.id, { creeLe: new Date(Date.now() - 10 * JOUR) });
    const res = await f.campagnes.resultats(r.ctx, r.e, id);
    expect(res).toMatchObject({ destinataires: 4, messages: 4, ouvertures: null, reservations: 2, reservationsVenues: 1, couverts: 6, chiffreAffaires: 8000, desinscrits: 0 });
    expect(silencieux.id).toBeTruthy();
  });
  it("garde des modèles de message, les siens et ceux de départ (A34-F5)", async () => {
    const r = await restaurant();
    const m = await f.campagnes.modeles(r.ctx, r.e);
    expect(m.depart.map((x) => x.cle)).toEqual(["anniversaire", "perdus-de-vue", "habitues", "nouvelle-carte"]);
    const id = await f.campagnes.creerModele(r.ctx, r.e, { nom: "Menu de Noël", canal: "email", sujet: "Noël", corps: "Notre menu de Noël est arrivé." });
    expect((await f.campagnes.modeles(r.ctx, r.e)).enregistres.map((x) => x.nom)).toEqual(["Menu de Noël"]);
    await f.campagnes.supprimerModele(r.ctx, r.e, id);
    expect((await f.campagnes.modeles(r.ctx, r.e)).enregistres).toHaveLength(0);
    expect((await refus(f.campagnes.creer(r.ctx, r.e, { nom: "x", canal: "sms", groupe: "tous", corps: "a".repeat(301) }))).code).toBe("sms-trop-long");
    expect((await refus(f.campagnes.creer(r.ctx, r.e, { nom: "x", canal: "email", groupe: "tous", corps: "Texte" }))).code).toBe("sujet-manquant");
  });
});

describe("soirées à thème (A18)", () => {
  const options = [{ nom: "Accord mets et vins", supplement: 3500 }, { nom: "Menu végétarien", supplement: 0 }];
  async function soiree(r: R, o: { places?: number; prix?: number; regle?: "remboursable" | "non-remboursable"; publier?: boolean } = {}) {
    const s = await f.soirees.creer(r.ctx, r.e, { titre: "Saint-Valentin", description: "Un dîner pour deux", debut: new Date(Date.now() + 30 * JOUR), menu: "Velouté, filet de bœuf, fondant au chocolat", prix: o.prix ?? 6500, places: o.places ?? 10, finVentes: new Date(Date.now() + 28 * JOUR), options, regle: o.regle ?? "remboursable" });
    if (o.publier !== false) await f.soirees.publier(r.ctx, r.e, s.id);
    return s;
  }
  type Res = { jeton: string; montant: number; places: number; secret?: string; code?: string };
  const demander = (jeton: string, nom: string, places = 1, extra: Partial<Parameters<typeof f.soirees.reserver>[1]> = {}) =>
    f.soirees.reserver(jeton, { nom, email: `${nom.toLowerCase().replace(/\W/g, "")}${++n}@exemple.be`, places, ...extra }) as Promise<Res>;
  async function acheter(jeton: string, nom: string, places = 1, extra = {}) {
    const x = await demander(jeton, nom, places, extra);
    if (x.secret) prestataire.decider(x.secret.replace("secret_", ""), "reussi");
    return { ...x, vue: await f.soirees.confirmer(x.jeton) };
  }
  const vendues = async (r: R, id: string) => Number((await r.sql_(sql`SELECT places_vendues FROM soir_soirees WHERE id = ${id}::uuid`))[0]!.places_vendues);

  it("crée une soirée, ne la montre qu'une fois publiée, et annonce la règle et les places restantes (A18-F1, F2, F5)", async () => {
    const r = await restaurant();
    const s = await soiree(r, { publier: false });
    expect((await refus(f.soirees.page(s.jeton))).code).toBe("introuvable");
    await f.soirees.publier(r.ctx, r.e, s.id);
    expect((await refus(f.soirees.publier(r.ctx, r.e, s.id))).code).toBe("etat-invalide");
    const page = await f.soirees.page(s.jeton);
    expect(page).toMatchObject({ titre: "Saint-Valentin", prix: 6500, placesRestantes: 10, complet: false, venteOuverte: true, regle: "remboursable", restaurant: { nom: "La Table de Léo" } });
    expect(page.regleAnnoncee).toContain("remboursé jusqu'au");
    expect(page.menu).toContain("filet de bœuf");
    expect((await f.soirees.liste(r.ctx, r.e))[0]).toMatchObject({ places: 10, placesRestantes: 10, adresse: `https://clients.exemple.be/soirees/${s.jeton}` });
    expect((await refus(f.soirees.creer(r.ctx, r.e, { titre: "x", debut: new Date(Date.now() - 1000), menu: "x", prix: 100, places: 5 }))).code).toBe("date-passee");
    expect((await refus(f.soirees.creer(r.ctx, r.e, { titre: "x", debut: new Date(Date.now() + JOUR), menu: "x", prix: 100, places: 0 }))).code).toBe("places-invalides");
    expect((await refus(f.soirees.creer(r.ctx, r.e, { titre: "x", debut: new Date(Date.now() + JOUR), menu: "x", prix: 100, places: 5, finVentes: new Date(Date.now() + 2 * JOUR) }))).code).toBe("fin-ventes-invalide");
  });
  it("ne vend jamais plus de places que prévu, même à la dernière place demandée par deux personnes en même temps (A18-R1, C1)", async () => {
    const r = await restaurant();
    const s = await soiree(r, { places: 5 });
    await acheter(s.jeton, "Alice", 4);
    expect(await vendues(r, s.id)).toBe(4);
    const res = await Promise.allSettled([demander(s.jeton, "Bob"), demander(s.jeton, "Carole")]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(((res.find((x) => x.status === "rejected") as PromiseRejectedResult).reason as Refus).code).toBe("complet");
    expect(await vendues(r, s.id)).toBe(5);
    expect((await f.soirees.page(s.jeton))).toMatchObject({ placesRestantes: 0, complet: true, venteOuverte: false });
    expect((await refus(demander(s.jeton, "Denis"))).message).toContain("complète");
  });
  it("tient la limite avec vingt demandes en même temps pour huit places, et la base refuse tout dépassement", async () => {
    const r = await restaurant();
    const s = await soiree(r, { places: 8 });
    const res = await Promise.allSettled(Array.from({ length: 20 }, (_, i) => demander(s.jeton, `Client${i}`)));
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(8);
    for (const x of res.filter((y): y is PromiseRejectedResult => y.status === "rejected")) expect((x.reason as Refus).code).toBe("complet");
    expect(await vendues(r, s.id)).toBe(8);
    expect(await r.pc((tx) => tx.execute(sql`UPDATE soir_soirees SET places_vendues = places + 1 WHERE id = ${s.id}::uuid`)).then(() => "accepté", codePg)).toBe("23514");
    expect((await refus(demander(s.jeton, "Trop tard", 2))).code).toBe("complet");
  });
  it("dit combien de places il reste quand on en demande trop", async () => {
    const r = await restaurant();
    const s = await soiree(r, { places: 3 });
    await acheter(s.jeton, "Alice", 2);
    expect(await refus(demander(s.jeton, "Bob", 2))).toMatchObject({ code: "complet", message: expect.stringContaining("1 place"), detail: { placesRestantes: 1 } });
    expect((await refus(demander(s.jeton, "Bob", 11))).code).toBe("places-invalides");
    expect((await refus(f.soirees.reserver(s.jeton, { nom: "Bob", places: 1 }))).code).toBe("email-manquant");
  });
  it("fait payer avant de confirmer : le code n'existe qu'une fois payé, et part par e-mail (A18-F3, F7)", async () => {
    const r = await restaurant();
    const s = await soiree(r);
    const adresse = `eve${++n}@exemple.be`;
    const x = await f.soirees.reserver(s.jeton, { nom: "Ève Dupont", email: adresse, places: 2, choix: [{ nom: "Accord mets et vins", quantite: 2 }, { nom: "Menu végétarien", quantite: 1 }] }) as Res;
    expect(x).toMatchObject({ montant: 20000, places: 2, prestataire: "simule" });
    expect(x.code).toBeUndefined();
    expect(await f.soirees.confirmer(x.jeton)).toEqual({ statut: "en-cours" });
    expect((await f.soirees.billet(x.jeton)).code).toBeNull();
    await f.soirees.simuler(x.jeton, "reussi"); // le bouton « Mode démonstration » de la page du billet
    const ok = await f.soirees.confirmer(x.jeton);
    expect(ok).toMatchObject({ statut: "reussi", nom: "Ève Dupont", places: 2, montant: 20000, etat: "paye" });
    expect(ok).toHaveProperty("code", expect.stringMatching(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/));
    expect(await f.soirees.confirmer(x.jeton)).toMatchObject({ statut: "reussi", code: (ok as { code: string }).code });
    const mails = await courriers(adresse);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.corps).toContain((ok as { code: string }).code);
    expect(mails[0]!.corps).toContain("remboursé jusqu'au");
    expect(mails[0]!.expediteur).toBe("La Table de Léo");
    expect(await vendues(r, s.id)).toBe(2);
    const p = await f.soirees.participants(r.ctx, r.e, s.id);
    expect(p).toMatchObject({ attendus: 2, arrives: 0, options: [{ nom: "Accord mets et vins", quantite: 2 }, { nom: "Menu végétarien", quantite: 1 }] });
    expect(p.participants[0]).toMatchObject({ nom: "Ève Dupont", places: 2, etat: "paye" });
    expect((await refus(f.soirees.reserver(s.jeton, { nom: "x", email: adresse, places: 1, choix: [{ nom: "Caviar", quantite: 1 }] }))).code).toBe("option-inconnue");
    expect(await vendues(r, s.id)).toBe(2); // une demande refusée ne retient rien
  });
  it("rend les places quand le paiement est refusé ou que la retenue d'un quart d'heure est dépassée", async () => {
    const r = await restaurant();
    const s = await soiree(r, { places: 3 });
    const a = await demander(s.jeton, "Alice", 2);
    expect(await vendues(r, s.id)).toBe(2);
    prestataire.decider(a.secret!.replace("secret_", ""), "echoue");
    expect(await f.soirees.confirmer(a.jeton)).toEqual({ statut: "echoue" });
    expect(await vendues(r, s.id)).toBe(0);
    const b = await demander(s.jeton, "Bob", 3);
    await r.sql_(sql`UPDATE soir_billets SET retenu_jusqu_au = now() - interval '1 minute' WHERE soiree_id = ${s.id}::uuid AND etat = 'a-payer'`);
    expect((await f.soirees.page(s.jeton)).placesRestantes).toBe(3);
    // Bob paie après le délai, les places sont encore libres : son billet est confirmé
    prestataire.decider(b.secret!.replace("secret_", ""), "reussi");
    expect(await f.soirees.confirmer(b.jeton)).toMatchObject({ statut: "reussi", etat: "paye" });
    expect(await vendues(r, s.id)).toBe(3);
    // Carole, elle, paie trop tard : d'autres ont pris les places, elle est à rembourser
    const s2 = await soiree(r, { places: 1 });
    const c = await demander(s2.jeton, "Carole");
    await r.sql_(sql`UPDATE soir_billets SET retenu_jusqu_au = now() - interval '1 minute' WHERE soiree_id = ${s2.id}::uuid AND etat = 'a-payer'`);
    await acheter(s2.jeton, "Denis");
    prestataire.decider(c.secret!.replace("secret_", ""), "reussi");
    expect(await f.soirees.confirmer(c.jeton)).toMatchObject({ statut: "reussi", complet: true, aRembourser: 6500 });
    expect(await vendues(r, s2.id)).toBe(1);
    expect((await f.soirees.participants(r.ctx, r.e, s2.id)).aRembourser).toMatchObject([{ montant: 6500 }]);
  });
  it("valide un billet une seule fois, même présenté deux fois en même temps (A18-F7)", async () => {
    const r = await restaurant();
    const s = await soiree(r);
    const b = await acheter(s.jeton, "Alice", 2), code = (b.vue as { code: string }).code;
    const inconnu = await refus(f.soirees.valider(r.ctx, r.e, "ZZZZ-ZZZZ"));
    expect(inconnu.code).toBe("introuvable");
    const nonPaye = await demander(s.jeton, "Bob");
    expect((await refus(f.soirees.valider(r.ctx, r.e, (await r.sql_(sql`SELECT code FROM soir_billets WHERE etat = 'a-payer'`))[0]!.code as string))).code).toBe("billet-non-paye");
    expect(nonPaye.jeton).toBeTruthy();
    const res = await Promise.allSettled([f.soirees.valider(r.ctx, r.e, code.toLowerCase()), f.soirees.valider(r.ctx, r.e, code)]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(((res.find((x) => x.status === "rejected") as PromiseRejectedResult).reason as Refus).code).toBe("deja-valide");
    expect((await refus(f.soirees.valider(r.ctx, r.e, code))).message).toContain("déjà été validé");
    const p = await f.soirees.participants(r.ctx, r.e, s.id);
    expect(p).toMatchObject({ attendus: 0, arrives: 2 });
    expect((await refus(f.soirees.annulerBillet(b.jeton))).code).toBe("billet-utilise");
  });
  it("applique la règle annoncée quand le client annule : remboursé avant la date limite, pas après, jamais si non remboursable (A18-F8)", async () => {
    const r = await restaurant();
    const s = await soiree(r, { places: 10 });
    const avant = await acheter(s.jeton, "Alice", 2), apres = await acheter(s.jeton, "Bob", 1);
    expect(await vendues(r, s.id)).toBe(3);
    expect(await f.soirees.annulerBillet(avant.jeton)).toMatchObject({ rembourse: 13000 });
    expect(await vendues(r, s.id)).toBe(1);
    expect((await refus(f.soirees.annulerBillet(avant.jeton))).code).toBe("deja-annule");
    await r.sql_(sql`UPDATE soir_soirees SET limite_annulation = now() - interval '1 day' WHERE id = ${s.id}::uuid`);
    expect(await f.soirees.annulerBillet(apres.jeton)).toMatchObject({ rembourse: 0 });
    expect(await vendues(r, s.id)).toBe(0); // la place revient à la vente, même sans remboursement
    expect((await courriers((await r.sql_(sql`SELECT email FROM soir_billets WHERE nom = 'Bob'`))[0]!.email as string)).at(-1)!.corps).toContain("pas remboursé");
    const ferme = await soiree(r, { regle: "non-remboursable" });
    expect((await f.soirees.page(ferme.jeton)).regleAnnoncee).toBe("Les places ne sont pas remboursables.");
    const c = await acheter(ferme.jeton, "Carole");
    expect(await f.soirees.annulerBillet(c.jeton)).toMatchObject({ rembourse: 0 });
    expect((await f.soirees.participants(r.ctx, r.e, s.id)).aRembourser).toHaveLength(1);
  });
  it("annule la soirée avec remboursement de tous, ou la reporte en gardant les billets, et prévient chacun (A18-F8)", async () => {
    const r = await restaurant();
    const s = await soiree(r), t = await soiree(r);
    const a = await acheter(s.jeton, "Alice", 2), b = await acheter(s.jeton, "Bob");
    const enCours = await demander(s.jeton, "Carole");
    expect((await refus(f.soirees.annuler(r.ctx, r.e, s.id, " "))).code).toBe("raison-manquante");
    expect(await f.soirees.annuler(r.ctx, r.e, s.id, "Le chef est malade")).toEqual({ billets: 3, aRembourser: 19500 });
    expect(await vendues(r, s.id)).toBe(0);
    const mail = (await courriers((await r.sql_(sql`SELECT email FROM soir_billets WHERE nom = 'Alice'`))[0]!.email as string)).at(-1)!;
    expect(mail.sujet).toContain("annulée");
    expect(mail.corps).toContain("Le chef est malade");
    expect(mail.corps).toContain("130,00");
    expect((await f.soirees.page(s.jeton)).venteOuverte).toBe(false);
    expect((await refus(demander(s.jeton, "Denis"))).code).toBe("soiree-annulee");
    expect((await refus(f.soirees.annuler(r.ctx, r.e, s.id, "encore"))).code).toBe("soiree-annulee");
    expect(await f.soirees.confirmer(enCours.jeton)).toEqual({ statut: "echoue" });
    // un report garde les billets, avec le même code, et le restaurant peut rembourser qui le demande
    const e = await acheter(t.jeton, "Éric"), nouvelle = new Date(Date.now() + 60 * JOUR);
    expect(await f.soirees.reporter(r.ctx, r.e, t.id, nouvelle)).toEqual({ prevenus: 1 });
    expect(Math.abs(new Date((await f.soirees.page(t.jeton) as { debut: Date }).debut).getTime() - nouvelle.getTime())).toBeLessThan(1000);
    const prevenu = (await courriers((await r.sql_(sql`SELECT email FROM soir_billets WHERE nom = 'Éric'`))[0]!.email as string)).at(-1)!;
    expect(prevenu.corps).toContain((e.vue as { code: string }).code);
    expect(prevenu.corps).toContain("rembourserons");
    expect(a.jeton).toBeTruthy(); expect(b.jeton).toBeTruthy();
    const bil = (await f.soirees.participants(r.ctx, r.e, t.id)).participants[0]!;
    expect(await f.soirees.rembourserBillet(r.ctx, r.e, bil.billetId, "Date qui ne convient pas")).toEqual({ aRembourser: 6500 });
    expect(await vendues(r, t.id)).toBe(0);
    expect((await refus(f.soirees.rembourserBillet(r.ctx, r.e, bil.billetId, "encore"))).code).toBe("billet-non-remboursable");
    expect((await refus(f.soirees.reporter(r.ctx, r.e, t.id, new Date(Date.now() - 1000)))).code).toBe("date-passee");
  });
  it("ferme la vente après la date limite, et ne prend un accord de communication que s'il est donné (A18-F2)", async () => {
    const r = await restaurant();
    const s = await soiree(r);
    const tel = r.telephone();
    await demander(s.jeton, "Alice", 1, { telephone: tel });
    await demander(s.jeton, "Bob", 1, { telephone: r.telephone(), accords: { email: true } });
    const consent = async (nom: string) => (await r.sql_(sql`SELECT f.nom, (SELECT k.accord FROM client_consentements k WHERE k.fiche_id = f.id AND k.canal = 'email' ORDER BY k.id DESC LIMIT 1) AS accord, (SELECT k.source FROM client_consentements k WHERE k.fiche_id = f.id AND k.canal = 'email' ORDER BY k.id DESC LIMIT 1) AS source FROM client_fiches f WHERE f.nom = ${nom}`))[0]!;
    expect(await consent("Alice")).toMatchObject({ accord: null });
    expect(await consent("Bob")).toMatchObject({ accord: true, source: "soiree" });
    await r.sql_(sql`UPDATE soir_soirees SET fin_ventes = now() - interval '1 hour' WHERE id = ${s.id}::uuid`);
    expect((await refus(demander(s.jeton, "Carole"))).code).toBe("ventes-closes");
    expect((await f.soirees.page(s.jeton))).toMatchObject({ venteOuverte: false });
  });
  it("ne baisse pas les places sous celles déjà vendues, et fige le prix après la première vente", async () => {
    const r = await restaurant();
    const s = await soiree(r, { places: 10 });
    await acheter(s.jeton, "Alice", 4);
    expect((await refus(f.soirees.modifier(r.ctx, r.e, s.id, { places: 3 }))).code).toBe("places-vendues");
    expect((await refus(f.soirees.modifier(r.ctx, r.e, s.id, { prix: 100 }))).code).toBe("prix-fige");
    await f.soirees.modifier(r.ctx, r.e, s.id, { places: 4, titre: "Saint-Valentin 2027" });
    expect((await refus(demander(s.jeton, "Bob"))).code).toBe("complet");
    expect((await f.soirees.liste(r.ctx, r.e))[0]).toMatchObject({ titre: "Saint-Valentin 2027", placesRestantes: 0 });
  });
  it("accepte une soirée gratuite sans paiement : le billet est tout de suite valable", async () => {
    const r = await restaurant();
    const s = await soiree(r, { prix: 0 });
    const x = await demander(s.jeton, "Alice");
    expect(x).toMatchObject({ montant: 0 });
    expect(x.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(await vendues(r, s.id)).toBe(1);
  });
});

describe("événements : groupes, privatisations, traiteur (A35)", () => {
  const demandeDe = (o: Partial<Parameters<typeof f.evenementsPrives.creer>[2]> = {}) => ({ sorte: "groupe" as const, nom: "Cabinet Janssens", email: `cabinet${++n}@exemple.be`, date: new Date(Date.now() + 40 * JOUR).toISOString().slice(0, 10), convives: 12, message: "Repas de fin d'année", ...o });
  async function devisEnvoye(r: R, d = demandeDe(), lignes?: Parameters<typeof f.evenementsPrives.faireDevis>[3]) {
    const id = await f.evenementsPrives.creer(r.ctx, r.e, d);
    const dv = await f.evenementsPrives.faireDevis(r.ctx, r.e, id, lignes ?? [{ platId: r.plat, quantite: 12 }, { libelle: "Location de la salle", quantite: 1, prixUnitaire: 20000, taux: 210 }]);
    await f.evenementsPrives.envoyerDevis(r.ctx, r.e, dv.id);
    const mail = (await courriers(d.email!)).filter((m) => m.sujet.startsWith("Votre devis")).at(-1)!;
    return { id, devis: dv, jeton: lienDe(mail.corps, "devis"), mail, email: d.email! };
  }
  it("reçoit une demande par le site, crée la fiche client sans accord de communication, et accuse réception (A35-F1, F5)", async () => {
    const r = await restaurant();
    const d = demandeDe({ sorte: "privatisation" }), eve = d.email!;
    expect(await f.evenementsPrives.demander(r.jeton, d)).toEqual({ recu: true });
    const [x] = await f.evenementsPrives.liste(r.ctx, r.e);
    expect(x).toMatchObject({ sorte: "privatisation", etat: "demande", nom: "Cabinet Janssens", convives: 12, origine: "en-ligne" });
    expect((await courriers(eve))[0]!.corps).toContain("Nous avons bien reçu votre demande");
    const fiche = await r.sql_(sql`SELECT f.id, (SELECT count(*)::int FROM client_consentements k WHERE k.fiche_id = f.id) AS accords FROM client_fiches f WHERE f.email = ${eve}`);
    expect(fiche).toMatchObject([{ accords: 0 }]);
    expect((await refus(f.evenementsPrives.demander(r.jeton, demandeDe({ email: null, telephone: null })))).code).toBe("coordonnees-manquantes");
    expect((await refus(f.evenementsPrives.demander(r.jeton, demandeDe({ date: "2020-01-01" })))).code).toBe("date-passee");
    expect((await refus(f.evenementsPrives.demander(r.jeton, demandeDe({ date: "demain" })))).code).toBe("date-invalide");
    expect((await refus(f.evenementsPrives.demander(r.jeton, demandeDe({ convives: 0 })))).code).toBe("convives-invalides");
    expect((await refus(f.evenementsPrives.demander("inconnu", demandeDe()))).code).toBe("introuvable");
  });
  it("fait un devis de plats de la carte et de lignes libres, avec la TVA par taux (A35-F2, F6)", async () => {
    const r = await restaurant();
    const id = await f.evenementsPrives.creer(r.ctx, r.e, demandeDe());
    const dv = await f.evenementsPrives.faireDevis(r.ctx, r.e, id, [{ platId: r.plat, quantite: 12 }, { platId: r.vin, quantite: 12 }, { libelle: "Location de la salle", quantite: 1, prixUnitaire: 20000, taux: 210 }, { libelle: "Remise de groupe", quantite: 1, prixUnitaire: -2000, taux: 120 }]);
    expect(dv).toMatchObject({ version: 1, totalTtc: 12 * 1700 + 12 * 650 + 20000 - 2000, acompte: Math.round((12 * 1700 + 12 * 650 + 18000) * 0.3) });
    expect(dv.tva.map((t) => [t.taux, t.ttc])).toEqual([[120, 12 * 1700 - 2000], [210, 12 * 650 + 20000]]);
    for (const t of dv.tva) expect(t.ht + t.tva).toBe(t.ttc);
    const d = await f.evenementsPrives.detail(r.ctx, r.e, id);
    expect(d.devis[0]!.lignes.map((l) => l.libelle)).toEqual(["Blanquette de veau", "Côtes-du-rhône", "Location de la salle", "Remise de groupe"]);
    expect((await refus(f.evenementsPrives.faireDevis(r.ctx, r.e, id, []))).code).toBe("devis-vide");
    expect((await refus(f.evenementsPrives.faireDevis(r.ctx, r.e, id, [{ platId: "00000000-0000-4000-8000-000000000000", quantite: 1 }]))).code).toBe("introuvable");
  });
  it("envoie le devis par un lien, l'accepte en ligne, prépare l'acompte, et refuse un deuxième accord (A35-F3, F6)", async () => {
    const r = await restaurant();
    await f.evenementsPrives.regler(r.ctx, r.e, { acomptePourcent: 25, conditions: "Acompte non remboursable à moins de 7 jours." });
    const x = await devisEnvoye(r);
    expect(x.mail.corps).toContain("Acompte non remboursable à moins de 7 jours.");
    expect(x.mail.corps).toMatch(/Total toutes taxes comprises : 404,00\s€/);
    const page = await f.evenementsPrives.devisParLien(x.jeton);
    expect(page).toMatchObject({ totalTtc: 40400, acompte: 10100, etat: "envoye", expire: false, evenement: { sorte: "groupe", convives: 12 }, restaurant: { nom: "La Table de Léo" } });
    expect((await f.evenementsPrives.detail(r.ctx, r.e, x.id)).etat).toBe("devis-envoye");
    expect((await refus(f.evenementsPrives.accepter(x.jeton, "  "))).code).toBe("nom-manquant");
    expect(await f.evenementsPrives.accepter(x.jeton, "Marc Janssens")).toEqual({ accepte: true, acompte: 10100 });
    const d = await f.evenementsPrives.detail(r.ctx, r.e, x.id);
    expect(d).toMatchObject({ etat: "accepte", acompte: { montant: 10100, etat: "a-recevoir" }, devis: [{ etat: "accepte", acceptePar: "Marc Janssens" }] });
    expect((await courriers(x.email)).at(-1)!.corps).toContain("101,00");
    expect((await refus(f.evenementsPrives.accepter(x.jeton, "Marc"))).code).toBe("deja-accepte");
    expect((await refus(f.evenementsPrives.faireDevis(r.ctx, r.e, x.id, [{ libelle: "x", quantite: 1, prixUnitaire: 1, taux: 120 }]))).code).toBe("etat-invalide");
  });
  it("remplace l'ancien devis quand on en refait un : son lien ne marche plus ; un devis expiré ne s'accepte plus", async () => {
    const r = await restaurant();
    const x = await devisEnvoye(r);
    const v2 = await f.evenementsPrives.faireDevis(r.ctx, r.e, x.id, [{ libelle: "Menu de groupe", quantite: 12, prixUnitaire: 4500, taux: 120 }]);
    expect(v2.version).toBe(2);
    expect((await refus(f.evenementsPrives.devisParLien(x.jeton))).code).toBe("devis-remplace");
    expect((await refus(f.evenementsPrives.accepter(x.jeton, "Marc"))).code).toBe("devis-remplace");
    expect((await f.evenementsPrives.detail(r.ctx, r.e, x.id)).etat).toBe("demande");
    await f.evenementsPrives.envoyerDevis(r.ctx, r.e, v2.id);
    const lien = lienDe((await courriers(x.email)).at(-1)!.corps, "devis");
    await r.sql_(sql`UPDATE evt_devis SET valable_jusqu_au = now() - interval '1 minute' WHERE id = ${v2.id}::uuid`);
    expect(await f.evenementsPrives.devisParLien(lien)).toMatchObject({ expire: true });
    expect((await refus(f.evenementsPrives.accepter(lien, "Marc"))).code).toBe("devis-expire");
    expect((await refus(f.evenementsPrives.devisParLien("faux"))).code).toBe("introuvable");
  });
  it("ne modifie jamais un devis envoyé : la base le refuse", async () => {
    const r = await restaurant();
    const x = await devisEnvoye(r);
    expect(await r.pc((tx) => tx.execute(sql`UPDATE evt_devis SET total_ttc = 1 WHERE id = ${x.devis.id}::uuid`)).then(() => "accepté", codePg)).toBe("23514");
    expect(await r.pc((tx) => tx.execute(sql`DELETE FROM evt_devis`)).then(() => "accepté", codePg)).toBe("42501");
  });
  it("confirme une fois l'acompte reçu, ajoute les tâches de préparation, et suit ce qu'il reste à faire jusqu'au jour J (A35-F4, F9)", async () => {
    const r = await restaurant();
    const x = await devisEnvoye(r, demandeDe({ sorte: "traiteur", lieu: "Rue du Marché 5, Bruxelles" }));
    expect((await refus(f.evenementsPrives.confirmer(r.ctx, r.e, x.id))).code).toBe("etat-invalide");
    await f.evenementsPrives.accepter(x.jeton, "Marc Janssens");
    expect(await refus(f.evenementsPrives.confirmer(r.ctx, r.e, x.id))).toMatchObject({ code: "acompte-attendu", detail: { montant: 12120 } });
    const avant = await f.evenementsPrives.detail(r.ctx, r.e, x.id);
    expect(avant.resteAFaire.filter((p) => !p.fait).map((p) => p.cle)).toEqual(["acompte", "confirmation"]);
    expect(await f.evenementsPrives.acompteRecu(r.ctx, r.e, x.id, "virement")).toEqual({ montant: 12120 });
    expect((await refus(f.evenementsPrives.acompteRecu(r.ctx, r.e, x.id, "virement"))).code).toBe("pas-d-acompte");
    await f.evenementsPrives.confirmer(r.ctx, r.e, x.id);
    const d = await f.evenementsPrives.detail(r.ctx, r.e, x.id);
    expect(d).toMatchObject({ etat: "confirme", lieu: "Rue du Marché 5, Bruxelles", acompte: { etat: "recu", moyen: "virement" } });
    const taches = d.resteAFaire.filter((p) => p.origine === "manuel");
    expect(taches.map((t) => t.libelle)).toEqual([expect.stringContaining("valider le menu"), expect.stringContaining("livraison")]);
    expect(d.resteAFaire.find((p) => p.cle === "confirmation")!.fait).toBe(true);
    const extra = await f.evenementsPrives.ajouterTache(r.ctx, r.e, x.id, { libelle: "Commander les nappes", echeance: "2027-01-01" });
    await f.evenementsPrives.cocherTache(r.ctx, r.e, taches[0]!.id!, true);
    const apres = (await f.evenementsPrives.detail(r.ctx, r.e, x.id)).resteAFaire;
    expect(apres.filter((p) => p.origine === "manuel" && !p.fait).map((p) => p.libelle)).toEqual([expect.stringContaining("livraison"), "Commander les nappes"].sort((a, b) => 0));
    expect(extra).toBeTruthy();
    await r.sql_(sql`UPDATE evt_evenements SET date_evenement = current_date - 1 WHERE id = ${x.id}::uuid`);
    expect((await f.evenementsPrives.liste(r.ctx, r.e)).find((e) => e.id === x.id)!.etat).toBe("passe");
    expect((await refus(f.evenementsPrives.annuler(r.ctx, r.e, x.id, "trop tard"))).code).toBe("etat-invalide");
  });
  it("bloque la date d'une privatisation dès que son devis est accepté (A35-R1, pour la date)", async () => {
    const r = await restaurant();
    const date = new Date(Date.now() + 50 * JOUR).toISOString().slice(0, 10);
    const a = await devisEnvoye(r, demandeDe({ sorte: "privatisation", date })), b = await devisEnvoye(r, demandeDe({ sorte: "privatisation", date }));
    await f.evenementsPrives.accepter(a.jeton, "Premier client");
    expect((await refus(f.evenementsPrives.accepter(b.jeton, "Second client"))).code).toBe("date-prise");
    expect((await f.evenementsPrives.detail(r.ctx, r.e, b.id)).etat).toBe("devis-envoye");
    // un repas de groupe le même jour ne bloque rien
    const g = await devisEnvoye(r, demandeDe({ sorte: "groupe", date }));
    expect(await f.evenementsPrives.accepter(g.jeton, "Groupe")).toMatchObject({ accepte: true });
    // annuler la première libère la date
    await f.evenementsPrives.annuler(r.ctx, r.e, a.id, "Le client renonce");
    expect(await f.evenementsPrives.accepter(b.jeton, "Second client")).toMatchObject({ accepte: true });
  });
  it("laisse le client refuser un devis, et permet d'annuler un événement avec sa raison", async () => {
    const r = await restaurant();
    const x = await devisEnvoye(r);
    expect(await f.evenementsPrives.refuser(x.jeton)).toEqual({ refuse: true });
    expect((await f.evenementsPrives.detail(r.ctx, r.e, x.id))).toMatchObject({ etat: "demande", devis: [{ etat: "refuse" }] });
    expect((await refus(f.evenementsPrives.refuser(x.jeton))).code).toBe("etat-invalide");
    expect((await refus(f.evenementsPrives.annuler(r.ctx, r.e, x.id, ""))).code).toBe("raison-manquante");
    await f.evenementsPrives.annuler(r.ctx, r.e, x.id, "Le client a choisi un autre lieu");
    expect(await f.evenementsPrives.detail(r.ctx, r.e, x.id)).toMatchObject({ etat: "annule", raisonAnnulation: "Le client a choisi un autre lieu", resteAFaire: [] });
    expect((await f.evenementsPrives.liste(r.ctx, r.e, { etat: "annule" }))).toHaveLength(1);
  });
});

describe("droits et façade HTTP", () => {
  it("refuse une action sans le droit, dans chacune des quatre apps", async () => {
    const r = await restaurant();
    const serveur = { ...r.ctx, roleCle: "serveur", droits: new Set<string>() };
    for (const p of [f.fidelite.vendreCarte(serveur, r.e, { valeur: 5000 }), f.campagnes.creer(serveur, r.e, { nom: "x", canal: "email", groupe: "tous", sujet: "x", corps: "x" }),
      f.soirees.liste(serveur, r.e), f.evenementsPrives.liste(serveur, r.e)]) expect((await refus(p)).code).toBe("droit-manquant");
  });
  it("refuse sur un établissement inconnu et quand l'app est coupée", async () => {
    const r = await restaurant();
    expect((await refus(f.soirees.liste(r.ctx, "00000000-0000-4000-8000-000000000000"))).code).toBe("introuvable");
    await f.socle.apps.couper(r.ctx, r.e, "soirees");
    expect((await refus(f.soirees.liste(r.ctx, r.e))).code).toBe("app-coupee");
  });
  it("répond par HTTP : routes du restaurant avec session, routes publiques sans compte, erreurs claires", async () => {
    const r = await restaurant();
    const app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication();
    await app.init();
    try {
      const http = () => request(app.getHttpServer());
      const { body } = await http().post("/connexion").send({ email: r.email, motDePasse: "un-mot-de-passe-long" });
      const moi = (t: request.Test) => t.set("Authorization", `Bearer ${body.jeton}`).set("X-Feedy-Compte", r.compteId);
      const base = `/etablissements/${r.e}`;
      expect((await http().get(`${base}/campagnes`)).status).toBe(401);
      expect((await moi(http().get(`${base}/campagnes`))).body).toEqual([]);
      const carte = await moi(http().post(`${base}/cartes-cadeaux`)).send({ valeur: 5000 });
      expect(carte.status).toBe(201);
      expect((await http().get(`/cartes-cadeaux-public/${r.jeton}/${carte.body.code}`)).body).toMatchObject({ solde: 5000, restaurant: "La Table de Léo" });
      expect((await moi(http().post(`${base}/cartes-cadeaux`)).send({ valeur: 5 })).body.code).toBe("valeur-invalide");
      expect((await moi(http().post(`${base}/soirees`)).send({ titre: "x" })).body.code).toBe("requete-invalide");
      const s = await moi(http().post(`${base}/soirees`)).send({ titre: "Réveillon", debut: new Date(Date.now() + 20 * JOUR).toISOString(), menu: "Menu unique", prix: 9000, places: 2 });
      expect(s.status).toBe(201);
      await moi(http().post(`${base}/soirees/${s.body.id}/publier`)).expect(200);
      const pub = await http().get(`/soirees-public/${s.body.jeton}`);
      expect(pub.body).toMatchObject({ titre: "Réveillon", placesRestantes: 2 });
      const bil = await http().post(`/soirees-public/${s.body.jeton}/billets`).send({ nom: "Léa Martin", email: `http${++n}@exemple.be`, places: 1 });
      expect(bil.status).toBe(201);
      expect(bil.body).toMatchObject({ montant: 9000, prestataire: "simule" });
      prestataire.decider(bil.body.secret.replace("secret_", ""), "reussi");
      const ok = await http().post(`/billets-soiree/${bil.body.jeton}/confirmer`);
      expect(ok.body).toMatchObject({ statut: "reussi", etat: "paye" });
      expect((await moi(http().post(`${base}/soirees/valider`)).send({ code: ok.body.code })).body).toMatchObject({ nom: "Léa Martin", places: 1 });
      expect((await moi(http().post(`${base}/soirees/valider`)).send({ code: ok.body.code })).body.code).toBe("deja-valide");
      expect((await http().post(`/evenements-demande/${r.jeton}`).send(demandeHttp())).body).toEqual({ recu: true });
      expect((await http().get("/desinscription/inconnu")).status).toBe(404);
      expect((await http().get("/devis-public/inconnu")).body.code).toBe("introuvable");
      expect((await http().get("/soirees-public/inconnu")).status).toBe(404);
      expect((await http().post(`/fidelite-public/${r.jeton}/lien`).send({ email: "personne@exemple.be" })).body).toEqual({ envoye: true });
      expect((await moi(http().put(`${base}/campagnes-reglages`)).send({ frequenceMax: 3 }))).toMatchObject({ status: 204 });
      expect((await moi(http().get(`${base}/campagnes-reglages`))).body).toMatchObject({ frequenceMax: 3, frequenceJours: 30 });
    } finally { await app.close(); }
  });
});
const demandeHttp = () => ({ sorte: "groupe", nom: "Cabinet Janssens", email: `cabinet-http${++n}@exemple.be`, date: new Date(Date.now() + 40 * JOUR).toISOString().slice(0, 10), convives: 12 });
