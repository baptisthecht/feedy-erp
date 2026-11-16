import { SOCLE } from "@feedy/core";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MANIFESTES } from "../src/apps/manifestes.js";
import { etablissements, evenements, journal } from "../src/socle/base/schema.js";
import type { Contexte } from "../src/socle/contexte.js";
import { codePg, Refus } from "../src/socle/erreurs.js";
import { creerSocle, type Socle } from "../src/socle/index.js";
import { Registre } from "../src/socle/registre.js";
import { URL_APP } from "./preparer.js";

let s: Socle;
let n = 0;
/** Un restaurant tout neuf, avec son gérant. */
async function restaurant(nom = "Le Comptoir des Halles") {
  const email = `gerant${++n}-${Date.now()}@exemple.be`;
  const r = await s.comptes.inscrire({ compte: nom, etablissement: { nom, pays: "BE" }, gerant: { nom: "Inès Laurent", email, motDePasse: "un-mot-de-passe-long" } });
  return { ...r, email, ctx: await s.auth.contexte(r.utilisateurId, r.compteId) };
}
/** Un membre de l'équipe avec le rôle donné. */
async function membre(ctx: Contexte, etablissementId: string, role: string): Promise<Contexte> {
  const roleId = (await s.droits.roles(ctx)).find((r) => r.cle === role)!.id;
  const email = `${role}${++n}-${Date.now()}@exemple.be`;
  await s.droits.ajouterMembre(ctx, { nom: "Karim Benali", email, roleId, etablissements: [etablissementId] });
  const u = await s.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`));
  return s.auth.contexte((u.rows[0] as { id: string }).id, ctx.compteId);
}
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};

beforeAll(() => { s = creerSocle(URL_APP); });
afterAll(() => s.base.fermer());

describe("inscription", () => {
  it("crée le compte, l'établissement, les cinq rôles et un gérant qui a tous les droits", async () => {
    const r = await restaurant();
    expect((await s.droits.roles(r.ctx)).map((x) => x.cle).sort()).toEqual(["comptable", "cuisine", "gerant", "responsable", "serveur"]);
    expect(r.ctx.roleCle).toBe("gerant");
    expect([...r.ctx.droits].sort()).toEqual(s.registre.droits().map((d) => d.cle).sort());
    const [e] = await s.comptes.etablissements(r.ctx);
    expect(e).toMatchObject({ pays: "BE", fuseau: "Europe/Brussels", monnaie: "EUR", teinteClients: "sapin", teinteEquipe: "brique" });
    expect(await s.apps.actives(r.ctx, r.etablissementId)).toEqual([...SOCLE.modules].sort()); // le socle, compris dans tout abonnement
  });
  it("refuse une adresse déjà prise, un mot de passe court, un pays sans pack, et ne laisse rien derrière", async () => {
    const r = await restaurant();
    const base = { compte: "Autre", etablissement: { nom: "Autre", pays: "BE" }, gerant: { nom: "X", email: r.email, motDePasse: "un-mot-de-passe-long" } };
    expect((await refus(s.comptes.inscrire(base))).code).toBe("email-pris");
    expect((await refus(s.comptes.inscrire({ ...base, gerant: { ...base.gerant, email: "a@b.be", motDePasse: "court" } }))).code).toBe("mot-de-passe-court");
    const email = `nulle-part-${Date.now()}@exemple.be`;
    expect((await refus(s.comptes.inscrire({ ...base, etablissement: { nom: "Autre", pays: "US" }, gerant: { ...base.gerant, email } }))).code).toBe("pays-indisponible");
    const reste = await s.base.horsCompte((tx) => tx.execute(sql`SELECT 1 FROM utilisateurs WHERE email = ${email}`));
    expect(reste.rows).toHaveLength(0);
  });
});

describe("logo de l'établissement", () => {
  it("se règle avec un fichier déposé, se retire, et refuse une adresse extérieure", async () => {
    const r = await restaurant();
    expect((await s.comptes.etablissements(r.ctx))[0]!.logo).toBeNull();
    await s.comptes.regler(r.ctx, r.etablissementId, { logo: "/fichiers/3f0c1f4e-1111-4222-8333-444455556666" });
    expect((await s.comptes.etablissements(r.ctx))[0]!.logo).toBe("/fichiers/3f0c1f4e-1111-4222-8333-444455556666");
    await s.comptes.regler(r.ctx, r.etablissementId, { nom: "Le Comptoir" }); // sans parler du logo, il reste
    expect((await s.comptes.etablissements(r.ctx))[0]!.logo).toBe("/fichiers/3f0c1f4e-1111-4222-8333-444455556666");
    for (const mauvais of ["https://ailleurs.exemple/logo.png", "javascript:alert(1)", "/fichiers/../secret"])
      expect((await refus(s.comptes.regler(r.ctx, r.etablissementId, { logo: mauvais }))).code).toBe("logo-invalide");
    await s.comptes.regler(r.ctx, r.etablissementId, { logo: null });
    expect((await s.comptes.etablissements(r.ctx))[0]!.logo).toBeNull();
  });
});

describe("séparation des restaurants", () => {
  it("un compte ne voit jamais les données d'un autre, même avec une requête sans filtre", async () => {
    const a = await restaurant("Chez A"), b = await restaurant("Chez B");
    const vusParA = await s.base.pourCompte(a.compteId, (tx) => tx.select().from(etablissements));
    expect(vusParA.map((e) => e.nom)).toEqual(["Chez A"]);
    const vusParB = await s.base.pourCompte(b.compteId, (tx) => tx.execute(sql`SELECT nom FROM etablissements UNION ALL SELECT nom FROM comptes`));
    expect(vusParB.rows).toEqual([{ nom: "Chez B" }, { nom: "Chez B" }]);
  });
  it("sans compte en cours, les tables d'un restaurant sont vides", async () => {
    await restaurant();
    const r = await s.base.horsCompte((tx) => tx.execute(sql`SELECT (SELECT count(*) FROM etablissements) + (SELECT count(*) FROM comptes) + (SELECT count(*) FROM membres) + (SELECT count(*) FROM journal) AS n`));
    expect(Number((r.rows[0] as { n: string }).n)).toBe(0);
  });
  it("un compte ne peut ni écrire chez un autre, ni y rattacher ses lignes", async () => {
    const a = await restaurant("Chez A"), b = await restaurant("Chez B");
    await expect(s.base.pourCompte(a.compteId, (tx) => tx.insert(etablissements).values({ compteId: b.compteId, nom: "Intrus", pays: "BE", fuseau: "Europe/Brussels", monnaie: "EUR", langue: "fr" }))).rejects.toThrow();
    const modifies = await s.base.pourCompte(a.compteId, (tx) => tx.execute(sql`UPDATE etablissements SET nom = 'Piraté' WHERE id = ${b.etablissementId}::uuid`));
    expect(modifies.rowCount).toBe(0);
    // rattacher un membre de A à l'établissement de B : la clé étrangère composée le refuse
    await expect(s.base.pourCompte(a.compteId, (tx) => tx.execute(sql`INSERT INTO membre_etablissements (compte_id, membre_id, etablissement_id) VALUES (${a.compteId}::uuid, ${a.membreId}::uuid, ${b.etablissementId}::uuid)`))).rejects.toThrow();
    expect((await refus(s.apps.actives(a.ctx, b.etablissementId))).statut).toBe(404);
  });
  it("le journal ne se modifie pas et ne s'efface pas", async () => {
    const a = await restaurant();
    const lignes = await s.base.pourCompte(a.compteId, (tx) => tx.select().from(journal));
    expect(lignes.map((l) => l.action)).toContain("compte.cree");
    // 42501 : PostgreSQL refuse, le rôle de l'application n'a pas ce droit sur la table
    const code = (p: Promise<unknown>) => p.then(() => "accepté", (e) => codePg(e));
    expect(await code(s.base.pourCompte(a.compteId, (tx) => tx.execute(sql`UPDATE journal SET action = 'rien'`)))).toBe("42501");
    expect(await code(s.base.pourCompte(a.compteId, (tx) => tx.execute(sql`DELETE FROM journal`)))).toBe("42501");
  });
});

describe("connexion", () => {
  it("ouvre une session avec le bon mot de passe, et la ferme", async () => {
    const r = await restaurant();
    const { jeton } = await s.auth.connecter(r.email.toUpperCase(), "un-mot-de-passe-long");
    expect((await s.auth.parJeton(jeton)).utilisateurId).toBe(r.utilisateurId);
    expect((await s.auth.comptesDe(r.utilisateurId)).map((c) => c.compteId)).toEqual([r.compteId]);
    await s.auth.deconnecter(jeton);
    expect((await refus(s.auth.parJeton(jeton))).statut).toBe(401);
  });
  it("donne le même refus pour un mauvais mot de passe et pour une adresse inconnue", async () => {
    const r = await restaurant();
    const a = await refus(s.auth.connecter(r.email, "mauvais-mot-de-passe")), b = await refus(s.auth.connecter("personne@exemple.be", "mauvais-mot-de-passe"));
    expect(a.statut).toBe(401);
    expect(a.message).toBe(b.message);
  });
  it("ne garde ni le mot de passe ni le jeton en clair", async () => {
    const r = await restaurant();
    const { jeton } = await s.auth.connecter(r.email, "un-mot-de-passe-long");
    const x = await s.base.horsCompte((tx) => tx.execute(sql`SELECT u.mot_de_passe, s.jeton_hash FROM utilisateurs u JOIN sessions s ON s.utilisateur_id = u.id WHERE u.id = ${r.utilisateurId}::uuid`));
    const ligne = x.rows[0] as { mot_de_passe: string; jeton_hash: string };
    expect(ligne.mot_de_passe).not.toContain("un-mot-de-passe-long");
    expect(ligne.jeton_hash).not.toBe(jeton);
  });
  it("retrouve une personne par son code personnel, dans son établissement seulement", async () => {
    const r = await restaurant(), autre = await restaurant();
    const serveur = await membre(r.ctx, r.etablissementId, "serveur");
    await s.auth.definirCode(serveur, "4721");
    expect((await s.auth.parCode(r.compteId, r.etablissementId, "4721")).membreId).toBe(serveur.membreId);
    expect((await refus(s.auth.parCode(r.compteId, r.etablissementId, "0000"))).statut).toBe(401);
    expect((await refus(s.auth.parCode(autre.compteId, autre.etablissementId, "4721"))).statut).toBe(401);
    expect((await refus(s.auth.definirCode(serveur, "12"))).code).toBe("code-invalide");
  });
});

describe("droits", () => {
  it("un serveur ne peut ni accorder une remise ni voir l'encaissé, tant que son rôle ne le permet pas (A50-C1)", async () => {
    const r = await restaurant();
    const serveur = await membre(r.ctx, r.etablissementId, "serveur");
    expect(serveur.droits.has("prise-de-commande.prendre")).toBe(true);
    expect(serveur.droits.has("addition.remise")).toBe(false);
    expect(serveur.droits.has("service.voir-encaisse")).toBe(false);
    const role = (await s.droits.roles(r.ctx)).find((x) => x.cle === "serveur")!;
    await s.droits.reglerRole(r.ctx, role.id, [...role.droits, "addition.remise"]);
    expect((await s.auth.contexte(serveur.utilisateurId, r.compteId)).droits.has("addition.remise")).toBe(true);
  });
  it("seul un rôle qui en a le droit règle les droits ; le gérant garde toujours tout", async () => {
    const r = await restaurant();
    const serveur = await membre(r.ctx, r.etablissementId, "serveur");
    const roles = await s.droits.roles(r.ctx);
    expect((await refus(s.droits.reglerRole(serveur, roles.find((x) => x.cle === "serveur")!.id, ["addition.remise"]))).statut).toBe(403);
    expect((await refus(s.droits.reglerRole(r.ctx, roles.find((x) => x.cle === "gerant")!.id, []))).code).toBe("gerant-intouchable");
    expect((await refus(s.droits.reglerRole(r.ctx, roles.find((x) => x.cle === "cuisine")!.id, ["droit.qui-n-existe-pas"]))).code).toBe("droit-inconnu");
  });
  it("retirer une personne coupe son accès ; le dernier gérant ne peut pas être retiré", async () => {
    const r = await restaurant();
    const serveur = await membre(r.ctx, r.etablissementId, "serveur");
    await s.droits.retirerMembre(r.ctx, serveur.membreId);
    expect((await refus(s.auth.contexte(serveur.utilisateurId, r.compteId))).statut).toBe(401);
    expect((await refus(s.droits.retirerMembre(r.ctx, r.membreId))).code).toBe("dernier-gerant");
  });
  it("une même personne peut travailler dans deux comptes, avec un rôle différent", async () => {
    const a = await restaurant("Chez A"), b = await restaurant("Chez B");
    const roleB = (await s.droits.roles(b.ctx)).find((x) => x.cle === "cuisine")!.id;
    await s.droits.ajouterMembre(b.ctx, { nom: "Inès Laurent", email: a.email, roleId: roleB, etablissements: [b.etablissementId] });
    expect((await s.auth.comptesDe(a.utilisateurId)).map((c) => c.nom)).toEqual(["Chez A", "Chez B"]);
    expect((await s.auth.contexte(a.utilisateurId, b.compteId)).roleCle).toBe("cuisine");
    expect((await refus(s.droits.ajouterMembre(b.ctx, { nom: "Inès", email: a.email, roleId: roleB, etablissements: [b.etablissementId] }))).code).toBe("deja-membre");
  });
});

describe("apps", () => {
  it("refuse d'activer une app sans celles dont elle a besoin, et dit lesquelles", async () => {
    const r = await restaurant();
    const e = await refus(s.apps.activer(r.ctx, r.etablissementId, "commande-a-table"));
    expect(e.code).toBe("apps-manquantes");
    expect(e.detail?.manquent).toEqual(["carte-qr"]); // le reste est dans le socle, déjà en marche
    expect(e.message).toContain("Carte QR");
  });
  it("active une app avec tout ce qu'il lui faut, dans l'ordre", async () => {
    const r = await restaurant();
    expect(await s.apps.activer(r.ctx, r.etablissementId, "commande-a-table", { avecCeQuIlFaut: true })).toEqual(["carte-qr", "commande-a-table"]);
    expect(await s.apps.activer(r.ctx, r.etablissementId, "carte")).toEqual([]);
  });
  it("refuse de couper une app qui sert à une autre, ou une app du socle", async () => {
    const r = await restaurant();
    await s.apps.activer(r.ctx, r.etablissementId, "commande-a-table", { avecCeQuIlFaut: true });
    expect((await refus(s.apps.couper(r.ctx, r.etablissementId, "carte-qr"))).code).toBe("app-utilisee");
    for (const duSocle of ["utilisateurs", "carte", "addition", "clients"]) expect((await refus(s.apps.couper(r.ctx, r.etablissementId, duSocle))).code).toBe("app-du-socle");
    await s.apps.couper(r.ctx, r.etablissementId, "commande-a-table");
    await s.apps.couper(r.ctx, r.etablissementId, "carte-qr");
    expect(await s.apps.actives(r.ctx, r.etablissementId)).toEqual([...SOCLE.modules].sort());
  });
  it("un serveur ne peut pas activer une app", async () => {
    const r = await restaurant();
    const serveur = await membre(r.ctx, r.etablissementId, "serveur");
    expect((await refus(s.apps.activer(serveur, r.etablissementId, "carte"))).statut).toBe(403);
  });
});

describe("événements", () => {
  it("refuse un événement ou une écoute que le manifeste ne déclare pas", async () => {
    const r = await restaurant();
    await expect(s.base.pourCompte(r.compteId, (tx) => s.evenements.publier(tx, r.compteId, "carte", "addition.reglee"))).rejects.toThrow(/manifeste/);
    expect(() => s.evenements.ecouter("carte-qr", "addition.reglee", async () => {})).toThrow(/manifeste/);
  });
  it("livre un événement une seule fois, aux apps actives seulement, et jamais si la transaction échoue", async () => {
    const r = await restaurant(), sansCarteQr = await restaurant();
    await s.apps.activer(r.ctx, r.etablissementId, "carte-qr", { avecCeQuIlFaut: true });
    await s.apps.activer(sansCarteQr.ctx, sansCarteQr.etablissementId, "carte");
    while ((await s.evenements.traiter(1000)).traites) { /* on vide tout ce qui attend */ }
    const recus: string[] = [];
    s.evenements.ecouter("carte-qr", "carte.ingredient.rupture", async (_tx, e) => { recus.push(`${e.compteId}:${e.donnees.ingredient}`); });
    const rupture = (x: typeof r, ingredient: string) => s.base.pourCompte(x.compteId, (tx) => s.evenements.publier(tx, x.compteId, "carte", "carte.ingredient.rupture", { etablissementId: x.etablissementId, donnees: { ingredient } }));
    await rupture(r, "parmesan");
    await rupture(sansCarteQr, "cheddar");
    await expect(s.base.pourCompte(r.compteId, async (tx) => {
      await s.evenements.publier(tx, r.compteId, "carte", "carte.ingredient.rupture", { etablissementId: r.etablissementId, donnees: { ingredient: "fantôme" } });
      throw new Error("le changement échoue");
    })).rejects.toThrow("le changement échoue");
    expect(await s.evenements.traiter(1000)).toEqual({ traites: 2, echecs: 0 });
    expect(await s.evenements.traiter(1000)).toEqual({ traites: 0, echecs: 0 });
    expect(recus).toEqual([`${r.compteId}:parmesan`]);
  });
  it("réessaie un événement dont l'écouteur échoue, sans garder ce qu'il avait commencé", async () => {
    const r = await restaurant();
    await s.apps.activer(r.ctx, r.etablissementId, "prise-de-commande", { avecCeQuIlFaut: true });
    while ((await s.evenements.traiter(1000)).traites) { /* on vide tout ce qui attend */ }
    let essais = 0;
    s.evenements.ecouter("prise-de-commande", "carte.plat.epuise", async (tx, e) => {
      await tx.insert(journal).values({ compteId: e.compteId, action: "essai" });
      if (++essais === 1) throw new Error("panne passagère");
    });
    await s.base.pourCompte(r.compteId, (tx) => s.evenements.publier(tx, r.compteId, "carte", "carte.plat.epuise", { etablissementId: r.etablissementId }));
    expect(await s.evenements.traiter(1000)).toEqual({ traites: 0, echecs: 1 });
    const [enAttente] = await s.base.pourCompte(r.compteId, (tx) => tx.select().from(evenements).where(sql`type = 'carte.plat.epuise'`));
    expect(enAttente).toMatchObject({ tentatives: 1, erreur: "panne passagère", traiteLe: null });
    expect(await s.evenements.traiter(1000)).toEqual({ traites: 1, echecs: 0 });
    const essaisGardes = await s.base.pourCompte(r.compteId, (tx) => tx.select().from(journal).where(sql`action = 'essai'`));
    expect(essaisGardes).toHaveLength(1);
  });
});

describe("registre", () => {
  const m = (x: object) => ({ cle: "a", nom: "A", numero: "A00", phase: 1 as const, besoinDe: [], droits: [], publie: [], ecoute: [], ...x });
  it("accepte tous les manifestes, dont les 14 apps de la phase 1", () => {
    expect(new Registre(MANIFESTES).toutes().filter((m) => m.phase === 1)).toHaveLength(14);
  });
  it("refuse de démarrer avec des manifestes qui se contredisent", () => {
    expect(() => new Registre([m({ besoinDe: ["absente"] })])).toThrow(/n'existe pas/);
    expect(() => new Registre([m({ droits: [{ cle: "autre.droit", libelle: "x" }] })])).toThrow(/doit commencer/);
    expect(() => new Registre([m({ ecoute: ["b.rien"] })])).toThrow(/personne ne publie/);
    expect(() => new Registre([m({ besoinDe: ["b"] }), m({ cle: "b", besoinDe: ["a"] })])).toThrow(/boucle/);
    expect(() => new Registre([m({}), m({})])).toThrow(/Deux apps/);
  });
});

describe("droits par défaut", () => {
  it("chaque droit donné d'office à un rôle existe dans un manifeste", async () => {
    const { DROITS_PAR_DEFAUT } = await import("../src/apps/manifestes.js");
    const connus = new Set(new Registre(MANIFESTES).droits().map((d) => d.cle));
    for (const [role, droits] of Object.entries(DROITS_PAR_DEFAUT)) for (const d of droits) expect(connus.has(d), `${role} : ${d}`).toBe(true);
  });
});
