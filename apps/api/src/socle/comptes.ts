/** Les comptes et leurs établissements (app Établissements, A49). */
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { DROITS_PAR_DEFAUT } from "../apps/manifestes.js";
import type { Base, Tx } from "./base/base.js";
import { appsActives, comptes, etablissements, membreEtablissements, membres, roleDroits, roles, utilisateurs } from "./base/schema.js";
import type { Contexte } from "./contexte.js";
import { codePg, conflit, interdit, introuvable, invalide } from "./erreurs.js";
import type { Evenements } from "./evenements.js";
import { noter } from "./journal.js";
import type { Registre } from "./registre.js";
import { hacher } from "./securite.js";
import { verifierHoraires, SOCLE } from "@feedy/core";

/** Ce que le pays fixe d'office. Seuls les pays qui ont un pack sont acceptés (Belgique d'abord, France ensuite). */
export const PAYS: Record<string, { nom: string; fuseau: string; monnaie: string; langue: string }> = {
  BE: { nom: "Belgique", fuseau: "Europe/Brussels", monnaie: "EUR", langue: "fr" },
  FR: { nom: "France", fuseau: "Europe/Paris", monnaie: "EUR", langue: "fr" },
};
export const TEINTES = ["givre", "rose", "sauge", "lilas", "beurre", "peche", "lagon", "sable", "olive", "ambre", "brique", "sapin"];
const ROLES: [string, string][] = [["gerant", "Gérant"], ["responsable", "Responsable de salle"], ["serveur", "Serveur"], ["cuisine", "Cuisine"], ["comptable", "Comptable"]];

export interface Inscription {
  compte: string;
  etablissement: { nom: string; pays: string };
  gerant: { nom: string; email: string; motDePasse: string };
}

export class Comptes {
  constructor(private readonly base: Base, private readonly registre: Registre, private readonly evenements: Evenements) {}

  /** Crée un compte, son premier établissement, ses cinq rôles et son gérant. Tout ou rien. */
  async inscrire(i: Inscription): Promise<{ compteId: string; etablissementId: string; utilisateurId: string; membreId: string }> {
    const nom = i.compte.trim(), email = i.gerant.email.trim().toLowerCase();
    if (!nom) throw invalide("nom-manquant", "Donnez un nom à votre compte.", { champ: "compte" });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalide("email-invalide", "Cette adresse e-mail n'est pas valide. Vérifiez-la.", { champ: "gerant.email" });
    if (i.gerant.motDePasse.length < 10) throw invalide("mot-de-passe-court", "Choisissez un mot de passe d'au moins 10 caractères.", { champ: "gerant.motDePasse" });
    if (!i.gerant.nom.trim()) throw invalide("nom-manquant", "Indiquez votre nom.", { champ: "gerant.nom" });
    const motDePasse = await hacher(i.gerant.motDePasse);
    const compteId = randomUUID();
    try {
      return await this.base.pourCompte(compteId, async (tx) => {
        const [u] = await tx.insert(utilisateurs).values({ email, nom: i.gerant.nom.trim(), motDePasse }).returning({ id: utilisateurs.id });
        await tx.insert(comptes).values({ id: compteId, nom });
        const crees = await tx.insert(roles).values(ROLES.map(([cle, n]) => ({ compteId, cle, nom: n }))).returning();
        const droits = crees.flatMap((r) => (DROITS_PAR_DEFAUT[r.cle as keyof typeof DROITS_PAR_DEFAUT] ?? []).map((droit) => ({ compteId, roleId: r.id, droit })));
        if (droits.length) await tx.insert(roleDroits).values(droits);
        const gerant = crees.find((r) => r.cle === "gerant")!;
        const [m] = await tx.insert(membres).values({ compteId, utilisateurId: u!.id, roleId: gerant.id }).returning({ id: membres.id });
        const etablissementId = await this.ajouterEtablissement(tx, compteId, m!.id, i.etablissement);
        await this.evenements.publier(tx, compteId, "etablissements", "etablissements.compte.cree", { etablissementId, donnees: { nom } });
        await noter(tx, { compteId, membreId: m!.id }, "compte.cree", { etablissementId, donnees: { nom } });
        return { compteId, etablissementId, utilisateurId: u!.id, membreId: m!.id };
      });
    } catch (e) {
      if (codePg(e) === "23505") throw conflit("email-pris", "Cette adresse e-mail a déjà un compte. Connectez-vous, ou utilisez une autre adresse.", { champ: "gerant.email" });
      throw e;
    }
  }

  /** Ajoute un établissement au compte. Les apps du socle y sont actives d'office. */
  async creerEtablissement(ctx: Contexte, e: { nom: string; pays: string }): Promise<string> {
    if (ctx.roleCle !== "gerant") throw interdit("etablissements.modifier");
    return this.base.pourCompte(ctx.compteId, async (tx) => {
      const id = await this.ajouterEtablissement(tx, ctx.compteId, ctx.membreId, e);
      await noter(tx, ctx, "etablissement.cree", { etablissementId: id, donnees: { nom: e.nom } });
      return id;
    });
  }

  private async ajouterEtablissement(tx: Tx, compteId: string, membreId: string, e: { nom: string; pays: string }): Promise<string> {
    const pays = PAYS[e.pays.toUpperCase()];
    if (!pays) throw invalide("pays-indisponible", `Feedy n'est pas encore disponible dans ce pays. Pays ouverts : ${Object.values(PAYS).map((p) => p.nom).join(", ")}.`);
    if (!e.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à l'établissement.", { champ: "etablissement.nom" });
    const [x] = await tx.insert(etablissements).values({ compteId, nom: e.nom.trim(), pays: e.pays.toUpperCase(), fuseau: pays.fuseau, monnaie: pays.monnaie, langue: pays.langue }).returning({ id: etablissements.id });
    await tx.insert(membreEtablissements).values({ compteId, membreId, etablissementId: x!.id });
    // le socle (« Feedy Salle ») est compris dans tout abonnement : il est en marche dès la création de l'établissement
    await tx.insert(appsActives).values(this.registre.toutes().filter((m) => m.toujoursActive || SOCLE.modules.includes(m.cle)).map((m) => ({ compteId, etablissementId: x!.id, app: m.cle })));
    return x!.id;
  }

  /** Les établissements que la personne peut voir. */
  async etablissements(ctx: Contexte) {
    if (!ctx.etablissements.size) return [];
    return this.base.pourCompte(ctx.compteId, (tx) => tx.select().from(etablissements).where(inArray(etablissements.id, [...ctx.etablissements])).orderBy(etablissements.nom));
  }

  /** Modifie les réglages d'un établissement. Le pays ne se change pas ici (règle A49-R1). */
  async regler(ctx: Contexte, etablissementId: string, r: { nom?: string; teinteClients?: string; teinteEquipe?: string; logo?: string | null; reglages?: Record<string, unknown>; adresse?: string; codePostal?: string; ville?: string; telephone?: string; email?: string; numeroEntreprise?: string }) {
    if (!ctx.droits.has("etablissements.modifier")) throw interdit("etablissements.modifier");
    if (!ctx.etablissements.has(etablissementId)) throw introuvable("Cet établissement");
    for (const t of [r.teinteClients, r.teinteEquipe]) if (t !== undefined && !TEINTES.includes(t)) throw invalide("teinte-inconnue", `Cette teinte n'existe pas. Teintes proposées : ${TEINTES.join(", ")}.`);
    if (r.nom !== undefined && !r.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à l'établissement.");
    // le logo est un fichier déposé chez Feedy, jamais une adresse extérieure
    if (r.logo && !/^\/(fichiers|photos)\/[\w.-]+$/.test(r.logo)) throw invalide("logo-invalide", "Ce logo ne peut pas être utilisé. Déposez une image depuis les réglages de l'établissement.");
    // les horaires et les fermetures se rangent dans les réglages : { horaires: { "2": [["12:00","14:30"]] }, fermetures: [{ du, au, raison }] }
    const souci = r.reglages ? verifierHoraires(r.reglages.horaires, r.reglages.fermetures) : null;
    if (souci) throw invalide("horaires-invalides", souci);
    return this.base.pourCompte(ctx.compteId, async (tx) => {
      const [avant] = await tx.select().from(etablissements).where(eq(etablissements.id, etablissementId));
      if (!avant) throw introuvable("Cet établissement");
      const [apres] = await tx.update(etablissements).set({
        ...(r.nom !== undefined && { nom: r.nom.trim() }), ...(r.teinteClients && { teinteClients: r.teinteClients }), ...(r.teinteEquipe && { teinteEquipe: r.teinteEquipe }), ...(r.logo !== undefined && { logo: r.logo || null }),
        ...(r.reglages && { reglages: { ...avant.reglages, ...r.reglages } }),
        ...(r.adresse !== undefined && { adresse: r.adresse.trim() }), ...(r.codePostal !== undefined && { codePostal: r.codePostal.trim() }), ...(r.ville !== undefined && { ville: r.ville.trim() }),
        ...(r.telephone !== undefined && { telephone: r.telephone.trim() }), ...(r.email !== undefined && { email: r.email.trim() }), ...(r.numeroEntreprise !== undefined && { numeroEntreprise: r.numeroEntreprise.trim() }),
      }).where(eq(etablissements.id, etablissementId)).returning();
      await noter(tx, ctx, "etablissement.regle", { etablissementId, donnees: r as Record<string, unknown> });
      return apres!;
    });
  }
}
