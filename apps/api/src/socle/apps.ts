import { SOCLE } from "@feedy/core";
/** Activer et couper les apps d'un établissement (registre des apps, socle S-03 ; app Abonnement plus tard). */
import { and, eq } from "drizzle-orm";
import type { Base } from "./base/base.js";
import { appsActives } from "./base/schema.js";
import { exiger } from "./auth.js";
import type { Contexte } from "./contexte.js";
import { conflit, introuvable } from "./erreurs.js";
import type { Evenements } from "./evenements.js";
import { noter } from "./journal.js";
import type { Registre } from "./registre.js";

export class Apps {
  constructor(private readonly base: Base, private readonly registre: Registre, private readonly evenements: Evenements) {}

  /** Toutes les apps, avec leur état dans l'établissement. */
  async liste(ctx: Contexte, etablissementId: string) {
    this.acces(ctx, etablissementId);
    const actives = new Set(await this.actives(ctx, etablissementId));
    return this.registre.toutes().map((m) => ({ cle: m.cle, nom: m.nom, numero: m.numero, phase: m.phase, besoinDe: m.besoinDe, active: actives.has(m.cle), toujoursActive: !!m.toujoursActive }));
  }

  async actives(ctx: Contexte, etablissementId: string): Promise<string[]> {
    this.acces(ctx, etablissementId);
    return this.base.pourCompte(ctx.compteId, async (tx) => (await tx.select({ app: appsActives.app }).from(appsActives).where(eq(appsActives.etablissementId, etablissementId))).map((x) => x.app).sort());
  }

  /**
   * Active une app. Si des apps dont elle a besoin manquent, on refuse en disant lesquelles ;
   * avec « avecCeQuIlFaut », on les active avec elle.
   */
  async activer(ctx: Contexte, etablissementId: string, cle: string, o: { avecCeQuIlFaut?: boolean } = {}): Promise<string[]> {
    exiger(ctx, "etablissements.modifier");
    this.acces(ctx, etablissementId);
    if (!this.registre.existe(cle)) throw introuvable("Cette app");
    return this.base.pourCompte(ctx.compteId, async (tx) => {
      const actives = new Set((await tx.select({ app: appsActives.app }).from(appsActives).where(eq(appsActives.etablissementId, etablissementId))).map((x) => x.app));
      const manquent = this.registre.besoinsComplets(cle).filter((d) => !actives.has(d));
      if (manquent.length && !o.avecCeQuIlFaut)
        throw conflit("apps-manquantes", `${this.registre.app(cle).nom} a besoin de : ${manquent.map((d) => this.registre.app(d).nom).join(", ")}. Activez-les avec elle.`, { manquent });
      const aActiver = [...manquent, cle].filter((d) => !actives.has(d));
      for (const app of aActiver) {
        await tx.insert(appsActives).values({ compteId: ctx.compteId, etablissementId, app });
        await this.evenements.publier(tx, ctx.compteId, "etablissements", "etablissements.app.activee", { etablissementId, donnees: { app } });
        await noter(tx, ctx, "app.activee", { etablissementId, cible: app });
      }
      return aActiver;
    });
  }

  /** Coupe une app. Ses données restent (exigence G-06). On refuse si une app active en a besoin. */
  async couper(ctx: Contexte, etablissementId: string, cle: string): Promise<void> {
    exiger(ctx, "etablissements.modifier");
    this.acces(ctx, etablissementId);
    if (!this.registre.existe(cle)) throw introuvable("Cette app");
    const m = this.registre.app(cle);
    if (m.toujoursActive || SOCLE.modules.includes(m.cle)) throw conflit("app-du-socle", `${m.nom} fait partie du socle, compris dans tout abonnement : elle ne se coupe pas.`);
    await this.base.pourCompte(ctx.compteId, async (tx) => {
      const actives = new Set((await tx.select({ app: appsActives.app }).from(appsActives).where(eq(appsActives.etablissementId, etablissementId))).map((x) => x.app));
      if (!actives.has(cle)) return;
      const dependantes = this.registre.utiliseePar(cle).filter((d) => actives.has(d));
      if (dependantes.length)
        throw conflit("app-utilisee", `${m.nom} sert à : ${dependantes.map((d) => this.registre.app(d).nom).join(", ")}. Coupez-les d'abord.`, { dependantes });
      await tx.delete(appsActives).where(and(eq(appsActives.etablissementId, etablissementId), eq(appsActives.app, cle)));
      await this.evenements.publier(tx, ctx.compteId, "etablissements", "etablissements.app.coupee", { etablissementId, donnees: { app: cle } });
      await noter(tx, ctx, "app.coupee", { etablissementId, cible: cle });
    });
  }

  private acces(ctx: Contexte, etablissementId: string): void {
    if (!ctx.etablissements.has(etablissementId)) throw introuvable("Cet établissement");
  }
}

/** Refuse d'aller plus loin si l'app n'est pas active dans l'établissement. À appeler au début de chaque action d'une app. */
export async function exigerAppActive(tx: import("./base/base.js").Tx, etablissementId: string, cle: string, nom: string): Promise<void> {
  const [a] = await tx.select({ app: appsActives.app }).from(appsActives).where(and(eq(appsActives.etablissementId, etablissementId), eq(appsActives.app, cle)));
  if (!a) throw conflit("app-coupee", `${nom} n'est pas activée dans cet établissement. Activez-la dans les réglages.`, { app: cle });
}
