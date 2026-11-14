import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Refus } from "../src/socle/erreurs.js";
import { creerSocle, type Socle } from "../src/socle/index.js";
import { TransportMemoire } from "../src/socle/messagerie.js";
import { codeDe, trancheDe, verifierCode } from "../src/socle/totp.js";
import pg from "pg";
import { URL_ADMIN, URL_APP } from "./preparer.js";

let s: Socle;
const courrier = new TransportMemoire();
let n = 0;
const refus = async (p: Promise<unknown>): Promise<Refus> => {
  try { await p; } catch (e) { if (e instanceof Refus) return e; throw e; }
  throw new Error("L'action aurait dû être refusée.");
};
async function restaurant() {
  const email = `msg${++n}-${Date.now()}@exemple.be`;
  const r = await s.comptes.inscrire({ compte: "Le Comptoir des Halles", etablissement: { nom: "Le Comptoir", pays: "BE" }, gerant: { nom: "Inès Laurent", email, motDePasse: "un-mot-de-passe-long" } });
  return { ...r, email, ctx: await s.auth.contexte(r.utilisateurId, r.compteId) };
}
const lienDans = (corps: string) => corps.match(/\/mot-de-passe\/(\S+)/)![1]!;

beforeAll(() => { s = creerSocle(URL_APP, { transport: courrier, urlEquipe: "https://equipe.exemple" }); });
afterAll(() => s.base.fermer());

describe("invitation", () => {
  it("la personne invitée reçoit un e-mail, choisit son mot de passe avec le lien, et peut se connecter", async () => {
    const r = await restaurant(), email = `sofia${++n}-${Date.now()}@exemple.be`;
    const roleId = (await s.droits.roles(r.ctx)).find((x) => x.cle === "responsable")!.id;
    await s.droits.ajouterMembre(r.ctx, { nom: "Sofia Costa", email, roleId, etablissements: [r.etablissementId] });
    await s.messagerie.envoyer();
    const m = courrier.dernier(email)!;
    expect(m.sujet).toBe("Le Comptoir des Halles vous invite sur Feedy");
    expect(m.corps).toContain("avec le rôle « Responsable de salle »");
    expect(m.corps).toContain("https://equipe.exemple/mot-de-passe/");
    const jeton = lienDans(m.corps);
    expect((await refus(s.auth.choisirMotDePasse(jeton, "court"))).code).toBe("mot-de-passe-court");
    expect(await s.auth.choisirMotDePasse(jeton, "le-mot-de-passe-de-sofia")).toEqual({ email });
    expect((await refus(s.auth.choisirMotDePasse(jeton, "un-autre-mot-de-passe"))).code).toBe("lien-invalide"); // le lien ne sert qu'une fois
    const session = await s.auth.connecter(email, "le-mot-de-passe-de-sofia");
    expect((await s.auth.contexte(session.utilisateurId, r.compteId)).roleCle).toBe("responsable");
  });
  it("si l'ajout échoue, aucun e-mail ne part", async () => {
    const r = await restaurant(), avant = courrier.envoyes.length;
    const roleId = (await s.droits.roles(r.ctx)).find((x) => x.cle === "serveur")!.id;
    await refus(s.droits.ajouterMembre(r.ctx, { nom: "Inès", email: r.email, roleId, etablissements: [r.etablissementId] })); // déjà membre
    await s.messagerie.envoyer();
    expect(courrier.envoyes.length).toBe(avant);
  });
});

describe("équipe", () => {
  it("liste l'équipe avec le rôle, le code personnel, l'invitation en attente, et laisse changer un rôle sans perdre le dernier gérant", async () => {
    const r = await restaurant(), email = `karim${++n}-${Date.now()}@exemple.be`;
    const roles = await s.droits.roles(r.ctx), role = (cle: string) => roles.find((x) => x.cle === cle)!.id;
    const membreId = await s.droits.ajouterMembre(r.ctx, { nom: "Karim Benali", email, roleId: role("serveur"), etablissements: [r.etablissementId] });
    await s.auth.connecter(r.email, "un-mot-de-passe-long");
    const equipe = (await s.droits.membres(r.ctx)) as { nom: string; role: string; codeDefini: boolean; invitationEnAttente: boolean; derniereConnexion: Date | null; etablissements: string[] }[];
    expect(equipe.map((m) => [m.nom, m.role, m.codeDefini, m.invitationEnAttente, m.derniereConnexion !== null])).toEqual([["Inès Laurent", "Gérant", false, false, true], ["Karim Benali", "Serveur", false, true, false]]);
    expect(equipe[1]!.etablissements).toEqual([r.etablissementId]);
    await s.droits.changerRole(r.ctx, membreId, role("responsable"));
    expect(((await s.droits.membres(r.ctx)) as { role: string }[])[1]!.role).toBe("Responsable de salle");
    expect((await refus(s.droits.changerRole(r.ctx, r.membreId, role("serveur")))).code).toBe("dernier-gerant");
    const karim = await s.auth.contexte((await s.base.horsCompte((tx) => tx.execute(sql`SELECT id FROM utilisateurs WHERE email = ${email}`))).rows[0]!.id as string, r.compteId);
    expect((await refus(s.droits.membres(karim))).statut).toBe(403);
  });
});

describe("mot de passe oublié", () => {
  it("envoie un lien valable une heure, ferme les anciennes sessions, et ne dit pas si l'adresse existe", async () => {
    const r = await restaurant();
    const ancienne = await s.auth.connecter(r.email, "un-mot-de-passe-long");
    await s.auth.demanderMotDePasse(r.email.toUpperCase());
    await s.auth.demanderMotDePasse("personne@exemple.be"); // même réponse, aucun message
    await s.messagerie.envoyer();
    expect(courrier.dernier("personne@exemple.be")).toBeUndefined();
    const m = courrier.dernier(r.email)!;
    expect(m.sujet).toBe("Choisissez un nouveau mot de passe");
    await s.auth.choisirMotDePasse(lienDans(m.corps), "un-nouveau-mot-de-passe");
    expect((await refus(s.auth.parJeton(ancienne.jeton))).statut).toBe(401);
    expect((await refus(s.auth.connecter(r.email, "un-mot-de-passe-long"))).statut).toBe(401);
    await s.auth.connecter(r.email, "un-nouveau-mot-de-passe");
  });
  it("un lien périmé ne marche plus", async () => {
    const r = await restaurant();
    await s.auth.demanderMotDePasse(r.email);
    await s.messagerie.envoyer();
    await s.base.horsCompte((tx) => tx.execute(sql`UPDATE liens SET expire_le = now() - interval '1 second' WHERE utilisateur_id = ${r.utilisateurId}::uuid`));
    expect((await refus(s.auth.choisirMotDePasse(lienDans(courrier.dernier(r.email)!.corps), "un-nouveau-mot-de-passe"))).code).toBe("lien-invalide");
  });
  it("ni le jeton du lien ni le message ne sont lisibles par l'application", async () => {
    const r = await restaurant();
    await s.auth.demanderMotDePasse(r.email);
    await expect(s.base.horsCompte((tx) => tx.execute(sql`SELECT corps FROM messages`))).rejects.toThrow();
    await s.messagerie.envoyer();
    const jeton = lienDans(courrier.dernier(r.email)!.corps);
    const l = await s.base.horsCompte((tx) => tx.execute(sql`SELECT empreinte FROM liens WHERE utilisateur_id = ${r.utilisateurId}::uuid`));
    expect((l.rows[0] as { empreinte: string }).empreinte).not.toBe(jeton);
  });
});

describe("limite d'essais", () => {
  it("après cinq mots de passe faux en un quart d'heure, fait attendre, même avec le bon mot de passe", async () => {
    const r = await restaurant();
    for (let i = 0; i < 5; i++) expect((await refus(s.auth.connecter(r.email, "faux"))).code).toBe("non-connecte");
    const e = await refus(s.auth.connecter(r.email, "un-mot-de-passe-long"));
    expect(e).toMatchObject({ statut: 401, code: "trop-d-essais" });
    // seize minutes plus tard (l'application n'a pas le droit de modifier ces lignes : on passe par le propriétaire de la base)
    const admin = new pg.Client({ connectionString: URL_ADMIN });
    await admin.connect();
    await admin.query("UPDATE connexions_ratees SET le = now() - interval '16 minutes' WHERE email = $1", [r.email]);
    await admin.end();
    await s.auth.connecter(r.email, "un-mot-de-passe-long");
  });
  it("une connexion réussie remet le compteur à zéro", async () => {
    const r = await restaurant();
    for (let i = 0; i < 4; i++) await refus(s.auth.connecter(r.email, "faux"));
    await s.auth.connecter(r.email, "un-mot-de-passe-long");
    for (let i = 0; i < 4; i++) await refus(s.auth.connecter(r.email, "faux"));
    await s.auth.connecter(r.email, "un-mot-de-passe-long");
  });
});

describe("double vérification", () => {
  it("calcule les codes de la norme (RFC 6238)", () => {
    // le vecteur de test de la norme : secret « 12345678901234567890 », à 59 secondes
    expect(codeDe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1)).toBe("287082");
    expect(verifierCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", "287082", new Date(59_000))).toBe(1);
    expect(verifierCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", "287082", new Date(120_000))).toBeNull();
  });
  it("une fois activée, la connexion demande le code ; un code ne sert qu'une fois ; on la coupe avec son mot de passe", async () => {
    const r = await restaurant();
    const { secret, adresse } = await s.auth.preparerDoubleVerification(r.utilisateurId);
    expect(adresse).toContain(`secret=${secret}`);
    await s.auth.connecter(r.email, "un-mot-de-passe-long"); // pas encore active : rien ne change
    expect((await refus(s.auth.activerDoubleVerification(r.utilisateurId, "000000"))).code).toBe("code-faux");
    const tranche = trancheDe();
    await s.auth.activerDoubleVerification(r.utilisateurId, codeDe(secret, tranche));
    expect((await refus(s.auth.connecter(r.email, "un-mot-de-passe-long"))).code).toBe("code-demande");
    expect((await refus(s.auth.connecter(r.email, "un-mot-de-passe-long", codeDe(secret, tranche)))).code).toBe("code-faux"); // déjà servi à l'activation
    const session = await s.auth.connecter(r.email, "un-mot-de-passe-long", codeDe(secret, tranche + 1));
    expect((await s.auth.parJeton(session.jeton)).doubleVerification).toBe(true);
    expect((await refus(s.auth.connecter(r.email, "faux", codeDe(secret, tranche + 1)))).code).toBe("non-connecte"); // le mot de passe d'abord
    expect((await refus(s.auth.couperDoubleVerification(r.utilisateurId, "faux"))).code).toBe("mot-de-passe-faux");
    await s.auth.couperDoubleVerification(r.utilisateurId, "un-mot-de-passe-long");
    await s.auth.connecter(r.email, "un-mot-de-passe-long");
  });
});

describe("envoi", () => {
  it("réessaie un envoi raté, cinq fois au plus, puis le marque en échec", async () => {
    const r = await restaurant();
    let essais = 0;
    const capricieux = creerSocle(URL_APP, { transport: { envoyer: async () => { essais++; throw new Error("serveur de messagerie injoignable"); } } });
    try {
      await capricieux.messagerie.envoyer(1000); // vide ce qui traîne des autres tests
      essais = 0;
      await capricieux.auth.demanderMotDePasse(r.email);
      for (let i = 0; i < 7; i++) await capricieux.messagerie.envoyer(1000);
      expect(essais).toBe(5);
    } finally { await capricieux.base.fermer(); }
  });
});
