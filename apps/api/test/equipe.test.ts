import "reflect-metadata";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ajouterJours, instant, jourLocal, lundiDe } from "../src/apps/equipe/temps.js";
import { creerFeedy, type Feedy } from "../src/racine.js";
import type { Contexte } from "../src/socle/contexte.js";
import { Refus } from "../src/socle/erreurs.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { URL_APP } from "./preparer.js";

let f: Feedy;
let n = 0;
const transport = new TransportMemoire();
const F = "Europe/Brussels";
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
/** Un restaurant avec les cinq apps de la famille Équipe (et la Carte, pour les ruptures). */
async function restaurant(pays = "BE") {
  const email = `equipe${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Comptoir", etablissement: { nom: "Le Comptoir", pays }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["pointage", "taches", "annonces", "carte"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  return { ...r, ctx, e, email };
}
type R = Awaited<ReturnType<typeof restaurant>>;
/** Une personne de l'équipe, avec son accès, et sa fiche. */
async function membre(r: R, role: string, nom = "Marc") {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom, email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  const ctx = await f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
  return { ctx, email, ficheId: (await f.equipe.maFiche(ctx, r.e)).id };
}
const maFiche = async (r: R, ctx: Contexte = r.ctx) => (await f.equipe.maFiche(ctx, r.e)).id;
/** Les messages partis vers une adresse, du plus ancien au plus récent. */
async function messages(email: string) { await f.socle.messagerie.envoyer(200); return transport.envoyes.filter((m) => m.destinataire === email); }
const journal = async (r: R, action: string) => (await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT cible, donnees, membre_id FROM journal WHERE action = ${action} ORDER BY id`))).rows as { cible: string | null; donnees: Record<string, any>; membre_id: string | null }[];
/** Distribue tous les événements en attente (ceux des tests d'avant compris). */
async function distribuer() {
  let echecs = 0;
  for (;;) { const r = await f.socle.evenements.traiter(); echecs += r.echecs; if (!r.traites) return { echecs }; }
}
const t = (jour: string, heure: string) => instant(jour, heure, F);
const dans = (minutes: number) => new Date(Date.now() + minutes * 60_000);
/** Une semaine loin dans l'avenir (un lundi), pour que rien ne dépende de l'heure du test. */
const LUNDI = "2027-03-01", MARDI = "2027-03-02", MERCREDI = "2027-03-03";
/** Une semaine passée, entière dans son mois. */
const PASSE = "2026-10-05";
const creneau = (r: R, ficheId: string | null, jour: string, de: string, a: string, poste = "Salle", pauseMinutes = 0) => f.planning.creerCreneau(r.ctx, r.e, { ficheId, poste, debut: t(jour, de), fin: t(jour, a), pauseMinutes });

beforeAll(() => { f = creerFeedy(URL_APP, { transport, stockage: join(tmpdir(), `feedy-test-${Date.now()}`) }); });
afterAll(() => f.socle.base.fermer());

describe("Équipe : les fiches", () => {
  it("une fiche complète un membre : l'équipe est la liste des membres, pas une seconde liste", async () => {
    const r = await restaurant(), s = await membre(r, "serveur", "Léa");
    const liste = await f.equipe.liste(r.ctx, r.e);
    expect(liste.map((x) => [x.nom, x.aUnAcces])).toEqual([["Inès", true], ["Léa", true]]);
    await f.equipe.modifierFiche(r.ctx, r.e, s.ficheId, { poste: "Salle", contrat: "CDI", tauxHoraire: 1450, minutesSemaine: 38 * 60, debut: "2026-09-01", competences: ["Salle", "Bar", "Bar "] });
    expect(await f.equipe.fiche(r.ctx, r.e, s.ficheId)).toMatchObject({ nom: "Léa", poste: "Salle", contrat: "CDI", tauxHoraire: 1450, minutesSemaine: 2280, debut: "2026-09-01", competences: ["Salle", "Bar"], membreId: s.ctx.membreId });
    // rien n'a été ajouté aux membres
    expect((await f.socle.droits.membres(r.ctx)).length).toBe(2);
  });
  it("un employé sans accès au logiciel a sa fiche aussi (un plongeur qui n'a pas de compte)", async () => {
    const r = await restaurant();
    const id = await f.equipe.creerFiche(r.ctx, r.e, { nom: " Sam ", poste: "Plonge", contrat: "Extra", tauxHoraire: 1300 });
    expect(await f.equipe.fiche(r.ctx, r.e, id)).toMatchObject({ nom: "Sam", aUnAcces: false, membreId: null, tauxHoraire: 1300 });
    expect((await f.socle.droits.membres(r.ctx)).length).toBe(1);
  });
  it("à l'arrivée d'un employé, on peut créer son accès avec sa fiche : il reçoit son invitation (A29-F8)", async () => {
    const r = await restaurant(), roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === "cuisine")!.id, email = `nouveau${++n}-${Date.now()}@exemple.be`;
    const id = await f.equipe.creerFiche(r.ctx, r.e, { nom: "Noé", poste: "Cuisine", secteur: "cuisine", acces: { email, roleId } });
    expect(await f.equipe.fiche(r.ctx, r.e, id)).toMatchObject({ nom: "Noé", aUnAcces: true, secteur: "cuisine", email });
    expect((await f.equipe.liste(r.ctx, r.e)).filter((x) => x.nom === "Noé").length).toBe(1);
    expect((await messages(email))[0]!.sujet).toContain("vous invite");
  });
  it("les documents attendus viennent du pays ; on note ceux qui sont reçus (A29-F2, A29-F8)", async () => {
    const r = await restaurant("FR"), id = await f.equipe.creerFiche(r.ctx, r.e, { nom: "Sam" });
    expect((await f.equipe.fiche(r.ctx, r.e, id)).documents.map((d) => [d.cle, d.recuLe])).toContainEqual(["dpae", null]);
    await f.equipe.marquerDocument(r.ctx, r.e, id, "dpae", true);
    expect((await f.equipe.fiche(r.ctx, r.e, id)).documents.find((d) => d.cle === "dpae")!.recuLe).toBe(jourLocal(new Date(), "Europe/Paris"));
    expect((await refus(f.equipe.marquerDocument(r.ctx, r.e, id, "dimona", true))).statut).toBe(404);
  });
  it("refuse une fiche sans nom, un taux qui n'est pas en centimes entiers, des dates à l'envers", async () => {
    const r = await restaurant();
    expect((await refus(f.equipe.creerFiche(r.ctx, r.e, { nom: " " }))).code).toBe("nom-manquant");
    expect((await refus(f.equipe.creerFiche(r.ctx, r.e, { nom: "X", tauxHoraire: 14.5 }))).code).toBe("montant-invalide");
    expect((await refus(f.equipe.creerFiche(r.ctx, r.e, { nom: "X", debut: "2026-05-01", fin: "2026-04-01" }))).code).toBe("dates-inversees");
  });
  it("un changement de taux ou de contrat garde l'avant et l'après dans le journal", async () => {
    const r = await restaurant(), id = await f.equipe.creerFiche(r.ctx, r.e, { nom: "Sam", tauxHoraire: 1300 });
    await f.equipe.modifierFiche(r.ctx, r.e, id, { tauxHoraire: 1400 });
    expect((await journal(r, "equipe.fiche.contrat"))[0]).toMatchObject({ cible: "Sam", donnees: { avant: { tauxHoraire: 1300 }, apres: { tauxHoraire: 1400 } }, membre_id: r.ctx.membreId });
  });
});

describe("Équipe : les données du personnel (G-55, A29-R1)", () => {
  it("un serveur ne voit ni le taux horaire ni le contrat d'un collègue ; il voit sa propre fiche en entier", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    await f.equipe.modifierFiche(r.ctx, r.e, lea.ficheId, { poste: "Salle", contrat: "CDI", tauxHoraire: 1450, telephone: "0470 00 00 01", fin: "2027-01-01" });
    await f.equipe.modifierFiche(r.ctx, r.e, tom.ficheId, { poste: "Bar", contrat: "CDD", tauxHoraire: 1600, telephone: "0470 00 00 02" });
    const vuParLea = await f.equipe.liste(lea.ctx, r.e), deTom = vuParLea.find((x) => x.nom === "Tom")!;
    expect(deTom).toEqual({ id: tom.ficheId, nom: "Tom", poste: "Bar", secteur: null, competences: [], aUnAcces: true, moi: false, parti: false });
    for (const champ of ["tauxHoraire", "contrat", "telephone", "email", "adresse", "debut", "fin", "documents", "minutesSemaine"]) expect(deTom).not.toHaveProperty(champ);
    expect(vuParLea.find((x) => x.moi)).toMatchObject({ nom: "Léa", contrat: "CDI", tauxHoraire: 1450, telephone: "0470 00 00 01" });
    expect(await f.equipe.maFiche(lea.ctx, r.e)).toMatchObject({ tauxHoraire: 1450, contrat: "CDI" });
    expect(await f.equipe.fiche(lea.ctx, r.e, lea.ficheId)).toMatchObject({ tauxHoraire: 1450 });
    const non = await refus(f.equipe.fiche(lea.ctx, r.e, tom.ficheId));
    expect([non.statut, non.code]).toEqual([403, "droit-manquant"]);
  });
  it("un serveur ne peut ni créer ni modifier une fiche, ni voir les alertes de contrat, ni le coût du planning, ni les heures des autres", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    for (const p of [() => f.equipe.creerFiche(lea.ctx, r.e, { nom: "X" }), () => f.equipe.modifierFiche(lea.ctx, r.e, lea.ficheId, { tauxHoraire: 9999 }), () => f.equipe.alertes(lea.ctx, r.e), () => f.equipe.depart(lea.ctx, r.e, tom.ficheId),
      () => f.planning.cout(lea.ctx, r.e, LUNDI), () => f.pointage.feuilles(lea.ctx, r.e, LUNDI, { ficheId: tom.ficheId }), () => f.pointage.heuresValidees(lea.ctx, r.e, "2026-10")]) expect((await refus(p())).statut).toBe(403);
  });
  it("le coût du planning montre des salaires : il faut gérer l'équipe, pas seulement le planning", async () => {
    const r = await restaurant(), role = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === "responsable")!;
    await f.socle.droits.reglerRole(r.ctx, role.id, [...role.droits, "planning.gerer", "pointage.valider"]);
    const resp = await membre(r, "responsable", "Paul");
    expect((await f.planning.semaine(resp.ctx, r.e, LUNDI)).creneaux).toEqual([]);
    expect((await refus(f.planning.cout(resp.ctx, r.e, LUNDI))).detail).toEqual({ droit: "equipe.gerer" });
    // les heures validées partent sans le taux ni le contrat pour qui ne gère pas l'équipe
    await f.pointage.modifier(r.ctx, r.e, { ficheId: resp.ficheId, arrivee: t(PASSE, "10:00"), depart: t(PASSE, "18:00") }, "Saisie de la semaine");
    await f.pointage.validerSemaine(r.ctx, r.e, PASSE);
    expect((await f.pointage.heuresValidees(resp.ctx, r.e, "2026-10")).personnes[0]).not.toHaveProperty("tauxHoraire");
    expect((await f.pointage.heuresValidees(r.ctx, r.e, "2026-10")).personnes[0]).toHaveProperty("tauxHoraire");
  });
  it("un autre restaurant ne voit rien de cette équipe", async () => {
    const a = await restaurant(), b = await restaurant(), id = await f.equipe.creerFiche(a.ctx, a.e, { nom: "Sam", tauxHoraire: 1300 });
    expect((await refus(f.equipe.fiche(b.ctx, a.e, id))).statut).toBe(404);
    expect((await refus(f.equipe.fiche(b.ctx, b.e, id))).statut).toBe(404);
    expect((await f.socle.base.pourCompte(b.compteId, (tx) => tx.execute(sql`SELECT count(*)::int AS n FROM equipe_fiches WHERE id = ${id}::uuid`))).rows).toEqual([{ n: 0 }]);
  });
  it("une app coupée refuse, en disant quoi faire", async () => {
    const r = await restaurant();
    await f.socle.apps.couper(r.ctx, r.e, "annonces");
    const non = await refus(f.annonces.priseDePoste(r.ctx, r.e));
    expect([non.statut, non.code]).toEqual([409, "app-coupee"]);
  });
});

describe("Équipe : congés, fins de contrat, départs", () => {
  it("un employé demande un congé, le gérant l'accepte, l'employé est prévenu (A29-F3, A29-F6)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    const id = await f.equipe.demanderConge(lea.ctx, r.e, { du: "2027-07-05", au: "2027-07-11", motif: "Vacances" });
    expect((await f.equipe.conges(r.ctx, r.e))).toEqual([expect.objectContaining({ id, nom: "Léa", statut: "demande", du: "2027-07-05", au: "2027-07-11" })]);
    // seul le gérant décide ; un collègue ne voit pas la demande
    expect((await refus(f.equipe.deciderConge(lea.ctx, r.e, id, { accepte: true }))).statut).toBe(403);
    expect(await f.equipe.conges(tom.ctx, r.e)).toEqual([]);
    expect((await refus(f.equipe.annulerConge(tom.ctx, r.e, id))).statut).toBe(404);
    await f.equipe.deciderConge(r.ctx, r.e, id, { accepte: true, reponse: "Bonnes vacances" });
    expect((await f.equipe.conges(lea.ctx, r.e))[0]).toMatchObject({ statut: "accepte", reponse: "Bonnes vacances" });
    const m = (await messages(lea.email)).at(-1)!;
    expect(m.sujet).toBe("Votre demande est acceptée");
    expect(m.corps).toContain("du lundi 5 juillet au dimanche 11 juillet");
    expect((await refus(f.equipe.deciderConge(r.ctx, r.e, id, { accepte: false }))).code).toBe("deja-decide");
  });
  it("refuse deux demandes sur les mêmes dates, et des dates à l'envers ; une demande refusée libère les dates", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    const id = await f.equipe.demanderConge(lea.ctx, r.e, { du: "2027-07-05", au: "2027-07-11" });
    expect((await refus(f.equipe.demanderConge(lea.ctx, r.e, { du: "2027-07-10", au: "2027-07-12" }))).code).toBe("conge-en-double");
    expect((await refus(f.equipe.demanderConge(lea.ctx, r.e, { du: "2027-07-12", au: "2027-07-10" }))).code).toBe("dates-inversees");
    await f.equipe.deciderConge(r.ctx, r.e, id, { accepte: false });
    await f.equipe.demanderConge(lea.ctx, r.e, { du: "2027-07-10", au: "2027-07-12" });
    // un employé ne demande pas pour un autre ; le gérant saisit une absence, acceptée tout de suite
    expect((await refus(f.equipe.demanderConge(lea.ctx, r.e, { du: "2027-08-01", au: "2027-08-02", ficheId: await maFiche(r) }))).statut).toBe(403);
    await f.equipe.demanderConge(r.ctx, r.e, { sorte: "maladie", du: "2027-08-01", au: "2027-08-02", ficheId: lea.ficheId });
    expect((await f.equipe.conges(lea.ctx, r.e)).map((c) => [c.sorte, c.statut])).toEqual([["conge", "refuse"], ["conge", "demande"], ["maladie", "accepte"]]);
  });
  it("prévient avant la fin d'un contrat ou d'une période d'essai ; le délai se règle (A29-F7)", async () => {
    const r = await restaurant(), aujourdhui = jourLocal(new Date(), F);
    await f.equipe.creerFiche(r.ctx, r.e, { nom: "Sam", fin: ajouterJours(aujourdhui, 20) });
    await f.equipe.creerFiche(r.ctx, r.e, { nom: "Zoé", finEssai: ajouterJours(aujourdhui, 3) });
    await f.equipe.creerFiche(r.ctx, r.e, { nom: "Max", fin: ajouterJours(aujourdhui, 90) });
    expect((await f.equipe.alertes(r.ctx, r.e)).map((a) => [a.nom, a.sorte, a.dansJours])).toEqual([["Zoé", "fin-essai", 3], ["Sam", "fin-contrat", 20]]);
    await f.equipe.reglerAlertes(r.ctx, r.e, 7);
    expect((await f.equipe.alertes(r.ctx, r.e)).map((a) => a.nom)).toEqual(["Zoé"]);
  });
  it("le départ d'un employé coupe son accès le jour même ; son historique reste (A29-R3, A29-C1)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    await f.socle.auth.definirCode(lea.ctx, "4321");
    await f.pointage.pointerAvecCode(r.ctx, r.e, "4321", "arrivee");
    await f.pointage.pointerAvecCode(r.ctx, r.e, "4321", "depart");
    const futur = await creneau(r, lea.ficheId, LUNDI, "10:00", "15:00");
    expect(await f.equipe.depart(r.ctx, r.e, lea.ficheId, { motif: "Fin de saison" })).toEqual({ accesCoupe: true, date: jourLocal(new Date(), F) });
    // plus de session possible dans ce compte, plus de code personnel
    expect((await refus(f.socle.auth.contexte(lea.ctx.utilisateurId, r.compteId))).statut).toBe(401);
    expect((await refus(f.pointage.pointerAvecCode(r.ctx, r.e, "4321", "arrivee"))).statut).toBe(401);
    // l'historique reste : sa fiche, ses heures, la trace du départ
    expect(await f.equipe.fiche(r.ctx, r.e, lea.ficheId)).toMatchObject({ nom: "Léa", parti: true, departMotif: "Fin de saison" });
    expect((await f.pointage.feuilles(r.ctx, r.e, jourLocal(new Date(), F), { ficheId: lea.ficheId })).feuilles[0]!.pointages.length).toBe(1);
    expect((await journal(r, "equipe.depart"))[0]).toMatchObject({ cible: "Léa", donnees: { accesCoupe: true, motif: "Fin de saison" } });
    expect((await journal(r, "membre.retire")).length).toBe(1);
    // ses créneaux à venir redeviennent des postes à couvrir, et on ne lui en donne plus
    expect((await f.planning.semaine(r.ctx, r.e, LUNDI)).creneaux.find((c) => c.id === futur)).toMatchObject({ ficheId: null });
    expect((await refus(creneau(r, lea.ficheId, MARDI, "10:00", "15:00"))).code).toBe("personne-partie");
    expect((await refus(f.equipe.depart(r.ctx, r.e, lea.ficheId))).code).toBe("deja-parti");
  });
  it("un départ à venir ne coupe rien avant sa date ; le jour venu, l'accès est coupé", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), date = ajouterJours(jourLocal(new Date(), F), 10);
    expect(await f.equipe.depart(r.ctx, r.e, lea.ficheId, { date })).toEqual({ accesCoupe: false, date });
    await f.socle.auth.contexte(lea.ctx.utilisateurId, r.compteId);
    expect(await f.equipe.appliquerDeparts(r.ctx, r.e)).toEqual([]);
    expect(await f.equipe.appliquerDeparts(r.ctx, r.e, { aujourdhui: date })).toEqual(["Léa"]);
    expect((await refus(f.socle.auth.contexte(lea.ctx.utilisateurId, r.compteId))).statut).toBe(401);
  });
  it("le dernier gérant ne peut pas partir : rien n'est noté", async () => {
    const r = await restaurant(), moi = await maFiche(r);
    expect((await refus(f.equipe.depart(r.ctx, r.e, moi))).code).toBe("dernier-gerant");
    expect(await f.equipe.fiche(r.ctx, r.e, moi)).toMatchObject({ departLe: null, parti: false });
  });
});

describe("Équipe : pourboires (A29-F4, A29-R2)", () => {
  async function avecPourboires(r: R, montants: number[]) {
    await f.socle.base.pourCompte(r.compteId, async (tx) => {
      const c = await tx.execute(sql`INSERT INTO commandes (compte_id, etablissement_id, numero) VALUES (${r.compteId}::uuid, ${r.e}::uuid, 1) RETURNING id`);
      for (const p of montants) await tx.execute(sql`INSERT INTO paiements (compte_id, commande_id, montant, pourboire, moyen, origine, statut) VALUES (${r.compteId}::uuid, ${(c.rows[0] as { id: string }).id}::uuid, 2000, ${p}, 'carte', 'serveur', 'reussi')`);
      // un paiement échoué ne compte pas
      await tx.execute(sql`INSERT INTO paiements (compte_id, commande_id, montant, pourboire, moyen, origine, statut) VALUES (${r.compteId}::uuid, ${(c.rows[0] as { id: string }).id}::uuid, 2000, 5000, 'carte', 'client', 'echoue')`);
    });
  }
  const periode = () => { const j = jourLocal(new Date(), F); return { du: ajouterJours(j, -3), au: j }; };

  it("parts égales par défaut : la somme des parts fait exactement le total", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    await membre(r, "cuisine", "Tom");
    await avecPourboires(r, [500, 300, 201]);
    const p = await f.equipe.pourboires(r.ctx, r.e, periode());
    expect(p).toMatchObject({ total: 1001, regle: "egal", repli: false });
    expect("parts" in p && p.parts.map((x) => [x.nom, x.part])).toEqual([["Inès", 334], ["Léa", 334], ["Tom", 333]]);
    // chacun voit sa part, pas celle des autres
    const pourLea = await f.equipe.pourboires(lea.ctx, r.e, periode());
    expect(pourLea).toEqual({ ...periode(), total: 1001, regle: "egal", repli: false, maPart: 334 });
  });
  it("selon les heures pointées, ou selon le poste : la règle est celle que le restaurant a choisie", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "cuisine", "Tom"), hier = ajouterJours(jourLocal(new Date(), F), -1);
    await f.equipe.modifierFiche(r.ctx, r.e, await maFiche(r), { auxPourboires: false });
    await f.equipe.modifierFiche(r.ctx, r.e, lea.ficheId, { poste: "Salle" });
    await f.equipe.modifierFiche(r.ctx, r.e, tom.ficheId, { poste: "Cuisine" });
    await f.pointage.modifier(r.ctx, r.e, { ficheId: lea.ficheId, arrivee: t(hier, "10:00"), depart: t(hier, "16:00") }, "Saisie");
    await f.pointage.modifier(r.ctx, r.e, { ficheId: tom.ficheId, arrivee: t(hier, "10:00"), depart: t(hier, "13:00"), pauseMinutes: 60 }, "Saisie");
    await avecPourboires(r, [1000]);
    expect((await refus(f.equipe.reglerPourboires(lea.ctx, r.e, { regle: "heures" }))).statut).toBe(403);
    await f.equipe.reglerPourboires(r.ctx, r.e, { regle: "heures" });
    const h = await f.equipe.pourboires(r.ctx, r.e, periode());
    expect("parts" in h && h.parts).toEqual([{ ficheId: lea.ficheId, nom: "Léa", poste: "Salle", minutes: 360, part: 750 }, { ficheId: tom.ficheId, nom: "Tom", poste: "Cuisine", minutes: 120, part: 250 }]);
    await f.equipe.reglerPourboires(r.ctx, r.e, { regle: "poste", poids: { Salle: 2, Cuisine: 1 } });
    const p = await f.equipe.pourboires(r.ctx, r.e, periode());
    expect("parts" in p && p.parts.map((x) => x.part)).toEqual([667, 333]);
    expect((await f.equipe.pourboires(tom.ctx, r.e, periode())).maPart).toBe(333);
  });
});

describe("Planning", () => {
  it("un employé voit son planning de la semaine dès la publication, pas avant ; il est prévenu (A27-C1, A27-F2, A27-F8)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "cuisine", "Tom");
    await creneau(r, lea.ficheId, LUNDI, "10:00", "15:00"); await creneau(r, lea.ficheId, MARDI, "18:00", "23:00"); await creneau(r, tom.ficheId, LUNDI, "09:00", "15:00", "Cuisine");
    expect((await f.planning.monPlanning(lea.ctx, r.e, LUNDI)).creneaux).toEqual([]);
    expect(await f.planning.semaine(r.ctx, r.e, LUNDI)).toMatchObject({ publie: false, brouillons: 3 });
    expect(await f.planning.publier(r.ctx, r.e, MERCREDI)).toEqual({ publies: 3, prevenus: ["Léa", "Tom"], alertes: 0 });
    expect((await f.planning.monPlanning(lea.ctx, r.e, LUNDI)).creneaux.map((c) => [c.jour, c.de, c.a, c.poste])).toEqual([[LUNDI, "10:00", "15:00", "Salle"], [MARDI, "18:00", "23:00", "Salle"]]);
    const m = (await messages(lea.email)).at(-1)!;
    expect(m.sujet).toBe("Votre planning de la semaine du lundi 1 mars");
    expect(m.corps).toContain("- lundi 1 mars, de 10:00 à 15:00 (Salle)");
    expect(m.corps).not.toContain("Cuisine");
    // il voit aussi celui de ses collègues, pour proposer un échange
    expect((await f.planning.semainePubliee(lea.ctx, r.e, LUNDI)).creneaux.map((c) => [c.nom, c.aMoi])).toEqual([["Tom", false], ["Léa", true], ["Léa", true]]);
    expect((await refus(f.planning.publier(r.ctx, r.e, LUNDI))).code).toBe("rien-a-publier");
    for (const p of [() => f.planning.publier(lea.ctx, r.e, LUNDI), () => f.planning.semaine(lea.ctx, r.e, LUNDI), () => creneau({ ...r, ctx: lea.ctx }, lea.ficheId, LUNDI, "10:00", "12:00")]) expect((await refus(p())).statut).toBe(403);
  });
  it("après la publication, chaque changement prévient la personne concernée (A27-F8)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    const a = await creneau(r, lea.ficheId, LUNDI, "10:00", "15:00"), b = await creneau(r, lea.ficheId, MARDI, "10:00", "15:00"), c = await creneau(r, lea.ficheId, MERCREDI, "10:00", "15:00");
    // un brouillon qui change ne prévient personne
    await f.planning.modifierCreneau(r.ctx, r.e, a, { fin: t(LUNDI, "16:00") });
    expect((await messages(lea.email)).filter((m) => m.sujet === "Votre planning a changé")).toEqual([]);
    await f.planning.publier(r.ctx, r.e, LUNDI);
    await f.planning.modifierCreneau(r.ctx, r.e, a, { debut: t(LUNDI, "11:00") });
    await f.planning.modifierCreneau(r.ctx, r.e, b, { ficheId: tom.ficheId });
    await f.planning.supprimerCreneau(r.ctx, r.e, c);
    const changements = (await messages(lea.email)).filter((m) => m.sujet === "Votre planning a changé").map((m) => m.corps);
    expect(changements.length).toBe(3);
    expect(changements[0]).toContain("Avant : lundi 1 mars, de 10:00 à 16:00 (Salle).\nMaintenant : lundi 1 mars, de 11:00 à 16:00 (Salle).");
    expect(changements[1]).toContain("Vous ne travaillez plus mardi 2 mars");
    expect(changements[2]).toContain("Votre créneau est annulé : mercredi 3 mars");
    expect((await messages(tom.email)).at(-1)!.corps).toContain("Un créneau vous est confié : mardi 2 mars, de 10:00 à 15:00 (Salle).");
    // un nouveau créneau dans une semaine publiée reste un brouillon jusqu'à la prochaine publication
    await creneau(r, tom.ficheId, MERCREDI, "18:00", "22:00");
    expect((await f.planning.monPlanning(tom.ctx, r.e, LUNDI)).creneaux.length).toBe(1);
    expect(await f.planning.publier(r.ctx, r.e, LUNDI)).toMatchObject({ publies: 1, prevenus: ["Tom"] });
  });
  it("les alertes préviennent sans bloquer : repos insuffisant, trop d'heures, poste non couvert (A27-F7, A27-R1)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    await creneau(r, lea.ficheId, LUNDI, "16:00", "23:30"); await creneau(r, lea.ficheId, MARDI, "08:00", "18:00"); await creneau(r, null, MERCREDI, "18:00", "23:00", "Bar");
    const s = await f.planning.semaine(r.ctx, r.e, LUNDI);
    expect(s.alertes.map((a) => a.sorte).sort()).toEqual(["poste-non-couvert", "repos-insuffisant", "trop-d-heures-jour"]);
    expect(s.alertes.find((a) => a.sorte === "repos-insuffisant")!.message).toBe("Léa n'a que 8 h 30 de repos avant mardi 2 mars : il en faut 11 h.");
    expect(s.avertissement).toContain("à faire valider par un juriste");
    // on publie quand même
    expect(await f.planning.publier(r.ctx, r.e, LUNDI)).toMatchObject({ publies: 3, alertes: 3 });
    expect((await f.planning.reglages(r.ctx, r.e)).regles).toMatchObject({ pays: "BE", reposEntreJournees: 660 });
  });
  it("un congé accepté et une indisponibilité déclarée se voient dans les alertes (A27-F6)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    await f.equipe.deciderConge(r.ctx, r.e, await f.equipe.demanderConge(lea.ctx, r.e, { du: LUNDI, au: LUNDI }), { accepte: true });
    const d = await f.planning.declarerDisponibilite(tom.ctx, r.e, { sorte: "indisponible", jour: 2, de: "17:00", note: "Cours du soir" });
    await f.planning.declarerDisponibilite(tom.ctx, r.e, { sorte: "souhait", date: MERCREDI, note: "Plutôt le midi" });
    await creneau(r, lea.ficheId, LUNDI, "10:00", "15:00"); await creneau(r, tom.ficheId, MARDI, "18:00", "22:00"); await creneau(r, tom.ficheId, MARDI, "10:00", "14:00");
    expect((await f.planning.semaine(r.ctx, r.e, LUNDI)).alertes.map((a) => [a.sorte, a.jour])).toEqual([["en-conge", LUNDI], ["indisponible", MARDI]]);
    // chacun voit les siennes, celui qui fait le planning les voit toutes
    expect((await f.planning.disponibilites(r.ctx, r.e)).map((x) => [x.nom, x.sorte])).toEqual([["Tom", "indisponible"], ["Tom", "souhait"]]);
    expect(await f.planning.disponibilites(lea.ctx, r.e)).toEqual([]);
    expect((await refus(f.planning.retirerDisponibilite(lea.ctx, r.e, d))).statut).toBe(404);
    expect((await refus(f.planning.declarerDisponibilite(tom.ctx, r.e, { sorte: "indisponible" }))).code).toBe("jour-manquant");
    await f.planning.retirerDisponibilite(tom.ctx, r.e, d);
    expect((await f.planning.semaine(r.ctx, r.e, LUNDI)).alertes.map((a) => a.sorte)).toEqual(["en-conge"]);
  });
  it("le coût du planning se calcule avec le taux de chaque contrat, et se compare au chiffre d'affaires prévu (A27-R3, A27-F4)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "cuisine", "Tom"), sam = await f.equipe.creerFiche(r.ctx, r.e, { nom: "Sam" });
    await f.equipe.modifierFiche(r.ctx, r.e, lea.ficheId, { tauxHoraire: 1450 }); await f.equipe.modifierFiche(r.ctx, r.e, tom.ficheId, { tauxHoraire: 1600 });
    await creneau(r, lea.ficheId, LUNDI, "10:00", "18:00", "Salle", 30); await creneau(r, tom.ficheId, LUNDI, "09:00", "14:20", "Cuisine"); await creneau(r, sam, MARDI, "18:00", "22:00", "Plonge"); await creneau(r, null, MARDI, "18:00", "22:00", "Bar");
    await f.planning.regler(r.ctx, r.e, { partVisee: 30 });
    expect(await f.planning.cout(r.ctx, r.e, LUNDI, { chiffrePrevu: 60000 })).toEqual({ lundi: LUNDI, total: 19408, minutes: 1010, parPoste: { Salle: 10875, Cuisine: 8533 }, parFiche: { [lea.ficheId]: 10875, [tom.ficheId]: 8533 }, sansTaux: ["Sam"],
      comparaison: { part: 32.3, partVisee: 30, depasse: true } });
    expect((await f.planning.cout(r.ctx, r.e, LUNDI)).comparaison).toBeNull();
  });
  it("une semaine se garde comme modèle et se repose sur une autre (A27-F5)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    await creneau(r, lea.ficheId, LUNDI, "10:00", "15:00", "Salle", 20); await creneau(r, null, MERCREDI, "18:00", "23:00", "Bar");
    await f.planning.creerCreneau(r.ctx, r.e, { ficheId: lea.ficheId, poste: "Salle", debut: t("2027-03-05", "19:00"), fin: t("2027-03-06", "01:00") }); // finit après minuit
    const id = await f.planning.enregistrerModele(r.ctx, r.e, { nom: "Semaine type", lundi: LUNDI });
    expect((await refus(f.planning.enregistrerModele(r.ctx, r.e, { nom: "Semaine type", lundi: LUNDI }))).code).toBe("nom-pris");
    expect((await refus(f.planning.enregistrerModele(r.ctx, r.e, { nom: "Vide", lundi: "2027-06-07" }))).code).toBe("semaine-vide");
    expect(await f.planning.appliquerModele(r.ctx, r.e, id, "2027-03-29")).toEqual({ crees: 3 }); // le changement d'heure tombe le dimanche 28
    const s = await f.planning.semaine(r.ctx, r.e, "2027-03-29");
    expect(s.creneaux.map((c) => [c.jour, c.de, c.a, c.poste, c.nom, c.pauseMinutes, c.publie])).toEqual([
      ["2027-03-29", "10:00", "15:00", "Salle", "Léa", 20, false], ["2027-03-31", "18:00", "23:00", "Bar", null, 0, false], ["2027-04-02", "19:00", "01:00", "Salle", "Léa", 0, false]]);
    expect((await f.planning.modeles(r.ctx, r.e)).map((m) => m.nom)).toEqual(["Semaine type"]);
    await f.planning.supprimerModele(r.ctx, r.e, id);
    expect(await f.planning.modeles(r.ctx, r.e)).toEqual([]);
  });
  it("refuse un créneau sans poste, qui finit avant de commencer, ou de plus de 16 heures", async () => {
    const r = await restaurant();
    expect((await refus(creneau(r, null, LUNDI, "10:00", "15:00", " "))).code).toBe("poste-manquant");
    expect((await refus(creneau(r, null, LUNDI, "15:00", "10:00"))).code).toBe("heures-inversees");
    expect((await refus(f.planning.creerCreneau(r.ctx, r.e, { poste: "Salle", debut: t(LUNDI, "06:00"), fin: t(MARDI, "02:00") }))).code).toBe("creneau-trop-long");
  });
  it("un échange entre deux employés ne change rien avant l'accord du collègue puis la validation du gérant (A27-F3, A27-R2)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom"), zoe = await membre(r, "serveur", "Zoé");
    const deLea = await creneau(r, lea.ficheId, LUNDI, "10:00", "15:00"), deTom = await creneau(r, tom.ficheId, MARDI, "18:00", "23:00");
    // un brouillon ne s'échange pas
    expect((await refus(f.planning.proposerEchange(lea.ctx, r.e, { creneauId: deLea, versFicheId: tom.ficheId }))).statut).toBe(404);
    await f.planning.publier(r.ctx, r.e, LUNDI);
    expect((await refus(f.planning.proposerEchange(zoe.ctx, r.e, { creneauId: deLea, versFicheId: tom.ficheId }))).statut).toBe(404); // ce n'est pas son créneau
    const id = await f.planning.proposerEchange(lea.ctx, r.e, { creneauId: deLea, versFicheId: tom.ficheId, creneauRetourId: deTom, message: "Rendez-vous médical" });
    expect((await messages(tom.email)).at(-1)!.sujet).toBe("Léa vous propose un échange");
    const qui = async () => Object.fromEntries((await f.planning.semaine(r.ctx, r.e, LUNDI)).creneaux.map((c) => [c.id, c.nom]));
    // le gérant ne valide pas sans l'accord du collègue ; un employé ne valide jamais
    expect((await refus(f.planning.validerEchange(r.ctx, r.e, id, { accepte: true }))).code).toBe("collegue-pas-d-accord");
    expect((await refus(f.planning.repondreEchange(zoe.ctx, r.e, id, true))).statut).toBe(404);
    await f.planning.repondreEchange(tom.ctx, r.e, id, true);
    expect((await refus(f.planning.validerEchange(tom.ctx, r.e, id, { accepte: true }))).statut).toBe(403);
    expect(await qui()).toEqual({ [deLea]: "Léa", [deTom]: "Tom" });
    expect((await f.planning.echanges(r.ctx, r.e))[0]).toMatchObject({ statut: "accepte", aValider: true, de: { nom: "Léa" }, vers: { nom: "Tom" } });
    expect(await f.planning.echanges(zoe.ctx, r.e)).toEqual([]);
    await f.planning.validerEchange(r.ctx, r.e, id, { accepte: true });
    expect(await qui()).toEqual({ [deLea]: "Tom", [deTom]: "Léa" });
    expect((await messages(lea.email)).at(-1)!.corps).toContain("Tom reprend votre créneau : lundi 1 mars, de 10:00 à 15:00 (Salle).\nVous reprenez le sien : mardi 2 mars, de 18:00 à 23:00 (Salle).");
    expect((await messages(tom.email)).at(-1)!.sujet).toBe("Votre échange est validé");
    expect((await journal(r, "planning.echange.valide")).length).toBe(1);
    expect((await refus(f.planning.validerEchange(r.ctx, r.e, id, { accepte: true }))).code).toBe("deja-decide");
  });
  it("un remplacement refusé par le gérant, ou par le collègue, laisse le planning tel quel", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    const deLea = await creneau(r, lea.ficheId, LUNDI, "10:00", "15:00");
    await f.planning.publier(r.ctx, r.e, LUNDI);
    const a = await f.planning.proposerEchange(lea.ctx, r.e, { creneauId: deLea, versFicheId: tom.ficheId });
    expect((await refus(f.planning.proposerEchange(lea.ctx, r.e, { creneauId: deLea, versFicheId: tom.ficheId }))).code).toBe("echange-en-cours");
    await f.planning.repondreEchange(tom.ctx, r.e, a, false);
    expect((await messages(lea.email)).at(-1)!.sujet).toBe("Tom refuse votre demande");
    const b = await f.planning.proposerEchange(lea.ctx, r.e, { creneauId: deLea, versFicheId: tom.ficheId });
    await f.planning.repondreEchange(tom.ctx, r.e, b, true);
    await f.planning.validerEchange(r.ctx, r.e, b, { accepte: false, reponse: "Pas cette semaine" });
    expect((await f.planning.monPlanning(lea.ctx, r.e, LUNDI)).creneaux.length).toBe(1);
    expect((await messages(lea.email)).at(-1)!.corps).toContain("« Pas cette semaine »");
    expect((await f.planning.echanges(lea.ctx, r.e)).map((x) => x.statut)).toEqual(["refuse", "refuse"]);
  });
});

describe("Pointage", () => {
  it("pointer sur la tablette avec son code personnel : arrivée, pause, reprise, départ (A28-F1, A28-F5, A28-F7)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    await f.socle.auth.definirCode(lea.ctx, "2468");
    const a = await f.pointage.pointerAvecCode(r.ctx, r.e, "2468", "arrivee");
    expect(a).toMatchObject({ etat: "present", nom: "Léa" });
    expect(a.message).toMatch(/^Bonjour Léa\. Arrivée pointée à \d\d:\d\d\.$/);
    expect((await refus(f.pointage.pointerAvecCode(r.ctx, r.e, "2468", "arrivee"))).code).toBe("deja-pointe");
    expect((await refus(f.pointage.pointerAvecCode(r.ctx, r.e, "2468", "reprise"))).code).toBe("pas-en-pause");
    expect(await f.pointage.pointerAvecCode(r.ctx, r.e, "2468", "pause")).toMatchObject({ etat: "en-pause" });
    expect((await refus(f.pointage.pointerAvecCode(r.ctx, r.e, "2468", "pause"))).code).toBe("deja-en-pause");
    expect(await f.pointage.presents(r.ctx, r.e)).toEqual([expect.objectContaining({ nom: "Léa", etat: "en-pause" })]);
    expect(await f.pointage.pointerAvecCode(r.ctx, r.e, "2468", "reprise")).toMatchObject({ etat: "present" });
    expect(await f.pointage.pointerAvecCode(r.ctx, r.e, "2468", "depart")).toMatchObject({ etat: "parti", pointageId: a.pointageId });
    expect(await f.pointage.presents(r.ctx, r.e)).toEqual([]);
    expect((await refus(f.pointage.pointerAvecCode(r.ctx, r.e, "2468", "depart"))).code).toBe("pas-pointe");
    // un mauvais code ne pointe personne
    const non = await refus(f.pointage.pointerAvecCode(r.ctx, r.e, "0000", "arrivee"));
    expect([non.statut, non.message]).toEqual([401, "Ce code ne correspond à personne. Réessayez, ou demandez à un responsable."]);
    const [p] = (await f.pointage.feuilles(lea.ctx, r.e, jourLocal(new Date(), F))).feuilles[0]!.pointages;
    expect(p).toMatchObject({ source: "tablette", enCours: false, valide: false });
  });
  it("pointer sur son téléphone : seulement si le restaurant l'autorise, et seulement sur place (A28-F6)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), ici = { lat: 50.8467, lon: 4.3525 };
    expect((await refus(f.pointage.pointer(lea.ctx, r.e, "arrivee", { position: ici }))).code).toBe("telephone-interdit");
    expect((await refus(f.pointage.regler(r.ctx, r.e, { telephone: true }))).code).toBe("lieu-manquant");
    expect((await refus(f.pointage.regler(lea.ctx, r.e, { telephone: true, lieu: { ...ici, rayon: 100 } }))).statut).toBe(403);
    await f.pointage.regler(r.ctx, r.e, { telephone: true, lieu: { ...ici, rayon: 100 } });
    expect((await refus(f.pointage.pointer(lea.ctx, r.e, "arrivee"))).code).toBe("position-manquante");
    expect((await refus(f.pointage.pointer(lea.ctx, r.e, "arrivee", { position: { lat: 50.8503, lon: 4.3517 } }))).code).toBe("pas-sur-place");
    expect(await f.pointage.pointer(lea.ctx, r.e, "arrivee", { position: { lat: 50.8469, lon: 4.3527 } })).toMatchObject({ etat: "present", nom: "Léa" });
    expect((await f.pointage.feuilles(lea.ctx, r.e, jourLocal(new Date(), F))).feuilles[0]!.pointages[0]).toMatchObject({ source: "telephone", enCours: true });
  });
  it("un responsable pointe pour quelqu'un qui n'a pas d'accès ; c'est noté", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), sam = await f.equipe.creerFiche(r.ctx, r.e, { nom: "Sam", poste: "Plonge" });
    expect((await refus(f.pointage.pointerPour(lea.ctx, r.e, sam, "arrivee"))).statut).toBe(403);
    expect(await f.pointage.pointerPour(r.ctx, r.e, sam, "arrivee")).toMatchObject({ etat: "present", nom: "Sam" });
    expect((await journal(r, "pointage.pour-autrui"))[0]).toMatchObject({ cible: "Sam", donnees: { action: "arrivee" }, membre_id: r.ctx.membreId });
    // un employé ne voit que sa propre présence
    expect(await f.pointage.presents(lea.ctx, r.e)).toEqual([]);
  });
  it("les écarts avec le planning : retard au-delà de la tolérance, absence, présence non prévue (A28-F2)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom"), zoe = await membre(r, "serveur", "Zoé"), max = await membre(r, "serveur", "Max");
    const maintenant = new Date(), aujourdhui = jourLocal(maintenant, F), l = lundiDe(aujourdhui);
    const prevu = (ficheId: string, debut: Date, fin: Date) => f.planning.creerCreneau(r.ctx, r.e, { ficheId, poste: "Salle", debut, fin });
    const deLea = await prevu(lea.ficheId, dans(-20), dans(240)), deTom = await prevu(tom.ficheId, dans(-3), dans(240)); // Léa a 20 minutes de retard, Tom 3
    await f.planning.publier(r.ctx, r.e, l);
    // Zoé devait travailler tout à l'heure et n'a pas pointé ; on pose son créneau dans la semaine en cours, quel que soit le jour du test
    const debutZoe = aujourdhui === l ? dans(-180) : dans(-26 * 60);
    await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`INSERT INTO planning_creneaux (compte_id, etablissement_id, fiche_id, poste, debut, fin, publie_le) VALUES (${r.compteId}::uuid, ${r.e}::uuid, ${zoe.ficheId}::uuid, 'Salle', ${debutZoe.toISOString()}::timestamptz, ${new Date(debutZoe.getTime() + 3_600_000).toISOString()}::timestamptz, now())`));
    for (const x of [lea, tom, max]) await f.pointage.pointerPour(r.ctx, r.e, x.ficheId, "arrivee");
    const feuilles = (await f.pointage.feuilles(r.ctx, r.e, aujourdhui)).feuilles;
    expect(feuilles.find((x) => x.nom === "Léa")!.pointages[0]).toMatchObject({ creneauId: deLea, retard: 20, enCours: true });
    expect(feuilles.find((x) => x.nom === "Tom")!.pointages[0]).toMatchObject({ creneauId: deTom, retard: 0 });
    expect(feuilles.find((x) => x.nom === "Max")!.pointages[0]).toMatchObject({ creneauId: null, retard: 0 });
    // l'écart ne dépend que des créneaux de la semaine en cours : si le test tourne un lundi avant 3 heures, Zoé n'y est pas encore
    const ecarts = (await f.pointage.ecarts(r.ctx, r.e, aujourdhui)).ecarts.filter((x) => jourLocal(debutZoe, F) >= l || x.nom !== "Zoé");
    expect(ecarts.map((x) => [x.nom, x.sorte, x.sorte === "retard" ? x.minutes : null]).sort()).toEqual([["Léa", "retard", 20], ["Max", "non-prevu", null], ...(jourLocal(debutZoe, F) >= l ? [["Zoé", "absence", null]] : [])].sort());
    expect(ecarts.find((x) => x.nom === "Léa")!.message).toContain("Léa est arrivé avec 20 min de retard");
    // la tolérance se règle : à 30 minutes, Léa n'est plus en retard
    await f.pointage.regler(r.ctx, r.e, { toleranceRetard: 30 });
    expect((await f.pointage.ecarts(r.ctx, r.e, aujourdhui)).ecarts.filter((x) => x.sorte === "retard")).toEqual([]);
    expect((await refus(f.pointage.ecarts(lea.ctx, r.e, aujourdhui))).statut).toBe(403);
  });
  it("feuilles d'heures et heures supplémentaires : au-delà de la durée du contrat, sinon du seuil du pays (A28-F3, A28-F4)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    await f.equipe.modifierFiche(r.ctx, r.e, tom.ficheId, { minutesSemaine: 20 * 60 });
    await f.planning.creerCreneau(r.ctx, r.e, { ficheId: lea.ficheId, poste: "Salle", debut: t(PASSE, "10:00"), fin: t(PASSE, "18:00"), pauseMinutes: 30 });
    await f.planning.publier(r.ctx, r.e, PASSE);
    for (let i = 0; i < 5; i++) {
      const j = ajouterJours(PASSE, i);
      await f.pointage.modifier(r.ctx, r.e, { ficheId: lea.ficheId, arrivee: t(j, "10:00"), depart: t(j, "19:00"), pauseMinutes: 30 }, "Saisie de la semaine");
      if (i < 3) await f.pointage.modifier(r.ctx, r.e, { ficheId: tom.ficheId, arrivee: t(j, "10:00"), depart: t(j, "18:00") }, "Saisie de la semaine");
    }
    const { feuilles } = await f.pointage.feuilles(r.ctx, r.e, "2026-10-08");
    expect(feuilles.map((x) => [x.nom, x.minutes, x.supplementaires, x.minutesPrevues, x.valide])).toEqual([["Léa", 5 * 510, 5 * 510 - 38 * 60, 450, false], ["Tom", 3 * 480, 3 * 480 - 20 * 60, 0, false]]);
    expect(feuilles[0]!.pointages[0]).toMatchObject({ jour: PASSE, de: "10:00", a: "19:00", minutesPause: 30, minutesComptees: 510, minutesPrevues: 450, ecart: 60, retard: 0 });
    // l'arrondi se règle
    await f.pointage.modifier(r.ctx, r.e, { pointageId: feuilles[1]!.pointages[0]!.id, depart: t(PASSE, "17:53") }, "Départ plus tôt");
    await f.pointage.regler(r.ctx, r.e, { arrondi: 15 });
    expect((await f.pointage.feuilles(r.ctx, r.e, PASSE, { ficheId: tom.ficheId })).feuilles[0]!.pointages[0]).toMatchObject({ minutesTravaillees: 473, minutesComptees: 480 });
    // un employé voit sa feuille, pas celle des autres
    expect((await f.pointage.feuilles(lea.ctx, r.e, PASSE)).feuilles.map((x) => x.nom)).toEqual(["Léa"]);
  });
  it("une heure pointée ne se modifie qu'avec une trace : qui, quand, pourquoi (A28-R1)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    const id = await f.pointage.modifier(r.ctx, r.e, { ficheId: lea.ficheId, arrivee: t(PASSE, "10:00"), depart: t(PASSE, "18:00") }, "Pointeuse en panne");
    expect((await refus(f.pointage.modifier(r.ctx, r.e, { pointageId: id, depart: t(PASSE, "19:00") }, "  "))).code).toBe("motif-manquant");
    expect((await refus(f.pointage.modifier(lea.ctx, r.e, { pointageId: id, depart: t(PASSE, "19:00") }, "Je suis restée"))).statut).toBe(403);
    expect((await refus(f.pointage.modifier(r.ctx, r.e, { pointageId: id, depart: t(PASSE, "09:00") }, "Erreur"))).code).toBe("heures-inversees");
    expect((await refus(f.pointage.modifier(r.ctx, r.e, { ficheId: lea.ficheId, arrivee: t(PASSE, "17:00"), depart: t(PASSE, "20:00") }, "Doublon"))).code).toBe("pointages-qui-se-chevauchent");
    const avant = Date.now();
    await f.pointage.modifier(r.ctx, r.e, { pointageId: id, depart: t(PASSE, "19:00") }, "Elle est restée pour la fermeture");
    const h = await f.pointage.historique(r.ctx, r.e, id);
    expect(h.map((x) => [x.par, x.motif])).toEqual([["Inès", "Pointeuse en panne"], ["Inès", "Elle est restée pour la fermeture"]]);
    expect(h[1]).toMatchObject({ avant: { depart: t(PASSE, "18:00").toISOString() }, apres: { arrivee: t(PASSE, "10:00").toISOString(), depart: t(PASSE, "19:00").toISOString() } });
    expect(new Date(h[1]!.le).getTime()).toBeGreaterThanOrEqual(avant - 2000);
    expect((await journal(r, "pointage.modifie"))[0]).toMatchObject({ cible: "Léa", donnees: { motif: "Elle est restée pour la fermeture" }, membre_id: r.ctx.membreId });
    // la personne concernée voit la trace de ses heures, un collègue non
    expect((await f.pointage.historique(lea.ctx, r.e, id)).length).toBe(2);
    expect((await refus(f.pointage.historique((await membre(r, "serveur", "Tom")).ctx, r.e, id))).statut).toBe(403);
    // la trace elle-même ne se modifie pas et ne s'efface pas
    for (const requete of [sql`UPDATE pointage_historique SET motif = 'autre'`, sql`DELETE FROM pointage_historique`])
      await expect(f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(requete))).rejects.toThrow();
  });
  it("oubli de pointage : l'employé demande une correction, rien ne change avant l'accord du responsable (A28-F8)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    expect((await refus(f.pointage.demanderCorrection(lea.ctx, r.e, { arrivee: t(PASSE, "10:00"), depart: t(PASSE, "18:00"), motif: "" }))).code).toBe("motif-manquant");
    const id = await f.pointage.demanderCorrection(lea.ctx, r.e, { arrivee: t(PASSE, "10:00"), depart: t(PASSE, "18:00"), pauseMinutes: 30, motif: "J'ai oublié de pointer" });
    expect((await f.pointage.feuilles(r.ctx, r.e, PASSE)).feuilles).toEqual([]);
    expect((await f.pointage.corrections(r.ctx, r.e))).toEqual([expect.objectContaining({ id, nom: "Léa", statut: "demandee", motif: "J'ai oublié de pointer" })]);
    expect(await f.pointage.corrections(tom.ctx, r.e)).toEqual([]);
    expect((await refus(f.pointage.deciderCorrection(lea.ctx, r.e, id, { accepte: true }))).statut).toBe(403);
    // tant que la demande attend, la semaine ne se valide pas
    expect((await refus(f.pointage.validerSemaine(r.ctx, r.e, PASSE))).code).toBe("correction-en-attente");
    await f.pointage.deciderCorrection(r.ctx, r.e, id, { accepte: true });
    const [p] = (await f.pointage.feuilles(lea.ctx, r.e, PASSE)).feuilles[0]!.pointages;
    expect(p).toMatchObject({ de: "10:00", a: "18:00", minutesPause: 30, minutesComptees: 450, source: "correction" });
    expect(await f.pointage.historique(lea.ctx, r.e, p!.id)).toEqual([expect.objectContaining({ par: "Inès", motif: "Demande de Léa : J'ai oublié de pointer", avant: {} })]);
    expect((await messages(lea.email)).at(-1)!.sujet).toBe("Vos heures sont corrigées");
    expect((await refus(f.pointage.deciderCorrection(r.ctx, r.e, id, { accepte: false }))).code).toBe("deja-decide");
    // corriger un pointage existant, refusé : il ne bouge pas
    const autre = await f.pointage.demanderCorrection(lea.ctx, r.e, { pointageId: p!.id, arrivee: t(PASSE, "09:00"), depart: t(PASSE, "18:00"), motif: "Arrivée plus tôt" });
    expect((await refus(f.pointage.demanderCorrection(tom.ctx, r.e, { pointageId: p!.id, arrivee: t(PASSE, "09:00"), depart: t(PASSE, "18:00"), motif: "Pas le mien" }))).statut).toBe(404);
    await f.pointage.deciderCorrection(r.ctx, r.e, autre, { accepte: false, reponse: "Le planning commençait à 10 h" });
    expect((await f.pointage.feuilles(lea.ctx, r.e, PASSE)).feuilles[0]!.pointages[0]).toMatchObject({ de: "10:00" });
    expect((await messages(lea.email)).at(-1)!.corps).toContain("« Le planning commençait à 10 h »");
  });
  it("validation des heures en fin de semaine : ensuite elles ne bougent plus, et le mois part en paie sans ressaisie (A28-F9, A28-C1)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    await f.equipe.modifierFiche(r.ctx, r.e, lea.ficheId, { contrat: "CDI", tauxHoraire: 1450, minutesSemaine: 40 * 60 });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push(await f.pointage.modifier(r.ctx, r.e, { ficheId: lea.ficheId, arrivee: t(ajouterJours(PASSE, i), "10:00"), depart: t(ajouterJours(PASSE, i), "18:30") }, "Saisie"));
    await f.pointage.modifier(r.ctx, r.e, { ficheId: tom.ficheId, arrivee: t("2026-10-13", "10:00"), depart: t("2026-10-13", "14:00") }, "Saisie"); // la semaine suivante, pas validée
    expect((await refus(f.pointage.validerSemaine(lea.ctx, r.e, PASSE))).statut).toBe(403);
    expect(await f.pointage.validerSemaine(r.ctx, r.e, PASSE)).toEqual({ valides: 5 });
    expect((await f.pointage.feuilles(r.ctx, r.e, PASSE)).feuilles[0]).toMatchObject({ nom: "Léa", valide: true });
    expect((await refus(f.pointage.modifier(r.ctx, r.e, { pointageId: ids[0], depart: t(PASSE, "20:00") }, "Oubli"))).code).toBe("heures-validees");
    expect((await refus(f.pointage.demanderCorrection(lea.ctx, r.e, { pointageId: ids[0], arrivee: t(PASSE, "10:00"), depart: t(PASSE, "20:00"), motif: "Oubli" }))).code).toBe("heures-validees");
    expect(await f.pointage.heuresValidees(r.ctx, r.e, "2026-10")).toEqual({ mois: "2026-10", nonValides: 1,
      personnes: [{ ficheId: lea.ficheId, nom: "Léa", contrat: "CDI", tauxHoraire: 1450, minutes: 5 * 510, supplementaires: 150, jours: 5 }] });
    // rouvrir une semaine demande une raison, et se note
    expect((await refus(f.pointage.annulerValidation(r.ctx, r.e, PASSE, ""))).code).toBe("motif-manquant");
    await f.pointage.annulerValidation(r.ctx, r.e, PASSE, "Erreur sur le lundi");
    await f.pointage.modifier(r.ctx, r.e, { pointageId: ids[0], depart: t(PASSE, "20:00") }, "Oubli");
    expect((await journal(r, "pointage.semaine.rouverte"))[0]).toMatchObject({ cible: PASSE, donnees: { motif: "Erreur sur le lundi", pointages: 5 } });
  });
  it("on ne valide pas une semaine où quelqu'un n'a pas pointé son départ", async () => {
    const r = await restaurant(), sam = await f.equipe.creerFiche(r.ctx, r.e, { nom: "Sam" });
    await f.pointage.pointerPour(r.ctx, r.e, sam, "arrivee");
    expect((await refus(f.pointage.validerSemaine(r.ctx, r.e, jourLocal(new Date(), F)))).code).toBe("pointage-ouvert");
    expect(await f.pointage.reglages(r.ctx, r.e)).toMatchObject({ toleranceRetard: 5, arrondi: 0, telephone: false, enregistrement: { obligatoire: true, conservationAnnees: 5 } }); // A28-R2
  });
});

describe("Tâches et consignes", () => {
  it("une liste d'ouverture à cocher ; une tâche cochée garde le nom de la personne et l'heure (A31-F1, A31-F8, A31-R1)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    expect(f.taches.modeles().map((m) => m.cle)).toEqual(["ouverture", "fermeture", "nettoyage"]);
    expect((await refus(f.taches.creerListe(lea.ctx, r.e, { modele: "ouverture" }))).statut).toBe(403);
    await f.taches.creerListe(r.ctx, r.e, { modele: "ouverture", heureLimite: null });
    const [liste] = (await f.taches.duJour(lea.ctx, r.e)).listes;
    expect(liste).toMatchObject({ nom: "Ouverture", sorte: "ouverture", faites: 0, total: 6, finie: false });
    const avant = Date.now(), fait = await f.taches.cocher(lea.ctx, r.e, liste!.taches[0]!.id, { commentaire: "Frigo 2 à 5 °C" });
    expect(fait.faitePar).toBe("Léa");
    expect(fait.faiteLe.getTime()).toBeGreaterThanOrEqual(avant - 2000);
    expect((await f.taches.duJour(r.ctx, r.e)).listes[0]!.taches[0]).toMatchObject({ etat: "faite", faitePar: "Léa", commentaire: "Frigo 2 à 5 °C" });
    const deja = await refus(f.taches.cocher(r.ctx, r.e, liste!.taches[0]!.id));
    expect(deja.code).toBe("deja-faite");
    expect(deja.message).toMatch(/^Cette tâche est déjà cochée, par Léa à \d\d:\d\d\.$/);
    // le lendemain, la liste est de nouveau à faire
    expect((await f.taches.duJour(r.ctx, r.e, { jour: ajouterJours(jourLocal(new Date(), F), 1) })).listes[0]).toMatchObject({ faites: 0, total: 6 });
  });
  it("le gérant voit à distance si la fermeture a été faite, et par qui (A31-C1)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "cuisine", "Tom");
    await f.taches.creerListe(r.ctx, r.e, { nom: "Fermeture", sorte: "fermeture", taches: ["Fermer la caisse", "Sortir les poubelles", "Mettre l'alarme"] });
    const ts = (await f.taches.duJour(lea.ctx, r.e)).listes[0]!.taches;
    await f.taches.cocher(lea.ctx, r.e, ts[0]!.id); await f.taches.cocher(tom.ctx, r.e, ts[1]!.id);
    expect((await f.taches.duJour(r.ctx, r.e)).listes[0]).toMatchObject({ finie: false, faites: 2, total: 3, par: ["Léa", "Tom"], finieLe: null });
    await f.taches.cocher(lea.ctx, r.e, ts[2]!.id);
    const fermeture = (await f.taches.duJour(r.ctx, r.e)).listes[0]!;
    expect(fermeture).toMatchObject({ finie: true, faites: 3, par: ["Léa", "Tom"] });
    expect(fermeture.finieLe).toBeInstanceOf(Date);
  });
  it("une tâche va à une personne ou à un poste (A31-F2)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "cuisine", "Tom");
    await f.equipe.modifierFiche(r.ctx, r.e, tom.ficheId, { poste: "Cuisine" });
    await f.taches.creerTache(r.ctx, r.e, { titre: "Appeler le fournisseur de vin", ficheId: lea.ficheId });
    await f.taches.creerTache(r.ctx, r.e, { titre: "Nettoyer la friteuse", poste: "Cuisine", recurrence: "jour" });
    await f.taches.creerTache(r.ctx, r.e, { titre: "Arroser les plantes", recurrence: "jour" });
    expect((await refus(f.taches.creerTache(r.ctx, r.e, { titre: "X", ficheId: lea.ficheId, poste: "Cuisine" }))).code).toBe("personne-ou-poste");
    expect((await refus(f.taches.creerTache(r.ctx, r.e, { titre: " " }))).code).toBe("titre-manquant");
    const pour = async (ctx: Contexte) => (await f.taches.duJour(ctx, r.e)).taches.map((x) => [x.titre, x.pourMoi]);
    expect(await pour(lea.ctx)).toEqual([["Appeler le fournisseur de vin", true], ["Nettoyer la friteuse", false], ["Arroser les plantes", false]]);
    expect(await pour(tom.ctx)).toEqual([["Appeler le fournisseur de vin", false], ["Nettoyer la friteuse", true], ["Arroser les plantes", false]]);
    expect((await f.taches.duJour(tom.ctx, r.e)).taches[0]).toMatchObject({ nom: "Léa", poste: null });
  });
  it("les tâches reviennent : chaque jour, chaque semaine, chaque mois ; une tâche à faire une fois reste jusqu'à ce qu'elle soit faite (A31-F5)", async () => {
    const r = await restaurant(), aujourdhui = jourLocal(new Date(), F);
    await f.taches.creerTache(r.ctx, r.e, { titre: "Chaque jour", recurrence: "jour" });
    await f.taches.creerTache(r.ctx, r.e, { titre: "Chaque mercredi", recurrence: "semaine", jourSemaine: 3 });
    await f.taches.creerTache(r.ctx, r.e, { titre: "Le 15 du mois", recurrence: "mois", jourMois: 15 });
    const une = await f.taches.creerTache(r.ctx, r.e, { titre: "Une fois", date: aujourdhui });
    const titres = async (jour: string) => (await f.taches.duJour(r.ctx, r.e, { jour })).taches.map((x) => x.titre);
    expect(await titres("2027-03-02")).toEqual(["Chaque jour", "Une fois"]);
    expect(await titres("2027-03-03")).toEqual(["Chaque jour", "Chaque mercredi", "Une fois"]);
    expect(await titres("2027-03-15")).toEqual(["Chaque jour", "Le 15 du mois", "Une fois"]);
    await f.taches.cocher(r.ctx, r.e, une);
    expect(await titres("2027-03-02")).toEqual(["Chaque jour"]);
    expect((await f.taches.duJour(r.ctx, r.e)).taches.find((x) => x.titre === "Une fois")).toMatchObject({ etat: "faite" });
    expect((await refus(f.taches.cocher(r.ctx, r.e, une))).code).toBe("deja-faite");
    expect((await refus(f.taches.cocher(r.ctx, r.e, une, { jour: "2027-03-02" }))).code).toBe("pas-encore");
  });
  it("une tâche en retard est signalée au responsable, une seule fois (A31-F7)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    await f.taches.creerListe(r.ctx, r.e, { nom: "Ouverture", sorte: "ouverture", heureLimite: "00:00", taches: ["Dresser les tables", "Vérifier les toilettes"] });
    await f.taches.creerTache(r.ctx, r.e, { titre: "Sans heure limite", recurrence: "jour" });
    const jour = await f.taches.duJour(lea.ctx, r.e);
    expect(jour.listes[0]).toMatchObject({ enRetard: true });
    expect(jour.listes[0]!.taches.map((x) => x.etat)).toEqual(["en-retard", "en-retard"]);
    expect(jour.taches[0]).toMatchObject({ etat: "a-faire" });
    await f.taches.cocher(lea.ctx, r.e, jour.listes[0]!.taches[0]!.id);
    expect((await f.taches.retards(r.ctx, r.e)).map((x) => [x.liste, x.titre, x.heureLimite])).toEqual([["Ouverture", "Vérifier les toilettes", "00:00"]]);
    expect((await refus(f.taches.retards(lea.ctx, r.e))).statut).toBe(403);
    expect(await f.taches.signalerRetards(r.compteId, r.e)).toEqual({ signales: 1, prevenus: ["Inès"] });
    const m = (await messages(r.email)).at(-1)!;
    expect(m.sujet).toBe("Une tâche est en retard");
    expect(m.corps).toContain("- Ouverture : Vérifier les toilettes");
    expect(await f.taches.signalerRetards(r.compteId, r.e)).toEqual({ signales: 0, prevenus: [] });
  });
  it("l'historique dit qui a fait quoi, à quelle heure ; une tâche décochée y reste (A31-F4)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "cuisine", "Tom"), aujourdhui = jourLocal(new Date(), F);
    const a = await f.taches.creerTache(r.ctx, r.e, { titre: "Sortir les poubelles", recurrence: "jour" }), b = await f.taches.creerTache(r.ctx, r.e, { titre: "Fermer la caisse", recurrence: "jour" });
    await f.taches.cocher(lea.ctx, r.e, a); await f.taches.cocher(tom.ctx, r.e, b);
    // seul celui qui a coché, ou un responsable, décoche
    expect((await refus(f.taches.decocher(tom.ctx, r.e, a))).code).toBe("pas-a-vous");
    await f.taches.decocher(lea.ctx, r.e, a);
    await f.taches.cocher(tom.ctx, r.e, a);
    await f.taches.decocher(r.ctx, r.e, b);
    const h = await f.taches.historique(r.ctx, r.e, { du: aujourdhui, au: aujourdhui });
    expect(h.map((x) => [x.titre, x.par, x.annuleLe !== null])).toEqual([["Sortir les poubelles", "Léa", true], ["Fermer la caisse", "Tom", true], ["Sortir les poubelles", "Tom", false]]);
    expect(h[0]!.le).toBeInstanceOf(Date);
    expect((await refus(f.taches.historique(lea.ctx, r.e, { du: aujourdhui, au: aujourdhui }))).statut).toBe(403);
    // une tâche retirée ne se propose plus, mais ce qui a été fait reste
    await f.taches.supprimerTache(r.ctx, r.e, a);
    expect((await f.taches.duJour(r.ctx, r.e)).taches.map((x) => x.titre)).toEqual(["Fermer la caisse"]);
    expect((await f.taches.historique(r.ctx, r.e, { du: aujourdhui, au: aujourdhui })).length).toBe(3);
  });
  it("le cahier de transmission se lit à la prise de poste, avant le reste (A31-F3, A31-R2)", async () => {
    const r = await restaurant(), midi = await membre(r, "serveur", "Léa"), soir = await membre(r, "serveur", "Tom");
    await f.taches.creerTache(r.ctx, r.e, { titre: "Dresser les tables", recurrence: "jour" });
    expect((await refus(f.taches.transmettre(midi.ctx, r.e, { texte: " " }))).code).toBe("texte-manquant");
    const id = await f.taches.transmettre(midi.ctx, r.e, { texte: "La table 12 a réservé pour 21 h, anniversaire. Il reste deux tartes.", service: "midi" });
    const prise = await f.taches.duJour(soir.ctx, r.e);
    expect(prise).toMatchObject({ aLireDAbord: true, transmissions: [{ id, par: "Léa", service: "midi", texte: "La table 12 a réservé pour 21 h, anniversaire. Il reste deux tartes.", lue: false }] });
    expect(Object.keys(prise).indexOf("transmissions")).toBeLessThan(Object.keys(prise).indexOf("listes"));
    // celle qui l'a écrite n'a pas à la relire
    expect(await f.taches.duJour(midi.ctx, r.e)).toMatchObject({ aLireDAbord: false, transmissions: [] });
    expect(await f.taches.lireTransmissions(soir.ctx, r.e)).toEqual({ lues: 1 });
    expect(await f.taches.duJour(soir.ctx, r.e)).toMatchObject({ aLireDAbord: false, transmissions: [] });
    // le cahier garde tout
    expect((await f.taches.transmissions(soir.ctx, r.e)).map((x) => [x.par, x.lue])).toEqual([["Léa", true]]);
    expect((await f.taches.transmissions(r.ctx, r.e))[0]).toMatchObject({ lue: false });
  });
});

describe("Annonces", () => {
  it("une annonce va à toute l'équipe, à la salle ou à la cuisine (A32-F4)", async () => {
    const r = await restaurant(), serveur = await membre(r, "serveur", "Léa"), cuisinier = await membre(r, "cuisine", "Tom"), plongeur = await membre(r, "serveur", "Sam");
    await f.equipe.modifierFiche(r.ctx, r.e, plongeur.ficheId, { secteur: "cuisine" }); // le secteur de la fiche passe avant celui du rôle
    expect((await refus(f.annonces.publier(serveur.ctx, r.e, { titre: "X" }))).statut).toBe(403);
    expect((await refus(f.annonces.publier(r.ctx, r.e, { titre: " " }))).code).toBe("titre-manquant");
    await f.annonces.publier(r.ctx, r.e, { titre: "Groupe de 20 à 20 h", cible: "tous" });
    const salle = await f.annonces.publier(r.ctx, r.e, { titre: "Nouveau vin au verre", cible: "salle" });
    await f.annonces.publier(r.ctx, r.e, { titre: "Livraison de poisson à 10 h", cible: "cuisine" });
    await f.annonces.publier(r.ctx, r.e, { titre: "Plat du jour : blanquette", sorte: "plat-du-jour" });
    const titres = async (ctx: Contexte) => (await f.annonces.priseDePoste(ctx, r.e)).annonces.map((a) => a.titre).sort();
    expect(await titres(serveur.ctx)).toEqual(["Groupe de 20 à 20 h", "Nouveau vin au verre", "Plat du jour : blanquette"]);
    expect(await titres(cuisinier.ctx)).toEqual(["Groupe de 20 à 20 h", "Livraison de poisson à 10 h", "Plat du jour : blanquette"]);
    expect(await titres(plongeur.ctx)).toEqual(await titres(cuisinier.ctx));
    expect((await titres(r.ctx)).length).toBe(4);
    // on n'accuse pas lecture d'une annonce qui ne nous est pas destinée
    expect((await refus(f.annonces.lire(cuisinier.ctx, r.e, salle))).statut).toBe(404);
  });
  it("une annonce programmée n'apparaît qu'à son heure, et disparaît à sa date de fin (A32-F5)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    const demain = await f.annonces.publier(r.ctx, r.e, { titre: "Demain : inventaire", debut: dans(24 * 60), fin: dans(48 * 60) });
    const courte = await f.annonces.publier(r.ctx, r.e, { titre: "Ce soir : menu unique", fin: dans(60) });
    expect((await refus(f.annonces.publier(r.ctx, r.e, { titre: "X", debut: dans(60), fin: dans(30) }))).code).toBe("dates-inversees");
    expect((await f.annonces.priseDePoste(lea.ctx, r.e)).annonces.map((a) => a.titre)).toEqual(["Ce soir : menu unique"]);
    expect((await f.annonces.toutes(r.ctx, r.e)).map((a) => [a.titre, a.etat])).toEqual([["Demain : inventaire", "programmee"], ["Ce soir : menu unique", "en-cours"]]);
    // le temps passe : la première commence, la seconde est finie
    await f.socle.base.pourCompte(r.compteId, async (tx) => {
      await tx.execute(sql`UPDATE annonce_annonces SET debut = now() - interval '1 minute' WHERE id = ${demain}::uuid`);
      await tx.execute(sql`UPDATE annonce_annonces SET debut = now() - interval '2 hours', fin = now() - interval '1 minute' WHERE id = ${courte}::uuid`);
    });
    expect((await f.annonces.priseDePoste(lea.ctx, r.e)).annonces.map((a) => a.titre)).toEqual(["Demain : inventaire"]);
    expect((await f.annonces.toutes(r.ctx, r.e)).map((a) => a.etat)).toEqual(["en-cours", "terminee"]);
    await f.annonces.retirer(r.ctx, r.e, demain);
    expect((await f.annonces.priseDePoste(lea.ctx, r.e)).annonces).toEqual([]);
  });
  it("une annonce importante doit être lue avant de commencer ; le gérant voit qui a lu, et qui non (A32-R1, A32-R2, A32-F3)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), tom = await membre(r, "serveur", "Tom");
    await membre(r, "cuisine", "Noé");
    await f.annonces.publier(r.ctx, r.e, { titre: "Nouveau vin au verre", cible: "salle" });
    const id = await f.annonces.publier(r.ctx, r.e, { titre: "Allergie grave table 4", texte: "Aucune trace d'arachide.", cible: "salle", importante: true });
    const prise = await f.annonces.priseDePoste(lea.ctx, r.e);
    expect(prise).toMatchObject({ peutCommencer: false, aLire: [id] });
    expect(prise.annonces[0]).toMatchObject({ id, importante: true, lue: false }); // l'importante d'abord
    await f.annonces.lire(lea.ctx, r.e, id); await f.annonces.lire(lea.ctx, r.e, id);
    expect(await f.annonces.priseDePoste(lea.ctx, r.e)).toMatchObject({ peutCommencer: true, aLire: [] });
    expect(await f.annonces.priseDePoste(tom.ctx, r.e)).toMatchObject({ peutCommencer: false });
    const l = await f.annonces.lecteurs(r.ctx, r.e, id);
    expect(l.ontLu.map((x) => x.nom)).toEqual(["Léa"]);
    expect(l.ontLu[0]!.luLe).toBeInstanceOf(Date);
    expect(l.pasLu.map((x) => x.nom)).toEqual(["Inès", "Tom"]); // Noé est en cuisine : l'annonce ne le concerne pas
    expect((await f.annonces.toutes(r.ctx, r.e)).find((a) => a.id === id)).toMatchObject({ lectures: 1 });
    expect((await refus(f.annonces.lecteurs(lea.ctx, r.e, id))).statut).toBe(403);
    // le restaurant peut lever l'obligation
    await f.annonces.regler(r.ctx, r.e, { obligatoires: false });
    expect(await f.annonces.priseDePoste(tom.ctx, r.e)).toMatchObject({ peutCommencer: true, aLire: [id] });
  });
  it("un serveur qui prend son poste voit les ruptures du jour : elles s'ajoutent toutes seules depuis la Carte (A32-F6, A32-C1)", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa");
    const cheddar = await f.carte.creerIngredient(r.ctx, r.e, { nom: "Cheddar" });
    await f.carte.creerPlat(r.ctx, r.e, { nom: "Burger classique", prixSurPlace: 1800, ingredients: [{ id: cheddar }] });
    const { message } = await f.carte.declarerRupture(r.ctx, r.e, cheddar);
    await distribuer();
    const prise = await f.annonces.priseDePoste(lea.ctx, r.e);
    expect(prise.annonces).toEqual([expect.objectContaining({ titre: "Rupture : Cheddar", texte: message, sorte: "rupture", origine: "carte", cible: "tous", fin: null })]);
    expect(message).toContain("Cheddar");
    // au retour de l'ingrédient, la rupture se referme et le retour s'annonce
    const retour = await f.carte.declarerRetour(r.ctx, r.e, cheddar);
    await distribuer();
    expect((await f.annonces.priseDePoste(lea.ctx, r.e)).annonces.map((a) => [a.sorte, a.texte])).toEqual([["retour", retour.message]]);
    expect((await f.annonces.toutes(r.ctx, r.e)).map((a) => [a.sorte, a.etat])).toEqual([["retour", "en-cours"], ["rupture", "terminee"]]);
  });
  it("les Annonces coupées, la rupture ne s'y ajoute pas", async () => {
    const r = await restaurant();
    await f.socle.apps.couper(r.ctx, r.e, "annonces");
    await f.carte.declarerRupture(r.ctx, r.e, await f.carte.creerIngredient(r.ctx, r.e, { nom: "Cheddar" }));
    expect((await distribuer()).echecs).toBe(0);
    await f.socle.apps.activer(r.ctx, r.e, "annonces");
    expect(await f.annonces.toutes(r.ctx, r.e)).toEqual([]);
  });
});

describe("par HTTP", () => {
  let app: INestApplication;
  beforeAll(async () => { app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication(); await app.init(); });
  afterAll(() => app.close());

  it("le gérant prépare, l'employé consulte : les mêmes règles s'appliquent", async () => {
    const r = await restaurant(), lea = await membre(r, "serveur", "Léa"), http = () => request(app.getHttpServer());
    const jeton = (await f.socle.auth.connecter(r.email, "un-mot-de-passe-long")).jeton;
    const moi = (x: request.Test) => x.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", r.compteId);
    // l'employé choisit son mot de passe avec le lien de son invitation, puis se connecte
    const lien = (await messages(lea.email))[0]!.corps.match(/mot-de-passe\/(\S+)/)![1]!;
    await f.socle.auth.choisirMotDePasse(lien, "un-autre-mot-de-passe");
    const jetonLea = (await f.socle.auth.connecter(lea.email, "un-autre-mot-de-passe")).jeton;
    const elle = (x: request.Test) => x.set("Authorization", `Bearer ${jetonLea}`).set("X-Feedy-Compte", r.compteId);
    const base = `/etablissements/${r.e}`;

    expect((await http().get(`${base}/equipe`)).status).toBe(401);
    expect((await moi(http().patch(`${base}/equipe/fiches/${lea.ficheId}`)).send({ tauxHoraire: 1450, contrat: "CDI" })).status).toBe(204);
    expect((await moi(http().patch(`${base}/equipe/fiches/${lea.ficheId}`)).send({ tauxHoraire: 14.5 })).body.code).toBe("requete-invalide");
    const equipe = await elle(http().get(`${base}/equipe`));
    expect(equipe.body.find((x: { nom: string }) => x.nom === "Inès")).not.toHaveProperty("tauxHoraire");
    expect(equipe.body.find((x: { moi: boolean }) => x.moi)).toMatchObject({ tauxHoraire: 1450 });
    expect((await elle(http().get(`${base}/equipe/fiches/${await maFiche(r)}`))).status).toBe(403);

    const c = await moi(http().post(`${base}/planning/creneaux`)).send({ ficheId: lea.ficheId, poste: "Salle", debut: t(LUNDI, "10:00").toISOString(), fin: t(LUNDI, "15:00").toISOString() });
    expect(c.status).toBe(201);
    expect((await moi(http().post(`${base}/planning/semaines/${LUNDI}/publier`))).body).toMatchObject({ publies: 1, prevenus: ["Léa"] });
    expect((await elle(http().get(`${base}/planning/semaines/${LUNDI}/moi`))).body.creneaux).toEqual([expect.objectContaining({ id: c.body.id, jour: LUNDI, de: "10:00", a: "15:00" })]);
    expect((await moi(http().get(`${base}/planning/semaines/${LUNDI}/cout?chiffrePrevu=100000`))).body).toMatchObject({ total: 7250, comparaison: { part: 7.3 } });

    await f.socle.auth.definirCode(lea.ctx, "1357");
    expect((await moi(http().post(`${base}/pointage/code`)).send({ code: "1357", action: "arrivee" })).body).toMatchObject({ etat: "present", nom: "Léa" });
    expect((await moi(http().post(`${base}/pointage/code`)).send({ code: "9999", action: "arrivee" })).status).toBe(401);
    expect((await elle(http().post(`${base}/pointage/moi`)).send({ action: "depart" })).body.code).toBe("telephone-interdit");

    const liste = await moi(http().post(`${base}/taches/listes`)).send({ modele: "fermeture" });
    expect(liste.status).toBe(201);
    const jour = await elle(http().get(`${base}/taches`));
    expect(jour.body.listes[0]).toMatchObject({ nom: "Fermeture", total: 7 });
    expect((await elle(http().put(`${base}/taches/taches/${jour.body.listes[0].taches[0].id}/faite`)).send({})).body).toMatchObject({ faitePar: "Léa" });

    const a = await moi(http().post(`${base}/annonces`)).send({ titre: "Réunion à 15 h", importante: true });
    expect((await elle(http().post(`${base}/annonces`)).send({ titre: "X" })).status).toBe(403);
    expect((await elle(http().get(`${base}/annonces`))).body).toMatchObject({ peutCommencer: false, aLire: [a.body.id] });
    expect((await elle(http().put(`${base}/annonces/${a.body.id}/lue`))).status).toBe(204);
    expect((await moi(http().get(`${base}/annonces/${a.body.id}/lecteurs`))).body).toMatchObject({ ontLu: [{ nom: "Léa" }], pasLu: [{ nom: "Inès" }] });
  });
});
