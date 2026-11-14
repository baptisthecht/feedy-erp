/** L'app Planning (A27) : créneaux par personne et par poste, modèles de semaine, disponibilités, publication, échanges, alertes, coût. */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, interdit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { APPS, dans, etablissement, type Fiche, ficheDe, maFiche, nomsDesFiches, prevenir, reglagesDe, regler } from "./outils.js";
import { reglesTravail } from "./pays.js";
import { alertesPlanning, coutPlanning, type CreneauCalc, partDuChiffre } from "./planning.calcul.js";
import { conges, creneaux, type CreneauModele, disponibilites, echanges, fiches, modeles } from "./schema.js";
import { ajouterJours, ecrireJour, estHeure, estJour, heureLocale, instant, jourLocal, jourSemaine, lundiDe } from "./temps.js";

export interface CreneauSaisi { ficheId?: string | null; poste: string; debut: Date; fin: Date; pauseMinutes?: number; note?: string | null }
type Creneau = typeof creneaux.$inferSelect;
const GERER = "planning.gerer";

export class Planning {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie) {}

  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APPS.planning, droit, fn); }
  private publierEvt(tx: Tx, ctx: Contexte, etablissementId: string, type: string, donnees: Record<string, unknown>) {
    return this.evenements.publier(tx, ctx.compteId, "planning", type, { etablissementId, donnees });
  }
  private lundi(lundi: string): string {
    if (!estJour(lundi)) throw invalide("date-invalide", "Indiquez la semaine par son lundi, sous la forme 2026-11-16.");
    return lundiDe(lundi);
  }
  private async deLaSemaine(tx: Tx, e: string, lundi: string, fuseau: string, marge = 0): Promise<Creneau[]> {
    const de = instant(ajouterJours(lundi, -marge), "00:00", fuseau), a = instant(ajouterJours(lundi, 7 + marge), "00:00", fuseau);
    return tx.select().from(creneaux).where(and(eq(creneaux.etablissementId, e), gte(creneaux.debut, de), lt(creneaux.debut, a))).orderBy(creneaux.debut);
  }
  private ecrire(c: Pick<Creneau, "debut" | "fin" | "poste">, fuseau: string): string {
    return `${ecrireJour(jourLocal(c.debut, fuseau))}, de ${heureLocale(c.debut, fuseau)} à ${heureLocale(c.fin, fuseau)} (${c.poste})`;
  }
  private vu(c: Creneau, noms: Record<string, string>, fuseau: string) {
    return { id: c.id, ficheId: c.ficheId, nom: c.ficheId ? noms[c.ficheId] ?? null : null, poste: c.poste, debut: c.debut, fin: c.fin, jour: jourLocal(c.debut, fuseau), de: heureLocale(c.debut, fuseau), a: heureLocale(c.fin, fuseau),
      pauseMinutes: c.pauseMinutes, note: c.note, publie: c.publieLe !== null };
  }
  private verifier(p: Partial<CreneauSaisi>, partiel = false): void {
    if ((!partiel || p.poste !== undefined) && !p.poste?.trim()) throw invalide("poste-manquant", "Indiquez le poste du créneau : Salle, Cuisine, Bar…");
    for (const d of [p.debut, p.fin]) if ((!partiel || d !== undefined) && (!(d instanceof Date) || Number.isNaN(d.getTime()))) throw invalide("heure-invalide", "Indiquez le début et la fin du créneau.");
    if (p.pauseMinutes !== undefined && (!Number.isSafeInteger(p.pauseMinutes) || p.pauseMinutes < 0)) throw invalide("pause-invalide", "La pause s'écrit en minutes.");
  }
  private duree(debut: Date, fin: Date): void {
    if (fin <= debut) throw invalide("heures-inversees", "Le créneau doit finir après avoir commencé.");
    if (fin.getTime() - debut.getTime() > 16 * 3_600_000) throw invalide("creneau-trop-long", "Un créneau ne dépasse pas 16 heures. Faites-en deux.");
  }
  private async personne(tx: Tx, e: string, ficheId: string): Promise<Fiche> {
    const f = await ficheDe(tx, e, ficheId);
    if (f.accesCoupeLe) throw conflit("personne-partie", `${f.nom} a quitté l'équipe. Choisissez quelqu'un d'autre.`);
    return f;
  }
  /** Prévient une personne d'un changement dans son planning publié (fonction A27-F8). */
  private async changement(tx: Tx, ctx: Contexte, ficheId: string | null, e: string, phrase: string): Promise<void> {
    if (!ficheId) return;
    const f = await ficheDe(tx, e, ficheId);
    await prevenir(tx, this.messagerie, ctx.compteId, f, { modele: "planning-change", sujet: "Votre planning a changé", corps: `${phrase}\n\nRetrouvez votre planning à jour dans Feedy.` });
  }

  // ---------- Réglages
  async reglages(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => ({ ...(await reglagesDe(tx, e)).planning, regles: reglesTravail((await etablissement(tx, e)).pays) }));
  }
  async regler(ctx: Contexte, e: string, p: { postes?: string[]; partVisee?: number | null }): Promise<void> {
    if (p.partVisee !== undefined && p.partVisee !== null && (typeof p.partVisee !== "number" || p.partVisee <= 0 || p.partVisee > 100)) throw invalide("part-invalide", "La part visée est un pourcentage du chiffre d'affaires, entre 1 et 100.");
    await this.dans(ctx, e, GERER, async (tx) => {
      const r = (await reglagesDe(tx, e)).planning;
      await regler(tx, ctx.compteId, e, { planning: { postes: p.postes ? [...new Set(p.postes.map((x) => x.trim()).filter(Boolean))] : r.postes, partVisee: p.partVisee === undefined ? r.partVisee : p.partVisee } });
    });
  }

  // ---------- Créneaux
  /** Crée un créneau, pour une personne ou pour un poste encore à couvrir. C'est un brouillon : les employés ne le voient qu'après la publication. */
  async creerCreneau(ctx: Contexte, e: string, p: CreneauSaisi): Promise<string> {
    this.verifier(p); this.duree(p.debut, p.fin);
    return this.dans(ctx, e, GERER, async (tx) => {
      if (p.ficheId) await this.personne(tx, e, p.ficheId);
      const [c] = await tx.insert(creneaux).values({ compteId: ctx.compteId, etablissementId: e, ficheId: p.ficheId ?? null, poste: p.poste.trim(), debut: p.debut, fin: p.fin, pauseMinutes: p.pauseMinutes ?? 0, note: p.note?.trim() || null }).returning({ id: creneaux.id });
      return c!.id;
    });
  }
  /** Modifie un créneau. S'il est déjà publié, la personne concernée est prévenue (et celle qui le reçoit, s'il change de mains). */
  async modifierCreneau(ctx: Contexte, e: string, creneauId: string, p: Partial<CreneauSaisi>): Promise<void> {
    this.verifier(p, true);
    await this.dans(ctx, e, GERER, async (tx) => {
      const [avant] = await tx.select().from(creneaux).where(and(eq(creneaux.id, creneauId), eq(creneaux.etablissementId, e))).for("update");
      if (!avant) throw introuvable("Ce créneau");
      if (p.ficheId) await this.personne(tx, e, p.ficheId);
      const [apres] = await tx.update(creneaux).set({ ...(p.ficheId !== undefined && { ficheId: p.ficheId }), ...(p.poste !== undefined && { poste: p.poste.trim() }), ...(p.debut !== undefined && { debut: p.debut }), ...(p.fin !== undefined && { fin: p.fin }),
        ...(p.pauseMinutes !== undefined && { pauseMinutes: p.pauseMinutes }), ...(p.note !== undefined && { note: p.note?.trim() || null }) }).where(eq(creneaux.id, creneauId)).returning();
      this.duree(apres!.debut, apres!.fin);
      if (!avant.publieLe) return;
      const fuseau = (await etablissement(tx, e)).fuseau;
      if (avant.ficheId !== apres!.ficheId) {
        await this.changement(tx, ctx, avant.ficheId, e, `Vous ne travaillez plus ${this.ecrire(avant, fuseau)}.`);
        await this.changement(tx, ctx, apres!.ficheId, e, `Un créneau vous est confié : ${this.ecrire(apres!, fuseau)}.`);
      } else if (avant.debut.getTime() !== apres!.debut.getTime() || avant.fin.getTime() !== apres!.fin.getTime() || avant.poste !== apres!.poste)
        await this.changement(tx, ctx, apres!.ficheId, e, `Votre créneau a changé.\nAvant : ${this.ecrire(avant, fuseau)}.\nMaintenant : ${this.ecrire(apres!, fuseau)}.`);
      await this.publierEvt(tx, ctx, e, "planning.creneau.modifie", { creneauId, ficheIds: [...new Set([avant.ficheId, apres!.ficheId].filter(Boolean))] });
    });
  }
  async supprimerCreneau(ctx: Contexte, e: string, creneauId: string): Promise<void> {
    await this.dans(ctx, e, GERER, async (tx) => {
      const [c] = await tx.delete(creneaux).where(and(eq(creneaux.id, creneauId), eq(creneaux.etablissementId, e))).returning();
      if (!c) throw introuvable("Ce créneau");
      if (!c.publieLe) return;
      await this.changement(tx, ctx, c.ficheId, e, `Votre créneau est annulé : ${this.ecrire(c, (await etablissement(tx, e)).fuseau)}.`);
      await this.publierEvt(tx, ctx, e, "planning.creneau.modifie", { creneauId, supprime: true, ficheIds: c.ficheId ? [c.ficheId] : [] });
    });
  }

  // ---------- La semaine
  private async alertes(tx: Tx, e: string, lundi: string, etab: { pays: string; fuseau: string }, noms: Record<string, string>) {
    const autour = await this.deLaSemaine(tx, e, lundi, etab.fuseau, 1);
    const cs = await tx.select({ ficheId: conges.ficheId, du: conges.du, au: conges.au }).from(conges).where(and(eq(conges.etablissementId, e), eq(conges.statut, "accepte"), sql`${conges.du} <= ${ajouterJours(lundi, 6)} AND ${conges.au} >= ${lundi}`));
    const ds = await tx.select().from(disponibilites).where(and(eq(disponibilites.etablissementId, e), eq(disponibilites.sorte, "indisponible")));
    return alertesPlanning(autour, reglesTravail(etab.pays), { fuseau: etab.fuseau, noms, conges: cs, indisponibilites: ds,
      semaine: { debut: instant(lundi, "00:00", etab.fuseau), fin: instant(ajouterJours(lundi, 7), "00:00", etab.fuseau) } });
  }
  /** Le planning d'une semaine pour celui qui le prépare : brouillons compris, avec les alertes. Les alertes préviennent sans rien bloquer (règle A27-R1). */
  async semaine(ctx: Contexte, e: string, lundi: string) {
    const l = this.lundi(lundi);
    return this.dans(ctx, e, GERER, async (tx) => {
      const etab = await etablissement(tx, e), noms = await nomsDesFiches(tx, e), cs = await this.deLaSemaine(tx, e, l, etab.fuseau);
      return { lundi: l, publie: cs.length > 0 && cs.every((c) => c.publieLe), brouillons: cs.filter((c) => !c.publieLe).length, creneaux: cs.map((c) => this.vu(c, noms, etab.fuseau)),
        alertes: await this.alertes(tx, e, l, etab, noms), avertissement: reglesTravail(etab.pays).avertissement };
    });
  }
  /** Le coût de la semaine au taux de chaque contrat (règle A27-R3), comparé au chiffre d'affaires prévu si on le donne. Montre des salaires : réservé à qui gère l'équipe. */
  async cout(ctx: Contexte, e: string, lundi: string, o: { chiffrePrevu?: number | null } = {}) {
    const l = this.lundi(lundi);
    if (!ctx.droits.has("equipe.gerer")) throw interdit("equipe.gerer");
    return this.dans(ctx, e, GERER, async (tx) => {
      const etab = await etablissement(tx, e), cs = await this.deLaSemaine(tx, e, l, etab.fuseau);
      const fs = await tx.select({ id: fiches.id, nom: fiches.nom, taux: fiches.tauxHoraire }).from(fiches).where(eq(fiches.etablissementId, e));
      const c = coutPlanning(cs, Object.fromEntries(fs.map((f) => [f.id, f.taux])));
      return { lundi: l, ...c, sansTaux: c.sansTaux.map((id) => fs.find((f) => f.id === id)?.nom ?? id), comparaison: partDuChiffre(c.total, o.chiffrePrevu, (await reglagesDe(tx, e)).planning.partVisee) };
    });
  }
  /**
   * Publie le planning de la semaine : les brouillons deviennent visibles, et chaque personne concernée reçoit ses horaires (fonction A27-F8).
   * Les alertes sont rendues avec le résultat : elles n'empêchent pas de publier.
   */
  async publier(ctx: Contexte, e: string, lundi: string): Promise<{ publies: number; prevenus: string[]; alertes: number }> {
    const l = this.lundi(lundi);
    return this.dans(ctx, e, GERER, async (tx) => {
      const etab = await etablissement(tx, e), noms = await nomsDesFiches(tx, e), cs = await this.deLaSemaine(tx, e, l, etab.fuseau);
      const brouillons = cs.filter((c) => !c.publieLe);
      if (!brouillons.length) throw conflit("rien-a-publier", cs.length ? "Ce planning est déjà publié, et rien n'a changé depuis." : "Il n'y a aucun créneau cette semaine. Ajoutez-en avant de publier.");
      await tx.update(creneaux).set({ publieLe: new Date() }).where(inArray(creneaux.id, brouillons.map((c) => c.id)));
      const prevenus: string[] = [];
      for (const ficheId of new Set(brouillons.map((c) => c.ficheId).filter((x): x is string => !!x))) {
        const f = await ficheDe(tx, e, ficheId), lignes = cs.filter((c) => c.ficheId === ficheId).map((c) => `- ${this.ecrire(c, etab.fuseau)}`);
        if (await prevenir(tx, this.messagerie, ctx.compteId, f, { modele: "planning-publie", sujet: `Votre planning de la semaine du ${ecrireJour(l)}`, corps: `Voici vos horaires pour la semaine du ${ecrireJour(l)} :\n\n${lignes.join("\n")}\n\nVous serez prévenu de chaque changement.` }))
          prevenus.push(f.nom);
      }
      await this.publierEvt(tx, ctx, e, "planning.publie", { lundi: l, creneaux: brouillons.length });
      await noter(tx, ctx, "planning.publie", { etablissementId: e, cible: l, donnees: { creneaux: brouillons.length } });
      return { publies: brouillons.length, prevenus: prevenus.sort(), alertes: (await this.alertes(tx, e, l, etab, noms)).length };
    });
  }
  /** Ce que voit un employé : le planning publié de la semaine, avec ses créneaux marqués (critère A27-C1). Les brouillons ne s'y trouvent pas. */
  async semainePubliee(ctx: Contexte, e: string, lundi: string) {
    const l = this.lundi(lundi);
    return this.dans(ctx, e, null, async (tx) => {
      const etab = await etablissement(tx, e), noms = await nomsDesFiches(tx, e), moi = await maFiche(tx, ctx, e);
      const cs = (await this.deLaSemaine(tx, e, l, etab.fuseau)).filter((c) => c.publieLe && c.ficheId);
      return { lundi: l, creneaux: cs.map((c) => ({ ...this.vu(c, noms, etab.fuseau), aMoi: c.ficheId === moi.id })) };
    });
  }
  async monPlanning(ctx: Contexte, e: string, lundi: string) {
    const s = await this.semainePubliee(ctx, e, lundi);
    return { lundi: s.lundi, creneaux: s.creneaux.filter((c) => c.aMoi) };
  }

  // ---------- Modèles de semaine
  /** Garde la semaine comme modèle à réutiliser : les jours, les heures, les postes et les personnes. */
  async enregistrerModele(ctx: Contexte, e: string, p: { nom: string; lundi: string }): Promise<string> {
    const l = this.lundi(p.lundi);
    if (!p.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom à ce modèle : « Semaine d'été », par exemple.");
    try {
      return await this.dans(ctx, e, GERER, async (tx) => {
        const etab = await etablissement(tx, e), cs = await this.deLaSemaine(tx, e, l, etab.fuseau);
        if (!cs.length) throw conflit("semaine-vide", "Cette semaine n'a aucun créneau : il n'y a rien à garder comme modèle.");
        const lignes: CreneauModele[] = cs.map((c) => ({ jour: jourSemaine(jourLocal(c.debut, etab.fuseau)), de: heureLocale(c.debut, etab.fuseau), a: heureLocale(c.fin, etab.fuseau), poste: c.poste, ficheId: c.ficheId, pauseMinutes: c.pauseMinutes }));
        const [m] = await tx.insert(modeles).values({ compteId: ctx.compteId, etablissementId: e, nom: p.nom.trim(), creneaux: lignes }).returning({ id: modeles.id });
        return m!.id;
      });
    } catch (err) {
      if (codePg(err) === "23505") throw conflit("nom-pris", "Un modèle porte déjà ce nom. Choisissez-en un autre.");
      throw err;
    }
  }
  modeles(ctx: Contexte, e: string) {
    return this.dans(ctx, e, GERER, (tx) => tx.select({ id: modeles.id, nom: modeles.nom, creneaux: modeles.creneaux }).from(modeles).where(eq(modeles.etablissementId, e)).orderBy(modeles.nom));
  }
  async supprimerModele(ctx: Contexte, e: string, modeleId: string): Promise<void> {
    await this.dans(ctx, e, GERER, async (tx) => {
      const r = await tx.delete(modeles).where(and(eq(modeles.id, modeleId), eq(modeles.etablissementId, e))).returning({ id: modeles.id });
      if (!r.length) throw introuvable("Ce modèle");
    });
  }
  /** Pose un modèle sur une semaine : des brouillons, à relire puis à publier. Le créneau d'une personne partie devient un poste à couvrir. */
  async appliquerModele(ctx: Contexte, e: string, modeleId: string, lundi: string): Promise<{ crees: number }> {
    const l = this.lundi(lundi);
    return this.dans(ctx, e, GERER, async (tx) => {
      const [m] = await tx.select().from(modeles).where(and(eq(modeles.id, modeleId), eq(modeles.etablissementId, e)));
      if (!m) throw introuvable("Ce modèle");
      const etab = await etablissement(tx, e), fs = await tx.select().from(fiches).where(eq(fiches.etablissementId, e));
      const presents = new Set(fs.filter((f) => !f.accesCoupeLe).map((f) => f.id));
      const lignes = m.creneaux.map((c) => {
        const jour = ajouterJours(l, c.jour - 1), debut = instant(jour, c.de, etab.fuseau), fin = instant(c.a > c.de ? jour : ajouterJours(jour, 1), c.a, etab.fuseau); // un service qui finit après minuit
        return { compteId: ctx.compteId, etablissementId: e, ficheId: c.ficheId && presents.has(c.ficheId) ? c.ficheId : null, poste: c.poste, debut, fin, pauseMinutes: c.pauseMinutes };
      });
      if (lignes.length) await tx.insert(creneaux).values(lignes);
      return { crees: lignes.length };
    });
  }

  // ---------- Disponibilités et souhaits
  /** Un employé dit quand il n'est pas disponible, ou ce qu'il souhaite : chaque semaine un jour donné (« jour », 1 = lundi), ou un jour précis (« date »). */
  async declarerDisponibilite(ctx: Contexte, e: string, p: { sorte: "indisponible" | "souhait"; jour?: number | null; date?: string | null; de?: string | null; a?: string | null; note?: string | null; ficheId?: string }): Promise<string> {
    if (p.sorte !== "indisponible" && p.sorte !== "souhait") throw invalide("sorte-inconnue", "Choisissez : indisponible, ou souhait.");
    const jour = p.jour ?? null, date = p.date ?? null;
    if ((jour === null) === (date === null)) throw invalide("jour-manquant", "Indiquez soit un jour de la semaine, soit une date.");
    if (jour !== null && (!Number.isInteger(jour) || jour < 1 || jour > 7)) throw invalide("jour-invalide", "Le jour va de 1 (lundi) à 7 (dimanche).");
    if (date !== null && !estJour(date)) throw invalide("date-invalide", "Écrivez la date sous la forme 2026-11-14.");
    for (const h of [p.de, p.a]) if (h !== null && h !== undefined && !estHeure(h)) throw invalide("heure-invalide", "Indiquez les heures sous la forme 12:00.");
    if (p.de && p.a && p.de >= p.a) throw invalide("heures-inversees", "L'heure de fin doit venir après l'heure de début.");
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e);
      if (p.ficheId && p.ficheId !== moi.id && !ctx.droits.has(GERER)) throw interdit(GERER);
      const f = p.ficheId && p.ficheId !== moi.id ? await ficheDe(tx, e, p.ficheId) : moi;
      const [d] = await tx.insert(disponibilites).values({ compteId: ctx.compteId, etablissementId: e, ficheId: f.id, sorte: p.sorte, jour, date, de: p.de ?? null, a: p.a ?? null, note: p.note?.trim() || null }).returning({ id: disponibilites.id });
      return d!.id;
    });
  }
  async retirerDisponibilite(ctx: Contexte, e: string, id: string): Promise<void> {
    await this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e);
      const r = await tx.delete(disponibilites).where(and(eq(disponibilites.id, id), eq(disponibilites.etablissementId, e), ctx.droits.has(GERER) ? undefined : eq(disponibilites.ficheId, moi.id))).returning({ id: disponibilites.id });
      if (!r.length) throw introuvable("Cette disponibilité");
    });
  }
  /** Celui qui fait le planning voit celles de tout le monde ; un employé voit les siennes. */
  async disponibilites(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e);
      return tx.select({ id: disponibilites.id, ficheId: disponibilites.ficheId, nom: fiches.nom, sorte: disponibilites.sorte, jour: disponibilites.jour, date: disponibilites.date, de: disponibilites.de, a: disponibilites.a, note: disponibilites.note })
        .from(disponibilites).innerJoin(fiches, eq(fiches.id, disponibilites.ficheId)).where(and(eq(disponibilites.etablissementId, e), ctx.droits.has(GERER) ? undefined : eq(disponibilites.ficheId, moi.id))).orderBy(fiches.nom, disponibilites.creeLe);
    });
  }

  // ---------- Échanges et remplacements
  /**
   * Un employé propose à un collègue de reprendre un de ses créneaux, contre un des siens (échange) ou non (remplacement).
   * Le collègue répond, puis le gérant valide : rien ne change dans le planning avant (règle A27-R2).
   */
  async proposerEchange(ctx: Contexte, e: string, p: { creneauId: string; versFicheId: string; creneauRetourId?: string | null; message?: string }): Promise<string> {
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e), etab = await etablissement(tx, e);
      const [c] = await tx.select().from(creneaux).where(and(eq(creneaux.id, p.creneauId), eq(creneaux.etablissementId, e)));
      if (!c || c.ficheId !== moi.id || !c.publieLe) throw introuvable("Ce créneau");
      if (c.debut <= new Date()) throw conflit("creneau-passe", "Ce créneau a déjà commencé : il ne peut plus être échangé.");
      if (p.versFicheId === moi.id) throw invalide("soi-meme", "Choisissez un collègue.");
      const collegue = await this.personne(tx, e, p.versFicheId);
      if (p.creneauRetourId) {
        const [r] = await tx.select().from(creneaux).where(and(eq(creneaux.id, p.creneauRetourId), eq(creneaux.etablissementId, e)));
        if (!r || r.ficheId !== collegue.id || !r.publieLe) throw introuvable("Le créneau de votre collègue");
      }
      const [deja] = await tx.select({ id: echanges.id }).from(echanges).where(and(eq(echanges.creneauId, c.id), inArray(echanges.statut, ["propose", "accepte"])));
      if (deja) throw conflit("echange-en-cours", "Une demande est déjà en cours pour ce créneau. Annulez-la d'abord.");
      const [x] = await tx.insert(echanges).values({ compteId: ctx.compteId, etablissementId: e, creneauId: c.id, deFiche: moi.id, versFiche: collegue.id, creneauRetourId: p.creneauRetourId ?? null, message: p.message?.trim() || null }).returning({ id: echanges.id });
      await prevenir(tx, this.messagerie, ctx.compteId, collegue, { modele: "echange-propose", sujet: `${moi.nom} vous propose un ${p.creneauRetourId ? "échange" : "remplacement"}`,
        corps: `${moi.nom} vous propose de reprendre son créneau : ${this.ecrire(c, etab.fuseau)}.${p.message?.trim() ? `\n\n« ${p.message.trim()} »` : ""}\n\nRépondez dans Feedy. L'échange ne sera fait qu'après la validation du gérant.` });
      await this.publierEvt(tx, ctx, e, "planning.echange.demande", { echangeId: x!.id, de: moi.id, vers: collegue.id });
      return x!.id;
    });
  }
  /** Le collègue accepte ou refuse. S'il accepte, la demande attend le gérant. Le demandeur peut aussi la retirer. */
  async repondreEchange(ctx: Contexte, e: string, echangeId: string, accepte: boolean): Promise<void> {
    await this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e);
      const [x] = await tx.select().from(echanges).where(and(eq(echanges.id, echangeId), eq(echanges.etablissementId, e))).for("update");
      if (!x || (x.versFiche !== moi.id && x.deFiche !== moi.id)) throw introuvable("Cette demande");
      if (x.deFiche === moi.id) {
        if (accepte || !["propose", "accepte"].includes(x.statut)) throw conflit("pas-a-vous", "C'est à votre collègue de répondre. Vous pouvez seulement retirer votre demande.");
        await tx.update(echanges).set({ statut: "annule" }).where(eq(echanges.id, echangeId));
        return;
      }
      if (x.statut !== "propose") throw conflit("deja-repondu", "Vous avez déjà répondu à cette demande.");
      await tx.update(echanges).set({ statut: accepte ? "accepte" : "refuse" }).where(eq(echanges.id, echangeId));
      await prevenir(tx, this.messagerie, ctx.compteId, await ficheDe(tx, e, x.deFiche), { modele: "echange-repondu", sujet: accepte ? `${moi.nom} accepte votre demande` : `${moi.nom} refuse votre demande`,
        corps: accepte ? `${moi.nom} accepte de reprendre votre créneau. Il reste au gérant à valider : d'ici là, le planning ne change pas.` : `${moi.nom} ne peut pas reprendre votre créneau. Le planning ne change pas.` });
    });
  }
  /** Le gérant valide ou refuse un échange que le collègue a accepté. Validé, les créneaux changent de mains et les deux personnes sont prévenues. */
  async validerEchange(ctx: Contexte, e: string, echangeId: string, d: { accepte: boolean; reponse?: string }): Promise<void> {
    await this.dans(ctx, e, GERER, async (tx) => {
      const [x] = await tx.select().from(echanges).where(and(eq(echanges.id, echangeId), eq(echanges.etablissementId, e))).for("update");
      if (!x) throw introuvable("Cette demande");
      if (x.statut === "propose") throw conflit("collegue-pas-d-accord", "Le collègue n'a pas encore répondu. Attendez son accord avant de valider.");
      if (x.statut !== "accepte") throw conflit("deja-decide", "Cette demande a déjà reçu une réponse.");
      const etab = await etablissement(tx, e), de = await ficheDe(tx, e, x.deFiche), vers = await ficheDe(tx, e, x.versFiche);
      const [c] = await tx.select().from(creneaux).where(eq(creneaux.id, x.creneauId)).for("update");
      const [r] = x.creneauRetourId ? await tx.select().from(creneaux).where(eq(creneaux.id, x.creneauRetourId)).for("update") : [];
      if (d.accepte && (!c || c.ficheId !== x.deFiche || (x.creneauRetourId && (!r || r.ficheId !== x.versFiche)))) throw conflit("planning-change", "Le planning a changé depuis la demande : cet échange n'est plus possible. Refusez-le, et demandez-en un nouveau.");
      await tx.update(echanges).set({ statut: d.accepte ? "valide" : "refuse", decidePar: ctx.membreId, decideLe: new Date(), reponse: d.reponse?.trim() || null }).where(eq(echanges.id, echangeId));
      if (d.accepte) {
        await tx.update(creneaux).set({ ficheId: x.versFiche }).where(eq(creneaux.id, x.creneauId));
        if (r) await tx.update(creneaux).set({ ficheId: x.deFiche }).where(eq(creneaux.id, r.id));
      }
      const suite = d.reponse?.trim() ? `\n\n« ${d.reponse.trim()} »` : "";
      if (d.accepte) {
        await prevenir(tx, this.messagerie, ctx.compteId, de, { modele: "echange-valide", sujet: "Votre échange est validé", corps: `${vers.nom} reprend votre créneau : ${this.ecrire(c!, etab.fuseau)}.${r ? `\nVous reprenez le sien : ${this.ecrire(r, etab.fuseau)}.` : ""}${suite}` });
        await prevenir(tx, this.messagerie, ctx.compteId, vers, { modele: "echange-valide", sujet: "Votre échange est validé", corps: `Vous reprenez le créneau de ${de.nom} : ${this.ecrire(c!, etab.fuseau)}.${r ? `\n${de.nom} reprend le vôtre : ${this.ecrire(r, etab.fuseau)}.` : ""}${suite}` });
      } else for (const f of [de, vers]) await prevenir(tx, this.messagerie, ctx.compteId, f, { modele: "echange-refuse", sujet: "L'échange est refusé", corps: `L'échange entre ${de.nom} et ${vers.nom} n'est pas validé. Le planning ne change pas.${suite}` });
      await noter(tx, ctx, d.accepte ? "planning.echange.valide" : "planning.echange.refuse", { etablissementId: e, cible: `${de.nom} / ${vers.nom}`, donnees: { creneauId: x.creneauId, creneauRetourId: x.creneauRetourId } });
      await this.publierEvt(tx, ctx, e, "planning.echange.decide", { echangeId, accepte: d.accepte, ficheIds: [x.deFiche, x.versFiche] });
    });
  }
  /** Les demandes d'échange : toutes pour le gérant, celles qui le concernent pour un employé. */
  async echanges(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e), etab = await etablissement(tx, e), noms = await nomsDesFiches(tx, e), gere = ctx.droits.has(GERER);
      const xs = (await tx.select().from(echanges).where(eq(echanges.etablissementId, e)).orderBy(echanges.creeLe)).filter((x) => gere || x.deFiche === moi.id || x.versFiche === moi.id);
      const ids = xs.flatMap((x) => [x.creneauId, x.creneauRetourId]).filter((x): x is string => !!x);
      const cs = ids.length ? await tx.select().from(creneaux).where(inArray(creneaux.id, ids)) : [];
      const c = (id: string | null) => { const x = cs.find((y) => y.id === id); return x ? this.vu(x, noms, etab.fuseau) : null; };
      return xs.map((x) => ({ id: x.id, statut: x.statut, de: { ficheId: x.deFiche, nom: noms[x.deFiche] }, vers: { ficheId: x.versFiche, nom: noms[x.versFiche] }, creneau: c(x.creneauId), creneauRetour: c(x.creneauRetourId), message: x.message, reponse: x.reponse, creeLe: x.creeLe,
        aValider: gere && x.statut === "accepte", aRepondre: x.versFiche === moi.id && x.statut === "propose" }));
    });
  }
}
export type { CreneauCalc };
