/** Le Plan de salle (A02) : zones, tables, leur état, ouvrir, changer et libérer une table. */
import { randomBytes } from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Base } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { estDue } from "./calcul.js";
import { additionDe, APPS, commandeOuverte, dans, prochainNumero, tableDe } from "./outils.js";
import { appels, commandes, commandeTables, lignes, paiements, remises, tables, zones } from "./schema.js";

/** Chaque état a un mot : jamais la couleur seule (règle A02-R1). */
export type EtatTable = "libre" | "occupee" | "a-servir" | "addition-demandee" | "reglee";

export class Plan {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {}

  async creerZone(ctx: Contexte, e: string, nom: string): Promise<string> {
    if (!nom.trim()) throw invalide("nom-manquant", "Donnez un nom à la zone.");
    try {
      return await dans(this.base, ctx, e, APPS.plan, "plan-de-salle.modifier", async (tx) => {
        const [z] = await tx.insert(zones).values({ compteId: ctx.compteId, etablissementId: e, nom: nom.trim() }).returning({ id: zones.id });
        return z!.id;
      });
    } catch (err) { if (codePg(err) === "23505") throw conflit("nom-pris", "Une zone porte déjà ce nom."); throw err; }
  }
  /** Crée une table et son code. Le jeton du code QR lui est propre et survit à un déplacement (règle A02-R4). */
  async creerTable(ctx: Contexte, e: string, t: { nom: string; places?: number; zoneId?: string | null; forme?: "ronde" | "carree" | "rectangle" | "comptoir"; x?: number; y?: number }): Promise<{ id: string; jeton: string }> {
    if (!t.nom.trim()) throw invalide("nom-manquant", "Donnez un nom ou un numéro à la table.");
    if (t.places !== undefined && (!Number.isInteger(t.places) || t.places < 1)) throw invalide("places-invalides", "Une table a au moins une place.");
    try {
      return await dans(this.base, ctx, e, APPS.plan, "plan-de-salle.modifier", async (tx) => {
        const [x] = await tx.insert(tables).values({ compteId: ctx.compteId, etablissementId: e, nom: t.nom.trim(), places: t.places ?? 2, zoneId: t.zoneId ?? null, forme: t.forme ?? "carree", x: t.x ?? 0, y: t.y ?? 0, jeton: randomBytes(12).toString("base64url") })
          .returning({ id: tables.id, jeton: tables.jeton });
        return x!;
      });
    } catch (err) { if (codePg(err) === "23505") throw conflit("nom-pris", "Une table porte déjà ce nom."); if (codePg(err) === "23503") throw introuvable("Cette zone"); throw err; }
  }
  async modifierTable(ctx: Contexte, e: string, tableId: string, t: { nom?: string; places?: number; zoneId?: string | null; x?: number; y?: number; forme?: "ronde" | "carree" | "rectangle" | "comptoir" }): Promise<void> {
    await dans(this.base, ctx, e, APPS.plan, "plan-de-salle.modifier", async (tx) => {
      await tableDe(tx, e, tableId);
      const champs = { ...(t.nom !== undefined && { nom: t.nom.trim() }), ...(t.places !== undefined && { places: t.places }), ...(t.zoneId !== undefined && { zoneId: t.zoneId }), ...(t.x !== undefined && { x: t.x }), ...(t.y !== undefined && { y: t.y }), ...(t.forme !== undefined && { forme: t.forme }) };
      if (Object.keys(champs).length) await tx.update(tables).set(champs).where(eq(tables.id, tableId));
    });
  }
  /** Retire une table du plan. Elle part à la Corbeille ; ses anciennes commandes restent lisibles (règle A02-R3). */
  async supprimerTable(ctx: Contexte, e: string, tableId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.plan, "plan-de-salle.modifier", async (tx) => {
      const t = await tableDe(tx, e, tableId);
      const [c] = await tx.select({ id: commandes.id }).from(commandes).where(and(eq(commandes.tableId, tableId), isNull(commandes.fermeeLe)));
      if (c) throw conflit("table-occupee", `La table ${t.nom} est occupée. Libérez-la d'abord.`);
      await tx.update(tables).set({ supprimeLe: new Date() }).where(eq(tables.id, tableId));
      await noter(tx, ctx, "plan.table.corbeille", { etablissementId: e, cible: t.nom });
    });
  }

  /** Le plan, avec l'état de chaque table : couverts, temps écoulé, montant, serveur. */
  async plan(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.plan, null, (tx) => this.etat(tx, e));
  }
  /** L'état des tables, dans une transaction déjà ouverte. Sert aussi à l'app Service. */
  async etat(tx: Parameters<Parameters<Base["pourCompte"]>[1]>[0], e: string) {
    const zs = await tx.select({ id: zones.id, nom: zones.nom }).from(zones).where(eq(zones.etablissementId, e)).orderBy(zones.ordre, zones.nom);
    const ts = await tx.select().from(tables).where(and(eq(tables.etablissementId, e), isNull(tables.supprimeLe))).orderBy(sql`length(${tables.nom})`, tables.nom);
    const cs = await tx.select().from(commandes).where(and(eq(commandes.etablissementId, e), isNull(commandes.fermeeLe)));
    const jointes = await tx.select().from(commandeTables);
    const maintenant = Date.now();
    const vues = [];
    for (const t of ts) {
      // la table porte une commande si elle en est la table principale, ou si elle y a été jointe
      const jointe = jointes.find((j) => j.tableId === t.id);
      const c = cs.find((x) => x.tableId === t.id || x.id === jointe?.commandeId);
      if (!c) { vues.push({ id: t.id, nom: t.nom, zoneId: t.zoneId, places: t.places, forme: t.forme, x: t.x, y: t.y, jeton: t.jeton, etat: "libre" as EtatTable, commande: null }); continue; }
      const { lignes: ls, addition } = await additionDe(tx, c.id);
      const [appel] = await tx.select({ n: sql<number>`count(*)::int` }).from(appels).where(and(eq(appels.commandeId, c.id), isNull(appels.traiteLe)));
      const etat: EtatTable = addition.reglee ? "reglee" : c.additionDemandeeLe ? "addition-demandee" : ls.some((l) => l.etat === "prete") ? "a-servir" : "occupee";
      vues.push({
        id: t.id, nom: t.nom, zoneId: t.zoneId, places: t.places, forme: t.forme, x: t.x, y: t.y, jeton: t.jeton, etat,
        commande: { id: c.id, numero: c.numero, principale: c.tableId === t.id, tables: [c.tableId, ...jointes.filter((j) => j.commandeId === c.id).map((j) => j.tableId)].map((id) => ts.find((x) => x.id === id)?.nom).filter(Boolean), couverts: c.couverts, serveurId: c.serveurId, minutes: Math.floor((maintenant - c.ouverteLe.getTime()) / 60000), total: addition.total, reste: addition.reste,
          aEnvoyer: ls.filter((l) => l.etat === "a-envoyer" && l.origine === "serveur").length, aValider: ls.filter((l) => l.etat === "a-valider").length, enCuisine: ls.filter((l) => l.etat === "envoyee" || l.etat === "en-preparation").length,
          prets: ls.filter((l) => l.etat === "prete").length, appels: appel?.n ?? 0, plats: ls.filter(estDue).length },
      });
    }
    return { zones: zs, tables: vues };
  }

  /** Ouvre une table : une commande commence. Une seule commande ouverte par table. */
  async ouvrir(ctx: Contexte, e: string, tableId: string, couverts: number): Promise<string> {
    if (!Number.isInteger(couverts) || couverts < 1) throw invalide("couverts-invalides", "Indiquez le nombre de couverts.");
    try {
      return await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
        const t = await tableDe(tx, e, tableId);
        if ((await tx.select().from(commandeTables).where(eq(commandeTables.tableId, tableId))).length) throw conflit("table-occupee", "Cette table fait partie d'un groupe. Séparez-la d'abord.");
        const [c] = await tx.insert(commandes).values({ compteId: ctx.compteId, etablissementId: e, tableId, couverts, serveurId: ctx.membreId, numero: await prochainNumero(tx, e) }).returning({ id: commandes.id });
        await this.evenements.publier(tx, ctx.compteId, "plan-de-salle", "plan-de-salle.table.ouverte", { etablissementId: e, donnees: { tableId, table: t.nom, commandeId: c!.id, couverts } });
        return c!.id;
      });
    } catch (err) { if (codePg(err) === "23505") throw conflit("table-occupee", "Cette table est déjà ouverte."); throw err; }
  }
  /** Déplace un groupe vers une autre table, sans rien perdre : commande, envois en cuisine, paiements (critère A02-C2). */
  async changerDeTable(ctx: Contexte, e: string, commandeId: string, versTableId: string): Promise<void> {
    try {
      await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
        const c = await commandeOuverte(tx, e, commandeId);
        const t = await tableDe(tx, e, versTableId);
        if ((await tx.select().from(commandeTables).where(eq(commandeTables.tableId, versTableId))).length) throw conflit("table-occupee", "La table d'arrivée est occupée. Choisissez-en une libre.");
        await tx.update(commandes).set({ tableId: versTableId }).where(eq(commandes.id, commandeId));
        await this.evenements.publier(tx, ctx.compteId, "plan-de-salle", "plan-de-salle.table.changee", { etablissementId: e, donnees: { commandeId, de: c.tableId, vers: versTableId, table: t.nom } });
      });
    } catch (err) { if (codePg(err) === "23505") throw conflit("table-occupee", "La table d'arrivée est occupée. Choisissez-en une libre."); throw err; }
  }
  /**
   * Regroupe des tables : joint une table à une commande. Si la table est libre, elle s'ajoute au groupe.
   * Si elle est occupée, sa commande est réunie à l'autre : lignes, remises et paiements passent sur une seule addition (règle A02-R2).
   */
  async joindre(ctx: Contexte, e: string, commandeId: string, tableId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const t = await tableDe(tx, e, tableId);
      if (c.tableId === tableId) throw conflit("deja-jointe", `La table ${t.nom} fait déjà partie de ce groupe.`);
      const [dejaJointe] = await tx.select().from(commandeTables).where(eq(commandeTables.tableId, tableId));
      if (dejaJointe) throw conflit("deja-jointe", dejaJointe.commandeId === commandeId ? `La table ${t.nom} fait déjà partie de ce groupe.` : `La table ${t.nom} fait partie d'un autre groupe. Séparez-la d'abord.`);
      const [autre] = await tx.select().from(commandes).where(and(eq(commandes.tableId, tableId), isNull(commandes.fermeeLe))).for("update");
      if (autre) {
        if (autre.regleeLe || c.regleeLe) throw conflit("addition-reglee", "Une des deux additions est déjà réglée. Libérez cette table plutôt que de la regrouper.");
        const [n] = await tx.select({ n: sql<number>`coalesce(max(${lignes.envoi}), 0)::int` }).from(lignes).where(eq(lignes.commandeId, commandeId));
        // les envois de l'autre table gardent leur ordre, à la suite de ceux de la première : les bons de cuisine ne se mélangent pas
        await tx.update(lignes).set({ commandeId, envoi: sql`${lignes.envoi} + ${n?.n ?? 0}` }).where(eq(lignes.commandeId, autre.id));
        await tx.update(remises).set({ commandeId }).where(eq(remises.commandeId, autre.id));
        await tx.update(paiements).set({ commandeId }).where(eq(paiements.commandeId, autre.id));
        await tx.update(appels).set({ commandeId }).where(eq(appels.commandeId, autre.id));
        await tx.update(commandeTables).set({ commandeId }).where(eq(commandeTables.commandeId, autre.id));
        await tx.update(commandes).set({ fermeeLe: new Date(), tableId: null }).where(eq(commandes.id, autre.id));
        await tx.update(commandes).set({ couverts: c.couverts + autre.couverts, allergies: [c.allergies, autre.allergies].filter(Boolean).join(" ; ") || null, additionDemandeeLe: c.additionDemandeeLe ?? autre.additionDemandeeLe }).where(eq(commandes.id, commandeId));
      }
      await tx.insert(commandeTables).values({ compteId: ctx.compteId, commandeId, tableId });
      await noter(tx, ctx, "plan.tables.regroupees", { etablissementId: e, cible: t.nom, donnees: { commandeId, reunie: autre?.id ?? null } });
      await this.evenements.publier(tx, ctx.compteId, "plan-de-salle", "plan-de-salle.table.changee", { etablissementId: e, donnees: { commandeId, tableId, table: t.nom, jointe: true } });
    });
  }
  /**
   * Sépare une table d'un groupe. Sans lignes données, la table redevient simplement libre.
   * Avec des lignes, on dit où va chaque plat : une nouvelle commande s'ouvre sur cette table avec ces lignes (règle A02-R2).
   * Ce qui est déjà payé reste sur la première addition : on refuse si elle deviendrait payée au-delà de son total.
   */
  async separer(ctx: Contexte, e: string, commandeId: string, tableId: string, o: { lignes?: string[]; couverts?: number } = {}): Promise<{ commandeId: string | null }> {
    return dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const t = await tableDe(tx, e, tableId);
      const r = await tx.delete(commandeTables).where(and(eq(commandeTables.commandeId, commandeId), eq(commandeTables.tableId, tableId))).returning();
      if (!r.length) throw conflit("pas-jointe", c.tableId === tableId ? `La table ${t.nom} est la table principale du groupe : séparez plutôt les autres.` : `La table ${t.nom} ne fait pas partie de ce groupe.`);
      let nouvelle: string | null = null;
      if (o.lignes?.length) {
        const couverts = o.couverts ?? 1;
        if (!Number.isInteger(couverts) || couverts < 1 || couverts >= c.couverts) throw invalide("couverts-invalides", "Indiquez combien de couverts partent avec cette table : au moins un, et il doit en rester à l'autre.");
        const [n] = await tx.insert(commandes).values({ compteId: ctx.compteId, etablissementId: e, tableId, couverts, serveurId: c.serveurId, allergies: c.allergies, numero: await prochainNumero(tx, e) }).returning({ id: commandes.id });
        nouvelle = n!.id;
        const deplacees = await tx.update(lignes).set({ commandeId: nouvelle }).where(and(eq(lignes.commandeId, commandeId), inArray(lignes.id, o.lignes))).returning({ id: lignes.id });
        if (deplacees.length !== new Set(o.lignes).size) throw introuvable("Une des lignes");
        await tx.update(commandes).set({ couverts: c.couverts - couverts }).where(eq(commandes.id, commandeId));
        const a = (await additionDe(tx, commandeId)).addition;
        if (a.paye > a.total) throw conflit("deja-paye", "Ces plats sont déjà payés sur l'addition du groupe : ils ne peuvent plus partir sur une autre.");
      }
      await this.evenements.publier(tx, ctx.compteId, "plan-de-salle", "plan-de-salle.table.changee", { etablissementId: e, donnees: { commandeId, tableId, table: t.nom, separee: true, nouvelle } });
      return { commandeId: nouvelle };
    });
  }

  /** Libère la table. On refuse tant qu'il reste quelque chose à payer ou à envoyer (les lignes jamais envoyées sont abandonnées si l'on confirme). */
  async liberer(ctx: Contexte, e: string, commandeId: string, o: { abandonnerNonEnvoye?: boolean } = {}): Promise<void> {
    await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const { lignes: ls, addition } = await additionDe(tx, commandeId);
      if (addition.reste > 0) throw conflit("reste-a-payer", "Il reste un montant à payer sur cette table. Encaissez-le avant de la libérer.", { reste: addition.reste });
      if (addition.reserve > 0) throw conflit("paiement-en-cours", "Un client est en train de payer depuis son téléphone. Attendez un instant.");
      const nonEnvoyees = ls.filter((l) => l.etat === "a-envoyer" || l.etat === "a-valider");
      if (nonEnvoyees.length && !o.abandonnerNonEnvoye) throw conflit("lignes-non-envoyees", "Des plats n'ont pas été envoyés en cuisine. Envoyez-les, ou confirmez qu'ils sont abandonnés.", { plats: nonEnvoyees.map((l) => l.nom) });
      if (nonEnvoyees.length) await tx.delete(lignes).where(and(eq(lignes.commandeId, commandeId), sql`${lignes.etat} IN ('a-envoyer', 'a-valider')`));
      await tx.update(commandes).set({ fermeeLe: new Date() }).where(eq(commandes.id, commandeId));
      await tx.delete(commandeTables).where(eq(commandeTables.commandeId, commandeId)); // toutes les tables du groupe redeviennent libres
      await tx.update(appels).set({ traiteLe: new Date() }).where(and(eq(appels.commandeId, commandeId), isNull(appels.traiteLe)));
      await this.evenements.publier(tx, ctx.compteId, "plan-de-salle", "plan-de-salle.table.liberee", { etablissementId: e, donnees: { commandeId, tableId: c.tableId, total: addition.total } });
    });
  }
}
