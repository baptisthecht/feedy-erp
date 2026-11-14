/**
 * La Comptabilité (A37) : prépare et exporte les écritures de vente. Feedy n'est pas un logiciel de comptabilité (règle A37-R1).
 * Les chiffres viennent des Chiffres (gestion/chiffres.ts) : le service charge, le calcul est dans journal.calcul.ts.
 */
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { reservations } from "../accueil/schema.js";
import type { Chiffres } from "../gestion/chiffres.js";
import { enCsv, montantCsv } from "../gestion/csv.js";
import { lirePeriode, reperes } from "../gestion/lecture.js";
import { ecrireJour, momentLocal, type Periode } from "../gestion/periode.js";
import { dans, etablissement } from "../salle/outils.js";
import { type Compte, cleValide, comptesParDefaut, lesComptes, MENTION } from "./comptes.js";
import { type Acompte, assembler, construire, ecritures, enFec, type Journal, MOIS, moisDe, periodeDuMois, totaux } from "./journal.calcul.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const comptes = pgTable("compta_comptes", { compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), cle: text("cle").notNull(), numero: text("numero").notNull(), libelle: text("libelle").notNull() });
const clotures = pgTable("compta_clotures", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), mois: text("mois").notNull(),
  donnees: jsonb("donnees").$type<Journal>().notNull(), empreinte: text("empreinte").notNull(), closLe: le("clos_le").notNull().defaultNow(), par: uuid("par"),
});
const APP = { cle: "comptabilite", nom: "La Comptabilité" };
export const FORMATS = ["ecritures", "ventes", "paiements", "pourboires", "acomptes", "fec"] as const;
export type Format = (typeof FORMATS)[number];
type Etab = Awaited<ReturnType<typeof etablissement>>;
export interface Demande { du?: string; au?: string; mois?: string }

export class Compta {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly chiffres: Chiffres) {}

  // ---------- Le journal

  /** La période demandée : un mois (« 2026-11 ») ou des dates, aujourd'hui par défaut. */
  private periode(q: Demande, fuseau: string): Periode {
    if (q.mois !== undefined) {
      if (!MOIS.test(q.mois)) throw invalide("mois-invalide", "Indiquez le mois sous la forme 2026-11.");
      return periodeDuMois(q.mois);
    }
    return lirePeriode(q, fuseau);
  }
  private async surcharges(tx: Tx, e: string): Promise<Map<string, Compte>> {
    return new Map((await tx.select().from(comptes).where(eq(comptes.etablissementId, e))).map((c) => [c.cle, { numero: c.numero, libelle: c.libelle }]));
  }
  /** Les acomptes de réservation dont le repas tombe dans la période : suivis à part des ventes (A37-F7). */
  private async acomptes(tx: Tx, etab: Etab, p: Periode): Promise<Acompte[]> {
    const rs = await tx.select({ debut: reservations.debut, nom: reservations.nom, montant: reservations.garantieMontant, etat: reservations.garantieEtat }).from(reservations)
      .where(and(eq(reservations.etablissementId, etab.id), eq(reservations.garantieSorte, "acompte"), inArray(reservations.garantieEtat, ["reglee", "gardee", "rendue"]),
        sql`${reservations.debut} >= (${p.du}::date)::timestamp AT TIME ZONE ${etab.fuseau} AND ${reservations.debut} < ((${p.au}::date + 1)::timestamp AT TIME ZONE ${etab.fuseau})`)).orderBy(asc(reservations.debut));
    return rs.map((r) => ({ jour: momentLocal(r.debut, etab.fuseau).date, nom: r.nom, montant: r.montant ?? 0, etat: r.etat as Acompte["etat"] }));
  }
  /**
   * Le journal d'une période. Un mois clôturé est relu tel qu'il a été figé, jamais recalculé (règle A37-R2) ;
   * le reste vient des commandes, par les mêmes calculs que les Chiffres.
   */
  private async journalDans(tx: Tx, etab: Etab, p: Periode): Promise<{ journal: Journal; clos: { mois: string; closLe: Date; empreinte: string }[] }> {
    const mois = moisDe(p), figes = await tx.select().from(clotures).where(and(eq(clotures.etablissementId, etab.id), inArray(clotures.mois, mois)));
    const vivant = mois.every((m) => figes.some((f) => f.mois === m)) ? vide(p, etab) : await (async () => {
      const { commandes, chiffres } = await this.chiffres.calculer(tx, etab, p);
      return construire(commandes, chiffres, { periode: p, reperes: reperes(etab), pays: etab.pays, monnaie: etab.monnaie, comptes: lesComptes(etab.pays, await this.surcharges(tx, etab.id)), acomptes: await this.acomptes(tx, etab, p) });
    })();
    return { journal: assembler(vivant, figes.map((f) => f.donnees), p), clos: figes.map((f) => ({ mois: f.mois, closLe: f.closLe, empreinte: f.empreinte })).sort((a, b) => a.mois.localeCompare(b.mois)) };
  }

  /** Le journal des ventes : hors taxes, TVA et toutes taxes par jour et par taux, encaissements par moyen de paiement, pourboires et acomptes à part (A37-F1, F3, F6, F7). */
  async journal(ctx: Contexte, e: string, q: Demande = {}) {
    return dans(this.base, ctx, e, APP, "comptabilite.voir", async (tx) => {
      const etab = await etablissement(tx, e), { journal, clos } = await this.journalDans(tx, etab, this.periode(q, etab.fuseau));
      return { mention: MENTION, ...journal, clos: clos.map((c) => c.mois), totaux: totaux(journal) };
    });
  }
  /** Les écritures prêtes pour le comptable : une écriture de ventes par jour, une pour les pourboires (A37-F1). */
  async ecritures(ctx: Contexte, e: string, q: Demande = {}) {
    return dans(this.base, ctx, e, APP, "comptabilite.voir", async (tx) => {
      const etab = await etablissement(tx, e), { journal } = await this.journalDans(tx, etab, this.periode(q, etab.fuseau));
      return { mention: MENTION, periode: journal.periode, monnaie: journal.monnaie, ecritures: ecritures(journal) };
    });
  }

  // ---------- L'export (A37-F2)

  /**
   * Le fichier à donner au comptable. « ecritures » : les écritures en CSV (point-virgule, virgule décimale). « ventes », « paiements », « pourboires », « acomptes » : les tableaux du journal.
   * « fec » : le fichier des écritures comptables, pour un établissement français seulement. Les formats belges restent à préciser (règle A37-R3).
   */
  async exporter(ctx: Contexte, e: string, q: Demande & { format?: string }): Promise<{ nom: string; contenu: string; type: string }> {
    const format = (q.format ?? "ecritures") as Format;
    if (!FORMATS.includes(format)) throw invalide("format-inconnu", `Ce format n'existe pas. Formats proposés : ${FORMATS.join(", ")}.`);
    return dans(this.base, ctx, e, APP, "comptabilite.voir", async (tx) => {
      const etab = await etablissement(tx, e), p = this.periode(q, etab.fuseau);
      if (format === "fec" && etab.pays !== "FR")
        throw conflit("fec-france-seulement", "Le fichier des écritures comptables (FEC) ne concerne que la France. Exportez les écritures en CSV ; les formats belges restent à préciser avec votre comptable.");
      const { journal: j, clos } = await this.journalDans(tx, etab, p), fin = p.au === p.du ? "" : `-${p.au}`, m = montantCsv;
      const csv = (nom: string, entetes: string[], lignes: (string | number | null)[][]) => ({ nom: `compta-${nom}-${p.du}${fin}.csv`, contenu: enCsv(entetes, lignes), type: "text/csv; charset=utf-8" });
      switch (format) {
        case "ecritures": return csv("ecritures", ["Date", "Journal", "Pièce", "Compte", "Libellé du compte", "Libellé", "Débit", "Crédit"],
          ecritures(j).flatMap((x) => x.lignes.map((l) => [x.jour, x.journal, x.piece, l.compte.numero, l.compte.libelle, l.libelle, m(l.debit), m(l.credit)])));
        case "ventes": return csv("ventes", ["Jour", "Famille de produits", "Taux de TVA", "Compte", "Toutes taxes comprises", "TVA", "Hors taxes"],
          j.ventes.map((v) => [v.jour, v.categorie, `${v.taux / 10}`.replace(".", ","), v.compte.numero, m(v.ttc), m(v.tva), m(v.ht)]));
        case "paiements": return csv("paiements", ["Jour", "Moyen de paiement", "Compte", "Paiements", "Montant"], j.paiements.map((x) => [x.jour, x.moyen, x.compte.numero, x.nombre, m(x.montant)]));
        case "pourboires": return csv("pourboires", ["Jour", "Moyen de paiement", "Compte", "Pourboires"], j.pourboires.map((x) => [x.jour, x.moyen, x.contrepartie.numero, m(x.montant)]));
        case "acomptes": return csv("acomptes", ["Jour", "Client", "Montant", "État"], j.acomptes.map((x) => [x.jour, x.nom, m(x.montant), { reglee: "Réglé", gardee: "Gardé", rendue: "Rendu" }[x.etat]]));
        case "fec": {
          const clotureLe = new Map(clos.map((c) => [c.mois, momentLocal(c.closLe, etab.fuseau).date.replaceAll("-", "")]));
          const chiffres = (etab.numeroEntreprise ?? "").replace(/\D/g, ""), siren = chiffres.length === 14 ? chiffres.slice(0, 9) : chiffres.length >= 9 ? chiffres.slice(-9) : "000000000";
          return { nom: `${siren}FEC${p.au.replaceAll("-", "")}.txt`, contenu: enFec(ecritures(j), (jour) => clotureLe.get(jour.slice(0, 7)) ?? null), type: "text/plain; charset=utf-8" };
        }
      }
    });
  }

  // ---------- Les comptes (A37-F5)

  /** Les comptes proposés par défaut et ceux que le restaurant a réglés. */
  async comptes(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "comptabilite.voir", async (tx) => {
      const etab = await etablissement(tx, e);
      return { mention: MENTION, pays: etab.pays, parDefaut: comptesParDefaut(etab.pays), regles: await tx.select({ cle: comptes.cle, numero: comptes.numero, libelle: comptes.libelle }).from(comptes).where(eq(comptes.etablissementId, e)).orderBy(comptes.cle) };
    });
  }
  /**
   * Règle un compte : « vente », « vente:Entrées », « vente:Entrées:120 » (famille et taux), « tva », « tva:120 », « paiement », « paiement:carte », « pourboire », « attente ».
   * Un mois déjà clôturé ne change pas : seuls les mois à venir et ceux qui ne sont pas clôturés suivent ce réglage.
   */
  async regler(ctx: Contexte, e: string, c: { cle: string; numero: string; libelle: string }): Promise<void> {
    const numero = c.numero.trim(), libelle = c.libelle.trim();
    if (!cleValide(c.cle)) throw invalide("compte-inconnu", "Ce compte n'existe pas. Exemples : vente, vente:Entrées, vente:Entrées:120, tva:120, paiement:carte, pourboire, attente.", { champ: "cle" });
    if (!/^\d{3,10}$/.test(numero)) throw invalide("numero-invalide", "Un numéro de compte s'écrit avec 3 à 10 chiffres, par exemple 707100.", { champ: "numero" });
    if (!libelle) throw invalide("libelle-manquant", "Donnez un nom à ce compte, par exemple « Ventes de boissons ».", { champ: "libelle" });
    await dans(this.base, ctx, e, APP, "comptabilite.regler", async (tx) => {
      await tx.insert(comptes).values({ compteId: ctx.compteId, etablissementId: e, cle: c.cle, numero, libelle }).onConflictDoUpdate({ target: [comptes.etablissementId, comptes.cle], set: { numero, libelle } });
      await noter(tx, ctx, "compta.compte.regle", { etablissementId: e, cible: c.cle, donnees: { numero, libelle } });
    });
  }
  /** Revient au compte proposé par défaut. */
  async retirer(ctx: Contexte, e: string, cle: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "comptabilite.regler", async (tx) => {
      await tx.delete(comptes).where(and(eq(comptes.etablissementId, e), eq(comptes.cle, cle)));
      await noter(tx, ctx, "compta.compte.retire", { etablissementId: e, cible: cle });
    });
  }

  // ---------- La clôture (A37-F8, règle A37-R2)

  /** Les mois clôturés, avec leurs totaux figés. */
  async clotures(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "comptabilite.voir", async (tx) => {
      const cs = await tx.select().from(clotures).where(eq(clotures.etablissementId, e)).orderBy(sql`${clotures.mois} DESC`);
      return cs.map((c) => ({ mois: c.mois, closLe: c.closLe, empreinte: c.empreinte, totaux: totaux(c.donnees) }));
    });
  }
  /**
   * Clôture un mois terminé : l'export du mois est figé dans une table qu'on ne peut ni modifier ni effacer.
   * Ensuite le mois ne se recalcule plus : il se relit tel quel. Cela ne bloque rien d'autre dans Feedy : les additions restent ce qu'elles sont, et un écart se voit avec « controler ».
   */
  async cloturer(ctx: Contexte, e: string, mois: string) {
    if (!MOIS.test(mois)) throw invalide("mois-invalide", "Indiquez le mois sous la forme 2026-11.");
    return dans(this.base, ctx, e, APP, "comptabilite.cloturer", async (tx) => {
      const etab = await etablissement(tx, e), p = periodeDuMois(mois), aujourdhui = momentLocal(new Date(), etab.fuseau).date;
      if (p.au >= aujourdhui) throw conflit("mois-non-termine", `Le mois n'est pas terminé. Clôturez-le à partir du ${ecrireJour(ajouter(p.au))}.`, { mois });
      const [deja] = await tx.select({ mois: clotures.mois }).from(clotures).where(and(eq(clotures.etablissementId, e), eq(clotures.mois, mois)));
      if (deja) throw conflit("deja-cloture", `Le mois ${mois} est déjà clôturé : il ne se recalcule plus.`, { mois });
      const { journal } = await this.journalDans(tx, etab, p), empreinte = createHash("sha256").update(JSON.stringify(journal)).digest("hex");
      try {
        await tx.insert(clotures).values({ compteId: ctx.compteId, etablissementId: e, mois, donnees: journal, empreinte, par: ctx.membreId });
      } catch (err) {
        if (codePg(err) === "23505") throw conflit("deja-cloture", `Le mois ${mois} est déjà clôturé : il ne se recalcule plus.`, { mois });
        throw err;
      }
      const t = totaux(journal);
      await noter(tx, ctx, "compta.mois.cloture", { etablissementId: e, cible: mois, donnees: { total: t.total, empreinte } });
      await this.evenements.publier(tx, ctx.compteId, "comptabilite", "comptabilite.mois.cloture", { etablissementId: e, donnees: { mois, ttc: t.total.ttc, empreinte } });
      return { mois, empreinte, totaux: t };
    });
  }
  /** Compare un mois clôturé avec ce que les additions disent aujourd'hui. Sert à voir qu'une addition a bougé après la clôture ; le mois figé, lui, ne change pas. */
  async controler(ctx: Contexte, e: string, mois: string) {
    if (!MOIS.test(mois)) throw invalide("mois-invalide", "Indiquez le mois sous la forme 2026-11.");
    return dans(this.base, ctx, e, APP, "comptabilite.voir", async (tx) => {
      const etab = await etablissement(tx, e), p = periodeDuMois(mois);
      const [c] = await tx.select().from(clotures).where(and(eq(clotures.etablissementId, e), eq(clotures.mois, mois)));
      if (!c) throw conflit("mois-non-cloture", `Le mois ${mois} n'est pas clôturé : il n'y a rien à comparer.`, { mois });
      const { commandes, chiffres } = await this.chiffres.calculer(tx, etab, p);
      const vivant = construire(commandes, chiffres, { periode: p, reperes: reperes(etab), pays: etab.pays, monnaie: etab.monnaie, comptes: lesComptes(etab.pays, await this.surcharges(tx, e)), acomptes: await this.acomptes(tx, etab, p) });
      const fige = totaux(c.donnees).total, aujourdhui = totaux(vivant).total;
      return { mois, identique: fige.ttc === aujourdhui.ttc && fige.tva === aujourdhui.tva && fige.ht === aujourdhui.ht, fige, aujourdhui };
    });
  }
}
const vide = (p: Periode, etab: Etab): Journal => ({ periode: p, monnaie: etab.monnaie, pays: etab.pays, ventes: [], paiements: [], pourboires: [], attentes: [], acomptes: [] });
const ajouter = (jour: string) => { const d = new Date(`${jour}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
