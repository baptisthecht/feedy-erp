/** Le temps réel : ce qui change sur un appareil se voit sur les autres sans recharger (exigence G-20). */
import type { Evenement, Evenements } from "./evenements.js";

export interface Message { type: string; donnees: Record<string, unknown>; le: string }

export class Flux {
  private readonly abonnes = new Map<string, Set<(m: Message) => void>>();

  constructor(evenements: Evenements) {
    evenements.observer((e) => this.diffuser(e));
  }
  private diffuser(e: Evenement): void {
    if (!e.etablissementId) return;
    const m = { type: e.type, donnees: e.donnees, le: e.creeLe.toISOString() };
    for (const fn of this.abonnes.get(e.etablissementId) ?? []) try { fn(m); } catch (err) { console.error(err); }
  }
  /** S'abonne aux changements d'un établissement. Rend de quoi se désabonner. */
  abonner(etablissementId: string, fn: (m: Message) => void): () => void {
    const s = this.abonnes.get(etablissementId) ?? new Set();
    s.add(fn);
    this.abonnes.set(etablissementId, s);
    return () => { s.delete(fn); if (!s.size) this.abonnes.delete(etablissementId); };
  }
}
