/**
 * Événements (A35) : les groupes, les privatisations et le traiteur. Une demande, un devis fait de plats de la carte et de lignes libres,
 * envoyé et accepté en ligne par un lien, un acompte (modèle seulement), et la liste de ce qu'il reste à faire avant le jour J.
 * Les règles sont dans evenements.calcul.ts.
 */
import { ecrireMontant, ecrireTaux, type FamilleTva, tauxTva } from "@feedy/core";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { empreinte, nouveauJeton } from "../../socle/securite.js";
import type { FichierClients } from "../accueil/clients.js";
import { normaliserEmail } from "../accueil/contacts.js";
import { enPublic } from "../accueil/outils.js";
import { plats } from "../carte/schema.js";
import { dans, etablissement } from "../salle/outils.js";
import { acompteDe, calculerDevis, lireLignes, type LigneDevis, resteAFaire, tachesDeBase } from "./evenements.calcul.js";
import { acomptes, devis, evenementsPrives, evtReglages, type SorteEvenement, taches } from "./schema.js";

const APP = { cle: "evenements", nom: "Les Événements" };
type Evt = typeof evenementsPrives.$inferSelect;
type Devis = typeof devis.$inferSelect;
const SORTES: SorteEvenement[] = ["groupe", "privatisation", "traiteur"];
const JOUR = 86_400_000;
const aujourdhui = (fuseau: string, maintenant = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).format(maintenant);

export interface DemandeSaisie { sorte: SorteEvenement; nom: string; email?: string | null; telephone?: string | null; date: string; heure?: string | null; convives: number; lieu?: string | null; message?: string | null }
/** Une ligne de devis : un plat de la carte (le prix et la TVA viennent de la carte, sauf prix négocié), ou une ligne libre. */
export type LigneSaisie = { platId: string; quantite: number; prixUnitaire?: number } | { libelle: string; quantite: number; prixUnitaire: number; taux: number };
export interface ReglagesEvenements { acomptePourcent: number; validiteDevisJours: number; conditions: string }

export class EvenementsPrives {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly clients: FichierClients, private readonly urlPublic: string) {}

  // ---------- Les réglages : acompte, validité du devis, conditions d'acompte et d'annulation
  private async reglagesDe(tx: Tx, e: string): Promise<ReglagesEvenements> {
    const [r] = await tx.select().from(evtReglages).where(eq(evtReglages.etablissementId, e));
    return r ? { acomptePourcent: r.acomptePourcent, validiteDevisJours: r.validiteDevisJours, conditions: r.conditions } : { acomptePourcent: 30, validiteDevisJours: 14, conditions: "" };
  }
  async reglages(ctx: Contexte, e: string): Promise<ReglagesEvenements> { return dans(this.base, ctx, e, APP, "evenements.voir", (tx) => this.reglagesDe(tx, e)); }
  async regler(ctx: Contexte, e: string, p: Partial<ReglagesEvenements>): Promise<void> {
    if (p.acomptePourcent !== undefined && !(Number.isInteger(p.acomptePourcent) && p.acomptePourcent >= 0 && p.acomptePourcent <= 100)) throw invalide("acompte-invalide", "L'acompte est un pourcentage de 0 à 100.", { champ: "acomptePourcent" });
    if (p.validiteDevisJours !== undefined && !(Number.isInteger(p.validiteDevisJours) && p.validiteDevisJours >= 1 && p.validiteDevisJours <= 120)) throw invalide("validite-invalide", "Un devis reste valable de 1 à 120 jours.", { champ: "validiteDevisJours" });
    await dans(this.base, ctx, e, APP, "evenements.gerer", async (tx) => {
      const x = { ...(await this.reglagesDe(tx, e)), ...(p.acomptePourcent !== undefined && { acomptePourcent: p.acomptePourcent }), ...(p.validiteDevisJours !== undefined && { validiteDevisJours: p.validiteDevisJours }), ...(p.conditions !== undefined && { conditions: p.conditions.trim().slice(0, 4000) }) };
      await tx.insert(evtReglages).values({ compteId: ctx.compteId, etablissementId: e, ...x }).onConflictDoUpdate({ target: evtReglages.etablissementId, set: x });
    });
  }

  // ---------- La demande (A35-F1, F5)
  private async demandeDans(tx: Tx, l: { compteId: string; etablissementId: string }, d: DemandeSaisie, origine: "equipe" | "en-ligne", par: string | null): Promise<string> {
    const etab = await etablissement(tx, l.etablissementId), nom = d.nom.trim().slice(0, 120);
    if (!SORTES.includes(d.sorte)) throw invalide("sorte-invalide", "Choisissez : groupe, privatisation ou traiteur.", { champ: "sorte" });
    if (!nom) throw invalide("nom-manquant", "Indiquez votre nom.", { champ: "nom" });
    if (!d.email?.trim() && !d.telephone?.trim()) throw invalide("coordonnees-manquantes", "Indiquez une adresse e-mail ou un téléphone pour qu'on puisse vous répondre.", { champ: "email" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || Number.isNaN(Date.parse(`${d.date}T00:00:00Z`))) throw invalide("date-invalide", "Indiquez la date de l'événement.", { champ: "date" });
    if (d.date < aujourdhui(etab.fuseau)) throw invalide("date-passee", "Cette date est déjà passée. Choisissez une date à venir.", { champ: "date" });
    if (!Number.isInteger(d.convives) || d.convives < 1 || d.convives > 5000) throw invalide("convives-invalides", "Indiquez le nombre de personnes.", { champ: "convives" });
    const coord = this.clients.coordonnees({ email: d.email, telephone: d.telephone }, etab.pays);
    const fiche = await this.clients.retrouverDans(tx, { compteId: l.compteId, etablissementId: l.etablissementId, pays: etab.pays }, { nom, email: coord.email, telephone: coord.telephone });
    const [x] = await tx.insert(evenementsPrives).values({ compteId: l.compteId, etablissementId: l.etablissementId, sorte: d.sorte, ficheId: fiche?.id ?? null, nom, email: coord.email, telephone: coord.telephone,
      dateEvenement: d.date, heure: d.heure?.trim().slice(0, 20) || null, convives: d.convives, lieu: d.lieu?.trim().slice(0, 300) || null, message: d.message?.trim().slice(0, 3000) || null, origine, par }).returning({ id: evenementsPrives.id });
    await this.evenements.publier(tx, l.compteId, "evenements", "evenements.demande.recue", { etablissementId: l.etablissementId, donnees: { evenementId: x!.id, sorte: d.sorte, date: d.date, convives: d.convives } });
    if (coord.email) await this.ecrire(tx, l.compteId, etab.nom, coord.email, `Votre demande à ${etab.nom}`,
      `Bonjour ${nom.split(/\s+/)[0]},\n\nNous avons bien reçu votre demande du ${d.date.split("-").reverse().join("/")} pour ${d.convives} personne${d.convives > 1 ? "s" : ""}. Nous revenons vers vous avec un devis.\n\n${etab.nom}`);
    return x!.id;
  }
  /** Le formulaire du site : pas de compte, l'identifiant public du restaurant suffit. */
  async demander(jetonPublic: string, d: DemandeSaisie): Promise<{ recu: true }> {
    return enPublic(this.base, jetonPublic, APP, async (tx, l) => { await this.demandeDans(tx, l, d, "en-ligne", null); return { recu: true as const }; });
  }
  /** Saisir une demande reçue par téléphone ou en personne. */
  async creer(ctx: Contexte, e: string, d: DemandeSaisie): Promise<string> {
    return dans(this.base, ctx, e, APP, "evenements.gerer", (tx) => this.demandeDans(tx, { compteId: ctx.compteId, etablissementId: e }, d, "equipe", ctx.membreId));
  }
  private async ecrire(tx: Tx, compteId: string, expediteur: string, destinataire: string, sujet: string, corps: string) {
    await this.messagerie.ecrire(tx, { canal: "email", destinataire, expediteur, modele: "evenement", compteId, sujet, corps });
  }
  /** Un événement confirmé dont la date est passée devient « passé ». */
  private async passer(tx: Tx, e: string, fuseau: string): Promise<void> {
    await tx.update(evenementsPrives).set({ etat: "passe" }).where(and(eq(evenementsPrives.etablissementId, e), eq(evenementsPrives.etat, "confirme"), sql`${evenementsPrives.dateEvenement} < ${aujourdhui(fuseau)}::date`));
  }
  private async charger(tx: Tx, e: string, id: string, verrou = false): Promise<Evt> {
    const q = tx.select().from(evenementsPrives).where(and(eq(evenementsPrives.id, id), eq(evenementsPrives.etablissementId, e)));
    const [x] = verrou ? await q.for("update") : await q;
    if (!x) throw introuvable("Cet événement");
    return x;
  }
  async liste(ctx: Contexte, e: string, o: { etat?: Evt["etat"] } = {}) {
    return dans(this.base, ctx, e, APP, "evenements.voir", async (tx) => {
      await this.passer(tx, e, (await etablissement(tx, e)).fuseau);
      const xs = await tx.select().from(evenementsPrives).where(and(eq(evenementsPrives.etablissementId, e), o.etat ? eq(evenementsPrives.etat, o.etat) : undefined)).orderBy(evenementsPrives.dateEvenement);
      return xs.map((x) => ({ id: x.id, sorte: x.sorte, etat: x.etat, nom: x.nom, date: x.dateEvenement, heure: x.heure, convives: x.convives, origine: x.origine }));
    });
  }
  /** Un événement : la demande, les versions du devis, l'acompte, et ce qu'il reste à faire (fonctions A35-F4, F9). */
  async detail(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APP, "evenements.voir", async (tx) => {
      await this.passer(tx, e, (await etablissement(tx, e)).fuseau);
      const x = await this.charger(tx, e, id);
      const ds = await tx.select().from(devis).where(eq(devis.evenementId, id)).orderBy(desc(devis.version));
      const [a] = await tx.select().from(acomptes).where(eq(acomptes.evenementId, id)).orderBy(desc(acomptes.creeLe)).limit(1);
      const ts = await tx.select().from(taches).where(eq(taches.evenementId, id)).orderBy(taches.echeance, taches.creeLe);
      const courant = ds.find((d) => d.etat !== "remplace") ?? null;
      return { id: x.id, sorte: x.sorte, etat: x.etat, nom: x.nom, email: x.email, telephone: x.telephone, date: x.dateEvenement, heure: x.heure, convives: x.convives, lieu: x.lieu, message: x.message, origine: x.origine, raisonAnnulation: x.raisonAnnulation,
        devis: ds.map((d) => ({ id: d.id, version: d.version, etat: d.etat, totalTtc: d.totalTtc, totalHt: d.totalHt, tva: d.tva, lignes: d.lignes, acomptePourcent: d.acomptePourcent, conditions: d.conditions, valableJusquAu: d.valableJusquAu, envoyeLe: d.envoyeLe, accepteLe: d.accepteLe, acceptePar: d.acceptePar })),
        acompte: a ? { id: a.id, montant: a.montant, etat: a.etat, moyen: a.moyen, recuLe: a.recuLe } : null,
        resteAFaire: resteAFaire({ etat: x.etat, dateEvenement: x.dateEvenement, sorte: x.sorte, devis: courant ? { etat: courant.etat } : null, acompte: a ? { etat: a.etat, montant: a.montant } : null }, ts.map((t) => ({ id: t.id, libelle: t.libelle, echeance: t.echeance, fait: !!t.faitLe }))) };
    });
  }

  // ---------- Le devis (A35-F1, F6)
  /** Les lignes saisies deviennent des lignes de devis : un plat de la carte apporte son nom, son prix et son taux de TVA (livraison pour le traiteur, sur place sinon). */
  private async lignesDe(tx: Tx, e: string, sorte: SorteEvenement, saisies: LigneSaisie[]): Promise<LigneDevis[]> {
    const etab = await etablissement(tx, e);
    const ids = saisies.flatMap((l) => ("platId" in l ? [l.platId] : []));
    const ps = ids.length ? await tx.select().from(plats).where(and(inArray(plats.id, ids), eq(plats.etablissementId, e), isNull(plats.supprimeLe))) : [];
    return lireLignes(saisies.map((l) => {
      if (!("platId" in l)) return l;
      const p = ps.find((x) => x.id === l.platId);
      if (!p) throw introuvable("Ce plat de la carte");
      const prix = sorte === "traiteur" ? (p.prixLivraison ?? p.prixSurPlace) : p.prixSurPlace;
      return { libelle: p.nom, quantite: l.quantite, prixUnitaire: l.prixUnitaire ?? prix, taux: tauxTva(etab.pays, p.familleTva as FamilleTva, sorte === "traiteur" ? "livraison" : "sur-place"), platId: p.id };
    }));
  }
  /**
   * Fait une nouvelle version du devis, avec l'acompte et les conditions du restaurant. Les versions précédentes sont remplacées : le lien d'une ancienne version cesse de marcher.
   * Un devis accepté ne se refait pas ; on annule l'événement ou on en crée un autre.
   */
  async faireDevis(ctx: Contexte, e: string, evenementId: string, saisies: LigneSaisie[]) {
    return dans(this.base, ctx, e, APP, "evenements.gerer", async (tx) => {
      const x = await this.charger(tx, e, evenementId, true);
      if (x.etat !== "demande" && x.etat !== "devis-envoye") throw conflit("etat-invalide", x.etat === "accepte" || x.etat === "confirme" ? "Ce devis est accepté : il ne change plus. Annulez l'événement pour en refaire un." : "Cet événement est passé ou annulé.");
      const lignes = await this.lignesDe(tx, e, x.sorte, saisies), t = calculerDevis(lignes), r = await this.reglagesDe(tx, e);
      const version = Number(((await tx.execute(sql`SELECT coalesce(max(version), 0) + 1 AS v FROM evt_devis WHERE evenement_id = ${evenementId}::uuid`)).rows[0] as { v: number }).v);
      await tx.update(devis).set({ etat: "remplace" }).where(and(eq(devis.evenementId, evenementId), inArray(devis.etat, ["brouillon", "envoye"])));
      const [d] = await tx.insert(devis).values({ compteId: ctx.compteId, etablissementId: e, evenementId, version, lignes, tva: t.tva, totalTtc: t.totalTtc, totalHt: t.totalHt, acomptePourcent: r.acomptePourcent, conditions: r.conditions, par: ctx.membreId }).returning({ id: devis.id });
      if (x.etat === "devis-envoye") await tx.update(evenementsPrives).set({ etat: "demande" }).where(eq(evenementsPrives.id, evenementId));
      return { id: d!.id, version, totalTtc: t.totalTtc, totalHt: t.totalHt, tva: t.tva, acompte: acompteDe(t.totalTtc, r.acomptePourcent) };
    });
  }
  private texteDevis(x: Evt, d: Devis, restaurant: string, lien: string, fuseau: string): string {
    const lignes = d.lignes.map((l) => `${l.quantite} x ${l.libelle} : ${ecrireMontant(l.prixUnitaire * l.quantite)}`);
    const tva = d.tva.map((t) => `TVA ${ecrireTaux(t.taux)} : ${ecrireMontant(t.ht)} hors taxes, ${ecrireMontant(t.tva)} de TVA`);
    const acompte = acompteDe(d.totalTtc, d.acomptePourcent);
    return [`Bonjour ${x.nom.split(/\s+/)[0]},`, "", `Voici notre devis pour votre ${x.sorte === "privatisation" ? "privatisation" : x.sorte === "traiteur" ? "commande traiteur" : "repas de groupe"} du ${x.dateEvenement.split("-").reverse().join("/")}, pour ${x.convives} personne${x.convives > 1 ? "s" : ""}.`, "",
      ...lignes, "", ...tva, `Total hors taxes : ${ecrireMontant(d.totalHt)}`, `Total toutes taxes comprises : ${ecrireMontant(d.totalTtc)}`,
      ...(acompte > 0 ? ["", `Un acompte de ${ecrireMontant(acompte)} (${d.acomptePourcent} %) est demandé pour confirmer.`] : []), ...(d.conditions ? ["", d.conditions] : []), "",
      `Ce devis est valable jusqu'au ${d.valableJusquAu ? new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, dateStyle: "long" }).format(d.valableJusquAu) : "-"}. Pour le lire et l'accepter en ligne :`, lien, "", restaurant].join("\n");
  }
  /** Envoie le devis au client par e-mail, avec un lien pour l'accepter. Renvoyer un devis déjà envoyé donne un nouveau lien et repart pour la durée de validité. */
  async envoyerDevis(ctx: Contexte, e: string, devisId: string, email?: string | null) {
    return dans(this.base, ctx, e, APP, "evenements.gerer", async (tx) => {
      const [d0] = await tx.select().from(devis).where(and(eq(devis.id, devisId), eq(devis.etablissementId, e)));
      if (!d0) throw introuvable("Ce devis");
      const x = await this.charger(tx, e, d0.evenementId, true);
      const [d] = await tx.select().from(devis).where(eq(devis.id, devisId)).for("update");
      if (d!.etat !== "brouillon" && d!.etat !== "envoye") throw conflit("etat-invalide", d!.etat === "remplace" ? "Ce devis a été remplacé par une version plus récente." : "Ce devis a déjà reçu une réponse.");
      if (x.etat !== "demande" && x.etat !== "devis-envoye") throw conflit("etat-invalide", "Cet événement n'attend plus de devis.");
      const adresse = normaliserEmail(email ?? x.email);
      if (!adresse) throw invalide("email-manquant", "Indiquez l'adresse e-mail du client pour lui envoyer le devis.", { champ: "email" });
      const etab = await etablissement(tx, e), r = await this.reglagesDe(tx, e), j = nouveauJeton();
      const [m] = await tx.update(devis).set({ etat: "envoye", empreinte: j.empreinte, envoyeLe: new Date(), valableJusquAu: new Date(Date.now() + r.validiteDevisJours * JOUR) }).where(eq(devis.id, devisId)).returning();
      await tx.update(evenementsPrives).set({ etat: "devis-envoye" }).where(eq(evenementsPrives.id, x.id));
      await this.ecrire(tx, ctx.compteId, etab.nom, adresse, `Votre devis, ${etab.nom}`, this.texteDevis(x, m!, etab.nom, `${this.urlPublic}/devis/${j.jeton}`, etab.fuseau));
      await noter(tx, ctx, "evenement.devis-envoye", { etablissementId: e, cible: x.nom, donnees: { devisId, total: m!.totalTtc } });
      await this.evenements.publier(tx, ctx.compteId, "evenements", "evenements.devis.envoye", { etablissementId: e, donnees: { evenementId: x.id, devisId, total: m!.totalTtc } });
      return { email: adresse, valableJusquAu: m!.valableJusquAu! };
    });
  }

  // ---------- Côté client : lire, accepter ou refuser le devis par son lien (A35-F6)
  private async parLien<T>(jeton: string, fn: (tx: Tx, o: { compteId: string; etablissementId: string; devisId: string }) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, devis_id FROM devis_du_lien(${empreinte(jeton)})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; devis_id: string } | undefined;
    if (!x) throw introuvable("Ce devis");
    return this.base.pourCompte(x.compte_id, async (tx) => { await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom); return fn(tx, { compteId: x.compte_id, etablissementId: x.etablissement_id, devisId: x.devis_id }); });
  }
  async devisParLien(jeton: string) {
    return this.parLien(jeton, async (tx, o) => {
      const [d] = await tx.select().from(devis).where(eq(devis.id, o.devisId));
      if (d!.etat === "remplace") throw conflit("devis-remplace", "Ce devis a été remplacé par une nouvelle version. Utilisez le lien du dernier e-mail reçu, ou appelez le restaurant.");
      const x = await this.charger(tx, o.etablissementId, d!.evenementId), etab = await etablissement(tx, o.etablissementId);
      return { restaurant: { nom: etab.nom, teinte: etab.teinteClients, logo: etab.logo }, evenement: { sorte: x.sorte, date: x.dateEvenement, heure: x.heure, convives: x.convives }, lignes: d!.lignes.map(({ libelle, quantite, prixUnitaire, taux }) => ({ libelle, quantite, prixUnitaire, taux })), tva: d!.tva, totalHt: d!.totalHt, totalTtc: d!.totalTtc,
        acompte: acompteDe(d!.totalTtc, d!.acomptePourcent), conditions: d!.conditions, etat: d!.etat, valableJusquAu: d!.valableJusquAu, expire: !!d!.valableJusquAu && d!.valableJusquAu <= new Date() && d!.etat === "envoye", accepteLe: d!.accepteLe };
    });
  }
  /**
   * Le client accepte en ligne, en donnant son nom. Le devis, l'événement et la date se verrouillent ensemble ; une privatisation bloque la date (règle A35-R1) :
   * si une autre est déjà acceptée ce jour-là, l'acceptation est refusée. L'acompte attendu est préparé (modèle : aucun paiement réel).
   */
  async accepter(jeton: string, nom: string) {
    const quiAccepte = nom.trim().slice(0, 120);
    if (!quiAccepte) throw invalide("nom-manquant", "Écrivez votre nom pour accepter le devis.", { champ: "nom" });
    return this.parLien(jeton, async (tx, o) => {
      const [d] = await tx.select().from(devis).where(eq(devis.id, o.devisId)).for("update");
      if (d!.etat === "accepte") throw conflit("deja-accepte", "Ce devis est déjà accepté. Merci.");
      if (d!.etat === "remplace") throw conflit("devis-remplace", "Ce devis a été remplacé par une nouvelle version. Utilisez le lien du dernier e-mail reçu.");
      if (d!.etat !== "envoye") throw conflit("etat-invalide", "Ce devis ne peut plus être accepté. Appelez le restaurant.");
      if (!d!.valableJusquAu || d!.valableJusquAu <= new Date()) throw conflit("devis-expire", "Ce devis n'est plus valable. Demandez-en un nouveau au restaurant.");
      const x = await this.charger(tx, o.etablissementId, d!.evenementId, true), etab = await etablissement(tx, o.etablissementId);
      if (x.etat !== "devis-envoye") throw conflit("etat-invalide", "Cette demande n'attend plus de réponse. Appelez le restaurant.");
      try { await tx.update(evenementsPrives).set({ etat: "accepte" }).where(eq(evenementsPrives.id, x.id)); }
      catch (err) { if (codePg(err) === "23505") throw conflit("date-prise", "Cette date n'est plus disponible pour une privatisation. Le restaurant vous contactera pour vous proposer une autre date."); throw err; }
      await tx.update(devis).set({ etat: "accepte", accepteLe: new Date(), acceptePar: quiAccepte }).where(eq(devis.id, d!.id));
      const montant = acompteDe(d!.totalTtc, d!.acomptePourcent);
      if (montant > 0) await tx.insert(acomptes).values({ compteId: o.compteId, etablissementId: o.etablissementId, evenementId: x.id, devisId: d!.id, montant });
      if (x.email) await this.ecrire(tx, o.compteId, etab.nom, x.email, `Votre devis est accepté, ${etab.nom}`,
        `Bonjour ${x.nom.split(/\s+/)[0]},\n\nNous avons bien reçu votre accord pour le ${x.dateEvenement.split("-").reverse().join("/")}, pour ${x.convives} personne${x.convives > 1 ? "s" : ""}.${montant > 0 ? ` Un acompte de ${ecrireMontant(montant)} est attendu pour confirmer : le restaurant vous indique comment le régler.` : ""}\n\n${etab.nom}`);
      await this.evenements.publier(tx, o.compteId, "evenements", "evenements.devis.accepte", { etablissementId: o.etablissementId, donnees: { evenementId: x.id, devisId: d!.id, total: d!.totalTtc, acompte: montant } });
      return { accepte: true as const, acompte: montant };
    });
  }
  async refuser(jeton: string) {
    return this.parLien(jeton, async (tx, o) => {
      const [d] = await tx.select().from(devis).where(eq(devis.id, o.devisId)).for("update");
      if (d!.etat !== "envoye") throw conflit("etat-invalide", "Ce devis ne peut plus être refusé : il a déjà reçu une réponse ou été remplacé.");
      await tx.update(devis).set({ etat: "refuse" }).where(eq(devis.id, d!.id));
      await tx.update(evenementsPrives).set({ etat: "demande" }).where(and(eq(evenementsPrives.id, d!.evenementId), eq(evenementsPrives.etat, "devis-envoye")));
      return { refuse: true as const };
    });
  }

  // ---------- L'acompte (modèle seulement), la confirmation, l'annulation (A35-F3, F4)
  /** L'équipe note que l'acompte est reçu. Feedy ne prend aucun paiement pour les événements : c'est un suivi. */
  async acompteRecu(ctx: Contexte, e: string, evenementId: string, moyen: string) {
    return dans(this.base, ctx, e, APP, "evenements.gerer", async (tx) => {
      const x = await this.charger(tx, e, evenementId, true);
      const [a] = await tx.select().from(acomptes).where(and(eq(acomptes.evenementId, evenementId), eq(acomptes.etat, "a-recevoir"))).for("update");
      if (!a || !["accepte", "confirme"].includes(x.etat)) throw conflit("pas-d-acompte", "Aucun acompte n'est attendu pour cet événement.");
      await tx.update(acomptes).set({ etat: "recu", moyen: moyen.trim().slice(0, 50) || "autre", recuLe: new Date(), par: ctx.membreId }).where(eq(acomptes.id, a.id));
      await noter(tx, ctx, "evenement.acompte", { etablissementId: e, cible: x.nom, donnees: { montant: a.montant } });
      return { montant: a.montant };
    });
  }
  /** Confirme l'événement une fois le devis accepté et l'acompte reçu. Les tâches de préparation s'ajoutent à la liste du jour J. */
  async confirmer(ctx: Contexte, e: string, evenementId: string) {
    return dans(this.base, ctx, e, APP, "evenements.gerer", async (tx) => {
      const x = await this.charger(tx, e, evenementId, true);
      if (x.etat !== "accepte") throw conflit("etat-invalide", x.etat === "confirme" ? "Cet événement est déjà confirmé." : "Un événement se confirme une fois son devis accepté par le client.");
      const [a] = await tx.select().from(acomptes).where(and(eq(acomptes.evenementId, evenementId), eq(acomptes.etat, "a-recevoir")));
      if (a) throw conflit("acompte-attendu", `L'acompte de ${ecrireMontant(a.montant)} n'est pas encore reçu. Notez-le reçu pour confirmer l'événement.`, { montant: a.montant });
      await tx.update(evenementsPrives).set({ etat: "confirme" }).where(eq(evenementsPrives.id, evenementId));
      for (const t of tachesDeBase(x.sorte, x.dateEvenement)) await tx.insert(taches).values({ compteId: ctx.compteId, etablissementId: e, evenementId, libelle: t.libelle, echeance: t.echeance });
      await noter(tx, ctx, "evenement.confirme", { etablissementId: e, cible: x.nom, donnees: { date: x.dateEvenement } });
      await this.evenements.publier(tx, ctx.compteId, "evenements", "evenements.evenement.confirme", { etablissementId: e, donnees: { evenementId, sorte: x.sorte, date: x.dateEvenement, convives: x.convives } });
    });
  }
  async annuler(ctx: Contexte, e: string, evenementId: string, raison: string) {
    if (!raison.trim()) throw invalide("raison-manquante", "Indiquez pourquoi l'événement est annulé.");
    await dans(this.base, ctx, e, APP, "evenements.gerer", async (tx) => {
      const x = await this.charger(tx, e, evenementId, true);
      if (x.etat === "annule" || x.etat === "passe") throw conflit("etat-invalide", x.etat === "annule" ? "Cet événement est déjà annulé." : "Cet événement est passé.");
      await tx.update(evenementsPrives).set({ etat: "annule", raisonAnnulation: raison.trim() }).where(eq(evenementsPrives.id, evenementId));
      await tx.update(devis).set({ etat: "remplace" }).where(and(eq(devis.evenementId, evenementId), eq(devis.etat, "envoye")));
      await noter(tx, ctx, "evenement.annule", { etablissementId: e, cible: x.nom, donnees: { raison: raison.trim() } });
      await this.evenements.publier(tx, ctx.compteId, "evenements", "evenements.evenement.annule", { etablissementId: e, donnees: { evenementId, raison: raison.trim() } });
    });
  }

  // ---------- Ce qu'il reste à faire (A35-F9)
  async ajouterTache(ctx: Contexte, e: string, evenementId: string, t: { libelle: string; echeance?: string | null }): Promise<string> {
    const libelle = t.libelle.trim().slice(0, 200);
    if (!libelle) throw invalide("libelle-manquant", "Écrivez ce qu'il y a à faire.", { champ: "libelle" });
    if (t.echeance && !/^\d{4}-\d{2}-\d{2}$/.test(t.echeance)) throw invalide("date-invalide", "Indiquez la date au format AAAA-MM-JJ.", { champ: "echeance" });
    return dans(this.base, ctx, e, APP, "evenements.gerer", async (tx) => {
      await this.charger(tx, e, evenementId);
      return (await tx.insert(taches).values({ compteId: ctx.compteId, etablissementId: e, evenementId, libelle, echeance: t.echeance ?? null }).returning({ id: taches.id }))[0]!.id;
    });
  }
  async cocherTache(ctx: Contexte, e: string, tacheId: string, fait: boolean): Promise<void> {
    await dans(this.base, ctx, e, APP, "evenements.gerer", async (tx) => {
      const r = await tx.update(taches).set({ faitLe: fait ? new Date() : null }).where(and(eq(taches.id, tacheId), eq(taches.etablissementId, e))).returning({ id: taches.id });
      if (!r.length) throw introuvable("Cette tâche");
    });
  }
}
