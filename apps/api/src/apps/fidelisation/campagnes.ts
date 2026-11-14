/**
 * Campagnes (A34) : écrire à ses clients, seulement à ceux qui ont accepté le canal, avec toujours le moyen de ne plus rien recevoir.
 * Les règles sont dans campagnes.calcul.ts : ici, on choisit les destinataires, on écrit, on mesure.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { empreinte, nouveauJeton } from "../../socle/securite.js";
import type { FichierClients } from "../accueil/clients.js";
import { normaliserEmail } from "../accueil/contacts.js";
import { fiches } from "../accueil/schema.js";
import { dans, etablissement } from "../salle/outils.js";
import { composer, coutSms, dateLocale, estAnniversaire, jourMoisValide, MODELES_DE_DEPART, peutRecevoir, prenomDe, remplir, segmentsSms } from "./campagnes.calcul.js";
import { campAnniversaires, type CanalCampagne, campCampagnes, campEnvois, campModeles, campReglages, type GroupeCampagne } from "./schema.js";
import { EXEMPLE as TARIFS_D_EXEMPLE, prixSms } from "./tarifs-sms.js";

const APP = { cle: "campagnes", nom: "Les Campagnes" };
const JOUR = 86_400_000;
type Campagne = typeof campCampagnes.$inferSelect;
export interface ReglagesCampagnes { expediteurNom: string | null; adresseReponse: string | null; frequenceMax: number; frequenceJours: number }
export interface CampagneSaisie {
  nom: string; canal: CanalCampagne; groupe: GroupeCampagne; parametre?: number | null; sujet?: string; corps: string; automatique?: boolean; heure?: number; fenetreJours?: number;
}
interface Destinataire { id: string; nom: string; email: string | null; telephone: string | null }

export class Campagnes {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly clients: FichierClients, private readonly urlPublic: string) {}

  // ---------- Les réglages : l'expéditeur et la fréquence maximale par client
  private async reglagesDe(tx: Tx, e: string): Promise<ReglagesCampagnes> {
    const [r] = await tx.select().from(campReglages).where(eq(campReglages.etablissementId, e));
    return r ? { expediteurNom: r.expediteurNom, adresseReponse: r.adresseReponse, frequenceMax: r.frequenceMax, frequenceJours: r.frequenceJours } : { expediteurNom: null, adresseReponse: null, frequenceMax: 2, frequenceJours: 30 };
  }
  async reglages(ctx: Contexte, e: string): Promise<ReglagesCampagnes> { return dans(this.base, ctx, e, APP, "campagnes.voir", (tx) => this.reglagesDe(tx, e)); }
  async regler(ctx: Contexte, e: string, p: Partial<ReglagesCampagnes>): Promise<void> {
    const entier = (x: unknown, min: number, max: number, champ: string, dire: string) => { if (x !== undefined && !(Number.isInteger(x) && (x as number) >= min && (x as number) <= max)) throw invalide(`${champ}-invalide`, dire, { champ }); };
    entier(p.frequenceMax, 1, 50, "frequenceMax", "Le nombre maximal de messages va de 1 à 50.");
    entier(p.frequenceJours, 1, 365, "frequenceJours", "La période va de 1 à 365 jours.");
    const reponse = p.adresseReponse === undefined ? undefined : (p.adresseReponse ?? "").trim() ? normaliserEmail(p.adresseReponse) : null;
    if (reponse === null && (p.adresseReponse ?? "").trim()) throw invalide("email-invalide", "Cette adresse e-mail n'est pas valide. Vérifiez-la.", { champ: "adresseReponse" });
    await dans(this.base, ctx, e, APP, "campagnes.regler", async (tx) => {
      const x = { ...(await this.reglagesDe(tx, e)), ...(p.frequenceMax !== undefined && { frequenceMax: p.frequenceMax }), ...(p.frequenceJours !== undefined && { frequenceJours: p.frequenceJours }),
        ...(p.expediteurNom !== undefined && { expediteurNom: p.expediteurNom?.trim().slice(0, 100) || null }), ...(reponse !== undefined && { adresseReponse: reponse }) };
      await tx.insert(campReglages).values({ compteId: ctx.compteId, etablissementId: e, ...x }).onConflictDoUpdate({ target: campReglages.etablissementId, set: x });
    });
  }

  // ---------- Les modèles (A34-F5) : ceux de départ, et ceux du restaurant
  async modeles(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "campagnes.voir", async (tx) => ({
      depart: MODELES_DE_DEPART, enregistres: await tx.select().from(campModeles).where(eq(campModeles.etablissementId, e)).orderBy(campModeles.nom),
    }));
  }
  async creerModele(ctx: Contexte, e: string, m: { nom: string; canal: CanalCampagne; sujet?: string; corps: string }): Promise<string> {
    const nom = m.nom.trim().slice(0, 100), corps = m.corps.trim();
    if (!nom) throw invalide("nom-manquant", "Donnez un nom à ce modèle.", { champ: "nom" });
    if (!corps) throw invalide("corps-manquant", "Écrivez le message du modèle.", { champ: "corps" });
    if (m.canal !== "email" && m.canal !== "sms") throw invalide("canal-invalide", "Choisissez l'e-mail ou le SMS.", { champ: "canal" });
    return dans(this.base, ctx, e, APP, "campagnes.ecrire", async (tx) => (await tx.insert(campModeles).values({ compteId: ctx.compteId, etablissementId: e, nom, canal: m.canal, sujet: (m.sujet ?? "").trim().slice(0, 200), corps }).returning({ id: campModeles.id }))[0]!.id);
  }
  async supprimerModele(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "campagnes.ecrire", async (tx) => { await tx.delete(campModeles).where(and(eq(campModeles.id, id), eq(campModeles.etablissementId, e))); });
  }

  // ---------- Les anniversaires : le jour et le mois, jamais l'année
  async definirAnniversaire(ctx: Contexte, e: string, ficheId: string, a: { mois: number; jour: number } | null): Promise<void> {
    if (a && !jourMoisValide(a.mois, a.jour)) throw invalide("date-invalide", "Cette date n'existe pas. Indiquez le jour et le mois de l'anniversaire.");
    await dans(this.base, ctx, e, APP, "campagnes.ecrire", async (tx) => {
      const [f] = await tx.select({ id: fiches.id }).from(fiches).where(and(eq(fiches.id, ficheId), eq(fiches.etablissementId, e), sql`${fiches.effaceLe} is null`));
      if (!f) throw introuvable("Cette fiche client");
      if (!a) { await tx.delete(campAnniversaires).where(eq(campAnniversaires.ficheId, ficheId)); return; }
      await tx.insert(campAnniversaires).values({ compteId: ctx.compteId, etablissementId: e, ficheId, ...a }).onConflictDoUpdate({ target: campAnniversaires.ficheId, set: a });
    });
  }

  // ---------- Les groupes de clients, calculés au moment de l'envoi (A34-F2)
  /**
   * Les clients d'un groupe qui peuvent recevoir ce canal : une coordonnée pour ce canal et un accord en cours (règle A34-R1, exigence G-51).
   * Habitués : au moins N visites (réservations arrivées, passages de la file) ou l'étiquette « habitué ». Perdus de vue : une visite au moins, la dernière il y a plus de N mois.
   * Anniversaire : leur jour est aujourd'hui, à l'heure du restaurant.
   */
  private async candidats(tx: Tx, e: string, c: { canal: CanalCampagne; groupe: GroupeCampagne; parametre: number | null }, maintenant: Date, fuseau: string): Promise<Destinataire[]> {
    const visites = sql`((SELECT count(*) FROM resa_reservations r WHERE r.client_id = f.id AND r.etat = 'arrivee') + (SELECT count(*) FROM file_inscriptions i WHERE i.client_id = f.id AND i.etat = 'installee'))`;
    const derniere = sql`greatest((SELECT max(r.debut) FROM resa_reservations r WHERE r.client_id = f.id AND r.etat = 'arrivee'), (SELECT max(i.cree_le) FROM file_inscriptions i WHERE i.client_id = f.id AND i.etat = 'installee'))`;
    const groupe = c.groupe === "habitues" ? sql`AND (${visites} >= ${c.parametre ?? 3} OR EXISTS (SELECT 1 FROM unnest(f.etiquettes) t WHERE lower(t) IN ('habitué', 'habitue')))`
      : c.groupe === "perdus" ? sql`AND ${derniere} IS NOT NULL AND ${derniere} < ${maintenant.toISOString()}::timestamptz - make_interval(months => ${c.parametre ?? 3})`
      : c.groupe === "anniversaire" ? sql`AND EXISTS (SELECT 1 FROM camp_anniversaires a WHERE a.fiche_id = f.id)` : sql``;
    const r = await tx.execute(sql`SELECT f.id, f.nom, f.email, f.telephone, (SELECT a.mois FROM camp_anniversaires a WHERE a.fiche_id = f.id) AS mois, (SELECT a.jour FROM camp_anniversaires a WHERE a.fiche_id = f.id) AS jour
      FROM client_fiches f WHERE f.etablissement_id = ${e}::uuid AND f.efface_le IS NULL
        AND ${c.canal === "email" ? sql`f.email IS NOT NULL` : sql`f.telephone IS NOT NULL`}
        AND coalesce((SELECT k.accord FROM client_consentements k WHERE k.fiche_id = f.id AND k.canal = ${c.canal} ORDER BY k.id DESC LIMIT 1), false)
        ${groupe} ORDER BY f.cree_le, f.id`);
    const aujourdhui = dateLocale(maintenant, fuseau);
    return (r.rows as { id: string; nom: string; email: string | null; telephone: string | null; mois: number | null; jour: number | null }[])
      .filter((x) => c.groupe !== "anniversaire" || (x.mois !== null && x.jour !== null && estAnniversaire(x.mois, x.jour, aujourdhui)))
      .map((x) => ({ id: x.id, nom: x.nom, email: x.email, telephone: x.telephone }));
  }

  /** Qui recevra vraiment la campagne : les candidats moins ceux qui ont déjà reçu cette campagne récemment et ceux qui ont atteint la fréquence maximale. */
  private async preparer(tx: Tx, camp: Campagne, maintenant: Date, fuseau: string) {
    const reglages = await this.reglagesDe(tx, camp.etablissementId), tous = await this.candidats(tx, camp.etablissementId, camp, maintenant, fuseau);
    const fenetre = Math.max(reglages.frequenceJours, camp.renvoiJours ?? 0);
    const envois = tous.length ? await tx.select({ f: campEnvois.ficheId, c: campEnvois.campagneId, le: campEnvois.envoyeLe }).from(campEnvois)
      .where(and(inArray(campEnvois.ficheId, tous.map((t) => t.id)), sql`${campEnvois.envoyeLe} > ${new Date(maintenant.getTime() - fenetre * JOUR).toISOString()}::timestamptz`)) : [];
    const aSaute = { dejaRecus: 0, frequence: 0 }, envoyables: Destinataire[] = [];
    for (const d of tous) {
      const miens = envois.filter((x) => x.f === d.id);
      if (camp.renvoiJours && miens.some((x) => x.c === camp.id && x.le.getTime() > maintenant.getTime() - camp.renvoiJours! * JOUR)) { aSaute.dejaRecus++; continue; }
      if (!peutRecevoir(miens.map((x) => x.le), reglages.frequenceMax, reglages.frequenceJours, maintenant)) { aSaute.frequence++; continue; }
      envoyables.push(d);
    }
    return { reglages, envoyables, candidats: tous.length, ...aSaute };
  }
  private composerPour(camp: Pick<Campagne, "canal" | "corps">, d: Destinataire, restaurant: string, lien: string, reglages: ReglagesCampagnes): string {
    return composer({ canal: camp.canal, restaurant: reglages.expediteurNom || restaurant, prenom: prenomDe(d.nom), corps: camp.corps, lien, adresseReponse: reglages.adresseReponse });
  }

  /** Avant d'envoyer : combien de personnes, et pour un SMS ce que cela coûte (fonction A34-F8). Le prix du SMS est un prix d'exemple tant qu'aucun fournisseur n'est choisi. */
  async estimer(ctx: Contexte, e: string, p: { campagneId: string } | { canal: CanalCampagne; groupe: GroupeCampagne; parametre?: number | null; corps: string; sujet?: string }, maintenant = new Date()) {
    return dans(this.base, ctx, e, APP, "campagnes.voir", async (tx) => {
      const etab = await etablissement(tx, e);
      const camp = "campagneId" in p ? await this.chargerDans(tx, e, p.campagneId) : { id: "", etablissementId: e, canal: p.canal, groupe: p.groupe, parametre: this.parametre(p.groupe, p.parametre ?? null), corps: p.corps, renvoiJours: null } as unknown as Campagne;
      const x = await this.preparer(tx, camp, maintenant, etab.fuseau);
      const lienType = `${this.urlPublic}/desinscription/${"x".repeat(43)}`;
      const segments = camp.canal === "sms" ? x.envoyables.reduce((a, d) => a + segmentsSms(this.composerPour(camp, d, etab.nom, lienType, x.reglages)), 0) : 0;
      const prix = prixSms(etab.pays);
      return { destinataires: x.envoyables.length, candidats: x.candidats, dejaRecus: x.dejaRecus, frequenceAtteinte: x.frequence,
        sms: camp.canal === "sms" ? { segments, prixParSegment: prix, cout: coutSms(1, segments, prix), exemple: TARIFS_D_EXEMPLE as boolean } : null };
    });
  }

  // ---------- Écrire une campagne
  private parametre(groupe: GroupeCampagne, p: number | null): number | null {
    if (groupe === "habitues") return p ?? 3;
    if (groupe === "perdus") return p ?? 3;
    return null;
  }
  async creer(ctx: Contexte, e: string, c: CampagneSaisie): Promise<string> {
    const nom = c.nom.trim().slice(0, 120), corps = c.corps.trim(), sujet = (c.sujet ?? "").trim().slice(0, 200);
    if (!nom) throw invalide("nom-manquant", "Donnez un nom à cette campagne.", { champ: "nom" });
    if (c.canal !== "email" && c.canal !== "sms") throw invalide("canal-invalide", "Choisissez l'e-mail ou le SMS.", { champ: "canal" });
    if (!["habitues", "perdus", "anniversaire", "tous"].includes(c.groupe)) throw invalide("groupe-invalide", "Choisissez les clients à qui écrire.", { champ: "groupe" });
    if (!corps) throw invalide("corps-manquant", "Écrivez le message.", { champ: "corps" });
    if (c.canal === "email" && !sujet) throw invalide("sujet-manquant", "Donnez un objet à l'e-mail.", { champ: "sujet" });
    if (c.canal === "sms" && corps.length > 300) throw invalide("sms-trop-long", "Un SMS de campagne est limité à 300 caractères. Raccourcissez le message.", { champ: "corps" });
    if (c.parametre !== undefined && c.parametre !== null && (!Number.isInteger(c.parametre) || c.parametre < 1 || c.parametre > 120)) throw invalide("parametre-invalide", "Indiquez un nombre entier, de 1 à 120.", { champ: "parametre" });
    if (c.automatique && c.groupe !== "anniversaire" && c.groupe !== "perdus") throw invalide("automatique-impossible", "Une campagne automatique concerne les anniversaires ou les clients perdus de vue. Pour les autres groupes, programmez un envoi.", { champ: "automatique" });
    if (c.heure !== undefined && !(Number.isInteger(c.heure) && c.heure >= 0 && c.heure <= 23)) throw invalide("heure-invalide", "L'heure d'envoi va de 0 à 23.", { champ: "heure" });
    if (c.fenetreJours !== undefined && !(Number.isInteger(c.fenetreJours) && c.fenetreJours >= 1 && c.fenetreJours <= 60)) throw invalide("fenetre-invalide", "La période de mesure va de 1 à 60 jours.", { champ: "fenetreJours" });
    return dans(this.base, ctx, e, APP, "campagnes.ecrire", async (tx) => (await tx.insert(campCampagnes).values({
      compteId: ctx.compteId, etablissementId: e, nom, canal: c.canal, groupe: c.groupe, parametre: this.parametre(c.groupe, c.parametre ?? null), sujet, corps, automatique: !!c.automatique,
      heure: c.heure ?? 10, renvoiJours: c.automatique ? (c.groupe === "anniversaire" ? 365 : 180) : null, fenetreJours: c.fenetreJours ?? 7, par: ctx.membreId,
    }).returning({ id: campCampagnes.id }))[0]!.id);
  }
  private async chargerDans(tx: Tx, e: string, id: string, verrou = false): Promise<Campagne> {
    const q = tx.select().from(campCampagnes).where(and(eq(campCampagnes.id, id), eq(campCampagnes.etablissementId, e)));
    const [c] = verrou ? await q.for("update") : await q;
    if (!c) throw introuvable("Cette campagne");
    return c;
  }
  /** Programme l'envoi à une date : il part au premier passage de tour() après cette heure, sans action du gérant. */
  async programmer(ctx: Contexte, e: string, id: string, quand: Date): Promise<void> {
    if (!(quand instanceof Date) || Number.isNaN(quand.getTime()) || quand.getTime() <= Date.now()) throw invalide("date-passee", "Choisissez une date et une heure à venir.", { champ: "quand" });
    await dans(this.base, ctx, e, APP, "campagnes.ecrire", async (tx) => {
      const c = await this.chargerDans(tx, e, id, true);
      if (c.automatique) throw conflit("campagne-automatique", "Une campagne automatique s'active : elle n'a pas de date d'envoi.");
      if (c.etat !== "brouillon" && c.etat !== "programmee") throw conflit("etat-invalide", "Cette campagne est déjà partie ou annulée.");
      await tx.update(campCampagnes).set({ etat: "programmee", programmeeLe: quand }).where(eq(campCampagnes.id, id));
      await noter(tx, ctx, "campagne.programmee", { etablissementId: e, cible: c.nom, donnees: { quand: quand.toISOString() } });
    });
  }
  /** Envoie tout de suite. Le résultat dit combien de messages sont partis et pourquoi les autres clients n'en reçoivent pas. */
  async envoyer(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APP, "campagnes.ecrire", async (tx) => {
      const c = await this.chargerDans(tx, e, id, true);
      if (c.automatique) throw conflit("campagne-automatique", "Une campagne automatique s'active : elle part toute seule.");
      if (c.etat !== "brouillon" && c.etat !== "programmee") throw conflit("etat-invalide", "Cette campagne est déjà partie ou annulée.");
      const maintenant = new Date();
      await tx.update(campCampagnes).set({ etat: "envoyee", envoyeeLe: maintenant }).where(eq(campCampagnes.id, id));
      const r = await this.envoyerDans(tx, { ...c, etat: "envoyee" }, maintenant, ctx.membreId);
      await noter(tx, ctx, "campagne.envoyee", { etablissementId: e, cible: c.nom, donnees: { ...r } });
      return r;
    });
  }
  /** Active ou met en pause une campagne automatique. */
  async activer(ctx: Contexte, e: string, id: string): Promise<void> { await this.changerEtat(ctx, e, id, "active"); }
  async mettreEnPause(ctx: Contexte, e: string, id: string): Promise<void> { await this.changerEtat(ctx, e, id, "en-pause"); }
  private async changerEtat(ctx: Contexte, e: string, id: string, vers: "active" | "en-pause") {
    await dans(this.base, ctx, e, APP, "campagnes.ecrire", async (tx) => {
      const c = await this.chargerDans(tx, e, id, true);
      if (!c.automatique) throw conflit("campagne-manuelle", "Seule une campagne automatique s'active ou se met en pause. Celle-ci s'envoie ou se programme.");
      if (!["brouillon", "active", "en-pause"].includes(c.etat)) throw conflit("etat-invalide", "Cette campagne est annulée.");
      await tx.update(campCampagnes).set({ etat: vers }).where(eq(campCampagnes.id, id));
      await noter(tx, ctx, vers === "active" ? "campagne.activee" : "campagne.en-pause", { etablissementId: e, cible: c.nom });
    });
  }
  async annuler(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "campagnes.ecrire", async (tx) => {
      const c = await this.chargerDans(tx, e, id, true);
      if (c.etat === "envoyee" || c.etat === "annulee") throw conflit("etat-invalide", "Cette campagne est déjà partie ou annulée.");
      await tx.update(campCampagnes).set({ etat: "annulee" }).where(eq(campCampagnes.id, id));
    });
  }

  /**
   * Écrit les messages d'une campagne. Chaque destinataire est revérifié à cet instant, dans la même transaction (accord du canal, fréquence) : un client qui vient de se désinscrire n'est pas écrit.
   * Chaque message porte son propre lien de désinscription.
   */
  private async envoyerDans(tx: Tx, camp: Campagne, maintenant: Date, par: string | null) {
    const etab = await etablissement(tx, camp.etablissementId);
    // deux passages en même temps sur la même campagne se suivent : le second voit les envois du premier
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`camp:${camp.id}`}))`);
    const x = await this.preparer(tx, camp, maintenant, etab.fuseau);
    let envoyes = 0, sansAccord = 0;
    for (const d of x.envoyables) {
      if (!(await this.clients.accordDans(tx, d.id, camp.canal))) { sansAccord++; continue; }
      const adresse = camp.canal === "email" ? d.email : d.telephone;
      if (!adresse) continue;
      const j = nouveauJeton();
      await tx.insert(campEnvois).values({ compteId: camp.compteId, etablissementId: camp.etablissementId, campagneId: camp.id, ficheId: d.id, canal: camp.canal, envoyeLe: maintenant, lienEmpreinte: j.empreinte });
      const restaurant = x.reglages.expediteurNom || etab.nom;
      await this.messagerie.ecrire(tx, { canal: camp.canal, destinataire: adresse, expediteur: restaurant, modele: "campagne", compteId: camp.compteId,
        sujet: remplir(camp.sujet, { prenom: prenomDe(d.nom), restaurant }), corps: this.composerPour(camp, d, etab.nom, `${this.urlPublic}/desinscription/${j.jeton}`, x.reglages) });
      envoyes++;
    }
    if (envoyes > 0 || !camp.automatique)
      await this.evenements.publier(tx, camp.compteId, "campagnes", "campagnes.campagne.envoyee", { etablissementId: camp.etablissementId, donnees: { campagneId: camp.id, envoyes, groupe: camp.groupe, canal: camp.canal, ...(par && { par }) } });
    return { envoyes, candidats: x.candidats, dejaRecus: x.dejaRecus, frequenceAtteinte: x.frequence, sansAccord };
  }

  /**
   * Le passage régulier, à appeler chaque minute : envoie les campagnes programmées dont l'heure est venue, et fait tourner les campagnes automatiques (anniversaire, perdus de vue)
   * sans que le gérant n'ait rien à faire (critère A34-C1). Une campagne automatique n'écrit pas avant son heure, et jamais deux fois au même client dans le délai de renvoi.
   */
  async tour(maintenant = new Date()): Promise<{ campagnes: number; messages: number }> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, campagne_id FROM camp_a_traiter(${maintenant.toISOString()}::timestamptz)`));
    let campagnes = 0, messages = 0;
    for (const x of r.rows as { compte_id: string; etablissement_id: string; campagne_id: string }[]) {
      try {
        const n = await this.base.pourCompte(x.compte_id, async (tx) => {
          await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom);
          const [c] = await tx.select().from(campCampagnes).where(eq(campCampagnes.id, x.campagne_id)).for("update", { skipLocked: true });
          if (!c) return null;
          if (c.etat === "programmee" && c.programmeeLe && c.programmeeLe <= maintenant) {
            await tx.update(campCampagnes).set({ etat: "envoyee", envoyeeLe: maintenant }).where(eq(campCampagnes.id, c.id));
            return this.envoyerDans(tx, { ...c, etat: "envoyee" }, maintenant, null);
          }
          if (c.etat === "active" && c.automatique) {
            const etab = await etablissement(tx, c.etablissementId);
            if (dateLocale(maintenant, etab.fuseau).heure < c.heure) return null;
            const r = await this.envoyerDans(tx, c, maintenant, null);
            return r.envoyes > 0 ? r : null; // une campagne automatique qui n'a personne à qui écrire n'a rien fait
          }
          return null;
        });
        if (n) { campagnes++; messages += n.envoyes; }
      } catch (err) { console.error(err); }
    }
    return { campagnes, messages };
  }

  // ---------- Voir les campagnes et leur résultat (A34-F4, règle A34-R3)
  async liste(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "campagnes.voir", async (tx) => {
      const cs = await tx.select().from(campCampagnes).where(eq(campCampagnes.etablissementId, e)).orderBy(desc(campCampagnes.creeLe));
      const n = await tx.select({ c: campEnvois.campagneId, n: sql<number>`count(*)::int` }).from(campEnvois).where(eq(campEnvois.etablissementId, e)).groupBy(campEnvois.campagneId);
      return cs.map((c) => ({ id: c.id, nom: c.nom, canal: c.canal, groupe: c.groupe, etat: c.etat, automatique: c.automatique, programmeeLe: c.programmeeLe, envoyeeLe: c.envoyeeLe, envoyes: n.find((x) => x.c === c.id)?.n ?? 0 }));
    });
  }
  /**
   * Ce que la campagne a rapporté : les réservations prises par ses destinataires dans les jours qui suivent le message (annulées exclues), et ce qu'ils ont dépensé quand la visite est enregistrée.
   * Les ouvertures de l'e-mail ne sont pas mesurées : le message est du texte simple, sans image de suivi.
   */
  async resultats(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APP, "campagnes.voir", async (tx) => {
      const c = await this.chargerDans(tx, e, id);
      const g = await tx.execute(sql`SELECT count(DISTINCT fiche_id)::int AS destinataires, count(*)::int AS messages FROM camp_envois WHERE campagne_id = ${id}::uuid`);
      const r = await tx.execute(sql`SELECT count(*)::int AS reservations, count(*) FILTER (WHERE etat = 'arrivee')::int AS venues, coalesce(sum(depense), 0)::int AS chiffre_affaires, coalesce(sum(couverts), 0)::int AS couverts FROM (
          SELECT DISTINCT ON (r.id) r.id, r.etat, r.depense, r.couverts FROM camp_envois en
          JOIN resa_reservations r ON r.client_id = en.fiche_id AND r.cree_le >= en.envoye_le AND r.cree_le < en.envoye_le + make_interval(days => ${c.fenetreJours}) AND r.etat <> 'annulee'
          WHERE en.campagne_id = ${id}::uuid ORDER BY r.id) x`);
      const d = await tx.execute(sql`SELECT count(DISTINCT en.fiche_id)::int AS n FROM camp_envois en WHERE en.campagne_id = ${id}::uuid AND EXISTS (
          SELECT 1 FROM client_consentements k WHERE k.fiche_id = en.fiche_id AND k.canal = en.canal AND k.accord = false AND k.source = 'desinscription' AND k.le >= en.envoye_le)`);
      const a = g.rows[0] as { destinataires: number; messages: number }, b = r.rows[0] as { reservations: number; venues: number; chiffre_affaires: number; couverts: number }, z = d.rows[0] as { n: number };
      return { campagne: { id: c.id, nom: c.nom, etat: c.etat, canal: c.canal, groupe: c.groupe, fenetreJours: c.fenetreJours }, destinataires: a.destinataires, messages: a.messages, ouvertures: null as null,
        reservations: b.reservations, reservationsVenues: b.venues, couverts: b.couverts, chiffreAffaires: b.chiffre_affaires, desinscrits: z.n };
    });
  }

  // ---------- Côté client : se désinscrire avec le lien du message, sans compte (A34-F7, règle A34-R2)
  /** Le lien marche même si l'app est coupée dans l'établissement : on ne retient jamais un client qui veut ne plus rien recevoir. */
  private async parLien<T>(jeton: string, fn: (tx: Tx, o: { compteId: string; etablissementId: string; ficheId: string; canal: CanalCampagne }) => Promise<T>): Promise<T> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, fiche_id, canal FROM camp_desinscription_du_lien(${empreinte(jeton)})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; fiche_id: string; canal: CanalCampagne } | undefined;
    if (!x) throw introuvable("Cette page");
    return this.base.pourCompte(x.compte_id, (tx) => fn(tx, { compteId: x.compte_id, etablissementId: x.etablissement_id, ficheId: x.fiche_id, canal: x.canal }));
  }
  async pageDesinscription(jeton: string) {
    return this.parLien(jeton, async (tx, o) => ({ restaurant: (await etablissement(tx, o.etablissementId)).nom, canal: o.canal, dejaFait: !(await this.clients.accordDans(tx, o.ficheId, o.canal)) }));
  }
  /** Prend effet tout de suite : l'accord du canal est retiré dans la même transaction, et chaque envoi revérifie l'accord. Les messages déjà remis au transport ne peuvent plus être rappelés. */
  async desinscrire(jeton: string) {
    return this.parLien(jeton, async (tx, o) => {
      const etab = await etablissement(tx, o.etablissementId);
      if (await this.clients.accordDans(tx, o.ficheId, o.canal)) {
        await this.clients.consentirDans(tx, o.compteId, o.ficheId, o.canal, false, "desinscription");
        await this.evenements.publier(tx, o.compteId, "campagnes", "campagnes.client.desinscrit", { etablissementId: o.etablissementId, donnees: { ficheId: o.ficheId, canal: o.canal } });
        await noter(tx, { compteId: o.compteId }, "client.desinscrit", { etablissementId: o.etablissementId, cible: o.ficheId, donnees: { canal: o.canal } });
      }
      return { desinscrit: true as const, restaurant: etab.nom, canal: o.canal };
    });
  }
}
