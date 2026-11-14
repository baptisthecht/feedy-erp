/** Les rôles, leurs droits et les membres de l'équipe (app Utilisateurs et droits, A50). */
import { randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Base } from "./base/base.js";
import { etablissements, membreEtablissements, membres, roleDroits, roles, utilisateurs } from "./base/schema.js";
import { type Auth, exiger } from "./auth.js";
import { comptes } from "./base/schema.js";
import { MODELES, type Messagerie } from "./messagerie.js";
import type { Contexte } from "./contexte.js";
import { codePg, conflit, introuvable, invalide } from "./erreurs.js";
import type { Evenements } from "./evenements.js";
import { noter } from "./journal.js";
import type { Registre } from "./registre.js";
import { hacher } from "./securite.js";

export class Droits {
  constructor(private readonly base: Base, private readonly registre: Registre, private readonly evenements: Evenements, private readonly auth: Auth, private readonly messagerie: Messagerie) {}

  /** Les rôles du compte, avec leurs droits. Le gérant a tous les droits, toujours. */
  async roles(ctx: Contexte) {
    return this.base.pourCompte(ctx.compteId, async (tx) => {
      const rs = await tx.select().from(roles).orderBy(roles.nom);
      const ds = await tx.select().from(roleDroits);
      const tous = this.registre.droits().map((d) => d.cle);
      return rs.map((r) => ({ id: r.id, cle: r.cle, nom: r.nom, droits: r.cle === "gerant" ? tous : ds.filter((d) => d.roleId === r.id).map((d) => d.droit).sort() }));
    });
  }

  /** Remplace les droits d'un rôle. Les droits se règlent par rôle, pas personne par personne (règle A50-R1). */
  async reglerRole(ctx: Contexte, roleId: string, droits: string[]): Promise<void> {
    exiger(ctx, "utilisateurs.gerer");
    const inconnus = droits.filter((d) => !this.registre.droitExiste(d));
    if (inconnus.length) throw invalide("droit-inconnu", `Ce droit n'existe pas : ${inconnus.join(", ")}.`);
    await this.base.pourCompte(ctx.compteId, async (tx) => {
      const [r] = await tx.select().from(roles).where(eq(roles.id, roleId));
      if (!r) throw introuvable("Ce rôle");
      if (r.cle === "gerant") throw conflit("gerant-intouchable", "Le gérant a toujours tous les droits. Pour limiter quelqu'un, donnez-lui un autre rôle.");
      await tx.delete(roleDroits).where(eq(roleDroits.roleId, roleId));
      const uniques = [...new Set(droits)];
      if (uniques.length) await tx.insert(roleDroits).values(uniques.map((droit) => ({ compteId: ctx.compteId, roleId, droit })));
      await this.evenements.publier(tx, ctx.compteId, "utilisateurs", "utilisateurs.droits.modifies", { donnees: { roleId, droits: uniques } });
      await noter(tx, ctx, "role.droits-modifies", { cible: r.nom, donnees: { droits: uniques } });
    });
  }

  /** Crée un rôle sur mesure. */
  async creerRole(ctx: Contexte, nom: string): Promise<string> {
    exiger(ctx, "utilisateurs.gerer");
    if (!nom.trim()) throw invalide("nom-manquant", "Donnez un nom à ce rôle.");
    try {
      return await this.base.pourCompte(ctx.compteId, async (tx) => {
        const [r] = await tx.insert(roles).values({ compteId: ctx.compteId, nom: nom.trim() }).returning({ id: roles.id });
        await noter(tx, ctx, "role.cree", { cible: nom.trim() });
        return r!.id;
      });
    } catch (e) {
      if (codePg(e) === "23505") throw conflit("nom-pris", "Un rôle porte déjà ce nom. Choisissez-en un autre.");
      throw e;
    }
  }

  /**
   * Ajoute une personne à l'équipe et lui envoie une invitation. Si elle a déjà un compte Feedy (elle travaille ailleurs), on la retrouve par son adresse.
   */
  async ajouterMembre(ctx: Contexte, p: { nom: string; email: string; roleId: string; etablissements: string[] }): Promise<string> {
    exiger(ctx, "utilisateurs.gerer");
    const email = p.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalide("email-invalide", "Cette adresse e-mail n'est pas valide. Vérifiez-la.");
    if (!p.nom.trim()) throw invalide("nom-manquant", "Indiquez le nom de la personne.");
    if (!p.etablissements.length) throw invalide("etablissement-manquant", "Choisissez au moins un établissement.");
    const provisoire = await hacher(randomBytes(24).toString("base64url")); // inutilisable tant que la personne n'a pas choisi le sien
    try {
      return await this.base.pourCompte(ctx.compteId, async (tx) => {
        const [role] = await tx.select().from(roles).where(eq(roles.id, p.roleId));
        if (!role) throw introuvable("Ce rôle");
        const etabs = await tx.select({ id: etablissements.id }).from(etablissements).where(inArray(etablissements.id, p.etablissements));
        if (etabs.length !== new Set(p.etablissements).size) throw introuvable("Un des établissements");
        let [u] = await tx.select({ id: utilisateurs.id }).from(utilisateurs).where(eq(utilisateurs.email, email));
        if (!u) [u] = await tx.insert(utilisateurs).values({ email, nom: p.nom.trim(), motDePasse: provisoire }).returning({ id: utilisateurs.id });
        const [m] = await tx.insert(membres).values({ compteId: ctx.compteId, utilisateurId: u!.id, roleId: p.roleId }).returning({ id: membres.id });
        await tx.insert(membreEtablissements).values(etabs.map((e) => ({ compteId: ctx.compteId, membreId: m!.id, etablissementId: e.id })));
        await this.evenements.publier(tx, ctx.compteId, "utilisateurs", "utilisateurs.membre.ajoute", { donnees: { membreId: m!.id, role: role.nom } });
        await noter(tx, ctx, "membre.ajoute", { cible: email, donnees: { role: role.nom } });
        const [c] = await tx.select({ nom: comptes.nom }).from(comptes).where(eq(comptes.id, ctx.compteId));
        const texte = MODELES.invitation({ nom: p.nom.trim(), restaurant: c!.nom, role: role.nom, lien: await this.auth.lien(tx, u!.id, "invitation") });
        await this.messagerie.ecrire(tx, { canal: "email", destinataire: email, expediteur: "Feedy", modele: "invitation", compteId: ctx.compteId, ...texte });
        return m!.id;
      });
    } catch (e) {
      if (codePg(e) === "23505") throw conflit("deja-membre", "Cette personne fait déjà partie de votre équipe.");
      throw e;
    }
  }

  /** L'équipe : qui a accès, avec quel rôle, si son code personnel est défini, sa dernière connexion, et si son invitation attend encore. */
  async membres(ctx: Contexte) {
    exiger(ctx, "utilisateurs.gerer");
    return this.base.pourCompte(ctx.compteId, async (tx) => {
      const r = await tx.execute(sql`
        SELECT m.id, u.nom, u.email, m.role_id AS "roleId", r.nom AS role, r.cle AS "roleCle", m.actif, (m.code_hash IS NOT NULL) AS "codeDefini",
               (SELECT max(s.cree_le) FROM sessions s WHERE s.utilisateur_id = u.id) AS "derniereConnexion",
               EXISTS (SELECT 1 FROM liens l WHERE l.utilisateur_id = u.id AND l.sorte = 'invitation' AND l.utilise_le IS NULL AND l.expire_le > now()) AS "invitationEnAttente",
               ARRAY(SELECT me.etablissement_id FROM membre_etablissements me WHERE me.membre_id = m.id) AS etablissements
        FROM membres m JOIN utilisateurs u ON u.id = m.utilisateur_id JOIN roles r ON r.id = m.role_id
        WHERE m.actif ORDER BY u.nom`);
      return r.rows;
    });
  }
  /** Change le rôle d'une personne. Il reste toujours au moins un gérant. */
  async changerRole(ctx: Contexte, membreId: string, roleId: string): Promise<void> {
    exiger(ctx, "utilisateurs.gerer");
    await this.base.pourCompte(ctx.compteId, async (tx) => {
      const [m] = await tx.select({ id: membres.id, roleCle: roles.cle }).from(membres).innerJoin(roles, eq(roles.id, membres.roleId)).where(and(eq(membres.id, membreId), eq(membres.actif, true)));
      const [nouveau] = await tx.select().from(roles).where(eq(roles.id, roleId));
      if (!m) throw introuvable("Cette personne");
      if (!nouveau) throw introuvable("Ce rôle");
      if (m.roleCle === "gerant" && nouveau.cle !== "gerant") {
        const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(membres).innerJoin(roles, eq(roles.id, membres.roleId)).where(and(eq(roles.cle, "gerant"), eq(membres.actif, true)));
        if ((n?.n ?? 0) <= 1) throw conflit("dernier-gerant", "C'est le dernier gérant du compte. Nommez d'abord un autre gérant.");
      }
      await tx.update(membres).set({ roleId }).where(eq(membres.id, membreId));
      await noter(tx, ctx, "membre.role-change", { cible: membreId, donnees: { role: nouveau.nom } });
      await this.evenements.publier(tx, ctx.compteId, "utilisateurs", "utilisateurs.droits.modifies", { donnees: { membreId, role: nouveau.nom } });
    });
  }

  /** Coupe l'accès d'une personne. Son historique reste. Il reste toujours au moins un gérant (règle A50-R5). */
  async retirerMembre(ctx: Contexte, membreId: string): Promise<void> {
    exiger(ctx, "utilisateurs.gerer");
    await this.base.pourCompte(ctx.compteId, async (tx) => {
      const [m] = await tx.select({ id: membres.id, roleCle: roles.cle }).from(membres).innerJoin(roles, eq(roles.id, membres.roleId)).where(eq(membres.id, membreId));
      if (!m) throw introuvable("Cette personne");
      if (m.roleCle === "gerant") {
        const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(membres).innerJoin(roles, eq(roles.id, membres.roleId)).where(and(eq(roles.cle, "gerant"), eq(membres.actif, true)));
        if ((n?.n ?? 0) <= 1) throw conflit("dernier-gerant", "C'est le dernier gérant du compte. Nommez d'abord un autre gérant.");
      }
      await tx.update(membres).set({ actif: false, codeHash: null }).where(eq(membres.id, membreId));
      await noter(tx, ctx, "membre.retire", { cible: membreId });
    });
  }
}
