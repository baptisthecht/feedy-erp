/** Ce que les cinq apps de la famille Équipe ont en commun : la fiche de la personne qui agit, les réglages, prévenir quelqu'un. */
import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "../../socle/base/base.js";
import { comptes, etablissements, membres, utilisateurs } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable } from "../../socle/erreurs.js";
import type { Messagerie } from "../../socle/messagerie.js";
import type { ReglePourboires } from "./equipe.calcul.js";
import { fiches, reglagesEquipe } from "./schema.js";

export { dans } from "../salle/outils.js";
export const APPS = {
  equipe: { cle: "equipe", nom: "L'Équipe" }, planning: { cle: "planning", nom: "Le Planning" }, pointage: { cle: "pointage", nom: "Le Pointage" },
  taches: { cle: "taches", nom: "Tâches et consignes" }, annonces: { cle: "annonces", nom: "Les Annonces" },
};
export type Fiche = typeof fiches.$inferSelect;

export async function etablissement(tx: Tx, id: string) {
  const [e] = await tx.select().from(etablissements).where(eq(etablissements.id, id));
  if (!e) throw introuvable("Cet établissement");
  return e;
}
/** Le nom de la personne qui agit. */
export async function nomDe(tx: Tx, ctx: Contexte): Promise<string> {
  const [u] = await tx.select({ nom: utilisateurs.nom }).from(utilisateurs).where(eq(utilisateurs.id, ctx.utilisateurId));
  return u?.nom ?? "Quelqu'un";
}
/** Chaque membre de l'établissement a sa fiche : on crée celles qui manquent. La fiche complète le membre, elle ne le remplace pas. */
export async function completerFiches(tx: Tx, compteId: string, etablissementId: string): Promise<void> {
  await tx.execute(sql`INSERT INTO equipe_fiches (compte_id, etablissement_id, membre_id, nom)
    SELECT m.compte_id, me.etablissement_id, m.id, u.nom FROM membres m JOIN membre_etablissements me ON me.membre_id = m.id JOIN utilisateurs u ON u.id = m.utilisateur_id
    WHERE me.etablissement_id = ${etablissementId}::uuid AND m.compte_id = ${compteId}::uuid AND m.actif ON CONFLICT (etablissement_id, membre_id) DO NOTHING`);
}
/** La fiche de la personne qui agit, dans cet établissement. Créée si elle n'existe pas encore. */
export async function maFiche(tx: Tx, ctx: Contexte, etablissementId: string): Promise<Fiche> {
  let [f] = await tx.select().from(fiches).where(and(eq(fiches.etablissementId, etablissementId), eq(fiches.membreId, ctx.membreId)));
  if (!f) [f] = await tx.insert(fiches).values({ compteId: ctx.compteId, etablissementId, membreId: ctx.membreId, nom: await nomDe(tx, ctx) }).returning();
  return f!;
}
export async function ficheDe(tx: Tx, etablissementId: string, ficheId: string): Promise<Fiche> {
  const [f] = await tx.select().from(fiches).where(and(eq(fiches.id, ficheId), eq(fiches.etablissementId, etablissementId)));
  if (!f) throw introuvable("Cette personne");
  return f;
}
/** Les noms de toutes les fiches de l'établissement, par identifiant. */
export async function nomsDesFiches(tx: Tx, etablissementId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await tx.select({ id: fiches.id, nom: fiches.nom }).from(fiches).where(eq(fiches.etablissementId, etablissementId))).map((f) => [f.id, f.nom]));
}

// ---------- Les réglages
export interface Reglages {
  pourboires: { regle: ReglePourboires; poids: Record<string, number> };
  /** Combien de jours avant la fin d'un contrat ou d'une période d'essai on prévient. */
  alerteContratJours: number;
  planning: { postes: string[]; partVisee: number | null };
  pointage: { toleranceRetard: number; arrondi: number; telephone: boolean; lieu: { lat: number; lon: number; rayon: number } | null };
  annonces: { obligatoires: boolean };
}
const DEFAUT: Reglages = {
  pourboires: { regle: "egal", poids: {} }, alerteContratJours: 30, planning: { postes: ["Salle", "Cuisine", "Bar", "Plonge"], partVisee: null },
  pointage: { toleranceRetard: 5, arrondi: 0, telephone: false, lieu: null }, annonces: { obligatoires: true },
};
export async function reglagesDe(tx: Tx, etablissementId: string): Promise<Reglages> {
  const [r] = await tx.select().from(reglagesEquipe).where(eq(reglagesEquipe.etablissementId, etablissementId));
  const x = (r?.reglages ?? {}) as Partial<Reglages>;
  return { pourboires: { ...DEFAUT.pourboires, ...x.pourboires }, alerteContratJours: x.alerteContratJours ?? DEFAUT.alerteContratJours, planning: { ...DEFAUT.planning, ...x.planning },
    pointage: { ...DEFAUT.pointage, ...x.pointage }, annonces: { ...DEFAUT.annonces, ...x.annonces } };
}
export async function regler(tx: Tx, compteId: string, etablissementId: string, changement: Partial<Reglages>): Promise<Reglages> {
  const r = { ...(await reglagesDe(tx, etablissementId)), ...changement };
  await tx.insert(reglagesEquipe).values({ compteId, etablissementId, reglages: r as unknown as Record<string, unknown> }).onConflictDoUpdate({ target: reglagesEquipe.etablissementId, set: { reglages: r as unknown as Record<string, unknown> } });
  return r;
}

// ---------- Prévenir quelqu'un
/** L'adresse où écrire à une personne : celle de son compte, sinon celle de sa fiche. Rien si elle n'en a pas. */
export async function adresseDe(tx: Tx, f: Pick<Fiche, "membreId" | "email">): Promise<string | null> {
  if (f.membreId) {
    const [u] = await tx.select({ email: utilisateurs.email }).from(membres).innerJoin(utilisateurs, eq(utilisateurs.id, membres.utilisateurId)).where(eq(membres.id, f.membreId));
    if (u) return u.email;
  }
  return f.email?.trim() || null;
}
/** Écrit un message à une personne de l'équipe, dans la même transaction que le changement. Rend faux si on n'a pas d'adresse. */
export async function prevenir(tx: Tx, messagerie: Messagerie, compteId: string, f: Pick<Fiche, "membreId" | "email" | "nom">, m: { modele: string; sujet: string; corps: string }): Promise<boolean> {
  const adresse = await adresseDe(tx, f);
  if (!adresse) return false;
  const [c] = await tx.select({ nom: comptes.nom }).from(comptes).where(eq(comptes.id, compteId));
  await messagerie.ecrire(tx, { canal: "email", destinataire: adresse, expediteur: c?.nom ?? "Feedy", modele: m.modele, compteId, sujet: m.sujet, corps: `Bonjour ${f.nom},\n\n${m.corps}` });
  return true;
}
/** Les adresses des personnes de l'établissement qui ont un droit (le gérant les a tous). */
export async function adressesDesResponsables(tx: Tx, etablissementId: string, droit: string): Promise<{ email: string; nom: string }[]> {
  const r = await tx.execute(sql`SELECT u.email, u.nom FROM membres m JOIN membre_etablissements me ON me.membre_id = m.id JOIN utilisateurs u ON u.id = m.utilisateur_id JOIN roles r ON r.id = m.role_id
    WHERE me.etablissement_id = ${etablissementId}::uuid AND m.actif AND (r.cle = 'gerant' OR EXISTS (SELECT 1 FROM role_droits d WHERE d.role_id = r.id AND d.droit = ${droit})) ORDER BY u.nom`);
  return r.rows as { email: string; nom: string }[];
}
