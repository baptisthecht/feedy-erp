/** L'app Pointage (A28) : arrivées, départs, pauses, écarts avec le planning, heures supplémentaires, corrections, validation de la semaine. */
import { and, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Auth } from "../../socle/auth.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, interdit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { APPS, dans, etablissement, type Fiche, ficheDe, maFiche, prevenir, reglagesDe, regler } from "./outils.js";
import { reglesTravail } from "./pays.js";
import { heuresPointees, type Position, surPlace, totalSemaine } from "./pointage.calcul.js";
import { corrections, creneaux, fiches, historique, pauses, pointages } from "./schema.js";
import { ajouterJours, ecrireDuree, ecrireJour, estJour, heureLocale, instant, jourLocal, lundiDe } from "./temps.js";

export type Action = "arrivee" | "depart" | "pause" | "reprise";
type Pointage = typeof pointages.$inferSelect;
type Source = Pointage["source"];
const VALIDER = "pointage.valider";
const ACTIONS: Action[] = ["arrivee", "depart", "pause", "reprise"];
const iso = (d: Date | null) => d?.toISOString() ?? null;

export class Pointages {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly auth: Auth, private readonly messagerie: Messagerie) {}

  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APPS.pointage, droit, fn); }
  private publier(tx: Tx, ctx: Contexte, etablissementId: string, type: string, donnees: Record<string, unknown>) {
    return this.evenements.publier(tx, ctx.compteId, "pointage", type, { etablissementId, donnees });
  }

  // ---------- Réglages
  async reglages(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => ({ ...(await reglagesDe(tx, e)).pointage, enregistrement: reglesTravail((await etablissement(tx, e)).pays).enregistrement, avertissement: reglesTravail((await etablissement(tx, e)).pays).avertissement }));
  }
  /** Tolérance de retard, arrondi des heures, pointage sur téléphone. Le téléphone demande l'adresse du restaurant : on ne pointe que sur place. */
  async regler(ctx: Contexte, e: string, p: { toleranceRetard?: number; arrondi?: number; telephone?: boolean; lieu?: { lat: number; lon: number; rayon: number } | null }): Promise<void> {
    if (p.toleranceRetard !== undefined && (!Number.isSafeInteger(p.toleranceRetard) || p.toleranceRetard < 0 || p.toleranceRetard > 60)) throw invalide("tolerance-invalide", "La tolérance de retard va de 0 à 60 minutes.");
    if (p.arrondi !== undefined && ![0, 5, 10, 15, 30].includes(p.arrondi)) throw invalide("arrondi-invalide", "Choisissez un arrondi : aucun, 5, 10, 15 ou 30 minutes.");
    if (p.lieu && (Math.abs(p.lieu.lat) > 90 || Math.abs(p.lieu.lon) > 180 || !(p.lieu.rayon >= 20 && p.lieu.rayon <= 2000))) throw invalide("lieu-invalide", "Indiquez la position du restaurant et un rayon entre 20 et 2 000 mètres.");
    await this.dans(ctx, e, VALIDER, async (tx) => {
      const r = { ...(await reglagesDe(tx, e)).pointage, ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) };
      if (r.telephone && !r.lieu) throw invalide("lieu-manquant", "Pour autoriser le pointage sur téléphone, indiquez d'abord la position du restaurant : on ne pointe que sur place.");
      await regler(tx, ctx.compteId, e, { pointage: r });
      await noter(tx, ctx, "pointage.reglages", { etablissementId: e, donnees: r });
    });
  }

  // ---------- Pointer
  private async ouvert(tx: Tx, ficheId: string): Promise<Pointage | undefined> {
    const [p] = await tx.select().from(pointages).where(and(eq(pointages.ficheId, ficheId), isNull(pointages.depart))).for("update");
    return p;
  }
  /** Le créneau publié de la personne le plus proche de cette heure (quatre heures avant ou après son début). */
  private async creneauProche(tx: Tx, ficheId: string, arrivee: Date): Promise<string | null> {
    const r = await tx.execute(sql`SELECT id FROM planning_creneaux WHERE fiche_id = ${ficheId}::uuid AND publie_le IS NOT NULL
      AND debut BETWEEN ${arrivee.toISOString()}::timestamptz - interval '4 hours' AND ${arrivee.toISOString()}::timestamptz + interval '4 hours'
      ORDER BY abs(extract(epoch FROM debut - ${arrivee.toISOString()}::timestamptz)) LIMIT 1`);
    return (r.rows[0] as { id: string } | undefined)?.id ?? null;
  }
  private async agir(tx: Tx, ctx: Contexte, e: string, f: Fiche, action: Action, source: Source) {
    if (!ACTIONS.includes(action)) throw invalide("action-inconnue", "Choisissez : arrivée, départ, pause ou reprise.");
    if (f.accesCoupeLe) throw conflit("personne-partie", `${f.nom} a quitté l'équipe.`);
    const etab = await etablissement(tx, e), maintenant = new Date(), heure = (d: Date) => heureLocale(d, etab.fuseau);
    const p = await this.ouvert(tx, f.id);
    const [pause] = p ? await tx.select().from(pauses).where(and(eq(pauses.pointageId, p.id), isNull(pauses.fin))) : [];
    if (action === "arrivee") {
      if (p) throw conflit("deja-pointe", `L'arrivée est déjà pointée, à ${heure(p.arrivee)}. Pointez le départ, ou demandez une correction si c'est une erreur.`);
      const [n] = await tx.insert(pointages).values({ compteId: ctx.compteId, etablissementId: e, ficheId: f.id, arrivee: maintenant, source, creneauId: await this.creneauProche(tx, f.id, maintenant) }).returning();
      await this.publier(tx, ctx, e, "pointage.arrivee", { pointageId: n!.id, ficheId: f.id, nom: f.nom });
      return { etat: "present" as const, nom: f.nom, pointageId: n!.id, heure: heure(maintenant), message: `Bonjour ${f.nom}. Arrivée pointée à ${heure(maintenant)}.` };
    }
    if (!p) throw conflit("pas-pointe", "Aucune arrivée n'est pointée. Pointez d'abord l'arrivée, ou demandez une correction si elle a été oubliée.");
    if (action === "pause") {
      if (pause) throw conflit("deja-en-pause", `La pause a déjà commencé, à ${heure(pause.debut)}.`);
      await tx.insert(pauses).values({ compteId: ctx.compteId, pointageId: p.id, debut: maintenant });
      return { etat: "en-pause" as const, nom: f.nom, pointageId: p.id, heure: heure(maintenant), message: `Pause commencée à ${heure(maintenant)}.` };
    }
    if (action === "reprise") {
      if (!pause) throw conflit("pas-en-pause", "Aucune pause n'est en cours.");
      await tx.update(pauses).set({ fin: maintenant }).where(eq(pauses.id, pause.id));
      return { etat: "present" as const, nom: f.nom, pointageId: p.id, heure: heure(maintenant), message: `Reprise pointée à ${heure(maintenant)}.` };
    }
    if (pause) await tx.update(pauses).set({ fin: maintenant }).where(eq(pauses.id, pause.id)); // partir en pause, c'est finir la pause
    await tx.update(pointages).set({ depart: maintenant }).where(eq(pointages.id, p.id));
    await this.publier(tx, ctx, e, "pointage.depart", { pointageId: p.id, ficheId: f.id, nom: f.nom });
    const h = await this.calculer(tx, { ...p, depart: maintenant }, e);
    return { etat: "parti" as const, nom: f.nom, pointageId: p.id, heure: heure(maintenant), message: `Départ pointé à ${heure(maintenant)}. ${ecrireDuree(h.minutesComptees)} de travail. À bientôt, ${f.nom}.` };
  }
  /** Pointer sur son téléphone. Il faut que le restaurant l'autorise, et être sur place (fonction A28-F6). */
  async pointer(ctx: Contexte, e: string, action: Action, o: { position?: Position } = {}) {
    return this.dans(ctx, e, null, async (tx) => {
      const r = (await reglagesDe(tx, e)).pointage;
      if (!r.telephone || !r.lieu) throw conflit("telephone-interdit", "Le pointage sur téléphone n'est pas autorisé ici. Pointez sur la tablette du restaurant, avec votre code personnel.");
      if (!o.position) throw invalide("position-manquante", "Autorisez la localisation sur votre téléphone : on ne pointe que sur place.");
      if (!surPlace(o.position, r.lieu)) throw conflit("pas-sur-place", "Vous n'êtes pas au restaurant. Rapprochez-vous, ou pointez sur la tablette.");
      return this.agir(tx, ctx, e, await maFiche(tx, ctx, e), action, "telephone");
    });
  }
  /** Pointer sur la tablette du restaurant avec son code personnel (fonction A28-F5). « ctx » est la session de la tablette ; le code dit qui pointe. */
  async pointerAvecCode(ctx: Contexte, e: string, code: string, action: Action) {
    if (!ctx.etablissements.has(e)) throw introuvable("Cet établissement");
    const qui = await this.auth.parCode(ctx.compteId, e, code);
    return this.dans(qui, e, null, async (tx) => this.agir(tx, qui, e, await maFiche(tx, qui, e), action, "tablette"));
  }
  /** Un responsable pointe pour quelqu'un (une personne sans accès au logiciel, par exemple). C'est noté. */
  async pointerPour(ctx: Contexte, e: string, ficheId: string, action: Action) {
    return this.dans(ctx, e, VALIDER, async (tx) => {
      const f = await ficheDe(tx, e, ficheId), r = await this.agir(tx, ctx, e, f, action, "responsable");
      await noter(tx, ctx, "pointage.pour-autrui", { etablissementId: e, cible: f.nom, donnees: { action, pointageId: r.pointageId } });
      return r;
    });
  }
  /** Qui est là en ce moment. Un employé ne voit que lui. */
  async presents(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e);
      const ps = await tx.select({ id: pointages.id, ficheId: pointages.ficheId, nom: fiches.nom, arrivee: pointages.arrivee }).from(pointages).innerJoin(fiches, eq(fiches.id, pointages.ficheId))
        .where(and(eq(pointages.etablissementId, e), isNull(pointages.depart), ctx.droits.has(VALIDER) ? undefined : eq(pointages.ficheId, moi.id))).orderBy(pointages.arrivee);
      const enPause = ps.length ? await tx.select({ pointageId: pauses.pointageId }).from(pauses).where(and(inArray(pauses.pointageId, ps.map((p) => p.id)), isNull(pauses.fin))) : [];
      return ps.map((p) => ({ pointageId: p.id, ficheId: p.ficheId, nom: p.nom, arrivee: p.arrivee, etat: enPause.some((x) => x.pointageId === p.id) ? "en-pause" as const : "present" as const }));
    });
  }

  // ---------- Calcul
  private async calculer(tx: Tx, p: Pointage, e: string) {
    const r = (await reglagesDe(tx, e)).pointage;
    const [c] = p.creneauId ? await tx.select().from(creneaux).where(eq(creneaux.id, p.creneauId)) : [];
    return heuresPointees({ ...p, pauses: await tx.select().from(pauses).where(eq(pauses.pointageId, p.id)) }, c ?? null, r);
  }
  /** Les pointages de l'établissement dont l'arrivée tombe entre deux jours (compris), avec leurs heures calculées. */
  private async periode(tx: Tx, e: string, du: string, au: string, ficheId?: string) {
    const etab = await etablissement(tx, e), r = (await reglagesDe(tx, e)).pointage;
    const ps = await tx.select().from(pointages).where(and(eq(pointages.etablissementId, e), gte(pointages.arrivee, instant(du, "00:00", etab.fuseau)), lt(pointages.arrivee, instant(ajouterJours(au, 1), "00:00", etab.fuseau)),
      ficheId ? eq(pointages.ficheId, ficheId) : undefined)).orderBy(pointages.arrivee);
    const pa = ps.length ? await tx.select().from(pauses).where(inArray(pauses.pointageId, ps.map((p) => p.id))) : [];
    const ids = ps.map((p) => p.creneauId).filter((x): x is string => !!x), cs = ids.length ? await tx.select().from(creneaux).where(inArray(creneaux.id, ids)) : [];
    return { etab, lignes: ps.map((p) => {
      const h = heuresPointees({ ...p, pauses: pa.filter((x) => x.pointageId === p.id) }, cs.find((c) => c.id === p.creneauId) ?? null, r);
      return { id: p.id, ficheId: p.ficheId, jour: jourLocal(p.arrivee, etab.fuseau), arrivee: p.arrivee, depart: p.depart, de: heureLocale(p.arrivee, etab.fuseau), a: p.depart ? heureLocale(p.depart, etab.fuseau) : null, source: p.source, valide: p.valideLe !== null, creneauId: p.creneauId, ...h };
    }) };
  }

  // ---------- Feuilles d'heures, écarts
  /**
   * La feuille d'heures d'une semaine, personne par personne : chaque pointage, le total, les heures prévues, les heures supplémentaires
   * (au-delà de la durée du contrat, ou du seuil du pays). Le responsable voit tout le monde ; un employé ne voit que la sienne.
   */
  async feuilles(ctx: Contexte, e: string, lundi: string, o: { ficheId?: string } = {}) {
    if (!estJour(lundi)) throw invalide("date-invalide", "Indiquez la semaine par son lundi, sous la forme 2026-11-16.");
    const l = lundiDe(lundi);
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e), tout = ctx.droits.has(VALIDER);
      if (!tout && o.ficheId && o.ficheId !== moi.id) throw interdit(VALIDER);
      const ficheId = tout ? o.ficheId : moi.id;
      const { etab, lignes } = await this.periode(tx, e, l, ajouterJours(l, 6), ficheId), seuil = reglesTravail(etab.pays).seuilHeuresSup;
      const fs = await tx.select().from(fiches).where(and(eq(fiches.etablissementId, e), ficheId ? eq(fiches.id, ficheId) : undefined)).orderBy(fiches.nom);
      return { lundi: l, feuilles: fs.filter((f) => ficheId || lignes.some((x) => x.ficheId === f.id)).map((f) => {
        const ps = lignes.filter((x) => x.ficheId === f.id), t = totalSemaine(ps.filter((p) => !p.enCours).map((p) => p.minutesComptees), f.minutesSemaine ?? seuil);
        return { ficheId: f.id, nom: f.nom, pointages: ps, minutes: t.minutes, minutesPrevues: ps.reduce((s, p) => s + (p.minutesPrevues ?? 0), 0), supplementaires: t.supplementaires,
          enCours: ps.some((p) => p.enCours), valide: ps.length > 0 && ps.every((p) => p.valide) };
      }) };
    });
  }
  /** Les écarts de la semaine avec le planning : retards, départs avant l'heure, absences (un créneau publié sans pointage), présences non prévues. */
  async ecarts(ctx: Contexte, e: string, lundi: string) {
    if (!estJour(lundi)) throw invalide("date-invalide", "Indiquez la semaine par son lundi, sous la forme 2026-11-16.");
    const l = lundiDe(lundi);
    return this.dans(ctx, e, VALIDER, async (tx) => {
      const { etab, lignes } = await this.periode(tx, e, l, ajouterJours(l, 6));
      const noms = Object.fromEntries((await tx.select({ id: fiches.id, nom: fiches.nom }).from(fiches).where(eq(fiches.etablissementId, e))).map((f) => [f.id, f.nom]));
      const cs = await tx.select().from(creneaux).where(and(eq(creneaux.etablissementId, e), sql`${creneaux.publieLe} IS NOT NULL`, sql`${creneaux.ficheId} IS NOT NULL`,
        gte(creneaux.debut, instant(l, "00:00", etab.fuseau)), lt(creneaux.debut, instant(ajouterJours(l, 7), "00:00", etab.fuseau)), lt(creneaux.fin, new Date())));
      const ecarts: { sorte: "retard" | "depart-anticipe" | "absence" | "non-prevu" | "depassement"; ficheId: string; nom: string; jour: string; minutes: number; pointageId: string | null; creneauId: string | null; message: string }[] = [];
      const ajouter = (sorte: (typeof ecarts)[number]["sorte"], ficheId: string, jour: string, minutes: number, pointageId: string | null, creneauId: string | null, phrase: string) =>
        ecarts.push({ sorte, ficheId, nom: noms[ficheId] ?? "", jour, minutes, pointageId, creneauId, message: `${noms[ficheId]} ${phrase} ${ecrireJour(jour)}.` });
      for (const p of lignes) {
        if (!p.creneauId) { ajouter("non-prevu", p.ficheId, p.jour, p.minutesComptees, p.id, null, "a travaillé sans être au planning"); continue; }
        if (p.retard > 0) ajouter("retard", p.ficheId, p.jour, p.retard, p.id, p.creneauId, `est arrivé avec ${ecrireDuree(p.retard)} de retard`);
        if (p.departAnticipe > 0) ajouter("depart-anticipe", p.ficheId, p.jour, p.departAnticipe, p.id, p.creneauId, `est parti ${ecrireDuree(p.departAnticipe)} avant l'heure`);
        if (p.ecart !== null && p.ecart > 0) ajouter("depassement", p.ficheId, p.jour, p.ecart, p.id, p.creneauId, `a travaillé ${ecrireDuree(p.ecart)} de plus que prévu`);
      }
      for (const c of cs) if (!lignes.some((p) => p.creneauId === c.id))
        ajouter("absence", c.ficheId!, jourLocal(c.debut, etab.fuseau), Math.round((c.fin.getTime() - c.debut.getTime()) / 60_000) - c.pauseMinutes, null, c.id, "n'a pas pointé son créneau");
      return { lundi: l, ecarts: ecarts.sort((a, b) => a.jour.localeCompare(b.jour) || a.nom.localeCompare(b.nom)) };
    });
  }

  // ---------- Corriger : toujours avec une trace (règle A28-R1)
  /** Change un pointage (ou crée celui qui a été oublié), et garde qui, quand, pourquoi, l'avant et l'après. */
  private async appliquer(tx: Tx, ctx: Contexte, e: string, f: Fiche, p: { pointageId?: string | null; arrivee?: Date; depart?: Date | null; pauseMinutes?: number | null }, motif: string): Promise<string> {
    let avant: Pointage | undefined;
    if (p.pointageId) {
      [avant] = await tx.select().from(pointages).where(and(eq(pointages.id, p.pointageId), eq(pointages.etablissementId, e), eq(pointages.ficheId, f.id))).for("update");
      if (!avant) throw introuvable("Ce pointage");
      if (avant.valideLe) throw conflit("heures-validees", "Ces heures sont déjà validées. Annulez d'abord la validation de la semaine, puis corrigez.");
    }
    const arrivee = p.arrivee ?? avant?.arrivee, depart = p.depart === undefined ? avant?.depart ?? null : p.depart;
    if (!arrivee) throw invalide("heure-manquante", "Indiquez l'heure d'arrivée.");
    if (depart && depart <= arrivee) throw invalide("heures-inversees", "Le départ doit venir après l'arrivée.");
    if ((depart ?? arrivee) > new Date(Date.now() + 60_000)) throw invalide("heure-future", "On ne pointe pas une heure qui n'est pas encore arrivée.");
    if (depart && depart.getTime() - arrivee.getTime() > 24 * 3_600_000) throw invalide("pointage-trop-long", "Un pointage ne dépasse pas 24 heures. Vérifiez les dates.");
    const pauseCorrigee = p.pauseMinutes === undefined ? avant?.pauseCorrigee ?? null : p.pauseMinutes;
    const chevauche = await tx.execute(sql`SELECT 1 FROM pointage_pointages WHERE fiche_id = ${f.id}::uuid AND id IS DISTINCT FROM ${avant?.id ?? null}::uuid
      AND arrivee < ${(depart ?? new Date()).toISOString()}::timestamptz AND coalesce(depart, now()) > ${arrivee.toISOString()}::timestamptz LIMIT 1`);
    if (chevauche.rows.length) throw conflit("pointages-qui-se-chevauchent", "Un autre pointage couvre déjà ces heures. Corrigez celui-là plutôt.");
    const creneauId = await this.creneauProche(tx, f.id, arrivee);
    const [apres] = avant
      ? await tx.update(pointages).set({ arrivee, depart, pauseCorrigee, creneauId }).where(eq(pointages.id, avant.id)).returning()
      : await tx.insert(pointages).values({ compteId: ctx.compteId, etablissementId: e, ficheId: f.id, arrivee, depart, pauseCorrigee, creneauId, source: "correction" }).returning();
    const trace = (x: Pointage | undefined) => x ? { arrivee: iso(x.arrivee), depart: iso(x.depart), pauseMinutes: x.pauseCorrigee } : {};
    await tx.insert(historique).values({ compteId: ctx.compteId, pointageId: apres!.id, par: ctx.membreId, motif, avant: trace(avant), apres: trace(apres) });
    await noter(tx, ctx, avant ? "pointage.modifie" : "pointage.ajoute", { etablissementId: e, cible: f.nom, donnees: { pointageId: apres!.id, motif, avant: trace(avant), apres: trace(apres) } });
    return apres!.id;
  }
  /** Le responsable corrige ou ajoute un pointage. Le motif est obligatoire. */
  async modifier(ctx: Contexte, e: string, p: { pointageId?: string | null; ficheId?: string; arrivee?: Date; depart?: Date | null; pauseMinutes?: number | null }, motif: string): Promise<string> {
    if (!motif?.trim()) throw invalide("motif-manquant", "Dites pourquoi vous changez ces heures : la raison est gardée avec la modification.");
    return this.dans(ctx, e, VALIDER, async (tx) => {
      let ficheId = p.ficheId;
      if (p.pointageId) { const [x] = await tx.select({ ficheId: pointages.ficheId }).from(pointages).where(and(eq(pointages.id, p.pointageId), eq(pointages.etablissementId, e))); if (!x) throw introuvable("Ce pointage"); ficheId = x.ficheId; }
      if (!ficheId) throw invalide("personne-manquante", "Indiquez la personne dont vous ajoutez les heures.");
      return this.appliquer(tx, ctx, e, await ficheDe(tx, e, ficheId), p, motif.trim());
    });
  }
  /** Un employé a oublié de pointer, ou s'est trompé : il demande une correction. Rien ne change avant la réponse du responsable (fonction A28-F8). */
  async demanderCorrection(ctx: Contexte, e: string, p: { pointageId?: string | null; arrivee: Date; depart: Date; pauseMinutes?: number | null; motif: string }): Promise<string> {
    if (!p.motif?.trim()) throw invalide("motif-manquant", "Expliquez en quelques mots ce qui s'est passé : « J'ai oublié de pointer en partant », par exemple.");
    if (!(p.arrivee instanceof Date) || !(p.depart instanceof Date) || Number.isNaN(p.arrivee.getTime()) || Number.isNaN(p.depart.getTime())) throw invalide("heure-manquante", "Indiquez l'heure d'arrivée et l'heure de départ.");
    if (p.depart <= p.arrivee) throw invalide("heures-inversees", "Le départ doit venir après l'arrivée.");
    if (p.depart > new Date(Date.now() + 60_000)) throw invalide("heure-future", "On ne pointe pas une heure qui n'est pas encore arrivée.");
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e);
      if (p.pointageId) {
        const [x] = await tx.select().from(pointages).where(and(eq(pointages.id, p.pointageId), eq(pointages.ficheId, moi.id)));
        if (!x) throw introuvable("Ce pointage");
        if (x.valideLe) throw conflit("heures-validees", "Ces heures sont déjà validées. Parlez-en à votre responsable.");
      }
      const [c] = await tx.insert(corrections).values({ compteId: ctx.compteId, etablissementId: e, ficheId: moi.id, pointageId: p.pointageId ?? null, arrivee: p.arrivee, depart: p.depart, pauseMinutes: p.pauseMinutes ?? null, motif: p.motif.trim(), demandePar: ctx.membreId }).returning({ id: corrections.id });
      await this.publier(tx, ctx, e, "pointage.correction.demandee", { correctionId: c!.id, ficheId: moi.id, nom: moi.nom });
      return c!.id;
    });
  }
  async deciderCorrection(ctx: Contexte, e: string, correctionId: string, d: { accepte: boolean; reponse?: string }): Promise<void> {
    await this.dans(ctx, e, VALIDER, async (tx) => {
      const [c] = await tx.select().from(corrections).where(and(eq(corrections.id, correctionId), eq(corrections.etablissementId, e))).for("update");
      if (!c) throw introuvable("Cette demande");
      if (c.statut !== "demandee") throw conflit("deja-decide", "Cette demande a déjà reçu une réponse.");
      const f = await ficheDe(tx, e, c.ficheId), etab = await etablissement(tx, e);
      let pointageId = c.pointageId;
      if (d.accepte) pointageId = await this.appliquer(tx, ctx, e, f, { pointageId: c.pointageId, arrivee: c.arrivee, depart: c.depart, ...(c.pauseMinutes !== null && { pauseMinutes: c.pauseMinutes }) }, `Demande de ${f.nom} : ${c.motif}`);
      await tx.update(corrections).set({ statut: d.accepte ? "acceptee" : "refusee", pointageId, decidePar: ctx.membreId, decideLe: new Date(), reponse: d.reponse?.trim() || null }).where(eq(corrections.id, correctionId));
      if (!d.accepte) await noter(tx, ctx, "pointage.correction.refusee", { etablissementId: e, cible: f.nom, donnees: { correctionId } });
      await this.publier(tx, ctx, e, "pointage.correction.decidee", { correctionId, ficheId: f.id, accepte: d.accepte });
      await prevenir(tx, this.messagerie, ctx.compteId, f, { modele: "correction-decidee", sujet: d.accepte ? "Vos heures sont corrigées" : "Votre demande de correction est refusée",
        corps: `Votre demande pour ${ecrireJour(jourLocal(c.arrivee, etab.fuseau))} (de ${heureLocale(c.arrivee, etab.fuseau)} à ${heureLocale(c.depart, etab.fuseau)}) est ${d.accepte ? "acceptée : vos heures sont corrigées" : "refusée"}.${d.reponse?.trim() ? `\n\n« ${d.reponse.trim()} »` : ""}` });
    });
  }
  /** Les demandes de correction : toutes pour le responsable, les siennes pour un employé. */
  async corrections(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e);
      return tx.select({ id: corrections.id, ficheId: corrections.ficheId, nom: fiches.nom, pointageId: corrections.pointageId, arrivee: corrections.arrivee, depart: corrections.depart, pauseMinutes: corrections.pauseMinutes, motif: corrections.motif,
        statut: corrections.statut, reponse: corrections.reponse, creeLe: corrections.creeLe }).from(corrections).innerJoin(fiches, eq(fiches.id, corrections.ficheId))
        .where(and(eq(corrections.etablissementId, e), ctx.droits.has(VALIDER) ? undefined : eq(corrections.ficheId, moi.id))).orderBy(corrections.creeLe);
    });
  }
  /** La trace d'un pointage : chaque modification, par qui, quand, pourquoi. Pour le responsable et pour la personne concernée. */
  async historique(ctx: Contexte, e: string, pointageId: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const [p] = await tx.select().from(pointages).where(and(eq(pointages.id, pointageId), eq(pointages.etablissementId, e)));
      if (!p) throw introuvable("Ce pointage");
      if (!ctx.droits.has(VALIDER) && p.ficheId !== (await maFiche(tx, ctx, e)).id) throw interdit(VALIDER);
      const r = await tx.execute(sql`SELECT h.le, h.motif, h.avant, h.apres, u.nom AS par FROM pointage_historique h LEFT JOIN membres m ON m.id = h.par LEFT JOIN utilisateurs u ON u.id = m.utilisateur_id WHERE h.pointage_id = ${pointageId}::uuid ORDER BY h.id`);
      return (r.rows as { le: string; motif: string; avant: Record<string, unknown>; apres: Record<string, unknown>; par: string | null }[]).map((h) => ({ ...h, le: new Date(h.le) }));
    });
  }

  // ---------- Validation des heures
  /** Valide les heures de la semaine (de tous, ou d'une personne). On refuse tant qu'un pointage est ouvert ou qu'une correction attend. Validées, les heures ne bougent plus. */
  async validerSemaine(ctx: Contexte, e: string, lundi: string, o: { ficheId?: string } = {}): Promise<{ valides: number }> {
    if (!estJour(lundi)) throw invalide("date-invalide", "Indiquez la semaine par son lundi, sous la forme 2026-11-16.");
    const l = lundiDe(lundi);
    return this.dans(ctx, e, VALIDER, async (tx) => {
      const { etab, lignes } = await this.periode(tx, e, l, ajouterJours(l, 6), o.ficheId);
      if (lignes.some((p) => p.enCours)) throw conflit("pointage-ouvert", "Un pointage de cette semaine n'a pas de départ. Corrigez-le avant de valider.");
      const [attente] = await tx.select({ id: corrections.id }).from(corrections).where(and(eq(corrections.etablissementId, e), eq(corrections.statut, "demandee"), o.ficheId ? eq(corrections.ficheId, o.ficheId) : undefined,
        gte(corrections.arrivee, instant(l, "00:00", etab.fuseau)), lt(corrections.arrivee, instant(ajouterJours(l, 7), "00:00", etab.fuseau))));
      if (attente) throw conflit("correction-en-attente", "Une demande de correction attend votre réponse pour cette semaine. Répondez-y avant de valider.");
      const ids = lignes.filter((p) => !p.valide).map((p) => p.id);
      if (ids.length) await tx.update(pointages).set({ valideLe: new Date(), validePar: ctx.membreId }).where(inArray(pointages.id, ids));
      await noter(tx, ctx, "pointage.semaine.validee", { etablissementId: e, cible: l, donnees: { pointages: ids.length, ...(o.ficheId && { ficheId: o.ficheId }) } });
      await this.publier(tx, ctx, e, "pointage.semaine.validee", { lundi: l, pointages: ids.length });
      return { valides: ids.length };
    });
  }
  /** Rouvre une semaine validée, pour pouvoir la corriger. C'est noté. */
  async annulerValidation(ctx: Contexte, e: string, lundi: string, motif: string): Promise<void> {
    if (!estJour(lundi)) throw invalide("date-invalide", "Indiquez la semaine par son lundi, sous la forme 2026-11-16.");
    if (!motif?.trim()) throw invalide("motif-manquant", "Dites pourquoi vous rouvrez cette semaine : la raison est gardée.");
    const l = lundiDe(lundi);
    await this.dans(ctx, e, VALIDER, async (tx) => {
      const { lignes } = await this.periode(tx, e, l, ajouterJours(l, 6));
      const ids = lignes.filter((p) => p.valide).map((p) => p.id);
      if (ids.length) await tx.update(pointages).set({ valideLe: null, validePar: null }).where(inArray(pointages.id, ids));
      await noter(tx, ctx, "pointage.semaine.rouverte", { etablissementId: e, cible: l, donnees: { pointages: ids.length, motif: motif.trim() } });
    });
  }
  /**
   * Les heures validées d'un mois, personne par personne, prêtes pour la paie sans ressaisie (critère A28-C1).
   * Les heures supplémentaires sont comptées par semaine, et rattachées au mois où la semaine se termine.
   */
  async heuresValidees(ctx: Contexte, e: string, mois: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) throw invalide("mois-invalide", "Indiquez le mois sous la forme 2026-11.");
    return this.dans(ctx, e, VALIDER, async (tx) => {
      const premier = `${mois}-01`, [a, m] = mois.split("-").map(Number), dernier = new Date(Date.UTC(a!, m!, 0)).toISOString().slice(0, 10);
      // on remonte au lundi de la première semaine, pour compter les semaines entières
      const { etab, lignes } = await this.periode(tx, e, lundiDe(premier), dernier), seuil = reglesTravail(etab.pays).seuilHeuresSup;
      const fs = await tx.select().from(fiches).where(eq(fiches.etablissementId, e)).orderBy(fiches.nom);
      const valides = lignes.filter((p) => p.valide);
      return { mois, nonValides: lignes.filter((p) => !p.valide && p.jour >= premier).length, personnes: fs.filter((f) => valides.some((p) => p.ficheId === f.id && p.jour >= premier)).map((f) => {
        const ps = valides.filter((p) => p.ficheId === f.id), semaines = new Map<string, number>();
        for (const p of ps) semaines.set(lundiDe(p.jour), (semaines.get(lundiDe(p.jour)) ?? 0) + p.minutesComptees);
        let supplementaires = 0;
        for (const [lundi, minutes] of semaines) { const dimanche = ajouterJours(lundi, 6); if (dimanche >= premier && dimanche <= dernier) supplementaires += totalSemaine([minutes], f.minutesSemaine ?? seuil).supplementaires; }
        const duMois = ps.filter((p) => p.jour >= premier);
        // le contrat et le taux ne se montrent qu'à qui gère l'équipe (exigence G-55)
        return { ficheId: f.id, nom: f.nom, ...(ctx.droits.has("equipe.gerer") && { contrat: f.contrat, tauxHoraire: f.tauxHoraire }), minutes: duMois.reduce((s, p) => s + p.minutesComptees, 0), supplementaires, jours: new Set(duMois.map((p) => p.jour)).size };
      }) };
    });
  }
}
