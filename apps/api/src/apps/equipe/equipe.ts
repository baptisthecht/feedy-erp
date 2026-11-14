/** L'app Équipe (A29) : les fiches des employés, leurs documents, les congés, les fins de contrat, les départs, les pourboires. */
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import { membres } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, interdit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Droits } from "../../socle/droits.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { alertesContrats, type ReglePourboires, repartirPourboires } from "./equipe.calcul.js";
import { APPS, completerFiches, dans, etablissement, type Fiche, ficheDe, maFiche, prevenir, reglagesDe, regler } from "./outils.js";
import { reglesTravail } from "./pays.js";
import { heuresPointees } from "./pointage.calcul.js";
import { conges, creneaux, fiches, pauses, pointages } from "./schema.js";
import { ecrireJour, estJour, instant, ajouterJours, jourLocal } from "./temps.js";

export interface FicheSaisie {
  nom: string; telephone?: string | null; email?: string | null; adresse?: string | null; poste?: string | null; secteur?: "salle" | "cuisine" | null; competences?: string[];
  contrat?: string | null;
  /** En centimes par heure. */
  tauxHoraire?: number | null;
  /** La durée du contrat, en minutes par semaine. */
  minutesSemaine?: number | null;
  debut?: string | null; fin?: string | null; finEssai?: string | null; auxPourboires?: boolean;
}
const GERER = "equipe.gerer";
const SORTES_CONGE = ["conge", "maladie", "absence", "recuperation"] as const;
const NOMS_CONGE: Record<string, string> = { conge: "congé", maladie: "arrêt maladie", absence: "absence", recuperation: "récupération" };

export class Equipe {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly droits: Droits, private readonly messagerie: Messagerie) {}

  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APPS.equipe, droit, fn); }
  private publier(tx: Tx, ctx: Contexte, etablissementId: string, type: string, donnees: Record<string, unknown>) {
    return this.evenements.publier(tx, ctx.compteId, "equipe", type, { etablissementId, donnees });
  }
  /** Ce que tout le monde peut savoir d'un collègue : son nom et ce qu'il fait. Rien de son contrat (exigence G-55, règle A29-R1). */
  private publique(f: Fiche, ctx: Contexte) {
    return { id: f.id, nom: f.nom, poste: f.poste, secteur: f.secteur, competences: f.competences, aUnAcces: f.membreId !== null, moi: f.membreId === ctx.membreId, parti: f.departLe !== null && f.accesCoupeLe !== null };
  }
  private complete(f: Fiche, ctx: Contexte, pays: string) {
    const attendus = reglesTravail(pays).documents;
    return {
      ...this.publique(f, ctx), membreId: f.membreId, telephone: f.telephone, email: f.email, adresse: f.adresse, contrat: f.contrat, tauxHoraire: f.tauxHoraire, minutesSemaine: f.minutesSemaine,
      debut: f.debut, fin: f.fin, finEssai: f.finEssai, auxPourboires: f.auxPourboires, departLe: f.departLe, departMotif: f.departMotif,
      documents: attendus.map((d) => ({ ...d, recuLe: f.documents[d.cle] ?? null })),
    };
  }
  private verifier(p: Partial<FicheSaisie>, partiel = false): void {
    if (!partiel || p.nom !== undefined) if (!p.nom?.trim()) throw invalide("nom-manquant", "Indiquez le nom de la personne.");
    for (const [champ, v] of [["tauxHoraire", p.tauxHoraire], ["minutesSemaine", p.minutesSemaine]] as const)
      if (v !== null && v !== undefined && (!Number.isSafeInteger(v) || v < 0)) throw invalide("montant-invalide", champ === "tauxHoraire" ? "Le taux horaire s'écrit en centimes, sans virgule : 1450 pour 14,50 €." : "La durée du contrat s'écrit en minutes par semaine.", { champ });
    for (const [champ, v] of [["debut", p.debut], ["fin", p.fin], ["finEssai", p.finEssai]] as const)
      if (v !== null && v !== undefined && !estJour(v)) throw invalide("date-invalide", "Écrivez la date sous la forme 2026-11-14.", { champ });
    if (p.debut && p.fin && p.fin < p.debut) throw invalide("dates-inversees", "Le contrat ne peut pas finir avant d'avoir commencé.");
  }
  private champs(p: Partial<FicheSaisie>) {
    const t = (v: string | null | undefined) => v?.trim() || null;
    return {
      ...(p.nom !== undefined && { nom: p.nom.trim() }), ...(p.telephone !== undefined && { telephone: t(p.telephone) }), ...(p.email !== undefined && { email: t(p.email) }), ...(p.adresse !== undefined && { adresse: t(p.adresse) }),
      ...(p.poste !== undefined && { poste: t(p.poste) }), ...(p.secteur !== undefined && { secteur: p.secteur }), ...(p.competences !== undefined && { competences: [...new Set(p.competences.map((c) => c.trim()).filter(Boolean))] }),
      ...(p.contrat !== undefined && { contrat: t(p.contrat) }), ...(p.tauxHoraire !== undefined && { tauxHoraire: p.tauxHoraire }), ...(p.minutesSemaine !== undefined && { minutesSemaine: p.minutesSemaine }),
      ...(p.debut !== undefined && { debut: p.debut }), ...(p.fin !== undefined && { fin: p.fin }), ...(p.finEssai !== undefined && { finEssai: p.finEssai }), ...(p.auxPourboires !== undefined && { auxPourboires: p.auxPourboires }),
    };
  }

  // ---------- Les fiches
  /**
   * L'équipe de l'établissement. Le gérant voit les fiches entières ; les autres ne voient que le nom, le poste et les compétences de leurs collègues,
   * et leur propre fiche en entier.
   */
  async liste(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      await completerFiches(tx, ctx.compteId, e);
      const etab = await etablissement(tx, e);
      const fs = await tx.select().from(fiches).where(eq(fiches.etablissementId, e)).orderBy(fiches.nom);
      const gere = ctx.droits.has(GERER);
      return fs.filter((f) => gere || !(f.departLe && f.accesCoupeLe)).map((f) => gere || f.membreId === ctx.membreId ? this.complete(f, ctx, etab.pays) : this.publique(f, ctx));
    });
  }
  /** Une fiche entière : pour le gérant, ou pour la personne elle-même. */
  async fiche(ctx: Contexte, e: string, ficheId: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const f = await ficheDe(tx, e, ficheId);
      if (!ctx.droits.has(GERER) && f.membreId !== ctx.membreId) throw interdit(GERER);
      return this.complete(f, ctx, (await etablissement(tx, e)).pays);
    });
  }
  async maFiche(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => this.complete(await maFiche(tx, ctx, e), ctx, (await etablissement(tx, e)).pays));
  }
  /**
   * Crée la fiche d'un employé. Trois cas : la personne a déjà un accès (« membreId ») ; on lui en crée un (« acces » : elle reçoit une invitation) ;
   * ou elle n'en aura pas (un plongeur qui ne se sert pas du logiciel).
   */
  async creerFiche(ctx: Contexte, e: string, p: FicheSaisie & { membreId?: string | null; acces?: { email: string; roleId: string } | null }): Promise<string> {
    this.verifier(p);
    if (!ctx.droits.has(GERER)) throw interdit(GERER);
    let membreId = p.membreId ?? null;
    if (p.acces) membreId = await this.droits.ajouterMembre(ctx, { nom: p.nom.trim(), email: p.acces.email, roleId: p.acces.roleId, etablissements: [e] });
    return this.dans(ctx, e, GERER, async (tx) => {
      if (membreId) {
        const [m] = await tx.select({ id: membres.id }).from(membres).where(eq(membres.id, membreId));
        if (!m) throw introuvable("Cette personne");
        await completerFiches(tx, ctx.compteId, e);
      }
      const [existe] = membreId ? await tx.select().from(fiches).where(and(eq(fiches.etablissementId, e), eq(fiches.membreId, membreId))) : [];
      const valeurs = { ...this.champs(p), ...(p.acces && { email: p.acces.email.trim().toLowerCase() }) };
      const [f] = existe ? await tx.update(fiches).set(valeurs).where(eq(fiches.id, existe.id)).returning({ id: fiches.id })
        : await tx.insert(fiches).values({ compteId: ctx.compteId, etablissementId: e, membreId, nom: p.nom.trim(), ...valeurs }).returning({ id: fiches.id });
      await noter(tx, ctx, "equipe.fiche.creee", { etablissementId: e, cible: p.nom.trim(), donnees: { avecAcces: membreId !== null } });
      return f!.id;
    });
  }
  async modifierFiche(ctx: Contexte, e: string, ficheId: string, p: Partial<FicheSaisie>): Promise<void> {
    this.verifier(p, true);
    await this.dans(ctx, e, GERER, async (tx) => {
      const avant = await ficheDe(tx, e, ficheId), champs = this.champs(p);
      if (!Object.keys(champs).length) return;
      const [apres] = await tx.update(fiches).set(champs).where(eq(fiches.id, ficheId)).returning();
      if (apres!.debut && apres!.fin && apres!.fin < apres!.debut) throw invalide("dates-inversees", "Le contrat ne peut pas finir avant d'avoir commencé.");
      // le contrat et le taux sont sensibles : on garde l'avant et l'après
      if (avant.tauxHoraire !== apres!.tauxHoraire || avant.contrat !== apres!.contrat || avant.fin !== apres!.fin)
        await noter(tx, ctx, "equipe.fiche.contrat", { etablissementId: e, cible: apres!.nom, donnees: { avant: { contrat: avant.contrat, tauxHoraire: avant.tauxHoraire, fin: avant.fin }, apres: { contrat: apres!.contrat, tauxHoraire: apres!.tauxHoraire, fin: apres!.fin } } });
    });
  }
  /** Marque un document attendu comme reçu, ou pas encore. On ne dépose pas le document lui-même ici. */
  async marquerDocument(ctx: Contexte, e: string, ficheId: string, cle: string, recu: boolean): Promise<void> {
    await this.dans(ctx, e, GERER, async (tx) => {
      const f = await ficheDe(tx, e, ficheId), etab = await etablissement(tx, e);
      if (!reglesTravail(etab.pays).documents.some((d) => d.cle === cle)) throw introuvable("Ce document");
      const documents = { ...f.documents };
      if (recu) documents[cle] = jourLocal(new Date(), etab.fuseau); else delete documents[cle];
      await tx.update(fiches).set({ documents }).where(eq(fiches.id, ficheId));
    });
  }

  // ---------- Fins de contrat et de période d'essai
  async alertes(ctx: Contexte, e: string, o: { aujourdhui?: string } = {}) {
    return this.dans(ctx, e, GERER, async (tx) => {
      const etab = await etablissement(tx, e), r = await reglagesDe(tx, e);
      return alertesContrats(await tx.select().from(fiches).where(eq(fiches.etablissementId, e)), o.aujourdhui ?? jourLocal(new Date(), etab.fuseau), r.alerteContratJours);
    });
  }
  async reglerAlertes(ctx: Contexte, e: string, jours: number): Promise<void> {
    if (!Number.isSafeInteger(jours) || jours < 1 || jours > 180) throw invalide("jours-invalides", "Choisissez un nombre de jours entre 1 et 180.");
    await this.dans(ctx, e, GERER, (tx) => regler(tx, ctx.compteId, e, { alerteContratJours: jours }));
  }

  // ---------- Congés et absences
  /** Un employé demande un congé pour lui-même. Le gérant peut en saisir un pour quelqu'un : il est alors accepté tout de suite. */
  async demanderConge(ctx: Contexte, e: string, p: { sorte?: (typeof SORTES_CONGE)[number]; du: string; au: string; motif?: string; ficheId?: string }): Promise<string> {
    if (!estJour(p.du) || !estJour(p.au)) throw invalide("date-invalide", "Écrivez les dates sous la forme 2026-11-14.");
    if (p.au < p.du) throw invalide("dates-inversees", "Le congé ne peut pas finir avant d'avoir commencé.");
    const sorte = p.sorte ?? "conge";
    if (!SORTES_CONGE.includes(sorte)) throw invalide("sorte-inconnue", "Choisissez : congé, maladie, absence ou récupération.");
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e);
      const pourAutrui = p.ficheId !== undefined && p.ficheId !== moi.id;
      if (pourAutrui && !ctx.droits.has(GERER)) throw interdit(GERER);
      const f = pourAutrui ? await ficheDe(tx, e, p.ficheId!) : moi;
      const [deja] = await tx.select({ id: conges.id }).from(conges).where(and(eq(conges.ficheId, f.id), inArray(conges.statut, ["demande", "accepte"]), sql`${conges.du} <= ${p.au} AND ${conges.au} >= ${p.du}`));
      if (deja) throw conflit("conge-en-double", "Une demande couvre déjà ces dates. Annulez-la d'abord, ou choisissez d'autres dates.");
      const [c] = await tx.insert(conges).values({ compteId: ctx.compteId, etablissementId: e, ficheId: f.id, sorte, du: p.du, au: p.au, motif: p.motif?.trim() ?? "", demandePar: ctx.membreId,
        ...(pourAutrui && { statut: "accepte" as const, decidePar: ctx.membreId, decideLe: new Date() }) }).returning({ id: conges.id });
      await this.publier(tx, ctx, e, pourAutrui ? "equipe.conge.decide" : "equipe.conge.demande", { congeId: c!.id, ficheId: f.id, nom: f.nom, du: p.du, au: p.au, ...(pourAutrui && { accepte: true }) });
      return c!.id;
    });
  }
  /** Le gérant accepte ou refuse. L'employé est prévenu. */
  async deciderConge(ctx: Contexte, e: string, congeId: string, d: { accepte: boolean; reponse?: string }): Promise<void> {
    await this.dans(ctx, e, GERER, async (tx) => {
      const [c] = await tx.select().from(conges).where(and(eq(conges.id, congeId), eq(conges.etablissementId, e))).for("update");
      if (!c) throw introuvable("Cette demande");
      if (c.statut !== "demande") throw conflit("deja-decide", "Cette demande a déjà reçu une réponse.");
      await tx.update(conges).set({ statut: d.accepte ? "accepte" : "refuse", decidePar: ctx.membreId, decideLe: new Date(), reponse: d.reponse?.trim() || null }).where(eq(conges.id, congeId));
      const f = await ficheDe(tx, e, c.ficheId), dates = c.du === c.au ? `du ${ecrireJour(c.du)}` : `du ${ecrireJour(c.du)} au ${ecrireJour(c.au)}`;
      await noter(tx, ctx, d.accepte ? "equipe.conge.accepte" : "equipe.conge.refuse", { etablissementId: e, cible: f.nom, donnees: { du: c.du, au: c.au, sorte: c.sorte } });
      await this.publier(tx, ctx, e, "equipe.conge.decide", { congeId, ficheId: f.id, nom: f.nom, du: c.du, au: c.au, accepte: d.accepte });
      await prevenir(tx, this.messagerie, ctx.compteId, f, { modele: "conge-decide", sujet: d.accepte ? "Votre demande est acceptée" : "Votre demande est refusée",
        corps: `Votre demande (${NOMS_CONGE[c.sorte]} ${dates}) est ${d.accepte ? "acceptée" : "refusée"}.${d.reponse?.trim() ? `\n\n« ${d.reponse.trim()} »` : ""}` });
    });
  }
  /** L'employé retire sa demande tant qu'elle n'a pas de réponse ; le gérant peut annuler un congé à tout moment. */
  async annulerConge(ctx: Contexte, e: string, congeId: string): Promise<void> {
    await this.dans(ctx, e, null, async (tx) => {
      const [c] = await tx.select().from(conges).where(and(eq(conges.id, congeId), eq(conges.etablissementId, e))).for("update");
      if (!c) throw introuvable("Cette demande");
      const gere = ctx.droits.has(GERER), moi = await maFiche(tx, ctx, e);
      if (!gere && c.ficheId !== moi.id) throw introuvable("Cette demande");
      if (!gere && c.statut !== "demande") throw conflit("deja-decide", "Cette demande a déjà reçu une réponse. Demandez au gérant de l'annuler.");
      await tx.update(conges).set({ statut: "annule" }).where(eq(conges.id, congeId));
    });
  }
  /** Les congés : tous pour le gérant, les siens pour un employé. */
  async conges(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const moi = await maFiche(tx, ctx, e), gere = ctx.droits.has(GERER);
      const cs = await tx.select({ id: conges.id, ficheId: conges.ficheId, nom: fiches.nom, sorte: conges.sorte, du: conges.du, au: conges.au, motif: conges.motif, statut: conges.statut, reponse: conges.reponse, creeLe: conges.creeLe })
        .from(conges).innerJoin(fiches, eq(fiches.id, conges.ficheId)).where(and(eq(conges.etablissementId, e), gere ? undefined : eq(conges.ficheId, moi.id))).orderBy(conges.du, conges.creeLe);
      return cs;
    });
  }

  // ---------- Départ d'un employé
  /**
   * Note le départ d'un employé. Si la date est aujourd'hui ou passée, son accès est coupé tout de suite (règle A29-R3) ; son historique reste.
   * Si elle est à venir, l'accès est coupé par appliquerDeparts() le jour venu. Ses créneaux d'après le départ redeviennent des postes à couvrir.
   */
  async depart(ctx: Contexte, e: string, ficheId: string, d: { date?: string; motif?: string } = {}): Promise<{ accesCoupe: boolean; date: string }> {
    if (d.date !== undefined && !estJour(d.date)) throw invalide("date-invalide", "Écrivez la date sous la forme 2026-11-14.");
    const { f, date, echu } = await this.dans(ctx, e, GERER, async (tx) => {
      const f = await ficheDe(tx, e, ficheId), etab = await etablissement(tx, e), aujourdhui = jourLocal(new Date(), etab.fuseau), date = d.date ?? aujourdhui;
      if (f.accesCoupeLe) throw conflit("deja-parti", `${f.nom} a déjà quitté l'équipe.`);
      return { f, date, echu: date <= aujourdhui };
    });
    // on coupe l'accès d'abord : si c'est le dernier gérant, le refus arrive avant qu'on ait rien noté
    if (echu && f.membreId) await this.droits.retirerMembre(ctx, f.membreId);
    await this.dans(ctx, e, GERER, async (tx) => {
      const etab = await etablissement(tx, e);
      await tx.update(fiches).set({ departLe: date, departMotif: d.motif?.trim() || null, ...(echu && { accesCoupeLe: new Date() }) }).where(eq(fiches.id, ficheId));
      await tx.update(creneaux).set({ ficheId: null }).where(and(eq(creneaux.ficheId, ficheId), sql`${creneaux.debut} >= ${instant(echu ? date : ajouterJours(date, 1), "00:00", etab.fuseau).toISOString()}::timestamptz`));
      await noter(tx, ctx, "equipe.depart", { etablissementId: e, cible: f.nom, donnees: { date, accesCoupe: echu, ...(d.motif?.trim() && { motif: d.motif.trim() }) } });
      if (echu) await this.publier(tx, ctx, e, "equipe.employe.parti", { ficheId, nom: f.nom, date });
    });
    return { accesCoupe: echu, date };
  }
  /** Coupe l'accès des employés dont la date de départ est arrivée. À lancer chaque jour, et à l'ouverture de l'écran de l'équipe. */
  async appliquerDeparts(ctx: Contexte, e: string, o: { aujourdhui?: string } = {}): Promise<string[]> {
    const echus = await this.dans(ctx, e, GERER, async (tx) => {
      const aujourdhui = o.aujourdhui ?? jourLocal(new Date(), (await etablissement(tx, e)).fuseau);
      return tx.select().from(fiches).where(and(eq(fiches.etablissementId, e), sql`${fiches.departLe} <= ${aujourdhui}`, sql`${fiches.accesCoupeLe} IS NULL`));
    });
    for (const f of echus) {
      if (f.membreId) await this.droits.retirerMembre(ctx, f.membreId);
      await this.dans(ctx, e, GERER, async (tx) => {
        await tx.update(fiches).set({ accesCoupeLe: new Date() }).where(eq(fiches.id, f.id));
        await noter(tx, ctx, "equipe.depart", { etablissementId: e, cible: f.nom, donnees: { date: f.departLe, accesCoupe: true } });
        await this.publier(tx, ctx, e, "equipe.employe.parti", { ficheId: f.id, nom: f.nom, date: f.departLe });
      });
    }
    return echus.map((f) => f.nom);
  }

  // ---------- Pourboires
  async reglerPourboires(ctx: Contexte, e: string, p: { regle: ReglePourboires; poids?: Record<string, number> }): Promise<void> {
    if (!["egal", "heures", "poste"].includes(p.regle)) throw invalide("regle-inconnue", "Choisissez : parts égales, selon les heures, ou selon le poste.");
    for (const v of Object.values(p.poids ?? {})) if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw invalide("poids-invalide", "Le poids d'un poste est un nombre positif : 1 pour une part, 1,5 pour une part et demie.");
    await this.dans(ctx, e, GERER, async (tx) => {
      await regler(tx, ctx.compteId, e, { pourboires: { regle: p.regle, poids: p.poids ?? {} } });
      await noter(tx, ctx, "equipe.pourboires.regle", { etablissementId: e, donnees: { regle: p.regle, poids: p.poids ?? {} } });
    });
  }
  /**
   * Les pourboires d'une période (ceux des paiements réussis) répartis selon la règle du restaurant, sur les heures pointées.
   * Le gérant voit toutes les parts ; un employé voit la règle, le total et sa part (règle A29-R2).
   */
  async pourboires(ctx: Contexte, e: string, p: { du: string; au: string }) {
    if (!estJour(p.du) || !estJour(p.au) || p.au < p.du) throw invalide("date-invalide", "Donnez une période : du 2026-11-09 au 2026-11-15, par exemple.");
    return this.dans(ctx, e, null, async (tx) => {
      const etab = await etablissement(tx, e), r = await reglagesDe(tx, e), moi = await maFiche(tx, ctx, e);
      const de = instant(p.du, "00:00", etab.fuseau), a = instant(ajouterJours(p.au, 1), "00:00", etab.fuseau);
      const [t] = (await tx.execute(sql`SELECT coalesce(sum(p.pourboire), 0)::int AS total FROM paiements p JOIN commandes c ON c.id = p.commande_id
        WHERE c.etablissement_id = ${e}::uuid AND p.statut = 'reussi' AND p.cree_le >= ${de.toISOString()}::timestamptz AND p.cree_le < ${a.toISOString()}::timestamptz`)).rows as { total: number }[];
      const ps = await tx.select().from(pointages).where(and(eq(pointages.etablissementId, e), sql`${pointages.depart} IS NOT NULL`, sql`${pointages.arrivee} >= ${de.toISOString()}::timestamptz AND ${pointages.arrivee} < ${a.toISOString()}::timestamptz`));
      const pa = ps.length ? await tx.select().from(pauses).where(inArray(pauses.pointageId, ps.map((x) => x.id))) : [];
      const minutes = new Map<string, number>();
      for (const x of ps) minutes.set(x.ficheId, (minutes.get(x.ficheId) ?? 0) + heuresPointees({ ...x, pauses: pa.filter((y) => y.pointageId === x.id) }, null, { toleranceRetard: 0, arrondi: 0 }).minutesTravaillees);
      // qui participe : les personnes de l'équipe pendant la période, sauf celles qu'on a sorties des pourboires
      const fs = (await tx.select().from(fiches).where(eq(fiches.etablissementId, e)).orderBy(fiches.nom)).filter((f) => f.auxPourboires && (!f.departLe || f.departLe >= p.du) && (!f.debut || f.debut <= p.au));
      const personnes = fs.map((f) => ({ ficheId: f.id, minutes: minutes.get(f.id) ?? 0, poste: f.poste }));
      const { parts, repli } = repartirPourboires(t!.total, r.pourboires.regle, personnes, r.pourboires.poids);
      const lignes = fs.map((f, i) => ({ ficheId: f.id, nom: f.nom, poste: f.poste, minutes: personnes[i]!.minutes, part: parts[i]!.part }));
      const commun = { du: p.du, au: p.au, total: t!.total, regle: r.pourboires.regle, repli, maPart: lignes.find((l) => l.ficheId === moi.id)?.part ?? 0 };
      return ctx.droits.has(GERER) ? { ...commun, parts: lignes } : commun;
    });
  }
}
