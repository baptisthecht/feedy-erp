import type { Tx } from "./base/base.js";
import { journal } from "./base/schema.js";

/** Note une action sensible : qui, quand, quoi. Le rôle de l'application ne peut ni modifier ni effacer ces lignes (exigence G-42). */
export async function noter(tx: Tx, qui: { compteId: string; membreId?: string | null }, action: string,
                            o: { etablissementId?: string | null; cible?: string; donnees?: Record<string, unknown> } = {}): Promise<void> {
  await tx.insert(journal).values({ compteId: qui.compteId, membreId: qui.membreId ?? null, action, etablissementId: o.etablissementId ?? null, cible: o.cible ?? null, donnees: o.donnees ?? {} });
}
