/** L'Addition côté salle (A04) : remises, offerts, encaissement, réouverture. */
import { and, eq, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { additionDe, APPS, commandeOuverte, dans } from "./outils.js";
import { commandes, lignes, paiements, remises, tables } from "./schema.js";

export class Addition {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {}

  /**
   * Enregistre un paiement réussi et, si tout est payé, marque l'addition réglée. Commun au serveur et au client.
   * Le total payé ne dépasse jamais le total dû (règle A04-R1) : on recalcule ici, la commande verrouillée.
   */
  async encaisserDans(tx: Tx, c: { id: string; compteId: string; etablissementId: string; tableId: string | null }, p: { montant: number; pourboire?: number; moyen: string; origine: "serveur" | "client"; convive?: string; par?: string; paiementId?: string }): Promise<{ reste: number; reglee: boolean }> {
    if (!Number.isSafeInteger(p.montant) || p.montant <= 0) throw invalide("montant-invalide", "Indiquez un montant à payer.");
    if (p.pourboire !== undefined && (!Number.isSafeInteger(p.pourboire) || p.pourboire < 0)) throw invalide("pourboire-invalide", "Le pourboire doit être un montant positif.");
    const avant = (await additionDe(tx, c.id)).addition;
    // un paiement déjà réservé (commencé sur un téléphone) ne se compte pas deux fois
    const libre = p.paiementId ? avant.reste - (avant.reserve - p.montant) : avant.disponible;
    if (p.montant > libre) throw conflit("montant-trop-eleve", avant.reste === 0 ? "Cette addition est déjà réglée." : "Ce montant dépasse ce qu'il reste à payer.", { reste: avant.reste, disponible: avant.disponible });
    if (p.paiementId) await tx.update(paiements).set({ statut: "reussi", expireLe: null }).where(eq(paiements.id, p.paiementId));
    else await tx.insert(paiements).values({ compteId: c.compteId, commandeId: c.id, montant: p.montant, pourboire: p.pourboire ?? 0, moyen: p.moyen, origine: p.origine, convive: p.convive ?? null, statut: "reussi", par: p.par ?? null });
    const apres = (await additionDe(tx, c.id)).addition;
    const [t] = c.tableId ? await tx.select({ nom: tables.nom }).from(tables).where(eq(tables.id, c.tableId)) : [];
    await this.evenements.publier(tx, c.compteId, "addition", "addition.paiement.recu", { etablissementId: c.etablissementId, donnees: { commandeId: c.id, table: t?.nom ?? null, montant: p.montant, pourboire: p.pourboire ?? 0, origine: p.origine, reste: apres.reste } });
    if (apres.reglee) {
      await tx.update(commandes).set({ regleeLe: new Date() }).where(eq(commandes.id, c.id));
      await this.evenements.publier(tx, c.compteId, "addition", "addition.reglee", { etablissementId: c.etablissementId, donnees: { commandeId: c.id, table: t?.nom ?? null, total: apres.total, pourboires: apres.pourboires } });
    }
    return { reste: apres.reste, reglee: apres.reglee };
  }

  /** Le serveur marque un montant payé. En phase 1, l'encaissement fiscal reste dans la caisse du restaurant (règle A04-R4). */
  async encaisser(ctx: Contexte, e: string, commandeId: string, p: { montant: number; moyen?: string; pourboire?: number }) {
    return dans(this.base, ctx, e, APPS.addition, "addition.encaisser", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      return this.encaisserDans(tx, c, { montant: p.montant, pourboire: p.pourboire, moyen: p.moyen ?? "caisse", origine: "serveur", par: ctx.membreId });
    });
  }
  /** Une remise, en pourcentage ou en montant, toujours avec une raison (règle A04-R3). */
  async remise(ctx: Contexte, e: string, commandeId: string, r: { sorte: "pourcent" | "montant"; valeur: number; raison: string }): Promise<void> {
    if (!Number.isSafeInteger(r.valeur) || r.valeur <= 0 || (r.sorte === "pourcent" && r.valeur > 100)) throw invalide("remise-invalide", r.sorte === "pourcent" ? "Indiquez un pourcentage entre 1 et 100." : "Indiquez le montant de la remise.");
    if (!r.raison.trim()) throw invalide("raison-manquante", "Indiquez la raison de la remise : le gérant la verra.");
    await dans(this.base, ctx, e, APPS.addition, "addition.remise", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      if (c.regleeLe) throw conflit("addition-reglee", "L'addition est déjà réglée. Rouvrez-la d'abord.");
      await tx.insert(remises).values({ compteId: ctx.compteId, commandeId, sorte: r.sorte, valeur: r.valeur, raison: r.raison.trim(), par: ctx.membreId });
      const a = (await additionDe(tx, commandeId)).addition;
      if (a.paye > a.total) throw conflit("remise-trop-forte", "Cette remise ferait descendre l'addition sous ce qui est déjà payé.");
      await noter(tx, ctx, "addition.remise", { etablissementId: e, cible: commandeId, donnees: { ...r, remise: a.remise } });
      await this.evenements.publier(tx, ctx.compteId, "addition", "addition.remise.accordee", { etablissementId: e, donnees: { commandeId, remise: a.remise, raison: r.raison.trim() } });
    });
  }
  /** Offre un plat : il reste sur le ticket, à zéro, avec la raison. */
  async offrir(ctx: Contexte, e: string, commandeId: string, ligneId: string, raison: string): Promise<void> {
    if (!raison.trim()) throw invalide("raison-manquante", "Indiquez pourquoi ce plat est offert : le gérant le verra.");
    await dans(this.base, ctx, e, APPS.addition, "addition.remise", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      if (c.regleeLe) throw conflit("addition-reglee", "L'addition est déjà réglée. Rouvrez-la d'abord.");
      const [l] = await tx.update(lignes).set({ offert: true, raison: raison.trim() }).where(and(eq(lignes.id, ligneId), eq(lignes.commandeId, commandeId), sql`${lignes.etat} <> 'annulee'`)).returning({ nom: lignes.nom, prix: lignes.prixUnitaire, quantite: lignes.quantite });
      if (!l) throw introuvable("Cette ligne");
      const a = (await additionDe(tx, commandeId)).addition;
      if (a.paye > a.total) throw conflit("remise-trop-forte", "Ce plat est déjà payé : il ne peut plus être offert.");
      await noter(tx, ctx, "addition.offert", { etablissementId: e, cible: l.nom, donnees: { commandeId, raison: raison.trim(), montant: l.prix * l.quantite } });
      await this.evenements.publier(tx, ctx.compteId, "addition", "addition.remise.accordee", { etablissementId: e, donnees: { commandeId, offert: l.nom, raison: raison.trim() } });
    });
  }
  /** Rembourse un paiement fait par erreur. Rien ne s'efface : le paiement reste, marqué remboursé. */
  async rembourser(ctx: Contexte, e: string, commandeId: string, paiementId: string, raison: string): Promise<void> {
    if (!raison.trim()) throw invalide("raison-manquante", "Indiquez la raison du remboursement.");
    await dans(this.base, ctx, e, APPS.addition, "addition.rouvrir", async (tx) => {
      await commandeOuverte(tx, e, commandeId);
      const [p] = await tx.update(paiements).set({ statut: "rembourse" }).where(and(eq(paiements.id, paiementId), eq(paiements.commandeId, commandeId), eq(paiements.statut, "reussi"))).returning({ montant: paiements.montant });
      if (!p) throw introuvable("Ce paiement");
      await tx.update(commandes).set({ regleeLe: null }).where(eq(commandes.id, commandeId));
      await noter(tx, ctx, "addition.remboursement", { etablissementId: e, cible: commandeId, donnees: { paiementId, montant: p.montant, raison: raison.trim() } });
      await this.evenements.publier(tx, ctx.compteId, "addition", "addition.rouverte", { etablissementId: e, donnees: { commandeId, raison: raison.trim() } });
    });
  }
}
