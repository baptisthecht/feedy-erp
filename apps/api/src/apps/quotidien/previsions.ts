/**
 * Les Prévisions (A41) : couverts et chiffre d'affaires attendus pour les sept jours qui viennent, avec une fourchette et un niveau de confiance.
 * Le calcul est dans previsions.calcul.ts ; ici, on charge (ventes par les Chiffres, réservations, événements) et on garde ce qui a été prévu pour le comparer ensuite.
 */
import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { date, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Chiffres } from "../gestion/chiffres.js";
import { lirePeriode, type Etablissement } from "../gestion/lecture.js";
import { ajouterJours, momentLocal } from "../gestion/periode.js";
import { dans, etablissement } from "../salle/outils.js";
import { historiqueVentes, reservationsParJour } from "./donnees.js";
import { feriesEntre, JOURS_FERIES_A_VERIFIER, paysConnu } from "./jours-feries.js";
import { APPS_QUOTIDIEN } from "./manifestes.js";
import { type Ajustement, bilanDesComparaisons, comparer, type Prevision, prevoir } from "./previsions.calcul.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const evenementsLocaux = pgTable("prev_evenements", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), jour: date("jour").notNull(), nom: text("nom").notNull(),
  effet: integer("effet").notNull(), creePar: uuid("cree_par"), creeLe: le("cree_le").notNull().defaultNow(),
});
const gardees = pgTable("prev_previsions", {
  compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), jour: date("jour").notNull(),
  couvertsBas: integer("couverts_bas").notNull(), couverts: integer("couverts").notNull(), couvertsHaut: integer("couverts_haut").notNull(),
  caBas: integer("ca_bas").notNull(), ca: integer("ca").notNull(), caHaut: integer("ca_haut").notNull(), confiance: text("confiance").notNull(), calculeeLe: le("calculee_le").notNull().defaultNow(),
});
const APP = APPS_QUOTIDIEN.previsions;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const estJour = (s: unknown): s is string => typeof s === "string" && JOUR.test(s) && !Number.isNaN(Date.parse(s));

/** Ce qu'une source extérieure (la météo, un jour) peut ajouter à un jour : un pourcentage et son libellé. Rien n'est branché aujourd'hui. */
export type SourceAjustements = (etab: Etablissement, jours: string[]) => Promise<Map<string, Ajustement[]>>;

export class Previsions {
  private source: SourceAjustements | null = null;
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly chiffres: Chiffres) {}

  /**
   * C'est ici qu'on branche la météo : une fonction qui rend, par jour, des ajustements en pourcents (« pluie : -10 »).
   * Il faudra un service extérieur de prévisions météo et la position de l'établissement ; rien de cela n'est fait.
   */
  brancherAjustements(source: SourceAjustements | null): void { this.source = source; }

  /** Les prévisions de ces jours, dans une transaction déjà ouverte. Sert aussi à la Mise en place. */
  async calculerDans(tx: Tx, etab: Etablissement, jours: string[], maintenant = new Date()): Promise<Prevision[]> {
    const aujourdhui = momentLocal(maintenant, etab.fuseau).date, premier = jours[0]!, dernier = jours[jours.length - 1]!;
    const historique = await historiqueVentes(tx, this.chiffres, etab, aujourdhui, maintenant);
    const feries = feriesEntre(etab.pays, ajouterJours(aujourdhui, -90), dernier);
    const reservees = await reservationsParJour(tx, etab, premier, dernier);
    const evs = await tx.select().from(evenementsLocaux).where(and(eq(evenementsLocaux.etablissementId, etab.id), inArray(evenementsLocaux.jour, jours)));
    const ajustements = this.source ? await this.source(etab, jours) : new Map<string, Ajustement[]>();
    return jours.map((jour) => prevoir({ jour, aujourdhui, historique, feries, reservations: reservees.get(jour) ?? 0,
      evenements: evs.filter((x) => x.jour === jour).map((x) => ({ nom: x.nom, effet: x.effet })), ajustements: ajustements.get(jour) }));
  }

  /** Les sept jours à venir, aujourd'hui compris (le service du jour a lieu). Garde ce qui est prévu pour pouvoir le comparer à ce qui se passera. */
  async semaine(ctx: Contexte, e: string, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "previsions.voir", async (tx) => {
      const etab = await etablissement(tx, e), aujourdhui = momentLocal(maintenant, etab.fuseau).date;
      const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(aujourdhui, i)), previsions = await this.calculerDans(tx, etab, jours, maintenant);
      for (const p of previsions) {
        if (!p.prevu) continue;
        const v = { compteId: ctx.compteId, etablissementId: e, jour: p.jour, couvertsBas: p.couverts.bas, couverts: p.couverts.prevu, couvertsHaut: p.couverts.haut, caBas: p.ca.bas, ca: p.ca.prevu, caHaut: p.ca.haut, confiance: p.confiance, calculeeLe: maintenant };
        // demain et après : la dernière prévision gagne ; aujourd'hui : on garde celle d'hier soir ou de ce matin, pour ne pas se juger sur ce qu'on sait déjà
        await tx.execute(sql`INSERT INTO prev_previsions (compte_id, etablissement_id, jour, couverts_bas, couverts, couverts_haut, ca_bas, ca, ca_haut, confiance, calculee_le)
          VALUES (${v.compteId}::uuid, ${e}::uuid, ${v.jour}::date, ${v.couvertsBas}, ${v.couverts}, ${v.couvertsHaut}, ${v.caBas}, ${v.ca}, ${v.caHaut}, ${v.confiance}, ${v.calculeeLe})
          ON CONFLICT (etablissement_id, jour) DO UPDATE SET couverts_bas = EXCLUDED.couverts_bas, couverts = EXCLUDED.couverts, couverts_haut = EXCLUDED.couverts_haut,
            ca_bas = EXCLUDED.ca_bas, ca = EXCLUDED.ca, ca_haut = EXCLUDED.ca_haut, confiance = EXCLUDED.confiance, calculee_le = EXCLUDED.calculee_le
          WHERE ${p.jour}::date > ${aujourdhui}::date`);
      }
      return {
        aujourdhui, monnaie: etab.monnaie, jours: previsions, chiffreEnTtc: true,
        meteo: { branchee: false, message: "La météo n'est pas prise en compte : elle demande un service extérieur, pas encore branché." },
        joursFeries: { pays: etab.pays, connu: paysConnu(etab.pays), avertissement: JOURS_FERIES_A_VERIFIER },
      };
    });
  }

  // ---------- Événements locaux (A41-F4)
  async ajouterEvenement(ctx: Contexte, e: string, p: { jour: string; nom: string; effet: number }): Promise<{ id: string }> {
    if (!estJour(p.jour)) throw invalide("date-invalide", "Indiquez le jour de l'événement sous la forme 2026-11-21.", { champ: "jour" });
    if (!p.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom à l'événement : match, marché, concert…", { champ: "nom" });
    if (!Number.isInteger(p.effet) || p.effet < -90 || p.effet > 300) throw invalide("effet-invalide", "L'effet attendu s'écrit en pourcents, entre -90 et 300 : -20 si l'événement fait fuir du monde, +30 s'il en amène.", { champ: "effet" });
    return dans(this.base, ctx, e, APP, "previsions.evenements", async (tx) => {
      const [x] = await tx.insert(evenementsLocaux).values({ compteId: ctx.compteId, etablissementId: e, jour: p.jour, nom: p.nom.trim(), effet: p.effet, creePar: ctx.membreId }).returning({ id: evenementsLocaux.id });
      await noter(tx, ctx, "previsions.evenement.ajoute", { etablissementId: e, cible: p.nom.trim(), donnees: { jour: p.jour, effet: p.effet } });
      await this.evenements.publier(tx, ctx.compteId, "previsions", "previsions.evenement.ajoute", { etablissementId: e, donnees: { evenementId: x!.id, jour: p.jour, nom: p.nom.trim(), effet: p.effet } });
      return x!;
    });
  }
  async evenementsLocaux(ctx: Contexte, e: string, q: { depuis?: string } = {}) {
    if (q.depuis !== undefined && !estJour(q.depuis)) throw invalide("date-invalide", "Indiquez la date sous la forme 2026-11-21.");
    return dans(this.base, ctx, e, APP, "previsions.voir", async (tx) => {
      const depuis = q.depuis ?? momentLocal(new Date(), (await etablissement(tx, e)).fuseau).date;
      return tx.select({ id: evenementsLocaux.id, jour: evenementsLocaux.jour, nom: evenementsLocaux.nom, effet: evenementsLocaux.effet })
        .from(evenementsLocaux).where(and(eq(evenementsLocaux.etablissementId, e), gte(evenementsLocaux.jour, depuis))).orderBy(asc(evenementsLocaux.jour), asc(evenementsLocaux.nom));
    });
  }
  async supprimerEvenement(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "previsions.evenements", async (tx) => {
      const [x] = await tx.delete(evenementsLocaux).where(and(eq(evenementsLocaux.id, id), eq(evenementsLocaux.etablissementId, e))).returning({ nom: evenementsLocaux.nom });
      if (!x) throw introuvable("Cet événement");
      await noter(tx, ctx, "previsions.evenement.supprime", { etablissementId: e, cible: x.nom });
    });
  }

  // ---------- La prévision face à la réalité (A41-F6)
  /** Pour chaque jour passé qui avait une prévision : ce qui était prévu, ce qui s'est passé, l'écart, et si la fourchette a tenu. Par défaut, les quatorze derniers jours. */
  async comparaison(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "previsions.voir", async (tx) => {
      const etab = await etablissement(tx, e), hier = ajouterJours(momentLocal(maintenant, etab.fuseau).date, -1);
      const p = lirePeriode({ du: q.du ?? ajouterJours(q.au ?? hier, -13), au: q.au ?? hier }, etab.fuseau, maintenant), au = p.au > hier ? hier : p.au;
      if (p.du > au) return { periode: { du: p.du, au }, comparaisons: [], bilan: bilanDesComparaisons([]), sansPrevision: [] as string[] };
      const gardeesDe = await tx.select().from(gardees).where(and(eq(gardees.etablissementId, e), gte(gardees.jour, p.du), lte(gardees.jour, au))).orderBy(asc(gardees.jour));
      const { chiffres } = await this.chiffres.calculer(tx, etab, { du: p.du, au }, maintenant);
      const reel = new Map(chiffres.parJour.map((j) => [j.jour, j]));
      const comparaisons = gardeesDe.map((g) => {
        const r = reel.get(g.jour);
        return comparer(g.jour, { couverts: { bas: g.couvertsBas, prevu: g.couverts, haut: g.couvertsHaut }, ca: { bas: g.caBas, prevu: g.ca, haut: g.caHaut } }, { couverts: r?.couverts ?? 0, ca: r?.ttc ?? 0 });
      });
      const avec = new Set(gardeesDe.map((g) => g.jour));
      const sansPrevision: string[] = [];
      for (let j = p.du; j <= au; j = ajouterJours(j, 1)) if (!avec.has(j)) sansPrevision.push(j);
      return { periode: { du: p.du, au }, comparaisons, bilan: bilanDesComparaisons(comparaisons), sansPrevision };
    });
  }
}
