import { SOCLE } from "@feedy/core";
import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SocleModule } from "../src/http/socle.module.js";
import { creerSocle, type Socle } from "../src/socle/index.js";
import { URL_APP } from "./preparer.js";

let app: INestApplication, s: Socle;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  s = creerSocle(URL_APP);
  app = (await Test.createTestingModule({ imports: [SocleModule.avec(s)] }).compile()).createNestApplication();
  await app.init();
});
afterAll(async () => { await app.close(); await s.base.fermer(); });

describe("le parcours d'un gérant, par HTTP", () => {
  const email = `http-${Date.now()}@exemple.be`;
  let jeton = "", compte = "", etablissement = "";
  const moi = (r: request.Test) => r.set("Authorization", `Bearer ${jeton}`).set("X-Feedy-Compte", compte);

  it("s'inscrit, se connecte, et retrouve son compte", async () => {
    const i = await http().post("/inscription").send({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir des Halles", pays: "BE" }, gerant: { nom: "Inès Laurent", email, motDePasse: "un-mot-de-passe-long" } });
    expect(i.status).toBe(201);
    compte = i.body.compteId; etablissement = i.body.etablissementId;
    const c = await http().post("/connexion").send({ email, motDePasse: "un-mot-de-passe-long" });
    expect(c.status).toBe(200);
    expect(c.body.comptes).toEqual([expect.objectContaining({ compteId: compte, nom: "Le Comptoir des Halles" })]);
    jeton = c.body.jeton;
    const m = await http().get("/moi").set("Authorization", `Bearer ${jeton}`);
    expect(m.body).toMatchObject({ nom: "Inès Laurent", email });
  });
  it("refuse sans session, avec une demande mal formée, ou avec un mauvais mot de passe, et le dit clairement", async () => {
    expect((await http().get("/etablissements")).status).toBe(401);
    const mal = await http().post("/inscription").send({ compte: "X" });
    expect(mal.status).toBe(400);
    expect(mal.body.code).toBe("requete-invalide");
    const ko = await http().post("/connexion").send({ email, motDePasse: "faux" });
    expect(ko.status).toBe(401);
    expect(ko.body.message).toContain("ne correspond pas");
    expect((await http().get("/etablissements").set("Authorization", `Bearer ${jeton}`)).body.code).toBe("compte-manquant");
  });
  it("règle son établissement et active la carte QR avec ce qu'il lui faut", async () => {
    const r = await moi(http().patch(`/etablissements/${etablissement}`)).send({ teinteClients: "lagon", reglages: { platsIndisponibles: "gris", pourboireParDefaut: 10 } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ teinteClients: "lagon", reglages: { platsIndisponibles: "gris", pourboireParDefaut: 10 } });
    expect((await moi(http().patch(`/etablissements/${etablissement}`)).send({ teinteClients: "fluo" })).body.code).toBe("teinte-inconnue");
    const refus = await moi(http().post(`/etablissements/${etablissement}/apps/commande-a-table`)).send({});
    expect(refus.status).toBe(409);
    expect(refus.body.detail.manquent).toEqual(["carte-qr"]); // le reste de ce qu'il lui faut est dans le socle, déjà en marche
    const ok = await moi(http().post(`/etablissements/${etablissement}/apps/carte-qr`)).send({ avecCeQuIlFaut: true });
    expect(ok.body.activees).toEqual(["carte-qr"]);
    const apps = await moi(http().get(`/etablissements/${etablissement}/apps`));
    expect(apps.body.filter((a: { phase: number }) => a.phase === 1)).toHaveLength(14);
    expect(apps.body.filter((a: { active: boolean }) => a.active).map((a: { cle: string }) => a.cle).sort()).toEqual([...SOCLE.modules, "carte-qr"].sort());
  });
  it("invite un serveur, qui ne peut pas régler les droits", async () => {
    const roles = (await moi(http().get("/roles"))).body as { id: string; cle: string }[];
    const serveur = roles.find((r) => r.cle === "serveur")!;
    const emailServeur = `serveur-${Date.now()}@exemple.be`;
    expect((await moi(http().post("/membres")).send({ nom: "Karim Benali", email: emailServeur, roleId: serveur.id, etablissements: [etablissement] })).status).toBe(201);
    // le serveur choisit son mot de passe (le parcours d'invitation viendra avec les notifications) : on le pose ici directement
    const { hacher } = await import("../src/socle/securite.js");
    const { sql } = await import("drizzle-orm");
    await s.base.horsCompte(async (tx) => tx.execute(sql`UPDATE utilisateurs SET mot_de_passe = ${await hacher("le-mot-de-passe-de-karim")} WHERE email = ${emailServeur}`));
    const c = await http().post("/connexion").send({ email: emailServeur, motDePasse: "le-mot-de-passe-de-karim" });
    const karim = (r: request.Test) => r.set("Authorization", `Bearer ${c.body.jeton}`).set("X-Feedy-Compte", compte);
    const ctx = await karim(http().get("/contexte"));
    expect(ctx.body.role).toBe("serveur");
    expect(ctx.body.droits).not.toContain("addition.remise");
    const refus = await karim(http().put(`/roles/${serveur.id}/droits`)).send({ droits: ["addition.remise"] });
    expect(refus.status).toBe(403);
    expect(refus.body).toMatchObject({ code: "droit-manquant", detail: { droit: "utilisateurs.gerer" } });
  });
  it("après la déconnexion, le jeton ne vaut plus rien", async () => {
    expect((await http().post("/deconnexion").set("Authorization", `Bearer ${jeton}`)).status).toBe(204);
    expect((await moi(http().get("/etablissements"))).status).toBe(401);
  });
});
