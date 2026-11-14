/**
 * Les Dépenses (A39) : ce qui sort, pour voir la marge réelle. Charges fixes et variables, charges qui reviennent, factures de fournisseurs reprises des Achats,
 * résultat du mois, seuil de rentabilité, prévision de trésorerie. C'est un outil de pilotage, pas la comptabilité officielle (règle A39-R2).
 * Les ventes viennent des Chiffres, les matières des achats reçus, le personnel de la paie saisie ou du coût du planning : un chiffre est le même partout.
 */
import { and, asc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { boolean, date, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { type CreneauCalc, coutPlanning } from "../equipe/planning.calcul.js";
import { creneaux, fiches } from "../equipe/schema.js";
import { instant } from "../equipe/temps.js";
import type { Chiffres } from "../gestion/chiffres.js";
import type { Etablissement } from "../gestion/lecture.js";
import { ajouterJours, momentLocal } from "../gestion/periode.js";
import { dans, etablissement } from "../salle/outils.js";
import { fournisseurs } from "../stocks/schema.js";
import { achatsRecus } from "./donnees.js";
import {
  CATEGORIES_PAR_DEFAUT, type CategorieLue, calculerResultat, chargesDuMois, type ChargeLue, type Frequence, joursDuMois, moisDe, moisPrecedent, moisValide, periodeDuMois, projeterTresorerie, type RecurrenteLue, type SorteCharge,
  seuilDeRentabilite,
} from "./depenses.calcul.js";
import { APPS_QUOTIDIEN } from "./manifestes.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const categoriesT = pgTable("dep_categories", { id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), nom: text("nom").notNull(), sorte: text("sorte").$type<SorteCharge>().notNull(), actif: boolean("actif").notNull().default(true) });
const recurrentesT = pgTable("dep_recurrentes", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), categorieId: uuid("categorie_id").notNull(), libelle: text("libelle").notNull(),
  montant: integer("montant").notNull(), frequence: text("frequence").$type<Frequence>().notNull(), jourDuMois: integer("jour_du_mois").notNull().default(1), debut: date("debut").notNull(), fin: date("fin"), actif: boolean("actif").notNull().default(true),
});
const chargesT = pgTable("dep_charges", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), categorieId: uuid("categorie_id").notNull(), libelle: text("libelle").notNull(),
  montant: integer("montant").notNull(), jour: date("jour").notNull(), justificatif: text("justificatif"), creePar: uuid("cree_par"), creeLe: le("cree_le").notNull().defaultNow(), supprimeLe: le("supprime_le"),
});
const personnelT = pgTable("dep_personnel", { etablissementId: uuid("etablissement_id").notNull(), mois: text("mois").notNull(), compteId: uuid("compte_id").notNull(), montant: integer("montant").notNull() }, (t) => [primaryKey({ columns: [t.etablissementId, t.mois] })]);
const reglagesT = pgTable("dep_reglages", { etablissementId: uuid("etablissement_id").primaryKey(), compteId: uuid("compte_id").notNull(), solde: integer("solde"), soldeLe: date("solde_le") });
const APP = APPS_QUOTIDIEN.depenses;
export const PILOTAGE = "Outil de pilotage, pas la comptabilité officielle : montants hors taxes, à confronter à ceux de votre comptable.";
const centimes = (v: unknown, champ: string): number => {
  if (!Number.isSafeInteger(v) || (v as number) < 0) throw invalide("montant-invalide", "Indiquez le montant hors taxes en centimes, nombre entier positif ou nul (12,50 € s'écrit 1250).", { champ });
  return v as number;
};
const estJour = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const SEMAINES = 4;

export class Depenses {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly chiffres: Chiffres) {}

  // ---------- Catégories de charges (réglage)
  private async categoriesDans(tx: Tx, ctx: { compteId: string }, e: string): Promise<(CategorieLue & { actif: boolean })[]> {
    let cs = await tx.select().from(categoriesT).where(eq(categoriesT.etablissementId, e));
    if (!cs.length) {
      await tx.insert(categoriesT).values(CATEGORIES_PAR_DEFAUT.map((c) => ({ compteId: ctx.compteId, etablissementId: e, nom: c.nom, sorte: c.sorte }))).onConflictDoNothing();
      cs = await tx.select().from(categoriesT).where(eq(categoriesT.etablissementId, e));
    }
    return cs.sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((c) => ({ id: c.id, nom: c.nom, sorte: c.sorte, actif: c.actif }));
  }
  async categories(ctx: Contexte, e: string) { return dans(this.base, ctx, e, APP, "depenses.voir", (tx) => this.categoriesDans(tx, ctx, e)); }
  async creerCategorie(ctx: Contexte, e: string, p: { nom: string; sorte: SorteCharge }): Promise<{ id: string }> {
    if (!p.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom à la catégorie : « Loyer », « Énergie »…", { champ: "nom" });
    if (p.sorte !== "fixe" && p.sorte !== "variable") throw invalide("sorte-inconnue", "Une charge est fixe (identique chaque mois) ou variable (elle suit l'activité).", { champ: "sorte" });
    return dans(this.base, ctx, e, APP, "depenses.regler", async (tx) => {
      await this.categoriesDans(tx, ctx, e);
      const [c] = await tx.insert(categoriesT).values({ compteId: ctx.compteId, etablissementId: e, nom: p.nom.trim(), sorte: p.sorte }).onConflictDoNothing().returning({ id: categoriesT.id });
      if (!c) throw conflit("categorie-existe", `La catégorie « ${p.nom.trim()} » existe déjà.`, { champ: "nom" });
      return c;
    });
  }
  async modifierCategorie(ctx: Contexte, e: string, id: string, p: { nom?: string; sorte?: SorteCharge; actif?: boolean }): Promise<void> {
    if (p.nom !== undefined && !p.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à la catégorie.", { champ: "nom" });
    if (p.sorte !== undefined && p.sorte !== "fixe" && p.sorte !== "variable") throw invalide("sorte-inconnue", "Une charge est fixe ou variable.", { champ: "sorte" });
    await dans(this.base, ctx, e, APP, "depenses.regler", async (tx) => {
      const [c] = await tx.select().from(categoriesT).where(and(eq(categoriesT.id, id), eq(categoriesT.etablissementId, e)));
      if (!c) throw introuvable("Cette catégorie");
      const nom = p.nom?.trim() ?? c.nom;
      const [autre] = nom === c.nom ? [] : await tx.select({ id: categoriesT.id }).from(categoriesT).where(and(eq(categoriesT.etablissementId, e), eq(categoriesT.nom, nom)));
      if (autre) throw conflit("categorie-existe", `La catégorie « ${nom} » existe déjà.`, { champ: "nom" });
      await tx.update(categoriesT).set({ nom, sorte: p.sorte ?? c.sorte, actif: p.actif ?? c.actif }).where(eq(categoriesT.id, id));
    });
  }
  private async categorieActive(tx: Tx, e: string, id: string) {
    const [c] = await tx.select().from(categoriesT).where(and(eq(categoriesT.id, id), eq(categoriesT.etablissementId, e)));
    if (!c) throw introuvable("Cette catégorie");
    if (!c.actif) throw conflit("categorie-desactivee", `La catégorie « ${c.nom} » est désactivée. Réactivez-la ou choisissez-en une autre.`);
    return c;
  }

  // ---------- Charges saisies (A39-F1) et charges qui reviennent (A39-F5)
  /** Une charge, hors taxes. `justificatif` : l'identifiant de la photo déposée dans les fichiers (A39-F6). */
  async saisirCharge(ctx: Contexte, e: string, p: { categorieId: string; libelle: string; montant: number; jour?: string; justificatif?: string | null }, maintenant = new Date()): Promise<{ id: string }> {
    if (!p.libelle?.trim()) throw invalide("libelle-manquant", "Écrivez ce que c'est : « Facture d'électricité d'octobre »…", { champ: "libelle" });
    const montant = centimes(p.montant, "montant");
    if (p.jour !== undefined && !estJour(p.jour)) throw invalide("date-invalide", "Indiquez la date sous la forme 2026-11-14.", { champ: "jour" });
    return dans(this.base, ctx, e, APP, "depenses.saisir", async (tx) => {
      const etab = await etablissement(tx, e), c = await this.categorieActive(tx, e, p.categorieId), jour = p.jour ?? momentLocal(maintenant, etab.fuseau).date;
      const [x] = await tx.insert(chargesT).values({ compteId: ctx.compteId, etablissementId: e, categorieId: c.id, libelle: p.libelle.trim(), montant, jour, justificatif: p.justificatif?.trim() || null, creePar: ctx.membreId }).returning({ id: chargesT.id });
      await noter(tx, ctx, "depenses.charge.saisie", { etablissementId: e, cible: p.libelle.trim(), donnees: { montant, categorie: c.nom, jour } });
      await this.evenements.publier(tx, ctx.compteId, "depenses", "depenses.charge.saisie", { etablissementId: e, donnees: { chargeId: x!.id, montant, categorie: c.nom } });
      return x!;
    });
  }
  /** Met une charge à la corbeille : elle ne compte plus, mais on peut la remettre. */
  async supprimerCharge(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "depenses.saisir", async (tx) => {
      const [c] = await tx.update(chargesT).set({ supprimeLe: new Date() }).where(and(eq(chargesT.id, id), eq(chargesT.etablissementId, e), isNull(chargesT.supprimeLe))).returning({ libelle: chargesT.libelle, montant: chargesT.montant });
      if (!c) throw introuvable("Cette charge");
      await noter(tx, ctx, "depenses.charge.supprimee", { etablissementId: e, cible: c.libelle, donnees: { montant: c.montant } });
    });
  }
  async restaurerCharge(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "depenses.saisir", async (tx) => {
      const [c] = await tx.update(chargesT).set({ supprimeLe: null }).where(and(eq(chargesT.id, id), eq(chargesT.etablissementId, e))).returning({ libelle: chargesT.libelle });
      if (!c) throw introuvable("Cette charge");
      await noter(tx, ctx, "depenses.charge.restauree", { etablissementId: e, cible: c.libelle });
    });
  }
  private async recurrentesLues(tx: Tx, e: string): Promise<RecurrenteLue[]> {
    return (await tx.select().from(recurrentesT).where(and(eq(recurrentesT.etablissementId, e), eq(recurrentesT.actif, true)))).map((r) => ({ id: r.id, categorieId: r.categorieId, libelle: r.libelle, montant: r.montant, frequence: r.frequence, jourDuMois: r.jourDuMois, debut: r.debut, fin: r.fin }));
  }
  /** Une charge qui revient (loyer, énergie, assurance, abonnement) : elle entre d'elle-même dans chaque mois concerné, sans ressaisie. */
  async creerRecurrente(ctx: Contexte, e: string, p: { categorieId: string; libelle: string; montant: number; frequence: Frequence; jourDuMois?: number; debut: string; fin?: string | null }): Promise<{ id: string }> {
    if (!p.libelle?.trim()) throw invalide("libelle-manquant", "Écrivez ce que c'est : « Loyer du local »…", { champ: "libelle" });
    const montant = centimes(p.montant, "montant");
    if (!["mensuelle", "trimestrielle", "annuelle"].includes(p.frequence)) throw invalide("frequence-inconnue", "Choisissez : mensuelle, trimestrielle ou annuelle.", { champ: "frequence" });
    const jourDuMois = p.jourDuMois ?? 1;
    if (!Number.isInteger(jourDuMois) || jourDuMois < 1 || jourDuMois > 28) throw invalide("jour-invalide", "Le jour du mois va de 1 à 28 (pour que chaque mois l'ait).", { champ: "jourDuMois" });
    if (!estJour(p.debut)) throw invalide("date-invalide", "Indiquez la date de début sous la forme 2026-01-01.", { champ: "debut" });
    if (p.fin !== undefined && p.fin !== null && (!estJour(p.fin) || p.fin < p.debut)) throw invalide("date-invalide", "La fin doit être une date après le début.", { champ: "fin" });
    return dans(this.base, ctx, e, APP, "depenses.regler", async (tx) => {
      const c = await this.categorieActive(tx, e, p.categorieId);
      const [x] = await tx.insert(recurrentesT).values({ compteId: ctx.compteId, etablissementId: e, categorieId: c.id, libelle: p.libelle.trim(), montant, frequence: p.frequence, jourDuMois, debut: p.debut, fin: p.fin ?? null }).returning({ id: recurrentesT.id });
      await noter(tx, ctx, "depenses.recurrente.creee", { etablissementId: e, cible: p.libelle.trim(), donnees: { montant, frequence: p.frequence } });
      return x!;
    });
  }
  async modifierRecurrente(ctx: Contexte, e: string, id: string, p: { libelle?: string; montant?: number; frequence?: Frequence; jourDuMois?: number; fin?: string | null; actif?: boolean }): Promise<void> {
    if (p.libelle !== undefined && !p.libelle.trim()) throw invalide("libelle-manquant", "Écrivez ce que c'est.", { champ: "libelle" });
    if (p.montant !== undefined) centimes(p.montant, "montant");
    if (p.frequence !== undefined && !["mensuelle", "trimestrielle", "annuelle"].includes(p.frequence)) throw invalide("frequence-inconnue", "Choisissez : mensuelle, trimestrielle ou annuelle.", { champ: "frequence" });
    if (p.jourDuMois !== undefined && (!Number.isInteger(p.jourDuMois) || p.jourDuMois < 1 || p.jourDuMois > 28)) throw invalide("jour-invalide", "Le jour du mois va de 1 à 28.", { champ: "jourDuMois" });
    if (p.fin !== undefined && p.fin !== null && !estJour(p.fin)) throw invalide("date-invalide", "Indiquez la date de fin sous la forme 2026-12-31.", { champ: "fin" });
    await dans(this.base, ctx, e, APP, "depenses.regler", async (tx) => {
      const [r] = await tx.select().from(recurrentesT).where(and(eq(recurrentesT.id, id), eq(recurrentesT.etablissementId, e)));
      if (!r) throw introuvable("Cette charge qui revient");
      if (p.fin && p.fin < r.debut) throw invalide("date-invalide", "La fin doit être une date après le début.", { champ: "fin" });
      await tx.update(recurrentesT).set({ libelle: p.libelle?.trim() ?? r.libelle, montant: p.montant ?? r.montant, frequence: p.frequence ?? r.frequence, jourDuMois: p.jourDuMois ?? r.jourDuMois, fin: p.fin === undefined ? r.fin : p.fin, actif: p.actif ?? r.actif }).where(eq(recurrentesT.id, id));
      await noter(tx, ctx, "depenses.recurrente.modifiee", { etablissementId: e, cible: r.libelle, donnees: { ancienMontant: r.montant, montant: p.montant ?? r.montant, actif: p.actif ?? r.actif } });
    });
  }
  async recurrentes(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "depenses.voir", async (tx) => (await tx.select().from(recurrentesT).where(eq(recurrentesT.etablissementId, e)).orderBy(asc(recurrentesT.libelle)))
      .map((r) => ({ id: r.id, categorieId: r.categorieId, libelle: r.libelle, montant: r.montant, frequence: r.frequence, jourDuMois: r.jourDuMois, debut: r.debut, fin: r.fin, actif: r.actif })));
  }
  /** Les charges d'un mois (saisies et qui reviennent), par catégorie, avec leur total fixe et variable. */
  async charges(ctx: Contexte, e: string, mois?: string, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "depenses.voir", async (tx) => {
      const etab = await etablissement(tx, e), m = this.mois(mois, etab, maintenant), cs = await this.chargesLues(tx, ctx, e, m);
      const somme = (sorte: SorteCharge) => cs.filter((c) => c.sorte === sorte).reduce((s, c) => s + c.montant, 0);
      return { mois: m, monnaie: etab.monnaie, charges: cs, fixes: somme("fixe"), variables: somme("variable"), total: somme("fixe") + somme("variable"), avertissement: PILOTAGE };
    });
  }
  private async chargesLues(tx: Tx, ctx: { compteId: string }, e: string, mois: string) {
    const p = periodeDuMois(mois), categories = await this.categoriesDans(tx, ctx, e);
    const saisies = (await tx.select().from(chargesT).where(and(eq(chargesT.etablissementId, e), isNull(chargesT.supprimeLe), gte(chargesT.jour, p.du), lt(chargesT.jour, ajouterJours(p.au, 1)))))
      .map((c): ChargeLue => ({ id: c.id, categorieId: c.categorieId, libelle: c.libelle, montant: c.montant, jour: c.jour }));
    return chargesDuMois(mois, saisies, await this.recurrentesLues(tx, e), categories);
  }
  private mois(mois: string | undefined, etab: Etablissement, maintenant: Date): string {
    if (mois !== undefined && !moisValide(mois)) throw invalide("mois-invalide", "Indiquez le mois sous la forme 2026-11.", { champ: "mois" });
    return mois ?? moisDe(momentLocal(maintenant, etab.fuseau).date);
  }

  // ---------- Le personnel : la paie saisie, ou le coût du planning
  /** La paie réelle d'un mois, quand on la connaît mieux que le planning. `null` : on retire la saisie, le coût du planning reprend la main. */
  async saisirPersonnel(ctx: Contexte, e: string, mois: string, montant: number | null): Promise<void> {
    if (!moisValide(mois)) throw invalide("mois-invalide", "Indiquez le mois sous la forme 2026-11.", { champ: "mois" });
    if (montant !== null) centimes(montant, "montant");
    await dans(this.base, ctx, e, APP, "depenses.saisir", async (tx) => {
      if (montant === null) await tx.delete(personnelT).where(and(eq(personnelT.etablissementId, e), eq(personnelT.mois, mois)));
      else await tx.insert(personnelT).values({ compteId: ctx.compteId, etablissementId: e, mois, montant }).onConflictDoUpdate({ target: [personnelT.etablissementId, personnelT.mois], set: { montant } });
      await noter(tx, ctx, "depenses.personnel.saisi", { etablissementId: e, cible: mois, donnees: { montant } });
    });
  }
  private async personnelDuMois(tx: Tx, etab: Etablissement, mois: string) {
    const [s] = await tx.select().from(personnelT).where(and(eq(personnelT.etablissementId, etab.id), eq(personnelT.mois, mois)));
    if (s) return { montant: s.montant, source: "saisie" as const, detail: {} as Record<string, number>, sansTaux: [] as string[] };
    const p = periodeDuMois(mois);
    const cs = await tx.select().from(creneaux).where(and(eq(creneaux.etablissementId, etab.id), gte(creneaux.debut, instant(p.du, "00:00", etab.fuseau)), lt(creneaux.debut, instant(ajouterJours(p.au, 1), "00:00", etab.fuseau))));
    if (!cs.length) return { montant: 0, source: "aucune" as const, detail: {} as Record<string, number>, sansTaux: [] as string[] };
    const fs = await tx.select({ id: fiches.id, nom: fiches.nom, taux: fiches.tauxHoraire }).from(fiches).where(eq(fiches.etablissementId, etab.id));
    const c = coutPlanning(cs.map((x): CreneauCalc => ({ id: x.id, ficheId: x.ficheId, poste: x.poste, debut: x.debut, fin: x.fin, pauseMinutes: x.pauseMinutes })), Object.fromEntries(fs.map((f) => [f.id, f.taux])));
    return { montant: c.total, source: "planning" as const, detail: c.parPoste, sansTaux: c.sansTaux.map((id) => fs.find((f) => f.id === id)?.nom ?? id) };
  }

  // ---------- Les factures de fournisseurs, reprises des Achats (A39-F4)
  /** Les factures saisies dans les Achats, sur la période (par défaut le mois en cours), sans ressaisie : numéro, date, fournisseur, montant, et l'écart avec ce qui a été reçu. */
  async factures(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}, maintenant = new Date()) {
    for (const d of [q.du, q.au]) if (d !== undefined && !estJour(d)) throw invalide("date-invalide", "Indiquez les dates sous la forme 2026-11-14.");
    return dans(this.base, ctx, e, APP, "depenses.voir", async (tx) => {
      const etab = await etablissement(tx, e), mois = periodeDuMois(moisDe(momentLocal(maintenant, etab.fuseau).date)), du = q.du ?? mois.du, au = q.au ?? mois.au;
      if (du > au) throw invalide("periode-invalide", "La période doit finir après avoir commencé : échangez les deux dates.");
      const rs = await achatsRecus(tx, etab, ajouterJours(du, -366), ajouterJours(au, 366));
      const nomsF = new Map((await tx.select({ id: fournisseurs.id, nom: fournisseurs.nom }).from(fournisseurs).where(eq(fournisseurs.etablissementId, e))).map((f) => [f.id, f.nom]));
      const lignes = rs.filter((r) => r.facture && r.facture.date && r.facture.date >= du && r.facture.date <= au)
        .map((r) => ({ commandeId: r.commandeId, commande: r.numero, fournisseur: nomsF.get(r.fournisseurId) ?? "Fournisseur supprimé", numero: r.facture!.numero, date: r.facture!.date, montant: r.facture!.montant, recu: r.total, ecart: r.facture!.montant === null ? null : r.facture!.montant - r.total }))
        .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));
      return { periode: { du, au }, monnaie: etab.monnaie, factures: lignes, total: lignes.reduce((s, l) => s + (l.montant ?? 0), 0), horsTaxes: true, avertissement: PILOTAGE };
    });
  }

  // ---------- Le résultat du mois (A39-F2, règle A39-R1)
  async resultat(ctx: Contexte, e: string, mois?: string, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "depenses.voir", async (tx) => {
      const etab = await etablissement(tx, e), m = this.mois(mois, etab, maintenant);
      return { mois: m, monnaie: etab.monnaie, ...(await this.resultatDans(tx, ctx, etab, m, maintenant)), avertissement: PILOTAGE };
    });
  }
  private async resultatDans(tx: Tx, ctx: { compteId: string }, etab: Etablissement, mois: string, maintenant: Date) {
    const p = periodeDuMois(mois), { chiffres } = await this.chiffres.calculer(tx, etab, p, maintenant), t = chiffres.resume.total;
    const achats = await achatsRecus(tx, etab, p.du, p.au), nomsF = new Map((await tx.select({ id: fournisseurs.id, nom: fournisseurs.nom }).from(fournisseurs).where(eq(fournisseurs.etablissementId, etab.id))).map((f) => [f.id, f.nom]));
    const r = calculerResultat({
      ventes: { ttc: t.ttc, tva: t.tva, ht: t.ht, additions: chiffres.resume.additions },
      matieres: achats.map((a) => ({ commandeId: a.commandeId, numero: a.numero, fournisseur: nomsF.get(a.fournisseurId) ?? "Fournisseur supprimé", jour: a.recueLe.toISOString().slice(0, 10), total: a.total, facture: a.facture ? { numero: a.facture.numero, montant: a.facture.montant } : null })),
      personnel: await this.personnelDuMois(tx, etab, mois), charges: await this.chargesLues(tx, ctx, etab.id, mois),
    });
    return r;
  }

  // ---------- Le seuil de rentabilité (A39-F7, A39-C1)
  async seuil(ctx: Contexte, e: string, mois?: string, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "depenses.voir", async (tx) => {
      const etab = await etablissement(tx, e), m = this.mois(mois, etab, maintenant), aujourdhui = momentLocal(maintenant, etab.fuseau).date, p = periodeDuMois(m);
      const jusque = aujourdhui < p.du ? ajouterJours(p.du, -1) : aujourdhui > p.au ? p.au : aujourdhui;
      const [chiffres, achats, charges, personnel] = [(await this.chiffres.calculer(tx, etab, { du: p.du, au: p.au }, maintenant)).chiffres, await achatsRecus(tx, etab, p.du, p.au), await this.chargesLues(tx, ctx, etab.id, m), await this.personnelDuMois(tx, etab, m)];
      // les ventes et les achats du mois jusqu'à aujourd'hui ; les charges variables aussi ; les charges fixes et le personnel, le mois entier
      const ventes = chiffres.parJour.filter((j) => j.jour <= jusque).reduce((s, j) => s + j.ht, 0), matieres = achats.filter((a) => a.recueLe.toISOString().slice(0, 10) <= jusque).reduce((s, a) => s + a.total, 0);
      const variables = charges.filter((c) => c.sorte === "variable" && c.jour <= jusque).reduce((s, c) => s + c.montant, 0), fixes = charges.filter((c) => c.sorte === "fixe").reduce((s, c) => s + c.montant, 0) + personnel.montant;
      return { monnaie: etab.monnaie, aujourdhui, personnel: { montant: personnel.montant, source: personnel.source }, ...seuilDeRentabilite({ mois: m, aujourdhui, ventes, matieres, chargesVariables: variables, chargesFixes: fixes }), avertissement: PILOTAGE };
    });
  }

  // ---------- La trésorerie (A39-F3)
  async reglerSolde(ctx: Contexte, e: string, p: { solde: number; le?: string }, maintenant = new Date()): Promise<void> {
    if (!Number.isSafeInteger(p.solde)) throw invalide("montant-invalide", "Indiquez le solde en centimes, nombre entier (négatif s'il est à découvert).", { champ: "solde" });
    if (p.le !== undefined && !estJour(p.le)) throw invalide("date-invalide", "Indiquez la date du solde sous la forme 2026-11-14.", { champ: "le" });
    await dans(this.base, ctx, e, APP, "depenses.regler", async (tx) => {
      const le = p.le ?? momentLocal(maintenant, (await etablissement(tx, e)).fuseau).date;
      await tx.insert(reglagesT).values({ compteId: ctx.compteId, etablissementId: e, solde: p.solde, soldeLe: le }).onConflictDoUpdate({ target: reglagesT.etablissementId, set: { solde: p.solde, soldeLe: le } });
      await noter(tx, ctx, "depenses.solde.regle", { etablissementId: e, donnees: { solde: p.solde, le } });
    });
  }
  /**
   * La trésorerie des prochaines semaines (huit par défaut), à partir du solde saisi : ventes et achats de la moyenne des quatre dernières semaines,
   * personnel d'un mois moyen, charges saisies en moyenne, charges qui reviennent à leur date. Un repère simple : ni TVA, ni emprunts, ni encaissements différés.
   */
  async tresorerie(ctx: Contexte, e: string, q: { semaines?: number } = {}, maintenant = new Date()) {
    const semaines = q.semaines ?? 8;
    if (!Number.isSafeInteger(semaines) || semaines < 1 || semaines > 26) throw invalide("semaines-invalides", "Indiquez de 1 à 26 semaines.", { champ: "semaines" });
    return dans(this.base, ctx, e, APP, "depenses.voir", async (tx) => {
      const etab = await etablissement(tx, e), aujourdhui = momentLocal(maintenant, etab.fuseau).date, [reglage] = await tx.select().from(reglagesT).where(eq(reglagesT.etablissementId, e));
      if (!reglage || reglage.solde === null) throw conflit("solde-manquant", "Indiquez d'abord le solde de votre compte en banque (réglage de la trésorerie) : la prévision part de là.");
      const du = ajouterJours(aujourdhui, -7 * SEMAINES), au = ajouterJours(aujourdhui, -1);
      const { chiffres } = await this.chiffres.calculer(tx, etab, { du, au }, maintenant), ventes = chiffres.resume.total.ht, matieres = (await achatsRecus(tx, etab, du, au)).reduce((s, a) => s + a.total, 0);
      const saisies = (await tx.select({ m: sql<number>`coalesce(sum(${chargesT.montant}), 0)::int` }).from(chargesT).where(and(eq(chargesT.etablissementId, e), isNull(chargesT.supprimeLe), gte(chargesT.jour, du), lt(chargesT.jour, aujourdhui))))[0]!.m;
      const moisCourant = moisDe(aujourdhui);
      let perso = await this.personnelDuMois(tx, etab, moisPrecedent(moisCourant));
      if (perso.montant === 0) perso = await this.personnelDuMois(tx, etab, moisCourant);
      const rec = await this.recurrentesLues(tx, e), cats = await this.categoriesDans(tx, ctx, e), fin = ajouterJours(aujourdhui, semaines * 7 - 1);
      const echeances: { jour: string; libelle: string; montant: number }[] = [];
      for (let m = moisDe(aujourdhui); m <= moisDe(fin); m = moisDe(ajouterJours(`${m}-01`, joursDuMois(m)))) for (const c of chargesDuMois(m, [], rec, cats)) if (c.jour >= aujourdhui && c.jour <= fin) echeances.push({ jour: c.jour, libelle: c.libelle, montant: c.montant });
      const p = projeterTresorerie({ solde: reglage.solde, aujourdhui, semaines, ventesHebdo: Math.round(ventes / SEMAINES), matieresHebdo: Math.round(matieres / SEMAINES), personnelHebdo: Math.round((perso.montant * 12) / 52),
        chargesSaisiesHebdo: Math.round(saisies / SEMAINES), echeances });
      return { aujourdhui, monnaie: etab.monnaie, soldeLe: reglage.soldeLe, soldeAncien: reglage.soldeLe !== null && reglage.soldeLe < ajouterJours(aujourdhui, -14), ...p, base: { ventesHebdo: Math.round(ventes / SEMAINES), semainesObservees: SEMAINES, personnelSource: perso.source },
        avertissement: `${PILOTAGE} Prévision simple : ni TVA, ni emprunts, ni encaissements différés.` };
    });
  }
}
