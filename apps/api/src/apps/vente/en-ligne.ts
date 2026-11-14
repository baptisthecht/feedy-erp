/**
 * La Commande en ligne (A12) : à emporter ou en livraison, sans compte, par le lien public du restaurant.
 * Une commande en ligne est une commande Feedy comme une autre (règle A12-R1) : ses lignes naissent et partent en cuisine par le moteur commun,
 * son paiement entre dans l'addition commune. Ce service n'y ajoute que le client, le créneau, la livraison et les étapes.
 */
import { ecrireMontant, type Fermeture, type Horaires, ouverture } from "@feedy/core";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenement, Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import type { Carte } from "../carte/carte.js";
import { pourClients } from "../carte/vue.js";
import type { Addition } from "../salle/addition.js";
import type { Formules } from "../carte/formules.js";
import type { Commandes, FormuleSaisie, LigneSaisie } from "../salle/commandes.js";
import { commandeOuverte, dans, etablissement, prochainNumero } from "../salle/outils.js";
import type { Prestataire } from "../salle/prestataire.js";
import { commandes, lignes, paiements } from "../salle/schema.js";
import { APPS, jeton, moment, reglagesDe, remettreDans } from "./outils.js";
import { venteReglages } from "./schema.js";
import { cleCreneau, codePostal, creneaux, delaiDe, type Etape, etapeDe, etapesDe, lireReglages, messageEtape, type Mode, modeDe, prenomDe, type ReglagesEnLigne, verifierReglages, zonePour } from "./vue.js";

/** Une commande pas encore payée garde son créneau ce temps-là, puis elle est abandonnée. */
const ATTENTE_PAIEMENT_MS = 15 * 60 * 1000;
const APP = APPS.enLigne;
type Commande = typeof commandes.$inferSelect;
type Etab = Awaited<ReturnType<typeof etablissement>>;
type Reglages = typeof venteReglages.$inferSelect;
type StatutPaiement = "reussi" | "echoue" | "en-cours" | "rembourse";

export interface CommandeSaisie {
  mode: Mode;
  lignes: LigneSaisie[];
  /** Les menus et formules du panier : un plat choisi à chaque étape. */
  formules?: FormuleSaisie[];
  client: { nom: string; telephone: string; email: string };
  /** Le créneau choisi. Vide : dès que possible. */
  pour?: { date: string; heure: string } | null;
  adresse?: { rue: string; codePostal: string; ville?: string };
  allergies?: string;
}

const enPause = (r: Reglages, maintenant = new Date()) => r.enPause && (!r.pauseJusqua || r.pauseJusqua > maintenant);

export class EnLigne {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte, private readonly moteur: Commandes, private readonly addition: Addition,
              private readonly prestataire: Prestataire, private readonly messagerie: Messagerie, private readonly urlPublic: string, private readonly formules: Formules) {
    // La cuisine ne saisit rien de plus : ce sont ses gestes habituels (en préparation, prêt) qui préviennent le client.
    for (const type of ["ecran-cuisine.plat.avance", "ecran-cuisine.bon.pret", "ecran-commande-prete.commande.retiree"]) evenements.ecouter("commande-en-ligne", type, (tx, e) => this.suivre(tx, e));
  }

  // ---------- Accès public
  /** L'établissement que désigne un lien de commande. Un lien inconnu ne dit rien de plus. */
  private async parLien<T>(lien: string, fn: (tx: Tx, o: { compteId: string; etablissementId: string }) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id FROM etablissement_du_lien(${lien})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string } | undefined;
    if (!x) throw introuvable("Cette page de commande");
    return this.base.pourCompte(x.compte_id, async (tx) => { await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom); return fn(tx, { compteId: x.compte_id, etablissementId: x.etablissement_id }); });
  }
  /** La commande que désigne un lien de suivi, verrouillée : deux gestes sur la même commande passent l'un après l'autre. */
  private async parSuivi<T>(suivi: string, fn: (tx: Tx, c: Commande, e: Etab) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, commande_id FROM commande_du_suivi(${suivi})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; commande_id: string } | undefined;
    if (!x) throw introuvable("Cette commande");
    return this.base.pourCompte(x.compte_id, async (tx) => {
      await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom);
      const [c] = await tx.select().from(commandes).where(eq(commandes.id, x.commande_id)).for("update");
      return fn(tx, c!, await etablissement(tx, x.etablissement_id));
    });
  }

  // ---------- Calculs partagés
  /** Le nombre de commandes déjà prises par créneau. Une commande pas encore payée garde sa place un quart d'heure. */
  private async prises(tx: Tx, e: Etab): Promise<Record<string, number>> {
    const r = await tx.execute(sql`SELECT to_char(prevue_le AT TIME ZONE ${e.fuseau}, 'YYYY-MM-DD HH24:MI') AS cle, count(*)::int AS n FROM commandes
      WHERE etablissement_id = ${e.id}::uuid AND jeton_suivi IS NOT NULL AND prevue_le > now() - interval '1 day' AND refusee_le IS NULL AND (payee_le IS NOT NULL OR fermee_le IS NULL) GROUP BY 1`);
    return Object.fromEntries((r.rows as { cle: string; n: number }[]).map((x) => [x.cle, x.n]));
  }
  private async creneauxDe(tx: Tx, e: Etab, r: ReglagesEnLigne, mode: Mode) {
    return creneaux({ horaires: e.reglages.horaires as Horaires | undefined, fermetures: e.reglages.fermetures as Fermeture[] | undefined, maintenant: await moment(tx, e.id), reglages: r, mode, prises: await this.prises(tx, e) });
  }
  private async etapeDans(tx: Tx, c: Commande): Promise<Etape> {
    return etapeDe(c, await tx.select({ etat: lignes.etat }).from(lignes).where(eq(lignes.commandeId, c.id)));
  }
  private lienDeSuivi(c: Commande) { return `${this.urlPublic}/suivi/${c.jetonSuivi}`; }
  /** « aujourd'hui à 19:30 », « le samedi 14 novembre à 19:30 », dans le fuseau du restaurant. */
  private quand(e: Etab, d: Date | null): string {
    if (!d) return "dès que possible";
    const f = (o: Intl.DateTimeFormatOptions, x = d) => new Intl.DateTimeFormat("fr-FR", { timeZone: e.fuseau, ...o }).format(x);
    const h = f({ hour: "2-digit", minute: "2-digit" });
    return f({ dateStyle: "short" }) === f({ dateStyle: "short" }, new Date()) ? `aujourd'hui à ${h}` : `le ${f({ weekday: "long", day: "numeric", month: "long" })} à ${h}`;
  }
  /**
   * Prévient le client d'une étape (A12-F11), par e-mail, au nom du restaurant. Le message est écrit dans la même transaction que le changement :
   * si le changement échoue, rien ne part. L'étape est notée sur la commande : le même message ne part jamais deux fois.
   */
  private async prevenir(tx: Tx, c: Commande, e: Etab, etape: Etape | "recue"): Promise<void> {
    const rembourse = etape === "refusee" ? ((await tx.select({ montant: paiements.montant }).from(paiements).where(and(eq(paiements.commandeId, c.id), eq(paiements.statut, "rembourse"))))[0]?.montant ?? 0) : 0;
    const m = messageEtape(etape, { restaurant: e.nom, numero: c.numero, prenom: prenomDe(c.clientNom), mode: modeDe(c.canal), lien: this.lienDeSuivi(c), quand: this.quand(e, c.prevueLe),
      adresseRestaurant: [e.adresse, [e.codePostal, e.ville].filter(Boolean).join(" ")].filter(Boolean).join(", "), adresseLivraison: c.adresseLivraison, raison: c.raisonRefus, rembourse: rembourse ? rembourse + c.fraisLivraison : 0 });
    if (m && c.clientEmail) await this.messagerie.ecrire(tx, { canal: "email", destinataire: c.clientEmail, expediteur: e.nom, sujet: m.sujet, corps: m.corps, modele: `commande-en-ligne.${etape}`, compteId: c.compteId });
    if (etape !== "recue") await tx.update(commandes).set({ etapePrevenue: etape }).where(eq(commandes.id, c.id));
  }
  /** La cuisine a fait avancer un plat, ou la commande a été retirée à l'écran : si l'étape du client a changé, il est prévenu. */
  private async suivre(tx: Tx, ev: Evenement): Promise<void> {
    const id = ev.donnees.commandeId;
    if (typeof id !== "string") return;
    const [c] = await tx.select().from(commandes).where(and(eq(commandes.id, id), isNotNull(commandes.jetonSuivi)));
    if (!c?.accepteeLe) return;
    const etape = await this.etapeDans(tx, c), ordre: (string | null)[] = ["acceptee", "en-preparation", "prete", "partie", "retiree"];
    // on n'annonce pas un retour en arrière (un bon rappelé par la cuisine), ni deux fois la même étape
    if (ordre.indexOf(etape) <= Math.max(0, ordre.indexOf(c.etapePrevenue))) return;
    await this.prevenir(tx, c, await etablissement(tx, c.etablissementId), etape);
  }

  // ---------- Côté client
  /**
   * La page de commande du restaurant : sa carte, ce qu'il propose (retrait, livraison, zones, minimum) et les créneaux.
   * La carte suit les horaires des plats, les plats épuisés et les ruptures (règle A12-R4) ; les créneaux suivent les horaires de l'établissement.
   */
  async boutique(lien: string, langue?: string) {
    return this.parLien(lien, async (tx, o) => {
      const e = await etablissement(tx, o.etablissementId), rg = await reglagesDe(tx, o.compteId, e.id), r = lireReglages(rg.enLigne);
      const h = e.reglages.horaires as Horaires | undefined;
      const retrait = await this.creneauxDe(tx, e, r, "retrait"), livraison = await this.creneauxDe(tx, e, r, "livraison");
      const raison = enPause(rg) ? "pause" as const : !h || !Object.keys(h).length ? "horaires-manquants" as const : ![...retrait, ...livraison].some((c) => !c.complet) ? "aucun-creneau" as const : null;
      const messages = { pause: "Le restaurant ne prend pas de commande en ligne pour le moment. Revenez un peu plus tard.", "horaires-manquants": "Le restaurant n'a pas encore ouvert la commande en ligne.", "aucun-creneau": "Il n'y a plus de créneau disponible pour le moment. Revenez un peu plus tard." };
      return {
        restaurant: { nom: e.nom, teinte: e.teinteClients, logo: e.logo, langue: e.langue, monnaie: e.monnaie, adresse: e.adresse, codePostal: e.codePostal, ville: e.ville, telephone: e.telephone,
          ouverture: ouverture(h, e.reglages.fermetures as Fermeture[] | undefined, await moment(tx, e.id)) },
        commande: { ouverte: raison === null, raison, message: raison ? messages[raison] : null, retrait: r.retrait, livraison: r.livraison, minimum: r.minimum, delaiPreparation: r.delaiPreparation, delaiLivraison: r.delaiLivraison,
          zones: r.livraison ? r.zones.map((z) => ({ nom: z.nom, codesPostaux: z.codesPostaux, frais: z.frais, minimum: z.minimum ?? r.minimum })) : [], prestataire: this.prestataire.nom },
        creneaux: { retrait: raison === "pause" ? [] : retrait, livraison: raison === "pause" ? [] : livraison },
        ...(await this.carte.categoriesDans(tx, e.id, langue)),
        plats: pourClients(await this.carte.calculer(tx, e.id), e.reglages.platsIndisponibles === "gris" ? "gris" : "masques", langue),
        formules: await this.formules.pourClients(tx, e.id),
      };
    });
  }
  /** L'établissement d'un lien de commande, pour son flux temps réel. */
  etablissementDe(lien: string): Promise<string> { return this.parLien(lien, async (_tx, o) => o.etablissementId); }

  /**
   * Passe une commande : tout est vérifié ici, d'un seul geste. Le restaurant prend des commandes, le mode est proposé, l'adresse est dans une zone,
   * le créneau est libre, chaque plat est en vente (au prix et à la TVA du canal, par le moteur commun), le minimum est atteint.
   * La commande attend alors son paiement : rien ne part en cuisine avant.
   */
  async commander(lien: string, d: CommandeSaisie) {
    const nom = d.client.nom.trim(), telephone = d.client.telephone.trim(), email = d.client.email.trim().toLowerCase();
    if (!nom || nom.length > 80) throw invalide("nom-manquant", "Indiquez votre nom : le restaurant en a besoin pour vous remettre la commande.");
    if (!/^\+?[0-9][0-9 .()/-]{5,19}$/.test(telephone)) throw invalide("telephone-invalide", "Ce numéro de téléphone n'est pas valide. Vérifiez-le : le restaurant vous appelle en cas de souci.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalide("email-invalide", "Cette adresse e-mail n'est pas valide. Vérifiez-la : le suivi de votre commande y est envoyé.");
    if ((!d.lignes.length && !d.formules?.length) || d.lignes.length + (d.formules?.length ?? 0) > 60) throw invalide("panier-vide", "Votre commande est vide. Ajoutez un plat depuis la carte.");
    return this.parLien(lien, async (tx, o) => {
      // le verrou fait passer les commandes d'un établissement l'une après l'autre : deux clients ne prennent pas la dernière place d'un créneau
      const rg = await reglagesDe(tx, o.compteId, o.etablissementId, { verrou: true }), r = lireReglages(rg.enLigne), e = await etablissement(tx, o.etablissementId);
      if (enPause(rg)) throw conflit("commandes-en-pause", "Le restaurant ne prend pas de commande en ligne pour le moment. Réessayez un peu plus tard.");
      if (d.mode === "retrait" ? !r.retrait : !r.livraison) throw conflit("mode-indisponible", d.mode === "retrait" ? "Le restaurant ne propose pas le retrait sur place. Choisissez la livraison." : "Le restaurant ne propose pas la livraison. Choisissez le retrait sur place.");
      const rue = d.adresse?.rue.trim() ?? "", zone = d.mode === "livraison" ? zonePour(r, d.adresse?.codePostal ?? "") : undefined;
      if (d.mode === "livraison") {
        if (!rue || !d.adresse?.codePostal.trim()) throw invalide("adresse-manquante", "Indiquez l'adresse de livraison, avec son code postal.");
        if (!zone) throw conflit("hors-zone", `Le restaurant ne livre pas au code postal ${d.adresse.codePostal.trim()}.${r.retrait ? " Vous pouvez choisir le retrait sur place." : ""}`, { codesPostaux: r.zones.flatMap((z) => z.codesPostaux) });
      }
      const proposes = await this.creneauxDe(tx, e, r, d.mode);
      const voulu = d.pour ? proposes.find((c) => cleCreneau(c) === cleCreneau(d.pour!)) : proposes.find((c) => !c.complet);
      if (!voulu) throw conflit(d.pour ? "creneau-indisponible" : "aucun-creneau", d.pour ? "Ce créneau n'est plus proposé. Choisissez-en un autre." : "Il n'y a plus de créneau disponible pour le moment. Réessayez un peu plus tard.");
      if (voulu.complet) throw conflit("creneau-complet", "Ce créneau est complet. Choisissez-en un autre.", { libres: proposes.filter((c) => !c.complet).slice(0, 6) });
      const prevueLe = ((await tx.execute(sql`SELECT (${cleCreneau(voulu)}::timestamp AT TIME ZONE ${e.fuseau}) AS t`)).rows[0] as { t: Date }).t;
      const [c] = await tx.insert(commandes).values({
        compteId: o.compteId, etablissementId: e.id, canal: d.mode === "livraison" ? "livraison" : "emporter", numero: await prochainNumero(tx, e.id), allergies: d.allergies?.trim().slice(0, 300) || null,
        jetonSuivi: jeton(16), clientNom: nom, clientTelephone: telephone, clientEmail: email, prevueLe: new Date(prevueLe),
        adresseLivraison: d.mode === "livraison" ? [rue, [codePostal(d.adresse!.codePostal), d.adresse!.ville?.trim()].filter(Boolean).join(" ")].join(", ") : null,
        codePostalLivraison: d.mode === "livraison" ? codePostal(d.adresse!.codePostal) : null, fraisLivraison: zone?.frais ?? 0,
      }).returning();
      for (const l of d.lignes) await this.moteur.ajouterDans(tx, c!, l, { origine: "client", convive: prenomDe(nom) });
      for (const f of d.formules ?? []) await this.moteur.ajouterFormuleDans(tx, c!, f, { origine: "client", convive: prenomDe(nom) });
      const total = await this.totalDe(tx, c!.id), minimum = zone?.minimum ?? r.minimum;
      if (total < minimum) throw conflit("minimum-non-atteint", `Le minimum de commande est de ${ecrireMontant(minimum)}. Il manque ${ecrireMontant(minimum - total)} : ajoutez un plat.`, { minimum, total });
      return { suivi: c!.jetonSuivi!, numero: c!.numero, mode: d.mode, prevueLe: c!.prevueLe, total, frais: c!.fraisLivraison, aPayer: total + c!.fraisLivraison, paiement: await this.demanderPaiement(tx, c!, e, total) };
    });
  }
  private async totalDe(tx: Tx, commandeId: string): Promise<number> {
    const ls = await tx.select({ prix: lignes.prixUnitaire, quantite: lignes.quantite, etat: lignes.etat, offert: lignes.offert }).from(lignes).where(eq(lignes.commandeId, commandeId));
    return ls.filter((l) => l.etat !== "annulee" && !l.offert).reduce((a, l) => a + l.prix * l.quantite, 0);
  }
  /**
   * Demande le paiement au prestataire : les plats et les frais de livraison. Feedy ne voit aucun numéro de carte.
   * Le paiement reste « en cours » jusqu'à ce que la commande parte en cuisine : c'est là qu'il entre dans l'addition, par le moteur commun.
   */
  private async demanderPaiement(tx: Tx, c: Commande, e: Etab, total: number) {
    const { reference, secret } = await this.prestataire.creer({ montant: total + c.fraisLivraison, monnaie: e.monnaie, description: `${e.nom}, commande n° ${c.numero}` });
    const [p] = await tx.insert(paiements).values({ compteId: c.compteId, commandeId: c.id, montant: total, moyen: "en-ligne", origine: "client", convive: prenomDe(c.clientNom) || null, statut: "en-cours", reference,
      expireLe: new Date(c.ouverteLe.getTime() + ATTENTE_PAIEMENT_MS) }).returning({ id: paiements.id });
    return { paiementId: p!.id, secret, prestataire: this.prestataire.nom };
  }
  /** Le paiement a été refusé : le client réessaie, tant que sa commande garde son créneau. */
  async recommencerPaiement(suivi: string) {
    return this.parSuivi(suivi, async (tx, c, e) => {
      if (c.payeeLe) throw conflit("deja-payee", "Cette commande est déjà payée.");
      if (c.fermeeLe || c.ouverteLe.getTime() + ATTENTE_PAIEMENT_MS < Date.now()) throw conflit("commande-expiree", "Cette commande a attendu son paiement trop longtemps : son créneau est rendu. Recommencez-la depuis la carte.");
      await tx.update(paiements).set({ statut: "echoue", expireLe: null }).where(and(eq(paiements.commandeId, c.id), eq(paiements.statut, "en-cours")));
      return this.demanderPaiement(tx, c, e, await this.totalDe(tx, c.id));
    });
  }
  /** Le client revient du prestataire : on lui demande si le paiement a réussi. Réussi, la commande est reçue, et acceptée d'office si le restaurant l'a réglé ainsi (critère A12-C1). */
  async confirmerPaiement(suivi: string): Promise<{ statut: StatutPaiement; etape: Etape }> {
    return this.parSuivi(suivi, async (tx, c, e) => {
      const statut = await this.verifierPaiement(tx, c, e);
      const [apres] = await tx.select().from(commandes).where(eq(commandes.id, c.id));
      return { statut, etape: await this.etapeDans(tx, apres!) };
    });
  }
  private async verifierPaiement(tx: Tx, c: Commande, e: Etab): Promise<StatutPaiement> {
    if (c.refuseeLe) return "rembourse";
    if (c.payeeLe) return "reussi";
    const [p] = await tx.select().from(paiements).where(and(eq(paiements.commandeId, c.id), isNotNull(paiements.reference), c.fermeeLe ? sql`true` : eq(paiements.statut, "en-cours"))).orderBy(desc(paiements.creeLe)).limit(1);
    if (!p) return "echoue";
    if (p.statut === "rembourse") return "rembourse";
    const statut = await this.prestataire.statut(p.reference!);
    if (statut === "en-cours") return c.fermeeLe ? "echoue" : statut;
    if (statut === "echoue") { await tx.update(paiements).set({ statut: "echoue", expireLe: null }).where(eq(paiements.id, p.id)); return statut; }
    // payé après l'abandon de la commande : son créneau est rendu, on ne la prépare pas, le client est remboursé sans rien faire
    if (c.fermeeLe) { await tx.update(paiements).set({ statut: "rembourse", expireLe: null }).where(eq(paiements.id, p.id)); return "rembourse"; }
    const maintenant = new Date(), r = lireReglages((await reglagesDe(tx, c.compteId, c.etablissementId)).enLigne), payee = { ...c, payeeLe: maintenant };
    await tx.update(paiements).set({ expireLe: null }).where(eq(paiements.id, p.id));
    await tx.update(commandes).set({ payeeLe: maintenant }).where(eq(commandes.id, c.id));
    await this.evenements.publier(tx, c.compteId, "commande-en-ligne", "commande-en-ligne.commande.recue", { etablissementId: c.etablissementId,
      donnees: { commandeId: c.id, numero: c.numero, mode: modeDe(c.canal), prevueLe: c.prevueLe?.toISOString() ?? null, aAccepter: r.acceptation === "manuelle" } });
    if (r.acceptation === "manuelle") await this.prevenir(tx, payee, e, "recue");
    else await this.accepterDans(tx, payee, e, r, null);
    return "reussi";
  }
  /** Accepte une commande payée. Si son créneau est proche, elle part tout de suite en cuisine ; sinon elle partira à l'heure (voir « tour »). */
  private async accepterDans(tx: Tx, c: Commande, e: Etab, r: ReglagesEnLigne, par: string | null): Promise<void> {
    const acceptee = { ...c, accepteeLe: new Date() };
    await tx.update(commandes).set({ accepteeLe: acceptee.accepteeLe }).where(eq(commandes.id, c.id));
    await this.evenements.publier(tx, c.compteId, "commande-en-ligne", "commande-en-ligne.commande.acceptee", { etablissementId: c.etablissementId, donnees: { commandeId: c.id, numero: c.numero, par } });
    await this.prevenir(tx, acceptee, e, "acceptee");
    if (this.due(acceptee, r)) await this.lancerDans(tx, acceptee);
  }
  /**
   * Est-il l'heure de s'y mettre ? Le créneau du client, moins le délai de préparation (et de trajet, en livraison), avec un créneau de marge :
   * une commande « dès que possible » tombe sur le premier créneau, arrondi vers le haut, et doit partir en cuisine tout de suite.
   */
  private due(c: Commande, r: ReglagesEnLigne, maintenant = Date.now()): boolean {
    return !c.prevueLe || c.prevueLe.getTime() - (delaiDe(r, modeDe(c.canal)) + r.pasCreneau) * 60000 <= maintenant;
  }
  /**
   * Fait partir la commande en cuisine, par le moteur commun : même bon, même écran cuisine (règle A12-R1, critère A12-C1).
   * Son paiement entre alors dans l'addition, par le même chemin qu'un paiement à table : mêmes chiffres, mêmes événements.
   */
  private async lancerDans(tx: Tx, c: Commande): Promise<void> {
    const ls = await tx.select({ id: lignes.id }).from(lignes).where(and(eq(lignes.commandeId, c.id), eq(lignes.etat, "a-envoyer")));
    if (!ls.length) return;
    await this.moteur.envoyerDans(tx, c, ls.map((l) => l.id), null);
    const [p] = await tx.select().from(paiements).where(and(eq(paiements.commandeId, c.id), eq(paiements.statut, "en-cours"))).orderBy(desc(paiements.creeLe)).limit(1);
    if (p) await this.addition.encaisserDans(tx, c, { montant: p.montant, moyen: "en-ligne", origine: "client", convive: p.convive ?? undefined, paiementId: p.id });
  }
  /** Ce que le client voit en suivant sa commande : où elle en est, ce qu'il a commandé, ce qu'il a payé (A12-F5). */
  async suivi(suivi: string) {
    return this.parSuivi(suivi, async (tx, c, e) => {
      const ls = await tx.select().from(lignes).where(eq(lignes.commandeId, c.id)).orderBy(lignes.creeLe), total = await this.totalDe(tx, c.id), mode = modeDe(c.canal);
      const ps = await tx.select({ statut: paiements.statut }).from(paiements).where(eq(paiements.commandeId, c.id));
      return {
        restaurant: { nom: e.nom, teinte: e.teinteClients, logo: e.logo, langue: e.langue, monnaie: e.monnaie, adresse: e.adresse, codePostal: e.codePostal, ville: e.ville, telephone: e.telephone },
        numero: c.numero, mode, etape: etapeDe(c, ls), etapes: etapesDe(mode), prevueLe: c.prevueLe, prenom: prenomDe(c.clientNom), adresseLivraison: c.adresseLivraison, raisonRefus: c.raisonRefus,
        lignes: ls.filter((l) => l.etat !== "annulee").map((l) => ({ nom: l.nom, quantite: l.quantite, prix: l.prixUnitaire * l.quantite, options: l.options.map((x) => x.nom), note: l.note })),
        total, frais: c.fraisLivraison, aPayer: total + c.fraisLivraison,
        paiement: ps.some((p) => p.statut === "rembourse") ? "rembourse" as const : c.payeeLe ? "paye" as const : "a-payer" as const,
      };
    });
  }
  /** La commande d'un lien de suivi, pour son flux temps réel. */
  commandeDe(suivi: string): Promise<{ etablissementId: string; commandeId: string }> { return this.parSuivi(suivi, async (_tx, c) => ({ etablissementId: c.etablissementId, commandeId: c.id })); }
  /** En développement seulement : fait réussir ou échouer le paiement simulé, comme le ferait le client chez le prestataire. */
  async simuler(suivi: string, resultat: "reussi" | "echoue"): Promise<void> {
    const simule = this.prestataire as Prestataire & { decider?: (reference: string, resultat: "reussi" | "echoue") => void };
    if (this.prestataire.nom !== "simule" || !simule.decider) throw introuvable("Cette page");
    await this.parSuivi(suivi, async (tx, c) => {
      const [p] = await tx.select({ reference: paiements.reference }).from(paiements).where(and(eq(paiements.commandeId, c.id), eq(paiements.statut, "en-cours"))).orderBy(desc(paiements.creeLe)).limit(1);
      if (!p?.reference) throw introuvable("Ce paiement");
      simule.decider!(p.reference, resultat);
    });
  }

  // ---------- Côté restaurant
  /** Le lien public de commande, les réglages, la pause, et ce qui manque pour ouvrir. */
  async reglages(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, null, async (tx) => {
      const rg = await reglagesDe(tx, ctx.compteId, e), etab = await etablissement(tx, e), h = etab.reglages.horaires as Horaires | undefined;
      const manque = [...(!h || !Object.keys(h).length ? ["horaires"] : []), ...(lireReglages(rg.enLigne).livraison && !lireReglages(rg.enLigne).zones.length ? ["zones"] : [])];
      return { lien: rg.lienCommande, adresse: `${this.urlPublic}/c/${rg.lienCommande}`, reglages: lireReglages(rg.enLigne), pause: { enPause: enPause(rg), jusqua: enPause(rg) ? rg.pauseJusqua : null }, manque };
    });
  }
  async regler(ctx: Contexte, e: string, m: Partial<ReglagesEnLigne>): Promise<ReglagesEnLigne> {
    return dans(this.base, ctx, e, APP, "commande-en-ligne.regler", async (tx) => {
      const rg = await reglagesDe(tx, ctx.compteId, e, { verrou: true });
      const r = { ...lireReglages(rg.enLigne), ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) } as ReglagesEnLigne;
      const souci = verifierReglages(r);
      if (souci) throw invalide("reglages-invalides", souci);
      r.zones = r.zones.map((z) => ({ nom: z.nom.trim(), codesPostaux: z.codesPostaux.map(codePostal), frais: z.frais, ...(z.minimum !== undefined && { minimum: z.minimum }) }));
      await tx.update(venteReglages).set({ enLigne: { ...r } }).where(eq(venteReglages.etablissementId, e));
      await noter(tx, ctx, "commande-en-ligne.reglee", { etablissementId: e, donnees: m as Record<string, unknown> });
      await this.evenements.publier(tx, ctx.compteId, "commande-en-ligne", "commande-en-ligne.ouverture.changee", { etablissementId: e, donnees: { reglages: true } });
      return r;
    });
  }
  /** Met les commandes en ligne en pause (A12-F6) : pour un nombre de minutes, ou jusqu'à ce qu'on reprenne. Les commandes déjà reçues ne changent pas. */
  async pause(ctx: Contexte, e: string, minutes?: number): Promise<{ enPause: boolean; jusqua: Date | null }> {
    if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 24 * 60)) throw invalide("duree-invalide", "Indiquez la durée de la pause en minutes, ou laissez vide pour reprendre vous-même.");
    return this.changerPause(ctx, e, true, minutes ? new Date(Date.now() + minutes * 60000) : null);
  }
  reprendre(ctx: Contexte, e: string) { return this.changerPause(ctx, e, false, null); }
  private async changerPause(ctx: Contexte, e: string, enPauseVoulue: boolean, jusqua: Date | null) {
    return dans(this.base, ctx, e, APP, "commande-en-ligne.traiter", async (tx) => {
      await reglagesDe(tx, ctx.compteId, e, { verrou: true });
      await tx.update(venteReglages).set({ enPause: enPauseVoulue, pauseJusqua: jusqua }).where(eq(venteReglages.etablissementId, e));
      await this.evenements.publier(tx, ctx.compteId, "commande-en-ligne", "commande-en-ligne.ouverture.changee", { etablissementId: e, donnees: { enPause: enPauseVoulue, jusqua: jusqua?.toISOString() ?? null, par: ctx.membreId } });
      return { enPause: enPauseVoulue, jusqua };
    });
  }
  /** Les commandes en ligne payées : celles en cours, et celles terminées ou refusées depuis moins de douze heures. Les plus proches d'abord. */
  async commandes(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, null, async (tx) => {
      const cs = await tx.select().from(commandes).where(and(eq(commandes.etablissementId, e), isNotNull(commandes.jetonSuivi), isNotNull(commandes.payeeLe), sql`(${commandes.fermeeLe} IS NULL OR ${commandes.fermeeLe} > now() - interval '12 hours')`)).orderBy(commandes.prevueLe);
      const ls = cs.length ? await tx.select().from(lignes).where(inArray(lignes.commandeId, cs.map((c) => c.id))).orderBy(lignes.creeLe) : [];
      return cs.map((c) => {
        const miennes = ls.filter((l) => l.commandeId === c.id && l.etat !== "annulee");
        return { id: c.id, numero: c.numero, mode: modeDe(c.canal), etape: etapeDe(c, miennes), prevueLe: c.prevueLe, recueLe: c.payeeLe, client: { nom: c.clientNom, telephone: c.clientTelephone, email: c.clientEmail },
          adresseLivraison: c.adresseLivraison, allergies: c.allergies, raisonRefus: c.raisonRefus, enCuisine: miennes.some((l) => l.etat !== "a-envoyer"),
          lignes: miennes.map((l) => ({ id: l.id, nom: l.nom, quantite: l.quantite, options: l.options.map((x) => x.nom), note: l.note, etat: l.etat })),
          total: miennes.reduce((a, l) => a + l.prixUnitaire * l.quantite, 0), frais: c.fraisLivraison };
      });
    });
  }
  private async enLigneDe(tx: Tx, e: string, commandeId: string): Promise<Commande> {
    const c = await commandeOuverte(tx, e, commandeId);
    if (!c.jetonSuivi || !c.payeeLe) throw introuvable("Cette commande");
    return c;
  }
  /** Accepte une commande (A12-F6). Le client est prévenu, et la commande part en cuisine à l'heure. */
  async accepter(ctx: Contexte, e: string, commandeId: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "commande-en-ligne.traiter", async (tx) => {
      const c = await this.enLigneDe(tx, e, commandeId);
      if (c.accepteeLe) return;
      await this.accepterDans(tx, c, await etablissement(tx, e), lireReglages((await reglagesDe(tx, ctx.compteId, e)).enLigne), ctx.membreId);
    });
  }
  /**
   * Refuse une commande (A12-F6). Elle est remboursée sans action du client (règle A12-R3) : son paiement est marqué remboursé, elle se ferme, et le client est prévenu.
   * Une fois en cuisine, une commande ne se refuse plus : on annule ses plats et on rembourse depuis l'addition, avec le droit qu'il faut.
   */
  async refuser(ctx: Contexte, e: string, commandeId: string, raison?: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "commande-en-ligne.traiter", async (tx) => {
      const c = await this.enLigneDe(tx, e, commandeId);
      const parties = await tx.select({ id: lignes.id }).from(lignes).where(and(eq(lignes.commandeId, c.id), inArray(lignes.etat, ["envoyee", "en-preparation", "prete", "servie"])));
      if (parties.length) throw conflit("deja-en-cuisine", "Cette commande est déjà partie en cuisine. Pour l'annuler, annulez ses plats puis remboursez-la depuis l'addition.");
      const maintenant = new Date(), refusee = { ...c, refuseeLe: maintenant, fermeeLe: maintenant, raisonRefus: raison?.trim().slice(0, 300) || null };
      await tx.update(commandes).set({ refuseeLe: maintenant, fermeeLe: maintenant, raisonRefus: refusee.raisonRefus }).where(eq(commandes.id, c.id));
      const rembourses = await tx.update(paiements).set({ statut: "rembourse", expireLe: null }).where(and(eq(paiements.commandeId, c.id), eq(paiements.statut, "en-cours"))).returning({ id: paiements.id, montant: paiements.montant });
      await noter(tx, ctx, "commande-en-ligne.refusee", { etablissementId: e, cible: commandeId, donnees: { numero: c.numero, raison: refusee.raisonRefus, rembourse: rembourses.reduce((a, p) => a + p.montant, 0) + (rembourses.length ? c.fraisLivraison : 0) } });
      await this.evenements.publier(tx, ctx.compteId, "commande-en-ligne", "commande-en-ligne.commande.refusee", { etablissementId: e, donnees: { commandeId, numero: c.numero, raison: refusee.raisonRefus, par: ctx.membreId } });
      await this.prevenir(tx, refusee, await etablissement(tx, e), "refusee");
    });
  }
  /** La commande est remise : retirée par le client, ou partie en livraison. Elle se ferme, et le client est prévenu. */
  async remettre(ctx: Contexte, e: string, commandeId: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "commande-en-ligne.traiter", async (tx) => {
      await this.enLigneDe(tx, e, commandeId);
      const c = await remettreDans(tx, e, commandeId);
      await this.evenements.publier(tx, ctx.compteId, "commande-en-ligne", "commande-en-ligne.commande.remise", { etablissementId: e, donnees: { commandeId, numero: c.numero, mode: modeDe(c.canal), par: ctx.membreId } });
      await this.prevenir(tx, c, await etablissement(tx, e), modeDe(c.canal) === "livraison" ? "partie" : "retiree");
    });
  }

  // ---------- Ce qui se fait tout seul, à l'heure
  /**
   * À lancer régulièrement (le module HTTP le fait toutes les vingt secondes). Trois choses, pour tous les restaurants :
   * une commande pour plus tard part en cuisine quand il est l'heure de s'y mettre (A12-F8) ; un paiement réussi dont le client n'est pas revenu est pris en compte ;
   * une commande jamais payée est abandonnée au bout d'un quart d'heure, et rend son créneau.
   */
  async tour(maintenant = Date.now()): Promise<{ lancees: number; payees: number; abandonnees: number }> {
    const bilan = { lancees: 0, payees: 0, abandonnees: 0 };
    const attente = (await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, commande_id FROM commandes_en_ligne_a_suivre()`))).rows as { compte_id: string; commande_id: string }[];
    for (const a of attente) {
      try {
        await this.base.pourCompte(a.compte_id, async (tx) => {
          const [c] = await tx.select().from(commandes).where(and(eq(commandes.id, a.commande_id), isNull(commandes.fermeeLe))).for("update");
          if (!c) return;
          if (!c.payeeLe) {
            if ((await this.verifierPaiement(tx, c, await etablissement(tx, c.etablissementId))) === "reussi") { bilan.payees++; return; }
            if (c.ouverteLe.getTime() + ATTENTE_PAIEMENT_MS > maintenant) return;
            await tx.update(commandes).set({ fermeeLe: new Date() }).where(eq(commandes.id, c.id));
            await tx.update(paiements).set({ statut: "echoue", expireLe: null }).where(and(eq(paiements.commandeId, c.id), eq(paiements.statut, "en-cours")));
            bilan.abandonnees++;
          } else if (c.accepteeLe && this.due(c, lireReglages((await reglagesDe(tx, c.compteId, c.etablissementId)).enLigne), maintenant)) { await this.lancerDans(tx, c); bilan.lancees++; }
        });
      } catch (err) { console.error(err); }
    }
    return bilan;
  }
}
