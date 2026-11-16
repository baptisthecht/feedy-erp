/**
 * L'Abonnement (A54) : l'abonnement du restaurant à Feedy. Ce qui se vend : un socle, compris dans tout abonnement, et neuf apps (packages/core/src/offres.ts),
 * qui regroupent chacune plusieurs modules. Un forfait regroupe des apps, ou on choisit les apps une à une (« carte » : le socle plus les apps choisies) ;
 * activer ou couper une app active ou coupe tous ses modules, par le service existant du socle (socle.apps), qui gère déjà les dépendances.
 * AUCUN PRÉLÈVEMENT RÉEL : il n'y a pas de prestataire de paiement. Les prix sont ceux d'un exemple (tarifs.ts).
 * Un impayé laisse un délai avant toute coupure, et ne bloque jamais l'encaissement (règle A54-R2) : voir situation(), entretien() et APPS_DE_L_ENCAISSEMENT.
 */
import { type Offre, OFFRES, offre, offreDuModule, SOCLE } from "@feedy/core";
import { and, asc, eq, sql } from "drizzle-orm";
import { bigint, boolean, date, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Apps } from "../../socle/apps.js";
import type { Auth } from "../../socle/auth.js";
import type { Base, Tx } from "../../socle/base/base.js";
import { membres, roles } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import type { Registre } from "../../socle/registre.js";
import { gerants } from "../gestion/controle.js";
import { ajouterJours, ecrireJour, momentLocal } from "../gestion/periode.js";
import { periodeDuMois } from "../compta/journal.calcul.js";
import { exiger } from "../../socle/auth.js";
import { etablissement } from "../salle/outils.js";
import { APPS_DE_L_ENCAISSEMENT, type Choix, coutDuMois, doitCouper, type Etat, type Formule, type LigneDePrix, ordreDeCoupure, prixMensuel, type Segment, situation } from "./abonnement.calcul.js";
import { DELAI_IMPAYE_JOURS, ESSAI_JOURS, MENTION_TARIFS, type Tarifs, TARIFS_EXEMPLE } from "./tarifs.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const abonnements = pgTable("abonnements", {
  compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").primaryKey(), etat: text("etat").$type<Etat>().notNull(), formule: text("formule").$type<Formule>(), forfait: text("forfait"),
  apps: text("apps").array().notNull(), // les clés des apps choisies une à une (formule « carte »)
   essaiFin: date("essai_fin", { mode: "string" }), impayeDepuis: le("impaye_depuis"), impayeLimite: le("impaye_limite"), resilieLe: le("resilie_le"),
  accesJusquAu: date("acces_jusqu_au", { mode: "string" }), creeLe: le("cree_le").notNull().defaultNow(),
});
const historique = pgTable("abonnement_historique", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), sorte: text("sorte").notNull(),
  tarifaire: boolean("tarifaire").notNull(), depuis: date("depuis", { mode: "string" }).notNull(), mensuel: integer("mensuel"), detail: jsonb("detail").$type<Record<string, unknown>>().notNull(), le: le("le").notNull().defaultNow(), par: uuid("par"),
});
type Ligne = typeof abonnements.$inferSelect;
/** Ce qu'on ne retrouve pas dans l'export : les secrets (mots de passe, codes, jetons) et la file technique des événements. */
const COLONNES_SECRETES = /(hash|empreinte|secret|mot_de_passe|totp|jeton)/i;
const TABLES_EXCLUES = new Set(["evenements", "liens"]);

export class Abonnement {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly apps: Apps, private readonly registre: Registre, private readonly auth: Auth,
              private readonly messagerie: Messagerie, private readonly tarifs: Tarifs = TARIFS_EXEMPLE) {}

  /** Comme les autres apps : accès, droit, transaction. Mais sans exiger que l'app Abonnement soit activée : c'est par elle qu'on s'abonne. */
  private async dansAbo<T>(ctx: Contexte, e: string, droit: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    exiger(ctx, droit);
    if (!ctx.etablissements.has(e)) throw introuvable("Cet établissement");
    return this.base.pourCompte(ctx.compteId, fn);
  }
  /** Un module se paie s'il est dans une des neuf apps ; ceux du socle sont compris. */
  private payante(cle: string): boolean {
    const o = offreDuModule(cle);
    return !!o && o !== SOCLE;
  }
  private nom = (cle: string) => this.registre.app(cle).nom;
  private async charger(tx: Tx, e: string): Promise<Ligne> {
    const [a] = await tx.select().from(abonnements).where(eq(abonnements.etablissementId, e));
    if (!a) throw conflit("pas-d-abonnement", "Commencez votre période d'essai avant de choisir une formule ou d'activer une app.");
    return a;
  }
  private choixDe(a: Pick<Ligne, "formule" | "forfait" | "apps">): Choix { return { formule: a.formule, forfait: a.forfait, offres: a.apps }; }
  /** Les lignes de prix du choix en cours : le forfait, ou le socle et chaque app choisie. */
  private lignes(a: Pick<Ligne, "formule" | "forfait" | "apps">): { mensuel: number; lignes: LigneDePrix[] } { return prixMensuel(this.choixDe(a), this.tarifs); }
  /** Le socle, les neuf apps (avec leur prix, leurs modules nommés, si elles sont en marche et comprises dans le forfait en cours) et les forfaits. */
  private catalogue(ab: Pick<Ligne, "formule" | "forfait" | "apps"> | null, actives: Set<string>) {
    const forfait = ab?.formule === "forfait" && ab.forfait ? this.tarifs.forfaits[ab.forfait] : undefined, modules = (o: Offre) => o.modules.map((m) => ({ cle: m, nom: this.nom(m) }));
    return {
      socle: { cle: SOCLE.cle, nom: SOCLE.nom, description: SOCLE.description, prix: this.tarifs.prixSocle, modules: modules(SOCLE) },
      apps: OFFRES.map((o) => ({
        cle: o.cle, nom: o.nom, description: o.description, prix: this.tarifs.prixOffres[o.cle]!, modules: modules(o),
        active: o.modules.every((m) => actives.has(m)), dansLeForfait: !!forfait?.offres.includes(o.cle), choisie: ab?.formule === "carte" && ab.apps.includes(o.cle),
      })),
      forfaits: Object.entries(this.tarifs.forfaits).map(([cle, f]) => ({ cle, nom: f.nom, description: f.description, prix: f.prix, apps: f.offres.map((c) => ({ cle: c, nom: offre(c)!.nom })) })),
    };
  }
  /** Refuse de couper des modules dont un module actif qui reste a besoin. */
  private verifierCoupure(actives: Set<string>, aCouper: string[]) {
    for (const c of aCouper) {
      const utilisee = this.registre.utiliseePar(c).filter((d) => actives.has(d) && !aCouper.includes(d));
      if (utilisee.length) throw conflit("app-utilisee", `${this.nom(c)} sert à : ${utilisee.map(this.nom).join(", ")}. Gardez-la dans votre choix, ou coupez d'abord ces apps.`, { app: c, dependantes: utilisee });
    }
  }
  private async ecrire(tx: Tx, ctx: { compteId: string; membreId?: string | null }, e: string, sorte: string, o: { depuis: string; mensuel?: number; detail?: Record<string, unknown> }) {
    await tx.insert(historique).values({ compteId: ctx.compteId, etablissementId: e, sorte, tarifaire: o.mensuel !== undefined, depuis: o.depuis, mensuel: o.mensuel ?? null, detail: o.detail ?? {}, par: ctx.membreId ?? null });
  }
  private async aujourdhui(tx: Tx, e: string): Promise<string> { return momentLocal(new Date(), (await etablissement(tx, e)).fuseau).date; }

  // ---------- Voir

  /** Le socle, les neuf apps avec leur prix (d'exemple) et les forfaits. */
  async offres(ctx: Contexte, e: string) {
    return this.dansAbo(ctx, e, "abonnement.voir", async (tx) => {
      const [a] = await tx.select().from(abonnements).where(eq(abonnements.etablissementId, e));
      return { mention: MENTION_TARIFS, essaiJours: ESSAI_JOURS, ...this.catalogue(a ?? null, new Set(await this.apps.actives(ctx, e))) };
    });
  }
  /** L'abonnement de l'établissement : son état, sa formule, ce que coûte le mois en cours (ligne par ligne), le socle, les apps et les forfaits, et les modules activés. */
  async etat(ctx: Contexte, e: string, maintenant = new Date()) {
    return this.dansAbo(ctx, e, "abonnement.voir", async (tx) => {
      const [a] = await tx.select().from(abonnements).where(eq(abonnements.etablissementId, e)), etab = await etablissement(tx, e), actives = await this.apps.actives(ctx, e);
      const catalogue = this.catalogue(a ?? null, new Set(actives));
      if (!a) return {
        commence: false as const, mention: MENTION_TARIFS, essaiJours: ESSAI_JOURS, appsActives: actives, ...catalogue,
        etat: undefined, situation: undefined, formule: undefined, forfait: undefined, appsChoisies: undefined, essaiFin: undefined, impayeLimite: undefined, accesJusquAu: undefined,
        prixMensuel: undefined, lignes: undefined, coutDuMois: undefined, monnaie: undefined,
      };
      const aujourdhui = momentLocal(maintenant, etab.fuseau).date, mois = aujourdhui.slice(0, 7);
      const segments: Segment[] = (await tx.select().from(historique).where(and(eq(historique.etablissementId, e), eq(historique.tarifaire, true))).orderBy(asc(historique.id))).map((h) => ({ du: h.depuis, mensuel: h.mensuel ?? 0 }));
      const prix = this.lignes(a), s = situation({ etat: a.etat, formule: a.formule, essaiFin: a.essaiFin, impayeLimite: a.impayeLimite, accesJusquAu: a.accesJusquAu }, maintenant, aujourdhui);
      return {
        commence: true as const, mention: MENTION_TARIFS, etat: a.etat, situation: s, formule: a.formule, forfait: a.forfait, appsChoisies: a.apps, essaiFin: a.essaiFin, impayeLimite: a.impayeLimite, accesJusquAu: a.accesJusquAu,
        prixMensuel: prix.mensuel, lignes: prix.lignes, coutDuMois: coutDuMois(segments, mois), appsActives: actives, monnaie: etab.monnaie, ...catalogue,
      };
    });
  }

  // ---------- Commencer, choisir, changer

  /** Commence la période d'essai : tout s'active sans rien payer pendant 30 jours (A54-F4). */
  async demarrerEssai(ctx: Contexte, e: string) {
    return this.dansAbo(ctx, e, "abonnement.gerer", async (tx) => {
      const [deja] = await tx.select({ etat: abonnements.etat }).from(abonnements).where(eq(abonnements.etablissementId, e));
      if (deja) throw conflit("deja-commence", "Cet établissement a déjà un abonnement. Choisissez une formule dans l'abonnement.");
      const aujourdhui = await this.aujourdhui(tx, e), essaiFin = ajouterJours(aujourdhui, ESSAI_JOURS - 1);
      await tx.insert(abonnements).values({ compteId: ctx.compteId, etablissementId: e, etat: "essai", apps: [], essaiFin });
      await this.ecrire(tx, ctx, e, "essai", { depuis: aujourdhui, mensuel: 0, detail: { essaiFin } });
      await noter(tx, ctx, "abonnement.essai", { etablissementId: e, donnees: { essaiFin } });
      await this.evenements.publier(tx, ctx.compteId, "abonnement", "abonnement.essai.commence", { etablissementId: e, donnees: { essaiFin } });
      return { essaiFin };
    });
  }
  /**
   * Choisit un forfait : les modules de ses apps sont activés (avec ceux dont ils ont besoin). Les modules payants déjà activés qui n'en font pas partie se coupent seulement si on le confirme (« couper »),
   * pour qu'un changement ne retire jamais rien par surprise ; leurs données restent (règle A54-R1). Le socle ne se coupe jamais.
   */
  async choisirForfait(ctx: Contexte, e: string, forfait: string, o: { couper?: boolean } = {}) {
    const f = this.tarifs.forfaits[forfait];
    if (!f) throw introuvable("Ce forfait");
    return this.appliquer(ctx, e, { formule: "forfait", forfait }, f.offres, o.couper ?? false);
  }
  /** Choisit des apps une à une (clés de packages/core/src/offres.ts) : mêmes garde-fous qu'un forfait. Ce qu'on paie, c'est le socle plus chaque app choisie. */
  async choisirApps(ctx: Contexte, e: string, apps: string[], o: { couper?: boolean } = {}) {
    const choisies = [...new Set(apps)];
    for (const cle of choisies) {
      const x = offre(cle);
      if (!x) throw introuvable(`L'app « ${cle} »`);
      if (x === SOCLE) throw conflit("app-comprise", `${SOCLE.nom} est compris dans tout abonnement, sans supplément : inutile de le choisir.`, { app: cle });
    }
    return this.appliquer(ctx, e, { formule: "carte" }, choisies, o.couper ?? false);
  }
  private async appliquer(ctx: Contexte, e: string, formule: { formule: Formule; forfait?: string }, offres: string[], couper: boolean) {
    const ab = await this.dansAbo(ctx, e, "abonnement.gerer", (tx) => this.charger(tx, e));
    const souhaitees = offres.flatMap((c) => offre(c)!.modules), actives = new Set(await this.apps.actives(ctx, e)), besoin = new Set([...souhaitees, ...souhaitees.flatMap((s) => this.registre.besoinsComplets(s))]);
    const horsChoix = [...actives].filter((c) => this.payante(c) && !besoin.has(c));
    if (horsChoix.length && !couper)
      throw conflit("apps-a-couper", `Ce choix ne comprend pas : ${horsChoix.map(this.nom).join(", ")}. Ces apps sont activées aujourd'hui. Confirmez pour les couper (leurs données restent), ou ajoutez-les à votre choix.`, { apps: horsChoix });
    this.verifierCoupure(actives, horsChoix);
    for (const c of souhaitees) if (!actives.has(c)) await this.apps.activer(ctx, e, c, { avecCeQuIlFaut: true });
    for (const c of ordreDeCoupure(horsChoix, (x) => this.registre.utiliseePar(x))) await this.apps.couper(ctx, e, c);
    return this.dansAbo(ctx, e, "abonnement.gerer", async (tx) => {
      const aujourdhui = await this.aujourdhui(tx, e), enEssai = ab.etat !== "actif" && !!ab.essaiFin && aujourdhui <= ab.essaiFin;
      const depuis = enEssai ? ajouterJours(ab.essaiFin!, 1) : aujourdhui; // pendant l'essai, le prix ne commence qu'après
      const nouveau = { formule: formule.formule, forfait: formule.forfait ?? null, apps: formule.formule === "carte" ? offres : [] };
      const prix = this.lignes(nouveau);
      await tx.update(abonnements).set({ ...nouveau, etat: ab.etat === "resilie" ? (enEssai ? "essai" : "actif") : ab.etat, resilieLe: null, accesJusquAu: null }).where(eq(abonnements.etablissementId, e));
      await this.ecrire(tx, ctx, e, formule.formule, { depuis, mensuel: prix.mensuel, detail: { forfait: formule.forfait ?? null, apps: nouveau.apps, modulesCoupes: horsChoix, lignes: prix.lignes, coupees: horsChoix } });
      await noter(tx, ctx, "abonnement.formule", { etablissementId: e, donnees: { formule: formule.formule, forfait: formule.forfait ?? null, apps: nouveau.apps, mensuel: prix.mensuel, coupees: horsChoix } });
      await this.evenements.publier(tx, ctx.compteId, "abonnement", "abonnement.formule.changee", { etablissementId: e, donnees: { formule: formule.formule, forfait: formule.forfait ?? null, mensuel: prix.mensuel } });
      return { formule: formule.formule, forfait: formule.forfait ?? null, appsChoisies: nouveau.apps, ...prix, depuis, coupees: horsChoix };
    });
  }

  // ---------- Activer ou couper une app (A54-F7)

  /**
   * Active une app (« cle » est celle d'une des neuf apps) : tous ses modules sont activés et servent tout de suite (A54-C1). Les modules du socle dont elle a besoin sont proposés avec :
   * sans « avecCeQuIlFaut », on refuse en les nommant. Dans un forfait, une app qui n'en fait pas partie est refusée ; à la carte, elle s'ajoute au prix.
   */
  async activerApp(ctx: Contexte, e: string, cle: string, o: { avecCeQuIlFaut?: boolean } = {}) {
    const x = offre(cle);
    if (!x) throw introuvable("Cette app");
    if (x === SOCLE) throw conflit("app-comprise", `${SOCLE.nom} est compris dans tout abonnement, sans supplément : inutile de l'activer.`, { app: cle });
    const ab = await this.dansAbo(ctx, e, "abonnement.gerer", (tx) => this.charger(tx, e));
    if (ab.etat === "resilie") throw conflit("abonnement-resilie", "Cet abonnement est résilié. Choisissez une formule pour le reprendre.");
    if (ab.formule === "forfait") {
      const f = this.tarifs.forfaits[ab.forfait!]!;
      if (!f.offres.includes(cle)) throw conflit("hors-forfait", `${x.nom} ne fait pas partie du forfait ${f.nom}. Passez à la carte ou à un forfait qui la comprend.`, { apps: [cle] });
    }
    const actives = new Set(await this.apps.actives(ctx, e));
    const manquent = [...new Set(x.modules.flatMap((m) => this.registre.besoinsComplets(m)))].filter((d) => !x.modules.includes(d) && !actives.has(d));
    if (manquent.length && !o.avecCeQuIlFaut)
      throw conflit("apps-manquantes", `${x.nom} a besoin de : ${manquent.map(this.nom).join(", ")}. Activez-les avec elle.`, { manquent });
    const activees: string[] = [];
    for (const m of x.modules) activees.push(...(await this.apps.activer(ctx, e, m, { avecCeQuIlFaut: true })));
    return this.suivreLesApps(ctx, e, ab, { activees }, [...new Set([...ab.apps, cle])]);
  }
  /** Coupe une app : tous ses modules, dans l'ordre qui passe ; leurs données restent (règle A54-R1). On refuse si un module resté actif en a besoin. À la carte, le prix baisse tout de suite. */
  async couperApp(ctx: Contexte, e: string, cle: string) {
    const x = offre(cle);
    if (!x) throw introuvable("Cette app");
    if (x === SOCLE) throw conflit("app-du-socle", `${SOCLE.nom} est compris dans tout abonnement : il ne se coupe pas.`, { app: cle });
    const ab = await this.dansAbo(ctx, e, "abonnement.gerer", (tx) => this.charger(tx, e));
    const actives = new Set(await this.apps.actives(ctx, e)), aCouper = x.modules.filter((m) => actives.has(m));
    this.verifierCoupure(actives, aCouper);
    for (const m of ordreDeCoupure(aCouper, (c) => this.registre.utiliseePar(c))) await this.apps.couper(ctx, e, m);
    return this.suivreLesApps(ctx, e, ab, { coupee: cle, modulesCoupes: aCouper }, ab.apps.filter((a) => a !== cle));
  }
  /** À la carte, le prix suit les apps choisies. Dans un forfait ou pendant l'essai sans choix, rien à recalculer. */
  private async suivreLesApps<T extends object>(ctx: Contexte, e: string, ab: Ligne, retour: T, offres: string[]) {
    if (ab.formule !== "carte") return { ...retour, formule: ab.formule, prixMensuel: this.lignes(ab).mensuel };
    return this.dansAbo(ctx, e, "abonnement.gerer", async (tx) => {
      const prix = this.lignes({ formule: "carte", forfait: null, apps: offres }), aujourdhui = await this.aujourdhui(tx, e);
      const enEssai = ab.etat !== "actif" && !!ab.essaiFin && aujourdhui <= ab.essaiFin, depuis = enEssai ? ajouterJours(ab.essaiFin!, 1) : aujourdhui;
      await tx.update(abonnements).set({ apps: offres }).where(eq(abonnements.etablissementId, e));
      await this.ecrire(tx, ctx, e, "apps", { depuis, mensuel: prix.mensuel, detail: { apps: offres, ...retour } });
      return { ...retour, formule: "carte" as const, appsChoisies: offres, prixMensuel: prix.mensuel, lignes: prix.lignes };
    });
  }

  // ---------- Résilier, partir avec ses données (A54-F8, F9)

  /**
   * Résilie sans appeler personne. L'accès reste jusqu'à la fin du mois (jusqu'à la fin de l'essai si on est en essai), et le prix s'arrête le mois suivant.
   * Les données restent, et on peut les récupérer avec exporterDonnees(), avant comme après.
   */
  async resilier(ctx: Contexte, e: string) {
    return this.dansAbo(ctx, e, "abonnement.gerer", async (tx) => {
      const a = await this.charger(tx, e), aujourdhui = await this.aujourdhui(tx, e);
      if (a.etat === "resilie") throw conflit("deja-resilie", `Cet abonnement est déjà résilié. Vous y avez accès jusqu'au ${a.accesJusquAu}.`, { accesJusquAu: a.accesJusquAu });
      const accesJusquAu = a.etat === "essai" && a.essaiFin && a.essaiFin >= aujourdhui ? a.essaiFin : periodeDuMois(aujourdhui.slice(0, 7)).au;
      await tx.update(abonnements).set({ etat: "resilie", resilieLe: new Date(), accesJusquAu, impayeDepuis: null, impayeLimite: null }).where(eq(abonnements.etablissementId, e));
      await this.ecrire(tx, ctx, e, "resiliation", { depuis: ajouterJours(accesJusquAu, 1), mensuel: 0, detail: { accesJusquAu } });
      await noter(tx, ctx, "abonnement.resilie", { etablissementId: e, donnees: { accesJusquAu } });
      await this.evenements.publier(tx, ctx.compteId, "abonnement", "abonnement.resilie", { etablissementId: e, donnees: { accesJusquAu } });
      return { accesJusquAu, donnees: "Vous pouvez récupérer toutes vos données avant et après la résiliation." };
    });
  }
  /**
   * Toutes les données du compte, en JSON : chaque table du restaurant, lue par la séparation des restaurants (un autre restaurant n'y apparaît jamais).
   * Les secrets (mots de passe, codes, jetons, empreintes de liens) n'y sont pas, ni la file technique des événements.
   * L'export couvre tous les établissements du compte.
   */
  async exporterDonnees(ctx: Contexte, e: string) {
    return this.dansAbo(ctx, e, "abonnement.gerer", async (tx) => {
      const noms = (await tx.execute(sql`SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'compte_id' AND has_table_privilege(table_schema || '.' || table_name, 'SELECT') ORDER BY table_name`)).rows as { table_name: string }[];
      const sortie: Record<string, unknown[]> = {};
      for (const { table_name: t } of noms.filter((x) => !TABLES_EXCLUES.has(x.table_name) && /^[a-z0-9_]+$/.test(x.table_name))) {
        const r = await tx.execute(sql`SELECT to_jsonb(t) AS ligne FROM ${sql.identifier(t)} t`);
        sortie[t] = (r.rows as { ligne: Record<string, unknown> }[]).map(({ ligne }) => Object.fromEntries(Object.entries(ligne).filter(([c]) => !COLONNES_SECRETES.test(c))));
      }
      await noter(tx, ctx, "abonnement.export", { etablissementId: e, donnees: { tables: Object.keys(sortie).length } });
      return { genereLe: new Date().toISOString(), compteId: ctx.compteId, etablissementId: e, tables: sortie, lignes: Object.values(sortie).reduce((n, l) => n + l.length, 0),
        exclus: { tables: [...TABLES_EXCLUES], colonnes: "mots de passe, codes, jetons et empreintes" } };
    });
  }

  // ---------- L'impayé : à brancher sur le prestataire de paiement, qui n'existe pas encore

  /**
   * Un paiement a échoué. L'abonnement passe en « impayé » avec une date limite : AVANT CETTE DATE, RIEN N'EST COUPÉ (règle A54-R2). Les gérants sont prévenus.
   * Pas de route HTTP : ce sera le prestataire de paiement qui appellera.
   */
  async marquerImpaye(compteId: string, e: string, o: { maintenant?: Date; delaiJours?: number } = {}) {
    const maintenant = o.maintenant ?? new Date(), limite = new Date(maintenant.getTime() + (o.delaiJours ?? DELAI_IMPAYE_JOURS) * 86_400_000);
    return this.base.pourCompte(compteId, async (tx) => {
      const [a] = await tx.select().from(abonnements).where(eq(abonnements.etablissementId, e)).for("update");
      if (!a) throw conflit("pas-d-abonnement", "Cet établissement n'a pas d'abonnement.");
      if (a.etat === "resilie") throw conflit("abonnement-resilie", "Cet abonnement est résilié : il n'y a rien à payer.");
      if (a.etat === "impaye") return { limite: a.impayeLimite! }; // le délai ne repart pas à zéro à chaque échec
      const etab = await etablissement(tx, e);
      await tx.update(abonnements).set({ etat: "impaye", impayeDepuis: maintenant, impayeLimite: limite }).where(eq(abonnements.etablissementId, e));
      await this.ecrire(tx, { compteId }, e, "impaye", { depuis: momentLocal(maintenant, etab.fuseau).date, detail: { limite: limite.toISOString() } });
      await noter(tx, { compteId }, "abonnement.impaye", { etablissementId: e, donnees: { limite: limite.toISOString() } });
      for (const destinataire of await gerants(tx, e))
        await this.messagerie.ecrire(tx, { canal: "email", destinataire, expediteur: "Feedy", modele: "abonnement-impaye", compteId, sujet: `Votre paiement Feedy n'a pas abouti, ${etab.nom}`,
          corps: `Bonjour,\n\nLe dernier paiement de votre abonnement Feedy n'a pas abouti. Vous avez jusqu'au ${ecrireJour(momentLocal(limite, etab.fuseau).date)} pour le régler, dans l'abonnement.\n\n`
            + `D'ici là, rien n'est coupé. Même après cette date, l'encaissement de votre salle ne sera jamais bloqué.` });
      await this.evenements.publier(tx, compteId, "abonnement", "abonnement.impaye", { etablissementId: e, donnees: { limite: limite.toISOString() } });
      return { limite };
    });
  }
  /** Le paiement est arrivé : l'abonnement redevient actif, plus aucun délai ne court. */
  async marquerPaye(compteId: string, e: string) {
    await this.base.pourCompte(compteId, async (tx) => {
      const [a] = await tx.select().from(abonnements).where(eq(abonnements.etablissementId, e)).for("update");
      if (!a || a.etat !== "impaye") return;
      await tx.update(abonnements).set({ etat: "actif", impayeDepuis: null, impayeLimite: null }).where(eq(abonnements.etablissementId, e));
      await this.ecrire(tx, { compteId }, e, "paye", { depuis: await this.aujourdhui(tx, e) });
      await noter(tx, { compteId }, "abonnement.paye", { etablissementId: e });
    });
  }

  // ---------- L'entretien : à appeler régulièrement (une fois par heure suffit)
  /**
   * Coupe les apps payantes des abonnements dont le délai est passé : essai fini sans choix (7 jours de grâce), impayé échu, résiliation arrivée à son terme.
   * Garde-fous : jamais avant la date limite ; jamais une app de l'encaissement ni celles dont elles ont besoin ; rien tant qu'une table est ouverte (le service est en cours),
   * on réessaie au tour suivant. Les données restent (règle A54-R1). « seulement » limite le tour à un établissement.
   */
  async entretien(maintenant = new Date(), o: { seulement?: string } = {}): Promise<{ coupees: { etablissementId: string; apps: string[] }[]; reportees: number }> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id FROM abonnements_a_suivre(${maintenant.toISOString()}::timestamptz)`));
    const coupees: { etablissementId: string; apps: string[] }[] = [];
    let reportees = 0;
    for (const x of (r.rows as { compte_id: string; etablissement_id: string }[]).filter((y) => !o.seulement || y.etablissement_id === o.seulement)) {
      const issue = await this.suivre(x.compte_id, x.etablissement_id, maintenant);
      if (issue === "reportee") reportees++; else if (issue && issue.length) coupees.push({ etablissementId: x.etablissement_id, apps: issue });
    }
    return { coupees, reportees };
  }
  private async suivre(compteId: string, e: string, maintenant: Date): Promise<string[] | "reportee" | null> {
    const lu = await this.base.pourCompte(compteId, async (tx) => {
      const [a] = await tx.select().from(abonnements).where(eq(abonnements.etablissementId, e)), etab = await etablissement(tx, e);
      if (!a) return null;
      const s = situation({ etat: a.etat, formule: a.formule, essaiFin: a.essaiFin, impayeLimite: a.impayeLimite, accesJusquAu: a.accesJusquAu }, maintenant, momentLocal(maintenant, etab.fuseau).date);
      if (!doitCouper(s)) return null;
      const [ouverte] = (await tx.execute(sql`SELECT 1 AS x FROM commandes WHERE etablissement_id = ${e}::uuid AND fermee_le IS NULL AND refusee_le IS NULL AND ouverte_le > now() - interval '12 hours' LIMIT 1`)).rows;
      const [g] = await tx.select({ u: membres.utilisateurId }).from(membres).innerJoin(roles, eq(roles.id, membres.roleId)).where(and(eq(roles.cle, "gerant"), eq(membres.actif, true))).limit(1);
      return { enService: !!ouverte, gerant: g?.u ?? null, situation: s };
    });
    if (!lu) return null;
    if (lu.enService) return "reportee"; // jamais en plein service
    if (!lu.gerant) return null;
    const ctx = await this.auth.contexte(lu.gerant, compteId);
    const actives = new Set(await this.apps.actives(ctx, e));
    // on garde l'encaissement, tout ce qui est compris, et tout ce dont ces apps ont besoin
    const gardees = [...actives].filter((c) => !this.payante(c) || (APPS_DE_L_ENCAISSEMENT as readonly string[]).includes(c));
    const necessaires = new Set(gardees.flatMap((c) => [c, ...this.registre.besoinsComplets(c)]));
    const aCouper = [...actives].filter((c) => this.payante(c) && !necessaires.has(c));
    if (!aCouper.length) return null;
    for (const c of ordreDeCoupure(aCouper, (x) => this.registre.utiliseePar(x))) await this.apps.couper(ctx, e, c);
    await this.base.pourCompte(compteId, async (tx) => {
      await this.ecrire(tx, { compteId }, e, "coupure", { depuis: await this.aujourdhui(tx, e), detail: { apps: aCouper, situation: lu.situation } });
      await noter(tx, { compteId }, "abonnement.coupure", { etablissementId: e, donnees: { apps: aCouper, situation: lu.situation } });
      await this.evenements.publier(tx, compteId, "abonnement", "abonnement.apps.coupees", { etablissementId: e, donnees: { apps: aCouper, situation: lu.situation } });
    });
    return aCouper;
  }
}
