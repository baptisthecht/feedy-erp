/**
 * La File d'attente (A16) : accueillir sans réservation. Le client s'inscrit sur place (par l'équipe) ou en scannant un code (sans compte),
 * suit sa place depuis son téléphone, et il est prévenu dès qu'une table de sa taille se libère. Le calcul du temps d'attente est dans creneaux.ts.
 */
import { and, eq, gt, inArray, lt, sql } from "drizzle-orm";
import type { Fermeture, Horaires } from "@feedy/core";
import { ouverture } from "@feedy/core";
import type { Base, Tx } from "../../socle/base/base.js";
import type { etablissements } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide, Refus } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { empreinte, nouveauJeton } from "../../socle/securite.js";
import { dans, etablissement } from "../salle/outils.js";
import type { Plan } from "../salle/plan.js";
import type { FichierClients } from "./clients.js";
import { attenteEstimee, dureeDuRepas, lireReglagesFile, lireReglagesReservations, type TableEnSalle } from "./creneaux.js";
import { APPS, enPublic, identifiantPublic, type Lieu, momentDans, texte } from "./outils.js";
import { inscriptions } from "./schema.js";

type Etablissement = typeof etablissements.$inferSelect;
type Inscription = typeof inscriptions.$inferSelect;
export interface InscriptionSaisie { nom: string; couverts: number; telephone?: string | null; /** Le client accepte d'être prévenu par SMS. Sans cet accord, aucun SMS ne part. */ accordSms?: boolean }
interface Situation { tables: (TableEnSalle & { nom: string })[]; enAttente: Inscription[]; prevenues: Inscription[]; durees: number[] }

const suiviInvalide = () => new Refus(404, "suivi-invalide", "Cette place dans la file est introuvable. Inscrivez-vous à nouveau, ou adressez-vous à l'accueil.");

export class FileAttente {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly fiches: FichierClients, private readonly plan: Plan, private readonly urlPublic: string) {
    // Un serveur ouvre la table du client qu'on vient d'installer : elle n'a plus besoin d'être tenue pour lui.
    evenements.ecouter("file-d-attente", "plan-de-salle.table.ouverte", async (tx, e) => {
      const { tableId } = e.donnees as { tableId?: string };
      if (tableId && e.etablissementId) await tx.update(inscriptions).set({ tableId: null }).where(and(eq(inscriptions.etablissementId, e.etablissementId), eq(inscriptions.etat, "installee"), eq(inscriptions.tableId, tableId)));
    });
    // Une table se libère : le premier groupe de la bonne taille est prévenu aussitôt (critère A16-C1).
    evenements.ecouter("file-d-attente", "plan-de-salle.table.liberee", async (tx, e) => {
      if (!e.etablissementId) return;
      const etab = await etablissement(tx, e.etablissementId);
      await this.expirerDans(tx, etab);
      await this.proposerDans(tx, etab);
    });
  }

  // ---------- Ce qui sert aux deux côtés

  /** La salle et la file à cet instant : les tables (libres, occupées depuis combien de temps, ou tenues pour un client prévenu), qui attend, et le rythme réel des derniers repas. */
  private async situation(tx: Tx, e: Etablissement): Promise<Situation> {
    const enCours = await tx.select().from(inscriptions).where(and(eq(inscriptions.etablissementId, e.id), inArray(inscriptions.etat, ["en-attente", "prevenue"]))).orderBy(inscriptions.creeLe, inscriptions.id);
    const prevenues = enCours.filter((i) => i.etat === "prevenue");
    // une table est tenue pour le client prévenu, puis un quart d'heure pour celui qu'on vient d'installer, le temps qu'un serveur l'ouvre
    const installees = await tx.select({ tableId: inscriptions.tableId }).from(inscriptions).where(and(eq(inscriptions.etablissementId, e.id), eq(inscriptions.etat, "installee"), gt(inscriptions.termineeLe, new Date(Date.now() - 15 * 60_000))));
    const tenues = new Set([...prevenues, ...installees].map((i) => i.tableId));
    // l'état des tables vient du Plan de salle, qui connaît aussi les tables regroupées
    const tables = (await this.plan.etat(tx, e.id)).tables.map((t) => ({ id: t.id, nom: t.nom, places: t.places, occupeeDepuis: t.commande ? t.commande.minutes : tenues.has(t.id) ? 0 : null }));
    // le rythme réel : la durée des repas terminés ces quatre dernières semaines (règle A16-R1)
    const r = await tx.execute(sql`SELECT (extract(epoch FROM fermee_le - ouverte_le) / 60)::int AS minutes FROM commandes
      WHERE etablissement_id = ${e.id}::uuid AND table_id IS NOT NULL AND fermee_le > now() - interval '28 days' AND fermee_le - ouverte_le >= interval '5 minutes' ORDER BY fermee_le DESC LIMIT 200`);
    return { tables, enAttente: enCours.filter((i) => i.etat === "en-attente"), prevenues, durees: (r.rows as { minutes: number }[]).map((x) => x.minutes) };
  }
  /** La place d'un groupe (1 = le prochain) et son temps d'attente estimé, en minutes. */
  private rang(s: Situation, i: Inscription): { position: number; attenteEstimee: number | null } {
    if (i.etat !== "en-attente") return { position: 0, attenteEstimee: i.etat === "prevenue" ? 0 : null };
    const n = s.enAttente.findIndex((x) => x.id === i.id);
    return { position: n + 1, attenteEstimee: attenteEstimee({ couverts: i.couverts, devant: s.enAttente.slice(0, n).map((x) => x.couverts), tables: s.tables, dureesReelles: s.durees }) };
  }
  /** Une table libre maintenant, mais réservée avant la fin d'un repas commencé maintenant, n'est pas proposée à la file. */
  private async reserveeBientot(tx: Tx, e: Etablissement, tableId: string, couverts: number): Promise<boolean> {
    const duree = dureeDuRepas(lireReglagesReservations(e.reglages.reservations), couverts);
    const r = await tx.execute(sql`SELECT 1 FROM resa_reservations WHERE table_id = ${tableId}::uuid AND etat = 'confirmee' AND debut < now() + make_interval(mins => ${duree}::int) AND fin > now() LIMIT 1`);
    return r.rows.length > 0;
  }
  /** Prévient un groupe que sa table est prête : la table lui est tenue le temps du délai, et le SMS est écrit s'il a donné son accord (fonction A16-F3). */
  private async prevenirDans(tx: Tx, e: Etablissement, i: Inscription, t: { id: string; nom: string }): Promise<void> {
    const delai = lireReglagesFile(e.reglages.fileAttente).delaiMinutes;
    await tx.update(inscriptions).set({ etat: "prevenue", tableId: t.id, prevenueLe: new Date(), expireLe: new Date(Date.now() + delai * 60_000) }).where(eq(inscriptions.id, i.id));
    if (i.telephone && (await this.fiches.accordDans(tx, i.clientId, "sms")))
      await this.messagerie.ecrire(tx, { canal: "sms", destinataire: i.telephone, expediteur: e.nom, sujet: "Votre table est prête", modele: "file-table-prete", compteId: e.compteId,
        corps: `${e.nom} : votre table est prête. Présentez-vous à l'accueil dans les ${delai} minutes. Passé ce délai, elle est proposée au groupe suivant.` });
    await this.evenements.publier(tx, e.compteId, "file-d-attente", "file-d-attente.client.prevenu", { etablissementId: e.id, donnees: { inscriptionId: i.id, nom: i.nom, couverts: i.couverts, tableId: t.id, table: t.nom } });
  }
  /** Propose les tables libres aux groupes qui attendent, dans l'ordre d'arrivée : à chacun la plus petite table libre assez grande (fonction A16-F7). */
  private async proposerDans(tx: Tx, e: Etablissement): Promise<void> {
    const s = await this.situation(tx, e);
    if (!s.enAttente.length) return;
    const libres = s.tables.filter((t) => t.occupeeDepuis === null).sort((a, b) => a.places - b.places);
    for (const i of s.enAttente)
      for (const t of libres) {
        if (t.places < i.couverts || (await this.reserveeBientot(tx, e, t.id, i.couverts))) continue;
        await this.prevenirDans(tx, e, i, t);
        libres.splice(libres.indexOf(t), 1);
        break;
      }
  }
  /** Un client prévenu qui ne s'est pas présenté dans le délai laisse sa place : sa table est proposée au suivant (règle A16-R2). */
  private async expirerDans(tx: Tx, e: Etablissement): Promise<number> {
    const passees = await tx.select().from(inscriptions).where(and(eq(inscriptions.etablissementId, e.id), eq(inscriptions.etat, "prevenue"), lt(inscriptions.expireLe, new Date()))).for("update");
    for (const i of passees) {
      await tx.update(inscriptions).set({ etat: "expiree", termineeLe: new Date() }).where(eq(inscriptions.id, i.id));
      await this.evenements.publier(tx, e.compteId, "file-d-attente", "file-d-attente.inscription.terminee", { etablissementId: e.id, donnees: { inscriptionId: i.id, etat: "expiree", tableId: i.tableId } });
    }
    if (passees.length) await this.proposerDans(tx, e);
    return passees.length;
  }

  private async inscrireDans(tx: Tx, e: Etablissement, p: InscriptionSaisie, o: { origine: "equipe" | "client" }): Promise<{ id: string; suivi: string }> {
    const nom = texte(p.nom, 80), r = lireReglagesFile(e.reglages.fileAttente);
    if (!nom) throw invalide("nom-manquant", "Indiquez un nom, pour qu'on puisse vous appeler.");
    if (!Number.isInteger(p.couverts) || p.couverts < 1) throw invalide("couverts-invalides", "Indiquez le nombre de personnes.");
    if (p.couverts > r.groupeMax) throw invalide("groupe-trop-grand", `La file d'attente accueille des groupes de ${r.groupeMax} personnes au plus. Pour un groupe plus grand, adressez-vous à l'accueil.`, { groupeMax: r.groupeMax });
    const { telephone } = this.fiches.coordonnees({ telephone: p.telephone }, e.pays);
    if (o.origine === "client") {
      const m = await momentDans(tx, e.id);
      if (ouverture(e.reglages.horaires as Horaires | undefined, e.reglages.fermetures as Fermeture[] | undefined, { date: m.aujourdhui, jour: m.jour, heure: m.heure })?.ouvert === false)
        throw conflit("ferme", "Le restaurant est fermé pour le moment. Revenez pendant un service.");
    }
    // les inscriptions d'un établissement passent l'une après l'autre : l'ordre d'arrivée est sûr
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`file:${e.id}`}))`);
    await this.expirerDans(tx, e);
    const s = await this.situation(tx, e);
    if (!s.tables.some((t) => t.places >= p.couverts)) throw conflit("aucune-table", `Aucune table n'accueille ${p.couverts} personnes. Adressez-vous à l'accueil.`);
    if (telephone && [...s.enAttente, ...s.prevenues].some((i) => i.telephone === telephone)) throw conflit("deja-inscrit", "Ce numéro est déjà dans la file. Gardez la page de suivi ouverte, ou adressez-vous à l'accueil.");
    // sans téléphone, le client reste anonyme : pas de fiche (règle A33-R5)
    const fiche = await this.fiches.retrouverDans(tx, { compteId: e.compteId, etablissementId: e.id, pays: e.pays }, { nom, telephone });
    if (fiche && typeof p.accordSms === "boolean") await this.fiches.consentirDans(tx, e.compteId, fiche.id, "sms", p.accordSms, o.origine === "client" ? "file-d-attente" : "equipe");
    const jeton = nouveauJeton();
    const [n] = await tx.insert(inscriptions).values({ compteId: e.compteId, etablissementId: e.id, clientId: fiche?.id ?? null, nom, couverts: p.couverts, telephone, origine: o.origine, suiviEmpreinte: jeton.empreinte }).returning({ id: inscriptions.id });
    await this.evenements.publier(tx, e.compteId, "file-d-attente", "file-d-attente.inscription.creee", { etablissementId: e.id, donnees: { inscriptionId: n!.id, nom, couverts: p.couverts, origine: o.origine } });
    return { id: n!.id, suivi: jeton.jeton };
  }
  /** Termine une inscription : installée ou annulée. Si une table lui était tenue et qu'elle n'en veut plus, elle est proposée au suivant. */
  private async terminerDans(tx: Tx, e: Etablissement, i: Inscription, etat: "installee" | "annulee"): Promise<void> {
    if (i.etat !== "en-attente" && i.etat !== "prevenue") throw conflit("inscription-terminee", "Cette inscription est déjà terminée.");
    await tx.update(inscriptions).set({ etat, termineeLe: new Date() }).where(eq(inscriptions.id, i.id));
    await this.evenements.publier(tx, e.compteId, "file-d-attente", "file-d-attente.inscription.terminee", { etablissementId: e.id, donnees: { inscriptionId: i.id, etat, tableId: i.tableId } });
    if (etat === "annulee" && i.etat === "prevenue") await this.proposerDans(tx, e);
  }

  // ---------- Côté équipe

  /** L'adresse à mettre dans le code que les clients scannent à l'entrée (fonction A16-F1). */
  async adresse(ctx: Contexte, e: string): Promise<{ jeton: string; url: string }> {
    return dans(this.base, ctx, e, APPS.file, null, async (tx) => {
      const jeton = await identifiantPublic(tx, { compteId: ctx.compteId, etablissementId: e });
      return { jeton, url: `${this.urlPublic}/r/${jeton}/file` };
    });
  }
  private async vue(tx: Tx, e: Etablissement, s: Situation, i: Inscription) {
    const t = s.tables.find((x) => x.id === i.tableId), resume = i.clientId ? (await this.fiches.resumesDans(tx, [i.clientId], lireReglagesReservations(e.reglages.reservations).absencesSignalees)).get(i.clientId) ?? null : null;
    return { id: i.id, nom: i.nom, couverts: i.couverts, telephone: i.telephone, origine: i.origine, etat: i.etat, ...this.rang(s, i), depuis: Math.floor((Date.now() - i.creeLe.getTime()) / 60000),
      table: t ? { id: t.id, nom: t.nom } : null, prevenueLe: i.prevenueLe, expireLe: i.expireLe, client: resume };
  }
  /** La liste du jour côté salle : les clients prévenus (leur table et leur délai), puis ceux qui attendent, dans l'ordre (fonction A16-F4). */
  async liste(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.file, null, async (tx) => {
      const etab = await etablissement(tx, e);
      await this.expirerDans(tx, etab);
      const s = await this.situation(tx, etab);
      const termines = await tx.execute(sql`SELECT etat, count(*)::int AS n FROM file_inscriptions WHERE etablissement_id = ${e}::uuid AND etat IN ('installee', 'annulee', 'expiree')
        AND (cree_le AT TIME ZONE ${etab.fuseau})::date = (now() AT TIME ZONE ${etab.fuseau})::date GROUP BY etat`);
      const compte = (etat: string) => (termines.rows as { etat: string; n: number }[]).find((x) => x.etat === etat)?.n ?? 0;
      const prevenus = [], attente = [];
      for (const i of s.prevenues) prevenus.push(await this.vue(tx, etab, s, i));
      for (const i of s.enAttente) attente.push(await this.vue(tx, etab, s, i));
      return { prevenus, attente, tablesLibres: s.tables.filter((t) => t.occupeeDepuis === null).map((t) => ({ id: t.id, nom: t.nom, places: t.places })),
        aujourdhui: { installes: compte("installee"), annules: compte("annulee"), expires: compte("expiree") } };
    });
  }
  /** L'équipe inscrit un client qui arrive. Le téléphone est facultatif : sans lui, le client sera appelé à voix haute. */
  async inscrire(ctx: Contexte, e: string, p: InscriptionSaisie) {
    return dans(this.base, ctx, e, APPS.file, "file-d-attente.gerer", async (tx) => {
      const etab = await etablissement(tx, e), { id } = await this.inscrireDans(tx, etab, p, { origine: "equipe" });
      return this.vue(tx, etab, await this.situation(tx, etab), await this.inscription(tx, e, id));
    });
  }
  private async inscription(tx: Tx, e: string, id: string): Promise<Inscription> {
    const [i] = await tx.select().from(inscriptions).where(and(eq(inscriptions.id, id), eq(inscriptions.etablissementId, e))).for("update");
    if (!i) throw introuvable("Cette inscription");
    return i;
  }
  /** L'équipe prévient elle-même un groupe : pour la table qu'elle choisit, ou la plus petite table libre assez grande. */
  async prevenir(ctx: Contexte, e: string, id: string, tableId?: string) {
    return dans(this.base, ctx, e, APPS.file, "file-d-attente.gerer", async (tx) => {
      const etab = await etablissement(tx, e), i = await this.inscription(tx, e, id);
      if (i.etat !== "en-attente") throw conflit("inscription-terminee", i.etat === "prevenue" ? "Ce client est déjà prévenu." : "Cette inscription est déjà terminée.");
      const s = await this.situation(tx, etab), libres = s.tables.filter((t) => t.occupeeDepuis === null).sort((a, b) => a.places - b.places);
      const t = tableId ? s.tables.find((x) => x.id === tableId) : libres.find((x) => x.places >= i.couverts);
      if (!t) throw tableId ? introuvable("Cette table") : conflit("aucune-table-libre", `Aucune table libre n'accueille ${i.couverts} personnes pour le moment.`);
      if (t.occupeeDepuis !== null) throw conflit("table-occupee", `La table ${t.nom} n'est pas libre. Choisissez-en une autre.`);
      await this.prevenirDans(tx, etab, i, t);
      return this.vue(tx, etab, await this.situation(tx, etab), await this.inscription(tx, e, id));
    });
  }
  /** Le client est à table : il sort de la file. */
  async installer(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.file, "file-d-attente.gerer", async (tx) => this.terminerDans(tx, await etablissement(tx, e), await this.inscription(tx, e, id), "installee"));
  }
  async annuler(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.file, "file-d-attente.gerer", async (tx) => this.terminerDans(tx, await etablissement(tx, e), await this.inscription(tx, e, id), "annulee"));
  }

  // ---------- Côté clients : pas de compte

  /** Avant de s'inscrire : combien de groupes attendent, et le temps d'attente estimé pour un groupe de cette taille (fonction A16-F2). */
  async apercu(jeton: string, couverts = 2) {
    return enPublic(this.base, jeton, APPS.file, async (tx, l) => {
      const e = await etablissement(tx, l.etablissementId);
      await this.expirerDans(tx, e);
      const s = await this.situation(tx, e), n = Number.isInteger(couverts) && couverts >= 1 ? couverts : 2;
      return { restaurant: { nom: e.nom, teinte: e.teinteClients, logo: e.logo }, groupes: s.enAttente.length, couverts: n, groupeMax: lireReglagesFile(e.reglages.fileAttente).groupeMax,
        attenteEstimee: attenteEstimee({ couverts: n, devant: s.enAttente.map((i) => i.couverts), tables: s.tables, dureesReelles: s.durees }) };
    });
  }
  /** Le client s'inscrit en scannant le code. Il reçoit de quoi suivre sa place depuis son téléphone. */
  async inscrireEnLigne(jeton: string, p: InscriptionSaisie) {
    return enPublic(this.base, jeton, APPS.file, async (tx, l) => {
      const e = await etablissement(tx, l.etablissementId), { id, suivi } = await this.inscrireDans(tx, e, p, { origine: "client" });
      const [i] = await tx.select().from(inscriptions).where(eq(inscriptions.id, id));
      return { suivi, ...this.vuePublique(e, await this.situation(tx, e), i!) };
    });
  }
  private vuePublique(e: Etablissement, s: Situation, i: Inscription) {
    const rang = this.rang(s, i);
    return { nom: i.nom, couverts: i.couverts, etat: i.etat, position: rang.position, devant: Math.max(0, rang.position - 1), attenteEstimee: rang.attenteEstimee,
      table: i.etat === "prevenue" ? s.tables.find((t) => t.id === i.tableId)?.nom ?? null : null, expireLe: i.etat === "prevenue" ? i.expireLe : null,
      delaiMinutes: lireReglagesFile(e.reglages.fileAttente).delaiMinutes, restaurant: { nom: e.nom, teinte: e.teinteClients, logo: e.logo } };
  }
  private async parSuivi(tx: Tx, l: Lieu, suivi: string): Promise<Inscription> {
    const [i] = await tx.select().from(inscriptions).where(and(eq(inscriptions.suiviEmpreinte, empreinte(suivi)), eq(inscriptions.etablissementId, l.etablissementId))).for("update");
    if (!i) throw suiviInvalide();
    return i;
  }
  /** Le client suit sa place : combien de groupes devant lui, le temps estimé, et sa table quand elle est prête (fonction A16-F5). */
  async suivre(jeton: string, suivi: string) {
    return enPublic(this.base, jeton, APPS.file, async (tx, l) => {
      const e = await etablissement(tx, l.etablissementId);
      await this.expirerDans(tx, e);
      return this.vuePublique(e, await this.situation(tx, e), await this.parSuivi(tx, l, suivi));
    });
  }
  /** Le client rend sa place (fonction A16-F6). */
  async quitter(jeton: string, suivi: string): Promise<void> {
    await enPublic(this.base, jeton, APPS.file, async (tx, l) => this.terminerDans(tx, await etablissement(tx, l.etablissementId), await this.parSuivi(tx, l, suivi), "annulee"));
  }

  // ---------- L'entretien

  /** Fait passer au suivant les places des clients prévenus qui ne sont pas venus dans le délai (règle A16-R2). À appeler régulièrement. */
  async passerLesAbsents(): Promise<number> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id FROM file_delais_depasses()`));
    let passes = 0;
    for (const x of r.rows as { compte_id: string; etablissement_id: string }[])
      passes += await this.base.pourCompte(x.compte_id, async (tx) => this.expirerDans(tx, await etablissement(tx, x.etablissement_id)));
    return passes;
  }
}
