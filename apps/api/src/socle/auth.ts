/** La connexion : mot de passe, session, code personnel (app Utilisateurs et droits, A50). */
import { and, eq, gt, sql } from "drizzle-orm";
import type { Base } from "./base/base.js";
import { membreEtablissements, membres, roleDroits, roles, sessions, utilisateurs } from "./base/schema.js";
import type { Contexte } from "./contexte.js";
import { interdit, invalide, nonConnecte } from "./erreurs.js";
import { noter } from "./journal.js";
import type { Registre } from "./registre.js";
import { empreinte, hacher, nouveauJeton, verifier } from "./securite.js";

const DUREE_SESSION_MS = 30 * 24 * 3600 * 1000;
// Un hachage pour rien, vérifié quand l'adresse est inconnue : la réponse prend le même temps, qu'un compte existe ou non.
const LEURRE = hacher("leurre");

export class Auth {
  constructor(private readonly base: Base, private readonly registre: Registre) {}

  /** Vérifie l'adresse et le mot de passe, ouvre une session. Le message est le même que l'adresse existe ou non. */
  async connecter(email: string, motDePasse: string): Promise<{ jeton: string; utilisateurId: string; nom: string }> {
    const refus = () => nonConnecte("L'adresse e-mail ou le mot de passe ne correspond pas. Vérifiez-les, ou demandez un nouveau mot de passe.");
    const [u] = await this.base.horsCompte((tx) => tx.select().from(utilisateurs).where(eq(utilisateurs.email, email.trim().toLowerCase())));
    if (!(await verifier(motDePasse, u?.motDePasse ?? (await LEURRE))) || !u) throw refus();
    const { jeton, empreinte: e } = nouveauJeton();
    await this.base.horsCompte((tx) => tx.insert(sessions).values({ utilisateurId: u.id, jetonHash: e, expireLe: new Date(Date.now() + DUREE_SESSION_MS) }));
    return { jeton, utilisateurId: u.id, nom: u.nom };
  }

  async deconnecter(jeton: string): Promise<void> {
    await this.base.horsCompte((tx) => tx.delete(sessions).where(eq(sessions.jetonHash, empreinte(jeton))));
  }

  /** La personne à qui appartient un jeton de session valide. */
  async parJeton(jeton: string): Promise<{ utilisateurId: string; nom: string; email: string }> {
    const [s] = await this.base.horsCompte((tx) => tx.select({ utilisateurId: utilisateurs.id, nom: utilisateurs.nom, email: utilisateurs.email }).from(sessions)
      .innerJoin(utilisateurs, eq(utilisateurs.id, sessions.utilisateurId)).where(and(eq(sessions.jetonHash, empreinte(jeton)), gt(sessions.expireLe, new Date()))));
    if (!s) throw nonConnecte("Votre session a expiré. Connectez-vous à nouveau.");
    return s;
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
