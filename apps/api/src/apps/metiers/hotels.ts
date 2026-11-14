/**
 * Les Hôtels (A48) : le restaurant d'un hôtel. Une commande depuis une chambre est une commande comme une autre (moteur commun) ;
 * l'addition se porte sur la chambre par l'Addition commune, avec le moyen de paiement « chambre », et seulement après vérification de la chambre et du nom (A48-R1).
 * Les repas compris dans le séjour sont offerts à l'addition et suivis à part des ventes (A48-R2).
 * La liaison avec le logiciel de l'hôtel n'existe pas : voir logiciel-hotel.ts.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { ecrireMontant, type Fermeture, type Horaires, ouverture } from "@feedy/core";
import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "../carte/carte.js";
import type { Formules } from "../carte/formules.js";
import { pourClients } from "../carte/vue.js";
import type { Addition } from "../salle/addition.js";
import type { Commandes, FormuleSaisie, LigneSaisie } from "../salle/commandes.js";
import { additionDe, commandeOuverte, dans, etablissement, prochainNumero } from "../salle/outils.js";
import { commandes, lignes } from "../salle/schema.js";
import { moment, remettreDans } from "../vente/outils.js";
import { decider, FORMULES, nomCorrespond, noteDeChambre, repasCompris, REPAS, sejourEnCours } from "./hotels.calcul.js";
import type { LogicielHotel } from "./logiciel-hotel.js";
import { APPS, reglagesDe } from "./outils.js";
import { chambres, hotelCommandes, portees, refus, reglages, type Formule, type Repas, sejours } from "./schema.js";

const APP = APPS.hotels;
const ESSAIS_MAX = 5, ESSAIS_MINUTES = 15;
const VERIFICATION_RATEE = "Cette chambre et ce nom ne correspondent à aucun séjour en cours. Vérifiez le numéro de chambre et le nom, ou demandez à la réception.";
const COMPRIS_RAISON = "Repas compris dans le séjour";
type Chambre = typeof chambres.$inferSelect;
type Sejour = typeof sejours.$inferSelect;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const lisible = () => randomBytes(12).toString("base64url");

export interface ReglagesHotel { logicielRelie: boolean }
export interface CommandeChambre { lieu: "chambre" | "restaurant"; repas?: Repas; lignes: LigneSaisie[]; formules?: FormuleSaisie[] }

export class Hotels {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte, private readonly formules: Formules, private readonly moteur: Commandes,
              private readonly addition: Addition, readonly logiciel: LogicielHotel, private readonly urlPublic: string) {}

  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APP, droit, fn); }
  private async reglagesLus(tx: Tx, compteId: string, e: string): Promise<ReglagesHotel> { return { logicielRelie: (await reglagesDe(tx, compteId, e)).hotels.logicielRelie !== false }; }
  private async sejoursDe(tx: Tx, e: string, chambreId?: string) {
    const ss = await tx.select().from(sejours).where(and(eq(sejours.etablissementId, e), ...(chambreId ? [eq(sejours.chambreId, chambreId)] : [])));
    return ss.map((s) => ({ ...s, termine: s.termineLe !== null }));
  }

  // ---------- Les chambres et les séjours
  /** Ajoute une chambre. Son code QR porte l'adresse rendue ici : on la pose dans la chambre (A48-F4). */
  async ajouterChambre(ctx: Contexte, e: string, p: { numero: string }): Promise<{ id: string; jeton: string; adresse: string }> {
    const numero = p.numero.trim();
    if (!numero || numero.length > 20) throw invalide("numero-manquant", "Indiquez le numéro de la chambre, par exemple « 12 ».");
    try {
      return await this.dans(ctx, e, "hotels.gerer", async (tx) => {
        const [c] = await tx.insert(chambres).values({ compteId: ctx.compteId, etablissementId: e, numero, jeton: lisible() }).returning({ id: chambres.id, jeton: chambres.jeton });
        return { id: c!.id, jeton: c!.jeton, adresse: `${this.urlPublic}/hotel/${c!.jeton}` };
      });
    } catch (err) { if (codePg(err) === "23505") throw conflit("chambre-existe", `La chambre ${numero} existe déjà.`); throw err; }
  }
  async retirerChambre(ctx: Contexte, e: string, chambreId: string): Promise<void> {
    await this.dans(ctx, e, "hotels.gerer", async (tx) => {
      const jour = (await moment(tx, e)).date;
      if (sejourEnCours(await this.sejoursDe(tx, e, chambreId), chambreId, jour)) throw conflit("sejour-en-cours", "Cette chambre a un séjour en cours. Terminez-le d'abord.");
      const r = await tx.update(chambres).set({ supprimeLe: new Date() }).where(and(eq(chambres.id, chambreId), eq(chambres.etablissementId, e), isNull(chambres.supprimeLe))).returning({ id: chambres.id });
      if (!r.length) throw introuvable("Cette chambre");
    });
  }
  /** Les chambres, avec leur adresse de code QR et leur séjour en cours. */
  async chambres(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const cs = await tx.select().from(chambres).where(and(eq(chambres.etablissementId, e), isNull(chambres.supprimeLe))).orderBy(chambres.numero), ss = await this.sejoursDe(tx, e), jour = (await moment(tx, e)).date;
      return cs.map((c) => { const s = sejourEnCours(ss, c.id, jour); return { id: c.id, numero: c.numero, adresse: `${this.urlPublic}/hotel/${c.jeton}`, sejour: s ? { id: s.id, client: s.clientNom, formule: s.formule, arrivee: s.arrivee, depart: s.depart } : null }; });
    });
  }
  /** Ouvre un séjour : le nom du client, les dates, la formule (A48-F3, F7). Deux séjours d'une même chambre ne se recouvrent pas (le jour du départ peut être le jour d'une arrivée). */
  async ouvrirSejour(ctx: Contexte, e: string, p: { chambreId: string; client: string; arrivee: string; depart: string; formule?: Formule; personnes?: number }): Promise<{ id: string }> {
    const client = p.client.trim(), formule = p.formule ?? "chambre-seule", personnes = p.personnes ?? 1;
    if (client.length < 2 || client.length > 80) throw invalide("nom-manquant", "Indiquez le nom du client : il sert à vérifier l'addition portée sur la chambre.");
    if (!JOUR.test(p.arrivee) || !JOUR.test(p.depart) || p.depart < p.arrivee) throw invalide("dates-invalides", "Indiquez l'arrivée et le départ sous la forme 2026-11-14, le départ ne pouvant pas précéder l'arrivée.");
    if (!FORMULES.some((f) => f.cle === formule)) throw invalide("formule-inconnue", "Cette formule n'existe pas.");
    if (!Number.isInteger(personnes) || personnes < 1 || personnes > 20) throw invalide("personnes-invalides", "Indiquez le nombre de personnes, entre 1 et 20.");
    return this.dans(ctx, e, "hotels.gerer", async (tx) => {
      const [c] = await tx.select().from(chambres).where(and(eq(chambres.id, p.chambreId), eq(chambres.etablissementId, e), isNull(chambres.supprimeLe)));
      if (!c) throw introuvable("Cette chambre");
      const autre = (await this.sejoursDe(tx, e, c.id)).find((s) => !s.termine && p.arrivee < s.depart && s.arrivee < p.depart);
      if (autre) throw conflit("sejour-existe", `La chambre ${c.numero} est déjà occupée du ${autre.arrivee} au ${autre.depart}.`);
      const [s] = await tx.insert(sejours).values({ compteId: ctx.compteId, etablissementId: e, chambreId: c.id, clientNom: client, arrivee: p.arrivee, depart: p.depart, formule, personnes }).returning({ id: sejours.id });
      await noter(tx, ctx, "hotels.sejour.ouvert", { etablissementId: e, cible: c.numero, donnees: { formule } });
      return s!;
    });
  }
  /** Termine un séjour (le client est parti) : la chambre n'accepte plus d'addition. */
  async terminerSejour(ctx: Contexte, e: string, sejourId: string): Promise<void> {
    await this.dans(ctx, e, "hotels.gerer", async (tx) => {
      const r = await tx.update(sejours).set({ termineLe: new Date() }).where(and(eq(sejours.id, sejourId), eq(sejours.etablissementId, e), isNull(sejours.termineLe))).returning({ id: sejours.id });
      if (!r.length) throw introuvable("Ce séjour");
    });
  }
  async sejours(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const ss = await tx.select({ s: sejours, numero: chambres.numero }).from(sejours).innerJoin(chambres, eq(chambres.id, sejours.chambreId)).where(and(eq(sejours.etablissementId, e), isNull(sejours.termineLe))).orderBy(sejours.arrivee);
      return ss.map(({ s, numero }) => ({ id: s.id, chambre: numero, client: s.clientNom, arrivee: s.arrivee, depart: s.depart, formule: s.formule, personnes: s.personnes, repasCompris: repasCompris(s.formule) }));
    });
  }
  async reglages(ctx: Contexte, e: string): Promise<ReglagesHotel> { return this.dans(ctx, e, null, (tx) => this.reglagesLus(tx, ctx.compteId, e)); }
  /** Règle le logiciel de l'hôtel : relié (les additions portées lui sont envoyées) ou non (elles restent sur la note de Feedy). */
  async regler(ctx: Contexte, e: string, m: Partial<ReglagesHotel>): Promise<ReglagesHotel> {
    return this.dans(ctx, e, "hotels.gerer", async (tx) => {
      const r = { ...(await this.reglagesLus(tx, ctx.compteId, e)), ...(m.logicielRelie !== undefined && { logicielRelie: m.logicielRelie }) };
      await tx.update(reglages).set({ hotels: { ...r } }).where(eq(reglages.etablissementId, e));
      await noter(tx, ctx, "hotels.reglage", { etablissementId: e, donnees: r });
      return r;
    });
  }

  // ---------- La note et les repas compris
  /** La note de la chambre : ce qui a été porté dessus, ligne par ligne, et à part ce qui était compris dans le séjour. */
  async note(ctx: Contexte, e: string, sejourId: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const [x] = await tx.select({ s: sejours, numero: chambres.numero }).from(sejours).innerJoin(chambres, eq(chambres.id, sejours.chambreId)).where(and(eq(sejours.id, sejourId), eq(sejours.etablissementId, e)));
      if (!x) throw introuvable("Ce séjour");
      const ps = await tx.select().from(portees).where(eq(portees.sejourId, sejourId)).orderBy(portees.le);
      return { chambre: x.numero, client: x.s.clientNom, formule: x.s.formule, logiciel: this.logiciel.nom,
        ...noteDeChambre(ps.map((p) => ({ id: p.id, sorte: p.sorte, montant: p.montant, repas: p.repas, jour: p.jour, libelle: p.libelle, le: p.le, envoye: p.envoyeLe !== null }))) };
    });
  }
  /** Les repas compris sur une période, par jour et par repas, suivis à part des ventes (A48-R2). */
  async compris(ctx: Contexte, e: string, du: string, au: string) {
    if (!JOUR.test(du) || !JOUR.test(au) || au < du) throw invalide("dates-invalides", "Indiquez la période sous la forme 2026-11-01, la fin ne pouvant pas précéder le début.");
    return this.dans(ctx, e, null, async (tx) => {
      const ps = await tx.select({ p: portees, numero: chambres.numero, client: sejours.clientNom }).from(portees).innerJoin(sejours, eq(sejours.id, portees.sejourId)).innerJoin(chambres, eq(chambres.id, sejours.chambreId))
        .where(and(eq(portees.etablissementId, e), eq(portees.sorte, "compris"), gte(portees.jour, du), lte(portees.jour, au))).orderBy(portees.jour, portees.le);
      const parJour = new Map<string, { jour: string; nombre: number; valeur: number; parRepas: Record<string, number> }>();
      for (const { p } of ps) {
        const j = parJour.get(p.jour) ?? { jour: p.jour, nombre: 0, valeur: 0, parRepas: Object.fromEntries(REPAS.map((r) => [r.cle, 0])) };
        j.nombre++; j.valeur += p.montant; if (p.repas) j.parRepas[p.repas]!++;
        parJour.set(p.jour, j);
      }
      return { du, au, nombre: ps.length, valeur: ps.reduce((a, { p }) => a + p.montant, 0), parJour: [...parJour.values()], repas: ps.map(({ p, numero, client }) => ({ jour: p.jour, repas: p.repas, chambre: numero, client, valeur: p.montant })) };
    });
  }
  /** Les commandes de chambre à suivre : où elles en sont, ce qui reste à payer. */
  async commandes(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const hs = await tx.select({ h: hotelCommandes, c: commandes, numero: chambres.numero, client: sejours.clientNom }).from(hotelCommandes).innerJoin(commandes, eq(commandes.id, hotelCommandes.commandeId))
        .innerJoin(chambres, eq(chambres.id, hotelCommandes.chambreId)).innerJoin(sejours, eq(sejours.id, hotelCommandes.sejourId)).where(and(eq(hotelCommandes.etablissementId, e), isNull(commandes.fermeeLe))).orderBy(desc(commandes.ouverteLe));
      return Promise.all(hs.map(async (x) => ({ commandeId: x.c.id, numero: x.c.numero, chambre: x.numero, client: x.client, lieu: x.h.lieu, repas: x.h.repas, compris: x.h.compris, reste: (await additionDe(tx, x.c.id)).addition.reste })));
    });
  }

  // ---------- Porter l'addition sur la chambre
  /**
   * Porte l'addition sur la chambre, seulement après vérification de la chambre ET du nom (règle A48-R1) : un moyen de paiement « chambre » dans l'Addition commune,
   * une ligne sur la note de la chambre, et la ligne envoyée au logiciel de l'hôtel s'il est relié. Refusé si le nom ne correspond pas au séjour en cours.
   * Si le logiciel de l'hôtel ne répond pas, rien n'est porté.
   */
  private async porterDans(tx: Tx, c: typeof commandes.$inferSelect, v: { chambre: string; nom: string }, par: { membreId: string | null; origine: "serveur" | "client" }) {
    const numero = v.chambre.trim();
    const [ch] = numero ? await tx.select().from(chambres).where(and(eq(chambres.etablissementId, c.etablissementId), sql`lower(${chambres.numero}) = lower(${numero})`, isNull(chambres.supprimeLe))) : [];
    if (ch) {
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(refus).where(and(eq(refus.chambreId, ch.id), gte(refus.le, new Date(Date.now() - ESSAIS_MINUTES * 60000)))) as [{ n: number }];
      if (n >= ESSAIS_MAX) throw conflit("trop-d-essais", `Trop d'essais pour cette chambre. Demandez à la réception de porter l'addition.`);
    }
    const jour = (await moment(tx, c.etablissementId)).date, s = ch ? sejourEnCours(await this.sejoursDe(tx, c.etablissementId, ch.id), ch.id, jour) : undefined;
    if (!ch || !s || !nomCorrespond(v.nom, s.clientNom)) {
      // on garde la trace de l'essai raté, pour limiter les essais : on rend un refus au lieu de le lever, pour que la transaction l'enregistre ; l'appelant le lève ensuite.
      // Le refus ne dit pas si c'est la chambre ou le nom qui ne va pas : on ne laisse rien deviner.
      if (ch) await tx.insert(refus).values({ compteId: c.compteId, etablissementId: c.etablissementId, chambreId: ch.id });
      return { verification: false as const };
    }
    const a = (await additionDe(tx, c.id)).addition;
    if (a.reste <= 0) throw conflit("rien-a-porter", "Il n'y a rien à porter sur la chambre : cette addition est déjà réglée ou à zéro.");
    await this.addition.encaisserDans(tx, c, { montant: a.reste, moyen: "chambre", origine: par.origine, par: par.membreId ?? undefined });
    const e = await etablissement(tx, c.etablissementId), id = randomUUID(), libelle = `Restaurant, commande n° ${c.numero}`;
    let reference: string | null = null;
    if ((await this.reglagesLus(tx, c.compteId, c.etablissementId)).logicielRelie) {
      try { reference = (await this.logiciel.envoyerLigne({ chambre: ch.numero, sejourId: s.id, reference: id, libelle, montant: a.reste, monnaie: e.monnaie, le: new Date() })).reference; }
      catch { throw conflit("logiciel-hotel-indisponible", "Le logiciel de l'hôtel ne répond pas : l'addition n'est pas portée sur la chambre. Réessayez dans un instant, ou réglez autrement."); }
    }
    await tx.insert(portees).values({ id, compteId: c.compteId, etablissementId: c.etablissementId, sejourId: s.id, commandeId: c.id, sorte: "porte", montant: a.reste, jour, libelle, reference, envoyeLe: reference ? new Date() : null, par: par.membreId });
    await this.evenements.publier(tx, c.compteId, "hotels", "hotels.addition.portee", { etablissementId: c.etablissementId, donnees: { commandeId: c.id, chambre: ch.numero, sejourId: s.id, montant: a.reste } });
    return { verification: true as const, chambre: ch.numero, montant: a.reste, envoyeALHotel: reference !== null, reference };
  }
  private verifie<T extends { verification: boolean }>(r: T): Exclude<T, { verification: false }> {
    if (!r.verification) throw conflit("verification-echouee", VERIFICATION_RATEE);
    return r as Exclude<T, { verification: false }>;
  }
  /** Le serveur ou la réception porte une addition (une table du restaurant, une commande de chambre) sur une chambre. */
  async porter(ctx: Contexte, e: string, commandeId: string, v: { chambre: string; nom: string }) {
    const r = await this.dans(ctx, e, "hotels.porter", async (tx) => this.porterDans(tx, await commandeOuverte(tx, e, commandeId), v, { membreId: ctx.membreId, origine: "serveur" }));
    return this.verifie(r);
  }
  /** Marque une commande de chambre servie : elle quitte l'écran cuisine. Refusé tant qu'il reste à payer. */
  async servir(ctx: Contexte, e: string, commandeId: string): Promise<void> {
    await this.dans(ctx, e, "hotels.porter", async (tx) => {
      const [h] = await tx.select().from(hotelCommandes).where(and(eq(hotelCommandes.commandeId, commandeId), eq(hotelCommandes.etablissementId, e)));
      if (!h) throw introuvable("Cette commande");
      await remettreDans(tx, e, commandeId);
    });
  }

  // ---------- Côté client, par le jeton de la chambre
  private async parChambre<T>(jeton: string, fn: (tx: Tx, c: Chambre) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, chambre_id FROM chambre_du_jeton(${jeton})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; chambre_id: string } | undefined;
    if (!x) throw introuvable("Cette chambre");
    return this.base.pourCompte(x.compte_id, async (tx) => {
      await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom);
      const [c] = await tx.select().from(chambres).where(eq(chambres.id, x.chambre_id));
      return fn(tx, c!);
    });
  }
  /** Ce que voit le client qui scanne le code de sa chambre : le restaurant, la carte, et ce que son séjour comprend (sans rien dire du nom du client). */
  async page(jeton: string, langue?: string) {
    return this.parChambre(jeton, async (tx, ch) => {
      const e = await etablissement(tx, ch.etablissementId), m = await moment(tx, e.id), s = sejourEnCours(await this.sejoursDe(tx, e.id, ch.id), ch.id, m.date);
      const pris = s ? await tx.select({ repas: portees.repas }).from(portees).where(and(eq(portees.sejourId, s.id), eq(portees.jour, m.date), eq(portees.sorte, "compris"))) : [];
      return {
        restaurant: { nom: e.nom, teinte: e.teinteClients, logo: e.logo, langue: e.langue, monnaie: e.monnaie, ouverture: ouverture(e.reglages.horaires as Horaires | undefined, e.reglages.fermetures as Fermeture[] | undefined, m) },
        chambre: ch.numero, peutCommander: !!s,
        sejour: s ? { formule: s.formule, formuleLibelle: FORMULES.find((f) => f.cle === s.formule)!.libelle, repasCompris: repasCompris(s.formule), repasDejaPris: pris.map((p) => p.repas) } : null,
        ...(await this.carte.categoriesDans(tx, e.id, langue)), plats: pourClients(await this.carte.calculer(tx, e.id), e.reglages.platsIndisponibles === "gris" ? "gris" : "masques", langue), formules: await this.formules.pourClients(tx, e.id),
      };
    });
  }
  /**
   * Commande depuis la chambre : en chambre (canal « livraison » : le repas est consommé hors de la salle) ou au restaurant (canal « comptoir »).
   * Si la commande est un repas du séjour pas encore pris ce jour-là, ses plats sont offerts à l'addition et notés « compris » ; sinon elle est en supplément, à porter sur la chambre.
   */
  async commander(jeton: string, d: CommandeChambre) {
    if ((!d.lignes.length && !d.formules?.length) || d.lignes.length + (d.formules?.length ?? 0) > 60) throw invalide("panier-vide", "Votre commande est vide. Ajoutez un plat depuis la carte.");
    return this.parChambre(jeton, async (tx, ch) => {
      const m = await moment(tx, ch.etablissementId), s = sejourEnCours(await this.sejoursDe(tx, ch.etablissementId, ch.id), ch.id, m.date);
      if (!s) throw conflit("pas-de-sejour", "Cette chambre n'a pas de séjour en cours. Demandez à la réception.");
      const pris = await tx.select({ jour: portees.jour, repas: portees.repas }).from(portees).where(and(eq(portees.sejourId, s.id), eq(portees.sorte, "compris")));
      const choix = decider({ formule: s.formule, repas: d.repas ?? null, dejaPris: pris, jour: m.date });
      const [c] = await tx.insert(commandes).values({ compteId: ch.compteId, etablissementId: ch.etablissementId, canal: d.lieu === "chambre" ? "livraison" : "comptoir", numero: await prochainNumero(tx, ch.etablissementId) }).returning();
      for (const l of d.lignes) await this.moteur.ajouterDans(tx, c!, l, { origine: "client" });
      for (const f of d.formules ?? []) await this.moteur.ajouterFormuleDans(tx, c!, f, { origine: "client" });
      const ls = await tx.select().from(lignes).where(eq(lignes.commandeId, c!.id)), valeur = ls.reduce((a, l) => a + l.prixUnitaire * l.quantite, 0);
      if (choix.compris) {
        await tx.update(lignes).set({ offert: true, raison: COMPRIS_RAISON }).where(eq(lignes.commandeId, c!.id));
        try { await tx.insert(portees).values({ compteId: ch.compteId, etablissementId: ch.etablissementId, sejourId: s.id, commandeId: c!.id, sorte: "compris", montant: valeur, repas: d.repas!, jour: m.date, libelle: `${REPAS.find((r) => r.cle === d.repas)!.libelle} compris, commande n° ${c!.numero}` }); }
        catch (err) { if (codePg(err) === "23505") throw conflit("repas-deja-pris", "Ce repas du séjour vient d'être pris. Commandez-le en supplément."); throw err; }
        await this.evenements.publier(tx, ch.compteId, "hotels", "hotels.repas.compris", { etablissementId: ch.etablissementId, donnees: { commandeId: c!.id, chambre: ch.numero, repas: d.repas, valeur } });
      }
      await tx.insert(hotelCommandes).values({ commandeId: c!.id, compteId: ch.compteId, etablissementId: ch.etablissementId, chambreId: ch.id, sejourId: s.id, lieu: d.lieu, repas: d.repas ?? null, compris: choix.compris });
      await this.moteur.envoyerDans(tx, c!, ls.map((l) => l.id), null);
      await this.evenements.publier(tx, ch.compteId, "hotels", "hotels.commande.passee", { etablissementId: ch.etablissementId, donnees: { commandeId: c!.id, chambre: ch.numero, lieu: d.lieu, compris: choix.compris } });
      return { commandeId: c!.id, numero: c!.numero, lieu: d.lieu, compris: choix.compris, raison: choix.raison, aPayer: choix.compris ? 0 : valeur, valeurDuRepas: valeur };
    });
  }
  private async deLaChambre(tx: Tx, ch: Chambre, commandeId: string) {
    const [x] = await tx.select({ h: hotelCommandes, c: commandes }).from(hotelCommandes).innerJoin(commandes, eq(commandes.id, hotelCommandes.commandeId)).where(and(eq(hotelCommandes.commandeId, commandeId), eq(hotelCommandes.chambreId, ch.id))).for("update", { of: commandes });
    if (!x) throw introuvable("Cette commande");
    return x;
  }
  /** Où en est la commande de la chambre, et ce qu'il reste à payer. */
  async etat(jeton: string, commandeId: string) {
    return this.parChambre(jeton, async (tx, ch) => {
      const { h, c } = await this.deLaChambre(tx, ch, commandeId), a = await additionDe(tx, c.id);
      const etapes = a.lignes.filter((l) => l.etat !== "annulee");
      return { numero: c.numero, lieu: h.lieu, compris: h.compris, servie: c.fermeeLe !== null, lignes: etapes.map((l) => ({ nom: l.nom, quantite: l.quantite, etat: l.etat, offert: l.offert })), total: a.addition.total, reste: a.addition.reste, reglee: a.addition.reglee };
    });
  }
  /** Le client porte sa propre commande sur sa chambre : il donne le numéro de sa chambre et son nom, vérifiés comme pour la réception (règle A48-R1). */
  async porterParLeClient(jeton: string, commandeId: string, v: { chambre: string; nom: string }) {
    const r = await this.parChambre(jeton, async (tx, ch) => {
      const { c } = await this.deLaChambre(tx, ch, commandeId);
      // le code QR est celui de la chambre : le numéro tapé doit être celui de cette chambre
      if (v.chambre.trim().toLowerCase() !== ch.numero.trim().toLowerCase()) return { verification: false as const };
      return this.porterDans(tx, c, v, { membreId: null, origine: "client" });
    });
    return this.verifie(r);
  }
}
