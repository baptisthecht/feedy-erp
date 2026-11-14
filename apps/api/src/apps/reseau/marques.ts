/**
 * Les Marques virtuelles (A47) : plusieurs enseignes sur une seule cuisine. Une enseigne a un nom, ses horaires, et un choix de plats de la carte avec leur nom et leur prix à elle.
 * Même stock, même cuisine, même écran (règle A47-R1) : ses commandes passent par le moteur de commande commun. Une rupture rend le plat indisponible dans toutes les enseignes,
 * parce que la carte de l'enseigne est calculée à chaque lecture avec la Carte, comme celle du restaurant. La comptabilité reste celle du restaurant (règle A47-R2).
 */
import { verifierHoraires } from "@feedy/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "../carte/carte.js";
import { plats } from "../carte/schema.js";
import { chargerCommandes, lirePeriode, reperes } from "../gestion/lecture.js";
import { momentLocal } from "../gestion/periode.js";
import type { Commandes } from "../salle/commandes.js";
import { dans, etablissement } from "../salle/outils.js";
import { commandes } from "../salle/schema.js";
import { creerCommandeExterne } from "./commande-externe.js";
import { carteDeLEnseigne, enseigneOuverte, parEnseigne } from "./marques.calcul.js";
import { enseignes, platsDEnseigne } from "./schema.js";

const APP = { cle: "marques-virtuelles", nom: "Les Marques virtuelles" };
type Enseigne = typeof enseignes.$inferSelect;

export class Marques {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte, private readonly moteur: Commandes) {}

  private async enseigne(tx: Tx, e: string, id: string): Promise<Enseigne> {
    const [x] = await tx.select().from(enseignes).where(and(eq(enseignes.id, id), eq(enseignes.etablissementId, e)));
    if (!x) throw introuvable("Cette enseigne");
    return x;
  }
  private verifier(p: { nom?: string; horaires?: unknown }) {
    if (p.nom !== undefined && !p.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à l'enseigne : c'est lui que verront les clients et la cuisine.");
    if (p.horaires) { const souci = verifierHoraires(p.horaires, undefined); if (souci) throw invalide("horaires-invalides", souci); }
  }

  // ---------- Les enseignes (A47-F1, F4, F6)
  async creer(ctx: Contexte, e: string, p: { nom: string; horaires?: Record<string, [string, string][]> | null; emballage?: string | null; consignes?: string | null; plateformes?: string[] }): Promise<string> {
    this.verifier(p);
    try {
      return await dans(this.base, ctx, e, APP, "marques-virtuelles.gerer", async (tx) => {
        const [x] = await tx.insert(enseignes).values({ compteId: ctx.compteId, etablissementId: e, nom: p.nom.trim(), horaires: p.horaires ?? null, emballage: p.emballage?.trim() || null, consignes: p.consignes?.trim() || null, plateformes: p.plateformes ?? [] }).returning({ id: enseignes.id });
        await noter(tx, ctx, "marques.enseigne.creee", { etablissementId: e, cible: p.nom.trim() });
        await this.evenements.publier(tx, ctx.compteId, "marques-virtuelles", "marques-virtuelles.enseigne.creee", { etablissementId: e, donnees: { enseigneId: x!.id, nom: p.nom.trim() } });
        return x!.id;
      });
    } catch (err) {
      if (codePg(err) === "23505") throw conflit("nom-pris", "Une enseigne porte déjà ce nom.");
      throw err;
    }
  }
  async modifier(ctx: Contexte, e: string, id: string, p: { nom?: string; horaires?: Record<string, [string, string][]> | null; emballage?: string | null; consignes?: string | null; plateformes?: string[]; active?: boolean }): Promise<void> {
    this.verifier(p);
    try {
      await dans(this.base, ctx, e, APP, "marques-virtuelles.gerer", async (tx) => {
        const x = await this.enseigne(tx, e, id);
        await tx.update(enseignes).set({ ...(p.nom !== undefined && { nom: p.nom.trim() }), ...(p.horaires !== undefined && { horaires: p.horaires }), ...(p.emballage !== undefined && { emballage: p.emballage?.trim() || null }),
          ...(p.consignes !== undefined && { consignes: p.consignes?.trim() || null }), ...(p.plateformes !== undefined && { plateformes: p.plateformes }), ...(p.active !== undefined && { active: p.active }) }).where(eq(enseignes.id, id));
        await noter(tx, ctx, "marques.enseigne.modifiee", { etablissementId: e, cible: x.nom, donnees: p });
      });
    } catch (err) {
      if (codePg(err) === "23505") throw conflit("nom-pris", "Une enseigne porte déjà ce nom.");
      throw err;
    }
  }
  /** Les enseignes de l'établissement, avec le nombre de plats choisis et si elles sont ouvertes maintenant. */
  async liste(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "marques-virtuelles.voir", async (tx) => {
      const m = momentLocal(new Date(), (await etablissement(tx, e)).fuseau);
      const es = await tx.select().from(enseignes).where(eq(enseignes.etablissementId, e)).orderBy(enseignes.nom);
      const n = es.length ? await tx.select({ enseigneId: platsDEnseigne.enseigneId, n: sql<number>`count(*)::int` }).from(platsDEnseigne).where(inArray(platsDEnseigne.enseigneId, es.map((x) => x.id))).groupBy(platsDEnseigne.enseigneId) : [];
      return es.map((x) => ({ id: x.id, nom: x.nom, active: x.active, horaires: x.horaires, emballage: x.emballage, consignes: x.consignes, plateformes: x.plateformes, plats: n.find((y) => y.enseigneId === x.id)?.n ?? 0, ouverte: x.active && enseigneOuverte(x.horaires, m).ouverte }));
    });
  }

  // ---------- La carte de chaque enseigne (A47-F1)
  /** Choisit un plat de la carte pour l'enseigne, avec son nom et son prix dans l'enseigne. Sans nom ni prix donnés, ceux de la carte. */
  async reglerPlat(ctx: Contexte, e: string, id: string, p: { platId: string; nom?: string; prix?: number }): Promise<void> {
    if (p.prix !== undefined && (!Number.isSafeInteger(p.prix) || p.prix < 0)) throw invalide("prix-invalide", "Le prix est un montant en centimes, positif.");
    if (p.nom !== undefined && !p.nom.trim()) throw invalide("nom-manquant", "Le plat doit avoir un nom dans l'enseigne.");
    await dans(this.base, ctx, e, APP, "marques-virtuelles.gerer", async (tx) => {
      const en = await this.enseigne(tx, e, id);
      const [plat] = await tx.select({ nom: plats.nom, prixSurPlace: plats.prixSurPlace, prixLivraison: plats.prixLivraison }).from(plats).where(and(eq(plats.id, p.platId), eq(plats.etablissementId, e), sql`${plats.supprimeLe} IS NULL`));
      if (!plat) throw introuvable("Ce plat");
      const [avant] = await tx.select().from(platsDEnseigne).where(and(eq(platsDEnseigne.enseigneId, id), eq(platsDEnseigne.platId, p.platId)));
      const nom = p.nom?.trim() ?? avant?.nom ?? plat.nom, prix = p.prix ?? avant?.prix ?? plat.prixLivraison ?? plat.prixSurPlace;
      const [n] = await tx.select({ n: sql<number>`coalesce(max(${platsDEnseigne.ordre}), 0)::int` }).from(platsDEnseigne).where(eq(platsDEnseigne.enseigneId, id));
      await tx.insert(platsDEnseigne).values({ compteId: ctx.compteId, enseigneId: id, platId: p.platId, nom, prix, ordre: avant?.ordre ?? (n?.n ?? 0) + 1 }).onConflictDoUpdate({ target: [platsDEnseigne.enseigneId, platsDEnseigne.platId], set: { nom, prix } });
      await noter(tx, ctx, "marques.plat.regle", { etablissementId: e, cible: en.nom, donnees: { platId: p.platId, nom, prix } });
    });
  }
  async retirerPlat(ctx: Contexte, e: string, id: string, platId: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "marques-virtuelles.gerer", async (tx) => {
      const en = await this.enseigne(tx, e, id);
      const r = await tx.delete(platsDEnseigne).where(and(eq(platsDEnseigne.enseigneId, id), eq(platsDEnseigne.platId, platId))).returning({ platId: platsDEnseigne.platId });
      if (!r.length) throw introuvable("Ce plat dans l'enseigne");
      await noter(tx, ctx, "marques.plat.retire", { etablissementId: e, cible: en.nom, donnees: { platId } });
    });
  }
  /** La carte de l'enseigne maintenant : ses plats, ses noms, ses prix, et ce qui est indisponible (épuisé, ingrédient en rupture) comme dans toute la cuisine (critère A47-C1). */
  async carteDe(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APP, "marques-virtuelles.voir", async (tx) => {
      const en = await this.enseigne(tx, e, id), m = momentLocal(new Date(), (await etablissement(tx, e)).fuseau);
      const choix = await tx.select().from(platsDEnseigne).where(eq(platsDEnseigne.enseigneId, id));
      const o = enseigneOuverte(en.horaires, m);
      return { id: en.id, nom: en.nom, active: en.active, ouverte: en.active && o.ouverte, ouvreJusqua: o.jusqua, emballage: en.emballage, consignes: en.consignes,
        plats: carteDeLEnseigne(choix, await this.carte.calculer(tx, e)).map((l) => ({ platId: l.platId, nom: l.nom, nomDansLaCarte: l.nomDansLaCarte, prix: l.prix, disponible: l.disponible, raison: l.raison })) };
    });
  }

  // ---------- Les commandes (A47-F2, F5)
  /**
   * Prend une commande pour une enseigne (téléphone, sur place) : elle porte le nom de l'enseigne, aux prix de l'enseigne, et part sur le même écran de cuisine.
   * Refusée si l'enseigne est fermée à cette heure, ou si un plat n'est pas dans son choix, ou n'est plus disponible.
   */
  async commander(ctx: Contexte, e: string, id: string, p: { canal?: "livraison" | "emporter"; client?: { nom?: string; telephone?: string }; lignes: { platId: string; quantite?: number; options?: string[]; note?: string }[] }) {
    if (!p.lignes?.length) throw invalide("commande-vide", "Ajoutez au moins un plat à la commande.");
    return dans(this.base, ctx, e, APP, "marques-virtuelles.commander", async (tx) => {
      const en = await this.enseigne(tx, e, id);
      if (!en.active) throw conflit("enseigne-inactive", `L'enseigne « ${en.nom} » est désactivée.`);
      const o = enseigneOuverte(en.horaires, momentLocal(new Date(), (await etablissement(tx, e)).fuseau));
      if (!o.ouverte) throw conflit("enseigne-fermee", `L'enseigne « ${en.nom} » est fermée à cette heure.`);
      const prix = new Map((await tx.select().from(platsDEnseigne).where(eq(platsDEnseigne.enseigneId, id))).map((x) => [x.platId, x.prix]));
      for (const l of p.lignes) if (!prix.has(l.platId)) throw invalide("plat-hors-enseigne", `Un des plats ne fait pas partie de la carte de « ${en.nom} ».`, { platId: l.platId });
      const r = await creerCommandeExterne(tx, this.moteur, { compteId: ctx.compteId, etablissementId: e, canal: p.canal ?? "livraison", enseigne: en.nom, client: p.client, membreId: ctx.membreId,
        lignes: p.lignes.map((l) => ({ platId: l.platId, quantite: l.quantite ?? 1, options: l.options, note: l.note, prix: prix.get(l.platId) })) });
      await noter(tx, ctx, "marques.commande.prise", { etablissementId: e, cible: en.nom, donnees: { commandeId: r.commandeId } });
      await this.evenements.publier(tx, ctx.compteId, "marques-virtuelles", "marques-virtuelles.commande.recue", { etablissementId: e, donnees: { enseigneId: id, enseigne: en.nom, commandeId: r.commandeId, numero: r.numero } });
      return { ...r, enseigne: en.nom };
    });
  }
  /**
   * Les bons de la cuisine (ceux de l'Écran cuisine, inchangés) avec l'enseigne et la plateforme de chaque commande, et les consignes d'emballage de l'enseigne (A47-F5, A47-F6).
   * Tout arrive sur le même écran : c'est ce même écran qui montre le nom de l'enseigne en gros.
   */
  async bons(ctx: Contexte, e: string, o: { poste?: string } = {}) {
    const bons = await this.moteur.bons(ctx, e, o);
    return dans(this.base, ctx, e, APP, "marques-virtuelles.voir", async (tx) => {
      const ids = [...new Set(bons.map((b) => b.commandeId))];
      const cs = ids.length ? await tx.select({ id: commandes.id, enseigne: commandes.enseigne, origine: commandes.origine }).from(commandes).where(inArray(commandes.id, ids)) : [];
      const es = await tx.select().from(enseignes).where(eq(enseignes.etablissementId, e));
      return bons.map((b) => {
        const c = cs.find((x) => x.id === b.commandeId), en = c?.enseigne ? es.find((x) => x.nom === c.enseigne) : undefined;
        return { ...b, enseigne: c?.enseigne ?? null, origine: c?.origine ?? null, emballage: en?.emballage ?? null, consignes: en?.consignes ?? null };
      });
    });
  }

  // ---------- Les chiffres (A47-F3)
  /** Les chiffres ventilés par enseigne. Le total est celui du restaurant : même calcul que Chiffres. */
  async chiffres(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}) {
    return dans(this.base, ctx, e, APP, "marques-virtuelles.voir", async (tx) => {
      const etab = await etablissement(tx, e), periode = lirePeriode(q, etab.fuseau), lus = await chargerCommandes(tx, etab, periode);
      const par = lus.length ? new Map((await tx.select({ id: commandes.id, enseigne: commandes.enseigne }).from(commandes).where(inArray(commandes.id, lus.map((c) => c.id)))).map((x) => [x.id, x.enseigne])) : new Map<string, string | null>();
      const noms = (await tx.select({ nom: enseignes.nom }).from(enseignes).where(eq(enseignes.etablissementId, e))).map((x) => x.nom);
      return { periode, monnaie: etab.monnaie, ...parEnseigne(lus.map((c) => ({ ...c, enseigne: par.get(c.id) ?? null })), noms, { ...reperes(etab), periode }) };
    });
  }
}
