/**
 * L'Hygiène (A22) : les relevés obligatoires sans classeur. Températures, huiles de friture, refroidissement, remise en température, plan de nettoyage, produits reçus.
 * Un relevé fait ne se modifie plus (règle A22-R1) : les tables sont en ajout seul, la correction est un ajout daté et signé.
 * Le jugement « conforme ou non » est dans hygiene.calcul.ts ; ici, on enregistre, on rappelle, on rend l'historique.
 */
import { and, asc, eq, gte, inArray, lt } from "drizzle-orm";
import { boolean, date, integer, jsonb, numeric, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { instant } from "../equipe/temps.js";
import { lirePeriode } from "../gestion/lecture.js";
import { ajouterJours, momentLocal } from "../gestion/periode.js";
import { dans, etablissement } from "../salle/outils.js";
import { nomDe } from "./donnees.js";
import { AVANCE_MINUTES, csvHistorique, echeances, evaluerHuile, evaluerRefroidissement, evaluerRemise, evaluerTemperature, type LigneHistorique, planValide, type Verdict } from "./hygiene.calcul.js";
import { seuilsDe } from "./hygiene.pays.js";
import { APPS_QUOTIDIEN } from "./manifestes.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const degres = (nom: string) => numeric(nom, { precision: 6, scale: 1 });
const appareils = pgTable("hyg_appareils", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), nom: text("nom").notNull(),
  sorte: text("sorte").$type<"frigo" | "congelateur" | "friteuse">().notNull(), seuilMin: numeric("seuil_min", { precision: 5, scale: 1 }), seuilMax: numeric("seuil_max", { precision: 5, scale: 1 }).notNull(),
  heures: text("heures").array().notNull().default([]), jours: integer("jours").array().notNull().default([]), actif: boolean("actif").notNull().default(true), creeLe: le("cree_le").notNull().defaultNow(),
});
const taches = pgTable("hyg_taches", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), nom: text("nom").notNull(), zone: text("zone"),
  heures: text("heures").array().notNull().default([]), jours: integer("jours").array().notNull().default([]), actif: boolean("actif").notNull().default(true), creeLe: le("cree_le").notNull().defaultNow(),
});
export type SorteReleve = "temperature" | "nettoyage" | "huile" | "refroidissement" | "remise-en-temperature";
export const releves = pgTable("hyg_releves", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), sorte: text("sorte").$type<SorteReleve>().notNull(),
  cibleId: uuid("cible_id"), libelle: text("libelle").notNull(), valeur: degres("valeur"), conforme: boolean("conforme").notNull(), commentaire: text("commentaire"), actionCorrective: text("action_corrective"),
  photo: text("photo"), donnees: jsonb("donnees").$type<Record<string, unknown>>().notNull().default({}), faitLe: le("fait_le").notNull().defaultNow(), par: uuid("par"), parNom: text("par_nom").notNull(),
});
export const receptions = pgTable("hyg_receptions", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), produit: text("produit").notNull(), ingredientId: uuid("ingredient_id"),
  lot: text("lot").notNull(), dlc: date("dlc").notNull(), fournisseur: text("fournisseur").notNull(), quantite: text("quantite"), photo: text("photo"), recuLe: le("recu_le").notNull().defaultNow(), par: uuid("par"), parNom: text("par_nom").notNull(),
});
const corrections = pgTable("hyg_corrections", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), cibleSorte: text("cible_sorte").$type<"releve" | "reception">().notNull(),
  cibleId: uuid("cible_id").notNull(), texte: text("texte").notNull(), valeurCorrigee: degres("valeur_corrigee"), faitLe: le("fait_le").notNull().defaultNow(), par: uuid("par"), parNom: text("par_nom").notNull(),
});
const APP = APPS_QUOTIDIEN.hygiene;
const num = (v: string | null): number | null => (v === null ? null : Number(v));
const mesure = (v: unknown, champ: string, min = -100, max = 400): number => {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw invalide("mesure-invalide", `Indiquez une valeur entre ${min} et ${max}.`, { champ });
  return Math.round(v * 10) / 10;
};
const estJour = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const instantValide = (v: unknown, champ: string): Date => {
  const d = typeof v === "string" || v instanceof Date ? new Date(v) : null;
  if (!d || Number.isNaN(d.getTime())) throw invalide("heure-invalide", "Indiquez l'heure sous la forme 2026-11-14T10:30:00Z.", { champ });
  return d;
};
interface Saisie { commentaire?: string | null; actionCorrective?: string | null; photo?: string | null }

export class Hygiene {
  constructor(private readonly base: Base, private readonly evenements: Evenements) {}

  // ---------- Réglages : appareils, seuils, fréquence, plan de nettoyage
  /** Les seuils par défaut du pays, marqués « à faire valider ». */
  async seuils(ctx: Contexte, e: string) { return dans(this.base, ctx, e, APP, "hygiene.voir", async (tx) => seuilsDe((await etablissement(tx, e)).pays)); }

  async creerAppareil(ctx: Contexte, e: string, p: { nom: string; sorte: "frigo" | "congelateur" | "friteuse"; seuilMin?: number | null; seuilMax?: number; heures?: string[]; jours?: number[] }): Promise<{ id: string }> {
    if (!p.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom à l'appareil : « Frigo bar », « Congélateur cuisine »…", { champ: "nom" });
    if (!["frigo", "congelateur", "friteuse"].includes(p.sorte)) throw invalide("sorte-inconnue", "Choisissez : frigo, congélateur ou friteuse.", { champ: "sorte" });
    return dans(this.base, ctx, e, APP, "hygiene.regler", async (tx) => {
      const s = seuilsDe((await etablissement(tx, e)).pays), defaut = p.sorte === "friteuse" ? { min: null, max: s.friteuse.max } : p.sorte === "frigo" ? s.frigo : s.congelateur;
      const seuilMin = p.sorte === "friteuse" ? null : p.seuilMin === undefined ? defaut.min : p.seuilMin, seuilMax = p.seuilMax ?? defaut.max, heures = p.heures ?? s.heuresDeReleve, jours = p.jours ?? [];
      const souci = planValide(heures, jours);
      if (souci) throw invalide("plan-invalide", souci);
      if (seuilMin !== null && mesure(seuilMin, "seuilMin") > mesure(seuilMax, "seuilMax")) throw invalide("seuils-inverses", "Le seuil minimum doit être plus bas que le maximum.");
      const [a] = await tx.insert(appareils).values({ compteId: ctx.compteId, etablissementId: e, nom: p.nom.trim(), sorte: p.sorte, seuilMin: seuilMin === null ? null : String(mesure(seuilMin, "seuilMin")), seuilMax: String(mesure(seuilMax, "seuilMax")), heures, jours }).returning({ id: appareils.id });
      await noter(tx, ctx, "hygiene.appareil.cree", { etablissementId: e, cible: p.nom.trim() });
      return a!;
    });
  }
  async modifierAppareil(ctx: Contexte, e: string, id: string, p: { nom?: string; seuilMin?: number | null; seuilMax?: number; heures?: string[]; jours?: number[]; actif?: boolean }): Promise<void> {
    await dans(this.base, ctx, e, APP, "hygiene.regler", async (tx) => {
      const [a] = await tx.select().from(appareils).where(and(eq(appareils.id, id), eq(appareils.etablissementId, e)));
      if (!a) throw introuvable("Cet appareil");
      const heures = p.heures ?? a.heures, jours = p.jours ?? a.jours, souci = planValide(heures, jours);
      if (souci) throw invalide("plan-invalide", souci);
      const min = p.seuilMin !== undefined ? p.seuilMin : num(a.seuilMin), max = p.seuilMax ?? Number(a.seuilMax);
      if (min !== null && mesure(min, "seuilMin") > mesure(max, "seuilMax")) throw invalide("seuils-inverses", "Le seuil minimum doit être plus bas que le maximum.");
      if (p.nom !== undefined && !p.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à l'appareil.", { champ: "nom" });
      await tx.update(appareils).set({ nom: p.nom?.trim() ?? a.nom, seuilMin: min === null ? null : String(mesure(min, "seuilMin")), seuilMax: String(mesure(max, "seuilMax")), heures, jours, actif: p.actif ?? a.actif }).where(eq(appareils.id, id));
      await noter(tx, ctx, "hygiene.appareil.modifie", { etablissementId: e, cible: a.nom, donnees: { ancienSeuilMax: a.seuilMax, seuilMax: max, actif: p.actif ?? a.actif } });
    });
  }
  async appareils(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "hygiene.voir", async (tx) => (await tx.select().from(appareils).where(eq(appareils.etablissementId, e)).orderBy(asc(appareils.nom)))
      .map((a) => ({ id: a.id, nom: a.nom, sorte: a.sorte, seuilMin: num(a.seuilMin), seuilMax: Number(a.seuilMax), heures: a.heures, jours: a.jours, actif: a.actif })));
  }
  async creerTache(ctx: Contexte, e: string, p: { nom: string; zone?: string | null; heures?: string[]; jours?: number[] }): Promise<{ id: string }> {
    if (!p.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom à la tâche : « Plan de travail », « Sol de la cuisine »…", { champ: "nom" });
    const heures = p.heures ?? ["22:00"], jours = p.jours ?? [], souci = planValide(heures, jours);
    if (souci) throw invalide("plan-invalide", souci);
    return dans(this.base, ctx, e, APP, "hygiene.regler", async (tx) => {
      const [t] = await tx.insert(taches).values({ compteId: ctx.compteId, etablissementId: e, nom: p.nom.trim(), zone: p.zone?.trim() || null, heures, jours }).returning({ id: taches.id });
      await noter(tx, ctx, "hygiene.tache.creee", { etablissementId: e, cible: p.nom.trim() });
      return t!;
    });
  }
  async modifierTache(ctx: Contexte, e: string, id: string, p: { nom?: string; zone?: string | null; heures?: string[]; jours?: number[]; actif?: boolean }): Promise<void> {
    await dans(this.base, ctx, e, APP, "hygiene.regler", async (tx) => {
      const [t] = await tx.select().from(taches).where(and(eq(taches.id, id), eq(taches.etablissementId, e)));
      if (!t) throw introuvable("Cette tâche");
      const heures = p.heures ?? t.heures, jours = p.jours ?? t.jours, souci = planValide(heures, jours);
      if (souci) throw invalide("plan-invalide", souci);
      if (p.nom !== undefined && !p.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à la tâche.", { champ: "nom" });
      await tx.update(taches).set({ nom: p.nom?.trim() ?? t.nom, zone: p.zone === undefined ? t.zone : p.zone?.trim() || null, heures, jours, actif: p.actif ?? t.actif }).where(eq(taches.id, id));
    });
  }
  async plan(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "hygiene.voir", async (tx) => (await tx.select().from(taches).where(eq(taches.etablissementId, e)).orderBy(asc(taches.nom)))
      .map((t) => ({ id: t.id, nom: t.nom, zone: t.zone, heures: t.heures, jours: t.jours, actif: t.actif })));
  }

  // ---------- Les relevés
  /**
   * Écrit un relevé. Hors norme, le commentaire et l'action corrective sont obligatoires (règle A22-F6) : sans eux, rien n'est écrit.
   * Un relevé hors norme prévient l'équipe (événement) et laisse une trace au journal.
   */
  private async ecrire(tx: Tx, ctx: Contexte, e: string, r: { sorte: SorteReleve; cibleId: string | null; libelle: string; valeur: number | null; verdict: Verdict; saisie: Saisie; donnees?: Record<string, unknown>; faitLe?: Date }) {
    const commentaire = r.saisie.commentaire?.trim() || null, action = r.saisie.actionCorrective?.trim() || null;
    if (!r.verdict.conforme && (!commentaire || !action)) {
      throw invalide("hors-norme-sans-action", `${r.verdict.message} Ajoutez un commentaire et l'action corrective (ce que vous avez fait) pour enregistrer ce relevé.`, { champs: ["commentaire", "actionCorrective"] });
    }
    const par = await nomDe(tx, ctx);
    const [x] = await tx.insert(releves).values({ compteId: ctx.compteId, etablissementId: e, sorte: r.sorte, cibleId: r.cibleId, libelle: r.libelle, valeur: r.valeur === null ? null : String(r.valeur), conforme: r.verdict.conforme,
      commentaire, actionCorrective: action, photo: r.saisie.photo?.trim() || null, donnees: r.donnees ?? {}, faitLe: r.faitLe ?? new Date(), par: ctx.membreId, parNom: par }).returning({ id: releves.id, faitLe: releves.faitLe });
    if (!r.verdict.conforme) {
      await noter(tx, ctx, "hygiene.releve.hors-norme", { etablissementId: e, cible: r.libelle, donnees: { valeur: r.valeur, message: r.verdict.message, actionCorrective: action } });
      await this.evenements.publier(tx, ctx.compteId, "hygiene", "hygiene.releve.hors-norme", { etablissementId: e, donnees: { releveId: x!.id, libelle: r.libelle, valeur: r.valeur, message: r.verdict.message } });
    }
    return { id: x!.id, faitLe: x!.faitLe, conforme: r.verdict.conforme, message: r.verdict.message };
  }

  /** Le relevé d'un appareil : sa température (frigo, congélateur) ou la part de composés polaires de son huile (friteuse). Jugé d'après ses seuils. */
  async releverAppareil(ctx: Contexte, e: string, appareilId: string, p: { valeur: number } & Saisie & { huileChangee?: boolean }) {
    const valeur = mesure(p.valeur, "valeur", -60, 300);
    return dans(this.base, ctx, e, APP, "hygiene.releves", async (tx) => {
      const [a] = await tx.select().from(appareils).where(and(eq(appareils.id, appareilId), eq(appareils.etablissementId, e)));
      if (!a) throw introuvable("Cet appareil");
      if (!a.actif) throw conflit("appareil-desactive", `${a.nom} est désactivé. Réactivez-le dans les réglages pour le relever.`);
      const friteuse = a.sorte === "friteuse", verdict = friteuse ? evaluerHuile(valeur, Number(a.seuilMax)) : evaluerTemperature(valeur, num(a.seuilMin), Number(a.seuilMax));
      return this.ecrire(tx, ctx, e, { sorte: friteuse ? "huile" : "temperature", cibleId: a.id, libelle: a.nom, valeur, verdict, saisie: p, donnees: friteuse ? { huileChangee: p.huileChangee === true } : {} });
    });
  }
  /** Une tâche du plan de nettoyage faite. `conforme: false` pour dire qu'elle n'a pas pu être faite correctement : le commentaire et l'action corrective sont alors demandés. */
  async nettoyer(ctx: Contexte, e: string, tacheId: string, p: Saisie & { conforme?: boolean }) {
    return dans(this.base, ctx, e, APP, "hygiene.releves", async (tx) => {
      const [t] = await tx.select().from(taches).where(and(eq(taches.id, tacheId), eq(taches.etablissementId, e)));
      if (!t) throw introuvable("Cette tâche de nettoyage");
      if (!t.actif) throw conflit("tache-desactivee", `${t.nom} est désactivée dans le plan de nettoyage.`);
      return this.ecrire(tx, ctx, e, { sorte: "nettoyage", cibleId: t.id, libelle: t.nom, valeur: null, verdict: p.conforme === false ? { conforme: false, message: `${t.nom} : nettoyage non conforme.` } : { conforme: true, message: null }, saisie: p });
    });
  }
  /** Un refroidissement : de la température de départ à celle d'arrivée, dans le temps permis par le pays. */
  async refroidir(ctx: Contexte, e: string, p: { produit: string; tempDebut: number; debutLe: string | Date; tempFin: number; finLe: string | Date } & Saisie) {
    if (!p.produit?.trim()) throw invalide("produit-manquant", "Indiquez le produit refroidi.", { champ: "produit" });
    const d = { tempDebut: mesure(p.tempDebut, "tempDebut"), debutLe: instantValide(p.debutLe, "debutLe"), tempFin: mesure(p.tempFin, "tempFin"), finLe: instantValide(p.finLe, "finLe") };
    return dans(this.base, ctx, e, APP, "hygiene.releves", async (tx) => {
      const n = seuilsDe((await etablissement(tx, e)).pays).refroidissement;
      return this.ecrire(tx, ctx, e, { sorte: "refroidissement", cibleId: null, libelle: p.produit.trim(), valeur: d.tempFin, verdict: evaluerRefroidissement(d, n), saisie: p,
        donnees: { tempDebut: d.tempDebut, debutLe: d.debutLe.toISOString(), tempFin: d.tempFin, finLe: d.finLe.toISOString() }, faitLe: d.finLe > new Date() ? new Date() : d.finLe });
    });
  }
  /** Une remise en température : la température visée atteinte dans le temps permis. */
  async remettreEnTemperature(ctx: Contexte, e: string, p: { produit: string; temp: number; debutLe: string | Date; finLe: string | Date } & Saisie) {
    if (!p.produit?.trim()) throw invalide("produit-manquant", "Indiquez le produit remis en température.", { champ: "produit" });
    const d = { temp: mesure(p.temp, "temp"), debutLe: instantValide(p.debutLe, "debutLe"), finLe: instantValide(p.finLe, "finLe") };
    return dans(this.base, ctx, e, APP, "hygiene.releves", async (tx) => {
      const n = seuilsDe((await etablissement(tx, e)).pays).remiseEnTemperature;
      return this.ecrire(tx, ctx, e, { sorte: "remise-en-temperature", cibleId: null, libelle: p.produit.trim(), valeur: d.temp, verdict: evaluerRemise(d, n), saisie: p,
        donnees: { debutLe: d.debutLe.toISOString(), finLe: d.finLe.toISOString() }, faitLe: d.finLe > new Date() ? new Date() : d.finLe });
    });
  }

  // ---------- Traçabilité des produits reçus (A22-F3)
  async recevoir(ctx: Contexte, e: string, p: { produit: string; lot: string; dlc: string; fournisseur: string; quantite?: string | null; ingredientId?: string | null; photo?: string | null }) {
    if (!p.produit?.trim()) throw invalide("produit-manquant", "Indiquez le produit reçu.", { champ: "produit" });
    if (!p.lot?.trim()) throw invalide("lot-manquant", "Indiquez le numéro de lot, tel qu'il est écrit sur l'emballage.", { champ: "lot" });
    if (!p.fournisseur?.trim()) throw invalide("fournisseur-manquant", "Indiquez le fournisseur.", { champ: "fournisseur" });
    if (!estJour(p.dlc)) throw invalide("date-invalide", "Indiquez la date limite sous la forme 2026-11-21.", { champ: "dlc" });
    return dans(this.base, ctx, e, APP, "hygiene.releves", async (tx) => {
      const par = await nomDe(tx, ctx);
      const [x] = await tx.insert(receptions).values({ compteId: ctx.compteId, etablissementId: e, produit: p.produit.trim(), ingredientId: p.ingredientId ?? null, lot: p.lot.trim(), dlc: p.dlc, fournisseur: p.fournisseur.trim(),
        quantite: p.quantite?.trim() || null, photo: p.photo?.trim() || null, par: ctx.membreId, parNom: par }).returning({ id: receptions.id, recuLe: receptions.recuLe });
      return x!;
    });
  }
  /** Les produits reçus, du plus récent au plus ancien : par lot, par fournisseur ou par produit. */
  async produitsRecus(ctx: Contexte, e: string, q: { lot?: string; fournisseur?: string; produit?: string; limite?: number } = {}) {
    return dans(this.base, ctx, e, APP, "hygiene.voir", async (tx) => {
      const tous = await tx.select().from(receptions).where(eq(receptions.etablissementId, e)).orderBy(asc(receptions.recuLe));
      const f = (a: string, b?: string) => !b || a.toLowerCase().includes(b.trim().toLowerCase());
      return tous.filter((r) => f(r.lot, q.lot) && f(r.fournisseur, q.fournisseur) && f(r.produit, q.produit)).reverse().slice(0, Math.min(Math.max(q.limite ?? 100, 1), 500))
        .map((r) => ({ id: r.id, produit: r.produit, lot: r.lot, dlc: r.dlc, fournisseur: r.fournisseur, quantite: r.quantite, recuLe: r.recuLe, parNom: r.parNom }));
    });
  }

  // ---------- Corriger (règle A22-R1)
  /** Un relevé fait ne se modifie plus : on ajoute une correction, datée et signée. L'original reste tel quel, visible avec ses corrections. */
  async corriger(ctx: Contexte, e: string, p: { cible: "releve" | "reception"; id: string; texte: string; valeurCorrigee?: number | null }) {
    if (p.cible !== "releve" && p.cible !== "reception") throw invalide("cible-inconnue", "Dites ce que vous corrigez : un relevé ou un produit reçu.", { champ: "cible" });
    if (!p.texte?.trim()) throw invalide("texte-manquant", "Expliquez la correction : ce qui était faux et ce qui est juste.", { champ: "texte" });
    const valeur = p.valeurCorrigee === undefined || p.valeurCorrigee === null ? null : mesure(p.valeurCorrigee, "valeurCorrigee", -100, 400);
    return dans(this.base, ctx, e, APP, "hygiene.releves", async (tx) => {
      const [existe] = p.cible === "releve" ? await tx.select({ id: releves.id }).from(releves).where(and(eq(releves.id, p.id), eq(releves.etablissementId, e)))
        : await tx.select({ id: receptions.id }).from(receptions).where(and(eq(receptions.id, p.id), eq(receptions.etablissementId, e)));
      if (!existe) throw introuvable(p.cible === "releve" ? "Ce relevé" : "Ce produit reçu");
      const par = await nomDe(tx, ctx);
      const [c] = await tx.insert(corrections).values({ compteId: ctx.compteId, etablissementId: e, cibleSorte: p.cible, cibleId: p.id, texte: p.texte.trim(), valeurCorrigee: valeur === null ? null : String(valeur), par: ctx.membreId, parNom: par }).returning({ id: corrections.id, faitLe: corrections.faitLe });
      await noter(tx, ctx, "hygiene.correction", { etablissementId: e, cible: p.id, donnees: { cible: p.cible, texte: p.texte.trim() } });
      return { ...c!, signePar: par };
    });
  }

  // ---------- Les relevés à faire, rappelés (A22-F5)
  /** Ce qui est dû maintenant et ce qui est en retard, pour les appareils et le plan de nettoyage. C'est cette fonction que le rappel interroge. */
  async rappels(ctx: Contexte, e: string, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "hygiene.voir", async (tx) => this.rappelsDans(tx, e, maintenant));
  }
  async rappelsDans(tx: Tx, e: string, maintenant: Date) {
    const etab = await etablissement(tx, e), minuit = instant(momentLocal(maintenant, etab.fuseau).date, "00:00", etab.fuseau);
    const [as, ts] = [await tx.select().from(appareils).where(and(eq(appareils.etablissementId, e), eq(appareils.actif, true))), await tx.select().from(taches).where(and(eq(taches.etablissementId, e), eq(taches.actif, true)))];
    const ids = [...as.map((a) => a.id), ...ts.map((t) => t.id)];
    const faits = ids.length ? await tx.select({ cibleId: releves.cibleId, faitLe: releves.faitLe }).from(releves).where(and(eq(releves.etablissementId, e), inArray(releves.cibleId, ids), gte(releves.faitLe, new Date(minuit.getTime() - AVANCE_MINUTES * 60000)))) : [];
    const de = (id: string) => faits.filter((f) => f.cibleId === id).map((f) => f.faitLe);
    const dus = [...as.map((a) => ({ type: "appareil" as const, id: a.id, nom: a.nom, plan: a, creeLe: a.creeLe })), ...ts.map((t) => ({ type: "nettoyage" as const, id: t.id, nom: t.nom, plan: t, creeLe: t.creeLe }))]
      .flatMap((x) => echeances({ heures: x.plan.heures, jours: x.plan.jours }, de(x.id), maintenant, etab.fuseau, x.creeLe).map((c) => ({ type: x.type, id: x.id, nom: x.nom, heure: c.heure, prevuLe: c.prevuLe, etat: c.etat, faitLe: c.faitLe })))
      .sort((a, b) => a.prevuLe.getTime() - b.prevuLe.getTime() || a.nom.localeCompare(b.nom, "fr"));
    return { le: maintenant, enRetard: dus.filter((d) => d.etat === "en-retard"), aFaire: dus.filter((d) => d.etat === "a-faire"), faits: dus.filter((d) => d.etat === "fait") };
  }

  // ---------- L'historique (A22-F4, A22-C1)
  /** Tout ce qui s'est passé sur la période (trois mois par défaut) : relevés, produits reçus, corrections jointes. Une seule lecture de la base : moins d'une minute. */
  async historique(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "hygiene.voir", async (tx) => { const { etab: _etab, ...h } = await this.lire(tx, e, q, maintenant); return h; });
  }
  private async lire(tx: Tx, e: string, q: { du?: string; au?: string }, maintenant: Date) {
    const etab = await etablissement(tx, e), fin = q.au ?? momentLocal(maintenant, etab.fuseau).date, periode = lirePeriode({ du: q.du ?? ajouterJours(fin, -90), au: fin }, etab.fuseau, maintenant);
    const de = instant(periode.du, "00:00", etab.fuseau), a = instant(ajouterJours(periode.au, 1), "00:00", etab.fuseau);
    const [rs, ps] = [await tx.select().from(releves).where(and(eq(releves.etablissementId, e), gte(releves.faitLe, de), lt(releves.faitLe, a))).orderBy(asc(releves.faitLe)),
      await tx.select().from(receptions).where(and(eq(receptions.etablissementId, e), gte(receptions.recuLe, de), lt(receptions.recuLe, a))).orderBy(asc(receptions.recuLe))];
    const ids = [...rs.map((r) => r.id), ...ps.map((p) => p.id)];
    const cs = ids.length ? await tx.select().from(corrections).where(and(eq(corrections.etablissementId, e), inArray(corrections.cibleId, ids))).orderBy(asc(corrections.faitLe)) : [];
    const corrigees = (id: string) => cs.filter((c) => c.cibleId === id).map((c) => ({ id: c.id, texte: c.texte, valeurCorrigee: num(c.valeurCorrigee), le: c.faitLe, par: c.parNom }));
    return {
      etab, periode,
      releves: rs.map((r) => ({ id: r.id, sorte: r.sorte, cibleId: r.cibleId, libelle: r.libelle, valeur: num(r.valeur), conforme: r.conforme, commentaire: r.commentaire, actionCorrective: r.actionCorrective, photo: r.photo, donnees: r.donnees, faitLe: r.faitLe, par: r.parNom, corrections: corrigees(r.id) })),
      produitsRecus: ps.map((r) => ({ id: r.id, produit: r.produit, lot: r.lot, dlc: r.dlc, fournisseur: r.fournisseur, quantite: r.quantite, recuLe: r.recuLe, par: r.parNom, corrections: corrigees(r.id) })),
    };
  }
  /** L'historique en CSV, pour un tableur : à remettre à un contrôleur. (Pas de PDF.) */
  async exporter(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}, maintenant = new Date()): Promise<{ nom: string; csv: string }> {
    return dans(this.base, ctx, e, APP, "hygiene.voir", async (tx) => {
      const h = await this.lire(tx, e, q, maintenant), etiquette: Record<SorteReleve, string> = { temperature: "Température", nettoyage: "Nettoyage", huile: "Huile de friture", refroidissement: "Refroidissement", "remise-en-temperature": "Remise en température" };
      const lignes: LigneHistorique[] = [
        ...h.releves.map((r) => ({ le: r.faitLe, type: etiquette[r.sorte], element: r.libelle, valeur: r.valeur === null ? "" : String(r.valeur).replace(".", ","), conforme: r.conforme, commentaire: r.commentaire, actionCorrective: r.actionCorrective, par: r.par,
          corrections: r.corrections.map((c) => ({ texte: c.texte, valeurCorrigee: c.valeurCorrigee, le: c.le, par: c.par })) })),
        ...h.produitsRecus.map((r) => ({ le: r.recuLe, type: "Produit reçu", element: r.produit, valeur: `lot ${r.lot} ; date limite ${r.dlc} ; ${r.fournisseur}${r.quantite ? ` ; ${r.quantite}` : ""}`, conforme: null, commentaire: null, actionCorrective: null, par: r.par,
          corrections: r.corrections.map((c) => ({ texte: c.texte, valeurCorrigee: c.valeurCorrigee, le: c.le, par: c.par })) })),
      ];
      return { nom: `hygiene-${h.periode.du}-${h.periode.au}.csv`, csv: csvHistorique(lignes, h.etab.fuseau) };
    });
  }
}
