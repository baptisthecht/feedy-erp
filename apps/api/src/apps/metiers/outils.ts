/** Ce que les quatre apps de métier ont en commun. */
import { eq } from "drizzle-orm";
import type { Tx } from "../../socle/base/base.js";
import { reglages } from "./schema.js";

export const APPS = {
  livraison: { cle: "livraison", nom: "La Livraison" }, borne: { cle: "borne", nom: "La Borne de commande" }, hotels: { cle: "hotels", nom: "Les Hôtels" }, site: { cle: "site", nom: "Le Site du restaurant" },
};
/** Les réglages des apps de métier de l'établissement, créés à la première lecture. */
export async function reglagesDe(tx: Tx, compteId: string, etablissementId: string) {
  await tx.insert(reglages).values({ compteId, etablissementId }).onConflictDoNothing();
  const [r] = await tx.select().from(reglages).where(eq(reglages.etablissementId, etablissementId));
  return r!;
}
/** Un entier tel que le réglage le donne, sinon la valeur par défaut. */
export const entier = (v: unknown, defaut: number, min: number, max: number): number => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : defaut);
