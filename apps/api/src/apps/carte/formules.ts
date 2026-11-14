/** Menus et formules (A24-F3) : ce que le restaurant vend à prix fixe, composé de plats de la carte au choix. */
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import { exiger } from "../../socle/auth.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "./carte.js";
import { calculerFormules, type FormuleSaisie, type FormuleVue, formulesPourClients, verifierFormule } from "./formules.calcul.js";
import { formuleChoix, formuleEtapes, formules } from "./formules.schema.js";
import { plats } from "./schema.js";

export class Formules {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte) {}

  /** Ouvre une transaction dans l'établissement, après avoir vérifié l'accès, le droit et que la Carte est active. */
  private async dans<T>(ctx: Contexte, etablissementId: string, droit: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
    if (droit) exiger(ctx, droit);
    if (!ctx.etablissements.has(etablissementId)) throw introuvable("Cet établissement");
    return this.base.pourCompte(ctx.compteId, async (tx) => {
      await exigerAppActive(tx, etablissementId, "carte", "La Carte");
      return fn(tx);
    });
  }
  private publier(tx: Tx, ctx: { compteId: string }, etablissementId: string, donnees: Record<string, unknown>) {
    return this.evenements.publier(tx, ctx.compteId, "carte", "carte.formule.modifiee", { etablissementId, donnees });
  }

  /** Définit une formule : un nom, un prix, des étapes, et pour chaque étape les plats au choix. */
  async creer(ctx: Contexte, etablissementId: string, s: FormuleSaisie): Promise<string> {
    verifierFormule(s);
    return this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const [n] = await tx.select({ n: sql<number>`coalesce(max(${formules.ordre}), 0)::int` }).from(formules).where(eq(formules.etablissementId, etablissementId));
      const [x] = await tx.insert(formules).values({
        compteId: ctx.compteId, etablissementId, nom: s.nom.trim(), description: s.description?.trim() ?? "", prixSurPlace: s.prixSurPlace, prixEmporter: s.prixEmporter ?? null, prixLivraison: s.prixLivraison ?? null,
        enVente: s.enVente ?? true, disponibilite: s.disponibilite ?? null, ordre: (n?.n ?? 0) + 1,
      }).returning({ id: formules.id });
      await this.composer(tx, ctx, etablissementId, x!.id, s.etapes!);
      await noter(tx, ctx, "carte.formule.cree", { etablissementId, cible: s.nom.trim(), donnees: { prixSurPlace: s.prixSurPlace } });
      await this.publier(tx, ctx, etablissementId, { formuleId: x!.id });
      return x!.id;
    });
  }
  async modifier(ctx: Contexte, etablissementId: string, formuleId: string, s: Partial<FormuleSaisie>): Promise<void> {
    verifierFormule(s, true);
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const avant = await this.formule(tx, etablissementId, formuleId);
      const champs = {
        ...(s.nom !== undefined && { nom: s.nom.trim() }), ...(s.description !== undefined && { description: s.description.trim() }), ...(s.prixSurPlace !== undefined && { prixSurPlace: s.prixSurPlace }),
        ...(s.prixEmporter !== undefined && { prixEmporter: s.prixEmporter }), ...(s.prixLivraison !== undefined && { prixLivraison: s.prixLivraison }), ...(s.enVente !== undefined && { enVente: s.enVente }),
        ...(s.disponibilite !== undefined && { disponibilite: s.disponibilite }),
      };
      if (Object.keys(champs).length) await tx.update(formules).set(champs).where(eq(formules.id, formuleId));
      if (s.etapes) await this.composer(tx, ctx, etablissementId, formuleId, s.etapes);
      if (s.prixSurPlace !== undefined && s.prixSurPlace !== avant.prixSurPlace)
        await noter(tx, ctx, "carte.formule.prix", { etablissementId, cible: avant.nom, donnees: { avant: avant.prixSurPlace, apres: s.prixSurPlace } });
      await this.publier(tx, ctx, etablissementId, { formuleId });
    });
  }
  /** Remplace les étapes et leurs choix. Une commande passée garde son texte : elle ne dépend pas de ces lignes. */
  private async composer(tx: Tx, ctx: Contexte, etablissementId: string, formuleId: string, etapes: NonNullable<FormuleSaisie["etapes"]>): Promise<void> {
    const ids = [...new Set(etapes.flatMap((e) => e.plats.map((p) => p.platId)))];
    const connus = ids.length ? await tx.select({ id: plats.id }).from(plats).where(and(eq(plats.etablissementId, etablissementId), isNull(plats.supprimeLe), inArray(plats.id, ids))) : [];
    if (connus.length !== ids.length) throw introuvable("Un des plats");
    await tx.delete(formuleEtapes).where(eq(formuleEtapes.formuleId, formuleId));
    for (const [i, e] of etapes.entries()) {
      const [x] = await tx.insert(formuleEtapes).values({ compteId: ctx.compteId, formuleId, nom: e.nom.trim(), choix: e.choix ?? 1, ordre: i }).returning({ id: formuleEtapes.id });
      await tx.insert(formuleChoix).values(e.plats.map((p, j) => ({ compteId: ctx.compteId, etapeId: x!.id, platId: p.platId, supplement: p.supplement ?? 0, ordre: j })));
    }
  }
  private async formule(tx: Tx, etablissementId: string, formuleId: string) {
    const [f] = await tx.select().from(formules).where(and(eq(formules.id, formuleId), eq(formules.etablissementId, etablissementId), isNull(formules.supprimeLe)));
    if (!f) throw introuvable("Cette formule");
    return f;
  }

  /** Met une formule à la Corbeille : jamais effacée d'un geste, comme un plat. */
  async supprimer(ctx: Contexte, etablissementId: string, formuleId: string): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const f = await this.formule(tx, etablissementId, formuleId);
      await tx.update(formules).set({ supprimeLe: new Date() }).where(eq(formules.id, formuleId));
      await noter(tx, ctx, "carte.formule.corbeille", { etablissementId, cible: f.nom });
      await this.publier(tx, ctx, etablissementId, { formuleId });
    });
  }
  corbeille(ctx: Contexte, etablissementId: string) {
    return this.dans(ctx, etablissementId, null, (tx) => tx.select({ id: formules.id, nom: formules.nom, supprimeLe: formules.supprimeLe }).from(formules)
      .where(and(eq(formules.etablissementId, etablissementId), isNotNull(formules.supprimeLe))).orderBy(desc(formules.supprimeLe)));
  }
  async restaurer(ctx: Contexte, etablissementId: string, formuleId: string): Promise<void> {
    await this.dans(ctx, etablissementId, "carte.modifier", async (tx) => {
      const [f] = await tx.update(formules).set({ supprimeLe: null }).where(and(eq(formules.id, formuleId), eq(formules.etablissementId, etablissementId), isNotNull(formules.supprimeLe))).returning({ nom: formules.nom });
      if (!f) throw introuvable("Cette formule");
      await noter(tx, ctx, "carte.formule.restauree", { etablissementId, cible: f.nom });
      await this.publier(tx, ctx, etablissementId, { formuleId });
    });
  }

  // ---------- Les formules calculées
  /** Les formules telles que l'équipe les voit : toutes, leur état, et pourquoi. */
  liste(ctx: Contexte, etablissementId: string): Promise<FormuleVue[]> {
    return this.dans(ctx, etablissementId, null, (tx) => this.calculer(tx, etablissementId));
  }
  async voir(ctx: Contexte, etablissementId: string, formuleId: string): Promise<FormuleVue> {
    return this.dans(ctx, etablissementId, null, async (tx) => {
      const f = (await this.calculer(tx, etablissementId)).find((x) => x.id === formuleId);
      if (!f) throw introuvable("Cette formule");
      return f;
    });
  }
  /** Les formules calculées dans une transaction déjà ouverte : sert à la prise de commande et au côté clients. */
  async calculer(tx: Tx, etablissementId: string): Promise<FormuleVue[]> {
    const fs = await tx.select().from(formules).where(and(eq(formules.etablissementId, etablissementId), isNull(formules.supprimeLe)));
    if (!fs.length) return [];
    const es = await tx.select().from(formuleEtapes).where(inArray(formuleEtapes.formuleId, fs.map((f) => f.id)));
    const cs = es.length ? await tx.select().from(formuleChoix).where(inArray(formuleChoix.etapeId, es.map((e) => e.id))) : [];
    const r = await tx.execute(sql`SELECT extract(isodow FROM now() AT TIME ZONE fuseau)::int AS jour, to_char(now() AT TIME ZONE fuseau, 'HH24:MI') AS heure FROM etablissements WHERE id = ${etablissementId}::uuid`);
    const m = r.rows[0] as { jour: number; heure: string };
    return calculerFormules({ maintenant: { jour: m.jour, heure: m.heure }, formules: fs, etapes: es, choix: cs }, await this.carte.calculer(tx, etablissementId));
  }
  /** Ce que le client voit : les formules commandables seulement. */
  async pourClients(tx: Tx, etablissementId: string) {
    return formulesPourClients(await this.calculer(tx, etablissementId));
  }
}
