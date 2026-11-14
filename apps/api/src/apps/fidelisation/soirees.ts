/**
 * Soirées à thème (A18) : une date, un menu unique, des places vendues à l'avance, un billet avec un code.
 * Les places vendues ne dépassent jamais les places (règle A18-R1) : la réservation des places est une seule instruction SQL qui ne réussit que s'il en reste,
 * et la base refuse de toute façon un total au-dessus du nombre de places (contrainte soir_places_vendues_ok).
 */
import { randomBytes } from "node:crypto";
import { ecrireMontant } from "@feedy/core";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide, Refus } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { empreinte, nouveauJeton } from "../../socle/securite.js";
import type { FichierClients } from "../accueil/clients.js";
import { normaliserEmail } from "../accueil/contacts.js";
import { dans, etablissement } from "../salle/outils.js";
import type { Prestataire } from "../salle/prestataire.js";
import { codeBillet, montantRembourse, normaliserCodeBillet, type OptionSoiree, prixBillet, venteFermee } from "./soirees.calcul.js";
import { billets, soirees } from "./schema.js";

const APP = { cle: "soirees", nom: "Les Soirées à thème" };
const RETENUE_MS = 15 * 60_000, PLACES_MAX_PAR_BILLET = 10, JOUR = 86_400_000;
type Soiree = typeof soirees.$inferSelect;
type Billet = typeof billets.$inferSelect;
const OCCUPENT = ["a-payer", "paye", "arrive"] as const;

export interface SoireeSaisie {
  titre: string; description?: string; debut: Date; menu: string; prix: number; places: number; finVentes?: Date; options?: OptionSoiree[];
  regle?: "remboursable" | "non-remboursable"; limiteAnnulation?: Date | null;
}
export interface Reservation {
  nom: string; email?: string | null; telephone?: string | null; places: number; choix?: { nom: string; quantite: number }[]; accords?: { email?: boolean; sms?: boolean };
}

export class Soirees {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly clients: FichierClients,
              private readonly prestataire: Prestataire, private readonly urlPublic: string) {}

  // ---------- Les soirées, côté restaurant
  /** Crée une soirée en brouillon : date, menu unique, prix par place, nombre de places, date limite de vente et règle d'annulation. Elle n'est visible du public qu'une fois publiée. */
  async creer(ctx: Contexte, e: string, s: SoireeSaisie): Promise<{ id: string; jeton: string }> {
    const titre = s.titre.trim().slice(0, 120), menu = s.menu.trim();
    if (!titre) throw invalide("titre-manquant", "Donnez un nom à la soirée.", { champ: "titre" });
    if (!menu) throw invalide("menu-manquant", "Indiquez le menu de la soirée.", { champ: "menu" });
    if (!(s.debut instanceof Date) || Number.isNaN(s.debut.getTime()) || s.debut.getTime() <= Date.now()) throw invalide("date-passee", "Choisissez une date et une heure à venir.", { champ: "debut" });
    if (!Number.isSafeInteger(s.prix) || s.prix < 0) throw invalide("prix-invalide", "Indiquez le prix d'une place en centimes (0 si la soirée est gratuite).", { champ: "prix" });
    if (!Number.isInteger(s.places) || s.places < 1 || s.places > 5000) throw invalide("places-invalides", "Indiquez le nombre de places, de 1 à 5 000.", { champ: "places" });
    const finVentes = s.finVentes ?? s.debut;
    if (finVentes.getTime() > s.debut.getTime()) throw invalide("fin-ventes-invalide", "La vente doit se terminer au plus tard au début de la soirée.", { champ: "finVentes" });
    const options = (s.options ?? []).map((o) => ({ nom: o.nom.trim().slice(0, 80), supplement: o.supplement }));
    if (options.some((o) => !o.nom || !Number.isSafeInteger(o.supplement) || o.supplement < 0)) throw invalide("options-invalides", "Chaque option a un nom et un supplément en centimes.", { champ: "options" });
    if (new Set(options.map((o) => o.nom)).size !== options.length) throw invalide("options-invalides", "Deux options portent le même nom.", { champ: "options" });
    const regle = s.regle ?? "remboursable";
    if (regle !== "remboursable" && regle !== "non-remboursable") throw invalide("regle-invalide", "Choisissez une règle : remboursable ou non remboursable.", { champ: "regle" });
    // sans date limite choisie, une soirée remboursable l'est jusqu'à deux jours avant : c'est annoncé sur la page et dans le billet
    const limite = regle === "remboursable" ? (s.limiteAnnulation ?? new Date(s.debut.getTime() - 2 * JOUR)) : null;
    if (limite && limite.getTime() > s.debut.getTime()) throw invalide("limite-invalide", "La date limite d'annulation doit précéder la soirée.", { champ: "limiteAnnulation" });
    return dans(this.base, ctx, e, APP, "soirees.gerer", async (tx) => {
      const jeton = randomBytes(9).toString("base64url");
      const [x] = await tx.insert(soirees).values({ compteId: ctx.compteId, etablissementId: e, jeton, titre, description: (s.description ?? "").trim().slice(0, 2000), debut: s.debut, menu, prix: s.prix, places: s.places, finVentes, options, regle, limiteAnnulation: limite, par: ctx.membreId }).returning({ id: soirees.id });
      return { id: x!.id, jeton };
    });
  }
  private async chargerDans(tx: Tx, e: string, id: string, verrou = false): Promise<Soiree> {
    const q = tx.select().from(soirees).where(and(eq(soirees.id, id), eq(soirees.etablissementId, e)));
    const [s] = verrou ? await q.for("update") : await q;
    if (!s) throw introuvable("Cette soirée");
    return s;
  }
  /** Modifier ce qui peut l'être sans trahir ceux qui ont déjà un billet : le texte, la date limite de vente, le nombre de places (jamais en dessous des places vendues). Le prix et la règle ne changent plus après la première vente. */
  async modifier(ctx: Contexte, e: string, id: string, p: { titre?: string; description?: string; menu?: string; places?: number; finVentes?: Date; prix?: number }): Promise<void> {
    await dans(this.base, ctx, e, APP, "soirees.gerer", async (tx) => {
      const s = await this.chargerDans(tx, e, id, true);
      if (s.etat === "annulee") throw conflit("soiree-annulee", "Cette soirée est annulée.");
      if (p.prix !== undefined && s.placesVendues > 0) throw conflit("prix-fige", "Des places sont déjà vendues : le prix ne change plus.");
      if (p.places !== undefined && (!Number.isInteger(p.places) || p.places < 1)) throw invalide("places-invalides", "Indiquez le nombre de places.", { champ: "places" });
      if (p.places !== undefined && p.places < s.placesVendues) throw conflit("places-vendues", `${s.placesVendues} place${s.placesVendues > 1 ? "s sont déjà vendues" : " est déjà vendue"} : vous ne pouvez pas descendre sous ce nombre.`, { vendues: s.placesVendues });
      if (p.finVentes !== undefined && p.finVentes.getTime() > s.debut.getTime()) throw invalide("fin-ventes-invalide", "La vente doit se terminer au plus tard au début de la soirée.", { champ: "finVentes" });
      if (p.prix !== undefined && (!Number.isSafeInteger(p.prix) || p.prix < 0)) throw invalide("prix-invalide", "Indiquez le prix d'une place en centimes.", { champ: "prix" });
      await tx.update(soirees).set({ ...(p.titre !== undefined && { titre: p.titre.trim().slice(0, 120) || s.titre }), ...(p.description !== undefined && { description: p.description.trim().slice(0, 2000) }),
        ...(p.menu !== undefined && { menu: p.menu.trim() || s.menu }), ...(p.places !== undefined && { places: p.places }), ...(p.finVentes !== undefined && { finVentes: p.finVentes }), ...(p.prix !== undefined && { prix: p.prix }) }).where(eq(soirees.id, id));
    });
  }
  async publier(ctx: Contexte, e: string, id: string): Promise<{ jeton: string }> {
    return dans(this.base, ctx, e, APP, "soirees.gerer", async (tx) => {
      const s = await this.chargerDans(tx, e, id, true);
      if (s.etat !== "brouillon") throw conflit("etat-invalide", s.etat === "publiee" ? "Cette soirée est déjà publiée." : "Cette soirée est annulée.");
      await tx.update(soirees).set({ etat: "publiee" }).where(eq(soirees.id, id));
      await this.evenements.publier(tx, ctx.compteId, "soirees", "soirees.soiree.publiee", { etablissementId: e, donnees: { soireeId: id } });
      return { jeton: s.jeton };
    });
  }
  /** Les places d'un billet à payer sont retenues un quart d'heure. Passé ce délai, elles reviennent à la vente. */
  private async libererRetenues(tx: Tx, soireeId: string, maintenant = new Date()): Promise<void> {
    const rs = await tx.update(billets).set({ etat: "expire" }).where(and(eq(billets.soireeId, soireeId), eq(billets.etat, "a-payer"), sql`${billets.retenuJusquAu} < ${maintenant.toISOString()}::timestamptz`)).returning({ places: billets.places });
    const n = rs.reduce((a, r) => a + r.places, 0);
    if (n > 0) await tx.execute(sql`UPDATE soir_soirees SET places_vendues = places_vendues - ${n} WHERE id = ${soireeId}::uuid`);
  }
  async liste(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "soirees.voir", async (tx) => {
      const ids = (await tx.select({ id: soirees.id }).from(soirees).where(eq(soirees.etablissementId, e))).map((x) => x.id);
      for (const id of ids) await this.libererRetenues(tx, id);
      const ss = await tx.select().from(soirees).where(eq(soirees.etablissementId, e)).orderBy(desc(soirees.debut));
      return ss.map((s) => ({ id: s.id, titre: s.titre, debut: s.debut, prix: s.prix, places: s.places, placesVendues: s.placesVendues, placesRestantes: s.places - s.placesVendues, finVentes: s.finVentes, etat: s.etat, jeton: s.jeton, adresse: `${this.urlPublic}/soirees/${s.jeton}` }));
    });
  }
  /** La liste des participants : qui vient, combien, avec quelles options, et ce qui reste à valider à l'entrée (fonction A18-F4). */
  async participants(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APP, "soirees.voir", async (tx) => {
      await this.libererRetenues(tx, id);
      const s = await this.chargerDans(tx, e, id);
      const bs = await tx.select().from(billets).where(and(eq(billets.soireeId, id), inArray(billets.etat, ["paye", "arrive"]))).orderBy(billets.nom);
      const options = new Map<string, number>();
      for (const b of bs) for (const c of b.choix) options.set(c.nom, (options.get(c.nom) ?? 0) + c.quantite);
      return { soiree: { id: s.id, titre: s.titre, debut: s.debut, places: s.places, placesVendues: s.placesVendues }, attendus: bs.filter((b) => b.etat === "paye").reduce((a, b) => a + b.places, 0), arrives: bs.filter((b) => b.etat === "arrive").reduce((a, b) => a + b.places, 0),
        options: [...options].map(([nom, quantite]) => ({ nom, quantite })),
        participants: bs.map((b) => ({ billetId: b.id, nom: b.nom, places: b.places, choix: b.choix, etat: b.etat, code: b.code, email: b.email, telephone: b.telephone, montant: b.montant, arriveLe: b.arriveLe })),
        aRembourser: (await tx.select().from(billets).where(and(eq(billets.soireeId, id), sql`${billets.rembourse} > 0`))).map((b) => ({ billetId: b.id, nom: b.nom, email: b.email, montant: b.rembourse })) };
    });
  }

  // ---------- À l'entrée : valider le billet une seule fois (A18-F7)
  /** Valide un billet à l'arrivée. L'instruction ne réussit que pour un billet payé pas encore validé : deux validations en même temps, une seule passe. */
  async valider(ctx: Contexte, e: string, code: string) {
    return dans(this.base, ctx, e, APP, "soirees.valider", async (tx) => {
      const c = normaliserCodeBillet(code);
      const [b] = await tx.update(billets).set({ etat: "arrive", arriveLe: new Date() }).where(and(eq(billets.etablissementId, e), eq(billets.code, c), eq(billets.etat, "paye"))).returning();
      if (!b) {
        const [x] = await tx.select().from(billets).where(and(eq(billets.etablissementId, e), eq(billets.code, c)));
        if (!x) throw introuvable("Ce billet");
        if (x.etat === "arrive") throw conflit("deja-valide", `Ce billet a déjà été validé${x.arriveLe ? ` à ${new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: (await etablissement(tx, e)).fuseau }).format(x.arriveLe)}` : ""}. Vérifiez qui se présente.`, { arriveLe: x.arriveLe });
        if (x.etat === "a-payer") throw conflit("billet-non-paye", "Ce billet n'est pas payé : la place n'est pas confirmée.");
        throw conflit("billet-annule", "Ce billet est annulé. Il ne donne plus accès à la soirée.");
      }
      const s = await this.chargerDans(tx, e, b.soireeId);
      await this.evenements.publier(tx, ctx.compteId, "soirees", "soirees.billet.valide", { etablissementId: e, donnees: { billetId: b.id, soireeId: s.id, places: b.places } });
      return { billetId: b.id, nom: b.nom, places: b.places, choix: b.choix, soiree: s.titre };
    });
  }

  // ---------- Annuler ou reporter une soirée, rembourser un billet (A18-F8)
  /** Libère les places d'un billet qui n'est plus valable. */
  private async rendre(tx: Tx, b: Pick<Billet, "soireeId" | "places">): Promise<void> {
    await tx.execute(sql`UPDATE soir_soirees SET places_vendues = places_vendues - ${b.places} WHERE id = ${b.soireeId}::uuid`);
  }
  /**
   * Annule la soirée : tous les billets payés sont à rembourser en totalité, les places retenues sont rendues, chaque participant est prévenu.
   * Le remboursement lui-même se fait chez le prestataire, que Feedy ne sait pas encore commander : les montants figurent dans « à rembourser ».
   */
  async annuler(ctx: Contexte, e: string, id: string, raison: string) {
    if (!raison.trim()) throw invalide("raison-manquante", "Indiquez pourquoi la soirée est annulée : les participants la liront.");
    return dans(this.base, ctx, e, APP, "soirees.gerer", async (tx) => {
      const s = await this.chargerDans(tx, e, id, true);
      if (s.etat === "annulee") throw conflit("soiree-annulee", "Cette soirée est déjà annulée.");
      const etab = await etablissement(tx, e);
      await tx.update(soirees).set({ etat: "annulee", raisonAnnulation: raison.trim() }).where(eq(soirees.id, id));
      const bs = await tx.select().from(billets).where(and(eq(billets.soireeId, id), inArray(billets.etat, ["a-payer", "paye"]))).for("update");
      let rembourses = 0;
      for (const b of bs) {
        const rendu = b.etat === "paye" ? b.montant : 0;
        await tx.update(billets).set({ etat: "annule", annuleLe: new Date(), rembourse: rendu }).where(eq(billets.id, b.id));
        await this.rendre(tx, b);
        rembourses += rendu;
        if (rendu > 0 && b.email) await this.ecrire(tx, ctx.compteId, etab.nom, b.email, `La soirée « ${s.titre} » est annulée`,
          `Bonjour ${b.nom.split(/\s+/)[0]},\n\nNous sommes au regret de vous dire que la soirée « ${s.titre} » du ${this.quand(s.debut, etab.fuseau)} est annulée : ${raison.trim()}\n\nVous êtes remboursé des ${ecrireMontant(rendu)} que vous avez payés. Le restaurant s'en occupe ; si vous avez une question, répondez à ce message ou appelez-nous.\n\n${etab.nom}`);
      }
      await noter(tx, ctx, "soiree.annulee", { etablissementId: e, cible: s.titre, donnees: { raison: raison.trim(), billets: bs.length, rembourses } });
      await this.evenements.publier(tx, ctx.compteId, "soirees", "soirees.soiree.annulee", { etablissementId: e, donnees: { soireeId: id, billets: bs.length, rembourses } });
      return { billets: bs.length, aRembourser: rembourses };
    });
  }
  /** Reporte la soirée à une autre date : les billets restent valables, les participants sont prévenus et peuvent demander à être remboursés (rembourserBillet). */
  async reporter(ctx: Contexte, e: string, id: string, nouvelleDate: Date) {
    if (!(nouvelleDate instanceof Date) || Number.isNaN(nouvelleDate.getTime()) || nouvelleDate.getTime() <= Date.now()) throw invalide("date-passee", "Choisissez une nouvelle date à venir.", { champ: "debut" });
    return dans(this.base, ctx, e, APP, "soirees.gerer", async (tx) => {
      const s = await this.chargerDans(tx, e, id, true);
      if (s.etat === "annulee") throw conflit("soiree-annulee", "Cette soirée est annulée.");
      const etab = await etablissement(tx, e);
      await tx.update(soirees).set({ debut: nouvelleDate, finVentes: s.finVentes.getTime() > nouvelleDate.getTime() ? nouvelleDate : s.finVentes,
        limiteAnnulation: s.limiteAnnulation && s.limiteAnnulation.getTime() > nouvelleDate.getTime() ? nouvelleDate : s.limiteAnnulation }).where(eq(soirees.id, id));
      const bs = await tx.select().from(billets).where(and(eq(billets.soireeId, id), eq(billets.etat, "paye")));
      for (const b of bs) if (b.email) await this.ecrire(tx, ctx.compteId, etab.nom, b.email, `La soirée « ${s.titre} » est reportée`,
        `Bonjour ${b.nom.split(/\s+/)[0]},\n\nLa soirée « ${s.titre} » est reportée au ${this.quand(nouvelleDate, etab.fuseau)}. Votre billet reste valable, avec le même code : ${b.code}.\n\nSi cette date ne vous convient pas, répondez à ce message ou appelez-nous : nous vous rembourserons.\n\n${etab.nom}`);
      await noter(tx, ctx, "soiree.reportee", { etablissementId: e, cible: s.titre, donnees: { avant: s.debut.toISOString(), apres: nouvelleDate.toISOString() } });
      await this.evenements.publier(tx, ctx.compteId, "soirees", "soirees.soiree.reportee", { etablissementId: e, donnees: { soireeId: id, billets: bs.length } });
      return { prevenus: bs.filter((b) => b.email).length };
    });
  }
  /** Rembourse un billet en totalité (geste du restaurant, par exemple après un report). Les places sont rendues. Un billet déjà validé à l'entrée ne se rembourse pas ici. */
  async rembourserBillet(ctx: Contexte, e: string, billetId: string, raison: string) {
    if (!raison.trim()) throw invalide("raison-manquante", "Indiquez la raison du remboursement.");
    return dans(this.base, ctx, e, APP, "soirees.gerer", async (tx) => {
      const [b] = await tx.select().from(billets).where(and(eq(billets.id, billetId), eq(billets.etablissementId, e))).for("update");
      if (!b) throw introuvable("Ce billet");
      if (b.etat !== "paye") throw conflit("billet-non-remboursable", b.etat === "arrive" ? "Ce billet a déjà servi à l'entrée." : "Ce billet n'est pas payé, ou déjà annulé.");
      await tx.update(billets).set({ etat: "annule", annuleLe: new Date(), rembourse: b.montant }).where(eq(billets.id, billetId));
      await this.rendre(tx, b);
      await noter(tx, ctx, "soiree.billet-rembourse", { etablissementId: e, cible: b.code, donnees: { montant: b.montant, raison: raison.trim() } });
      return { aRembourser: b.montant };
    });
  }

  // ---------- Côté client : la page de la soirée, sans compte (A18-F5)
  private async parSoiree<T>(jeton: string, fn: (tx: Tx, o: { compteId: string; etablissementId: string; soireeId: string }) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, soiree_id FROM soiree_du_jeton(${jeton})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; soiree_id: string } | undefined;
    if (!x) throw introuvable("Cette soirée");
    return this.base.pourCompte(x.compte_id, async (tx) => { await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom); return fn(tx, { compteId: x.compte_id, etablissementId: x.etablissement_id, soireeId: x.soiree_id }); });
  }
  private async parBillet<T>(jeton: string, fn: (tx: Tx, o: { compteId: string; etablissementId: string; billetId: string }) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, billet_id FROM soiree_billet_du_lien(${empreinte(jeton)})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; billet_id: string } | undefined;
    if (!x) throw introuvable("Ce billet");
    return this.base.pourCompte(x.compte_id, async (tx) => { await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom); return fn(tx, { compteId: x.compte_id, etablissementId: x.etablissement_id, billetId: x.billet_id }); });
  }
  private quand(d: Date, fuseau: string): string { return new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(d).replace(",", " à"); }
  private regleDite(s: Pick<Soiree, "regle" | "limiteAnnulation">, fuseau: string): string {
    return s.regle === "remboursable" && s.limiteAnnulation ? `Vous pouvez annuler et être remboursé jusqu'au ${new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, dateStyle: "long" }).format(s.limiteAnnulation)}. Après cette date, les places ne sont plus remboursées.` : "Les places ne sont pas remboursables.";
  }
  private async ecrire(tx: Tx, compteId: string, expediteur: string, destinataire: string, sujet: string, corps: string) {
    await this.messagerie.ecrire(tx, { canal: "email", destinataire, expediteur, modele: "soiree", compteId, sujet, corps });
  }
  /** Ce que le client voit : la soirée, son prix, ce qu'il reste de places, si la vente est ouverte, la règle d'annulation annoncée. */
  async page(jeton: string) {
    return this.parSoiree(jeton, async (tx, o) => {
      await this.libererRetenues(tx, o.soireeId);
      const s = await this.chargerDans(tx, o.etablissementId, o.soireeId), etab = await etablissement(tx, o.etablissementId), fermee = venteFermee(s, new Date());
      const restantes = Math.max(0, s.places - s.placesVendues);
      return { restaurant: { nom: etab.nom, teinte: etab.teinteClients, logo: etab.logo }, titre: s.titre, description: s.description, debut: s.debut, menu: s.menu, prix: s.prix, options: s.options, placesRestantes: restantes, complet: restantes === 0,
        venteOuverte: !fermee && restantes > 0, raisonFermeture: fermee ? fermee.message : restantes === 0 ? "Cette soirée est complète." : null, finVentes: s.finVentes, regle: s.regle, limiteAnnulation: s.limiteAnnulation, regleAnnoncee: this.regleDite(s, etab.fuseau), placesMaxParBillet: PLACES_MAX_PAR_BILLET };
    });
  }
  private async creerBillet(tx: Tx, o: { compteId: string; etablissementId: string; soireeId: string }, v: Omit<typeof billets.$inferInsert, "code" | "empreinte" | "compteId" | "etablissementId" | "soireeId">) {
    for (let i = 0; i < 5; i++) {
      const j = nouveauJeton();
      const [b] = await tx.insert(billets).values({ ...v, compteId: o.compteId, etablissementId: o.etablissementId, soireeId: o.soireeId, code: codeBillet(randomBytes(8)), empreinte: j.empreinte }).onConflictDoNothing().returning();
      if (b) return { billet: b, jeton: j.jeton };
    }
    throw new Error("Impossible de créer un code de billet unique.");
  }
  /**
   * Le client demande des places. Les places sont retenues une seule fois, par une instruction qui ne réussit que s'il en reste : la dernière place ne peut pas être vendue deux fois (critère A18-C1).
   * Cette instruction vient en dernier dans la transaction, pour que le verrou sur la soirée soit tenu le moins longtemps possible. Le paiement se termine chez le prestataire ; le billet porte son code une fois payé.
   */
  async reserver(jeton: string, r: Reservation) {
    const nom = r.nom.trim().slice(0, 120);
    if (!nom) throw invalide("nom-manquant", "Indiquez votre nom.", { champ: "nom" });
    if (!Number.isInteger(r.places) || r.places < 1 || r.places > PLACES_MAX_PAR_BILLET) throw invalide("places-invalides", `Choisissez de 1 à ${PLACES_MAX_PAR_BILLET} places. Pour un groupe plus grand, appelez le restaurant.`, { champ: "places" });
    if (!r.email?.trim()) throw invalide("email-manquant", "Indiquez votre adresse e-mail : le billet vous y sera envoyé.", { champ: "email" });
    return this.parSoiree(jeton, async (tx, o) => {
      const maintenant = new Date();
      let s = await this.chargerDans(tx, o.etablissementId, o.soireeId);
      const fermee = venteFermee(s, maintenant);
      if (fermee) throw conflit(fermee.code, fermee.message);
      const etab = await etablissement(tx, o.etablissementId), { montant, choix } = prixBillet(s.prix, r.places, s.options, r.choix ?? []);
      const coord = this.clients.coordonnees({ email: r.email, telephone: r.telephone }, etab.pays);
      // le fichier Clients d'abord : son verrou se prend toujours avant celui de la soirée, pour que deux demandes ne s'attendent jamais l'une l'autre
      const fiche = await this.clients.retrouverDans(tx, { compteId: o.compteId, etablissementId: o.etablissementId, pays: etab.pays }, { nom, email: coord.email, telephone: coord.telephone });
      // un accord n'est enregistré que si le client l'a donné lui-même : cocher la case, jamais par défaut
      if (fiche && r.accords?.email && coord.email) await this.clients.consentirDans(tx, o.compteId, fiche.id, "email", true, "soiree");
      if (fiche && r.accords?.sms && coord.telephone) await this.clients.consentirDans(tx, o.compteId, fiche.id, "sms", true, "soiree");
      await this.libererRetenues(tx, o.soireeId, maintenant);
      s = await this.chargerDans(tx, o.etablissementId, o.soireeId);
      if (s.places - s.placesVendues < r.places) throw this.complet(s.places - s.placesVendues);
      const paiement = montant > 0 ? await this.prestataire.creer({ montant, monnaie: etab.monnaie, description: `${etab.nom}, ${s.titre}` }) : null;
      const { billet, jeton: jetonBillet } = await this.creerBillet(tx, o, { ficheId: fiche?.id ?? null, nom, email: coord.email, telephone: coord.telephone, places: r.places, choix, montant,
        etat: paiement ? "a-payer" : "paye", referencePaiement: paiement?.reference ?? null, retenuJusquAu: paiement ? new Date(maintenant.getTime() + RETENUE_MS) : null, payeLe: paiement ? null : maintenant });
      // la réservation des places : la dernière instruction, et la base vérifie encore le total
      await this.retenir(tx, o.soireeId, r.places);
      if (!paiement) await this.billetPaye(tx, o, s, billet, jetonBillet, etab);
      return { jeton: jetonBillet, montant, places: r.places, choix, ...(paiement ? { secret: paiement.secret, prestataire: this.prestataire.nom, retenuJusquAu: billet.retenuJusquAu } : { code: billet.code }) };
    });
  }
  private complet(restantes: number) {
    return conflit("complet", restantes <= 0 ? "Cette soirée est complète." : `Il ne reste que ${restantes} place${restantes > 1 ? "s" : ""}. Choisissez-en moins, ou appelez le restaurant.`, { placesRestantes: Math.max(0, restantes) });
  }
  /** Prend des places, ou échoue. Ne dépasse jamais le nombre de places, même quand deux demandes arrivent à la même milliseconde. */
  private async retenir(tx: Tx, soireeId: string, n: number): Promise<void> {
    let r;
    try { r = await tx.execute(sql`UPDATE soir_soirees SET places_vendues = places_vendues + ${n} WHERE id = ${soireeId}::uuid AND places_vendues + ${n} <= places RETURNING places - places_vendues AS restantes`); }
    catch (err) { if (codePg(err) === "23514") throw this.complet(0); throw err; }
    if (!r.rows.length) {
      const [s] = await tx.select({ p: soirees.places, v: soirees.placesVendues }).from(soirees).where(eq(soirees.id, soireeId));
      throw this.complet((s?.p ?? 0) - (s?.v ?? 0));
    }
  }
  private async billetPaye(tx: Tx, o: { compteId: string; etablissementId: string }, s: Soiree, b: Billet, jetonBillet: string, etab: { nom: string; fuseau: string }) {
    if (b.email) await this.ecrire(tx, o.compteId, etab.nom, b.email, `Votre place pour « ${s.titre} »`,
      `Bonjour ${b.nom.split(/\s+/)[0]},\n\nVotre place est confirmée : ${b.places} place${b.places > 1 ? "s" : ""} pour « ${s.titre} », le ${this.quand(s.debut, etab.fuseau)}.\n\nVotre code : ${b.code}\nMontrez-le à votre arrivée. Il ne sert qu'une fois.\n\nVotre billet : ${this.urlPublic}/billets/${jetonBillet}\n\n${this.regleDite(s, etab.fuseau)}\n\n${etab.nom}`);
    await this.evenements.publier(tx, o.compteId, "soirees", "soirees.place.vendue", { etablissementId: o.etablissementId, donnees: { soireeId: s.id, billetId: b.id, places: b.places, montant: b.montant } });
  }
  /** En développement seulement : fait réussir ou échouer le paiement simulé d'un billet, comme le ferait le client chez le prestataire. */
  async simuler(jetonBillet: string, resultat: "reussi" | "echoue"): Promise<void> {
    const simule = this.prestataire as Prestataire & { decider?: (reference: string, resultat: "reussi" | "echoue") => void };
    if (this.prestataire.nom !== "simule" || !simule.decider) throw introuvable("Cette page");
    await this.parBillet(jetonBillet, async (tx, o) => {
      const [b] = await tx.select({ reference: billets.referencePaiement, etat: billets.etat }).from(billets).where(eq(billets.id, o.billetId));
      if (!b?.reference || (b.etat !== "a-payer" && b.etat !== "expire")) throw introuvable("Ce paiement");
      simule.decider!(b.reference, resultat);
    });
  }
  /**
   * Le client revient du prestataire : on lui demande si le paiement a réussi. Si le délai de retenue était dépassé mais que le paiement a réussi,
   * on reprend les places s'il en reste ; sinon le billet est annulé et marqué à rembourser.
   */
  async confirmer(jetonBillet: string) {
    return this.parBillet(jetonBillet, async (tx, o) => {
      const [b] = await tx.select().from(billets).where(eq(billets.id, o.billetId)).for("update");
      if (!b) throw introuvable("Ce billet");
      if (b.etat === "paye" || b.etat === "arrive") return { statut: "reussi" as const, ...this.vue(b) };
      if (b.etat === "annule") return { statut: "echoue" as const };
      const statut = await this.prestataire.statut(b.referencePaiement!);
      if (statut === "en-cours" && b.etat === "a-payer") return { statut };
      if (statut !== "reussi") {
        if (b.etat === "a-payer") { await tx.update(billets).set({ etat: "annule", annuleLe: new Date() }).where(eq(billets.id, b.id)); await this.rendre(tx, b); }
        return { statut: "echoue" as const };
      }
      const s = await this.chargerDans(tx, o.etablissementId, b.soireeId), etab = await etablissement(tx, o.etablissementId);
      if (b.etat === "expire") {
        try { await this.retenir(tx, b.soireeId, b.places); } catch (err) {
          if (err instanceof Refus && err.code === "complet") {
            await tx.update(billets).set({ etat: "annule", annuleLe: new Date(), rembourse: b.montant }).where(eq(billets.id, b.id));
            return { statut: "reussi" as const, complet: true as const, aRembourser: b.montant, message: "Votre paiement est bien arrivé, mais les places ont été vendues entre-temps. Le restaurant vous rembourse." };
          }
          throw err;
        }
      }
      const [p] = await tx.update(billets).set({ etat: "paye", payeLe: new Date(), retenuJusquAu: null }).where(eq(billets.id, b.id)).returning();
      await this.billetPaye(tx, o, s, p!, jetonBillet, etab);
      return { statut: "reussi" as const, ...this.vue(p!) };
    });
  }
  private vue(b: Billet) { return { nom: b.nom, places: b.places, choix: b.choix, montant: b.montant, etat: b.etat, code: b.etat === "paye" || b.etat === "arrive" ? b.code : null }; }
  /** Le billet du client : son code, sa soirée, la règle d'annulation. */
  async billet(jetonBillet: string) {
    return this.parBillet(jetonBillet, async (tx, o) => {
      const [b] = await tx.select().from(billets).where(eq(billets.id, o.billetId));
      const s = await this.chargerDans(tx, o.etablissementId, b!.soireeId), etab = await etablissement(tx, o.etablissementId);
      return { restaurant: etab.nom, soiree: { titre: s.titre, debut: s.debut, menu: s.menu, etat: s.etat }, ...this.vue(b!), rembourse: b!.rembourse, regleAnnoncee: this.regleDite(s, etab.fuseau) };
    });
  }
  /** Le client annule son billet. Remboursé en totalité s'il annule avant la date limite annoncée, pas remboursé après (règle annoncée sur la page et dans l'e-mail). Les places sont rendues dans tous les cas. */
  async annulerBillet(jetonBillet: string) {
    return this.parBillet(jetonBillet, async (tx, o) => {
      const [b] = await tx.select().from(billets).where(eq(billets.id, o.billetId)).for("update");
      if (!b) throw introuvable("Ce billet");
      if (b.etat === "arrive") throw conflit("billet-utilise", "Ce billet a déjà servi à l'entrée.");
      if (b.etat === "annule" || b.etat === "expire") throw conflit("deja-annule", "Ce billet est déjà annulé.");
      const s = await this.chargerDans(tx, o.etablissementId, b.soireeId), etab = await etablissement(tx, o.etablissementId), maintenant = new Date();
      if (maintenant >= s.debut) throw conflit("soiree-passee", "La soirée a commencé : le billet ne peut plus être annulé.");
      const rendu = b.etat === "paye" ? montantRembourse(s, b.montant, maintenant) : 0;
      await tx.update(billets).set({ etat: "annule", annuleLe: maintenant, rembourse: rendu }).where(eq(billets.id, b.id));
      await this.rendre(tx, b);
      if (b.email) await this.ecrire(tx, o.compteId, etab.nom, b.email, `Votre billet pour « ${s.titre} » est annulé`,
        `Bonjour ${b.nom.split(/\s+/)[0]},\n\nVotre billet pour « ${s.titre} » est annulé.\n\n${rendu > 0 ? `Vous êtes remboursé des ${ecrireMontant(rendu)} que vous avez payés.` : b.etat === "paye" ? "Selon la règle annoncée à la réservation, ce billet n'est pas remboursé." : "Aucun paiement n'a été pris."}\n\n${etab.nom}`);
      return { rembourse: rendu, regleAnnoncee: this.regleDite(s, etab.fuseau) };
    });
  }
}
