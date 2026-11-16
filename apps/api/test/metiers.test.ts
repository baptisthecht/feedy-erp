/** Livraison (A07), Borne de commande (A46), Hôtels (A48), Site du restaurant (A13) : chaque règle codée a son test. */
import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ajouterJours, jourLocal, lundiDe } from "../src/apps/equipe/temps.js";
import type { LogicielHotelSimule } from "../src/apps/metiers/logiciel-hotel.js";
import { commandes } from "../src/apps/salle/schema.js";
import { prochainNumero } from "../src/apps/salle/outils.js";
import { PrestataireSimule } from "../src/apps/salle/prestataire.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { Refus } from "../src/socle/erreurs.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
const banque = new PrestataireSimule();
const courrier = new TransportMemoire();
const URL_PUBLIC = "https://exemple.feedy.test";
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
const TOUS_LES_JOURS = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), [["00:00", "23:59"]]]));
const FUSEAU = "Europe/Brussels";
const aujourdhui = () => jourLocal(new Date(), FUSEAU);

async function restaurant(apps: string[] = ["livraison", "planning", "borne", "hotels", "site", "reservations"]) {
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès", email: `metiers${++n}-${Date.now()}@exemple.be`, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of apps) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  await f.socle.comptes.regler(ctx, e, { reglages: { horaires: TOUS_LES_JOURS }, adresse: "3 rue des Halles", codePostal: "1000", ville: "Bruxelles", telephone: "+32 2 123 45 67" });
  const p = {
    burger: await f.carte.creerPlat(ctx, e, { nom: "Burger maison", prixSurPlace: 1500, prixEmporter: 1400, prixLivraison: 1600, poste: "chaud" }),
    eau: await f.carte.creerPlat(ctx, e, { nom: "Eau pétillante", prixSurPlace: 300, familleTva: "boisson", poste: "bar" }),
    frites: await f.carte.creerPlat(ctx, e, { nom: "Frites", prixSurPlace: 400, poste: "chaud" }),
  };
  const enLigne = (await f.socle.apps.actives(ctx, e)).includes("commande-en-ligne");
  if (enLigne) await f.enLigne.regler(ctx, e, { livraison: true, delaiPreparation: 0, delaiLivraison: 0, pasCreneau: 5, minimum: 1000, zones: [{ nom: "Centre", codesPostaux: ["1000", "1050"], frais: 300 }] });
  const { lien } = enLigne ? await f.enLigne.reglages(ctx, e) : { lien: "" };
  const roleLivreur = await f.socle.droits.creerRole(ctx, "Livreur");
  await f.socle.droits.reglerRole(ctx, roleLivreur, ["livraison.livrer"]);
  return { ...r, ctx, e, p, lien, roleLivreur };
}
type R = Awaited<ReturnType<typeof restaurant>>;
const contexteDe = async (r: R, email: string): Promise<Contexte> => {
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
};
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
  return contexteDe(r, email);
}
const lire = async <T>(r: R, requete: ReturnType<typeof sql>) => f.socle.base.pourCompte(r.compteId, async (tx) => (await tx.execute(requete)).rows as T[]);
const ids = async (r: R, commandeId: string) => (await lire<{ id: string }>(r, sql`SELECT id FROM commande_lignes WHERE commande_id = ${commandeId}::uuid`)).map((l) => l.id);
const prete = async (r: R, commandeId: string) => f.commandes.avancer(r.ctx, r.e, await ids(r, commandeId), "prete");
const courriers = async (email: string) => { await f.socle.messagerie.envoyer(500); return courrier.envoyes.filter((m) => m.destinataire === email); };

// ---------- Livraison
const client = () => ({ nom: "Camille Dupont", telephone: "0470 12 34 56", email: `camille${++n}-${Date.now()}@exemple.be` });
/** Une commande en ligne à livrer, payée, partie en cuisine. */
async function livraisonPayee(r: R) {
  const cl = client();
  const c = await f.enLigne.commander(r.lien, { mode: "livraison", lignes: [{ platId: r.p.burger }, { platId: r.p.eau }], client: cl, adresse: { rue: "12 rue Neuve", codePostal: "1000", ville: "Bruxelles" } });
  await f.enLigne.simuler(c.suivi, "reussi");
  await f.enLigne.confirmerPaiement(c.suivi);
  const x = (await f.enLigne.commandes(r.ctx, r.e)).find((y) => y.numero === c.numero)!;
  return { commandeId: x.id, numero: c.numero, email: cl.email, suiviEnLigne: c.suivi };
}
/** Une commande en livraison saisie par l'équipe, pas payée : on l'encaissera à la porte. */
async function livraisonAEncaisser(r: R, frais = 300) {
  return f.socle.base.pourCompte(r.compteId, async (tx) => {
    const [c] = await tx.insert(commandes).values({ compteId: r.compteId, etablissementId: r.e, canal: "livraison", numero: await prochainNumero(tx, r.e), clientNom: "Léa Martin", clientTelephone: "0471 11 22 33", adresseLivraison: "5 rue Haute, 1000 Bruxelles", fraisLivraison: frais }).returning();
    const a = await f.commandes.ajouterDans(tx, c!, { platId: r.p.burger }, { origine: "serveur" });
    await f.commandes.envoyerDans(tx, c!, [a], null);
    return { commandeId: c!.id, numero: c!.numero };
  });
}
async function livreur(r: R, nom = "Karim Benali") {
  const email = `livreur${++n}-${Date.now()}@exemple.be`;
  const ficheId = await f.equipe.creerFiche(r.ctx, r.e, { nom, telephone: "0470 00 00 00", acces: { email, roleId: r.roleLivreur } });
  const { id: livreurId } = await f.metiers.livraison.ajouterLivreur(r.ctx, r.e, { ficheId, vehicule: "Vélo" });
  return { ficheId, livreurId, ctx: await contexteDe(r, email) };
}
/** Un créneau de livraison autour de maintenant, publié ou non. */
async function creneau(r: R, ficheId: string, publier: boolean) {
  const debut = new Date(Date.now() - 3600_000), fin = new Date(Date.now() + 4 * 3600_000);
  await f.planning.creerCreneau(r.ctx, r.e, { ficheId, poste: "Livraison", debut, fin });
  if (publier) await f.planning.publier(r.ctx, r.e, lundiDe(jourLocal(debut, FUSEAU)));
}
const courseDe = async (r: R, commandeId: string) => (await lire<{ id: string; code: string; jeton: string; etape: string }>(r, sql`SELECT id, code, jeton, etape FROM liv_courses WHERE commande_id = ${commandeId}::uuid ORDER BY attribuee_le DESC`))[0]!;
/** Une commande payée, prête, confiée à un livreur présent. */
async function confiee(r: R, l: Awaited<ReturnType<typeof livreur>>) {
  const c = await livraisonPayee(r);
  await prete(r, c.commandeId);
  const { id } = await f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId });
  return { ...c, courseId: id };
}

describe("livraison (A07)", () => {
  it("sans l'app Planning, tout livreur de la liste peut prendre une course", async () => {
    const r = await restaurant(["livraison"]);
    expect(await f.socle.apps.actives(r.ctx, r.e)).not.toContain("planning");
    const l = await livreur(r), c = await livraisonPayee(r); // aucun créneau au planning
    expect((await f.metiers.livraison.livreurs(r.ctx, r.e)).find((x) => x.id === l.livreurId)?.presentMaintenant).toBe(true);
    expect((await f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId })).id).toBeTruthy();
  });

  it("n'attribue qu'à un livreur présent au planning : un brouillon ne suffit pas (A07-R1)", async () => {
    const r = await restaurant(), l = await livreur(r), c = await livraisonPayee(r);
    expect((await refus(f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId }))).code).toBe("livreur-absent");
    await creneau(r, l.ficheId, false);
    expect((await refus(f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId }))).code).toBe("livreur-absent");
    expect((await f.metiers.livraison.livreurs(r.ctx, r.e))[0]).toMatchObject({ nom: "Karim Benali", presentMaintenant: false });
    await f.planning.publier(r.ctx, r.e, lundiDe(jourLocal(new Date(Date.now() - 3600_000), FUSEAU)));
    expect((await f.metiers.livraison.livreurs(r.ctx, r.e))[0]!.presentMaintenant).toBe(true);
    await f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId });
    expect((await refus(f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId }))).code).toBe("deja-attribuee");
    expect((await f.metiers.livraison.aLivrer(r.ctx, r.e))[0]).toMatchObject({ numero: c.numero, adresse: "12 rue Neuve, 1000 Bruxelles", course: { etape: "attribuee", livreur: "Karim Benali" } });
  });
  it("suit une course de bout en bout : départ, lien de suivi, code de remise, livrée (A07-F3, F4, F5, C1)", async () => {
    const r = await restaurant(), l = await livreur(r);
    await creneau(r, l.ficheId, true);
    const c = await confiee(r, l);
    // le livreur voit ses courses : l'adresse, le téléphone du client, ce qu'il y a dans la commande ; pas le code de remise
    const mes = await f.metiers.livraison.mesCourses(l.ctx, r.e);
    expect(mes.courses).toHaveLength(1);
    expect(mes.courses[0]).toMatchObject({ numero: c.numero, adresse: "12 rue Neuve, 1000 Bruxelles", client: { nom: "Camille Dupont", telephone: "0470 12 34 56", appel: "tel:0470123456" }, aEncaisser: { total: 0 }, paye: true });
    expect(mes.courses[0]!.lignes.map((x) => x.nom).sort()).toEqual(["Burger maison", "Eau pétillante"]);
    expect(mes.courses[0]!.carte).toContain("12%20rue%20Neuve");
    expect(Object.keys(mes.courses[0]!)).not.toContain("code");
    const { liens, parties } = await f.metiers.livraison.partir(l.ctx, r.e, { courseId: c.courseId });
    expect(parties).toBe(1);
    // le client reçoit un lien de suivi dès que le livreur part (A07-C1)
    const mail = (await courriers(c.email)).filter((m) => m.sujet.includes("est en route")).at(-1)!;
    expect(mail.corps).toContain(liens[0]);
    expect(liens[0]).toBe(`${URL_PUBLIC}/livraison/${(await courseDe(r, c.commandeId)).jeton}`);
    const code = (await courseDe(r, c.commandeId)).code;
    expect(mail.corps).toContain(code);
    const suivi = await f.metiers.livraison.suivi(liens[0]!.split("/").pop()!);
    expect(suivi).toMatchObject({ etape: "partie", message: "Votre commande est en route.", livreur: "Karim", codeRemise: code, numero: c.numero, aPayer: 0 });
    expect(suivi.arriveeEstimee).toBeInstanceOf(Date);
    // un mauvais code n'est pas une preuve
    expect((await refus(f.metiers.livraison.livrer(l.ctx, r.e, c.courseId, { code: code === "0000" ? "1111" : "0000" }))).code).toBe("code-faux");
    expect((await courseDe(r, c.commandeId)).etape).toBe("partie");
    expect(await f.metiers.livraison.livrer(l.ctx, r.e, c.courseId, { code })).toEqual({ encaisse: null });
    expect((await lire<{ fermee_le: Date | null; remise_le: Date | null }>(r, sql`SELECT fermee_le, remise_le FROM commandes WHERE id = ${c.commandeId}::uuid`))[0]!.fermee_le).not.toBeNull();
    expect(await f.metiers.livraison.suivi(liens[0]!.split("/").pop()!)).toMatchObject({ etape: "livree", codeRemise: null, arriveeEstimee: null });
    expect((await lire<{ preuve: string }>(r, sql`SELECT preuve FROM liv_courses WHERE id = ${c.courseId}::uuid`))[0]!.preuve).toBe("code");
    expect((await refus(f.metiers.livraison.partir(l.ctx, r.e, { courseId: c.courseId }))).code).toBe("etape-impossible");
  });
  it("ne laisse partir qu'une commande prête, et refuse la course d'un autre livreur", async () => {
    const r = await restaurant(), l = await livreur(r), autre = await livreur(r, "Sami Idrissi");
    await creneau(r, l.ficheId, true);
    const c = await livraisonPayee(r);
    const { id } = await f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId });
    expect((await refus(f.metiers.livraison.partir(l.ctx, r.e, { courseId: id }))).code).toBe("pas-prete");
    await prete(r, c.commandeId);
    expect((await refus(f.metiers.livraison.partir(autre.ctx, r.e, { courseId: id }))).statut).toBe(404);
    expect((await f.metiers.livraison.mesCourses(autre.ctx, r.e)).courses).toEqual([]);
    expect((await refus(f.metiers.livraison.retirerLivreur(r.ctx, r.e, l.livreurId))).code).toBe("courses-en-cours");
    await f.metiers.livraison.partir(l.ctx, r.e, { courseId: id });
  });
  it("accepte une note quand le client est absent, mais jamais rien (A07-R2)", async () => {
    const r = await restaurant(), l = await livreur(r);
    await creneau(r, l.ficheId, true);
    const c = await confiee(r, l);
    await f.metiers.livraison.partir(l.ctx, r.e, { courseId: c.courseId });
    expect((await refus(f.metiers.livraison.livrer(l.ctx, r.e, c.courseId, {}))).code).toBe("preuve-manquante");
    expect((await refus(f.metiers.livraison.livrer(l.ctx, r.e, c.courseId, { note: "ok" }))).code).toBe("preuve-manquante");
    await f.metiers.livraison.livrer(l.ctx, r.e, c.courseId, { note: "Remis à la voisine du 3, client absent" });
    expect((await lire<{ preuve: string; preuve_note: string }>(r, sql`SELECT preuve, preuve_note FROM liv_courses WHERE id = ${c.courseId}::uuid`))[0]).toEqual({ preuve: "note", preuve_note: "Remis à la voisine du 3, client absent" });
  });
  it("regroupe des commandes dans une tournée, avec un nombre réglable, et part avec tout le monde (A07-F6, F7)", async () => {
    const r = await restaurant(), l = await livreur(r);
    await creneau(r, l.ficheId, true);
    const [a, b, c] = [await livraisonPayee(r), await livraisonPayee(r), await livraisonPayee(r)];
    await f.metiers.livraison.regler(r.ctx, r.e, { parTournee: 2, delaiParCourse: 15 });
    expect((await refus(f.metiers.livraison.creerTournee(r.ctx, r.e, { livreurId: l.livreurId, commandeIds: [a.commandeId, b.commandeId, c.commandeId] }))).code).toBe("tournee-pleine");
    // tout ou rien : la tournée refusée ne laisse aucune course
    expect(await lire(r, sql`SELECT 1 FROM liv_courses`)).toEqual([]);
    const t = await f.metiers.livraison.creerTournee(r.ctx, r.e, { livreurId: l.livreurId, commandeIds: [a.commandeId, b.commandeId] });
    expect(t.courses).toHaveLength(2);
    expect((await refus(f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId, tourneeId: t.id }))).code).toBe("tournee-pleine");
    expect((await f.metiers.livraison.tournees(r.ctx, r.e))[0]).toMatchObject({ livreur: "Karim Benali", etat: "preparation", courses: [{ numero: a.numero, rang: 0 }, { numero: b.numero, rang: 1 }] });
    // une commande pas prête retient toute la tournée, et on dit laquelle
    await prete(r, a.commandeId);
    const retard = await refus(f.metiers.livraison.partir(l.ctx, r.e, { tourneeId: t.id }));
    expect(retard.code).toBe("pas-prete");
    expect(retard.detail).toEqual({ numeros: [b.numero] });
    await prete(r, b.commandeId);
    expect((await f.metiers.livraison.partir(l.ctx, r.e, { tourneeId: t.id })).parties).toBe(2);
    expect((await f.metiers.livraison.tournees(r.ctx, r.e))[0]!.etat).toBe("en-route");
    // l'heure estimée croît d'un délai par course
    const mes = (await f.metiers.livraison.mesCourses(l.ctx, r.e)).courses;
    expect(mes.map((x) => x.numero)).toEqual([a.numero, b.numero]);
    expect(mes[1]!.arriveeEstimee!.getTime() - mes[0]!.arriveeEstimee!.getTime()).toBe(15 * 60000);
    for (const x of [a, b]) {
      expect((await courriers(x.email)).some((m) => m.corps.includes("/livraison/"))).toBe(true);
      await f.metiers.livraison.livrer(l.ctx, r.e, (await courseDe(r, x.commandeId)).id, { code: (await courseDe(r, x.commandeId)).code });
    }
    expect(await f.metiers.livraison.tournees(r.ctx, r.e)).toEqual([]);
  });
  it("saisit une heure d'arrivée estimée que le départ ne recalcule pas (A07-F7)", async () => {
    const r = await restaurant(), l = await livreur(r);
    await creneau(r, l.ficheId, true);
    const c = await confiee(r, l), voulue = new Date(Date.now() + 50 * 60000);
    await f.metiers.livraison.estimer(r.ctx, r.e, c.courseId, voulue);
    await f.metiers.livraison.partir(l.ctx, r.e, { courseId: c.courseId });
    expect((await f.metiers.livraison.mesCourses(l.ctx, r.e)).courses[0]!.arriveeEstimee).toEqual(voulue);
    expect((await refus(f.metiers.livraison.estimer(r.ctx, r.e, c.courseId, new Date("pas une date")))).code).toBe("heure-invalide");
  });
  it("encaisse à la livraison une commande pas payée en ligne, par l'Addition commune, frais compris (A07-F8)", async () => {
    const r = await restaurant(), l = await livreur(r);
    await creneau(r, l.ficheId, true);
    const c = await livraisonAEncaisser(r, 300);
    await prete(r, c.commandeId);
    const { id } = await f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId });
    expect((await f.metiers.livraison.mesCourses(l.ctx, r.e)).courses[0]).toMatchObject({ aEncaisser: { reste: 1600, frais: 300, total: 1900 }, paye: false });
    await f.metiers.livraison.partir(l.ctx, r.e, { courseId: id });
    const code = (await courseDe(r, c.commandeId)).code;
    // on ne remet pas sans encaisser
    const sans = await refus(f.metiers.livraison.livrer(l.ctx, r.e, id, { code }));
    expect(sans.code).toBe("a-encaisser");
    expect(sans.detail).toMatchObject({ reste: 1600, frais: 300, total: 1900 });
    expect(await f.metiers.livraison.livrer(l.ctx, r.e, id, { code, moyen: "especes" })).toEqual({ encaisse: { reste: 1600, frais: 300, total: 1900 } });
    const d = await f.commandes.commande(r.ctx, r.e, c.commandeId);
    expect(d.addition).toMatchObject({ total: 1600, paye: 1600, reste: 0, reglee: true });
    expect(d.paiements.map((p) => [p.moyen, p.montant, p.statut])).toEqual([["especes", 1600, "reussi"]]);
    expect(d.fermeeLe).not.toBeNull();
    expect((await lire<{ frais_encaisses: number; encaisse_moyen: string }>(r, sql`SELECT frais_encaisses, encaisse_moyen FROM liv_courses WHERE id = ${id}::uuid`))[0]).toEqual({ frais_encaisses: 300, encaisse_moyen: "especes" });
  });
  it("encaisse par un geste à part, avant de remettre ; une commande déjà payée n'a rien à encaisser", async () => {
    const r = await restaurant(), l = await livreur(r);
    await creneau(r, l.ficheId, true);
    const c = await livraisonAEncaisser(r, 0);
    await prete(r, c.commandeId);
    const { id } = await f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: l.livreurId });
    expect((await refus(f.metiers.livraison.encaisser(l.ctx, r.e, id, "carte"))).code).toBe("pas-en-route");
    await f.metiers.livraison.partir(l.ctx, r.e, { courseId: id });
    expect(await f.metiers.livraison.encaisser(l.ctx, r.e, id, "carte")).toEqual({ reste: 1600, frais: 0, total: 1600 });
    expect((await refus(f.metiers.livraison.encaisser(l.ctx, r.e, id, "carte"))).code).toBe("rien-a-encaisser");
    await f.metiers.livraison.livrer(l.ctx, r.e, id, { code: (await courseDe(r, c.commandeId)).code });
  });
  it("note un échec, laisse la commande ouverte, et permet de la confier de nouveau", async () => {
    const r = await restaurant(), l = await livreur(r), autre = await livreur(r, "Sami Idrissi");
    await creneau(r, l.ficheId, true); await creneau(r, autre.ficheId, true);
    const c = await confiee(r, l);
    await f.metiers.livraison.partir(l.ctx, r.e, { courseId: c.courseId });
    expect((await refus(f.metiers.livraison.echec(l.ctx, r.e, c.courseId, "x"))).code).toBe("raison-manquante");
    await f.metiers.livraison.echec(l.ctx, r.e, c.courseId, "Personne à l'adresse");
    const x = (await f.metiers.livraison.aLivrer(r.ctx, r.e)).find((y) => y.numero === c.numero)!;
    expect(x).toMatchObject({ course: null, dernierEchec: "Personne à l'adresse" });
    expect((await lire<{ fermee_le: Date | null }>(r, sql`SELECT fermee_le FROM commandes WHERE id = ${c.commandeId}::uuid`))[0]!.fermee_le).toBeNull();
    expect((await f.metiers.livraison.suivi((await courseDe(r, c.commandeId)).jeton))).toMatchObject({ etape: "echec", message: expect.stringContaining("n'a pas pu se faire") });
    expect((await refus(f.metiers.livraison.livrer(l.ctx, r.e, c.courseId, { note: "Remis quand même" }))).code).toBe("etape-impossible");
    await f.metiers.livraison.attribuer(r.ctx, r.e, c.commandeId, { livreurId: autre.livreurId });
    expect((await lire(r, sql`SELECT 1 FROM liv_courses WHERE commande_id = ${c.commandeId}::uuid`))).toHaveLength(2);
  });
  it("n'attribue pas une commande en ligne pas encore payée, ni une commande qui n'est pas en livraison", async () => {
    const r = await restaurant(), l = await livreur(r);
    await creneau(r, l.ficheId, true);
    const impayee = await f.enLigne.commander(r.lien, { mode: "livraison", lignes: [{ platId: r.p.burger }], client: client(), adresse: { rue: "1 rue X", codePostal: "1000" } });
    const id = (await lire<{ id: string }>(r, sql`SELECT id FROM commandes WHERE jeton_suivi = ${impayee.suivi}`))[0]!.id;
    expect((await refus(f.metiers.livraison.attribuer(r.ctx, r.e, id, { livreurId: l.livreurId }))).code).toBe("commande-non-payee");
    const aEmporter = await f.enLigne.commander(r.lien, { mode: "retrait", lignes: [{ platId: r.p.burger }], client: client() });
    const idE = (await lire<{ id: string }>(r, sql`SELECT id FROM commandes WHERE jeton_suivi = ${aEmporter.suivi}`))[0]!.id;
    expect((await refus(f.metiers.livraison.attribuer(r.ctx, r.e, idE, { livreurId: l.livreurId }))).statut).toBe(404);
  });
  it("réserve aux gérants l'attribution, et aux livreurs de la liste leurs courses", async () => {
    const r = await restaurant(), serveur = await membre(r, "serveur"), c = await livraisonPayee(r), l = await livreur(r);
    expect((await refus(f.metiers.livraison.attribuer(serveur, r.e, c.commandeId, { livreurId: l.livreurId }))).statut).toBe(403);
    expect((await refus(f.metiers.livraison.ajouterLivreur(serveur, r.e, { ficheId: "00000000-0000-4000-8000-000000000000" }))).statut).toBe(403);
    expect((await refus(f.metiers.livraison.mesCourses(serveur, r.e))).statut).toBe(403);
    expect((await refus(f.metiers.livraison.mesCourses(r.ctx, r.e))).code).toBe("pas-livreur");
    expect((await refus(f.metiers.livraison.ajouterLivreur(r.ctx, r.e, { ficheId: l.ficheId }))).code).toBe("deja-livreur");
    expect((await refus(f.metiers.livraison.regler(r.ctx, r.e, { parTournee: 0 }))).code).toBe("reglages-invalides");
  });
});

// ---------- Borne de commande
const nouvelleBorne = async (r: R) => (await f.metiers.borne.ajouter(r.ctx, r.e, { nom: "Borne de l'entrée" })).jeton;
async function commanderEtPayer(r: R, jeton: string, d: Parameters<Feedy["metiers"]["borne"]["commander"]>[1]) {
  const c = await f.metiers.borne.commander(jeton, d);
  await f.metiers.borne.simuler(jeton, c.commandeId, "reussi");
  return { ...c, paiementFinal: await f.metiers.borne.confirmerPaiement(jeton, c.commandeId) };
}

describe("borne de commande (A46)", () => {
  it("ne montre que ce qui est disponible, et refuse ce qui ne l'est plus (A46-R2)", async () => {
    const r = await restaurant(), jeton = await nouvelleBorne(r);
    const page = await f.metiers.borne.page(jeton);
    expect(page).toMatchObject({ disponible: true, choix: { surPlace: true, aEmporter: true }, inactiviteSecondes: 60, restaurant: { nom: "Le Comptoir des Halles" } });
    if (!page.disponible) throw new Error("attendu : disponible");
    expect(page.plats.map((p) => p.nom).sort()).toEqual(["Burger maison", "Eau pétillante", "Frites"]);
    await f.carte.epuiser(r.ctx, r.e, r.p.eau);
    const apres = await f.metiers.borne.page(jeton);
    if (!apres.disponible) throw new Error("attendu : disponible");
    expect(apres.plats.map((p) => p.nom)).not.toContain("Eau pétillante");
    // une commande qui contient un plat devenu indisponible est refusée en entier : rien n'est créé
    expect((await refus(f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: r.p.burger }, { platId: r.p.eau }] }))).code).toBe("plat-indisponible");
    expect(await lire(r, sql`SELECT 1 FROM borne_commandes`)).toEqual([]);
    expect(await lire(r, sql`SELECT 1 FROM commandes`)).toEqual([]);
  });
  it("dit qu'elle est en panne et renvoie au comptoir, et ne prend plus de commande (A46-R1)", async () => {
    const r = await restaurant();
    const { id, jeton } = await f.metiers.borne.ajouter(r.ctx, r.e, { nom: "Borne 2" });
    await f.metiers.borne.mettreHorsService(r.ctx, r.e, id, { horsService: true });
    const page = await f.metiers.borne.page(jeton);
    expect(page.disponible).toBe(false);
    expect(page.message).toContain("comptoir");
    expect((await refus(f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: r.p.burger }] }))).code).toBe("borne-en-panne");
    expect((await refus(f.metiers.borne.suggestions(jeton, [r.p.burger]))).code).toBe("borne-en-panne");
    expect((await f.metiers.borne.liste(r.ctx, r.e))[0]).toMatchObject({ nom: "Borne 2", horsService: true });
    await f.metiers.borne.mettreHorsService(r.ctx, r.e, id, { horsService: true, message: "Terminal de paiement en panne : merci de passer au comptoir." });
    expect((await f.metiers.borne.page(jeton)).message).toBe("Terminal de paiement en panne : merci de passer au comptoir.");
    await f.metiers.borne.mettreHorsService(r.ctx, r.e, id, { horsService: false });
    expect((await f.metiers.borne.page(jeton)).disponible).toBe(true);
    expect((await refus(f.metiers.borne.page("inconnu"))).statut).toBe(404);
  });
  it("demande sur place ou à emporter : le canal, donc le prix et la TVA, en dépendent (A46-F5)", async () => {
    const r = await restaurant(), jeton = await nouvelleBorne(r);
    const place = await f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: r.p.burger }] });
    const emporte = await f.metiers.borne.commander(jeton, { lieu: "emporter", lignes: [{ platId: r.p.burger }] });
    expect([place.total, emporte.total]).toEqual([1500, 1400]);
    const canaux = await lire<{ id: string; canal: string; taux_tva: number }>(r, sql`SELECT c.id, c.canal, l.taux_tva FROM commandes c JOIN commande_lignes l ON l.commande_id = c.id`);
    expect(canaux.find((x) => x.id === place.commandeId)).toMatchObject({ canal: "comptoir", taux_tva: 120 });
    expect(canaux.find((x) => x.id === emporte.commandeId)).toMatchObject({ canal: "emporter", taux_tva: 60 });
    expect(emporte.numero).toBe(place.numero + 1);
    await f.metiers.borne.regler(r.ctx, r.e, { surPlace: false });
    expect((await refus(f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: r.p.burger }] }))).code).toBe("lieu-indisponible");
  });
  it("prend la commande en un envoi, la paie, la fait partir en cuisine et rend le numéro et le ticket (A46-F3, F4, F8, C1)", async () => {
    const r = await restaurant(), jeton = await nouvelleBorne(r);
    await f.socle.apps.activer(r.ctx, r.e, "materiel");
    const imprimante = await f.materiel.ajouter(r.ctx, r.e, { nom: "Imprimante comptoir", sorte: "imprimante", usage: "tickets" });
    const debut = Date.now();
    const c = await f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: r.p.burger }, { platId: r.p.eau }] });
    expect(c.paiement).toMatchObject({ prestataire: "simule", terminal: "fixe" });
    expect(c.total).toBe(1800);
    // avant le paiement, rien n'est parti en cuisine
    expect((await f.commandes.bons(r.ctx, r.e)).length).toBe(0);
    expect(await f.metiers.borne.confirmerPaiement(jeton, c.commandeId)).toMatchObject({ statut: "en-cours", ticket: null });
    await f.metiers.borne.simuler(jeton, c.commandeId, "reussi");
    const fin = await f.metiers.borne.confirmerPaiement(jeton, c.commandeId);
    expect(fin.statut).toBe("reussi");
    expect(fin.numero).toBe(c.numero);
    expect(fin.ticket).toContain(`*** ${c.numero} ***`);
    expect(fin.ticket).toContain("Sur place");
    expect(Date.now() - debut).toBeLessThan(90_000); // le parcours côté serveur ; le temps à l'écran se mesure sur la borne
    // la commande est une commande comme une autre : en cuisine, payée, par l'Addition commune
    const d = await f.commandes.commande(r.ctx, r.e, c.commandeId);
    expect(d.addition).toMatchObject({ total: 1800, paye: 1800, reste: 0, reglee: true });
    expect(d.paiements.map((p) => [p.moyen, p.statut])).toEqual([["borne", "reussi"]]);
    expect(d.lignes.every((l) => l.etat === "envoyee")).toBe(true);
    expect((await f.commandes.bons(r.ctx, r.e)).length).toBeGreaterThan(0);
    // le ticket est mis en file d'impression sur l'imprimante des tickets
    const file = await f.materiel.presenter(imprimante.jeton);
    expect(file.impressions.map((i) => i.sorte)).toContain("ticket");
    expect(file.impressions.find((i) => i.sorte === "ticket")!.contenu).toContain(`*** ${c.numero} ***`);
    // redemander le résultat ne paie ni n'envoie deux fois
    expect((await f.metiers.borne.confirmerPaiement(jeton, c.commandeId)).ticket).toBe(fin.ticket);
    expect((await f.commandes.commande(r.ctx, r.e, c.commandeId)).paiements).toHaveLength(1);
    expect((await f.metiers.borne.liste(r.ctx, r.e))[0]).toMatchObject({ commandesDuJour: 1, etat: "en-ligne" });
  });
  it("un paiement refusé ne fait rien partir, et un client qui renonce abandonne sa commande", async () => {
    const r = await restaurant(), jeton = await nouvelleBorne(r);
    const c = await f.metiers.borne.commander(jeton, { lieu: "emporter", lignes: [{ platId: r.p.burger }] });
    await f.metiers.borne.simuler(jeton, c.commandeId, "echoue");
    expect(await f.metiers.borne.confirmerPaiement(jeton, c.commandeId)).toMatchObject({ statut: "echoue", ticket: null });
    expect((await f.commandes.bons(r.ctx, r.e)).length).toBe(0);
    await f.metiers.borne.annuler(jeton, c.commandeId);
    expect((await lire<{ fermee_le: Date | null }>(r, sql`SELECT fermee_le FROM commandes WHERE id = ${c.commandeId}::uuid`))[0]!.fermee_le).not.toBeNull();
    const payee = await commanderEtPayer(r, jeton, { lieu: "emporter", lignes: [{ platId: r.p.burger }] });
    expect((await refus(f.metiers.borne.annuler(jeton, payee.commandeId))).code).toBe("deja-payee");
    // la commande d'une autre borne reste introuvable
    const autre = (await f.metiers.borne.ajouter(r.ctx, r.e, { nom: "Borne bis" })).jeton;
    expect((await refus(f.metiers.borne.confirmerPaiement(autre, payee.commandeId))).statut).toBe(404);
  });
  it("abandonne les commandes jamais payées, pour ne rien laisser ouvert", async () => {
    const r = await restaurant(), jeton = await nouvelleBorne(r);
    const vieille = await f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: r.p.burger }] });
    await lire(r, sql`UPDATE commandes SET ouverte_le = now() - interval '1 hour' WHERE id = ${vieille.commandeId}::uuid RETURNING id`);
    await f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: r.p.eau }] });
    expect((await lire<{ fermee_le: Date | null }>(r, sql`SELECT fermee_le FROM commandes WHERE id = ${vieille.commandeId}::uuid`))[0]!.fermee_le).not.toBeNull();
    // payée trop tard : pas préparée, remboursée
    await f.metiers.borne.simuler(jeton, vieille.commandeId, "reussi");
    expect((await f.metiers.borne.confirmerPaiement(jeton, vieille.commandeId)).statut).toBe("rembourse");
    expect((await f.commandes.bons(r.ctx, r.e)).length).toBe(0);
  });
  it("refuse une commande vide ou trop grande, et une commande à zéro", async () => {
    const r = await restaurant(), jeton = await nouvelleBorne(r);
    expect((await refus(f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [] }))).code).toBe("panier-vide");
    expect((await refus(f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: r.p.burger, quantite: 0 }] }))).code).toBe("quantite-invalide");
    const gratuit = await f.carte.creerPlat(r.ctx, r.e, { nom: "Café offert", prixSurPlace: 0 });
    expect((await refus(f.metiers.borne.commander(jeton, { lieu: "sur-place", lignes: [{ platId: gratuit }] }))).code).toBe("total-nul");
  });
  it("suggère les plats les plus commandés avec ce plat, parmi ce qui est disponible (A46-F2)", async () => {
    const r = await restaurant(), jeton = await nouvelleBorne(r);
    for (const plats of [[r.p.burger, r.p.eau], [r.p.burger, r.p.eau], [r.p.burger, r.p.frites], [r.p.frites]]) await commanderEtPayer(r, jeton, { lieu: "sur-place", lignes: plats.map((platId) => ({ platId })) });
    const s = await f.metiers.borne.suggestions(jeton, [r.p.burger]);
    expect(s.plats.map((p) => p.nom)).toEqual(["Eau pétillante", "Frites"]);
    await f.carte.epuiser(r.ctx, r.e, r.p.eau);
    expect((await f.metiers.borne.suggestions(jeton, [r.p.burger])).plats.map((p) => p.nom)).toEqual(["Frites"]);
    expect((await f.metiers.borne.suggestions(jeton, [])).plats).toEqual([]);
    await f.metiers.borne.regler(r.ctx, r.e, { suggestions: false });
    expect((await f.metiers.borne.suggestions(jeton, [r.p.burger])).plats).toEqual([]);
  });
  it("règle les langues, l'inactivité, et réserve ces réglages à qui gère les bornes", async () => {
    const r = await restaurant(), jeton = await nouvelleBorne(r), serveur = await membre(r, "serveur");
    expect(await f.metiers.borne.regler(r.ctx, r.e, { langues: ["en", "nl"], inactiviteSecondes: 45 })).toMatchObject({ langues: ["en", "nl"], inactiviteSecondes: 45 });
    const page = await f.metiers.borne.page(jeton, "en");
    if (!page.disponible) throw new Error("attendu : disponible");
    expect(page.langues).toEqual(["fr", "en", "nl"]);
    expect(page.inactiviteSecondes).toBe(45);
    expect((await refus(f.metiers.borne.regler(r.ctx, r.e, { inactiviteSecondes: 3 }))).code).toBe("reglages-invalides");
    expect((await refus(f.metiers.borne.regler(r.ctx, r.e, { surPlace: false, aEmporter: false }))).code).toBe("reglages-invalides");
    expect((await refus(f.metiers.borne.regler(serveur, r.e, { suggestions: false }))).statut).toBe(403);
    expect((await refus(f.metiers.borne.ajouter(serveur, r.e, { nom: "Borne 9" }))).statut).toBe(403);
    expect((await refus(f.metiers.borne.ajouter(r.ctx, r.e, { nom: "  " }))).code).toBe("nom-manquant");
    expect((await refus(f.metiers.borne.ajouter(r.ctx, r.e, { nom: "Borne de l'entrée" }))).code).toBe("nom-pris");
  });
});

// ---------- Hôtels
async function hotel(r: R, o: { formule?: "chambre-seule" | "petit-dejeuner" | "demi-pension" | "pension-complete"; client?: string; numero?: string } = {}) {
  const numero = o.numero ?? "12", ch = await f.metiers.hotels.ajouterChambre(r.ctx, r.e, { numero });
  const s = await f.metiers.hotels.ouvrirSejour(r.ctx, r.e, { chambreId: ch.id, client: o.client ?? "Marc Janssens", arrivee: ajouterJours(aujourdhui(), -1), depart: ajouterJours(aujourdhui(), 2), formule: o.formule, personnes: 2 });
  return { chambreId: ch.id, jeton: ch.jeton, sejourId: s.id, numero };
}
const simule = () => f.metiers.hotels.logiciel as LogicielHotelSimule;
const commanderChambre = (r: R, jeton: string, plus: Partial<Parameters<Feedy["metiers"]["hotels"]["commander"]>[1]> = {}) =>
  f.metiers.hotels.commander(jeton, { lieu: "chambre", lignes: [{ platId: r.p.burger }, { platId: r.p.eau }], ...plus });
const paiementsDe = (r: R, commandeId: string) => lire<{ moyen: string; montant: number }>(r, sql`SELECT moyen, montant FROM paiements WHERE commande_id = ${commandeId}::uuid AND statut = 'reussi'`);

describe("hôtels (A48)", () => {
  // le logiciel simulé garde ses notes en mémoire, par numéro de chambre : on repart de zéro à chaque test
  beforeEach(() => { simule().notes.clear(); simule().enPanne = false; });
  it("gère les chambres et les séjours : un numéro une fois, des séjours qui ne se recouvrent pas (A48-F4)", async () => {
    const r = await restaurant(), h = await hotel(r);
    expect(h.jeton.length).toBeGreaterThan(10);
    expect((await refus(f.metiers.hotels.ajouterChambre(r.ctx, r.e, { numero: "12" }))).code).toBe("chambre-existe");
    expect((await f.metiers.hotels.chambres(r.ctx, r.e))[0]).toMatchObject({ numero: "12", adresse: `${URL_PUBLIC}/hotel/${h.jeton}`, sejour: { client: "Marc Janssens", formule: "chambre-seule" } });
    const dans = (de: number, a: number) => ({ chambreId: h.chambreId, client: "Éloïse de Vries", arrivee: ajouterJours(aujourdhui(), de), depart: ajouterJours(aujourdhui(), a) });
    expect((await refus(f.metiers.hotels.ouvrirSejour(r.ctx, r.e, dans(0, 3)))).code).toBe("sejour-existe");
    // le jour du départ d'un client peut être l'arrivée du suivant
    await f.metiers.hotels.ouvrirSejour(r.ctx, r.e, dans(2, 4));
    expect((await refus(f.metiers.hotels.ouvrirSejour(r.ctx, r.e, { ...dans(5, 4) }))).code).toBe("dates-invalides");
    expect((await refus(f.metiers.hotels.ouvrirSejour(r.ctx, r.e, { ...dans(5, 6), client: " " }))).code).toBe("nom-manquant");
    expect((await refus(f.metiers.hotels.retirerChambre(r.ctx, r.e, h.chambreId))).code).toBe("sejour-en-cours");
    await f.metiers.hotels.terminerSejour(r.ctx, r.e, h.sejourId);
    expect((await f.metiers.hotels.sejours(r.ctx, r.e)).map((s) => s.client)).toEqual(["Éloïse de Vries"]);
  });
  it("montre la carte depuis le code QR sans dire le nom du client, et ne prend de commande que pour un séjour en cours (A48-F1, F5)", async () => {
    const r = await restaurant(), h = await hotel(r, { formule: "demi-pension" }), vide = await f.metiers.hotels.ajouterChambre(r.ctx, r.e, { numero: "14" });
    const page = await f.metiers.hotels.page(h.jeton);
    expect(page).toMatchObject({ chambre: "12", peutCommander: true, sejour: { formule: "demi-pension", repasCompris: ["petit-dejeuner", "diner"], repasDejaPris: [] } });
    expect(page.plats.map((p) => p.nom).sort()).toEqual(["Burger maison", "Eau pétillante", "Frites"]);
    expect(JSON.stringify(page)).not.toContain("Janssens");
    const sans = await f.metiers.hotels.page(vide.jeton);
    expect(sans).toMatchObject({ peutCommander: false, sejour: null });
    expect((await refus(f.metiers.hotels.commander(vide.jeton, { lieu: "chambre", lignes: [{ platId: r.p.burger }] }))).code).toBe("pas-de-sejour");
    expect((await refus(f.metiers.hotels.page("inconnu"))).statut).toBe(404);
    expect((await refus(f.metiers.hotels.commander(h.jeton, { lieu: "chambre", lignes: [] }))).code).toBe("panier-vide");
  });
  it("commande en chambre (prix et TVA de la livraison) ou au restaurant, et envoie en cuisine (A48-F5)", async () => {
    const r = await restaurant(), h = await hotel(r);
    const enChambre = await commanderChambre(r, h.jeton), auRestaurant = await commanderChambre(r, h.jeton, { lieu: "restaurant" });
    expect([enChambre.aPayer, auRestaurant.aPayer]).toEqual([1900, 1800]);
    expect(enChambre).toMatchObject({ compris: false, lieu: "chambre" });
    const canaux = await lire<{ id: string; canal: string; etat: string }>(r, sql`SELECT c.id, c.canal, l.etat FROM commandes c JOIN commande_lignes l ON l.commande_id = c.id`);
    expect(canaux.filter((x) => x.id === enChambre.commandeId).map((x) => x.canal)).toEqual(["livraison", "livraison"]);
    expect(canaux.filter((x) => x.id === auRestaurant.commandeId)[0]!.canal).toBe("comptoir");
    expect(canaux.every((x) => x.etat === "envoyee")).toBe(true);
    expect(await f.metiers.hotels.etat(h.jeton, enChambre.commandeId)).toMatchObject({ numero: enChambre.numero, lieu: "chambre", compris: false, total: 1900, reste: 1900, reglee: false });
    expect((await f.metiers.hotels.commandes(r.ctx, r.e)).map((c) => [c.chambre, c.lieu, c.reste]).sort()).toEqual([["12", "chambre", 1900], ["12", "restaurant", 1800]]);
    // la commande d'une autre chambre reste introuvable
    const autre = await f.metiers.hotels.ajouterChambre(r.ctx, r.e, { numero: "13" });
    expect((await refus(f.metiers.hotels.etat(autre.jeton, enChambre.commandeId))).statut).toBe(404);
  });
  it("ne porte l'addition sur la chambre qu'après vérification de la chambre et du nom (A48-R1, A48-F2)", async () => {
    const r = await restaurant(), h = await hotel(r), c = await commanderChambre(r, h.jeton);
    const mauvaisNom = await refus(f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Peeters" }));
    const mauvaiseChambre = await refus(f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "99", nom: "Janssens" }));
    expect(mauvaisNom.code).toBe("verification-echouee");
    // on ne laisse pas deviner si c'est la chambre ou le nom qui ne va pas
    expect(mauvaiseChambre.message).toBe(mauvaisNom.message);
    expect((await refus(f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Marc" }))).code).toBe("verification-echouee");
    expect(await paiementsDe(r, c.commandeId)).toEqual([]);
    expect(simule().note("12")).toEqual([]);
    // la bonne chambre et le bon nom, sans égard aux accents ni à la casse
    const ok = await f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: " 12 ", nom: "JANSSENS" });
    expect(ok).toMatchObject({ chambre: "12", montant: 1900, envoyeALHotel: true });
    expect(await paiementsDe(r, c.commandeId)).toEqual([{ moyen: "chambre", montant: 1900 }]);
    expect((await f.commandes.commande(r.ctx, r.e, c.commandeId)).addition).toMatchObject({ reste: 0, reglee: true });
    expect((await refus(f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Janssens" }))).code).toBe("rien-a-porter");
  });
  it("fait apparaître l'addition portée sur la note de la chambre, chez Feedy et chez l'hôtel (A48-C1, A48-F6)", async () => {
    const r = await restaurant(), h = await hotel(r), c = await commanderChambre(r, h.jeton, { lieu: "restaurant" });
    await f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Marc Janssens" });
    const note = await f.metiers.hotels.note(r.ctx, r.e, h.sejourId);
    expect(note).toMatchObject({ chambre: "12", client: "Marc Janssens", total: 1800, nonEnvoyees: 0, logiciel: "simule", lignes: [{ montant: 1800, envoye: true }] });
    expect(note.lignes[0]!.libelle).toBe(`Restaurant, commande n° ${c.numero}`);
    // la ligne est arrivée au logiciel de l'hôtel, avec une référence stable
    expect(simule().note("12")).toHaveLength(1);
    expect(simule().note("12")[0]).toMatchObject({ sejourId: h.sejourId, montant: 1800, monnaie: "EUR", libelle: `Restaurant, commande n° ${c.numero}` });
    expect(simule().note("12")[0]!.reference).toBe((await lire<{ id: string }>(r, sql`SELECT id FROM hotel_portees WHERE sejour_id = ${h.sejourId}::uuid`))[0]!.id);
  });
  it("ne porte rien si le logiciel de l'hôtel ne répond pas, et garde la ligne chez Feedy s'il n'est pas relié", async () => {
    const r = await restaurant(), h = await hotel(r), c = await commanderChambre(r, h.jeton);
    simule().enPanne = true;
    expect((await refus(f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Janssens" }))).code).toBe("logiciel-hotel-indisponible");
    simule().enPanne = false;
    // rien n'a été porté : l'addition reste due, aucune ligne sur la note
    expect(await paiementsDe(r, c.commandeId)).toEqual([]);
    expect((await f.metiers.hotels.note(r.ctx, r.e, h.sejourId)).lignes).toEqual([]);
    await f.metiers.hotels.regler(r.ctx, r.e, { logicielRelie: false });
    expect(await f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Janssens" })).toMatchObject({ envoyeALHotel: false, reference: null });
    expect(await f.metiers.hotels.note(r.ctx, r.e, h.sejourId)).toMatchObject({ total: 1900, nonEnvoyees: 1 });
    expect(simule().note("12")).toEqual([]);
    expect(await f.metiers.hotels.reglages(r.ctx, r.e)).toEqual({ logicielRelie: false });
  });
  it("limite les essais de noms sur une chambre, même avec le bon nom ensuite", async () => {
    const r = await restaurant(), h = await hotel(r), c = await commanderChambre(r, h.jeton);
    for (let i = 0; i < 5; i++) expect((await refus(f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: `Essai${i}x` }))).code).toBe("verification-echouee");
    expect((await refus(f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Janssens" }))).code).toBe("trop-d-essais");
    expect(await paiementsDe(r, c.commandeId)).toEqual([]);
  });
  it("laisse le client porter sa commande sur sa chambre avec le numéro et le nom, vérifiés comme à la réception", async () => {
    const r = await restaurant(), h = await hotel(r), c = await commanderChambre(r, h.jeton);
    expect((await refus(f.metiers.hotels.porterParLeClient(h.jeton, c.commandeId, { chambre: "13", nom: "Marc Janssens" }))).code).toBe("verification-echouee");
    expect((await refus(f.metiers.hotels.porterParLeClient(h.jeton, c.commandeId, { chambre: "12", nom: "Peeters" }))).code).toBe("verification-echouee");
    expect(await f.metiers.hotels.porterParLeClient(h.jeton, c.commandeId, { chambre: "12", nom: "Marc Janssens" })).toMatchObject({ montant: 1900, envoyeALHotel: true });
    expect(await f.metiers.hotels.etat(h.jeton, c.commandeId)).toMatchObject({ reglee: true, reste: 0 });
    expect((await lire<{ origine: string }>(r, sql`SELECT origine FROM paiements WHERE commande_id = ${c.commandeId}::uuid AND statut = 'reussi'`))[0]!.origine).toBe("client");
  });
  it("n'accepte plus d'addition sur une chambre dont le séjour est terminé, et réserve le geste à qui a le droit", async () => {
    const r = await restaurant(), h = await hotel(r), c = await commanderChambre(r, h.jeton), serveur = await membre(r, "cuisine"); // un serveur peut porter sur une chambre, pas la cuisine
    expect((await refus(f.metiers.hotels.porter(serveur, r.e, c.commandeId, { chambre: "12", nom: "Janssens" }))).statut).toBe(403);
    await f.metiers.hotels.terminerSejour(r.ctx, r.e, h.sejourId);
    expect((await refus(f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Janssens" }))).code).toBe("verification-echouee");
    expect((await refus(f.metiers.hotels.ajouterChambre(serveur, r.e, { numero: "20" }))).statut).toBe(403);
  });
  it("porte sur la chambre l'addition d'une table du restaurant, pas seulement une commande de chambre", async () => {
    const r = await restaurant(), h = await hotel(r), t = await f.plan.creerTable(r.ctx, r.e, { nom: "1" });
    const c = await f.plan.ouvrir(r.ctx, r.e, t.id, 2);
    await f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.burger });
    await f.commandes.envoyer(r.ctx, r.e, c);
    expect(await f.metiers.hotels.porter(r.ctx, r.e, c, { chambre: "12", nom: "Janssens" })).toMatchObject({ montant: 1500 });
    expect((await f.metiers.hotels.note(r.ctx, r.e, h.sejourId)).total).toBe(1500);
  });
  it("offre le repas compris dans le séjour et le suit à part des ventes, une fois par jour et par repas (A48-R2, A48-F3, F7)", async () => {
    const r = await restaurant(), h = await hotel(r, { formule: "demi-pension" });
    const diner = await commanderChambre(r, h.jeton, { lieu: "restaurant", repas: "diner" });
    expect(diner).toMatchObject({ compris: true, aPayer: 0, valeurDuRepas: 1800 });
    // les plats sont offerts à l'addition : la vente est à zéro, le repas est noté à part
    const d = await f.commandes.commande(r.ctx, r.e, diner.commandeId);
    expect(d.addition).toMatchObject({ total: 0, offerts: 1800, reste: 0 });
    expect(d.lignes.every((l) => l.offert && l.raison === "Repas compris dans le séjour")).toBe(true);
    expect((await refus(f.metiers.hotels.porter(r.ctx, r.e, diner.commandeId, { chambre: "12", nom: "Janssens" }))).code).toBe("rien-a-porter");
    const note = await f.metiers.hotels.note(r.ctx, r.e, h.sejourId);
    expect(note.total).toBe(0);
    expect(note.compris).toMatchObject({ nombre: 1, valeur: 1800, parRepas: { diner: 1, dejeuner: 0, "petit-dejeuner": 0 } });
    expect(await f.metiers.hotels.page(h.jeton)).toMatchObject({ sejour: { repasDejaPris: ["diner"] } });
    // un second dîner le même jour est en supplément, à porter sur la chambre
    const encore = await commanderChambre(r, h.jeton, { lieu: "restaurant", repas: "diner" });
    expect(encore).toMatchObject({ compris: false, aPayer: 1800 });
    expect(encore.raison).toContain("déjà été pris");
    // le déjeuner n'est pas dans la demi-pension, le petit-déjeuner l'est
    expect((await commanderChambre(r, h.jeton, { repas: "dejeuner" })).compris).toBe(false);
    expect((await commanderChambre(r, h.jeton, { repas: "petit-dejeuner" })).compris).toBe(true);
    // le suivi à part : jour par jour, repas par repas, jamais mêlé aux ventes
    const suivi = await f.metiers.hotels.compris(r.ctx, r.e, aujourdhui(), aujourdhui());
    expect(suivi).toMatchObject({ nombre: 2, valeur: 1800 + 1900, parJour: [{ jour: aujourdhui(), nombre: 2, parRepas: { diner: 1, "petit-dejeuner": 1, dejeuner: 0 } }] });
    expect(suivi.repas.map((x) => [x.chambre, x.repas]).sort()).toEqual([["12", "diner"], ["12", "petit-dejeuner"]]);
    expect((await f.metiers.hotels.compris(r.ctx, r.e, ajouterJours(aujourdhui(), 1), ajouterJours(aujourdhui(), 3))).nombre).toBe(0);
    expect((await refus(f.metiers.hotels.compris(r.ctx, r.e, "demain", "après"))).code).toBe("dates-invalides");
    // la commande comprise se termine comme les autres, sans rien à payer
    await f.metiers.hotels.servir(r.ctx, r.e, diner.commandeId);
    expect((await lire<{ fermee_le: Date | null }>(r, sql`SELECT fermee_le FROM commandes WHERE id = ${diner.commandeId}::uuid`))[0]!.fermee_le).not.toBeNull();
  });
  it("met en supplément ce que la formule ne comprend pas, et refuse de servir une commande pas payée", async () => {
    const r = await restaurant(), h = await hotel(r, { formule: "chambre-seule" });
    const c = await commanderChambre(r, h.jeton, { repas: "diner" });
    expect(c).toMatchObject({ compris: false, aPayer: 1900 });
    expect(c.raison).toContain("pas compris");
    expect((await refus(f.metiers.hotels.servir(r.ctx, r.e, c.commandeId))).code).toBe("reste-a-payer");
    await f.metiers.hotels.porter(r.ctx, r.e, c.commandeId, { chambre: "12", nom: "Janssens" });
    await f.metiers.hotels.servir(r.ctx, r.e, c.commandeId);
    expect((await refus(f.metiers.hotels.servir(r.ctx, r.e, "00000000-0000-4000-8000-000000000000"))).statut).toBe(404);
    expect((await f.metiers.hotels.note(r.ctx, r.e, h.sejourId)).compris.nombre).toBe(0);
  });
});

// ---------- Site du restaurant
const publier = async (r: R, slug: string, plus: Parameters<Feedy["metiers"]["site"]["regler"]>[2] = {}) => {
  await f.metiers.site.regler(r.ctx, r.e, { slug, actif: true, presentation: "Un bistrot de quartier, cuisine de saison.", ...plus });
  return f.metiers.site.page(slug);
};
const unique = (base: string) => `${base}-${++n}-${Date.now().toString(36)}`;

describe("site du restaurant (A13)", () => {
  it("choisit une adresse lisible, vérifiée : forme, mots réservés, unicité entre restaurants", async () => {
    const [a, b] = [await restaurant(["site"]), await restaurant(["site"])], slug = unique("comptoir");
    expect((await refus(f.metiers.site.regler(a.ctx, a.e, { slug: "Le Comptoir" }))).code).toBe("reglages-invalides");
    expect((await refus(f.metiers.site.regler(a.ctx, a.e, { slug: "admin" }))).code).toBe("reglages-invalides");
    expect(await f.metiers.site.slugDisponible(a.ctx, a.e, "x")).toMatchObject({ disponible: false, raison: expect.stringContaining("3 et 40") });
    expect(await f.metiers.site.slugDisponible(a.ctx, a.e, slug)).toEqual({ disponible: true, raison: null });
    await f.metiers.site.regler(a.ctx, a.e, { slug });
    expect(await f.metiers.site.slugDisponible(a.ctx, a.e, slug)).toEqual({ disponible: true, raison: null }); // la sienne
    expect(await f.metiers.site.slugDisponible(b.ctx, b.e, slug)).toMatchObject({ disponible: false, raison: expect.stringContaining("déjà prise") });
    expect((await refus(f.metiers.site.regler(b.ctx, b.e, { slug }))).code).toBe("slug-pris");
    expect((await f.metiers.site.reglages(b.ctx, b.e)).propose).toBe("le-comptoir-des-halles");
    expect((await f.metiers.site.reglages(a.ctx, a.e)).adresse).toBe(`${URL_PUBLIC}/site/${slug}`);
  });
  it("ne montre rien au public avant la publication, et demande une adresse pour publier", async () => {
    const r = await restaurant(["site"]), slug = unique("bistrot");
    expect((await refus(f.metiers.site.regler(r.ctx, r.e, { actif: true }))).code).toBe("slug-manquant");
    await f.metiers.site.regler(r.ctx, r.e, { slug });
    expect((await refus(f.metiers.site.page(slug))).statut).toBe(404);
    expect((await refus(f.metiers.site.page("inconnu-du-tout"))).statut).toBe(404);
    // le gérant relit avant de publier
    expect((await f.metiers.site.apercu(r.ctx, r.e)).restaurant.nom).toBe("Le Comptoir des Halles");
    expect((await f.metiers.site.reglages(r.ctx, r.e)).manque).toEqual(["présentation"]);
    await f.metiers.site.regler(r.ctx, r.e, { actif: true });
    expect((await f.metiers.site.page(slug)).restaurant.nom).toBe("Le Comptoir des Halles");
    await f.metiers.site.regler(r.ctx, r.e, { actif: false });
    expect((await refus(f.metiers.site.page(slug))).statut).toBe(404);
  });
  it("lit les horaires, les fermetures et la carte dans Feedy : on ne les saisit pas deux fois, et un changement se voit tout de suite (A13-R1, A13-C1)", async () => {
    const r = await restaurant(["site"]), slug = unique("halles");
    let p = await publier(r, slug);
    expect(p.horaires).toHaveLength(7);
    expect(p.horaires[0]).toEqual({ jour: 1, nom: "lundi", ferme: false, services: [{ de: "00:00", a: "23:59" }] });
    expect(p.ouverture).toMatchObject({ ouvert: true });
    // un horaire n'est pas un réglage du site : même glissé dans la demande, il ne change rien
    await f.metiers.site.regler(r.ctx, r.e, { horaires: { "1": [["10:00", "11:00"]] } } as never);
    expect((await f.metiers.site.page(slug)).horaires[0]!.services).toEqual([{ de: "00:00", a: "23:59" }]);
    // le gérant change ses horaires dans Feedy : le site les montre à l'appel suivant
    const midi = { "1": [["12:00", "14:30"]], "2": [["12:00", "14:30"], ["19:00", "22:00"]] };
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { horaires: midi } });
    p = await f.metiers.site.page(slug);
    expect(p.horaires[0]).toMatchObject({ ferme: false, services: [{ de: "12:00", a: "14:30" }] });
    expect(p.horaires[1]!.services).toHaveLength(2);
    expect(p.horaires[2]).toMatchObject({ nom: "mercredi", ferme: true });
    const ld = p.seo.jsonLd as { openingHoursSpecification: { dayOfWeek: string[]; opens: string }[] };
    expect(ld.openingHoursSpecification.find((x) => x.opens === "19:00")!.dayOfWeek).toEqual(["Tuesday"]);
    expect(ld.openingHoursSpecification.find((x) => x.opens === "12:00")!.dayOfWeek).toEqual(["Monday", "Tuesday"]);
    // une fermeture saisie dans Feedy
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { horaires: TOUS_LES_JOURS, fermetures: [{ du: aujourdhui(), au: ajouterJours(aujourdhui(), 1), raison: "Travaux" }, { du: "2020-01-01", au: "2020-01-02" }] } });
    p = await f.metiers.site.page(slug);
    expect(p.ouverture).toMatchObject({ ouvert: false, raison: "Travaux" });
    expect(p.fermetures).toEqual([{ du: aujourdhui(), au: ajouterJours(aujourdhui(), 1), raison: "Travaux" }]);
    // la carte : un plat ajouté se voit, un plat épuisé disparaît
    const tarte = await f.carte.creerPlat(r.ctx, r.e, { nom: "Tarte fine", description: "Pommes et caramel", prixSurPlace: 800 });
    p = await f.metiers.site.page(slug);
    expect(p.carte.plats.map((x) => x.nom)).toContain("Tarte fine");
    expect(JSON.stringify(p.seo.jsonLd)).toContain("Tarte fine");
    await f.carte.epuiser(r.ctx, r.e, tarte);
    p = await f.metiers.site.page(slug);
    expect(p.carte.plats.map((x) => x.nom)).not.toContain("Tarte fine");
    expect(JSON.stringify(p.seo.jsonLd)).not.toContain("Tarte fine");
    expect(p.carte.sections.flatMap((s) => s.plats.map((x) => x.nom)).sort()).toEqual(["Burger maison", "Eau pétillante", "Frites"]);
  });
  it("donne l'objet JSON-LD de type restaurant lu par les moteurs de recherche : nom, adresse, horaires, téléphone, carte (A13-F7)", async () => {
    const r = await restaurant(["site"]), slug = unique("ld");
    await f.metiers.site.regler(r.ctx, r.e, { cuisine: "Bistronomie", photos: [{ url: "/fichiers/facade", legende: "La façade" }] });
    const p = await publier(r, slug);
    const ld = p.seo.jsonLd as Record<string, any>;
    expect(ld).toMatchObject({ "@context": "https://schema.org", "@type": "Restaurant", name: "Le Comptoir des Halles", telephone: "+32 2 123 45 67", servesCuisine: "Bistronomie", image: "/fichiers/facade", url: `${URL_PUBLIC}/site/${slug}`,
      address: { "@type": "PostalAddress", streetAddress: "3 rue des Halles", postalCode: "1000", addressLocality: "Bruxelles", addressCountry: "BE" } });
    expect(ld.hasMenu.hasMenuSection[0].hasMenuItem.map((x: { name: string }) => x.name).sort()).toEqual(["Burger maison", "Eau pétillante", "Frites"]);
    expect(ld.hasMenu.hasMenuSection[0].hasMenuItem.find((x: { name: string }) => x.name === "Burger maison").offers).toEqual({ "@type": "Offer", price: "15.00", priceCurrency: "EUR" });
    expect(p.seo).toMatchObject({ titre: "Le Comptoir des Halles, Bruxelles", description: "Un bistrot de quartier, cuisine de saison." });
    expect(ld.acceptsReservations).toBe(false);
  });
  it("montre les boutons Réserver et Commander quand ces apps sont actives, avec leurs adresses publiques (A13-F3)", async () => {
    const r = await restaurant(["site"]), slug = unique("liens");
    expect((await publier(r, slug)).liens).toEqual({ reserver: null, commander: null });
    await f.socle.apps.activer(r.ctx, r.e, "reservations", { avecCeQuIlFaut: true });
    await f.socle.apps.activer(r.ctx, r.e, "commande-en-ligne", { avecCeQuIlFaut: true });
    const p = await f.metiers.site.page(slug), lien = (await f.enLigne.reglages(r.ctx, r.e)).lien, resa = await f.accueil.reservations.adresse(r.ctx, r.e);
    expect(p.liens).toEqual({ reserver: resa.url, commander: `${URL_PUBLIC}/c/${lien}` });
    expect((p.seo.jsonLd as { acceptsReservations: unknown }).acceptsReservations).toBe(resa.url);
    await f.socle.apps.couper(r.ctx, r.e, "reservations");
    await f.socle.apps.couper(r.ctx, r.e, "commande-en-ligne");
    expect((await f.metiers.site.page(slug)).liens).toEqual({ reserver: null, commander: null });
  });
  it("publie des annonces pour une période, et ne montre que celles en cours (A13-F9)", async () => {
    const r = await restaurant(["site"]), slug = unique("annonces"), a = (de: number | null, au: number | null) => ({ debut: de === null ? null : ajouterJours(aujourdhui(), de), fin: au === null ? null : ajouterJours(aujourdhui(), au) });
    await publier(r, slug);
    const noel = await f.metiers.site.publierAnnonce(r.ctx, r.e, { sorte: "fermeture", titre: "Fermé le 25 décembre", ...a(0, 3) });
    await f.metiers.site.publierAnnonce(r.ctx, r.e, { sorte: "soiree", titre: "Soirée jazz", texte: "Vendredi dès 20 h", ...a(5, 6) });
    await f.metiers.site.publierAnnonce(r.ctx, r.e, { sorte: "menu", titre: "Ancien menu", ...a(-9, -2) });
    await f.metiers.site.publierAnnonce(r.ctx, r.e, { titre: "Réservation conseillée le week-end" });
    expect((await f.metiers.site.page(slug)).annonces.map((x) => x.titre).sort()).toEqual(["Fermé le 25 décembre", "Réservation conseillée le week-end"]);
    expect((await f.metiers.site.annonces(r.ctx, r.e))).toHaveLength(4);
    await f.metiers.site.modifierAnnonce(r.ctx, r.e, noel.id, { fin: ajouterJours(aujourdhui(), -1) });
    expect((await f.metiers.site.page(slug)).annonces.map((x) => x.titre)).toEqual(["Réservation conseillée le week-end"]);
    await f.metiers.site.retirerAnnonce(r.ctx, r.e, noel.id);
    expect((await refus(f.metiers.site.retirerAnnonce(r.ctx, r.e, noel.id))).statut).toBe(404);
    expect((await refus(f.metiers.site.publierAnnonce(r.ctx, r.e, { titre: " " }))).code).toBe("titre-manquant");
    expect((await refus(f.metiers.site.publierAnnonce(r.ctx, r.e, { titre: "X", debut: "2026-12-10", fin: "2026-12-01" }))).code).toBe("dates-inversees");
    expect((await refus(f.metiers.site.publierAnnonce(r.ctx, r.e, { titre: "X", debut: "demain" }))).code).toBe("date-invalide");
  });
  it("sert le site en plusieurs langues, avec la carte traduite, et retombe sur la langue du restaurant sinon (A13-F8)", async () => {
    const r = await restaurant(["site"]), slug = unique("langues");
    await f.carte.traduire(r.ctx, r.e, "plat", r.p.burger, "en", { nom: "House burger", description: "" });
    await f.metiers.site.regler(r.ctx, r.e, { slug, actif: true, presentation: "Bienvenue chez nous.", histoire: "Fondé en 1998.", langues: ["en"], traductions: { en: { presentation: "Welcome.", description: "A cosy bistro in Brussels." } } });
    const fr = await f.metiers.site.page(slug), en = await f.metiers.site.page(slug, "en"), nl = await f.metiers.site.page(slug, "nl");
    expect(fr).toMatchObject({ langue: "fr", presentation: "Bienvenue chez nous.", langues: ["fr", "en"] });
    expect(en).toMatchObject({ langue: "en", presentation: "Welcome.", histoire: "Fondé en 1998.", seo: { description: "A cosy bistro in Brussels." } });
    expect(en.carte.plats.map((x) => x.nom)).toContain("House burger");
    expect(nl).toMatchObject({ langue: "fr", presentation: "Bienvenue chez nous." });
  });
  it("règle les pages, les textes, les photos, l'équipe et le nom de domaine, et refuse ce qui est mal formé (A13-F1, F4, F5, F6)", async () => {
    const [a, b] = [await restaurant(["site"]), await restaurant(["site"])], slug = unique("reglages"), domaine = `${unique("chez")}.be`.replace(/_/g, "-");
    await f.metiers.site.regler(a.ctx, a.e, { slug, actif: true, domaine: domaine.toUpperCase(), logo: "/fichiers/logo", pages: ["carte", "accueil", "photos", "equipe"], presentation: " Notre maison. ", histoire: "Depuis 1998.",
      equipe: [{ nom: "Inès Laurent", role: "Cheffe", photo: "/fichiers/ines" }], photos: [{ url: "/fichiers/salle", legende: "La salle" }, { url: "https://exemple.be/terrasse.jpg" }] });
    const p = await f.metiers.site.page(slug);
    expect(p).toMatchObject({ pages: ["accueil", "carte", "equipe", "photos"], presentation: "Notre maison.", histoire: "Depuis 1998.", domaine, restaurant: { logo: "/fichiers/logo" },
      equipe: [{ nom: "Inès Laurent", role: "Cheffe", photo: "/fichiers/ines" }], photos: [{ url: "/fichiers/salle", legende: "La salle" }, { url: "https://exemple.be/terrasse.jpg" }], seo: { url: `https://${domaine}` } });
    // le domaine n'est qu'enregistré, et reste unique
    expect((await refus(f.metiers.site.regler(b.ctx, b.e, { domaine }))).code).toBe("domaine-pris");
    expect((await refus(f.metiers.site.regler(b.ctx, b.e, { domaine: "https://x.be" }))).code).toBe("reglages-invalides");
    expect((await refus(f.metiers.site.regler(b.ctx, b.e, { photos: [{ url: "javascript:alert(1)" }] }))).code).toBe("reglages-invalides");
    expect((await refus(f.metiers.site.regler(b.ctx, b.e, { pages: ["blog"] }))).code).toBe("reglages-invalides");
    // les champs absents ne changent pas
    await f.metiers.site.regler(a.ctx, a.e, { histoire: "Depuis 2001." });
    expect(await f.metiers.site.page(slug)).toMatchObject({ presentation: "Notre maison.", histoire: "Depuis 2001.", domaine });
  });
  it("ne dépose aucun cookie, donc pas de bandeau (A13-R3), et réserve les réglages à qui gère le site", async () => {
    const r = await restaurant(["site"]), slug = unique("cookies"), serveur = await membre(r, "serveur");
    expect((await publier(r, slug)).cookies).toEqual({ banniere: false });
    expect((await refus(f.metiers.site.regler(serveur, r.e, { presentation: "Piraté" }))).statut).toBe(403);
    expect((await refus(f.metiers.site.publierAnnonce(serveur, r.e, { titre: "Piraté" }))).statut).toBe(403);
  });
});

// ---------- Par HTTP
describe("les routes HTTP des quatre apps", () => {
  let app: INestApplication, e = "", jeton = "", compte = "";
  const http = () => request(app.getHttpServer());
  const moi = (r: request.Test) => r.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", compte);
  beforeAll(async () => {
    app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication();
    await app.init();
    const email = `http-metiers-${Date.now()}@exemple.be`;
    const i = await http().post("/inscription").send({ compte: "Chez Http", etablissement: { nom: "Chez Http", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
    compte = i.body.compteId; e = i.body.etablissementId;
    jeton = (await http().post("/connexion").send({ email, motDePasse: "un-mot-de-passe-long" })).body.jeton;
    for (const a of ["site", "borne", "hotels", "livraison"]) expect((await moi(http().post(`/etablissements/${e}/apps/${a}`)).send({ avecCeQuIlFaut: true })).status).toBeLessThan(300);
    await moi(http().patch(`/etablissements/${e}`)).send({ adresse: "1 rue X", codePostal: "1000", ville: "Bruxelles" });
  });
  afterAll(async () => { await app.close(); });

  it("règle et sert le site : l'adresse est vérifiée, le public n'a pas besoin de compte", async () => {
    const slug = unique("http");
    expect((await http().get(`/site/${slug}`)).status).toBe(404);
    expect((await moi(http().put(`/etablissements/${e}/site`)).send({ slug: "Mal Écrit" })).body.code).toBe("reglages-invalides");
    expect((await moi(http().put(`/etablissements/${e}/site`)).send({ slug, actif: true, presentation: "Bienvenue." })).status).toBe(204);
    expect((await moi(http().get(`/etablissements/${e}/site/adresse`)).query({ slug })).body).toEqual({ disponible: true, raison: null });
    const p = await http().get(`/site/${slug}`);
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ restaurant: { nom: "Chez Http" }, presentation: "Bienvenue.", cookies: { banniere: false }, seo: { jsonLd: { "@type": "Restaurant", name: "Chez Http" } } });
    expect((await http().get(`/site/${slug}?langue=zz9`)).status).toBe(200);
    expect((await moi(http().post(`/etablissements/${e}/site/annonces`)).send({ titre: "Fermé lundi", sorte: "fermeture" })).status).toBe(201);
    expect((await http().get(`/site/${slug}`)).body.annonces).toHaveLength(1);
  });
  it("ajoute une borne et la sert par son jeton, sans compte", async () => {
    const b = await moi(http().post(`/etablissements/${e}/bornes`)).send({ nom: "Borne HTTP" });
    expect(b.status).toBe(201);
    expect(b.body.adresse).toContain(`/borne/${b.body.jeton}`);
    const page = await http().get(`/borne/${b.body.jeton}`);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ disponible: true, restaurant: { nom: "Chez Http" } });
    expect((await http().get("/borne/inconnue")).status).toBe(404);
    expect((await http().post(`/borne/${b.body.jeton}/commandes`).send({ lieu: "ailleurs", lignes: [] })).body.code).toBe("requete-invalide");
    expect((await http().post(`/borne/${b.body.jeton}/commandes`).send({ lieu: "sur-place", lignes: [] })).body.code).toBe("panier-vide");
    expect((await moi(http().put(`/etablissements/${e}/bornes/${b.body.id}/service`)).send({ horsService: true })).status).toBe(204);
    expect((await http().get(`/borne/${b.body.jeton}`)).body).toMatchObject({ disponible: false });
  });
  it("ajoute une chambre et la sert par son jeton ; le suivi d'une livraison inconnue est introuvable", async () => {
    const c = await moi(http().post(`/etablissements/${e}/hotels/chambres`)).send({ numero: "7" });
    expect(c.status).toBe(201);
    expect((await http().get(`/hotel/${c.body.jeton}`)).body).toMatchObject({ chambre: "7", peutCommander: false });
    expect((await moi(http().post(`/etablissements/${e}/hotels/sejours`)).send({ chambreId: c.body.id, client: "Marc Janssens", arrivee: aujourdhui(), depart: ajouterJours(aujourdhui(), 1), formule: "demi-pension" })).status).toBe(201);
    expect((await http().get(`/hotel/${c.body.jeton}`)).body).toMatchObject({ peutCommander: true, sejour: { formule: "demi-pension" } });
    expect((await http().post(`/hotel/${c.body.jeton}/commandes/00000000-0000-4000-8000-000000000000/porter`).send({ chambre: "7", nom: "Marc Janssens" })).status).toBe(404);
    expect((await http().get("/livraison/inconnu")).status).toBe(404);
    expect((await moi(http().get(`/etablissements/${e}/livraison/a-livrer`))).body).toEqual([]);
    expect((await http().get(`/etablissements/${e}/livraison/a-livrer`)).status).toBe(401);
  });
});

beforeAll(() => { f = creerFeedy(URL_APP, { prestataire: banque, transport: courrier, urlPublic: URL_PUBLIC }); });
afterAll(() => f.socle.base.fermer());
