/** L'Écran commande prête (A17) et l'Écran du passe (A23) : deux lectures des lignes de commande, sans rien de plus à saisir en cuisine. */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { dans, etablissement } from "../salle/outils.js";
import { commandes, lignes, tables } from "../salle/schema.js";
import { APPS, reglagesDe, remettreDans } from "./outils.js";
import { venteReglages } from "./schema.js";
import { calculerPasse, colonnes, prenomDe } from "./vue.js";

export interface ReglagesEcran { afficher: "numero" | "prenom"; son: boolean }
const lireEcran = (brut: Record<string, unknown>): ReglagesEcran => ({ afficher: brut.afficher === "prenom" ? "prenom" : "numero", son: brut.son === true });

export class Ecrans {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {}

  // ---------- Écran commande prête
  /** Les commandes à emporter et au comptoir qui sont en cuisine, rangées en deux colonnes. */
  private async colonnesDans(tx: Tx, e: string, afficher: "numero" | "prenom") {
    const cs = await tx.select({ id: commandes.id, numero: commandes.numero, clientNom: commandes.clientNom }).from(commandes)
      .where(and(eq(commandes.etablissementId, e), isNull(commandes.fermeeLe), isNull(commandes.refuseeLe), inArray(commandes.canal, ["emporter", "comptoir"])));
    const ls = cs.length ? await tx.select({ commandeId: lignes.commandeId, etat: lignes.etat, envoyeeLe: lignes.envoyeeLe, preteLe: lignes.preteLe }).from(lignes).where(inArray(lignes.commandeId, cs.map((c) => c.id))) : [];
    return colonnes(cs.map((c) => ({ ...c, lignes: ls.filter((l) => l.commandeId === c.id) })), afficher);
  }
  /** L'établissement que désigne le jeton de l'écran. Un jeton inconnu ne dit rien de plus. */
  private async parJeton<T>(jeton: string, fn: (tx: Tx, o: { compteId: string; etablissementId: string }) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id FROM etablissement_de_l_ecran(${jeton})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string } | undefined;
    if (!x) throw introuvable("Cet écran");
    return this.base.pourCompte(x.compte_id, async (tx) => { await exigerAppActive(tx, x.etablissement_id, APPS.prete.cle, APPS.prete.nom); return fn(tx, { compteId: x.compte_id, etablissementId: x.etablissement_id }); });
  }
  /**
   * Ce que montre l'écran, en salle, à tout le monde : deux colonnes, et pour chaque commande son numéro ou un prénom.
   * Rien d'autre ne sort d'ici : ni plat, ni montant, ni nom entier, ni téléphone (règle A17-R1).
   */
  async ecran(jeton: string) {
    return this.parJeton(jeton, async (tx, o) => {
      const e = await etablissement(tx, o.etablissementId), r = lireEcran((await reglagesDe(tx, o.compteId, o.etablissementId)).ecran);
      const c = await this.colonnesDans(tx, o.etablissementId, r.afficher);
      return { restaurant: { nom: e.nom, teinte: e.teinteClients, logo: e.logo, langue: e.langue }, afficher: r.afficher, son: r.son,
        enPreparation: c.enPreparation.map((x) => ({ affiche: x.affiche })), pretes: c.pretes.map((x) => ({ affiche: x.affiche, depuis: x.depuis })) };
    });
  }
  /** L'établissement d'un écran, pour son flux temps réel. */
  etablissementDe(jeton: string): Promise<string> { return this.parJeton(jeton, async (_tx, o) => o.etablissementId); }

  /** Côté équipe : les mêmes colonnes avec l'identifiant de chaque commande (pour la marquer retirée), l'adresse de l'écran et ses réglages. */
  async pretes(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.prete, null, async (tx) => {
      const rg = await reglagesDe(tx, ctx.compteId, e), r = lireEcran(rg.ecran);
      return { jeton: rg.jetonEcran, reglages: r, ...(await this.colonnesDans(tx, e, r.afficher)) };
    });
  }
  async reglerEcran(ctx: Contexte, e: string, m: { afficher?: string; son?: boolean }): Promise<ReglagesEcran> {
    if (m.afficher !== undefined && m.afficher !== "numero" && m.afficher !== "prenom") throw invalide("affichage-inconnu", "Choisissez d'afficher le numéro de la commande ou le prénom du client.");
    return dans(this.base, ctx, e, APPS.prete, "ecran-commande-prete.regler", async (tx) => {
      const rg = await reglagesDe(tx, ctx.compteId, e, { verrou: true });
      const r = lireEcran({ ...rg.ecran, ...(m.afficher !== undefined && { afficher: m.afficher }), ...(m.son !== undefined && { son: m.son }) });
      await tx.update(venteReglages).set({ ecran: { ...r } }).where(eq(venteReglages.etablissementId, e));
      return r;
    });
  }
  /** Le client a pris sa commande : elle disparaît de l'écran (A17-F5). */
  async retirer(ctx: Contexte, e: string, commandeId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.prete, "ecran-commande-prete.retirer", async (tx) => {
      const c = await remettreDans(tx, e, commandeId);
      await this.evenements.publier(tx, ctx.compteId, "ecran-commande-prete", "ecran-commande-prete.commande.retiree", { etablissementId: e, donnees: { commandeId, numero: c.numero, par: ctx.membreId } });
    });
  }

  // ---------- Écran du passe
  /** Le passe : par table ou par commande à emporter, tous postes confondus, ce qui est prêt, ce qui manque et à quel poste, dans l'ordre de départ. */
  async passe(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.passe, "ecran-du-passe.voir", async (tx) => {
      const ls = await tx.select({ l: lignes, numero: commandes.numero, canal: commandes.canal, allergies: commandes.allergies, client: commandes.clientNom, table: tables.nom }).from(lignes)
        .innerJoin(commandes, eq(commandes.id, lignes.commandeId)).leftJoin(tables, eq(tables.id, commandes.tableId))
        .where(and(eq(commandes.etablissementId, e), isNull(commandes.fermeeLe), inArray(lignes.etat, ["envoyee", "en-preparation", "prete"]))).orderBy(lignes.envoyeeLe, lignes.creeLe);
      const cs = new Map(ls.map((x) => [x.l.commandeId, { id: x.l.commandeId, numero: x.numero, canal: x.canal, table: x.table, client: prenomDe(x.client) || null, allergies: x.allergies }]));
      return calculerPasse([...cs.values()], ls.map(({ l }) => ({ id: l.id, commandeId: l.commandeId, envoi: l.envoi, nom: l.nom, quantite: l.quantite, options: l.options.map((o) => o.nom), note: l.note, poste: l.poste, etat: l.etat, envoyeeLe: l.envoyeeLe, preteLe: l.preteLe })));
    });
  }
}
