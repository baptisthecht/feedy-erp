/** Ce que les services de la salle ont en commun. */
import { and, eq, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import { exiger } from "../../socle/auth.js";
import type { Base, Tx } from "../../socle/base/base.js";
import { etablissements } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable } from "../../socle/erreurs.js";
import { calculerAddition } from "./calcul.js";
import { commandes, lignes, paiements, remises, tables } from "./schema.js";

/** Ouvre une transaction dans l'établissement, après avoir vérifié l'accès, le droit et que l'app est active. */
export async function dans<T>(base: Base, ctx: Contexte, etablissementId: string, app: { cle: string; nom: string }, droit: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (droit) exiger(ctx, droit);
  if (!ctx.etablissements.has(etablissementId)) throw introuvable("Cet établissement");
  return base.pourCompte(ctx.compteId, async (tx) => {
    await exigerAppActive(tx, etablissementId, app.cle, app.nom);
    return fn(tx);
  });
}
export const APPS = {
  plan: { cle: "plan-de-salle", nom: "Le Plan de salle" }, commande: { cle: "prise-de-commande", nom: "La Prise de commande" }, cuisine: { cle: "ecran-cuisine", nom: "L'Écran cuisine" },
  addition: { cle: "addition", nom: "L'Addition" }, service: { cle: "service", nom: "Le Service" },
};

export async function etablissement(tx: Tx, id: string) {
  const [e] = await tx.select().from(etablissements).where(eq(etablissements.id, id));
  if (!e) throw introuvable("Cet établissement");
  return e;
}
/** Une commande ouverte de l'établissement. On verrouille la ligne : deux personnes qui agissent sur la même table passent l'une après l'autre (exigence G-23). */
export async function commandeOuverte(tx: Tx, etablissementId: string, commandeId: string, o: { fermeeAcceptee?: boolean } = {}) {
  const [c] = await tx.select().from(commandes).where(and(eq(commandes.id, commandeId), eq(commandes.etablissementId, etablissementId))).for("update");
  if (!c || (c.fermeeLe && !o.fermeeAcceptee)) throw introuvable("Cette commande");
  return c;
}
/** Le numéro du jour de la prochaine commande, dans le fuseau de l'établissement. */
export async function prochainNumero(tx: Tx, etablissementId: string): Promise<number> {
  const r = await tx.execute(sql`SELECT coalesce(max(c.numero), 0) + 1 AS n FROM commandes c JOIN etablissements e ON e.id = c.etablissement_id
    WHERE c.etablissement_id = ${etablissementId}::uuid AND (c.ouverte_le AT TIME ZONE e.fuseau)::date = (now() AT TIME ZONE e.fuseau)::date`);
  return Number((r.rows[0] as { n: number }).n);
}
export async function additionDe(tx: Tx, commandeId: string) {
  const [ls, rs, ps] = [await tx.select().from(lignes).where(eq(lignes.commandeId, commandeId)).orderBy(lignes.creeLe), await tx.select().from(remises).where(eq(remises.commandeId, commandeId)).orderBy(remises.creeLe),
    await tx.select().from(paiements).where(eq(paiements.commandeId, commandeId)).orderBy(paiements.creeLe)];
  return { lignes: ls, remises: rs, paiements: ps, addition: calculerAddition({ lignes: ls, remises: rs, paiements: ps }) };
}
export async function tableDe(tx: Tx, etablissementId: string, tableId: string) {
  const [t] = await tx.select().from(tables).where(and(eq(tables.id, tableId), eq(tables.etablissementId, etablissementId), isNull(tables.supprimeLe)));
  if (!t) throw introuvable("Cette table");
  return t;
}
