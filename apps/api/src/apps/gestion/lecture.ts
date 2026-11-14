/** Ce que les quatre apps lisent dans la base : les commandes d'une période, les noms de l'équipe, les actions du journal. Aucune règle ici. */
import type { Horaires } from "@feedy/core";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "../../socle/base/base.js";
import { membres, utilisateurs } from "../../socle/base/schema.js";
import { invalide } from "../../socle/erreurs.js";
import { commandes, lignes, paiements, remises, tables, zones } from "../salle/schema.js";
import { type CommandeLue, estAbsorbee, type Reperes } from "./chiffres.calcul.js";
import type { ActionLue } from "./controle.calcul.js";
import { momentLocal, type Periode, verifierPeriode } from "./periode.js";

export const APPS = {
  chiffres: { cle: "chiffres", nom: "Chiffres" }, controle: { cle: "controle", nom: "Le Contrôle" },
  analyse: { cle: "analyse-de-la-carte", nom: "L'Analyse de la carte" }, brief: { cle: "brief-du-jour", nom: "Le Brief du jour" },
};
export interface Etablissement { id: string; compteId: string; nom: string; pays: string; fuseau: string; monnaie: string; reglages: Record<string, unknown> }

/** La période demandée, ou aujourd'hui. Une période mal écrite est refusée en disant comment l'écrire. */
export function lirePeriode(q: { du?: string; au?: string }, fuseau: string, maintenant = new Date()): Periode {
  const aujourdhui = momentLocal(maintenant, fuseau).date, p = { du: q.du ?? q.au ?? aujourdhui, au: q.au ?? q.du ?? aujourdhui };
  const souci = verifierPeriode(p);
  if (souci) throw invalide("periode-invalide", souci);
  return p;
}
/** Les repères du restaurant pour ranger une commande dans un jour et un service : son fuseau, ses horaires, sa coupure midi-soir. */
export function reperes(e: Etablissement, maintenant = new Date()): Reperes {
  const coupure = (e.reglages.chiffres as { coupure?: unknown } | undefined)?.coupure;
  return { fuseau: e.fuseau, horaires: e.reglages.horaires as Horaires | undefined, coupure: typeof coupure === "string" && /^\d\d:\d\d$/.test(coupure) ? coupure : undefined, maintenant };
}

/** Les commandes ouvertes pendant la période, comptée en jours du restaurant (son fuseau), avec leurs lignes, leurs remises et leurs paiements. */
export async function chargerCommandes(tx: Tx, e: Etablissement, p: Periode): Promise<CommandeLue[]> {
  const bornes = sql`ouverte_le >= (${p.du}::date)::timestamp AT TIME ZONE ${e.fuseau} AND ouverte_le < ((${p.au}::date + 1)::timestamp AT TIME ZONE ${e.fuseau})`;
  return assembler(tx, sql`etablissement_id = ${e.id}::uuid AND ${bornes}`);
}
/** Les commandes encore ouvertes : les tables occupées en ce moment. */
export async function chargerOuvertes(tx: Tx, e: Etablissement): Promise<CommandeLue[]> {
  return assembler(tx, sql`etablissement_id = ${e.id}::uuid AND fermee_le IS NULL`);
}
async function assembler(tx: Tx, ou: ReturnType<typeof sql>): Promise<CommandeLue[]> {
  const cs = await tx.select({ c: { id: commandes.id, numero: commandes.numero, canal: commandes.canal, serveurId: commandes.serveurId, couverts: commandes.couverts, ouverteLe: commandes.ouverteLe, fermeeLe: commandes.fermeeLe }, table: tables.nom, zone: zones.nom }).from(commandes).leftJoin(tables, eq(tables.id, commandes.tableId)).leftJoin(zones, eq(zones.id, tables.zoneId))
    .where(sql`${commandes.id} IN (SELECT id FROM commandes WHERE ${ou})`).orderBy(commandes.ouverteLe, commandes.numero);
  if (!cs.length) return [];
  const dedans = (colonne: unknown) => sql`${colonne} IN (SELECT id FROM commandes WHERE ${ou})`;
  const ls = await tx.select().from(lignes).where(dedans(lignes.commandeId)).orderBy(lignes.creeLe), rs = await tx.select().from(remises).where(dedans(remises.commandeId)).orderBy(remises.creeLe),
    ps = await tx.select().from(paiements).where(dedans(paiements.commandeId)).orderBy(paiements.creeLe);
  const par = <T extends { commandeId: string }>(l: T[]) => { const m = new Map<string, T[]>(); for (const x of l) m.set(x.commandeId, [...(m.get(x.commandeId) ?? []), x]); return m; };
  const lignesDe = par(ls), remisesDe = par(rs), paiementsDe = par(ps);
  // « table » vaut le nom de la table tant que la commande en a une : une commande absorbée par un regroupement n'en a plus
  return cs.map(({ c, table, zone }) => ({
    id: c.id, numero: c.numero, canal: c.canal, table, zone, serveurId: c.serveurId, couverts: c.couverts, ouverteLe: c.ouverteLe, fermeeLe: c.fermeeLe,
    lignes: lignesDe.get(c.id) ?? [], remises: remisesDe.get(c.id) ?? [], paiements: paiementsDe.get(c.id) ?? [],
  })).filter((c) => !estAbsorbee(c));
}

/** Le nom de chaque membre de l'équipe, anciens compris : un chiffre passé garde le nom de celui qui l'a fait. */
export async function nomsEquipe(tx: Tx): Promise<Record<string, string>> {
  const ms = await tx.select({ id: membres.id, nom: utilisateurs.nom }).from(membres).innerJoin(utilisateurs, eq(utilisateurs.id, membres.utilisateurId));
  return Object.fromEntries(ms.map((m) => [m.id, m.nom]));
}
/** Le nombre de places de la salle, pour le taux de remplissage. */
export async function placesDe(tx: Tx, e: string): Promise<number> {
  const [x] = await tx.select({ n: sql<number>`coalesce(sum(${tables.places}), 0)::int` }).from(tables).where(and(eq(tables.etablissementId, e), isNull(tables.supprimeLe)));
  return x?.n ?? 0;
}

/** Les actions sensibles notées au journal sur les additions de la période : annulations, remises, offerts, remboursements. Le journal ne se modifie jamais : on ne fait que le lire. */
export async function chargerActions(tx: Tx, e: Etablissement, p: Periode): Promise<ActionLue[]> {
  const r = await tx.execute(sql`
    SELECT j.id, j.membre_id, j.action, j.cible, j.donnees, j.cree_le, c.id AS commande_id
    FROM journal j JOIN commandes c ON c.id::text = coalesce(j.donnees->>'commandeId', j.cible)
    WHERE j.etablissement_id = ${e.id}::uuid AND j.action IN ('commande.ligne.annulee', 'addition.remise', 'addition.offert', 'addition.remboursement') AND c.etablissement_id = ${e.id}::uuid
      AND c.ouverte_le >= (${p.du}::date)::timestamp AT TIME ZONE ${e.fuseau} AND c.ouverte_le < ((${p.au}::date + 1)::timestamp AT TIME ZONE ${e.fuseau})
    ORDER BY j.id`);
  return (r.rows as { id: string; membre_id: string | null; action: string; cible: string | null; donnees: Record<string, unknown>; cree_le: Date; commande_id: string }[])
    .map((x) => ({ id: Number(x.id), membreId: x.membre_id, action: x.action, cible: x.cible, donnees: x.donnees ?? {}, le: new Date(x.cree_le), commandeId: x.commande_id }));
}
