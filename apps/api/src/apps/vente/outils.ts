/** Ce que les trois apps de la vente hors de la table ont en commun. */
import { randomBytes } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../../socle/base/base.js";
import { conflit } from "../../socle/erreurs.js";
import { additionDe, commandeOuverte } from "../salle/outils.js";
import { commandes, lignes } from "../salle/schema.js";
import { venteReglages } from "./schema.js";
import type { Moment } from "./vue.js";

export const APPS = {
  enLigne: { cle: "commande-en-ligne", nom: "La Commande en ligne" }, prete: { cle: "ecran-commande-prete", nom: "L'Écran commande prête" }, passe: { cle: "ecran-du-passe", nom: "L'Écran du passe" },
};
export const jeton = (octets: number) => randomBytes(octets).toString("base64url");

/** Les réglages de la vente de l'établissement. La première fois, on crée son lien de commande et le jeton de son écran. */
export async function reglagesDe(tx: Tx, compteId: string, etablissementId: string, o: { verrou?: boolean } = {}) {
  await tx.insert(venteReglages).values({ compteId, etablissementId, lienCommande: jeton(8), jetonEcran: jeton(16) }).onConflictDoNothing();
  const q = tx.select().from(venteReglages).where(eq(venteReglages.etablissementId, etablissementId));
  const [r] = o.verrou ? await q.for("update") : await q;
  return r!;
}
/** Le moment en cours dans le fuseau de l'établissement. */
export async function moment(tx: Tx, etablissementId: string): Promise<Moment> {
  const x = await tx.execute(sql`SELECT (now() AT TIME ZONE fuseau)::date::text AS date, extract(isodow FROM now() AT TIME ZONE fuseau)::int AS jour, to_char(now() AT TIME ZONE fuseau, 'HH24:MI') AS heure FROM etablissements WHERE id = ${etablissementId}::uuid`);
  return x.rows[0] as unknown as Moment;
}
/**
 * Remet une commande à emporter, en livraison ou au comptoir : le client l'a retirée, ou elle est partie. Ses plats sont servis et la commande se ferme :
 * elle quitte l'écran cuisine et l'écran « commande prête » (A17-F5). On refuse tant qu'il reste à payer.
 */
export async function remettreDans(tx: Tx, etablissementId: string, commandeId: string) {
  const c = await commandeOuverte(tx, etablissementId, commandeId);
  if (c.canal === "table") throw conflit("commande-a-table", "Cette commande est servie à table. Pour la terminer, libérez la table depuis le plan de salle.");
  const { lignes: ls, addition } = await additionDe(tx, c.id);
  if (!ls.some((l) => ["envoyee", "en-preparation", "prete", "servie"].includes(l.etat))) throw conflit("pas-en-cuisine", "Cette commande n'est pas encore partie en cuisine. Elle ne peut pas être remise.");
  if (addition.reste > 0) throw conflit("reste-a-payer", "Il reste un montant à payer sur cette commande. Encaissez-le avant de la remettre.", { reste: addition.reste });
  const maintenant = new Date();
  await tx.update(lignes).set({ etat: "servie", servieLe: maintenant }).where(and(eq(lignes.commandeId, c.id), inArray(lignes.etat, ["envoyee", "en-preparation", "prete"])));
  await tx.update(commandes).set({ remiseLe: maintenant, fermeeLe: maintenant }).where(eq(commandes.id, c.id));
  return { ...c, remiseLe: maintenant, fermeeLe: maintenant };
}
