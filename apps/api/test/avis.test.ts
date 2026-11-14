/** Les Avis (A14), contre une vraie base : une demande par visite, avec accord, un lien à usage unique, l'avis relié à la visite, l'alerte au gérant. */
import "reflect-metadata";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { reservations } from "../src/apps/accueil/schema.js";
import { envoiPrevuLe, evolution, instantLocal, lireNote, modelesDeReponse, parMois, resumer, sujets, texteDemande } from "../src/apps/avis/avis.calcul.js";
import { appels } from "../src/apps/salle/schema.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
const courrier = new TransportMemoire();
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
const JOUR = 86_400_000;
/** Un restaurant neuf avec les Avis, une table, et un gérant dont l'adresse reçoit les alertes. */
async function restaurant() {
  const email = `avis${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "La Table de Léo", etablissement: { nom: "La Table de Léo", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["avis", "plan-de-salle", "addition"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  const plat = await f.carte.creerPlat(ctx, e, { nom: "Blanquette de veau", prixSurPlace: 1700 }), dessert = await f.carte.creerPlat(ctx, e, { nom: "Mousse au chocolat", prixSurPlace: 800 });
  const table = await f.plan.creerTable(ctx, e, { nom: "12" });
  const lieu = { compteId: r.compteId, etablissementId: e, pays: "BE" };
  /** Une fiche client, avec ou sans accord pour les e-mails. */
  const client = (o: { email?: string | null; accord?: boolean; nom?: string } = {}) => f.socle.base.pourCompte(r.compteId, async (tx) => {
    const x = await f.accueil.clients.retrouverDans(tx, lieu, { nom: o.nom ?? "Léa Martin", email: o.email === undefined ? `lea${++n}-${Date.now()}@exemple.be` : o.email, telephone: o.email === null ? `0475 ${String(100000 + ++n)}` : undefined });
    if (o.accord !== undefined) await f.accueil.clients.consentirDans(tx, r.compteId, x!.id, "email", o.accord, "test");
    return x!.id;
  });
  /** Une visite finie à cet instant : table ouverte, deux plats envoyés, puis libérée ; reliée à une fiche par une réservation. */
  const visite = async (o: { fiche?: string; fermeeLe?: Date } = {}) => {
    const c = await f.plan.ouvrir(ctx, e, table.id, 2);
    await f.commandes.ajouter(ctx, e, c, { platId: plat, quantite: 2 }); await f.commandes.ajouter(ctx, e, c, { platId: dessert });
    await f.commandes.envoyer(ctx, e, c);
    await f.socle.base.pourCompte(r.compteId, async (tx) => {
      await tx.execute(sql`UPDATE commandes SET fermee_le = ${(o.fermeeLe ?? new Date()).toISOString()}::timestamptz WHERE id = ${c}::uuid`);
      if (o.fiche) await tx.insert(reservations).values({ compteId: r.compteId, etablissementId: e, clientId: o.fiche, nom: "Léa", couverts: 2, debut: new Date(), fin: new Date(Date.now() + 7200_000), origine: "equipe", etat: "en-attente", commandeId: c });
    });
    return c;
  };
  const demande = async (c: string) => (await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT etat, raison, email FROM avis_demandes WHERE commande_id = ${c}::uuid`))).rows as { etat: string; raison: string | null; email: string | null }[];
  return { ...r, email, ctx, e, client, visite, demande, plat, dessert, table };
}
type R = Awaited<ReturnType<typeof restaurant>>;
/** Prépare les demandes, comme si on était dans deux jours (le lendemain à 10 h est passé), et rend le lien reçu par le client. */
async function lien(r: R, adresse: string, quand = new Date(Date.now() + 2 * JOUR)) {
  await f.avis.tour(quand);
  await f.socle.messagerie.envoyer(1000);
  const m = courrier.dernier(adresse);
  return m?.corps.match(/\/avis\/([\w-]+)/)?.[1];
}
async function adresseDe(r: R, fiche: string) { return (await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT email FROM client_fiches WHERE id = ${fiche}::uuid`))).rows[0] as { email: string }; }
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
beforeAll(() => { f = creerFeedy(URL_APP, { transport: courrier, urlPublic: "https://clients.exemple.be" }); });
afterAll(() => f.socle.base.fermer());

describe("la demande d'avis", () => {
  it("part le lendemain à 10 h, une seule fois par visite, avec un lien à usage unique (A14-F1, R3)", async () => {
    const r = await restaurant(), fiche = await r.client({ accord: true }), c = await r.visite({ fiche });
    const { email } = await adresseDe(r, fiche);
    expect(await f.avis.tour(new Date())).toEqual({ demandes: 0, ecartees: 0 }); // trop tôt : rien n'est écrit, la visite sera réexaminée
    expect(await r.demande(c)).toEqual([]);
    expect(await f.avis.tour(new Date(Date.now() + 2 * JOUR))).toEqual({ demandes: 1, ecartees: 0 });
    expect(await f.avis.tour(new Date(Date.now() + 3 * JOUR))).toEqual({ demandes: 0, ecartees: 0 }); // une seule demande par visite
    expect(await r.demande(c)).toEqual([{ etat: "envoyee", raison: null, email }]);
    await f.socle.messagerie.envoyer(1000);
    const m = courrier.dernier(email)!;
    expect(m).toMatchObject({ canal: "email", expediteur: "La Table de Léo", sujet: "Comment s'est passé votre repas chez La Table de Léo ?" });
    expect(m.corps).toMatch(/^Bonjour Léa,/);
    expect(m.corps).toMatch(/https:\/\/clients\.exemple\.be\/avis\/[\w-]{43}/);
    expect(courrier.envoyes.filter((x) => x.destinataire === email)).toHaveLength(1);
  });
  it("ne part qu'avec l'accord du client, et dit pourquoi une visite est écartée (A14-R1)", async () => {
    const r = await restaurant();
    const sans = await r.client({ accord: false }), jamais = await r.client(), sansAdresse = await r.client({ email: null, accord: true });
    const cas = { sansAccord: await r.visite({ fiche: sans }), sansReponse: await r.visite({ fiche: jamais }), sansAdresse: await r.visite({ fiche: sansAdresse }), inconnu: await r.visite() };
    expect(await f.avis.tour(new Date(Date.now() + 2 * JOUR))).toEqual({ demandes: 0, ecartees: 4 });
    expect((await r.demande(cas.sansAccord))[0]).toMatchObject({ etat: "ecartee", raison: "pas-d-accord", email: null });
    expect((await r.demande(cas.sansReponse))[0]!.raison).toBe("pas-d-accord");
    expect((await r.demande(cas.sansAdresse))[0]!.raison).toBe("sans-adresse");
    expect((await r.demande(cas.inconnu))[0]!.raison).toBe("client-inconnu");
    await f.socle.messagerie.envoyer(1000);
    // un accord retiré avant l'envoi est respecté
    const retire = await r.client({ accord: true });
    await f.socle.base.pourCompte(r.compteId, (tx) => f.accueil.clients.consentirDans(tx, r.compteId, retire, "email", false, "désabonnement"));
    const c = await r.visite({ fiche: retire });
    await f.avis.tour(new Date(Date.now() + 2 * JOUR));
    expect((await r.demande(c))[0]!.raison).toBe("pas-d-accord");
  });
  it("retrouve le client par l'adresse de sa commande en ligne, sans rien créer", async () => {
    const r = await restaurant(), fiche = await r.client({ accord: true }), { email } = await adresseDe(r, fiche), c = await r.visite();
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET client_email = ${email.toUpperCase()} WHERE id = ${c}::uuid`));
    expect(await f.avis.tour(new Date(Date.now() + 2 * JOUR))).toEqual({ demandes: 1, ecartees: 0 });
    const fiches = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT count(*)::int AS n FROM client_fiches`));
    expect((fiches.rows[0] as { n: number }).n).toBe(1);
  });
  it("n'en envoie aucune si le client a déjà répondu pendant le repas (A14-R3)", async () => {
    const r = await restaurant(), fiche = await r.client({ accord: true }), c = await r.visite({ fiche });
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.insert(appels).values({ compteId: r.compteId, commandeId: c, sorte: "retour", message: "Tout va bien, merci" }));
    expect(await f.avis.tour(new Date(Date.now() + 2 * JOUR))).toEqual({ demandes: 0, ecartees: 1 });
    expect((await r.demande(c))[0]!.raison).toBe("retour-pendant-le-repas");
  });
  it("laisse tomber une visite trop ancienne et une visite sans plat servi", async () => {
    const r = await restaurant(), fiche = await r.client({ accord: true });
    const ancienne = await r.visite({ fiche, fermeeLe: new Date(Date.now() - 6 * JOUR) });
    const vide = await f.plan.ouvrir(r.ctx, r.e, r.table.id, 1);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`UPDATE commandes SET fermee_le = now() WHERE id = ${vide}::uuid`));
    await f.avis.tour(new Date(Date.now() + 2 * JOUR));
    expect((await r.demande(ancienne))[0]!.raison).toBe("trop-tard");
    expect((await r.demande(vide))[0]!.raison).toBe("sans-visite");
  });
  it("respecte le délai et l'heure réglés par le restaurant, et seulement dans les établissements où l'app est active", async () => {
    const r = await restaurant(), fiche = await r.client({ accord: true }), c = await r.visite({ fiche });
    await f.avis.regler(r.ctx, r.e, { delaiJours: 0, heure: 23, sujet: "Votre avis, {prenom} ?", message: "Bonjour {prenom}, dites-nous tout chez {restaurant} : {lien}" });
    expect(await f.avis.tour(new Date(Date.now() - 12 * 3600_000))).toEqual({ demandes: 0, ecartees: 0 }); // le jour même à 23 h : pas encore
    expect((await f.avis.reglages(r.ctx, r.e))).toMatchObject({ delaiJours: 0, heure: 23, canal: "email" });
    const apres = new Date(Date.now() + JOUR);
    await f.avis.tour(apres);
    await f.socle.messagerie.envoyer(1000);
    const { email } = await adresseDe(r, fiche), m = courrier.dernier(email)!;
    expect(m.sujet).toBe("Votre avis, Léa ?");
    expect(m.corps).toMatch(/^Bonjour Léa, dites-nous tout chez La Table de Léo : https:\/\/clients\.exemple\.be\/avis\//);
    const coupe = await restaurant(), f2 = await coupe.client({ accord: true });
    const c2 = await coupe.visite({ fiche: f2 });
    await f.socle.apps.couper(coupe.ctx, coupe.e, "avis");
    await f.avis.tour(new Date(Date.now() + 2 * JOUR));
    expect(await coupe.demande(c2)).toEqual([]); // app coupée : aucune demande, aucune trace
  });
});

describe("la réponse du client", () => {
  it("passe par un lien à usage unique, sans compte ; l'avis est relié à sa visite sans action de l'équipe (A14-F2, F6, C1)", async () => {
    const r = await restaurant(), fiche = await r.client({ accord: true }), c = await r.visite({ fiche }), { email } = await adresseDe(r, fiche);
    await f.avis.regler(r.ctx, r.e, { lienGoogle: "https://g.page/r/la-table-de-leo/review" });
    const jeton = (await lien(r, email))!;
    expect(await f.avis.page(jeton)).toMatchObject({ restaurant: { nom: "La Table de Léo", teinte: "sapin" }, dejaRepondu: false });
    expect((await refus(f.avis.recevoir(jeton, { note: 6 }))).code).toBe("note-invalide");
    expect((await refus(f.avis.recevoir(jeton, { note: "5" }))).code).toBe("note-invalide");
    expect(await f.avis.recevoir(jeton, { note: 5, commentaire: "  Blanquette parfaite, service charmant.  " })).toEqual({ merci: true, note: 5, publier: { propose: true, lien: "https://g.page/r/la-table-de-leo/review" } });
    expect((await refus(f.avis.recevoir(jeton, { note: 1 }))).code).toBe("deja-repondu"); // le lien ne sert qu'une fois
    expect(await f.avis.page(jeton)).toMatchObject({ dejaRepondu: true });
    expect((await refus(f.avis.page("inconnu"))).statut).toBe(404);
    const t = await f.avis.tableau(r.ctx, r.e);
    expect(t.avis).toHaveLength(1);
    expect(t.avis[0]).toMatchObject({ note: 5, commentaire: "Blanquette parfaite, service charmant.", client: "Léa Martin",
      visite: { table: "12", serveur: "Inès", plats: [{ nom: "Blanquette de veau", quantite: 2 }, { nom: "Mousse au chocolat", quantite: 1 }] } });
    expect((await r.demande(c))[0]).toEqual({ etat: "repondue", raison: null, email: null }); // l'adresse n'est plus gardée dans la demande
  });
  it("propose à tous les clients de publier leur avis, satisfaits ou non, sans filtrer (A14-R2)", async () => {
    const r = await restaurant(), lienPublic = "https://g.page/r/la-table-de-leo/review";
    await f.avis.regler(r.ctx, r.e, { lienGoogle: lienPublic });
    const reponses = [];
    for (const note of [1, 3, 5]) {
      const fiche = await r.client({ accord: true }), { email } = (await r.visite({ fiche }), await adresseDe(r, fiche)), jeton = (await lien(r, email))!;
      reponses.push(await f.avis.recevoir(jeton, { note }));
    }
    for (const x of reponses) expect(x.publier).toEqual({ propose: true, lien: lienPublic });
    expect((await f.avis.tableau(r.ctx, r.e)).resume.nombre).toBe(3); // aucun avis n'est écarté parce qu'il est mauvais
  });
  it("prévient les gérants quand la note est de 2 ou moins, avec de quoi comprendre (A14-F7)", async () => {
    const r = await restaurant(), fiche = await r.client({ accord: true }), { email } = (await r.visite({ fiche }), await adresseDe(r, fiche));
    await f.avis.recevoir((await lien(r, email))!, { note: 2, commentaire: "Une heure d'attente pour le dessert." });
    await f.socle.messagerie.envoyer(1000);
    const m = courrier.dernier(r.email)!;
    expect(m.sujet).toBe("Avis 2 sur 5 chez La Table de Léo");
    expect(m.corps).toContain("table 12");
    expect(m.corps).toContain("servie par Inès");
    expect(m.corps).toContain("« Une heure d'attente pour le dessert. »");
    expect(m.corps).toContain("2 Blanquette de veau, 1 Mousse au chocolat");
    // une note de 3 ne prévient personne, tant que le seuil n'est pas relevé
    const avant = courrier.envoyes.length, f3 = await r.client({ accord: true }), a3 = (await r.visite({ fiche: f3 }), await adresseDe(r, f3));
    await f.avis.recevoir((await lien(r, a3.email))!, { note: 3 });
    await f.socle.messagerie.envoyer(1000);
    expect(courrier.envoyes.slice(avant).filter((x) => x.destinataire === r.email)).toHaveLength(0);
    await f.avis.regler(r.ctx, r.e, { seuilAlerte: 3 });
    const f4 = await r.client({ accord: true }), a4 = (await r.visite({ fiche: f4 }), await adresseDe(r, f4));
    await f.avis.recevoir((await lien(r, a4.email))!, { note: 3 });
    await f.socle.messagerie.envoyer(1000);
    expect(courrier.dernier(r.email)!.sujet).toBe("Avis 3 sur 5 chez La Table de Léo");
  });
  it("ne modifie jamais la note ni le commentaire d'un client, même par le serveur", async () => {
    const r = await restaurant(), fiche = await r.client({ accord: true }), { email } = (await r.visite({ fiche }), await adresseDe(r, fiche));
    await f.avis.recevoir((await lien(r, email))!, { note: 4, commentaire: "Très bien" });
    for (const requete of [sql`UPDATE avis SET note = 5`, sql`UPDATE avis SET commentaire = 'autre'`, sql`DELETE FROM avis`])
      expect(await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(requete)).then(() => "accepté", codePg)).toBe("42501");
  });
});

describe("le tableau des avis et les réponses", () => {
  async function avisDe(r: R, note: number, commentaire?: string) {
    const fiche = await r.client({ accord: true }), { email } = (await r.visite({ fiche }), await adresseDe(r, fiche));
    await f.avis.recevoir((await lien(r, email))!, { note, commentaire });
  }
  it("donne la note moyenne, la répartition, les mots qui reviennent et la suite des demandes (A14-F5)", async () => {
    const r = await restaurant();
    await avisDe(r, 5, "Délicieux, mais une longue attente"); await avisDe(r, 4, "Belle attente avant le dessert"); await avisDe(r, 2, "Dessert décevant");
    await r.visite({ fiche: await r.client({ accord: false }) }); await f.avis.tour(new Date(Date.now() + 2 * JOUR));
    const t = await f.avis.tableau(r.ctx, r.e);
    expect(t.resume).toEqual({ nombre: 3, moyenne: 3.67, repartition: { 1: 0, 2: 1, 3: 0, 4: 1, 5: 1 } });
    expect(t.evolution).toEqual({ ecart: null, ecartNombre: 3 }); // rien avant : pas de comparaison, pas de faux chiffre
    expect(t.sujets).toEqual([{ mot: "attente", nombre: 2 }, { mot: "dessert", nombre: 2 }]);
    expect(t.demandes).toMatchObject({ envoyees: 3, repondues: 3, ecartees: { "pas-d-accord": 1 } });
    expect(t.parMois).toHaveLength(1);
    expect((await f.avis.tableau(r.ctx, r.e, { du: "2020-01-01", au: "2020-01-31" })).resume).toEqual({ nombre: 0, moyenne: null, repartition: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } });
  });
  it("garde la réponse du restaurant chez Feedy, propose des modèles, et se règle (A14-F4, F8)", async () => {
    const r = await restaurant(), { ctx, e } = r;
    await avisDe(r, 2, "Trop d'attente");
    const [a] = (await f.avis.tableau(ctx, e)).avis, modeles = await f.avis.modeles(ctx, e, a!.id);
    expect(modeles).toHaveLength(2);
    expect(modeles[0]).toContain("Léa");
    await f.avis.repondre(ctx, e, a!.id, "  Bonjour Léa, nous sommes désolés. Écrivez-nous à contact@exemple.be.  ");
    expect((await f.avis.tableau(ctx, e)).avis[0]!.reponse).toMatchObject({ texte: "Bonjour Léa, nous sommes désolés. Écrivez-nous à contact@exemple.be.", par: "Inès" });
    expect((await refus(f.avis.repondre(ctx, e, a!.id, " "))).code).toBe("reponse-vide");
    expect((await refus(f.avis.repondre(ctx, e, "00000000-0000-4000-8000-000000000000", "x"))).statut).toBe(404);
    expect((await refus(f.avis.regler(ctx, e, { heure: 24 }))).code).toBe("heure-invalide");
    expect((await refus(f.avis.regler(ctx, e, { delaiJours: 9 }))).code).toBe("delaiJours-invalide");
    expect((await refus(f.avis.regler(ctx, e, { lienGoogle: "javascript:alert(1)" }))).code).toBe("lien-invalide");
    await f.avis.regler(ctx, e, { lienGoogle: "  " });
    expect((await f.avis.reglages(ctx, e)).lienGoogle).toBeNull();
  });
  it("demande le droit, l'app activée ; un autre restaurant ne voit rien", async () => {
    const r = await restaurant(), autre = await restaurant(), serveur = await membre(r, "serveur");
    await avisDe(r, 5, "Parfait");
    const [a] = (await f.avis.tableau(r.ctx, r.e)).avis;
    expect(await refus(f.avis.tableau(serveur, r.e))).toMatchObject({ statut: 403, detail: { droit: "avis.voir" } });
    expect(await refus(f.avis.repondre(serveur, r.e, a!.id, "Merci"))).toMatchObject({ statut: 403, detail: { droit: "avis.repondre" } });
    expect(await refus(f.avis.regler(serveur, r.e, { heure: 9 }))).toMatchObject({ statut: 403, detail: { droit: "avis.regler" } });
    expect((await refus(f.avis.tableau(autre.ctx, r.e))).statut).toBe(404);
    expect((await refus(f.avis.repondre(autre.ctx, autre.e, a!.id, "Merci"))).statut).toBe(404);
    expect((await f.avis.tableau(autre.ctx, autre.e)).avis).toEqual([]);
    await f.socle.apps.couper(r.ctx, r.e, "avis");
    expect((await refus(f.avis.tableau(r.ctx, r.e))).code).toBe("app-coupee");
  });
});

describe("les règles des Avis, sans base de données", () => {
  it("calcule le moment d'envoi : le jour réglé après la visite, à l'heure du restaurant, été comme hiver", () => {
    expect(instantLocal("2026-07-15", 10, "Europe/Brussels").toISOString()).toBe("2026-07-15T08:00:00.000Z");
    expect(instantLocal("2026-01-15", 10, "Europe/Brussels").toISOString()).toBe("2026-01-15T09:00:00.000Z");
    // une visite finie à 23 h 30 le soir du 14 juillet reçoit sa demande le 15 à 10 h (heure de Bruxelles)
    expect(envoiPrevuLe(new Date("2026-07-14T21:30:00Z"), { delaiJours: 1, heure: 10 }, "Europe/Brussels").toISOString()).toBe("2026-07-15T08:00:00.000Z");
    expect(envoiPrevuLe(new Date("2026-07-14T21:30:00Z"), { delaiJours: 0, heure: 23 }, "Europe/Brussels").toISOString()).toBe("2026-07-14T21:00:00.000Z");
    expect(instantLocal("2026-03-29", 10, "Europe/Brussels").toISOString()).toBe("2026-03-29T08:00:00.000Z"); // le jour du passage à l'heure d'été
  });
  it("lit une note, résume, compare avec la période d'avant et range par mois", () => {
    expect([lireNote(1), lireNote(5), lireNote(0), lireNote(3.5), lireNote("4"), lireNote(null)]).toEqual([1, 5, null, null, null, null]);
    const a = resumer([5, 4, 4]), avant = resumer([3, 4]);
    expect(a).toEqual({ nombre: 3, moyenne: 4.33, repartition: { 1: 0, 2: 0, 3: 0, 4: 2, 5: 1 } });
    expect(evolution(a, avant)).toEqual({ ecart: 0.83, ecartNombre: 1 });
    expect(evolution(a, resumer([]))).toEqual({ ecart: null, ecartNombre: 3 });
    expect(parMois([{ note: 5, creeLe: new Date("2026-10-31T12:00:00Z") }, { note: 3, creeLe: new Date("2026-11-02T12:00:00Z") }, { note: 4, creeLe: new Date("2026-11-03T12:00:00Z") }], "Europe/Brussels"))
      .toEqual([{ mois: "2026-10", nombre: 1, moyenne: 5 }, { mois: "2026-11", nombre: 2, moyenne: 3.5 }]);
  });
  it("relève les mots qui reviennent, sans compter deux fois un mot dans un même avis", () => {
    expect(sujets(["Le bruit, le bruit, le bruit !", "Trop de bruit et une attente", "Une attente interminable", "Rien à dire"])).toEqual([{ mot: "attente", nombre: 2 }, { mot: "bruit", nombre: 2 }]);
    expect(sujets(["un mot unique"])).toEqual([]);
  });
  it("écrit la demande avec le lien, toujours, et des réponses adaptées à la note", () => {
    expect(texteDemande({ restaurant: "Chez Léo", lien: "https://x/avis/abc", message: "Dites-nous tout" }).corps).toBe("Dites-nous tout\n\nhttps://x/avis/abc");
    expect(texteDemande({ restaurant: "Chez Léo", nom: "Léa Martin", lien: "https://x/avis/abc" }).corps).toContain("Bonjour Léa,");
    expect(modelesDeReponse(5, { restaurant: "Chez Léo", nom: "Léa Martin" })[0]).toContain("merci beaucoup");
    expect(modelesDeReponse(1, { restaurant: "Chez Léo" })[0]).toMatch(/^Bonjour, nous sommes désolés/);
  });
});
