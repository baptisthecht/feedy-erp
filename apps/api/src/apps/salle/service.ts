/** Le Service (A01) : la vue d'ensemble du service en cours, ses chiffres et ses alertes. */
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Base } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import type { Evenements } from "../../socle/evenements.js";
import { ingredients } from "../carte/schema.js";
import { APPS, dans, etablissement } from "./outils.js";
import type { Plan } from "./plan.js";
import { appels, commandes, lignes, tables } from "./schema.js";

export class Service {
  constructor(private readonly base: Base, private readonly plan: Plan, private readonly evenements: Evenements) {}

  /**
   * Une table est « à traiter » dès qu'une action attend quelqu'un : plats prêts, addition demandée, appel, commande d'un client à valider, table réglée à libérer (règle A01-R1).
   * Les alertes disparaissent seules quand leur cause disparaît (règle A01-R2). L'encaissé n'est donné qu'aux rôles qui en ont le droit (règle A01-R4).
   */
  async vue(ctx: Contexte, e: string, o: { mesTables?: boolean } = {}) {
    return dans(this.base, ctx, e, APPS.service, null, async (tx) => {
      const etab = await etablissement(tx, e);
      const { tables: ts } = await this.plan.etat(tx, e);
      const voitTout = ctx.droits.has("prise-de-commande.tables-des-autres");
      const visibles = ts.filter((t) => !t.commande || ((voitTout && !o.mesTables) || t.commande.serveurId === ctx.membreId));
      const aTraiter = (t: (typeof ts)[number]) => !!t.commande && (t.etat !== "occupee" || t.commande.appels > 0 || t.commande.aValider > 0);
      const jour = sql`(now() AT TIME ZONE ${etab.fuseau})::date`;
      const [chiffres] = (await tx.execute(sql`
        SELECT (SELECT coalesce(sum(c.couverts), 0) FROM commandes c WHERE c.etablissement_id = ${e}::uuid AND (c.ouverte_le AT TIME ZONE ${etab.fuseau})::date = ${jour})::int AS couverts,
               (SELECT coalesce(sum(p.montant), 0) FROM paiements p JOIN commandes c ON c.id = p.commande_id WHERE c.etablissement_id = ${e}::uuid AND p.statut = 'reussi' AND (p.cree_le AT TIME ZONE ${etab.fuseau})::date = ${jour})::int AS encaisse,
               (SELECT coalesce(sum(p.pourboire), 0) FROM paiements p JOIN commandes c ON c.id = p.commande_id WHERE c.etablissement_id = ${e}::uuid AND p.statut = 'reussi' AND (p.cree_le AT TIME ZONE ${etab.fuseau})::date = ${jour})::int AS pourboires,
               (SELECT coalesce(round(avg(extract(epoch FROM (l.prete_le - l.envoyee_le)) / 60)), 0) FROM commande_lignes l JOIN commandes c ON c.id = l.commande_id
                  WHERE c.etablissement_id = ${e}::uuid AND l.prete_le IS NOT NULL AND (l.envoyee_le AT TIME ZONE ${etab.fuseau})::date = ${jour})::int AS attente`)).rows as { couverts: number; encaisse: number; pourboires: number; attente: number }[];
      const vise = typeof etab.reglages.tempsViseCuisine === "number" ? etab.reglages.tempsViseCuisine : 15;
      const retards = await tx.select({ table: tables.nom, plat: lignes.nom, minutes: sql<number>`floor(extract(epoch FROM (now() - ${lignes.envoyeeLe})) / 60)::int` }).from(lignes)
        .innerJoin(commandes, eq(commandes.id, lignes.commandeId)).leftJoin(tables, eq(tables.id, commandes.tableId))
        .where(and(eq(commandes.etablissementId, e), isNull(commandes.fermeeLe), sql`${lignes.etat} IN ('envoyee', 'en-preparation')`, sql`${lignes.envoyeeLe} < now() - make_interval(mins => ${vise})`));
      const demandes = await tx.select({ id: appels.id, sorte: appels.sorte, message: appels.message, table: tables.nom, le: appels.creeLe }).from(appels)
        .innerJoin(commandes, eq(commandes.id, appels.commandeId)).leftJoin(tables, eq(tables.id, commandes.tableId)).where(and(eq(commandes.etablissementId, e), isNull(appels.traiteLe))).orderBy(appels.creeLe);
      const ruptures = await tx.select({ nom: ingredients.nom, le: ingredients.ruptureLe }).from(ingredients).where(and(eq(ingredients.etablissementId, e), eq(ingredients.enRupture, true)));
      return {
        chiffres: { couverts: chiffres!.couverts, attenteMoyenne: chiffres!.attente, ...(ctx.droits.has("service.voir-encaisse") && { encaisse: chiffres!.encaisse, pourboires: chiffres!.pourboires }) },
        aTraiter: visibles.filter(aTraiter), enCours: visibles.filter((t) => t.commande && !aTraiter(t)), libres: visibles.filter((t) => !t.commande),
        alertes: { appels: demandes, retards, ruptures },
      };
    });
  }
  /** Le serveur a répondu à un appel. */
  async traiterAppel(ctx: Contexte, e: string, appelId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.service, null, async (tx) => {
      await tx.update(appels).set({ traiteLe: new Date() }).where(and(eq(appels.id, appelId), sql`${appels.commandeId} IN (SELECT id FROM commandes WHERE etablissement_id = ${e}::uuid)`));
      await this.evenements.publier(tx, ctx.compteId, "service", "service.appel.traite", { etablissementId: e, donnees: { appelId } });
    });
  }
}
