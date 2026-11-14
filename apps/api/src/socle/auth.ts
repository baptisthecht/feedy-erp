/** La connexion : mot de passe, session, code personnel (app Utilisateurs et droits, A50). */
import { and, eq, gt, sql } from "drizzle-orm";
import type { Base } from "./base/base.js";
import { membreEtablissements, membres, roleDroits, roles, sessions, utilisateurs } from "./base/schema.js";
import { MODELES, type Messagerie } from "./messagerie.js";
import type { Contexte } from "./contexte.js";
import { interdit, invalide, nonConnecte, Refus } from "./erreurs.js";
import { noter } from "./journal.js";
import type { Registre } from "./registre.js";
import { empreinte, hacher, nouveauJeton, verifier } from "./securite.js";
import { adresseTotp, nouveauSecret, verifierCode } from "./totp.js";

const DUREE_SESSION_MS = 30 * 24 * 3600 * 1000;
const ESSAIS_MAX = 5;
// Un hachage pour rien, vérifié quand l'adresse est inconnue : la réponse prend le même temps, qu'un compte existe ou non.
const LEURRE = hacher("leurre");

export class Auth {
  constructor(private readonly base: Base, private readonly registre: Registre, private readonly messagerie: Messagerie, private readonly urlEquipe: string) {}

  /** Vérifie l'adresse et le mot de passe, ouvre une session. Le message est le même que l'adresse existe ou non. */
  async connecter(email: string, motDePasse: string, code?: string): Promise<{ jeton: string; utilisateurId: string; nom: string }> {
    const refus = () => nonConnecte("L'adresse e-mail ou le mot de passe ne correspond pas. Vérifiez-les, ou demandez un nouveau mot de passe.");
    const adresse = email.trim().toLowerCase();
    // cinq essais ratés en un quart d'heure : on fait attendre, que l'adresse existe ou non
    const [rates] = (await this.base.horsCompte((tx) => tx.execute(sql`SELECT count(*)::int AS n FROM connexions_ratees WHERE email = ${adresse} AND le > now() - interval '15 minutes'`))).rows as { n: number }[];
    if ((rates?.n ?? 0) >= ESSAIS_MAX) throw new Refus(401, "trop-d-essais", "Trop d'essais. Attendez un quart d'heure, ou demandez un nouveau mot de passe.");
    const [u] = await this.base.horsCompte((tx) => tx.select().from(utilisateurs).where(eq(utilisateurs.email, adresse)));
    if (!(await verifier(motDePasse, u?.motDePasse ?? (await LEURRE))) || !u) {
      await this.base.horsCompte((tx) => tx.execute(sql`INSERT INTO connexions_ratees (email) VALUES (${adresse})`));
      throw refus();
    }
    // double vérification : le mot de passe est bon, il faut encore le code de l'appli d'authentification
    if (u.totpActif && u.totpSecret) {
      if (!code) throw new Refus(401, "code-demande", "Saisissez le code à six chiffres de votre appli d'authentification.");
      const tranche = verifierCode(u.totpSecret, code);
      if (tranche === null || (u.totpDernier !== null && tranche <= u.totpDernier)) {
        await this.base.horsCompte((tx) => tx.execute(sql`INSERT INTO connexions_ratees (email) VALUES (${adresse})`));
        throw new Refus(401, "code-faux", "Ce code n'est pas le bon, ou il a déjà servi. Attendez le suivant et réessayez.");
      }
      await this.base.horsCompte((tx) => tx.update(utilisateurs).set({ totpDernier: tranche }).where(eq(utilisateurs.id, u.id)));
    }
    await this.base.horsCompte((tx) => tx.execute(sql`DELETE FROM connexions_ratees WHERE email = ${adresse}`));
    const { jeton, empreinte: e } = nouveauJeton();
    await this.base.horsCompte((tx) => tx.insert(sessions).values({ utilisateurId: u.id, jetonHash: e, expireLe: new Date(Date.now() + DUREE_SESSION_MS) }));
    return { jeton, utilisateurId: u.id, nom: u.nom };
  }

  async deconnecter(jeton: string): Promise<void> {
    await this.base.horsCompte((tx) => tx.delete(sessions).where(eq(sessions.jetonHash, empreinte(jeton))));
  }

  /** La personne à qui appartient un jeton de session valide. */
  async parJeton(jeton: string): Promise<{ utilisateurId: string; nom: string; email: string; doubleVerification: boolean }> {
    const [s] = await this.base.horsCompte((tx) => tx.select({ utilisateurId: utilisateurs.id, nom: utilisateurs.nom, email: utilisateurs.email, doubleVerification: utilisateurs.totpActif }).from(sessions)
      .innerJoin(utilisateurs, eq(utilisateurs.id, sessions.utilisateurId)).where(and(eq(sessions.jetonHash, empreinte(jeton)), gt(sessions.expireLe, new Date()))));
    if (!s) throw nonConnecte("Votre session a expiré. Connectez-vous à nouveau.");
    return s;
  }

  /** Prépare la double vérification : rend le secret et l'adresse à montrer en code QR. Elle n'est active qu'après un premier code juste. */
  async preparerDoubleVerification(utilisateurId: string): Promise<{ secret: string; adresse: string }> {
    const secret = nouveauSecret();
    const [u] = await this.base.horsCompte((tx) => tx.update(utilisateurs).set({ totpSecret: secret, totpActif: false, totpDernier: null }).where(eq(utilisateurs.id, utilisateurId)).returning({ email: utilisateurs.email }));
    if (!u) throw nonConnecte();
    return { secret, adresse: adresseTotp(secret, u.email) };
  }
  async activerDoubleVerification(utilisateurId: string, code: string): Promise<void> {
    await this.base.horsCompte(async (tx) => {
      const [u] = await tx.select().from(utilisateurs).where(eq(utilisateurs.id, utilisateurId));
      const tranche = u?.totpSecret ? verifierCode(u.totpSecret, code) : null;
      if (!u || tranche === null) throw invalide("code-faux", "Ce code n'est pas le bon. Vérifiez l'heure de votre téléphone, puis réessayez.");
      await tx.update(utilisateurs).set({ totpActif: true, totpDernier: tranche }).where(eq(utilisateurs.id, utilisateurId));
    });
  }
  /** Coupe la double vérification. Il faut redonner son mot de passe. */
  async couperDoubleVerification(utilisateurId: string, motDePasse: string): Promise<void> {
    await this.base.horsCompte(async (tx) => {
      const [u] = await tx.select().from(utilisateurs).where(eq(utilisateurs.id, utilisateurId));
      if (!u || !(await verifier(motDePasse, u.motDePasse))) throw invalide("mot-de-passe-faux", "Ce mot de passe n'est pas le bon.");
      await tx.update(utilisateurs).set({ totpActif: false, totpSecret: null, totpDernier: null }).where(eq(utilisateurs.id, utilisateurId));
    });
  }

  /** Crée un lien à usage unique et rend son adresse. Seule l'empreinte du jeton est gardée. */
  async lien(tx: import("./base/base.js").Tx, utilisateurId: string, sorte: "invitation" | "mot-de-passe"): Promise<string> {
    const { jeton, empreinte: e } = nouveauJeton();
    await tx.execute(sql`INSERT INTO liens (utilisateur_id, sorte, empreinte, expire_le) VALUES (${utilisateurId}::uuid, ${sorte}, ${e}, now() + ${sorte === "invitation" ? "7 days" : "1 hour"}::interval)`);
    return `${this.urlEquipe}/mot-de-passe/${jeton}`;
  }
  /** Mot de passe oublié. La réponse est la même que l'adresse existe ou non : on ne dit pas qui a un compte. */
  async demanderMotDePasse(email: string): Promise<void> {
    const adresse = email.trim().toLowerCase();
    await this.base.horsCompte(async (tx) => {
      const [u] = await tx.select({ id: utilisateurs.id, nom: utilisateurs.nom }).from(utilisateurs).where(eq(utilisateurs.email, adresse));
      if (!u) return;
      const m = MODELES.motDePasse({ nom: u.nom, lien: await this.lien(tx, u.id, "mot-de-passe") });
      await this.messagerie.ecrire(tx, { canal: "email", destinataire: adresse, expediteur: "Feedy", modele: "mot-de-passe", ...m });
    });
  }
  /** Choisit un mot de passe avec un lien reçu par e-mail (invitation ou oubli). Le lien ne sert qu'une fois, et les anciennes sessions sont fermées. */
  async choisirMotDePasse(jeton: string, motDePasse: string): Promise<{ email: string }> {
    if (motDePasse.length < 10) throw invalide("mot-de-passe-court", "Choisissez un mot de passe d'au moins 10 caractères.");
    const h = await hacher(motDePasse);
    return this.base.horsCompte(async (tx) => {
      const r = await tx.execute(sql`UPDATE liens SET utilise_le = now() WHERE empreinte = ${empreinte(jeton)} AND utilise_le IS NULL AND expire_le > now() RETURNING utilisateur_id`);
      const l = r.rows[0] as { utilisateur_id: string } | undefined;
      if (!l) throw invalide("lien-invalide", "Ce lien n'est plus valable. Demandez-en un nouveau depuis la page de connexion.");
      const [u] = await tx.update(utilisateurs).set({ motDePasse: h }).where(eq(utilisateurs.id, l.utilisateur_id)).returning({ email: utilisateurs.email });
      await tx.delete(sessions).where(eq(sessions.utilisateurId, l.utilisateur_id));
      await tx.execute(sql`DELETE FROM connexions_ratees WHERE email = ${u!.email}`);
      return { email: u!.email };
    });
  }

  /** Les comptes dans lesquels une personne travaille. */
  async comptesDe(utilisateurId: string): Promise<{ compteId: string; nom: string; membreId: string }[]> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, compte_nom, membre_id FROM comptes_de(${utilisateurId}::uuid)`));
    return (r.rows as { compte_id: string; compte_nom: string; membre_id: string }[]).map((x) => ({ compteId: x.compte_id, nom: x.compte_nom, membreId: x.membre_id }));
  }

  /** Qui agit, dans quel compte, avec quels droits. Refuse si la personne n'est pas (ou plus) dans ce compte. */
  async contexte(utilisateurId: string, compteId: string): Promise<Contexte> {
    return this.base.pourCompte(compteId, async (tx) => {
      const [m] = await tx.select({ id: membres.id, roleId: membres.roleId, roleCle: roles.cle }).from(membres).innerJoin(roles, eq(roles.id, membres.roleId))
        .where(and(eq(membres.utilisateurId, utilisateurId), eq(membres.actif, true)));
      if (!m) throw nonConnecte("Vous n'avez pas accès à ce compte.");
      const droits = m.roleCle === "gerant"
        ? this.registre.droits().map((d) => d.cle)
        : (await tx.select({ droit: roleDroits.droit }).from(roleDroits).where(eq(roleDroits.roleId, m.roleId))).map((d) => d.droit);
      const etabs = await tx.select({ id: membreEtablissements.etablissementId }).from(membreEtablissements).where(eq(membreEtablissements.membreId, m.id));
      return { utilisateurId, compteId, membreId: m.id, roleId: m.roleId, roleCle: m.roleCle, droits: new Set(droits), etablissements: new Set(etabs.map((e) => e.id)) };
    });
  }

  /** Le code personnel : quatre à six chiffres, pour s'identifier vite sur une tablette partagée. */
  async definirCode(ctx: Contexte, code: string): Promise<void> {
    if (!/^\d{4,6}$/.test(code)) throw invalide("code-invalide", "Le code personnel compte 4 à 6 chiffres.");
    const h = await hacher(code);
    await this.base.pourCompte(ctx.compteId, async (tx) => {
      await tx.update(membres).set({ codeHash: h }).where(eq(membres.id, ctx.membreId));
      await noter(tx, ctx, "code-personnel.defini");
    });
  }

  /** Sur une tablette partagée : retrouve qui agit d'après son code. Renvoie son contexte. */
  async parCode(compteId: string, etablissementId: string, code: string): Promise<Contexte> {
    const candidats = await this.base.pourCompte(compteId, (tx) => tx.select({ utilisateurId: membres.utilisateurId, codeHash: membres.codeHash }).from(membres)
      .innerJoin(membreEtablissements, eq(membreEtablissements.membreId, membres.id))
      .where(and(eq(membreEtablissements.etablissementId, etablissementId), eq(membres.actif, true))));
    for (const c of candidats) if (c.codeHash && (await verifier(code, c.codeHash))) return this.contexte(c.utilisateurId, compteId);
    throw nonConnecte("Ce code ne correspond à personne. Réessayez, ou demandez à un responsable.");
  }
}

/** Refuse l'action si le rôle n'a pas le droit (exigence G-41). */
export function exiger(ctx: Contexte, droit: string): void {
  if (!ctx.droits.has(droit)) throw interdit(droit);
}
