/**
 * Le bus d'événements (socle S-04). Une app publie dans la même transaction que son changement :
 * si le changement échoue, l'événement n'existe pas. Les autres apps le reçoivent ensuite, une seule fois.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Base, Tx } from "./base/base.js";
import { appsActives, evenements } from "./base/schema.js";
import type { Registre } from "./registre.js";

export interface Evenement {
  id: number;
  compteId: string;
  etablissementId: string | null;
  type: string;
  donnees: Record<string, unknown>;
  creeLe: Date;
}
export type Ecouteur = (tx: Tx, e: Evenement) => Promise<void>;

export class Evenements {
  private readonly ecouteurs = new Map<string, { app: string; fn: Ecouteur }[]>();

  constructor(private readonly base: Base, private readonly registre: Registre) {}

  /** Publie un événement. L'app doit l'avoir déclaré dans son manifeste. */
  async publier(tx: Tx, compteId: string, app: string, type: string, o: { etablissementId?: string | null; donnees?: Record<string, unknown> } = {}): Promise<void> {
    if (!this.registre.publie(app, type)) throw new Error(`L'app « ${app} » n'a pas déclaré l'événement « ${type} » dans son manifeste.`);
    await tx.insert(evenements).values({ compteId, type, etablissementId: o.etablissementId ?? null, donnees: o.donnees ?? {} });
  }

  /** Branche une app sur un événement. Elle doit l'avoir déclaré dans son manifeste. */
  ecouter(app: string, type: string, fn: Ecouteur): void {
    if (!this.registre.ecoute(app, type)) throw new Error(`L'app « ${app} » n'a pas déclaré qu'elle écoute « ${type} » dans son manifeste.`);
    this.ecouteurs.set(type, [...(this.ecouteurs.get(type) ?? []), { app, fn }]);
  }

  /**
   * Distribue les événements en attente. Chaque événement est traité dans une transaction, dans son compte :
   * si un écouteur échoue, rien n'est gardé, et l'événement sera réessayé (cinq fois au plus).
   * Une app coupée dans l'établissement ne reçoit rien.
   */
  async traiter(limite = 200): Promise<{ traites: number; echecs: number }> {
    const attente = await this.base.horsCompte(async (tx) =>
      (await tx.execute(sql`SELECT id, compte_id FROM evenements_en_attente(${limite})`)).rows as { id: string | number; compte_id: string }[]);
    let traites = 0, echecs = 0;
    for (const a of attente) {
      const id = Number(a.id);
      try {
        const fait = await this.base.pourCompte(a.compte_id, async (tx) => {
          const [e] = await tx.select().from(evenements).where(and(eq(evenements.id, id), isNull(evenements.traiteLe))).for("update", { skipLocked: true });
          if (!e) return false; // pris par un autre distributeur
          const actives = e.etablissementId
            ? new Set((await tx.select({ app: appsActives.app }).from(appsActives).where(eq(appsActives.etablissementId, e.etablissementId))).map((x) => x.app))
            : null;
          for (const { app, fn } of this.ecouteurs.get(e.type) ?? []) {
            if (actives && !actives.has(app)) continue;
            await fn(tx, e);
          }
          await tx.update(evenements).set({ traiteLe: new Date(), erreur: null }).where(eq(evenements.id, id));
          return true;
        });
        if (fait) traites++;
      } catch (err) {
        echecs++;
        await this.base.pourCompte(a.compte_id, (tx) =>
          tx.update(evenements).set({ tentatives: sql`${evenements.tentatives} + 1`, erreur: String((err as Error).message).slice(0, 500) }).where(eq(evenements.id, id)));
      }
    }
    return { traites, echecs };
  }
}
