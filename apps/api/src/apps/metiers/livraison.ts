/**
 * La Livraison (A07) : le restaurant livre lui-même. Une livraison est une commande comme une autre (canal « livraison », créée par la Commande en ligne) :
 * ce service n'y ajoute que le livreur, la tournée, les étapes de la course et la preuve de remise. L'encaissement à la porte passe par l'Addition commune.
 */
import { randomInt } from "node:crypto";
import { ecrireMontant } from "@feedy/core";
import { and, desc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide, interdit } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { exigerAppActive } from "../../socle/apps.js";
import { appsActives } from "../../socle/base/schema.js";
import { creneaux as planningCreneaux, fiches } from "../equipe/schema.js";
import type { Addition } from "../salle/addition.js";
import { additionDe, commandeOuverte, dans, etablissement } from "../salle/outils.js";
import { commandes, lignes } from "../salle/schema.js";
import { jeton, remettreDans } from "../vente/outils.js";
import { aEncaisser, arriveeEstimee, type Etape, etapeApres, ETAPES, LIBELLE_ETAPE, lireReglagesLivraison, messageDepart, type ReglagesLivraison, verifierPreuve, verifierReglagesLivraison, livreurPresent, type Geste } from "./livraison.calcul.js";
import { APPS, reglagesDe } from "./outils.js";
import { courses, livreurs, reglages, tournees } from "./schema.js";

const APP = APPS.livraison;
type Course = typeof courses.$inferSelect;
type Commande = typeof commandes.$inferSelect;
type Livreur = typeof livreurs.$inferSelect;
const PRETES = ["prete", "servie"];

export class Livraison {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly addition: Addition, private readonly messagerie: Messagerie, private readonly urlPublic: string) {}

  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APP, droit, fn); }
  private async reglagesLus(tx: Tx, ctx: { compteId: string }, e: string): Promise<ReglagesLivraison> { return lireReglagesLivraison((await reglagesDe(tx, ctx.compteId, e)).livraison); }
  private async livreurDe(tx: Tx, e: string, livreurId: string): Promise<Livreur & { nom: string }> {
    const [l] = await tx.select({ l: livreurs, nom: fiches.nom }).from(livreurs).innerJoin(fiches, eq(fiches.id, livreurs.ficheId)).where(and(eq(livreurs.id, livreurId), eq(livreurs.etablissementId, e)));
    if (!l) throw introuvable("Ce livreur");
    return { ...l.l, nom: l.nom };
  }
  /** Le livreur que désigne la personne connectée, ou rien si elle n'en est pas un. */
  private async moi(tx: Tx, ctx: Contexte, e: string): Promise<(Livreur & { nom: string }) | null> {
    const [l] = await tx.select({ l: livreurs, nom: fiches.nom }).from(livreurs).innerJoin(fiches, eq(fiches.id, livreurs.ficheId)).where(and(eq(livreurs.etablissementId, e), eq(fiches.membreId, ctx.membreId), eq(livreurs.actif, true)));
    return l ? { ...l.l, nom: l.nom } : null;
  }
  /** Règle A07-R1 : le livreur est-il au planning, créneau publié, à cet instant ? */
  private async present(tx: Tx, e: string, ficheId: string, instant: Date): Promise<boolean> {
    // sans l'app Planning, il n'y a pas de créneaux à consulter : tout livreur de la liste peut prendre une course
    const [planning] = await tx.select({ app: appsActives.app }).from(appsActives).where(and(eq(appsActives.etablissementId, e), eq(appsActives.app, "planning")));
    if (!planning) return true;
    const cs = await tx.select({ ficheId: planningCreneaux.ficheId, debut: planningCreneaux.debut, fin: planningCreneaux.fin, publieLe: planningCreneaux.publieLe }).from(planningCreneaux)
      .where(and(eq(planningCreneaux.ficheId, ficheId), gte(planningCreneaux.fin, new Date(instant.getTime() - 86400000)), lt(planningCreneaux.debut, new Date(instant.getTime() + 86400000))));
    return livreurPresent(cs.map((c) => ({ ficheId: c.ficheId, debut: c.debut, fin: c.fin, publie: c.publieLe !== null })), ficheId, instant);
  }
  /** Une commande à livrer : en livraison, ouverte, pas refusée, et payée en ligne si elle vient de la Commande en ligne (sinon on l'encaisse à la porte). */
  private async aLivrerDans(tx: Tx, e: string, commandeId: string): Promise<Commande> {
    const c = await commandeOuverte(tx, e, commandeId);
    if (c.canal !== "livraison" || c.refuseeLe) throw introuvable("Cette livraison");
    if (c.jetonSuivi && !c.payeeLe) throw conflit("commande-non-payee", "Cette commande attend encore son paiement en ligne. Elle sera à livrer dès qu'il est confirmé.");
    return c;
  }
  private async prete(tx: Tx, commandeId: string): Promise<boolean> {
    const ls = (await tx.select({ etat: lignes.etat }).from(lignes).where(eq(lignes.commandeId, commandeId))).filter((l) => l.etat !== "annulee");
    return ls.length > 0 && ls.every((l) => PRETES.includes(l.etat));
  }
  private async publier(tx: Tx, ctx: { compteId: string }, e: string, type: string, c: Course, numero: number) {
    await this.evenements.publier(tx, ctx.compteId, "livraison", type, { etablissementId: e, donnees: { courseId: c.id, commandeId: c.commandeId, numero, livreurId: c.livreurId } });
  }

  // ---------- Les livreurs et les réglages
  /** Les livreurs de l'établissement, et lesquels sont au planning en ce moment. */
  async livreurs(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const ls = await tx.select({ l: livreurs, nom: fiches.nom, telephone: fiches.telephone }).from(livreurs).innerJoin(fiches, eq(fiches.id, livreurs.ficheId)).where(eq(livreurs.etablissementId, e)).orderBy(fiches.nom);
      const ouvertes = await tx.select({ livreurId: courses.livreurId, n: sql<number>`count(*)::int` }).from(courses).where(and(eq(courses.etablissementId, e), inArray(courses.etape, ["attribuee", "partie"]))).groupBy(courses.livreurId);
      const maintenant = new Date();
      return Promise.all(ls.map(async (x) => ({ id: x.l.id, ficheId: x.l.ficheId, nom: x.nom, telephone: x.telephone, vehicule: x.l.vehicule, actif: x.l.actif, presentMaintenant: x.l.actif && (await this.present(tx, e, x.l.ficheId, maintenant)), coursesEnCours: ouvertes.find((o) => o.livreurId === x.l.id)?.n ?? 0 })));
    });
  }
  /** Désigne un membre de l'équipe comme livreur. */
  async ajouterLivreur(ctx: Contexte, e: string, p: { ficheId: string; vehicule?: string }): Promise<{ id: string }> {
    return this.dans(ctx, e, "livraison.gerer", async (tx) => {
      const [f] = await tx.select().from(fiches).where(and(eq(fiches.id, p.ficheId), eq(fiches.etablissementId, e)));
      if (!f) throw introuvable("Cette personne");
      if (f.accesCoupeLe) throw conflit("personne-partie", `${f.nom} a quitté l'équipe. Choisissez quelqu'un d'autre.`);
      const [deja] = await tx.select().from(livreurs).where(and(eq(livreurs.etablissementId, e), eq(livreurs.ficheId, p.ficheId)));
      if (deja) {
        if (deja.actif) throw conflit("deja-livreur", `${f.nom} est déjà livreur.`);
        await tx.update(livreurs).set({ actif: true, vehicule: p.vehicule?.trim() || deja.vehicule }).where(eq(livreurs.id, deja.id));
        return { id: deja.id };
      }
      const [l] = await tx.insert(livreurs).values({ compteId: ctx.compteId, etablissementId: e, ficheId: p.ficheId, vehicule: p.vehicule?.trim() || null }).returning({ id: livreurs.id });
      await noter(tx, ctx, "livraison.livreur.ajoute", { etablissementId: e, cible: f.nom });
      return l!;
    });
  }
  /** Retire un livreur de la liste (sa fiche reste). Refusé tant qu'il a des courses en cours. */
  async retirerLivreur(ctx: Contexte, e: string, livreurId: string): Promise<void> {
    await this.dans(ctx, e, "livraison.gerer", async (tx) => {
      const l = await this.livreurDe(tx, e, livreurId);
      const [en] = await tx.select({ id: courses.id }).from(courses).where(and(eq(courses.livreurId, livreurId), inArray(courses.etape, ["attribuee", "partie"])));
      if (en) throw conflit("courses-en-cours", `${l.nom} a encore des courses en cours. Terminez-les ou confiez-les à un autre livreur.`);
      await tx.update(livreurs).set({ actif: false }).where(eq(livreurs.id, livreurId));
    });
  }
  async reglages(ctx: Contexte, e: string): Promise<ReglagesLivraison> { return this.dans(ctx, e, null, (tx) => this.reglagesLus(tx, ctx, e)); }
  async regler(ctx: Contexte, e: string, m: Partial<ReglagesLivraison>): Promise<ReglagesLivraison> {
    const souci = verifierReglagesLivraison(m);
    if (souci) throw invalide("reglages-invalides", souci);
    return this.dans(ctx, e, "livraison.gerer", async (tx) => {
      const r = { ...(await this.reglagesLus(tx, ctx, e)), ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) };
      await tx.update(reglages).set({ livraison: r }).where(eq(reglages.etablissementId, e));
      await noter(tx, ctx, "livraison.reglee", { etablissementId: e, donnees: r });
      return r;
    });
  }

  // ---------- Attribuer et regrouper
  /** Crée la course : le livreur doit être au planning (A07-R1), la commande à livrer et pas déjà confiée. */
  private async attribuerDans(tx: Tx, ctx: Contexte, e: string, c: Commande, l: Livreur & { nom: string }, o: { tourneeId: string | null; rang: number; delai: number }): Promise<Course> {
    if (!l.actif) throw conflit("livreur-retire", `${l.nom} n'est plus dans la liste des livreurs.`);
    const instant = c.prevueLe ?? new Date();
    if (!(await this.present(tx, e, l.ficheId, instant)))
      throw conflit("livreur-absent", `${l.nom} n'est pas au planning ${c.prevueLe ? "à l'heure de cette livraison" : "en ce moment"}. Choisissez un livreur présent, ou publiez son créneau dans le planning.`, { livreurId: l.id });
    const [deja] = await tx.select({ id: courses.id }).from(courses).where(and(eq(courses.commandeId, c.id), inArray(courses.etape, ["attribuee", "partie"])));
    if (deja) throw conflit("deja-attribuee", `La commande n° ${c.numero} est déjà confiée à un livreur.`);
    if (!c.adresseLivraison) throw conflit("adresse-manquante", `La commande n° ${c.numero} n'a pas d'adresse de livraison.`);
    const [x] = await tx.insert(courses).values({
      compteId: ctx.compteId, etablissementId: e, commandeId: c.id, livreurId: l.id, tourneeId: o.tourneeId, rang: o.rang, code: String(randomInt(0, 10000)).padStart(4, "0"), jeton: jeton(16),
      arriveeEstimee: arriveeEstimee({ depart: new Date(), rang: o.rang, delaiMinutes: o.delai }), fraisDus: aEncaisser({ reste: 0, fraisLivraison: c.fraisLivraison, payeeEnLigne: !!c.payeeLe }).frais, par: ctx.membreId,
    }).returning();
    await noter(tx, ctx, "livraison.attribuee", { etablissementId: e, cible: String(c.numero), donnees: { livreur: l.nom } });
    await this.publier(tx, ctx, e, "livraison.course.attribuee", x!, c.numero);
    return x!;
  }
  /** Confie une commande à un livreur, seule ou dans une tournée déjà ouverte (A07-F1). */
  async attribuer(ctx: Contexte, e: string, commandeId: string, p: { livreurId: string; tourneeId?: string }): Promise<{ id: string }> {
    return this.dans(ctx, e, "livraison.gerer", async (tx) => {
      const c = await this.aLivrerDans(tx, e, commandeId), l = await this.livreurDe(tx, e, p.livreurId), r = await this.reglagesLus(tx, ctx, e);
      let rang = 0;
      if (p.tourneeId) {
        const [t] = await tx.select().from(tournees).where(and(eq(tournees.id, p.tourneeId), eq(tournees.etablissementId, e))).for("update");
        if (!t) throw introuvable("Cette tournée");
        if (t.etat !== "preparation") throw conflit("tournee-partie", "Cette tournée est déjà partie. Ajoutez la commande à une autre tournée.");
        if (t.livreurId !== l.id) throw conflit("autre-livreur", "Cette tournée est celle d'un autre livreur.");
        const n = (await tx.select({ id: courses.id }).from(courses).where(and(eq(courses.tourneeId, t.id), inArray(courses.etape, ["attribuee", "partie"])))).length;
        if (n >= r.parTournee) throw conflit("tournee-pleine", `Une tournée porte ${r.parTournee} commande${r.parTournee > 1 ? "s" : ""} au plus. Composez-en une autre.`, { parTournee: r.parTournee });
        rang = n;
      }
      return { id: (await this.attribuerDans(tx, ctx, e, c, l, { tourneeId: p.tourneeId ?? null, rang, delai: r.delaiParCourse })).id };
    });
  }
  /** Regroupe plusieurs commandes dans une tournée pour un livreur, dans l'ordre donné (A07-F6). Tout ou rien : une commande refusée annule la tournée. */
  async creerTournee(ctx: Contexte, e: string, p: { livreurId: string; commandeIds: string[] }): Promise<{ id: string; courses: string[] }> {
    if (!p.commandeIds.length || new Set(p.commandeIds).size !== p.commandeIds.length) throw invalide("commandes-invalides", "Choisissez au moins une commande, chacune une seule fois.");
    return this.dans(ctx, e, "livraison.gerer", async (tx) => {
      const l = await this.livreurDe(tx, e, p.livreurId), r = await this.reglagesLus(tx, ctx, e);
      if (p.commandeIds.length > r.parTournee) throw conflit("tournee-pleine", `Une tournée porte ${r.parTournee} commande${r.parTournee > 1 ? "s" : ""} au plus. Vous en avez choisi ${p.commandeIds.length}.`, { parTournee: r.parTournee });
      const [t] = await tx.insert(tournees).values({ compteId: ctx.compteId, etablissementId: e, livreurId: l.id }).returning({ id: tournees.id });
      const ids: string[] = [];
      for (const [rang, commandeId] of p.commandeIds.entries()) ids.push((await this.attribuerDans(tx, ctx, e, await this.aLivrerDans(tx, e, commandeId), l, { tourneeId: t!.id, rang, delai: r.delaiParCourse })).id);
      return { id: t!.id, courses: ids };
    });
  }
  /** Saisit l'heure d'arrivée estimée d'une course (A07-F7) ; le départ ne la recalcule plus. */
  async estimer(ctx: Contexte, e: string, courseId: string, arrivee: Date): Promise<void> {
    if (Number.isNaN(arrivee.getTime())) throw invalide("heure-invalide", "Indiquez l'heure d'arrivée estimée.");
    await this.dans(ctx, e, null, async (tx) => {
      const c = await this.courseDe(tx, ctx, e, courseId);
      if (!["attribuee", "partie"].includes(c.etape)) throw conflit("course-terminee", "Cette course est terminée.");
      await tx.update(courses).set({ arriveeEstimee: arrivee, arriveeSaisie: true }).where(eq(courses.id, courseId));
    });
  }
  /** Une course que la personne a le droit de mener : la sienne, ou n'importe laquelle pour qui gère la livraison. */
  private async courseDe(tx: Tx, ctx: Contexte, e: string, courseId: string, o: { verrou?: boolean } = {}): Promise<Course> {
    const q = tx.select().from(courses).where(and(eq(courses.id, courseId), eq(courses.etablissementId, e)));
    const [c] = o.verrou ? await q.for("update") : await q;
    if (!c) throw introuvable("Cette course");
    if (!ctx.droits.has("livraison.gerer") && ctx.roleCle !== "gerant") {
      if (!ctx.droits.has("livraison.livrer")) throw interdit("livraison.livrer");
      const m = await this.moi(tx, ctx, e);
      if (!m || m.id !== c.livreurId) throw introuvable("Cette course");
    }
    return c;
  }

  // ---------- Ce que voit le gérant et le livreur
  /** Les livraisons à faire : chaque commande en livraison ouverte, avec sa course, ce qu'il reste à encaisser et si elle est prête. */
  async aLivrer(ctx: Contexte, e: string) {
    return this.dans(ctx, e, "livraison.gerer", async (tx) => {
      const cs = await tx.select().from(commandes).where(and(eq(commandes.etablissementId, e), eq(commandes.canal, "livraison"), isNull(commandes.fermeeLe), isNull(commandes.refuseeLe), sql`(${commandes.jetonSuivi} IS NULL OR ${commandes.payeeLe} IS NOT NULL)`)).orderBy(commandes.prevueLe, commandes.ouverteLe);
      const rs = cs.length ? await tx.select({ c: courses, nom: fiches.nom }).from(courses).innerJoin(livreurs, eq(livreurs.id, courses.livreurId)).innerJoin(fiches, eq(fiches.id, livreurs.ficheId)).where(and(inArray(courses.commandeId, cs.map((c) => c.id)), ne(courses.etape, "echec"))) : [];
      const echecs = cs.length ? await tx.select({ commandeId: courses.commandeId, raison: courses.echecRaison }).from(courses).where(and(inArray(courses.commandeId, cs.map((c) => c.id)), eq(courses.etape, "echec"))).orderBy(desc(courses.echecLe)) : [];
      return Promise.all(cs.map(async (c) => {
        const a = (await additionDe(tx, c.id)).addition, r = rs.find((x) => x.c.commandeId === c.id);
        return { commandeId: c.id, numero: c.numero, client: { nom: c.clientNom, telephone: c.clientTelephone }, adresse: c.adresseLivraison, prevueLe: c.prevueLe, prete: await this.prete(tx, c.id),
          aEncaisser: aEncaisser({ reste: a.reste, fraisLivraison: c.fraisLivraison, payeeEnLigne: !!c.payeeLe }),
          course: r ? { id: r.c.id, etape: r.c.etape, livreur: r.nom, livreurId: r.c.livreurId, tourneeId: r.c.tourneeId, rang: r.c.rang, arriveeEstimee: r.c.arriveeEstimee } : null,
          dernierEchec: echecs.find((x) => x.commandeId === c.id)?.raison ?? null };
      }));
    });
  }
  /** Les tournées en préparation ou en route, avec leurs courses dans l'ordre. */
  async tournees(ctx: Contexte, e: string) {
    return this.dans(ctx, e, "livraison.gerer", async (tx) => {
      const ts = await tx.select({ t: tournees, nom: fiches.nom }).from(tournees).innerJoin(livreurs, eq(livreurs.id, tournees.livreurId)).innerJoin(fiches, eq(fiches.id, livreurs.ficheId)).where(and(eq(tournees.etablissementId, e), ne(tournees.etat, "terminee"))).orderBy(tournees.creeLe);
      const cs = ts.length ? await tx.select({ c: courses, numero: commandes.numero }).from(courses).innerJoin(commandes, eq(commandes.id, courses.commandeId)).where(inArray(courses.tourneeId, ts.map((t) => t.t.id))).orderBy(courses.rang) : [];
      return ts.map((t) => ({ id: t.t.id, livreur: t.nom, etat: t.t.etat, courses: cs.filter((c) => c.c.tourneeId === t.t.id).map((c) => ({ id: c.c.id, commandeId: c.c.commandeId, numero: c.numero, rang: c.c.rang, etape: c.c.etape })) }));
    });
  }
  /**
   * L'appli du livreur sur son téléphone (A07-F5) : ses courses en cours, dans l'ordre, avec l'adresse, le téléphone du client, ce qu'il y a dans la commande et ce qu'il faut encaisser.
   * Il ne voit pas le code de remise : c'est le client qui le donne. L'itinéraire n'est pas fait ; l'adresse est écrite pour être ouverte dans l'appli de cartes du téléphone.
   */
  async mesCourses(ctx: Contexte, e: string) {
    return this.dans(ctx, e, "livraison.livrer", async (tx) => {
      const m = await this.moi(tx, ctx, e);
      if (!m) throw conflit("pas-livreur", "Vous n'êtes pas dans la liste des livreurs de cet établissement. Demandez au gérant de vous y ajouter.");
      const cs = await tx.select({ c: courses, cmd: commandes }).from(courses).innerJoin(commandes, eq(commandes.id, courses.commandeId)).where(and(eq(courses.livreurId, m.id), inArray(courses.etape, ["attribuee", "partie"]))).orderBy(courses.tourneeId, courses.rang, courses.attribueeLe);
      return {
        livreur: { id: m.id, nom: m.nom },
        courses: await Promise.all(cs.map(async ({ c, cmd }) => {
          const a = await additionDe(tx, cmd.id), du = aEncaisser({ reste: a.addition.reste, fraisLivraison: cmd.fraisLivraison, payeeEnLigne: !!cmd.payeeLe });
          return { id: c.id, etape: c.etape, tourneeId: c.tourneeId, rang: c.rang, numero: cmd.numero, prete: await this.prete(tx, cmd.id), arriveeEstimee: c.arriveeEstimee,
            client: { nom: cmd.clientNom, telephone: cmd.clientTelephone, appel: cmd.clientTelephone ? `tel:${cmd.clientTelephone.replace(/[^\d+]/g, "")}` : null },
            adresse: cmd.adresseLivraison, carte: cmd.adresseLivraison ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cmd.adresseLivraison)}` : null, allergies: cmd.allergies,
            lignes: a.lignes.filter((l) => l.etat !== "annulee").map((l) => ({ nom: l.nom, quantite: l.quantite, options: l.options.map((o) => o.nom), note: l.note })), aEncaisser: du, paye: du.total === 0 };
        })),
      };
    });
  }

  // ---------- Les étapes d'une course
  private async changer(tx: Tx, ctx: Contexte, e: string, c: Course, geste: Geste, champs: Partial<Course>): Promise<Course> {
    const suite = etapeApres(c.etape, geste);
    if (!suite) throw conflit("etape-impossible", c.etape === "livree" || c.etape === "echec" ? "Cette course est terminée." : geste === "livrer" ? "Cette course n'est pas partie : le livreur doit d'abord partir." : "Cette course est déjà partie.");
    const [x] = await tx.update(courses).set({ ...champs, etape: suite }).where(eq(courses.id, c.id)).returning();
    return x!;
  }
  /** Le livreur part, seul ou avec toute sa tournée. Le client reçoit son lien de suivi et son code de remise (critère A07-C1). */
  async partir(ctx: Contexte, e: string, cible: { courseId: string } | { tourneeId: string }): Promise<{ parties: number; liens: string[] }> {
    return this.dans(ctx, e, null, async (tx) => {
      let cs: Course[];
      if ("tourneeId" in cible) {
        const [t] = await tx.select().from(tournees).where(and(eq(tournees.id, cible.tourneeId), eq(tournees.etablissementId, e))).for("update");
        if (!t) throw introuvable("Cette tournée");
        cs = await tx.select().from(courses).where(and(eq(courses.tourneeId, t.id), eq(courses.etape, "attribuee"))).orderBy(courses.rang);
        if (!cs.length) throw conflit("tournee-partie", "Cette tournée est déjà partie, ou n'a plus de commande à livrer.");
        for (const c of cs) await this.courseDe(tx, ctx, e, c.id);
        await tx.update(tournees).set({ etat: "en-route", partieLe: new Date() }).where(eq(tournees.id, t.id));
      } else cs = [await this.courseDe(tx, ctx, e, cible.courseId, { verrou: true })];
      for (const c of cs) if (!etapeApres(c.etape, "partir")) throw conflit("etape-impossible", "Cette course est déjà partie, ou terminée.");
      const r = await this.reglagesLus(tx, ctx, e), etab = await etablissement(tx, e), maintenant = new Date(), liens: string[] = [];
      const livreur = await this.livreurDe(tx, e, cs[0]!.livreurId);
      // tout le monde doit pouvoir partir : on dit lesquelles ne sont pas prêtes plutôt que de partir avec un morceau
      const pasPretes: number[] = [];
      for (const c of cs) { const [cmd] = await tx.select({ numero: commandes.numero }).from(commandes).where(eq(commandes.id, c.commandeId)); if (!(await this.prete(tx, c.commandeId))) pasPretes.push(cmd!.numero); }
      if (pasPretes.length) throw conflit("pas-prete", `La commande n° ${pasPretes.join(", ")} n'est pas prête en cuisine. Attendez qu'elle le soit pour partir.`, { numeros: pasPretes });
      for (const [i, c] of cs.entries()) {
        const cmd = await commandeOuverte(tx, e, c.commandeId);
        const arrivee = c.arriveeSaisie && c.arriveeEstimee ? c.arriveeEstimee : arriveeEstimee({ depart: maintenant, rang: "tourneeId" in cible ? i : c.rang, delaiMinutes: r.delaiParCourse });
        const x = await this.changer(tx, ctx, e, c, "partir", { partieLe: maintenant, arriveeEstimee: arrivee });
        const lien = `${this.urlPublic}/livraison/${x.jeton}`;
        liens.push(lien);
        if (cmd.clientEmail) {
          const m = messageDepart({ restaurant: etab.nom, prenom: (cmd.clientNom ?? "").trim().split(/\s+/)[0] ?? "", numero: cmd.numero, lien, code: x.code, livreur: livreur.nom.split(/\s+/)[0] ?? livreur.nom,
            arrivee: new Intl.DateTimeFormat("fr-FR", { timeZone: etab.fuseau, hour: "2-digit", minute: "2-digit" }).format(arrivee) });
          await this.messagerie.ecrire(tx, { canal: "email", destinataire: cmd.clientEmail, expediteur: etab.nom, sujet: m.sujet, corps: m.corps, modele: "livraison.partie", compteId: ctx.compteId });
        }
        await this.publier(tx, ctx, e, "livraison.course.partie", x, cmd.numero);
      }
      return { parties: cs.length, liens };
    });
  }
  /** Encaisse à la porte ce qu'il reste dû, par l'Addition commune (A07-F8), et note les frais de livraison quand la commande n'était pas payée en ligne. */
  private async encaisserDans(tx: Tx, ctx: Contexte, e: string, c: Course, cmd: Commande, moyen: "especes" | "carte"): Promise<{ reste: number; frais: number; total: number }> {
    const a = (await additionDe(tx, cmd.id)).addition, du = aEncaisser({ reste: a.reste, fraisLivraison: cmd.fraisLivraison, payeeEnLigne: !!cmd.payeeLe });
    if (du.total === 0) throw conflit("rien-a-encaisser", "Cette commande est déjà payée : il n'y a rien à encaisser.");
    if (du.reste > 0) await this.addition.encaisserDans(tx, cmd, { montant: du.reste, moyen, origine: "serveur", par: ctx.membreId });
    await tx.update(courses).set({ encaisseMoyen: moyen, encaisseMontant: c.encaisseMontant + du.reste, fraisEncaisses: c.fraisEncaisses + du.frais }).where(eq(courses.id, c.id));
    await noter(tx, ctx, "livraison.encaissee", { etablissementId: e, cible: String(cmd.numero), donnees: { moyen, ...du } });
    return du;
  }
  async encaisser(ctx: Contexte, e: string, courseId: string, moyen: "especes" | "carte") {
    return this.dans(ctx, e, null, async (tx) => {
      const c = await this.courseDe(tx, ctx, e, courseId, { verrou: true });
      if (c.etape !== "partie") throw conflit("pas-en-route", "On n'encaisse qu'une course partie.");
      return this.encaisserDans(tx, ctx, e, c, await commandeOuverte(tx, e, c.commandeId), moyen);
    });
  }
  /**
   * Remet la commande : le code du client, ou une note (A07-R2). Si la commande n'est pas payée, on l'encaisse dans le même geste (avec « moyen »), sinon on refuse.
   * La commande se ferme par le geste commun de remise.
   */
  async livrer(ctx: Contexte, e: string, courseId: string, p: { code?: string; note?: string; moyen?: "especes" | "carte" }): Promise<{ encaisse: { reste: number; frais: number; total: number } | null }> {
    return this.dans(ctx, e, null, async (tx) => {
      const c = await this.courseDe(tx, ctx, e, courseId, { verrou: true });
      if (etapeApres(c.etape, "livrer") === null) throw conflit("etape-impossible", c.etape === "attribuee" ? "Cette course n'est pas partie : le livreur doit d'abord partir." : "Cette course est terminée.");
      const preuve = verifierPreuve({ code: c.code, saisi: p.code, note: p.note });
      if (!preuve.ok) throw invalide(preuve.code, preuve.message);
      const cmd = await commandeOuverte(tx, e, c.commandeId);
      let encaisse: { reste: number; frais: number; total: number } | null = null;
      const a = (await additionDe(tx, cmd.id)).addition, du = aEncaisser({ reste: a.reste, fraisLivraison: cmd.fraisLivraison, payeeEnLigne: !!cmd.payeeLe });
      if (du.total > 0) {
        if (!p.moyen) throw conflit("a-encaisser", `Il reste ${ecrireMontant(du.total)} à encaisser à la porte. Choisissez espèces ou carte pour encaisser et remettre.`, { ...du });
        encaisse = await this.encaisserDans(tx, ctx, e, c, cmd, p.moyen);
      }
      const x = await this.changer(tx, ctx, e, c, "livrer", { livreeLe: new Date(), preuve: preuve.sorte, preuveNote: preuve.note });
      await remettreDans(tx, e, c.commandeId);
      if (x.tourneeId) {
        const [reste] = await tx.select({ id: courses.id }).from(courses).where(and(eq(courses.tourneeId, x.tourneeId), inArray(courses.etape, ["attribuee", "partie"])));
        if (!reste) await tx.update(tournees).set({ etat: "terminee", termineeLe: new Date() }).where(eq(tournees.id, x.tourneeId));
      }
      await noter(tx, ctx, "livraison.livree", { etablissementId: e, cible: String(cmd.numero), donnees: { preuve: preuve.sorte } });
      await this.publier(tx, ctx, e, "livraison.course.livree", x, cmd.numero);
      return { encaisse };
    });
  }
  /** La livraison n'a pas pu se faire (client absent, adresse introuvable…). La commande reste ouverte : le restaurant décide, et peut la confier de nouveau. */
  async echec(ctx: Contexte, e: string, courseId: string, raison: string): Promise<void> {
    if (raison.trim().length < 3) throw invalide("raison-manquante", "Dites en quelques mots pourquoi la livraison n'a pas pu se faire.");
    await this.dans(ctx, e, null, async (tx) => {
      const c = await this.courseDe(tx, ctx, e, courseId, { verrou: true });
      const x = await this.changer(tx, ctx, e, c, "echouer", { echecLe: new Date(), echecRaison: raison.trim().slice(0, 300) });
      const [cmd] = await tx.select({ numero: commandes.numero }).from(commandes).where(eq(commandes.id, c.commandeId));
      await noter(tx, ctx, "livraison.echec", { etablissementId: e, cible: String(cmd!.numero), donnees: { raison: x.echecRaison } });
      await this.publier(tx, ctx, e, "livraison.course.echec", x, cmd!.numero);
    });
  }

  // ---------- Le client
  /** Ce que voit le client qui suit sa livraison par son lien (A07-F3) : où elle en est, qui livre, l'heure estimée, et le code à donner. */
  async suivi(lien: string) {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, course_id FROM course_du_jeton(${lien})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; course_id: string } | undefined;
    if (!x) throw introuvable("Cette livraison");
    return this.base.pourCompte(x.compte_id, async (tx) => {
      await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom);
      const [c] = await tx.select().from(courses).where(eq(courses.id, x.course_id));
      const [cmd] = await tx.select().from(commandes).where(eq(commandes.id, c!.commandeId));
      const etab = await etablissement(tx, x.etablissement_id), l = await this.livreurDe(tx, x.etablissement_id, c!.livreurId);
      const etape: Etape = c!.etape, termine = etape === "livree" || etape === "echec";
      const a = (await additionDe(tx, cmd!.id)).addition;
      return {
        restaurant: { nom: etab.nom, teinte: etab.teinteClients, logo: etab.logo, telephone: etab.telephone }, numero: cmd!.numero, etape, message: LIBELLE_ETAPE[etape], etapes: ETAPES, adresse: cmd!.adresseLivraison,
        livreur: l.nom.split(/\s+/)[0], arriveeEstimee: termine ? null : c!.arriveeEstimee, livreeLe: c!.livreeLe,
        // le code est celui que le client donne au livreur à la remise
        codeRemise: etape === "partie" ? c!.code : null, aPayer: aEncaisser({ reste: a.reste, fraisLivraison: cmd!.fraisLivraison, payeeEnLigne: !!cmd!.payeeLe }).total,
      };
    });
  }
}
