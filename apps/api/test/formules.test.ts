import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { sql } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
/** Un restaurant belge avec sa carte : deux entrées, deux plats, deux desserts, une boisson ; trois tables. */
async function restaurant() {
  const email = `formules${++n}-${Date.now()}@exemple.be`;
  const r = await f.socle.comptes.inscrire({ compte: "Le Midi", etablissement: { nom: "Le Midi", pays: "BE" }, gerant: { nom: "Inès", email, motDePasse: "un-mot-de-passe-long" } });
  const ctx = await f.socle.auth.contexte(r.utilisateurId, r.compteId), e = r.etablissementId;
  for (const app of ["carte", "commande-a-table", "paiement-a-table", "service", "plan-de-salle"]) await f.socle.apps.activer(ctx, e, app, { avecCeQuIlFaut: true });
  const chocolat = await f.carte.creerIngredient(ctx, e, { nom: "Chocolat" });
  const p = {
    soupe: await f.carte.creerPlat(ctx, e, { nom: "Soupe du jour", prixSurPlace: 800, poste: "chaud" }),
    salade: await f.carte.creerPlat(ctx, e, { nom: "Salade de chèvre", prixSurPlace: 900, poste: "froid" }),
    steak: await f.carte.creerPlat(ctx, e, { nom: "Entrecôte", prixSurPlace: 2400, poste: "chaud" }),
    poisson: await f.carte.creerPlat(ctx, e, { nom: "Cabillaud", prixSurPlace: 2000, poste: "chaud" }),
    mousse: await f.carte.creerPlat(ctx, e, { nom: "Mousse au chocolat", prixSurPlace: 700, poste: "froid", ingredients: [{ id: chocolat }] }),
    tarte: await f.carte.creerPlat(ctx, e, { nom: "Tarte aux pommes", prixSurPlace: 750, poste: "froid" }),
    eau: await f.carte.creerPlat(ctx, e, { nom: "Eau pétillante", prixSurPlace: 700, familleTva: "boisson", poste: "bar" }),
  };
  const t12 = await f.plan.creerTable(ctx, e, { nom: "12", places: 4 }), t7 = await f.plan.creerTable(ctx, e, { nom: "7" });
  return { ...r, email, ctx, e, p, chocolat, t12, t7 };
}
type R = Awaited<ReturnType<typeof restaurant>>;
async function membre(r: R, role: string): Promise<Contexte> {
  const roleId = (await f.socle.droits.roles(r.ctx)).find((x) => x.cle === role)!.id, email = `${role}${++n}-${Date.now()}@exemple.be`;
  await f.socle.droits.ajouterMembre(r.ctx, { nom: "Karim", email, roleId, etablissements: [r.e] });
  const u = await f.socle.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return f.socle.auth.contexte((u.rows[0] as { id: string }).id, r.compteId);
}
/** « Menu du midi » : entrée + plat + dessert, 22,00 €. L'entrecôte coûte 4,00 € de plus. */
const menuDuMidi = (r: R) => f.formules.creer(r.ctx, r.e, {
  nom: "Menu du midi", description: "Entrée, plat et dessert", prixSurPlace: 2200,
  etapes: [
    { nom: "Entrée", plats: [{ platId: r.p.soupe }, { platId: r.p.salade }] },
    { nom: "Plat", plats: [{ platId: r.p.steak, supplement: 400 }, { platId: r.p.poisson }] },
    { nom: "Dessert", plats: [{ platId: r.p.mousse }, { platId: r.p.tarte }] },
  ],
});
/** « Entrée + plat » à 22,00 €. */
const entreePlat = (r: R) => f.formules.creer(r.ctx, r.e, {
  nom: "Menu entrée et plat", prixSurPlace: 2200,
  etapes: [{ nom: "Entrée", plats: [{ platId: r.p.soupe }, { platId: r.p.salade }] }, { nom: "Plat", plats: [{ platId: r.p.steak, supplement: 400 }, { platId: r.p.poisson }] }],
});
const vue = async (r: R, id: string) => f.formules.voir(r.ctx, r.e, id);
const choix = (v: Awaited<ReturnType<typeof vue>>, ...noms: string[]) => v.etapes.map((e, i) => ({ etapeId: e.id, platId: e.plats.find((p) => p.nom === noms[i])!.platId }));
const lignesDe = async (r: R, c: string) => (await f.commandes.commande(r.ctx, r.e, c)).lignes;

beforeAll(() => { f = creerFeedy(URL_APP); });
afterAll(() => f.socle.base.fermer());

describe("définir une formule", () => {
  it("garde le nom, le prix, les étapes dans l'ordre et les suppléments", async () => {
    const r = await restaurant();
    const id = await menuDuMidi(r);
    expect(await vue(r, id)).toMatchObject({ nom: "Menu du midi", description: "Entrée, plat et dessert", prix: { surPlace: 2200, emporter: 2200, livraison: 2200 }, etat: "en-vente", commandable: true, raison: null });
    const v = await vue(r, id);
    expect(v.etapes.map((e) => e.nom)).toEqual(["Entrée", "Plat", "Dessert"]);
    expect(v.etapes[1]!.plats.map((p) => [p.nom, p.supplement])).toEqual([["Entrecôte", 400], ["Cabillaud", 0]]);
    expect((await f.formules.liste(r.ctx, r.e)).map((x) => x.nom)).toEqual(["Menu du midi"]);
  });
  it("se modifie (prix, étapes) et garde l'ancien prix dans le journal ; hors de la vente, elle n'est plus commandable", async () => {
    const r = await restaurant();
    const id = await entreePlat(r);
    await f.formules.modifier(r.ctx, r.e, id, { prixSurPlace: 2400, prixEmporter: 2100, etapes: [{ nom: "Plat", plats: [{ platId: r.p.poisson }] }] });
    expect(await vue(r, id)).toMatchObject({ prix: { surPlace: 2400, emporter: 2100, livraison: 2400 } });
    expect((await vue(r, id)).etapes.map((e) => e.nom)).toEqual(["Plat"]);
    const j = await f.socle.base.pourCompte(r.compteId, (tx) => tx.execute(sql`SELECT donnees FROM journal WHERE action = 'carte.formule.prix'`));
    expect((j.rows[0] as { donnees: unknown }).donnees).toEqual({ avant: 2200, apres: 2400 });
    await f.formules.modifier(r.ctx, r.e, id, { enVente: false });
    expect((await vue(r, id)).etat).toBe("masque");
  });
  it("refuse un nom ou un prix manquant, une étape vide, un plat d'ailleurs", async () => {
    const r = await restaurant();
    const e = [{ nom: "Plat", plats: [{ platId: r.p.steak }] }];
    expect((await refus(f.formules.creer(r.ctx, r.e, { nom: " ", prixSurPlace: 1000, etapes: e }))).code).toBe("nom-manquant");
    expect((await refus(f.formules.creer(r.ctx, r.e, { nom: "X", etapes: e } as never))).code).toBe("prix-manquant");
    expect((await refus(f.formules.creer(r.ctx, r.e, { nom: "X", prixSurPlace: 1000 }))).code).toBe("etapes-manquantes");
    expect((await refus(f.formules.creer(r.ctx, r.e, { nom: "X", prixSurPlace: 1000, etapes: [{ nom: "Plat", plats: [] }] }))).code).toBe("etape-sans-plat");
    const autre = await restaurant();
    expect((await refus(f.formules.creer(r.ctx, r.e, { nom: "X", prixSurPlace: 1000, etapes: [{ nom: "Plat", plats: [{ platId: autre.p.steak }] }] }))).statut).toBe(404);
  });
  it("demande le droit de modifier la carte", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur");
    expect((await refus(f.formules.creer(serveur, r.e, { nom: "X", prixSurPlace: 1000, etapes: [{ nom: "Plat", plats: [{ platId: r.p.steak }] }] }))).statut).toBe(403);
    const id = await entreePlat(r);
    expect((await refus(f.formules.supprimer(serveur, r.e, id))).statut).toBe(403);
    expect((await f.formules.liste(serveur, r.e)).length).toBe(1); // la voir, tout le monde le peut
  });
  it("ne se supprime pas d'un geste : Corbeille, et retour possible", async () => {
    const r = await restaurant();
    const id = await entreePlat(r);
    await f.formules.supprimer(r.ctx, r.e, id);
    expect(await f.formules.liste(r.ctx, r.e)).toEqual([]);
    expect((await f.formules.corbeille(r.ctx, r.e)).map((x) => x.nom)).toEqual(["Menu entrée et plat"]);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 2);
    expect((await refus(f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: [] }))).statut).toBe(404);
    await f.formules.restaurer(r.ctx, r.e, id);
    expect((await f.formules.liste(r.ctx, r.e)).map((x) => x.nom)).toEqual(["Menu entrée et plat"]);
  });
});

describe("vendre une formule : une ligne par plat choisi", () => {
  it("entrée + plat à 22,00 € : deux lignes dont la somme fait exactement 22,00 €, reliées à la formule", async () => {
    const r = await restaurant();
    const id = await entreePlat(r), v = await vue(r, id);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 2);
    const [commandee] = await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Soupe du jour", "Cabillaud") });
    const ls = await lignesDe(r, c);
    expect(ls.map((l) => [l.nom, l.formuleEtape, l.formuleNom, l.formuleId, l.formuleCommandeeId])).toEqual([["Soupe du jour", "Entrée", "Menu entrée et plat", id, commandee], ["Cabillaud", "Plat", "Menu entrée et plat", id, commandee]]);
    expect(ls.reduce((a, l) => a + l.prixUnitaire * l.quantite, 0)).toBe(2200);
    expect(ls.map((l) => l.prixUnitaire)).toEqual([629, 1571]);
    await f.commandes.envoyer(r.ctx, r.e, c); // l'addition compte ce qui est parti en cuisine
    expect((await f.commandes.commande(r.ctx, r.e, c)).addition).toMatchObject({ total: 2200, reste: 2200 });
  });
  it("un menu avec une boisson donne deux taux de TVA justes sur l'addition", async () => {
    const r = await restaurant();
    const id = await f.formules.creer(r.ctx, r.e, { nom: "Menu express", prixSurPlace: 2500, etapes: [
      { nom: "Entrée", plats: [{ platId: r.p.soupe }] }, { nom: "Plat", plats: [{ platId: r.p.poisson }] }, { nom: "Boisson", plats: [{ platId: r.p.eau }] }] });
    const v = await vue(r, id);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Soupe du jour", "Cabillaud", "Eau pétillante") });
    const ls = await lignesDe(r, c);
    expect(ls.map((l) => [l.nom, l.familleTva, l.tauxTva, l.prixUnitaire])).toEqual([["Soupe du jour", "plat", 120, 571], ["Cabillaud", "plat", 120, 1429], ["Eau pétillante", "boisson", 210, 500]]);
    await f.commandes.envoyer(r.ctx, r.e, c);
    const { addition } = await f.commandes.commande(r.ctx, r.e, c);
    expect(addition.total).toBe(2500);
    expect(addition.tva).toMatchObject([{ taux: 120, ttc: 2000, tva: 214, ht: 1786 }, { taux: 210, ttc: 500, tva: 87, ht: 413 }]);
    expect(addition.tva.reduce((a: number, t: { ttc: number }) => a + t.ttc, 0)).toBe(2500);
  });
  it("un supplément s'ajoute à la ligne du plat, et à l'addition", async () => {
    const r = await restaurant();
    const id = await entreePlat(r), v = await vue(r, id);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Soupe du jour", "Entrecôte") });
    const ls = await lignesDe(r, c);
    expect(ls.reduce((a, l) => a + l.prixUnitaire, 0)).toBe(2600);
    expect(ls.find((l) => l.nom === "Entrecôte")!.prixUnitaire).toBe(2200 * 2400 / 3200 + 400); // 1650 de la formule + 4,00 € de supplément
    await f.commandes.envoyer(r.ctx, r.e, c);
    expect((await f.commandes.commande(r.ctx, r.e, c)).addition.total).toBe(2600);
  });
  it("plusieurs formules : chaque exemplaire a ses propres lignes, et le prix de chacune reste juste", async () => {
    const r = await restaurant();
    const id = await entreePlat(r), v = await vue(r, id);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 2);
    const ids = await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, quantite: 2, choix: choix(v, "Salade de chèvre", "Cabillaud") });
    expect(new Set(ids).size).toBe(2);
    const ls = await lignesDe(r, c);
    expect(ls).toHaveLength(4);
    for (const x of ids) expect(ls.filter((l) => l.formuleCommandeeId === x).reduce((a, l) => a + l.prixUnitaire, 0)).toBe(2200);
  });
  it("une étape sans choix est refusée, et rien n'est ajouté", async () => {
    const r = await restaurant();
    const id = await entreePlat(r), v = await vue(r, id);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    expect(await refus(f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: [choix(v, "Soupe du jour", "Cabillaud")[0]!] }))).toMatchObject({ code: "choix-manquant", message: "Choisissez un plat pour « Plat »." });
    expect((await refus(f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: [...choix(v, "Soupe du jour", "Cabillaud"), ...choix(v, "Salade de chèvre", "Cabillaud")] }))).code).toBe("choix-en-trop");
    expect((await refus(f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: [{ etapeId: v.etapes[0]!.id, platId: r.p.mousse }, choix(v, "Soupe du jour", "Cabillaud")[1]!] }))).code).toBe("choix-inconnu");
    expect(await lignesDe(r, c)).toEqual([]);
  });
  it("la même saisie envoyée deux fois (réseau coupé) n'est enregistrée qu'une fois", async () => {
    const r = await restaurant();
    const id = await entreePlat(r), v = await vue(r, id);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    const a = await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Soupe du jour", "Cabillaud"), cle: "appareil-1" });
    expect(await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Soupe du jour", "Cabillaud"), cle: "appareil-1" })).toEqual(a);
    expect(await lignesDe(r, c)).toHaveLength(2);
  });
  it("un plat de la formule qui a ses propres choix obligatoires les demande", async () => {
    const r = await restaurant();
    const tartare = await f.carte.creerPlat(r.ctx, r.e, { nom: "Tartare", prixSurPlace: 1900, groupes: [{ nom: "Accompagnement", choixMin: 1, options: [{ nom: "Frites" }, { nom: "Salade", supplement: 100 }] }] });
    const id = await f.formules.creer(r.ctx, r.e, { nom: "Formule tartare", prixSurPlace: 1700, etapes: [{ nom: "Plat", plats: [{ platId: tartare }] }] });
    const v = await vue(r, id), c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    expect((await refus(f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Tartare") }))).code).toBe("choix-manquant");
    const salade = v.etapes[0]!.plats[0]!.groupes[0]!.options.find((o) => o.nom === "Salade")!.id;
    await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: [{ ...choix(v, "Tartare")[0]!, options: [salade] }] });
    expect((await lignesDe(r, c))[0]).toMatchObject({ prixUnitaire: 1800, options: [{ nom: "Salade", supplement: 100 }] });
  });
});

describe("disponibilité", () => {
  it("un plat en rupture disparaît des choix ; sans plat à une étape, la formule devient indisponible et le dit", async () => {
    const r = await restaurant();
    const id = await menuDuMidi(r);
    await f.carte.declarerRupture(r.ctx, r.e, r.chocolat); // la mousse est désactivée
    let v = await vue(r, id);
    expect(v.etapes[2]!.plats.map((p) => p.nom)).toEqual(["Tarte aux pommes"]);
    expect(v.etapes[2]!.indisponibles.map((p) => p.nom)).toEqual(["Mousse au chocolat"]);
    expect(v.commandable).toBe(true);
    await f.carte.epuiser(r.ctx, r.e, r.p.tarte);
    v = await vue(r, id);
    expect(v).toMatchObject({ etat: "indisponible", commandable: false, raison: "Le menu du midi n'est pas disponible : il n'y a plus de dessert." });
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    expect(await refus(f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: [] }))).toMatchObject({ code: "formule-indisponible", message: "Le menu du midi n'est pas disponible : il n'y a plus de dessert." });
    await f.carte.declarerRetour(r.ctx, r.e, r.chocolat);
    expect((await vue(r, id)).commandable).toBe(true);
  });
  it("un plat masqué ou épuisé ne se choisit plus dans l'étape", async () => {
    const r = await restaurant();
    const id = await menuDuMidi(r), v = await vue(r, id);
    await f.carte.epuiser(r.ctx, r.e, r.p.salade);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    expect((await refus(f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Salade de chèvre", "Cabillaud", "Tarte aux pommes") }))).code).toBe("plat-indisponible");
  });
  it("hors de ses horaires (un autre jour que celui d'aujourd'hui), la formule n'est pas commandable ; dans ses horaires, elle l'est", async () => {
    const r = await restaurant();
    const id = await entreePlat(r);
    const aujourdhui = await f.socle.base.pourCompte(r.compteId, async (tx) => Number(((await tx.execute(sql`SELECT extract(isodow FROM now() AT TIME ZONE fuseau)::int AS j FROM etablissements WHERE id = ${r.e}::uuid`)).rows[0] as { j: number }).j));
    await f.formules.modifier(r.ctx, r.e, id, { disponibilite: { jours: [aujourdhui % 7 + 1] } });
    expect(await vue(r, id)).toMatchObject({ etat: "hors-horaire", commandable: false, raison: null });
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    expect((await refus(f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: [] }))).code).toBe("formule-indisponible");
    expect((await f.clients.carteDe(r.t12.jeton)).formules).toEqual([]);
    await f.formules.modifier(r.ctx, r.e, id, { disponibilite: { jours: [aujourdhui] } });
    expect((await vue(r, id)).commandable).toBe(true);
  });
});

describe("en salle : la cuisine, l'annulation", () => {
  it("la cuisine voit chaque plat sur le bon, avec le nom de la formule ; une formule part d'un seul bloc", async () => {
    const r = await restaurant();
    const id = await menuDuMidi(r), v = await vue(r, id);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    const carte = await f.commandes.ajouter(r.ctx, r.e, c, { platId: r.p.eau });
    await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Soupe du jour", "Entrecôte", "Tarte aux pommes") });
    const parts = await lignesDe(r, c);
    // on n'envoie que la soupe : le reste de la formule part avec elle
    await f.commandes.envoyer(r.ctx, r.e, c, [parts.find((l) => l.nom === "Soupe du jour")!.id]);
    const [bon] = await f.commandes.bons(r.ctx, r.e);
    expect(bon!.lignes.map((l) => [l.nom, l.formule, l.etape])).toEqual([["Soupe du jour", "Menu du midi", "Entrée"], ["Entrecôte", "Menu du midi", "Plat"], ["Tarte aux pommes", "Menu du midi", "Dessert"]]);
    expect((await f.commandes.bons(r.ctx, r.e, { poste: "chaud" }))[0]!.lignes.map((l) => l.nom)).toEqual(["Soupe du jour", "Entrecôte"]);
    expect((await lignesDe(r, c)).find((l) => l.id === carte)!.etat).toBe("a-envoyer"); // la boisson n'était pas demandée
  });
  it("avant l'envoi, retirer un plat de la formule retire toute la formule ; la quantité d'un plat ne change pas seule", async () => {
    const r = await restaurant();
    const id = await menuDuMidi(r), v = await vue(r, id);
    const c = await f.plan.ouvrir(r.ctx, r.e, r.t12.id, 1);
    await f.commandes.ajouterFormule(r.ctx, r.e, c, { formuleId: id, choix: choix(v, "Soupe du jour", "Cabillaud", "Mousse au chocolat") });
    const [premiere] = await lignesDe(r, c);
    expect((await refus(f.commandes.modifier(r.ctx, r.e, c, premiere!.id, { quantite: 2 }))).code).toBe("ligne-de-formule");
    await f.commandes.modifier(r.ctx, r.e, c, premiere!.id, { note: "sans croûtons" });
    await f.commandes.retirer(r.ctx, r.e, c, premiere!.id);
    expect(await lignesDe(r, c)).toEqual([]);
  });
  it("une formule envoyée s'annule en entier, avec une raison et le droit ; l'addition retombe à zéro", async () => {
    const r = await restaurant();
    const serveur = await membre(r, "serveur"), responsable = await membre(r, "responsable");
    const id = await menuDuMidi(r), v = await vue(r, id);
    const c = await f.plan.ouvrir(serveur, r.e, r.t7.id, 2);
    const [commandee] = await f.commandes.ajouterFormule(serveur, r.e, c, { formuleId: id, choix: choix(v, "Salade de chèvre", "Entrecôte", "Mousse au chocolat") });
    await f.commandes.envoyer(serveur, r.e, c);
    expect((await f.commandes.commande(r.ctx, r.e, c)).addition.total).toBe(2600);
    const ls = await lignesDe(r, c);
    // une ligne seule : non
    expect(await refus(f.commandes.retirer(responsable, r.e, c, ls[0]!.id, "erreur"))).toMatchObject({ code: "ligne-de-formule" });
    // la formule entière : droit et raison, comme une ligne ordinaire
    expect((await refus(f.commandes.retirerFormule(serveur, r.e, c, commandee!, "erreur"))).statut).toBe(403);
    expect((await refus(f.commandes.retirerFormule(responsable, r.e, c, commandee!))).code).toBe("raison-manquante");
    await f.commandes.retirerFormule(responsable, r.e, c, commandee!, "le client a changé d'avis");
    const apres = await lignesDe(r, c);
    expect(apres.map((l) => l.etat)).toEqual(["annulee", "annulee", "annulee"]);
    expect(apres.every((l) => l.raison === "le client a changé d'avis")).toBe(true);
    expect((await f.commandes.commande(r.ctx, r.e, c)).addition).toMatchObject({ total: 0, reste: 0 });
    expect(await f.commandes.bons(r.ctx, r.e)).toEqual([]);
    expect((await refus(f.commandes.retirerFormule(responsable, r.e, c, commandee!, "encore"))).statut).toBe(404);
  });
});

describe("côté clients", () => {
  it("le client par code QR voit la formule, ses étapes et ses choix, et la commande comme un serveur", async () => {
    const r = await restaurant();
    const id = await menuDuMidi(r), v = await vue(r, id), j = r.t12.jeton;
    const carte = await f.clients.carteDe(j);
    expect(carte.formules).toHaveLength(1);
    expect(carte.formules[0]).toMatchObject({ id, nom: "Menu du midi", prix: { surPlace: 2200 } });
    expect(carte.formules[0]!.etapes.map((e) => [e.nom, e.plats.map((p) => p.nom)])).toEqual([["Entrée", ["Soupe du jour", "Salade de chèvre"]], ["Plat", ["Entrecôte", "Cabillaud"]], ["Dessert", ["Mousse au chocolat", "Tarte aux pommes"]]]);
    expect(carte.formules[0]!.etapes[1]!.plats[0]).toMatchObject({ supplement: 400 });
    await f.clients.ajouterFormule(j, { formuleId: id, choix: choix(v, "Soupe du jour", "Cabillaud", "Tarte aux pommes"), convive: "Camille" });
    const e1 = await f.clients.etat(j);
    expect(e1.panier.map((l) => [l.nom, l.formule, l.etape])).toEqual([["Soupe du jour", "Menu du midi", "Entrée"], ["Cabillaud", "Menu du midi", "Plat"], ["Tarte aux pommes", "Menu du midi", "Dessert"]]);
    expect(e1.panier.reduce((a, l) => a + l.prix, 0)).toBe(2200);
    expect(await f.clients.envoyer(j)).toEqual({ etat: "envoyee", plats: 3 });
    const e2 = await f.clients.etat(j);
    expect(e2.commande.map((l) => l.formule)).toEqual(["Menu du midi", "Menu du midi", "Menu du midi"]);
    expect(e2.addition).toMatchObject({ total: 2200 });
    expect((await f.commandes.bons(r.ctx, r.e))[0]!.lignes.map((l) => l.formule)).toEqual(["Menu du midi", "Menu du midi", "Menu du midi"]);
  });
  it("le client qui retire un plat de sa formule la retire en entier ; une formule indisponible ne lui est pas montrée ni vendue", async () => {
    const r = await restaurant();
    const id = await menuDuMidi(r), v = await vue(r, id), j = r.t12.jeton;
    await f.clients.ajouterFormule(j, { formuleId: id, choix: choix(v, "Soupe du jour", "Cabillaud", "Tarte aux pommes") });
    await f.clients.retirer(j, (await f.clients.etat(j)).panier[1]!.id);
    expect((await f.clients.etat(j)).panier).toEqual([]);
    await f.carte.epuiser(r.ctx, r.e, r.p.mousse);
    await f.carte.epuiser(r.ctx, r.e, r.p.tarte);
    expect((await f.clients.carteDe(j)).formules).toEqual([]);
    expect((await refus(f.clients.ajouterFormule(j, { formuleId: id, choix: choix(v, "Soupe du jour", "Cabillaud", "Tarte aux pommes") }))).code).toBe("formule-indisponible");
  });
  it("un autre restaurant ne voit rien : ni la liste, ni la formule, ni sur sa carte client", async () => {
    const r = await restaurant(), autre = await restaurant();
    const id = await menuDuMidi(r);
    expect(await f.formules.liste(autre.ctx, autre.e)).toEqual([]);
    expect((await f.clients.carteDe(autre.t12.jeton)).formules).toEqual([]);
    expect((await refus(f.formules.voir(autre.ctx, autre.e, id))).statut).toBe(404);
    expect((await refus(f.formules.liste(autre.ctx, r.e))).statut).toBe(404);
    const c = await f.plan.ouvrir(autre.ctx, autre.e, autre.t12.id, 1);
    expect((await refus(f.commandes.ajouterFormule(autre.ctx, autre.e, c, { formuleId: id, choix: [] }))).statut).toBe(404);
  });
  it("la commande en ligne propose les formules, les vend au prix à emporter et répartit ce prix sur les lignes", async () => {
    const r = await restaurant();
    await f.socle.apps.activer(r.ctx, r.e, "commande-en-ligne", { avecCeQuIlFaut: true });
    await f.socle.comptes.regler(r.ctx, r.e, { reglages: { horaires: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((j) => [String(j), [["00:00", "23:59"]]])) } });
    await f.enLigne.regler(r.ctx, r.e, { delaiPreparation: 0, pasCreneau: 5, minimum: 1000 });
    const id = await f.formules.creer(r.ctx, r.e, { nom: "Menu à emporter", prixSurPlace: 2200, prixEmporter: 2000, etapes: [{ nom: "Plat", plats: [{ platId: r.p.poisson }] }, { nom: "Dessert", plats: [{ platId: r.p.tarte }] }] });
    const v = await vue(r, id);
    const { lien } = await f.enLigne.reglages(r.ctx, r.e);
    expect((await f.enLigne.boutique(lien)).formules.map((x) => [x.nom, x.prix.emporter])).toEqual([["Menu à emporter", 2000]]);
    const x = await f.enLigne.commander(lien, { mode: "retrait", lignes: [], formules: [{ formuleId: id, choix: choix(v, "Cabillaud", "Tarte aux pommes") }], client: { nom: "Camille Roux", telephone: "0470 12 34 56", email: "camille@exemple.be" } });
    expect(x.total).toBe(2000);
    const ls = await f.socle.base.pourCompte(r.compteId, async (tx) => (await tx.execute(sql`SELECT l.nom, l.prix_unitaire, l.formule_nom FROM commande_lignes l JOIN commandes c ON c.id = l.commande_id WHERE c.jeton_suivi = ${x.suivi} ORDER BY l.cree_le`)).rows as { nom: string; prix_unitaire: number; formule_nom: string }[]);
    expect(ls.map((l) => [l.nom, l.formule_nom])).toEqual([["Cabillaud", "Menu à emporter"], ["Tarte aux pommes", "Menu à emporter"]]);
    expect(ls.reduce((a, l) => a + l.prix_unitaire, 0)).toBe(2000);
  });
});

describe("par HTTP", () => {
  let app: INestApplication;
  beforeAll(async () => { app = (await Test.createTestingModule({ imports: [f.module] }).compile()).createNestApplication(); await app.init(); });
  afterAll(() => app.close());
  it("un gérant définit une formule, la commande à une table, et un client l'ajoute à son panier", async () => {
    const r = await restaurant();
    const { jeton } = await f.socle.auth.connecter(r.email, "un-mot-de-passe-long");
    const h = (t: request.Test) => t.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", r.compteId);
    const base = `/etablissements/${r.e}`, http = () => request(app.getHttpServer());
    const cree = await h(http().post(`${base}/carte/formules`)).send({ nom: "Menu enfant", prixSurPlace: 1200, etapes: [{ nom: "Plat", plats: [{ platId: r.p.soupe }, { platId: r.p.poisson, supplement: 100 }] }, { nom: "Dessert", plats: [{ platId: r.p.tarte }] }] });
    expect(cree.status).toBe(201);
    expect((await h(http().post(`${base}/carte/formules`)).send({ nom: "Sans prix", etapes: [] })).body).toMatchObject({ code: "requete-invalide" });
    const liste = await h(http().get(`${base}/carte/formules`));
    expect(liste.body).toHaveLength(1);
    expect(liste.body[0]).toMatchObject({ nom: "Menu enfant", commandable: true, prix: { surPlace: 1200 } });
    const etapes = (await h(http().get(`${base}/carte/formules/${cree.body.id}`))).body.etapes as { id: string; plats: { platId: string }[] }[];
    const choisis = [{ etapeId: etapes[0]!.id, platId: r.p.poisson }, { etapeId: etapes[1]!.id, platId: r.p.tarte }];
    const c = await h(http().post(`${base}/plan/tables/${r.t12.id}/ouvrir`)).send({ couverts: 1 });
    const ajout = await h(http().post(`${base}/commandes/${c.body.commandeId}/formules`)).send({ formuleId: cree.body.id, choix: choisis });
    expect(ajout.status).toBe(201);
    expect(ajout.body.ids).toHaveLength(1);
    await h(http().post(`${base}/commandes/${c.body.commandeId}/envoyer`)).send({});
    expect((await h(http().get(`${base}/commandes/${c.body.commandeId}`))).body.addition.total).toBe(1300);
    const t = await http().post(`/t/${r.t7.jeton}/panier/formules`).send({ formuleId: cree.body.id, choix: choisis });
    expect(t.status).toBe(201);
    expect((await http().get(`/t/${r.t7.jeton}`)).body.formules[0]).toMatchObject({ nom: "Menu enfant" });
    const suppr = await h(http().delete(`${base}/carte/formules/${cree.body.id}`));
    expect(suppr.status).toBe(204);
    expect((await h(http().get(`${base}/carte/formules/corbeille`))).body).toHaveLength(1);
    expect((await http().get(`${base}/carte/formules`)).status).toBe(401);
  });
});
