/**
 * La Paie (A30) : préparer les éléments de paie du mois sans ressaisie, les contrôler, clôturer le mois, les exporter.
 * Les heures, les congés et les pourboires viennent du Pointage et de l'Équipe : on les appelle, on ne les recalcule pas.
 * Feedy ne calcule pas les fiches de paie (règle A30-R1).
 */
import { and, desc, eq, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Equipe } from "../equipe/equipe.js";
import { fiches } from "../equipe/schema.js";
import type { Pointages } from "../equipe/pointage.js";
import { jourLocal } from "../equipe/temps.js";
import { dans, etablissement } from "../salle/outils.js";
import { type Anomalie, assembler, bornesDuMois, controler, type Entree, estMois, exporter, FORMAT_GENERIQUE, moisTermine, type Recapitulatif } from "./paie.calcul.js";
import { paieClotures, paieReglages, paieVariables, type SorteVariable } from "./schema.js";

const APP = { cle: "paie", nom: "La Paie" };
const SORTES: SorteVariable[] = ["nuit", "ferie", "repas", "prime"];
const SANS_NOM = { nuit: "heures de nuit (en minutes)", ferie: "jours fériés travaillés", repas: "repas", prime: "primes (en centimes)" };

interface Cloture { id: number; sorte: "cloture" | "reouverture"; motif: string | null; recapitulatif: unknown; par: string | null; le: Date }
type Fichier = { nom: string; csv: string; format: typeof FORMAT_GENERIQUE; provisoire: boolean; mois: string };

export class Paie {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly pointage: Pointages, private readonly equipe: Equipe) {}

  private mois(m: string): string {
    if (!estMois(m)) throw invalide("mois-invalide", "Indiquez le mois sous la forme 2026-11.");
    return m;
  }
  /** L'état d'un mois : la dernière ligne de la table des clôtures qui le concerne. */
  private async derniere(tx: Tx, e: string, mois: string): Promise<Cloture | undefined> {
    const [c] = await tx.select().from(paieClotures).where(and(eq(paieClotures.etablissementId, e), eq(paieClotures.mois, mois))).orderBy(desc(paieClotures.id)).limit(1);
    return c;
  }
  private async exigerOuvert(tx: Tx, e: string, mois: string): Promise<void> {
    const c = await this.derniere(tx, e, mois);
    if (c?.sorte === "cloture") throw conflit("mois-cloture", `Le mois ${mois} est clôturé : plus rien ne s'y modifie. Rouvrez-le d'abord, en disant pourquoi.`, { mois });
  }

  // ---------- Réglages
  async reglages(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "paie.voir", async (tx) => {
      const [r] = await tx.select().from(paieReglages).where(eq(paieReglages.etablissementId, e));
      return { prestataire: r?.prestataire ?? null, format: r?.format ?? "generique", formats: [FORMAT_GENERIQUE.nom] };
    });
  }
  /** Le prestataire de paie (un nom, pour mémoire) et le format d'export. Seul le format générique existe : les formats des prestataires ne sont pas connus. */
  async regler(ctx: Contexte, e: string, p: { prestataire?: string | null; format?: string }): Promise<void> {
    if (p.format !== undefined && p.format !== "generique") throw invalide("format-inconnu", "Seul le format générique existe pour l'instant. Les formats des prestataires de paie s'ajouteront quand l'un d'eux sera choisi.");
    await dans(this.base, ctx, e, APP, "paie.gerer", async (tx) => {
      const prestataire = p.prestataire === undefined ? undefined : p.prestataire?.trim() || null;
      await tx.insert(paieReglages).values({ compteId: ctx.compteId, etablissementId: e, prestataire: prestataire ?? null, format: "generique" })
        .onConflictDoUpdate({ target: paieReglages.etablissementId, set: { ...(prestataire !== undefined && { prestataire }) } });
      await noter(tx, ctx, "paie.reglages", { etablissementId: e, donnees: { prestataire: prestataire ?? undefined } });
    });
  }

  // ---------- Les variables du mois, saisies à la main
  /** Ce que les heures pointées ne disent pas : heures de nuit, jours fériés travaillés, repas, primes. Modifiable tant que le mois n'est pas clôturé. */
  async ajouterVariable(ctx: Contexte, e: string, v: { ficheId: string; mois: string; sorte: SorteVariable; quantite: number; libelle?: string }): Promise<string> {
    this.mois(v.mois);
    if (!SORTES.includes(v.sorte)) throw invalide("sorte-inconnue", `Cette variable n'existe pas. Variables possibles : ${SORTES.map((s) => `${s} (${SANS_NOM[s]})`).join(", ")}.`);
    if (!Number.isSafeInteger(v.quantite) || v.quantite < 0) throw invalide("quantite-invalide", "Indiquez une quantité entière, positive ou nulle.");
    return dans(this.base, ctx, e, APP, "paie.gerer", async (tx) => {
      await this.exigerOuvert(tx, e, v.mois);
      const [f] = await tx.select({ id: fiches.id }).from(fiches).where(and(eq(fiches.id, v.ficheId), eq(fiches.etablissementId, e)));
      if (!f) throw introuvable("Cette personne");
      const [x] = await tx.insert(paieVariables).values({ compteId: ctx.compteId, etablissementId: e, ficheId: v.ficheId, mois: v.mois, sorte: v.sorte, quantite: v.quantite, libelle: v.libelle?.trim() || null, par: ctx.membreId }).returning({ id: paieVariables.id });
      await noter(tx, ctx, "paie.variable.ajoutee", { etablissementId: e, cible: v.mois, donnees: { ficheId: v.ficheId, sorte: v.sorte, quantite: v.quantite } });
      return x!.id;
    });
  }
  async supprimerVariable(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "paie.gerer", async (tx) => {
      const [v] = await tx.select().from(paieVariables).where(and(eq(paieVariables.id, id), eq(paieVariables.etablissementId, e)));
      if (!v) throw introuvable("Cette variable");
      await this.exigerOuvert(tx, e, v.mois);
      await tx.delete(paieVariables).where(eq(paieVariables.id, id));
      await noter(tx, ctx, "paie.variable.retiree", { etablissementId: e, cible: v.mois, donnees: { ficheId: v.ficheId, sorte: v.sorte, quantite: v.quantite } });
    });
  }
  async variables(ctx: Contexte, e: string, mois: string) {
    this.mois(mois);
    return dans(this.base, ctx, e, APP, "paie.voir", (tx) => tx.select().from(paieVariables).where(and(eq(paieVariables.etablissementId, e), eq(paieVariables.mois, mois))).orderBy(paieVariables.creeLe));
  }

  // ---------- Ce que les autres apps savent du mois
  /**
   * Celui qui peut voir la paie voit les heures validées, les congés et les pourboires qui la composent : on lui ouvre ces lectures, et elles seules,
   * pour cet appel. Le taux horaire et le reste de la fiche ne sortent pas.
   */
  private elargi(ctx: Contexte): Contexte { return { ...ctx, droits: new Set([...ctx.droits, "pointage.valider", "equipe.gerer"]) }; }

  private async entree(ctx: Contexte, e: string, mois: string): Promise<Entree> {
    const c = this.elargi(ctx), { premier, dernier, lundis } = bornesDuMois(mois);
    const heures = await this.pointage.heuresValidees(c, e, mois);
    const equipe = await this.equipe.liste(c, e);
    const pointages: Entree["pointages"] = [];
    for (const lundi of lundis)
      for (const fe of (await this.pointage.feuilles(c, e, lundi)).feuilles)
        for (const p of fe.pointages) if (p.jour >= premier && p.jour <= dernier) pointages.push({ ficheId: fe.ficheId, jour: p.jour, valide: p.valide, enCours: p.enCours });
    const conges = (await this.equipe.conges(c, e)).map((x) => ({ ficheId: x.ficheId, sorte: x.sorte, du: x.du, au: x.au, statut: x.statut }));
    const tips = await this.equipe.pourboires(c, e, { du: premier, au: dernier });
    const variables = await this.base.pourCompte(ctx.compteId, (tx) => tx.select().from(paieVariables).where(and(eq(paieVariables.etablissementId, e), eq(paieVariables.mois, mois))));
    return {
      mois,
      heures: heures.personnes.map((p) => ({ ficheId: p.ficheId, nom: p.nom, minutes: p.minutes, supplementaires: p.supplementaires, jours: p.jours })),
      fiches: equipe.map((f) => ({ ficheId: f.id, nom: f.nom, contrat: "contrat" in f ? (f.contrat as string | null) : null })),
      pointages, conges, pourboires: "parts" in tips ? tips.parts.map((p) => ({ ficheId: p.ficheId, part: p.part })) : [],
      variables: variables.map((v) => ({ ficheId: v.ficheId, sorte: v.sorte, quantite: v.quantite })),
    };
  }

  // ---------- Le récapitulatif, le contrôle
  /** L'état du mois : ouvert, ou clôturé (avec qui et quand). */
  private etat(c: Cloture | undefined) { return c?.sorte === "cloture" ? { cloture: true as const, clotureLe: c.le, cloturePar: c.par } : { cloture: false as const }; }

  /**
   * Le récapitulatif du mois par employé (A30-F1, A30-F3) : heures normales et supplémentaires, jours travaillés, absences et congés, pourboires,
   * plus les variables saisies. Un mois clôturé rend le récapitulatif figé à la clôture, jamais un nouveau calcul.
   */
  async recapitulatif(ctx: Contexte, e: string, mois: string): Promise<Recapitulatif & { cloture: boolean; clotureLe?: Date; cloturePar?: string | null; anomalies: Anomalie[] }> {
    this.mois(mois);
    const c = await dans(this.base, ctx, e, APP, "paie.voir", (tx) => this.derniere(tx, e, mois));
    if (c?.sorte === "cloture") { const f = c.recapitulatif as { recapitulatif: Recapitulatif; anomalies: Anomalie[] }; return { ...f.recapitulatif, anomalies: f.anomalies, ...this.etat(c) }; }
    const entree = await this.entree(ctx, e, mois);
    return { ...assembler(entree), anomalies: controler(entree), cloture: false };
  }
  /** Le contrôle avant l'envoi (A30-F4) : ce qu'il faut régler. Les anomalies bloquantes empêchent la clôture ; les autres sont des avertissements. */
  async controle(ctx: Contexte, e: string, mois: string) {
    const r = await this.recapitulatif(ctx, e, mois);
    return { mois, cloture: r.cloture, pret: !r.anomalies.some((a) => a.bloquante), anomalies: r.anomalies };
  }

  // ---------- Clôture
  /**
   * Clôture le mois (A30-F5) : le récapitulatif est figé, les variables ne bougent plus. Refusée tant que le mois n'est pas terminé ou qu'une anomalie bloquante reste.
   * Feedy ne peut pas empêcher le Pointage d'être corrigé après coup : c'est le récapitulatif figé qui part au prestataire, et la réouverture est notée.
   */
  async cloturer(ctx: Contexte, e: string, mois: string, o: { maintenant?: Date } = {}): Promise<{ mois: string; lignes: number }> {
    this.mois(mois);
    const fuseau = await dans(this.base, ctx, e, APP, "paie.cloturer", async (tx) => (await etablissement(tx, e)).fuseau);
    if (!moisTermine(mois, jourLocal(o.maintenant ?? new Date(), fuseau))) throw conflit("mois-en-cours", `Le mois ${mois} n'est pas terminé. Clôturez-le à partir du premier jour du mois suivant.`);
    const entree = await this.entree(ctx, e, mois), anomalies = controler(entree), bloquantes = anomalies.filter((a) => a.bloquante);
    if (bloquantes.length) throw conflit("anomalies-bloquantes", `Le mois ne peut pas être clôturé : ${bloquantes.length} anomalie${bloquantes.length > 1 ? "s" : ""} à régler. ${bloquantes[0]!.message}`, { anomalies: bloquantes });
    const recapitulatif = assembler(entree);
    return dans(this.base, ctx, e, APP, "paie.cloturer", async (tx) => {
      await tx.execute(sqlVerrou(e, mois));
      await this.exigerOuvert(tx, e, mois);
      await tx.insert(paieClotures).values({ compteId: ctx.compteId, etablissementId: e, mois, sorte: "cloture", recapitulatif: { recapitulatif, anomalies }, par: ctx.membreId });
      await noter(tx, ctx, "paie.mois.cloture", { etablissementId: e, cible: mois, donnees: { personnes: recapitulatif.lignes.length, avertissements: anomalies.length } });
      await this.evenements.publier(tx, ctx.compteId, "paie", "paie.mois.cloture", { etablissementId: e, donnees: { mois } });
      return { mois, lignes: recapitulatif.lignes.length };
    });
  }
  /** Rouvre un mois clôturé. Le motif est obligatoire et gardé. Il faudra le clôturer de nouveau : un nouveau récapitulatif sera figé. */
  async rouvrir(ctx: Contexte, e: string, mois: string, motif: string): Promise<void> {
    this.mois(mois);
    if (!motif?.trim()) throw invalide("motif-manquant", "Dites pourquoi vous rouvrez ce mois : la raison est gardée.");
    await dans(this.base, ctx, e, APP, "paie.cloturer", async (tx) => {
      await tx.execute(sqlVerrou(e, mois));
      if ((await this.derniere(tx, e, mois))?.sorte !== "cloture") throw conflit("mois-ouvert", `Le mois ${mois} n'est pas clôturé.`);
      await tx.insert(paieClotures).values({ compteId: ctx.compteId, etablissementId: e, mois, sorte: "reouverture", motif: motif.trim(), par: ctx.membreId });
      await noter(tx, ctx, "paie.mois.rouvert", { etablissementId: e, cible: mois, donnees: { motif: motif.trim() } });
      await this.evenements.publier(tx, ctx.compteId, "paie", "paie.mois.rouvert", { etablissementId: e, donnees: { mois, motif: motif.trim() } });
    });
  }
  /** L'historique des clôtures et des réouvertures d'un mois. */
  async historique(ctx: Contexte, e: string, mois: string) {
    this.mois(mois);
    return dans(this.base, ctx, e, APP, "paie.voir", async (tx) =>
      (await tx.select({ sorte: paieClotures.sorte, motif: paieClotures.motif, par: paieClotures.par, le: paieClotures.le }).from(paieClotures).where(and(eq(paieClotures.etablissementId, e), eq(paieClotures.mois, mois))).orderBy(paieClotures.id)));
  }

  // ---------- Export
  /**
   * Le fichier du mois (A30-F2) au format générique. Un mois clôturé part tel qu'il a été figé ; un mois ouvert part en « provisoire », et seulement sans anomalie bloquante.
   * Aucun format de prestataire de paie n'est écrit : on ne les connaît pas, et le critère A30-C1 (accepté sans retouche) ne peut être vérifié qu'avec l'un d'eux.
   */
  async exporter(ctx: Contexte, e: string, mois: string): Promise<Fichier> {
    const r = await this.recapitulatif(ctx, e, mois);
    if (!r.cloture) {
      const bloquantes = r.anomalies.filter((a) => a.bloquante);
      if (bloquantes.length) throw conflit("anomalies-bloquantes", `Le fichier ne peut pas partir : ${bloquantes.length} anomalie${bloquantes.length > 1 ? "s" : ""} à régler. ${bloquantes[0]!.message}`, { anomalies: bloquantes });
    }
    await dans(this.base, ctx, e, APP, "paie.voir", (tx) => noter(tx, ctx, "paie.export", { etablissementId: e, cible: mois, donnees: { provisoire: !r.cloture } }));
    return { mois, nom: `paie-${mois}${r.cloture ? "" : "-provisoire"}.csv`, csv: exporter(r), format: FORMAT_GENERIQUE, provisoire: !r.cloture };
  }
}

const sqlVerrou = (e: string, mois: string) => sql`SELECT pg_advisory_xact_lock(hashtext(${`paie:${e}:${mois}`}))`;
