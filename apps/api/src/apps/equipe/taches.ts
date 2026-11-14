/** L'app Tâches et consignes (A31) : listes à cocher, tâches à une personne ou à un poste, tâches qui reviennent, retards, historique, cahier de transmission. */
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { adressesDesResponsables, APPS, dans, etablissement, ficheDe, maFiche, nomDe } from "./outils.js";
import { faites, fiches, listes, signalements, taches, transmissionLues, transmissions } from "./schema.js";
import { etatTache, MODELES_LISTES, prevue, type Recurrence } from "./taches.calcul.js";
import { ajouterJours, ecrireJour, estHeure, estJour, heureLocale, instant, jourLocal } from "./temps.js";
import { exigerAppActive } from "../../socle/apps.js";
import { comptes } from "../../socle/base/schema.js";

export interface TacheSaisie {
  titre: string; detail?: string; listeId?: string | null;
  /** La tâche est à une personne, ou à un poste. Ni l'un ni l'autre : à toute l'équipe. */
  ficheId?: string | null; poste?: string | null;
  recurrence?: Recurrence; jourSemaine?: number | null; jourMois?: number | null; date?: string | null; heureLimite?: string | null;
}
const GERER = "taches.gerer";
/** Une transmission se lit pendant deux jours : au-delà, elle reste dans le cahier mais ne passe plus devant le reste. */
const TRANSMISSION_JOURS = 2;

export class Taches {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie) {}

  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APPS.taches, droit, fn); }
  private verifier(p: Partial<TacheSaisie>, partiel = false): void {
    if ((!partiel || p.titre !== undefined) && !p.titre?.trim()) throw invalide("titre-manquant", "Dites ce qu'il faut faire : « Relever les températures des frigos », par exemple.");
    if (p.recurrence !== undefined && !["une-fois", "jour", "semaine", "mois"].includes(p.recurrence)) throw invalide("recurrence-inconnue", "Choisissez : une fois, chaque jour, chaque semaine ou chaque mois.");
    if (p.jourSemaine !== null && p.jourSemaine !== undefined && (!Number.isInteger(p.jourSemaine) || p.jourSemaine < 1 || p.jourSemaine > 7)) throw invalide("jour-invalide", "Le jour de la semaine va de 1 (lundi) à 7 (dimanche).");
    if (p.jourMois !== null && p.jourMois !== undefined && (!Number.isInteger(p.jourMois) || p.jourMois < 1 || p.jourMois > 31)) throw invalide("jour-invalide", "Le jour du mois va de 1 à 31.");
    if (p.date !== null && p.date !== undefined && !estJour(p.date)) throw invalide("date-invalide", "Écrivez la date sous la forme 2026-11-14.");
    if (p.heureLimite !== null && p.heureLimite !== undefined && !estHeure(p.heureLimite)) throw invalide("heure-invalide", "Indiquez l'heure limite sous la forme 11:30.");
    if (p.ficheId && p.poste) throw invalide("personne-ou-poste", "Une tâche va à une personne ou à un poste, pas aux deux.");
  }

  // ---------- Listes et tâches
  /** Les modèles de listes proposés : ouverture, fermeture, nettoyage. */
  modeles() { return MODELES_LISTES; }
  /** Crée une liste à cocher, avec ses tâches (une par ligne). « modele » reprend un modèle proposé. */
  async creerListe(ctx: Contexte, e: string, p: { nom?: string; sorte?: "ouverture" | "fermeture" | "nettoyage" | "autre"; heureLimite?: string | null; taches?: string[]; modele?: string }): Promise<string> {
    const m = p.modele ? MODELES_LISTES.find((x) => x.cle === p.modele) : undefined;
    if (p.modele && !m) throw introuvable("Ce modèle de liste");
    const nom = (p.nom ?? m?.nom ?? "").trim(), titres = (p.taches ?? m?.taches ?? []).map((t) => t.trim()).filter(Boolean), heureLimite = p.heureLimite === undefined ? m?.heureLimite ?? null : p.heureLimite;
    if (!nom) throw invalide("nom-manquant", "Donnez un nom à la liste : « Ouverture », par exemple.");
    if (heureLimite !== null && !estHeure(heureLimite)) throw invalide("heure-invalide", "Indiquez l'heure limite sous la forme 11:30.");
    return this.dans(ctx, e, GERER, async (tx) => {
      const [l] = await tx.insert(listes).values({ compteId: ctx.compteId, etablissementId: e, nom, sorte: p.sorte ?? m?.sorte ?? "autre", heureLimite }).returning({ id: listes.id });
      // le nettoyage de la semaine revient chaque lundi ; l'ouverture et la fermeture, chaque jour
      const recurrence = (p.sorte ?? m?.sorte) === "nettoyage" ? { recurrence: "semaine" as const, jourSemaine: 1 } : { recurrence: "jour" as const };
      if (titres.length) await tx.insert(taches).values(titres.map((titre, i) => ({ compteId: ctx.compteId, etablissementId: e, listeId: l!.id, titre, ordre: i + 1, creePar: ctx.membreId, ...recurrence })));
      return l!.id;
    });
  }
  async modifierListe(ctx: Contexte, e: string, listeId: string, p: { nom?: string; heureLimite?: string | null }): Promise<void> {
    if (p.nom !== undefined && !p.nom.trim()) throw invalide("nom-manquant", "Donnez un nom à la liste.");
    if (p.heureLimite !== null && p.heureLimite !== undefined && !estHeure(p.heureLimite)) throw invalide("heure-invalide", "Indiquez l'heure limite sous la forme 11:30.");
    await this.dans(ctx, e, GERER, async (tx) => {
      const r = await tx.update(listes).set({ ...(p.nom !== undefined && { nom: p.nom.trim() }), ...(p.heureLimite !== undefined && { heureLimite: p.heureLimite }) }).where(and(eq(listes.id, listeId), eq(listes.etablissementId, e), isNull(listes.supprimeLe))).returning({ id: listes.id });
      if (!r.length) throw introuvable("Cette liste");
    });
  }
  /** Retire une liste. Ce qui a été coché reste dans l'historique. */
  async supprimerListe(ctx: Contexte, e: string, listeId: string): Promise<void> {
    await this.dans(ctx, e, GERER, async (tx) => {
      const r = await tx.update(listes).set({ supprimeLe: new Date() }).where(and(eq(listes.id, listeId), eq(listes.etablissementId, e), isNull(listes.supprimeLe))).returning({ id: listes.id });
      if (!r.length) throw introuvable("Cette liste");
      await tx.update(taches).set({ supprimeLe: new Date() }).where(and(eq(taches.listeId, listeId), isNull(taches.supprimeLe)));
    });
  }
  async creerTache(ctx: Contexte, e: string, p: TacheSaisie): Promise<string> {
    this.verifier(p);
    return this.dans(ctx, e, GERER, async (tx) => {
      const etab = await etablissement(tx, e);
      if (p.ficheId) await ficheDe(tx, e, p.ficheId);
      if (p.listeId) { const [l] = await tx.select({ id: listes.id }).from(listes).where(and(eq(listes.id, p.listeId), eq(listes.etablissementId, e), isNull(listes.supprimeLe))); if (!l) throw introuvable("Cette liste"); }
      const recurrence = p.recurrence ?? (p.listeId ? "jour" : "une-fois");
      const [n] = await tx.select({ n: sql<number>`coalesce(max(${taches.ordre}), 0)::int` }).from(taches).where(eq(taches.etablissementId, e));
      const [t] = await tx.insert(taches).values({ compteId: ctx.compteId, etablissementId: e, listeId: p.listeId ?? null, titre: p.titre.trim(), detail: p.detail?.trim() ?? "", ficheId: p.ficheId ?? null, poste: p.poste?.trim() || null, recurrence,
        jourSemaine: recurrence === "semaine" ? p.jourSemaine ?? 1 : null, jourMois: recurrence === "mois" ? p.jourMois ?? 1 : null, date: recurrence === "une-fois" ? p.date ?? jourLocal(new Date(), etab.fuseau) : null,
        heureLimite: p.heureLimite ?? null, ordre: (n?.n ?? 0) + 1, creePar: ctx.membreId }).returning({ id: taches.id });
      return t!.id;
    });
  }
  async modifierTache(ctx: Contexte, e: string, tacheId: string, p: Partial<TacheSaisie>): Promise<void> {
    this.verifier(p, true);
    await this.dans(ctx, e, GERER, async (tx) => {
      if (p.ficheId) await ficheDe(tx, e, p.ficheId);
      const r = await tx.update(taches).set({ ...(p.titre !== undefined && { titre: p.titre.trim() }), ...(p.detail !== undefined && { detail: p.detail.trim() }), ...(p.ficheId !== undefined && { ficheId: p.ficheId }), ...(p.poste !== undefined && { poste: p.poste?.trim() || null }),
        ...(p.recurrence !== undefined && { recurrence: p.recurrence }), ...(p.jourSemaine !== undefined && { jourSemaine: p.jourSemaine }), ...(p.jourMois !== undefined && { jourMois: p.jourMois }), ...(p.date !== undefined && { date: p.date }),
        ...(p.heureLimite !== undefined && { heureLimite: p.heureLimite }) }).where(and(eq(taches.id, tacheId), eq(taches.etablissementId, e), isNull(taches.supprimeLe))).returning();
      if (!r.length) throw introuvable("Cette tâche");
      if (r[0]!.ficheId && r[0]!.poste) throw invalide("personne-ou-poste", "Une tâche va à une personne ou à un poste, pas aux deux.");
    });
  }
  async supprimerTache(ctx: Contexte, e: string, tacheId: string): Promise<void> {
    await this.dans(ctx, e, GERER, async (tx) => {
      const r = await tx.update(taches).set({ supprimeLe: new Date() }).where(and(eq(taches.id, tacheId), eq(taches.etablissementId, e), isNull(taches.supprimeLe))).returning({ id: taches.id });
      if (!r.length) throw introuvable("Cette tâche");
    });
  }

  // ---------- Le jour
  private async etat(tx: Tx, e: string, jour: string, fuseau: string, maintenant = new Date()) {
    const ici = { jour: jourLocal(maintenant, fuseau), heure: heureLocale(maintenant, fuseau) };
    const ls = await tx.select().from(listes).where(and(eq(listes.etablissementId, e), isNull(listes.supprimeLe))).orderBy(listes.creeLe);
    const ts = await tx.select().from(taches).where(and(eq(taches.etablissementId, e), isNull(taches.supprimeLe))).orderBy(taches.ordre);
    const fs = ts.length ? await tx.select().from(faites).where(and(inArray(faites.tacheId, ts.map((t) => t.id)), isNull(faites.annuleLe))) : [];
    const noms = Object.fromEntries((await tx.select({ id: fiches.id, nom: fiches.nom }).from(fiches).where(eq(fiches.etablissementId, e))).map((f) => [f.id, f.nom]));
    const lignes = ts.flatMap((t) => {
      // une tâche à faire une fois se coche une seule fois, quel que soit le jour ; une tâche qui revient se coche pour chaque jour
      const f = t.recurrence === "une-fois" ? fs.find((x) => x.tacheId === t.id) : fs.find((x) => x.tacheId === t.id && x.jour === jour);
      const calc = { ...t, creeLe: jourLocal(t.creeLe, fuseau) };
      if (!prevue(calc, jour, { faite: !!f && f.jour !== jour })) return [];
      const liste = ls.find((l) => l.id === t.listeId);
      return [{ id: t.id, listeId: t.listeId, titre: t.titre, detail: t.detail, ficheId: t.ficheId, nom: t.ficheId ? noms[t.ficheId] ?? null : null, poste: t.poste, recurrence: t.recurrence, heureLimite: t.heureLimite ?? liste?.heureLimite ?? null,
        etat: etatTache(calc, !!f, jour, ici, liste?.heureLimite ?? null), faitePar: f?.faitParNom ?? null, faiteLe: f?.faitLe ?? null, commentaire: f?.commentaire ?? null }];
    });
    return { ls, lignes };
  }
  /**
   * Ce qu'il y a à faire aujourd'hui (ou un autre jour) : d'abord les transmissions à lire (règle A31-R2), puis les listes et les tâches.
   * Chaque liste dit si elle est finie, par qui et à quelle heure : le gérant voit à distance si la fermeture a été faite (critère A31-C1).
   */
  async duJour(ctx: Contexte, e: string, o: { jour?: string } = {}) {
    if (o.jour !== undefined && !estJour(o.jour)) throw invalide("date-invalide", "Écrivez la date sous la forme 2026-11-14.");
    return this.dans(ctx, e, null, async (tx) => {
      const etab = await etablissement(tx, e), jour = o.jour ?? jourLocal(new Date(), etab.fuseau), moi = await maFiche(tx, ctx, e);
      const { ls, lignes } = await this.etat(tx, e, jour, etab.fuseau);
      const vues = lignes.map((t) => ({ ...t, pourMoi: t.ficheId === moi.id || (t.poste !== null && (t.poste === moi.poste || moi.competences.includes(t.poste))) }));
      const aLire = (await this.cahier(tx, ctx, e, etab.fuseau)).filter((t) => !t.lue && !t.deMoi);
      return { jour, aLireDAbord: aLire.length > 0, transmissions: aLire,
        listes: ls.map((l) => {
          const ts = vues.filter((t) => t.listeId === l.id), finie = ts.length > 0 && ts.every((t) => t.etat === "faite");
          return { id: l.id, nom: l.nom, sorte: l.sorte, heureLimite: l.heureLimite, faites: ts.filter((t) => t.etat === "faite").length, total: ts.length, finie, enRetard: ts.some((t) => t.etat === "en-retard"),
            par: [...new Set(ts.map((t) => t.faitePar).filter((x): x is string => !!x))], finieLe: finie ? new Date(Math.max(...ts.map((t) => t.faiteLe!.getTime()))) : null, taches: ts };
        }).filter((l) => l.total > 0),
        taches: vues.filter((t) => !t.listeId) };
    });
  }
  /** Coche une tâche. Le nom de la personne et l'heure sont gardés (règle A31-R1). */
  async cocher(ctx: Contexte, e: string, tacheId: string, o: { jour?: string; commentaire?: string } = {}): Promise<{ faitePar: string; faiteLe: Date }> {
    if (o.jour !== undefined && !estJour(o.jour)) throw invalide("date-invalide", "Écrivez la date sous la forme 2026-11-14.");
    return this.dans(ctx, e, null, async (tx) => {
      const [t] = await tx.select().from(taches).where(and(eq(taches.id, tacheId), eq(taches.etablissementId, e), isNull(taches.supprimeLe))).for("update");
      if (!t) throw introuvable("Cette tâche");
      const etab = await etablissement(tx, e), aujourdhui = jourLocal(new Date(), etab.fuseau), jour = o.jour ?? aujourdhui;
      if (jour > aujourdhui) throw conflit("pas-encore", "On ne coche pas à l'avance une tâche d'un autre jour.");
      const [deja] = await tx.select().from(faites).where(and(eq(faites.tacheId, tacheId), isNull(faites.annuleLe), t.recurrence === "une-fois" ? undefined : eq(faites.jour, jour)));
      if (deja) throw conflit("deja-faite", `Cette tâche est déjà cochée, par ${deja.faitParNom} à ${heureLocale(deja.faitLe, etab.fuseau)}.`);
      const nom = await nomDe(tx, ctx);
      const [f] = await tx.insert(faites).values({ compteId: ctx.compteId, tacheId, jour, faitPar: ctx.membreId, faitParNom: nom, commentaire: o.commentaire?.trim() || null }).returning();
      await this.evenements.publier(tx, ctx.compteId, "taches", "taches.tache.faite", { etablissementId: e, donnees: { tacheId, listeId: t.listeId, titre: t.titre, jour, par: nom } });
      return { faitePar: nom, faiteLe: f!.faitLe };
    });
  }
  /** Décoche une tâche : la personne qui l'a cochée, ou un responsable. La ligne reste dans l'historique, marquée annulée. */
  async decocher(ctx: Contexte, e: string, tacheId: string, o: { jour?: string } = {}): Promise<void> {
    await this.dans(ctx, e, null, async (tx) => {
      const [t] = await tx.select().from(taches).where(and(eq(taches.id, tacheId), eq(taches.etablissementId, e)));
      if (!t) throw introuvable("Cette tâche");
      const jour = o.jour ?? jourLocal(new Date(), (await etablissement(tx, e)).fuseau);
      const [f] = await tx.select().from(faites).where(and(eq(faites.tacheId, tacheId), isNull(faites.annuleLe), t.recurrence === "une-fois" ? undefined : eq(faites.jour, jour))).for("update");
      if (!f) throw conflit("pas-faite", "Cette tâche n'est pas cochée.");
      if (f.faitPar !== ctx.membreId && !ctx.droits.has(GERER)) throw conflit("pas-a-vous", `C'est ${f.faitParNom} qui a coché cette tâche. Demandez-lui, ou à un responsable.`);
      await tx.update(faites).set({ annuleLe: new Date(), annulePar: ctx.membreId }).where(eq(faites.id, f.id));
      await noter(tx, ctx, "taches.decochee", { etablissementId: e, cible: t.titre, donnees: { jour: f.jour, faitePar: f.faitParNom } });
    });
  }
  /** Qui a fait quoi, à quelle heure, entre deux jours (fonction A31-F4). Les tâches décochées y restent, marquées. */
  async historique(ctx: Contexte, e: string, p: { du: string; au: string }) {
    if (!estJour(p.du) || !estJour(p.au) || p.au < p.du) throw invalide("date-invalide", "Donnez une période : du 2026-11-09 au 2026-11-15, par exemple.");
    return this.dans(ctx, e, GERER, async (tx) =>
      tx.select({ tacheId: taches.id, titre: taches.titre, liste: listes.nom, jour: faites.jour, par: faites.faitParNom, le: faites.faitLe, commentaire: faites.commentaire, annuleLe: faites.annuleLe })
        .from(faites).innerJoin(taches, eq(taches.id, faites.tacheId)).leftJoin(listes, eq(listes.id, taches.listeId))
        .where(and(eq(taches.etablissementId, e), gte(faites.jour, p.du), sql`${faites.jour} <= ${p.au}`)).orderBy(faites.faitLe));
  }

  // ---------- Retards
  /** Les tâches en retard aujourd'hui, et celles d'hier qui n'ont pas été faites. */
  async retards(ctx: Contexte, e: string) {
    return this.dans(ctx, e, GERER, async (tx) => this.enRetard(tx, e));
  }
  private async enRetard(tx: Tx, e: string) {
    const etab = await etablissement(tx, e), aujourdhui = jourLocal(new Date(), etab.fuseau);
    const r: { tacheId: string; titre: string; liste: string | null; jour: string; heureLimite: string | null; nom: string | null; poste: string | null }[] = [];
    for (const jour of [ajouterJours(aujourdhui, -1), aujourdhui]) {
      const { ls, lignes } = await this.etat(tx, e, jour, etab.fuseau);
      // une tâche à faire une fois et toujours pas faite n'est comptée qu'aujourd'hui
      for (const t of lignes) if (t.etat === "en-retard" && !(t.recurrence === "une-fois" && jour !== aujourdhui))
        r.push({ tacheId: t.id, titre: t.titre, liste: ls.find((l) => l.id === t.listeId)?.nom ?? null, jour, heureLimite: t.heureLimite, nom: t.nom, poste: t.poste });
    }
    return r;
  }
  /**
   * Signale aux responsables les tâches en retard qui ne l'ont pas encore été (fonction A31-F7) : un message, et un événement pour les écrans.
   * Chaque retard n'est signalé qu'une fois. À lancer régulièrement par une horloge : cette fonction n'a pas besoin de session.
   */
  async signalerRetards(compteId: string, e: string): Promise<{ signales: number; prevenus: string[] }> {
    return this.base.pourCompte(compteId, async (tx) => {
      await exigerAppActive(tx, e, APPS.taches.cle, APPS.taches.nom);
      const nouveaux = [];
      for (const t of await this.enRetard(tx, e)) {
        const r = await tx.insert(signalements).values({ compteId, tacheId: t.tacheId, jour: t.jour }).onConflictDoNothing().returning({ tacheId: signalements.tacheId });
        if (r.length) nouveaux.push(t);
      }
      if (!nouveaux.length) return { signales: 0, prevenus: [] };
      const responsables = await adressesDesResponsables(tx, e, GERER), [c] = await tx.select({ nom: comptes.nom }).from(comptes).where(eq(comptes.id, compteId));
      const lignes = nouveaux.map((t) => `- ${t.liste ? `${t.liste} : ` : ""}${t.titre} (${ecrireJour(t.jour)}${t.heureLimite ? `, à faire avant ${t.heureLimite}` : ""})`);
      for (const r of responsables) await this.messagerie.ecrire(tx, { canal: "email", destinataire: r.email, expediteur: c?.nom ?? "Feedy", modele: "taches-en-retard", compteId,
        sujet: nouveaux.length === 1 ? "Une tâche est en retard" : `${nouveaux.length} tâches sont en retard`, corps: `Bonjour ${r.nom},\n\n${nouveaux.length === 1 ? "Cette tâche n'a pas été faite à temps" : "Ces tâches n'ont pas été faites à temps"} :\n\n${lignes.join("\n")}\n\nOuvrez Feedy pour voir où en est l'équipe.` });
      for (const t of nouveaux) await this.evenements.publier(tx, compteId, "taches", "taches.tache.en-retard", { etablissementId: e, donnees: { tacheId: t.tacheId, titre: t.titre, jour: t.jour } });
      return { signales: nouveaux.length, prevenus: responsables.map((r) => r.nom) };
    });
  }

  // ---------- Cahier de transmission
  private async cahier(tx: Tx, ctx: Contexte, e: string, fuseau: string, jours = TRANSMISSION_JOURS) {
    const depuis = instant(ajouterJours(jourLocal(new Date(), fuseau), -(jours - 1)), "00:00", fuseau);
    const ts = await tx.select().from(transmissions).where(and(eq(transmissions.etablissementId, e), gte(transmissions.creeLe, depuis))).orderBy(desc(transmissions.creeLe));
    const lues = ts.length ? await tx.select().from(transmissionLues).where(and(inArray(transmissionLues.transmissionId, ts.map((t) => t.id)), eq(transmissionLues.membreId, ctx.membreId))) : [];
    return ts.map((t) => ({ id: t.id, texte: t.texte, service: t.service, par: t.parNom, le: t.creeLe, jour: jourLocal(t.creeLe, fuseau), deMoi: t.par === ctx.membreId, lue: t.par === ctx.membreId || lues.some((l) => l.transmissionId === t.id) }));
  }
  /** Écrit dans le cahier, pour l'équipe suivante (fonction A31-F3). */
  async transmettre(ctx: Contexte, e: string, p: { texte: string; service?: "midi" | "soir" | null }): Promise<string> {
    if (!p.texte?.trim()) throw invalide("texte-manquant", "Écrivez ce que l'équipe suivante doit savoir.");
    if (p.texte.length > 2000) throw invalide("texte-long", "Le message est trop long. Gardez-le sous 2 000 caractères.");
    return this.dans(ctx, e, null, async (tx) => {
      const [t] = await tx.insert(transmissions).values({ compteId: ctx.compteId, etablissementId: e, texte: p.texte.trim(), service: p.service ?? null, par: ctx.membreId, parNom: await nomDe(tx, ctx) }).returning({ id: transmissions.id });
      await this.evenements.publier(tx, ctx.compteId, "taches", "taches.transmission.ecrite", { etablissementId: e, donnees: { transmissionId: t!.id } });
      return t!.id;
    });
  }
  /** Le cahier des derniers jours, le plus récent d'abord. */
  async transmissions(ctx: Contexte, e: string, o: { jours?: number } = {}) {
    return this.dans(ctx, e, null, async (tx) => this.cahier(tx, ctx, e, (await etablissement(tx, e)).fuseau, Math.min(Math.max(o.jours ?? 7, 1), 60)));
  }
  /** Marque comme lues les transmissions à lire (toutes, ou une seule). */
  async lireTransmissions(ctx: Contexte, e: string, o: { id?: string } = {}): Promise<{ lues: number }> {
    return this.dans(ctx, e, null, async (tx) => {
      const aLire = (await this.cahier(tx, ctx, e, (await etablissement(tx, e)).fuseau, 60)).filter((t) => !t.lue && (!o.id || t.id === o.id));
      if (o.id && !aLire.length) { const [t] = await tx.select({ id: transmissions.id }).from(transmissions).where(and(eq(transmissions.id, o.id), eq(transmissions.etablissementId, e))); if (!t) throw introuvable("Ce message"); }
      if (aLire.length) await tx.insert(transmissionLues).values(aLire.map((t) => ({ compteId: ctx.compteId, transmissionId: t.id, membreId: ctx.membreId }))).onConflictDoNothing();
      return { lues: aLire.length };
    });
  }
}
