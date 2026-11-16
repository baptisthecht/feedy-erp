/** L'accueil : le fichier Clients (A33), les Réservations (A11) et la File d'attente (A16), contre une vraie base. Un restaurant neuf par test. */
import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
const SERVICES: [string, string][] = [["12:00", "14:30"], ["19:00", "22:30"]], TOUTE_LA_JOURNEE: [string, string][] = [["00:00", "23:59"]];
const tousLesJours = (services: [string, string][]) => Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), services]));
/** Une date à venir, dans tant de jours. */
const jour = (dans: number) => new Date(Date.now() + dans * 86_400_000).toISOString().slice(0, 10);
const adresse = (nom: string) => `${nom}${++n}-${Date.now()}@exemple.be`;
const telephone = () => `04${String(Date.now() % 100_000_000 + ++n).padStart(8, "0")}`;

/** Un restaurant prêt à accueillir : les trois apps de l'accueil, ses horaires, et ses tables (2, 4 et 6 places si on ne dit rien). */
async function restaurant(o: { tables?: number[]; horaires?: [string, string][] | null; reglages?: Record<string, unknown>; apps?: string[] } = {}) {
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès", email: adresse("accueil"), motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of o.apps ?? ["clients", "reservations", "file-d-attente", "addition"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  await f.socle.comptes.regler(ctx, e, { telephone: "02 511 22 33", reglages: { ...(o.horaires !== null && { horaires: tousLesJours(o.horaires ?? SERVICES) }), ...o.reglages } });
  const tables: Record<string, string> = {};
  for (const [i, places] of (o.tables ?? [2, 4, 6]).entries()) tables[`T${i + 1}`] = (await f.plan.creerTable(ctx, e, { nom: `T${i + 1}`, places })).id;
  const jeton = (o.apps && !o.apps.includes("reservations") ? null : (await f.accueil.reservations.adresse(ctx, e)).jeton)!;
  return { ...r, ctx, e, tables, jeton };
}
type R = Awaited<ReturnType<typeof restaurant>>;
const enBase = (r: R, q: ReturnType<typeof sql>) => f.socle.base.pourCompte(r.compteId, async (tx) => (await tx.execute(q)).rows as Record<string, unknown>[]);
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = adresse(role);
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
/** Distribue tous les événements en attente, comme le fait le serveur en marche. */
async function distribuer() {
  for (;;) { const t = await f.socle.evenements.traiter(); expect(t.echecs).toBe(0); if (!t.traites) return; }
}
/** Les messages partis vers un destinataire. */
async function messages(destinataire: string) {
  await f.socle.messagerie.envoyer(1000);
  return courrier.envoyes.filter((m) => m.destinataire === destinataire);
}
const journal = async (r: R, action: string) => (await enBase(r, sql`SELECT cible, donnees FROM journal WHERE action = ${action} ORDER BY id`));
/** Une réservation en ligne, pour deux, un soir à venir. */
const enLigne = (r: R, p: Partial<Parameters<Feedy["accueil"]["reservations"]["reserverEnLigne"]>[1]> = {}) =>
  f.accueil.reservations.reserverEnLigne(r.jeton, { nom: "Léa Martin", couverts: 2, date: jour(7), heure: "20:00", email: adresse("lea"), ...p });
/** Fait comme si l'heure d'une réservation était passée (elle a commencé il y a « depuis » minutes). */
const reculer = (r: R, id: string, depuis = 180) => enBase(r, sql`UPDATE resa_reservations SET debut = now() - make_interval(mins => ${depuis}::int), fin = now() - make_interval(mins => ${depuis}::int) + interval '90 minutes', cree_le = now() - interval '10 days' WHERE id = ${id}::uuid`);
const idDe = async (r: R, email: string) => (await enBase(r, sql`SELECT id FROM resa_reservations WHERE email = ${email} ORDER BY cree_le DESC LIMIT 1`))[0]!.id as string;

beforeAll(() => { f = creerFeedy(URL_APP, { transport: courrier, urlPublic: "https://clients.exemple" }); });
afterAll(() => f.socle.base.fermer());

describe("le fichier Clients : une fiche par personne (A33, moteur M7)", () => {
  it("une personne qui réserve puis commande avec le même e-mail, écrit autrement, n'a qu'une fiche (A33-R1, A33-C1, A11-R2)", async () => {
    const r = await restaurant(), email = adresse("lea");
    await enLigne(r, { email: `  ${email.toUpperCase()} `, telephone: "0475 12 34 56" });
    // un autre canal (la commande en ligne, par exemple) retrouve la personne par le moteur, dans sa propre transaction
    const lieu = { compteId: r.compteId, etablissementId: r.e, pays: "BE" };
    const parEmail = await f.socle.base.pourCompte(r.compteId, (tx) => f.accueil.clients.retrouverDans(tx, lieu, { nom: "L. Martin", email }));
    const parTelephone = await f.socle.base.pourCompte(r.compteId, (tx) => f.accueil.clients.retrouverDans(tx, lieu, { telephone: "+32 (0)475/12.34.56" }));
    expect(parEmail).toMatchObject({ creee: false });
    expect(parTelephone).toEqual(parEmail);
    // une deuxième réservation, par l'équipe cette fois, au téléphone seulement
    await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Martin", couverts: 2, date: jour(8), heure: "12:30", telephone: "0032475123456" });
    const fiches = await f.accueil.clients.liste(r.ctx, r.e);
    expect(fiches).toHaveLength(1);
    // la fiche garde le premier nom donné et les coordonnées normalisées
    expect(fiches[0]).toMatchObject({ id: parEmail!.id, nom: "Léa Martin", email, telephone: "+32475123456" });
    expect((await f.accueil.clients.fiche(r.ctx, r.e, parEmail!.id)).historique).toHaveLength(2);
  });
  it("deux demandes au même instant pour la même personne ne créent pas deux fiches", async () => {
    const r = await restaurant(), email = adresse("double"), lieu = { compteId: r.compteId, etablissementId: r.e, pays: "BE" };
    const ids = await Promise.all([1, 2, 3, 4].map(() => f.socle.base.pourCompte(r.compteId, (tx) => f.accueil.clients.retrouverDans(tx, lieu, { nom: "Noa", email }))));
    expect(new Set(ids.map((x) => x!.id)).size).toBe(1);
    expect(ids.filter((x) => x!.creee)).toHaveLength(1);
    // et la base elle-même refuse une deuxième fiche pour le même e-mail
    const autre = (await enBase(r, sql`INSERT INTO client_fiches (compte_id, etablissement_id, nom) VALUES (${r.compteId}::uuid, ${r.e}::uuid, 'Doublon') RETURNING id`))[0]!.id as string;
    const e = await enBase(r, sql`INSERT INTO client_identifiants (compte_id, etablissement_id, sorte, valeur, fiche_id) VALUES (${r.compteId}::uuid, ${r.e}::uuid, 'email', ${email}, ${autre}::uuid)`).catch((x) => x);
    expect(codePg(e)).toBe("23505");
  });
  it("un client qui ne donne aucune coordonnée reste anonyme : pas de fiche (A33-R5)", async () => {
    const r = await restaurant({ horaires: TOUTE_LA_JOURNEE });
    const resa = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Dupont", couverts: 2, date: jour(7), heure: "20:00" });
    expect(resa.client).toBeNull();
    const place = await f.accueil.file.inscrire(r.ctx, r.e, { nom: "Sans téléphone", couverts: 2 });
    expect(place.client).toBeNull();
    expect(await f.accueil.clients.liste(r.ctx, r.e)).toEqual([]);
    // une coordonnée mal écrite est refusée, pas perdue en silence
    expect(await refus(f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Dupont", couverts: 2, date: jour(7), heure: "20:00", email: "dupont" }))).toMatchObject({ code: "email-invalide", message: "Cette adresse e-mail n'est pas valide. Vérifiez-la." });
    expect((await refus(f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Dupont", couverts: 2, date: jour(7), heure: "20:00", telephone: "12" }))).code).toBe("telephone-invalide");
  });
  it("rien n'est envoyé sans accord ; l'accord se donne par canal et se garde avec sa date (A33-R2, G-51)", async () => {
    const r = await restaurant(), sans = adresse("sans"), avec = adresse("avec");
    // pas d'accord : la réservation est prise, mais aucun e-mail ne part ; le lien est rendu à l'écran
    const a = await enLigne(r, { email: sans });
    expect(a).toMatchObject({ etat: "confirmee", confirmationEnvoyee: false });
    expect(a.lien).toBeTruthy();
    expect(await messages(sans)).toEqual([]);
    // accord pour l'e-mail seulement
    const avant = Date.now();
    const b = await enLigne(r, { email: avec, telephone: telephone(), heure: "20:30", accords: { email: true, sms: false } });
    expect(b.confirmationEnvoyee).toBe(true);
    const [confirmation] = await messages(avec);
    expect(confirmation).toMatchObject({ canal: "email", expediteur: "Le Comptoir des Halles", sujet: "Votre réservation chez Le Comptoir des Halles" });
    const fiche = (await f.accueil.clients.liste(r.ctx, r.e, { recherche: avec }))[0]!;
    const detail = await f.accueil.clients.fiche(r.ctx, r.e, fiche.id);
    expect(detail.consentements.email).toMatchObject({ accord: true, source: "reservation-en-ligne" });
    expect(detail.consentements.sms).toMatchObject({ accord: false });
    expect(detail.consentements.email!.le.getTime()).toBeGreaterThanOrEqual(avant - 2000);
    // le client retire son accord auprès de l'équipe : l'histoire reste, et plus rien ne part
    await f.accueil.clients.consentir(r.ctx, r.e, fiche.id, "email", false);
    const apres = await f.accueil.clients.fiche(r.ctx, r.e, fiche.id);
    expect(apres.consentements.email).toMatchObject({ accord: false, source: "equipe" });
    expect(apres.consentements.historique.filter((c) => c.canal === "email").map((c) => c.accord)).toEqual([false, true]);
    await f.accueil.reservations.marquer(r.ctx, r.e, await idDe(r, avec), "annulee");
    expect(await messages(avec)).toHaveLength(1);
    expect((await journal(r, "client.consentement"))[0]).toMatchObject({ cible: fiche.id, donnees: { canal: "email", accord: false } });
    // l'accord ne se réécrit pas en base : le rôle de l'application n'a pas le droit de modifier une ligne
    expect(codePg(await enBase(r, sql`UPDATE client_consentements SET accord = true`).catch((x) => x))).toBe("42501");
  });
  it("garde les allergies, les préférences, les étiquettes et les notes, et rappelle l'allergie à la réservation (A33-F3, F7, F8, A33-R3)", async () => {
    const r = await restaurant(), email = adresse("allergie");
    const id = await f.accueil.clients.creer(r.ctx, r.e, { nom: "Hugo Petit", email, allergies: "Fruits à coque", preferences: "Table près de la fenêtre", etiquettes: ["habitué", "habitué", " professionnel "] });
    await f.accueil.clients.ajouterNote(r.ctx, r.e, id, "Fête son anniversaire en mars.");
    await f.accueil.clients.modifier(r.ctx, r.e, id, { telephone: "0470 11 22 33", etiquettes: ["habitué", "client à soigner"] });
    expect(await f.accueil.clients.fiche(r.ctx, r.e, id)).toMatchObject({ nom: "Hugo Petit", telephone: "+32470112233", allergies: "Fruits à coque", preferences: "Table près de la fenêtre", etiquettes: ["habitué", "client à soigner"], notes: [{ texte: "Fête son anniversaire en mars." }] });
    // à la réservation, la fiche est retrouvée et l'allergie est rappelée à l'équipe
    const resa = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Petit", couverts: 2, date: jour(7), heure: "20:00", email, demandes: "Chaise haute" });
    expect(resa).toMatchObject({ demandes: "Chaise haute", client: { id, allergies: "Fruits à coque", etiquettes: ["habitué", "client à soigner"] } });
    expect((await f.accueil.reservations.carnet(r.ctx, r.e, jour(7))).reservations[0]!.client).toMatchObject({ allergies: "Fruits à coque" });
    // une fiche créée à la main pour quelqu'un de déjà connu : on le dit, sans doublon
    expect(await refus(f.accueil.clients.creer(r.ctx, r.e, { nom: "H. Petit", telephone: "0470112233" }))).toMatchObject({ code: "fiche-en-double", detail: { ficheId: id } });
    expect((await refus(f.accueil.clients.creer(r.ctx, r.e, { nom: " " }))).code).toBe("nom-manquant");
  });
  it("retrouve un client par son nom, son téléphone ou son e-mail (A33-F5)", async () => {
    const r = await restaurant();
    const lea = await f.accueil.clients.creer(r.ctx, r.e, { nom: "Léa Martin", email: "lea.martin@exemple.be", telephone: "0475 12 34 56" });
    const hugo = await f.accueil.clients.creer(r.ctx, r.e, { nom: "Hugo Petit", telephone: "0486 99 88 77" });
    const cherche = async (q: string) => (await f.accueil.clients.liste(r.ctx, r.e, { recherche: q })).map((x) => x.id);
    expect(await cherche("martin")).toEqual([lea]);
    expect(await cherche("0486 99")).toEqual([hugo]);
    expect(await cherche("LEA.MARTIN@")).toEqual([lea]);
    expect(await cherche("%")).toEqual([]);
    expect(await cherche("")).toEqual([hugo, lea]);
  });
  it("fusionne deux fiches en double : tout suit la fiche gardée (A33-F6, M7-2)", async () => {
    const r = await restaurant(), email = adresse("fusion"), tel = telephone();
    await enLigne(r, { nom: "Camille Roy", email, accords: { email: true } });
    await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "C. Roy", couverts: 4, date: jour(9), heure: "12:30", telephone: tel });
    const [a, b] = await f.accueil.clients.liste(r.ctx, r.e);
    expect([a!.nom, b!.nom]).toEqual(["C. Roy", "Camille Roy"]);
    await f.accueil.clients.modifier(r.ctx, r.e, a!.id, { allergies: "Gluten" });
    // corriger l'e-mail vers celui d'une autre fiche est refusé : il faut fusionner
    expect(await refus(f.accueil.clients.modifier(r.ctx, r.e, a!.id, { email }))).toMatchObject({ code: "fiche-en-double", detail: { ficheId: b!.id } });
    await f.accueil.clients.fusionner(r.ctx, r.e, b!.id, a!.id);
    const fiches = await f.accueil.clients.liste(r.ctx, r.e);
    expect(fiches).toHaveLength(1);
    const fiche = await f.accueil.clients.fiche(r.ctx, r.e, b!.id);
    expect(fiche).toMatchObject({ nom: "Camille Roy", email, allergies: "Gluten", consentements: { email: { accord: true } } });
    expect(fiche.telephone).toMatch(/^\+32/);
    expect(fiche.historique.map((h) => h.couverts).sort()).toEqual([2, 4]);
    // le téléphone de l'ancienne fiche mène maintenant à la fiche gardée
    const retrouvee = await f.socle.base.pourCompte(r.compteId, (tx) => f.accueil.clients.retrouverDans(tx, { compteId: r.compteId, etablissementId: r.e, pays: "BE" }, { telephone: tel }));
    expect(retrouvee).toEqual({ id: b!.id, creee: false });
    expect((await refus(f.accueil.clients.fiche(r.ctx, r.e, a!.id))).statut).toBe(404);
    expect((await journal(r, "client.fusionne"))[0]).toMatchObject({ cible: b!.id, donnees: { doublonId: a!.id } });
    expect((await refus(f.accueil.clients.fusionner(r.ctx, r.e, b!.id, b!.id))).code).toBe("meme-fiche");
  });
  it("remet ses données à un client, et les efface à sa demande (A33-F10, G-52, M7-6)", async () => {
    const r = await restaurant(), email = adresse("depart");
    await enLigne(r, { nom: "Sacha Morel", email, telephone: "0477 00 11 22", demandes: "Terrasse", accords: { email: true } });
    const { id } = (await f.accueil.clients.liste(r.ctx, r.e))[0]!;
    await f.accueil.clients.ajouterNote(r.ctx, r.e, id, "Aime le vin nature.");
    const donnees = await f.accueil.clients.exporter(r.ctx, r.e, id);
    expect(donnees).toMatchObject({
      fiche: { nom: "Sacha Morel", email, telephone: "+32477001122" }, coordonnees: expect.arrayContaining([{ sorte: "email", valeur: email }, { sorte: "telephone", valeur: "+32477001122" }]),
      consentements: [{ canal: "email", accord: true, source: "reservation-en-ligne" }], notes: [{ texte: "Aime le vin nature." }], reservations: [{ couverts: 2, etat: "confirmee", demandes: "Terrasse" }],
    });
    // tant qu'une réservation est à venir, on n'efface pas : il faut l'annuler d'abord
    expect(await refus(f.accueil.clients.effacer(r.ctx, r.e, id))).toMatchObject({ code: "reservation-a-venir", message: "Ce client a une réservation à venir. Annulez-la avant d'effacer ses données." });
    const resaId = await idDe(r, email);
    await f.accueil.reservations.marquer(r.ctx, r.e, resaId, "annulee");
    await f.accueil.clients.effacer(r.ctx, r.e, id);
    expect((await refus(f.accueil.clients.fiche(r.ctx, r.e, id))).statut).toBe(404);
    expect(await f.accueil.clients.liste(r.ctx, r.e)).toEqual([]);
    // il ne reste rien qui désigne la personne ; la réservation passée ne garde que sa date et ses couverts
    expect((await enBase(r, sql`SELECT nom, email, telephone, allergies FROM client_fiches WHERE id = ${id}::uuid`))[0]).toEqual({ nom: "", email: null, telephone: null, allergies: null });
    expect((await enBase(r, sql`SELECT nom, email, telephone, demandes, couverts FROM resa_reservations WHERE id = ${resaId}::uuid`))[0]).toEqual({ nom: "Client effacé", email: null, telephone: null, demandes: null, couverts: 2 });
    for (const t of ["client_identifiants", "client_consentements", "client_notes"]) expect(await enBase(r, sql`SELECT 1 FROM ${sql.identifier(t)} WHERE fiche_id = ${id}::uuid`)).toEqual([]);
    // les deux actions sont au journal, sans donnée personnelle
    expect(await journal(r, "client.exporte")).toEqual([{ cible: id, donnees: {} }]);
    expect(await journal(r, "client.efface")).toEqual([{ cible: id, donnees: {} }]);
    // s'il revient, c'est une nouvelle fiche
    await enLigne(r, { nom: "Sacha Morel", email });
    expect((await f.accueil.clients.liste(r.ctx, r.e))[0]!.id).not.toBe(id);
  });
  it("les fiches sans activité depuis plus longtemps que la durée de conservation sont rendues anonymes (A33-R4, G-54)", async () => {
    const r = await restaurant(), court = await restaurant({ reglages: { clients: { conservationMois: 6 } } });
    const vieille = await f.accueil.clients.creer(r.ctx, r.e, { nom: "Ancien client", email: adresse("ancien") });
    const recente = await f.accueil.clients.creer(r.ctx, r.e, { nom: "Client de l'an dernier", email: adresse("recent") });
    const unAn = await f.accueil.clients.creer(court.ctx, court.e, { nom: "Client de l'an dernier", email: adresse("unan") });
    await enBase(r, sql`UPDATE client_fiches SET derniere_activite_le = now() - interval '37 months' WHERE id = ${vieille}::uuid`);
    await enBase(r, sql`UPDATE client_fiches SET derniere_activite_le = now() - interval '12 months' WHERE id = ${recente}::uuid`);
    await enBase(court, sql`UPDATE client_fiches SET derniere_activite_le = now() - interval '12 months' WHERE id = ${unAn}::uuid`);
    expect((await f.accueil.entretien()).fichesAnonymisees).toBe(2);
    // 36 mois par défaut : la fiche d'un an reste ; avec un réglage de 6 mois, elle part
    expect((await f.accueil.clients.liste(r.ctx, r.e)).map((x) => x.id)).toEqual([recente]);
    expect(await f.accueil.clients.liste(court.ctx, court.e)).toEqual([]);
    expect((await journal(r, "client.anonymise"))[0]).toMatchObject({ cible: vieille, donnees: { raison: "duree-de-conservation" } });
    expect((await f.accueil.entretien()).fichesAnonymisees).toBe(0);
  });
  it("demande le droit qu'il faut, que l'app soit active, et ne montre jamais les clients d'un autre restaurant", async () => {
    const r = await restaurant(), autre = await restaurant(), sansApp = await restaurant({ apps: ["plan-de-salle"] });
    const id = await f.accueil.clients.creer(r.ctx, r.e, { nom: "Léa Martin", email: adresse("lea") });
    const serveur = await membre(r, "cuisine"); // la cuisine n'a pas le fichier des clients ; un serveur, lui, peut le lire
    expect((await refus(f.accueil.clients.liste(serveur, r.e))).code).toBe("droit-manquant");
    expect(await refus(f.accueil.clients.exporter(serveur, r.e, id))).toMatchObject({ code: "droit-manquant", detail: { droit: "clients.donnees" } });
    expect((await refus(f.accueil.reservations.reserver(serveur, r.e, { nom: "X", couverts: 2, date: jour(7), heure: "20:00" }))).code).toBe("droit-manquant");
    expect((await refus(f.accueil.file.inscrire(serveur, r.e, { nom: "X", couverts: 2 }))).code).toBe("droit-manquant");
    expect((await refus(f.accueil.clients.fiche(autre.ctx, autre.e, id))).statut).toBe(404);
    expect((await refus(f.accueil.clients.liste(autre.ctx, r.e))).statut).toBe(404);
    expect(await f.accueil.clients.liste(sansApp.ctx, sansApp.e)).toBeTruthy(); // le fichier Clients fait partie du socle : il est toujours là
    expect((await refus(f.accueil.reservations.carnet(sansApp.ctx, sansApp.e))).code).toBe("app-coupee");
    expect((await refus(f.accueil.file.liste(sansApp.ctx, sansApp.e))).code).toBe("app-coupee");
    // la base sépare les restaurants : sans compte, les tables de l'accueil sont vides
    for (const t of ["client_fiches", "client_identifiants", "resa_reservations", "file_inscriptions", "client_acces_publics"]) expect((await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT 1 FROM ${sql.identifier(t)}`))).rows).toEqual([]);
  });
});

describe("les Réservations (A11)", () => {
  it("ne propose une heure que s'il reste une table de la bonne taille pendant tout le repas, et propose autre chose quand c'est plein (A11-R1, F2, F13)", async () => {
    const r = await restaurant(), date = jour(7);
    const libres = async (couverts: number) => (await f.accueil.reservations.creneauxPublics(r.jeton, date, couverts)).creneaux.filter((c) => c.libre).map((c) => c.heure);
    expect(await libres(2)).toEqual(["12:00", "12:15", "12:30", "12:45", "13:00", "13:15", "13:30", "19:00", "19:15", "19:30", "19:45", "20:00", "20:15", "20:30", "20:45", "21:00", "21:15", "21:30"]);
    // trois réservations pour deux à 20:00 : la table de 2, puis celle de 4, puis celle de 6
    for (let i = 0; i < 3; i++) await enLigne(r, { date });
    const carnet = await f.accueil.reservations.carnet(r.ctx, r.e, date);
    expect(carnet).toMatchObject({ date, couverts: 6 });
    expect(carnet.reservations.map((x) => x.table!.nom).sort()).toEqual(["T1", "T2", "T3"]);
    expect(carnet.reservations[0]).toMatchObject({ heure: "20:00", etat: "confirmee", origine: "en-ligne", couverts: 2 });
    // un repas à deux dure 90 minutes : plus rien de 19:00 à 21:15, mais 21:30 est libre (les tables se libèrent à 21:30)
    expect((await libres(2)).filter((h) => h >= "19:00")).toEqual(["21:30"]);
    const plein = await refus(enLigne(r, { date }));
    expect(plein).toMatchObject({ statut: 409, code: "creneau-complet", detail: { autres: ["21:30", "13:30", "13:15"], listeAttente: true } });
    expect(plein.message).toBe("Il n'y a plus de table pour 2 personnes à 20:00. Heures encore libres : 21:30, 13:30, 13:15. Vous pouvez aussi vous inscrire sur la liste d'attente.");
    // la taille compte : cinq personnes n'ont que la table de 6, prise jusqu'à 21:30
    expect((await libres(5)).filter((h) => h >= "19:00")).toEqual(["21:30"]);
    expect((await f.accueil.reservations.creneauxPublics(r.jeton, date, 2)).duree).toBe(90);
  });
  it("une réservation n'est possible que pendant un service ouvert, pour l'équipe comme pour le client (M6-1, M6-2)", async () => {
    const r = await restaurant(), date = jour(7), saisie = { nom: "Dupont", couverts: 2, date };
    expect(await refus(f.accueil.reservations.reserver(r.ctx, r.e, { ...saisie, heure: "16:00" }))).toMatchObject({ code: "ferme", message: "Le restaurant n'est pas ouvert à cette heure. Choisissez une heure pendant un service." });
    expect((await refus(f.accueil.reservations.reserver(r.ctx, r.e, { ...saisie, heure: "22:00" }))).code).toBe("trop-tard-dans-le-service");
    expect((await refus(f.accueil.reservations.reserver(r.ctx, r.e, { ...saisie, date: jour(-1), heure: "20:00" }))).code).toBe("creneau-passe");
    expect((await refus(f.accueil.reservations.reserver(r.ctx, r.e, { ...saisie, date: "2026-02-31", heure: "20:00" }))).code).toBe("date-invalide");
    expect((await refus(f.accueil.reservations.reserver(r.ctx, r.e, { ...saisie, heure: "20h" }))).code).toBe("heure-invalide");
    expect((await refus(f.accueil.reservations.reserver(r.ctx, r.e, { ...saisie, couverts: 0, heure: "20:00" }))).code).toBe("couverts-invalides");
    // une fermeture exceptionnelle ferme les réservations ce jour-là, et dit pourquoi
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { fermetures: [{ du: date, au: date, raison: "Soirée privée" }] } });
    expect((await refus(enLigne(r, { date }))).message).toBe("Le restaurant est fermé ce jour-là (Soirée privée). Choisissez une autre date.");
    expect(await f.accueil.reservations.creneauxPublics(r.jeton, date, 2)).toMatchObject({ creneaux: [], message: "Le restaurant est fermé ce jour-là (Soirée privée). Choisissez une autre date." });
    // tant que les horaires ne sont pas saisis, on ne réserve pas : mieux vaut le dire que se tromper
    const sansHoraires = await restaurant({ horaires: null });
    expect((await refus(enLigne(sansHoraires))).code).toBe("horaires-manquants");
    expect((await f.accueil.reservations.creneaux(sansHoraires.ctx, sansHoraires.e, date, 2)).message).toContain("Indiquez-les dans les réglages");
  });
  it("en ligne : un groupe trop grand, une date trop lointaine ou une demande sans coordonnée sont refusés en disant quoi faire", async () => {
    const r = await restaurant({ reglages: { reservations: { groupeMaxEnLigne: 5, horizonJours: 30 } } });
    expect(await refus(enLigne(r, { couverts: 6 }))).toMatchObject({ code: "groupe-trop-grand", message: "En ligne, on réserve pour 5 personnes au plus. Pour un groupe plus grand, appelez le restaurant au 02 511 22 33." });
    expect((await refus(enLigne(r, { date: jour(45) }))).message).toBe("Les réservations ouvrent 30 jours à l'avance. Choisissez une date plus proche.");
    expect((await refus(enLigne(r, { email: null }))).code).toBe("coordonnees-manquantes");
    expect((await refus(enLigne(r, { nom: "  " }))).code).toBe("nom-manquant");
    // l'équipe, elle, peut prendre un groupe de six
    expect(await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Groupe", couverts: 6, date: jour(45), heure: "20:00" })).toMatchObject({ etat: "confirmee", table: { nom: "T3" }, origine: "equipe" });
    expect(await f.accueil.reservations.page(r.jeton)).toMatchObject({ restaurant: { nom: "Le Comptoir des Halles", telephone: "02 511 22 33" }, reservations: { groupeMax: 5, horizonJours: 30, garantie: null }, fileDAttente: { groupeMax: 8 } });
  });
  it("la base refuse deux réservations de la même table au même moment (A11-C2)", async () => {
    const r = await restaurant({ tables: [2] }), table = r.tables.T1!;
    const inserer = (debut: string, fin: string, etat = "confirmee") => enBase(r, sql`INSERT INTO resa_reservations (compte_id, etablissement_id, table_id, nom, couverts, debut, fin, etat, origine)
      VALUES (${r.compteId}::uuid, ${r.e}::uuid, ${etat === "annulee" ? null : table}::uuid, 'Écrit sans passer par le code', 2, now() + ${debut}::interval, now() + ${fin}::interval, ${etat}, 'equipe')`);
    await inserer("24 hours", "25 hours 30 minutes");
    // même table, heures qui se croisent : refusé par la contrainte, même si le code ne vérifiait rien
    expect(codePg(await inserer("25 hours", "26 hours 30 minutes").catch((x) => x))).toBe("23P01");
    expect(codePg(await inserer("23 hours", "24 hours 1 minute").catch((x) => x))).toBe("23P01");
    // à la suite, c'est permis ; et une réservation annulée ne bloque rien
    await inserer("25 hours 30 minutes", "27 hours");
    await inserer("24 hours", "25 hours 30 minutes", "annulee");
    // une réservation confirmée a forcément une table
    expect(codePg(await enBase(r, sql`UPDATE resa_reservations SET table_id = NULL WHERE etat = 'confirmee'`).catch((x) => x))).toBe("23514");
  });
  it("six clients demandent la dernière table au même instant : un seul l'obtient (A11-C2)", async () => {
    const r = await restaurant({ tables: [2] });
    const essais = await Promise.allSettled([1, 2, 3, 4, 5, 6].map(() => enLigne(r)));
    expect(essais.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    for (const x of essais) if (x.status === "rejected") expect(x.reason).toMatchObject({ code: "creneau-complet" });
    expect((await f.accueil.reservations.carnet(r.ctx, r.e, jour(7))).reservations).toHaveLength(1);
  });
  it("le client modifie ou annule par un lien à usage unique, sans compte (A11-F9)", async () => {
    const r = await restaurant(), email = adresse("lien");
    const resa = await enLigne(r, { email, accords: { email: true }, demandes: "Anniversaire" });
    // le lien est dans l'e-mail de confirmation, qui vient du restaurant
    const [confirmation] = await messages(email);
    expect(confirmation!.corps).toContain(`https://clients.exemple/r/${r.jeton}/reservation/${resa.lien}`);
    expect(confirmation!.corps).toContain("Votre table est réservée chez Le Comptoir des Halles.");
    expect(confirmation!.corps).toContain("pour 2 personnes");
    expect(confirmation!.corps).not.toMatch(/!/);
    // relire sa réservation ne consomme pas le lien
    for (let i = 0; i < 2; i++) expect(await f.accueil.reservations.voirParLien(r.jeton, resa.lien)).toMatchObject({ nom: "Léa Martin", couverts: 2, date: jour(7), heure: "20:00", etat: "confirmee", demandes: "Anniversaire", modifiable: true });
    // modifier : quatre personnes à 20:30 ; le lien a servi, un nouveau est rendu et envoyé
    const modifiee = await f.accueil.reservations.modifierParLien(r.jeton, resa.lien, { couverts: 4, heure: "20:30" });
    expect(modifiee).toMatchObject({ couverts: 4, heure: "20:30", etat: "confirmee" });
    expect(modifiee.lien).not.toBe(resa.lien);
    expect(await refus(f.accueil.reservations.voirParLien(r.jeton, resa.lien))).toMatchObject({ statut: 404, code: "lien-invalide" });
    expect((await refus(f.accueil.reservations.annulerParLien(r.jeton, resa.lien))).code).toBe("lien-invalide");
    const carnet = await f.accueil.reservations.carnet(r.ctx, r.e, jour(7));
    expect(carnet.reservations).toHaveLength(1);
    expect(carnet.reservations[0]).toMatchObject({ couverts: 4, heure: "20:30", table: { nom: "T2" } });
    expect((await messages(email))[1]).toMatchObject({ sujet: "Votre réservation chez Le Comptoir des Halles est modifiée" });
    expect((await messages(email))[1]!.corps).toContain(modifiee.lien);
    // une modification impossible ne change rien, et le lien reste bon
    expect(await refus(f.accueil.reservations.modifierParLien(r.jeton, modifiee.lien, { couverts: 12 }))).toMatchObject({ code: "groupe-trop-grand" });
    expect((await refus(f.accueil.reservations.modifierParLien(r.jeton, modifiee.lien, { heure: "16:00" }))).code).toBe("ferme");
    // le lien d'un autre restaurant ne donne rien
    const autre = await restaurant();
    expect((await refus(f.accueil.reservations.voirParLien(autre.jeton, modifiee.lien))).code).toBe("lien-invalide");
    expect((await refus(f.accueil.reservations.voirParLien("inconnu", modifiee.lien))).statut).toBe(404);
    // annuler : la table est rendue, le lien ne sert plus
    expect(await f.accueil.reservations.annulerParLien(r.jeton, modifiee.lien)).toEqual({ etat: "annulee", garantie: null });
    expect((await refus(f.accueil.reservations.annulerParLien(r.jeton, modifiee.lien))).code).toBe("lien-invalide");
    expect((await f.accueil.reservations.carnet(r.ctx, r.e, jour(7))).reservations[0]).toMatchObject({ etat: "annulee" });
    expect((await messages(email))[2]).toMatchObject({ sujet: "Votre réservation chez Le Comptoir des Halles est annulée" });
  });
  it("l'équipe marque « arrivé », « absent », « annulé », et la fiche s'affiche à l'arrivée (A11-F11, A33-F9)", async () => {
    const r = await restaurant(), email = adresse("etat");
    const ficheId = await f.accueil.clients.creer(r.ctx, r.e, { nom: "Nora Lefèvre", email, allergies: "Crustacés", etiquettes: ["habitué"] });
    const resa = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Lefèvre", couverts: 2, date: jour(7), heure: "20:00", email });
    // pas d'absence avant l'heure : si le client a prévenu, c'est une annulation
    expect(await refus(f.accueil.reservations.marquer(r.ctx, r.e, resa.id, "absente"))).toMatchObject({ code: "pas-encore-l-heure" });
    const arrivee = await f.accueil.reservations.marquer(r.ctx, r.e, resa.id, "arrivee");
    expect(arrivee).toMatchObject({ etat: "arrivee", client: { id: ficheId, nom: "Nora Lefèvre", allergies: "Crustacés", etiquettes: ["habitué"], visites: 1, absences: 0, signale: false } });
    // une erreur se corrige ; une réservation arrivée garde sa table
    expect(await f.accueil.reservations.marquer(r.ctx, r.e, resa.id, "confirmee")).toMatchObject({ etat: "confirmee", table: { nom: "T1" } });
    await reculer(r, resa.id);
    expect(await f.accueil.reservations.marquer(r.ctx, r.e, resa.id, "absente")).toMatchObject({ etat: "absente", client: { absences: 1, visites: 0 } });
    expect((await refus(f.accueil.reservations.marquer(r.ctx, r.e, resa.id, "arrivee"))).code).toBe("etat-impossible");
    expect((await refus(f.accueil.reservations.modifier(r.ctx, r.e, resa.id, { heure: "21:00" }))).code).toBe("reservation-terminee");
    const autre = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Autre", couverts: 2, date: jour(7), heure: "12:30" });
    expect(await f.accueil.reservations.marquer(r.ctx, r.e, autre.id, "annulee")).toMatchObject({ etat: "annulee" });
    expect((await refus(f.accueil.reservations.marquer(r.ctx, r.e, autre.id, "arrivee"))).message).toBe("Cette réservation est annulée. Prenez-en une nouvelle.");
    expect((await journal(r, "reservation.absente")).map((x) => x.cible)).toEqual([resa.id]);
    expect((await journal(r, "reservation.annulee")).map((x) => x.cible)).toEqual([autre.id]);
  });
  it("un client absent plusieurs fois est signalé à l'équipe (A11-R4)", async () => {
    const r = await restaurant(), email = adresse("absent");
    const absence = async () => {
      const resa = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Paul Girard", couverts: 2, date: jour(7), heure: "20:00", email });
      await reculer(r, resa.id);
      return f.accueil.reservations.marquer(r.ctx, r.e, resa.id, "absente");
    };
    expect((await absence()).client).toMatchObject({ absences: 1, signale: false });
    expect((await absence()).client).toMatchObject({ absences: 2, signale: true });
    // à la réservation suivante, en ligne, l'équipe le voit dans le carnet et sur la fiche
    await enLigne(r, { nom: "Paul Girard", email, date: jour(8) });
    expect((await f.accueil.reservations.carnet(r.ctx, r.e, jour(8))).reservations[0]!.client).toMatchObject({ absences: 2, signale: true });
    expect((await f.accueil.clients.liste(r.ctx, r.e))[0]).toMatchObject({ absences: 2, signale: true });
    // le seuil est un réglage du restaurant
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { reservations: { absencesSignalees: 3 } } });
    expect((await f.accueil.clients.liste(r.ctx, r.e))[0]).toMatchObject({ absences: 2, signale: false });
  });
  it("quand c'est plein, le client s'inscrit sur la liste d'attente ; une annulation lui donne la table (A11-F5)", async () => {
    const r = await restaurant({ tables: [2] }), premier = adresse("premier"), attente = adresse("attente"), second = adresse("second");
    const a = await enLigne(r, { email: premier });
    const b = await enLigne(r, { email: attente, nom: "Zoé Blanc", listeAttente: true, accords: { email: true } });
    expect(b).toMatchObject({ etat: "en-attente", confirmationEnvoyee: true });
    const c = await enLigne(r, { email: second, listeAttente: true });
    expect((await messages(attente))[0]).toMatchObject({ sujet: "Vous êtes sur la liste d'attente de Le Comptoir des Halles" });
    let carnet = await f.accueil.reservations.carnet(r.ctx, r.e, jour(7));
    expect(carnet).toMatchObject({ couverts: 2, reservations: [{ email: premier }], attente: [{ email: attente, table: null }, { email: second }] });
    expect((await refus(f.accueil.reservations.marquer(r.ctx, r.e, carnet.attente[0]!.id, "arrivee"))).code).toBe("etat-impossible");
    // le premier annule : le premier inscrit de la liste d'attente obtient la table, et il est prévenu
    await f.accueil.reservations.annulerParLien(r.jeton, a.lien);
    carnet = await f.accueil.reservations.carnet(r.ctx, r.e, jour(7));
    expect(carnet.reservations.filter((x) => x.etat === "confirmee")).toMatchObject([{ email: attente, table: { nom: "T1" } }]);
    expect(carnet.attente).toMatchObject([{ email: second }]);
    const prevenu = (await messages(attente))[1]!;
    expect(prevenu.sujet).toBe("Une table s'est libérée chez Le Comptoir des Halles");
    // son ancien lien ne sert plus : le nouveau est dans le message
    expect((await refus(f.accueil.reservations.voirParLien(r.jeton, b.lien))).code).toBe("lien-invalide");
    const lien = prevenu.corps.match(/\/reservation\/(\S+)/)![1]!;
    expect(await f.accueil.reservations.voirParLien(r.jeton, lien)).toMatchObject({ etat: "confirmee", nom: "Zoé Blanc" });
    // celui qui attend encore peut quitter la liste par son lien
    expect(await f.accueil.reservations.annulerParLien(r.jeton, c.lien)).toMatchObject({ etat: "annulee" });
  });
  it("l'acompte ou l'empreinte de carte suit une politique d'annulation affichée avant de réserver (A11-R3, F4)", async () => {
    const r = await restaurant({ reglages: { reservations: { garantie: { sorte: "acompte", aPartirDe: 4, montantParCouvert: 1500, annulationGratuiteHeures: 48 } } } });
    // la politique est affichée avec les créneaux, avant toute réservation
    const { garantie } = await f.accueil.reservations.creneauxPublics(r.jeton, jour(7), 4);
    expect(garantie).toMatchObject({ sorte: "acompte", montant: 6000, annulationGratuiteHeures: 48 });
    expect(garantie!.politique).toContain("Il vous est rendu si vous annulez au moins 48 heures avant.");
    expect((await f.accueil.reservations.creneauxPublics(r.jeton, jour(7), 2)).garantie).toBeNull();
    expect((await f.accueil.reservations.page(r.jeton)).reservations!.garantie).toMatchObject({ sorte: "acompte", aPartirDe: 4, montantParCouvert: 1500 });
    // sans l'avoir acceptée, on ne réserve pas
    const sans = await refus(enLigne(r, { couverts: 4 }));
    expect(sans).toMatchObject({ code: "politique-a-accepter", detail: { garantie: { montant: 6000 } } });
    expect(sans.message).toContain("Acceptez ces conditions pour réserver.");
    const email = adresse("garantie");
    const resa = await enLigne(r, { couverts: 4, email, politiqueAcceptee: true, accords: { email: true } });
    // la politique acceptée est gardée avec la réservation, et rappelée dans la confirmation
    expect(resa.garantie).toMatchObject({ sorte: "acompte", montant: 6000, etat: "a-demander", politique: garantie!.politique });
    expect((await messages(email))[0]!.corps).toContain(garantie!.politique);
    // annulée à temps : l'acompte est à rendre
    expect(await f.accueil.reservations.annulerParLien(r.jeton, resa.lien)).toEqual({ etat: "annulee", garantie: { sorte: "acompte", montant: 6000, etat: "rendue" } });
    // annulée moins de 48 heures avant, ou client absent : il reste acquis
    const tard = await enLigne(r, { couverts: 4, date: jour(1), heure: "21:00", politiqueAcceptee: true });
    expect((await f.accueil.reservations.annulerParLien(r.jeton, tard.lien)).garantie).toMatchObject({ etat: "gardee" });
    const absent = await enLigne(r, { couverts: 4, date: jour(3), email, politiqueAcceptee: true });
    const id = await idDe(r, email);
    await reculer(r, id);
    expect((await f.accueil.reservations.marquer(r.ctx, r.e, id, "absente")).garantie).toMatchObject({ etat: "gardee" });
    expect(absent.garantie).toMatchObject({ etat: "a-demander" });
    // une réservation prise par l'équipe au téléphone n'a pas de garantie : la politique n'a pas pu être affichée
    expect((await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Par téléphone", couverts: 4, date: jour(9), heure: "20:00" })).garantie).toBeNull();
  });
  it("écrit le rappel au bon moment, une seule fois, par les canaux choisis et seulement avec l'accord du client (A11-F3)", async () => {
    const r = await restaurant({ reglages: { reservations: { rappel: { heuresAvant: 24, canaux: ["email", "sms"] } } } });
    const tout = adresse("rappel"), tel = "+32479" + String(Date.now()).slice(-6), sansAccord = adresse("muet"), loin = adresse("loin");
    await enLigne(r, { email: tout, telephone: tel, accords: { email: true, sms: true } });
    await enLigne(r, { email: sansAccord, heure: "20:30" });
    await enLigne(r, { email: loin, date: jour(9), accords: { email: true } });
    // pas encore l'heure : rien
    expect((await f.accueil.entretien()).rappels).toBe(0);
    // les deux premières sont maintenant dans 20 heures
    for (const email of [tout, sansAccord]) await enBase(r, sql`UPDATE resa_reservations SET debut = now() + interval '20 hours', fin = now() + interval '21 hours 30 minutes', cree_le = now() - interval '5 days' WHERE id = ${await idDe(r, email)}::uuid`);
    expect((await f.accueil.entretien()).rappels).toBe(2);
    const parEmail = (await messages(tout)).at(-1)!;
    expect(parEmail).toMatchObject({ canal: "email", expediteur: "Le Comptoir des Halles", sujet: "Rappel : votre table chez Le Comptoir des Halles" });
    expect(parEmail.corps).toContain("Nous vous attendons chez Le Comptoir des Halles");
    expect(await messages(tel)).toMatchObject([{ canal: "sms", expediteur: "Le Comptoir des Halles" }]);
    expect(await messages(sansAccord)).toEqual([]);
    expect(await messages(loin)).toHaveLength(1); // sa confirmation seulement
    expect((await f.accueil.entretien()).rappels).toBe(0);
    // une réservation prise la veille au soir pour le lendemain midi vient d'être confirmée : pas de rappel en plus
    const proche = adresse("proche");
    await enLigne(r, { email: proche, date: jour(1), heure: "21:30", accords: { email: true } });
    expect((await f.accueil.entretien()).rappels).toBe(0);
  });
  it("l'équipe tient le carnet : elle choisit la table, la change, et modifie une réservation (A11-F7, F8, F10)", async () => {
    const r = await restaurant();
    const resa = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Famille Henry", couverts: 4, date: jour(7), heure: "12:30", telephone: "0478 55 66 77", demandes: "Chaise haute, terrasse", tableId: r.tables.T3 });
    expect(resa).toMatchObject({ table: { nom: "T3" }, demandes: "Chaise haute, terrasse", origine: "equipe", telephone: "+32478556677" });
    // une table trop petite demande une confirmation
    expect(await refus(f.accueil.reservations.placer(r.ctx, r.e, resa.id, r.tables.T1!))).toMatchObject({ code: "table-trop-petite", message: "La table T1 a 2 places, pour 4 personnes. Choisissez une table plus grande, ou confirmez ce choix." });
    expect(await f.accueil.reservations.placer(r.ctx, r.e, resa.id, r.tables.T1!, { forcer: true })).toMatchObject({ table: { nom: "T1" } });
    // une table déjà réservée à cette heure est refusée
    const autre = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Dupont", couverts: 2, date: jour(7), heure: "13:00" });
    expect(autre.table).toMatchObject({ nom: "T2" });
    expect((await refus(f.accueil.reservations.placer(r.ctx, r.e, autre.id, r.tables.T1!))).code).toBe("table-deja-reservee");
    expect((await refus(f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Encore", couverts: 2, date: jour(7), heure: "13:15", tableId: r.tables.T2 }))).code).toBe("table-deja-reservee");
    // modifier : six personnes le soir ; la réservation reçoit une table qui convient
    expect(await f.accueil.reservations.modifier(r.ctx, r.e, resa.id, { couverts: 6, heure: "20:00", nom: "Famille Henry-Dubois" })).toMatchObject({ nom: "Famille Henry-Dubois", couverts: 6, heure: "20:00", table: { nom: "T3" } });
    expect(await f.accueil.reservations.modifier(r.ctx, r.e, autre.id, { demandes: "Anniversaire" })).toMatchObject({ demandes: "Anniversaire", heure: "13:00", table: { nom: "T2" } });
    expect((await f.accueil.reservations.carnet(r.ctx, r.e, jour(7))).reservations.map((x) => `${x.heure} ${x.nom}`)).toEqual(["13:00 Dupont", "20:00 Famille Henry-Dubois"]);
    expect((await refus(f.accueil.reservations.reservation(r.ctx, r.e, r.tables.T1!))).statut).toBe(404);
  });
  it("garde ce que le client a dépensé à sa table, pour l'historique de sa fiche (A33-F2, M7-4)", async () => {
    const r = await restaurant(), email = adresse("depense");
    const plat = await f.carte.creerPlat(r.ctx, r.e, { nom: "Blanquette de veau", prixSurPlace: 1700 });
    const resa = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Inès Caron", couverts: 2, date: jour(7), heure: "20:00", email });
    await reculer(r, resa.id, 10);
    await f.accueil.reservations.marquer(r.ctx, r.e, resa.id, "arrivee");
    const c = await f.plan.ouvrir(r.ctx, r.e, resa.table!.id, 2);
    await f.commandes.ajouter(r.ctx, r.e, c, { platId: plat, quantite: 2 });
    await f.commandes.envoyer(r.ctx, r.e, c);
    await distribuer();
    await f.addition.encaisser(r.ctx, r.e, c, { montant: 3400 });
    await f.plan.liberer(r.ctx, r.e, c);
    await distribuer();
    const fiche = await f.accueil.clients.fiche(r.ctx, r.e, resa.client!.id);
    expect(fiche).toMatchObject({ visites: 1, depenses: 3400, historique: [{ sorte: "reservation", etat: "arrivee", depense: 3400, couverts: 2 }] });
  });
});

describe("la réservation en ligne, par HTTP, sans compte (A11-C1)", () => {
  let app: INestApplication;
  beforeAll(async () => { app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication(); await app.init(); });
  afterAll(() => app.close());
  const http = () => request(app.getHttpServer());

  it("un client réserve en trois appels, sans session ni compte, puis annule par son lien", async () => {
    const r = await restaurant(), date = jour(7), debut = Date.now();
    const page = await http().get(`/r/${r.jeton}`);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ restaurant: { nom: "Le Comptoir des Halles" }, reservations: { groupeMax: 8 } });
    const creneaux = await http().get(`/r/${r.jeton}/creneaux`).query({ date, couverts: 2 });
    expect(creneaux.body.creneaux).toContainEqual({ heure: "20:00", libre: true });
    const resa = await http().post(`/r/${r.jeton}/reservations`).send({ nom: "Léa Martin", couverts: 2, date, heure: "20:00", email: adresse("http"), demandes: "Terrasse", accords: { email: true } });
    expect(resa.status).toBe(201);
    expect(resa.body).toMatchObject({ etat: "confirmee", date, heure: "20:00", couverts: 2, confirmationEnvoyee: true, modifiable: true });
    expect(Date.now() - debut).toBeLessThan(60_000);
    // la réponse ne dit rien de la salle ni des autres clients
    expect(Object.keys(resa.body).sort()).toEqual(["confirmationEnvoyee", "couverts", "date", "demandes", "etat", "garantie", "heure", "lien", "modifiable", "nom", "restaurant"]);
    // une demande mal formée, un établissement inconnu, un créneau complet : chaque refus dit quoi faire
    expect((await http().post(`/r/${r.jeton}/reservations`).send({ nom: "X" })).body).toMatchObject({ code: "requete-invalide" });
    expect((await http().get(`/r/nimporte-quoi`)).status).toBe(404);
    const modifiee = await http().patch(`/r/${r.jeton}/reservations/${resa.body.lien}`).send({ heure: "21:00" });
    expect(modifiee.body).toMatchObject({ heure: "21:00" });
    expect((await http().get(`/r/${r.jeton}/reservations/${resa.body.lien}`)).status).toBe(404);
    expect((await http().delete(`/r/${r.jeton}/reservations/${modifiee.body.lien}`)).body).toMatchObject({ etat: "annulee" });
    // côté équipe, les mêmes routes demandent une session
    expect((await http().get(`/etablissements/${r.e}/reservations`)).status).toBe(401);
    expect((await http().get(`/etablissements/${r.e}/clients`)).status).toBe(401);
    expect((await http().get(`/etablissements/${r.e}/file-d-attente`)).status).toBe(401);
  });
  it("une app coupée ne répond plus aux clients, et la page le dit", async () => {
    const r = await restaurant();
    await f.socle.apps.couper(r.ctx, r.e, "reservations");
    expect((await http().get(`/r/${r.jeton}`)).body).toMatchObject({ reservations: null, fileDAttente: { groupeMax: 8 } });
    const refuse = await http().get(`/r/${r.jeton}/creneaux`).query({ date: jour(7), couverts: 2 });
    expect(refuse.status).toBe(409);
    expect(refuse.body.code).toBe("app-coupee");
  });
});

describe("la File d'attente (A16)", () => {
  /** Un restaurant ouvert en continu, deux tables (2 et 4 places) occupées, et des repas terminés d'une heure pour donner le rythme. */
  async function plein() {
    const r = await restaurant({ tables: [2, 4], horaires: TOUTE_LA_JOURNEE });
    for (const t of [r.tables.T1!, r.tables.T2!]) for (let i = 0; i < 3; i++)
      await enBase(r, sql`INSERT INTO commandes (compte_id, etablissement_id, table_id, numero, ouverte_le, fermee_le) VALUES (${r.compteId}::uuid, ${r.e}::uuid, ${t}::uuid, ${i + 1}, now() - interval '5 hours', now() - interval '4 hours')`);
    const c2 = await f.plan.ouvrir(r.ctx, r.e, r.tables.T1!, 2), c4 = await f.plan.ouvrir(r.ctx, r.e, r.tables.T2!, 4);
    return { r, c2, c4 };
  }
  it("le client s'inscrit sur place ou en scannant le code, voit sa place et son temps d'attente, et peut annuler (A16-F1, F2, F5, F6)", async () => {
    const { r } = await plein(), tel = telephone();
    expect(await f.accueil.file.adresse(r.ctx, r.e)).toEqual({ jeton: r.jeton, url: `https://clients.exemple/r/${r.jeton}/file` });
    // avant de s'inscrire : personne n'attend, une table de 2 se libère dans une heure environ (rythme réel : des repas d'une heure)
    expect(await f.accueil.file.apercu(r.jeton, 2)).toMatchObject({ groupes: 0, couverts: 2, attenteEstimee: 60, groupeMax: 8 });
    const a = await f.accueil.file.inscrire(r.ctx, r.e, { nom: "Famille Henry", couverts: 4 });
    expect(a).toMatchObject({ nom: "Famille Henry", couverts: 4, etat: "en-attente", origine: "equipe", position: 1, attenteEstimee: 60, table: null, client: null });
    const b = await f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Léa", couverts: 2, telephone: tel, accordSms: true });
    expect(b).toMatchObject({ nom: "Léa", etat: "en-attente", position: 2, devant: 1, attenteEstimee: 60, table: null });
    const c = await f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Tom", couverts: 2 });
    // Tom passe après Léa sur la table de 2 : une heure de plus
    expect(c).toMatchObject({ position: 3, devant: 2, attenteEstimee: 120 });
    expect(await f.accueil.file.suivre(r.jeton, c.suivi)).toMatchObject({ nom: "Tom", position: 3, attenteEstimee: 120, delaiMinutes: 10 });
    // la liste du jour côté salle
    const liste = await f.accueil.file.liste(r.ctx, r.e);
    expect(liste.attente.map((x) => [x.nom, x.position, x.origine])).toEqual([["Famille Henry", 1, "equipe"], ["Léa", 2, "client"], ["Tom", 3, "client"]]);
    expect(liste).toMatchObject({ prevenus: [], tablesLibres: [] });
    // Léa annule : Tom avance d'une place
    await f.accueil.file.quitter(r.jeton, b.suivi);
    expect(await f.accueil.file.suivre(r.jeton, c.suivi)).toMatchObject({ position: 2, devant: 1, attenteEstimee: 60 });
    expect(await f.accueil.file.suivre(r.jeton, b.suivi)).toMatchObject({ etat: "annulee", position: 0, attenteEstimee: null });
    expect((await refus(f.accueil.file.quitter(r.jeton, b.suivi))).code).toBe("inscription-terminee");
    expect(await refus(f.accueil.file.suivre(r.jeton, "inconnu"))).toMatchObject({ statut: 404, code: "suivi-invalide" });
    // refus qui disent quoi faire
    expect((await refus(f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Groupe", couverts: 9 }))).message).toBe("La file d'attente accueille des groupes de 8 personnes au plus. Pour un groupe plus grand, adressez-vous à l'accueil.");
    expect((await refus(f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Six", couverts: 6 }))).code).toBe("aucune-table");
    expect((await refus(f.accueil.file.inscrireEnLigne(r.jeton, { nom: "", couverts: 2 }))).code).toBe("nom-manquant");
    await f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Léa", couverts: 2, telephone: tel });
    expect((await refus(f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Léa encore", couverts: 2, telephone: tel }))).code).toBe("deja-inscrit");
  });
  it("le temps d'attente vient du rythme réel des tables, pas d'un chiffre fixe (A16-R1)", async () => {
    const { r } = await plein();
    expect((await f.accueil.file.apercu(r.jeton, 2)).attenteEstimee).toBe(60);
    // les derniers repas ont duré deux heures : l'estimation suit
    for (let i = 0; i < 8; i++) await enBase(r, sql`INSERT INTO commandes (compte_id, etablissement_id, table_id, numero, ouverte_le, fermee_le) VALUES (${r.compteId}::uuid, ${r.e}::uuid, ${r.tables.T1}::uuid, ${10 + i}, now() - interval '3 hours', now() - interval '1 hour')`);
    expect((await f.accueil.file.apercu(r.jeton, 2)).attenteEstimee).toBe(120);
    // un restaurant qui n'a encore terminé aucun repas ne promet rien
    const neuf = await restaurant({ tables: [2], horaires: TOUTE_LA_JOURNEE });
    await f.plan.ouvrir(neuf.ctx, neuf.e, neuf.tables.T1!, 2);
    expect((await f.accueil.file.apercu(neuf.jeton, 2)).attenteEstimee).toBeNull();
    expect(await f.accueil.file.inscrire(neuf.ctx, neuf.e, { nom: "Premier", couverts: 2 })).toMatchObject({ position: 1, attenteEstimee: null });
  });
  it("dès qu'une table de la bonne taille est libérée, le client reçoit son SMS (A16-C1, F3, F7)", async () => {
    const { r, c2, c4 } = await plein(), telLea = "+32471" + String(Date.now()).slice(-6), telTom = "+32472" + String(Date.now()).slice(-6);
    const henry = await f.accueil.file.inscrire(r.ctx, r.e, { nom: "Famille Henry", couverts: 4 });
    const lea = await f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Léa", couverts: 2, telephone: telLea, accordSms: true });
    const tom = await f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Tom", couverts: 2, telephone: telTom }); // n'a pas donné son accord pour les SMS
    // la table de 2 se libère : trop petite pour la famille, qui est première ; elle va à Léa
    await f.plan.liberer(r.ctx, r.e, c2);
    await distribuer();
    const [sms] = await messages(telLea);
    expect(sms).toMatchObject({ canal: "sms", expediteur: "Le Comptoir des Halles", corps: "Le Comptoir des Halles : votre table est prête. Présentez-vous à l'accueil dans les 10 minutes. Passé ce délai, elle est proposée au groupe suivant." });
    const suivi = await f.accueil.file.suivre(r.jeton, lea.suivi);
    expect(suivi).toMatchObject({ etat: "prevenue", position: 0, table: "T1", attenteEstimee: 0 });
    expect(suivi.expireLe!.getTime() - Date.now()).toBeGreaterThan(9 * 60_000);
    let liste = await f.accueil.file.liste(r.ctx, r.e);
    expect(liste.prevenus).toMatchObject([{ nom: "Léa", table: { nom: "T1" }, client: { nom: "Léa" } }]);
    expect(liste.attente.map((x) => [x.nom, x.position])).toEqual([["Famille Henry", 1], ["Tom", 2]]);
    // la table tenue pour Léa n'est proposée à personne d'autre
    expect(liste.tablesLibres).toEqual([]);
    expect((await refus(f.accueil.file.prevenir(r.ctx, r.e, liste.attente[1]!.id, r.tables.T1))).code).toBe("table-occupee");
    // Léa s'installe ; la table de 4 se libère : la famille est prévenue (sans téléphone, l'équipe l'appelle)
    await f.accueil.file.installer(r.ctx, r.e, liste.prevenus[0]!.id);
    await f.plan.liberer(r.ctx, r.e, c4);
    await distribuer();
    liste = await f.accueil.file.liste(r.ctx, r.e);
    expect(liste.prevenus).toMatchObject([{ id: henry.id, table: { nom: "T2" } }]);
    // la table de Léa lui reste tenue le temps qu'un serveur l'ouvre : Tom attend encore
    expect(liste.attente.map((x) => [x.nom, x.position])).toEqual([["Tom", 1]]);
    expect(liste.tablesLibres).toEqual([]);
    // Léa a mangé, sa table se libère : Tom est prévenu, mais il n'a pas donné son accord, aucun SMS ne lui est écrit
    const repas = await f.plan.ouvrir(r.ctx, r.e, r.tables.T1!, 2);
    await f.plan.liberer(r.ctx, r.e, repas);
    await distribuer();
    expect(await f.accueil.file.suivre(r.jeton, tom.suivi)).toMatchObject({ etat: "prevenue", table: "T1" });
    expect(await messages(telTom)).toEqual([]);
    liste = await f.accueil.file.liste(r.ctx, r.e);
    expect(liste.aujourdhui).toEqual({ installes: 1, annules: 0, expires: 0 });
    // la visite de Léa compte sur sa fiche
    expect((await f.accueil.clients.liste(r.ctx, r.e, { recherche: "Léa" }))[0]).toMatchObject({ visites: 1, telephone: telLea });
  });
  it("un client prévenu qui ne se présente pas dans le délai laisse sa place au suivant (A16-R2)", async () => {
    const { r, c2 } = await plein(), telTom = "+32473" + String(Date.now()).slice(-6);
    const lea = await f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Léa", couverts: 2 });
    const tom = await f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Tom", couverts: 2, telephone: telTom, accordSms: true });
    await f.plan.liberer(r.ctx, r.e, c2);
    await distribuer();
    expect(await f.accueil.file.suivre(r.jeton, lea.suivi)).toMatchObject({ etat: "prevenue", table: "T1" });
    // dans le délai, rien ne bouge
    expect((await f.accueil.entretien()).placesPassees).toBe(0);
    expect(await f.accueil.file.suivre(r.jeton, tom.suivi)).toMatchObject({ etat: "en-attente", position: 1 });
    // le délai de Léa est passé
    await enBase(r, sql`UPDATE file_inscriptions SET expire_le = now() - interval '1 minute' WHERE etat = 'prevenue'`);
    expect((await f.accueil.entretien()).placesPassees).toBe(1);
    expect(await f.accueil.file.suivre(r.jeton, lea.suivi)).toMatchObject({ etat: "expiree", position: 0 });
    expect(await f.accueil.file.suivre(r.jeton, tom.suivi)).toMatchObject({ etat: "prevenue", table: "T1" });
    expect(await messages(telTom)).toHaveLength(1);
    // même sans l'entretien, le délai est appliqué dès que quelqu'un regarde la file
    await enBase(r, sql`UPDATE file_inscriptions SET expire_le = now() - interval '1 minute' WHERE etat = 'prevenue'`);
    expect(await f.accueil.file.liste(r.ctx, r.e)).toMatchObject({ prevenus: [], attente: [], tablesLibres: [{ nom: "T1" }], aujourdhui: { expires: 2 } });
    // le délai est un réglage du restaurant
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { fileAttente: { delaiMinutes: 3 } } });
    const zoe = await f.accueil.file.inscrire(r.ctx, r.e, { nom: "Zoé", couverts: 2 });
    const prevenue = await f.accueil.file.prevenir(r.ctx, r.e, zoe.id);
    expect(prevenue).toMatchObject({ etat: "prevenue", table: { nom: "T1" } });
    expect(prevenue.expireLe!.getTime() - Date.now()).toBeLessThan(3 * 60_000 + 1000);
    // elle renonce : sa place est annulée, la table redevient libre
    await f.accueil.file.annuler(r.ctx, r.e, zoe.id);
    expect((await f.accueil.file.liste(r.ctx, r.e)).tablesLibres).toMatchObject([{ nom: "T1" }]);
  });
  it("une table libre mais réservée dans l'heure n'est pas proposée à la file", async () => {
    const { r, c2 } = await plein();
    const resa = await f.accueil.reservations.reserver(r.ctx, r.e, { nom: "Réservé", couverts: 2, date: jour(7), heure: "20:00", tableId: r.tables.T1 });
    await enBase(r, sql`UPDATE resa_reservations SET debut = now() + interval '30 minutes', fin = now() + interval '2 hours' WHERE id = ${resa.id}::uuid`);
    const lea = await f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Léa", couverts: 2 });
    await f.plan.liberer(r.ctx, r.e, c2);
    await distribuer();
    expect(await f.accueil.file.suivre(r.jeton, lea.suivi)).toMatchObject({ etat: "en-attente", position: 1 });
    // la réservation est annulée : à la prochaine table libérée, Léa est prévenue
    await f.accueil.reservations.marquer(r.ctx, r.e, resa.id, "annulee");
    const c = await f.plan.ouvrir(r.ctx, r.e, r.tables.T1!, 2);
    await f.plan.liberer(r.ctx, r.e, c);
    await distribuer();
    expect(await f.accueil.file.suivre(r.jeton, lea.suivi)).toMatchObject({ etat: "prevenue", table: "T1" });
  });
  it("on ne s'inscrit pas en ligne quand le restaurant est fermé ; l'équipe, elle, le peut", async () => {
    const r = await restaurant({ tables: [2], horaires: TOUTE_LA_JOURNEE, reglages: { fermetures: [{ du: jour(-1), au: jour(1), raison: "Congés" }] } });
    expect(await refus(f.accueil.file.inscrireEnLigne(r.jeton, { nom: "Léa", couverts: 2 }))).toMatchObject({ code: "ferme", message: "Le restaurant est fermé pour le moment. Revenez pendant un service." });
    expect(await f.accueil.file.inscrire(r.ctx, r.e, { nom: "Léa", couverts: 2 })).toMatchObject({ position: 1, attenteEstimee: 0 });
  });
});
