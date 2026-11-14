/**
 * Les Connexions (A52) : le registre des services extérieurs reliés à un établissement, les jetons d'accès des développeurs, les messages automatiques (webhooks).
 * Une connexion en panne ne bloque rien d'autre (règle A52-R2) : chaque envoi, chaque plateforme, chaque abonnement tombe en panne seul.
 * Aucun service extérieur réel n'est branché : voir `catalogue()`.
 */
import { randomBytes } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { appsActives } from "../../socle/base/schema.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide, nonConnecte } from "../../socle/erreurs.js";
import type { Evenement, Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Registre } from "../../socle/registre.js";
import { empreinte } from "../../socle/securite.js";
import { dans } from "../salle/outils.js";
import { apresEchec, corpsDe, signer, urlAutorisee } from "./connexions.calcul.js";
import type { Expediteur } from "./expediteur.js";
import { abonnements, connexions, envois, jetons, liens, type SorteConnexion } from "./schema.js";

const APP = { cle: "connexions", nom: "Les Connexions" };
const MAX_TYPES = 50, MAX_ABONNEMENTS = 10, MAX_JETONS = 20;

// ---------- Ce que les apps qui ont un vrai connecteur écrivent dans le registre
export interface Descripteur { sorte: SorteConnexion; service: string; libelle: string; lit: string[]; ecrit: string[]; simulee: boolean }
/** Inscrit (ou réinscrit) une connexion : l'accord du gérant est daté de maintenant. */
export async function inscrire(tx: Tx, qui: { compteId: string; membreId?: string | null }, e: string, d: Descripteur): Promise<string> {
  const [x] = await tx.insert(connexions).values({ compteId: qui.compteId, etablissementId: e, ...d, accordLe: new Date(), accordPar: qui.membreId ?? null })
    .onConflictDoUpdate({ target: [connexions.etablissementId, connexions.service], set: { sorte: d.sorte, libelle: d.libelle, lit: d.lit, ecrit: d.ecrit, simulee: d.simulee, etat: "active", coupeeLe: null, derniereErreur: null, accordLe: new Date(), accordPar: qui.membreId ?? null } })
    .returning({ id: connexions.id });
  return x!.id;
}
/** La dernière synchronisation a réussi. Une connexion coupée le reste. */
export async function noterSynchro(tx: Tx, e: string, service: string): Promise<void> {
  await tx.update(connexions).set({ etat: "active", derniereSynchro: new Date(), derniereErreur: null }).where(and(eq(connexions.etablissementId, e), eq(connexions.service, service), sql`${connexions.etat} <> 'coupee'`));
}
export async function noterPanne(tx: Tx, e: string, service: string, message: string): Promise<void> {
  await tx.update(connexions).set({ etat: "panne", derniereErreur: message.slice(0, 300) }).where(and(eq(connexions.etablissementId, e), eq(connexions.service, service), sql`${connexions.etat} <> 'coupee'`));
}

/**
 * Les services qu'on pourrait relier, et ce qui est réellement écrit. Seul le connecteur simulé existe : les autres demandent un contrat et des clés que le projet n'a pas.
 * Ne fait croire nulle part qu'un service est relié : `branche: false` veut dire qu'aucun code ne parle à ce service.
 */
export const CATALOGUE: { service: string; sorte: SorteConnexion; libelle: string; branche: boolean; simulee: boolean; raison?: string }[] = [
  { service: "simulee", sorte: "plateforme-livraison", libelle: "Plateforme simulée (essais et développement)", branche: true, simulee: true },
  { service: "uber-eats", sorte: "plateforme-livraison", libelle: "Uber Eats", branche: false, simulee: false, raison: "Il faut le contrat et la validation technique d'Uber Eats, puis un connecteur à écrire." },
  { service: "deliveroo", sorte: "plateforme-livraison", libelle: "Deliveroo", branche: false, simulee: false, raison: "Il faut le contrat et la validation technique de Deliveroo, puis un connecteur à écrire." },
  { service: "comptabilite", sorte: "comptabilite", libelle: "Logiciel de comptabilité", branche: false, simulee: false, raison: "Aucun logiciel n'est choisi : le fichier d'export de la Comptabilité se téléverse à la main." },
  { service: "paie", sorte: "paie", libelle: "Logiciel de paie ou secrétariat social", branche: false, simulee: false, raison: "Aucun prestataire n'est choisi : l'export de la Paie est un fichier CSV générique." },
  { service: "stripe", sorte: "paiement", libelle: "Stripe", branche: false, simulee: false, raison: "Il faut les clés Stripe : en attendant, le prestataire de paiement est simulé." },
  { service: "google", sorte: "google", libelle: "Google (fiche du restaurant, avis)", branche: false, simulee: false, raison: "Il faut un accès à l'interface de Google : l'app Avis fonctionne sans." },
];

export class Connexions {
  private readonly attente = new Set<Promise<void>>();

  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly registre: Registre, private readonly expediteur: Expediteur, private readonly o: { urlLocalesAutorisees?: boolean } = {}) {
    // Chaque événement traité est mis en file pour les abonnements qui le veulent. Une panne ici n'arrête rien d'autre : elle est seulement écrite dans la console.
    evenements.observer((ev) => { const p: Promise<void> = this.mettreEnFile(ev).catch((e) => console.error("Connexions : mise en file impossible.", e)).finally(() => this.attente.delete(p)); this.attente.add(p); });
  }
  /** Attend que les envois des événements déjà traités soient en file. Sert aux tests et à l'arrêt du serveur. */
  async attendre(): Promise<void> { while (this.attente.size) await Promise.all([...this.attente]); }

  // ---------- Le registre (A52-F1 à F6, F8, F9)
  /** Les services qu'on peut relier, et ceux qu'on ne peut pas encore : chacun dit pourquoi. */
  catalogue(ctx: Contexte, e: string) { return dans(this.base, ctx, e, APP, "connexions.voir", async () => CATALOGUE); }

  /** Les connexions de l'établissement, et d'un coup d'œil lesquelles fonctionnent (critère A52-C1). */
  async liste(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "connexions.voir", async (tx) => {
      const cs = await tx.select().from(connexions).where(eq(connexions.etablissementId, e)).orderBy(connexions.libelle);
      const liste = cs.map((c) => ({ id: c.id, sorte: c.sorte, service: c.service, libelle: c.libelle, etat: c.etat, simulee: c.simulee, lit: c.lit, ecrit: c.ecrit, accordLe: c.accordLe, derniereSynchro: c.derniereSynchro, derniereErreur: c.derniereErreur, coupeeLe: c.coupeeLe }));
      return { connexions: liste, resume: { fonctionnent: liste.filter((c) => c.etat === "active").length, enPanne: liste.filter((c) => c.etat === "panne").length, coupees: liste.filter((c) => c.etat === "coupee").length } };
    });
  }
  /** Coupe une connexion : Feedy cesse de lui parler et d'en recevoir. L'accord est retiré ; pour la rétablir, le gérant donne son accord de nouveau. */
  async couper(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "connexions.gerer", async (tx) => {
      const [c] = await tx.update(connexions).set({ etat: "coupee", coupeeLe: new Date() }).where(and(eq(connexions.id, id), eq(connexions.etablissementId, e))).returning();
      if (!c) throw introuvable("Cette connexion");
      if (c.sorte === "plateforme-livraison") await tx.update(liens).set({ active: false }).where(and(eq(liens.etablissementId, e), eq(liens.plateforme, c.service)));
      await noter(tx, ctx, "connexions.coupee", { etablissementId: e, cible: c.libelle });
      await this.evenements.publier(tx, ctx.compteId, "connexions", "connexions.connexion.coupee", { etablissementId: e, donnees: { connexionId: c.id, service: c.service } });
    });
  }
  /** Rétablit une connexion coupée, avec l'accord du gérant, daté. */
  async retablir(ctx: Contexte, e: string, id: string, o: { accord: boolean }): Promise<void> {
    if (!o.accord) throw invalide("accord-manquant", "Cette connexion lit et écrit des données de votre restaurant : confirmez votre accord pour la rétablir.");
    await dans(this.base, ctx, e, APP, "connexions.gerer", async (tx) => {
      const [c] = await tx.update(connexions).set({ etat: "active", coupeeLe: null, derniereErreur: null, accordLe: new Date(), accordPar: ctx.membreId }).where(and(eq(connexions.id, id), eq(connexions.etablissementId, e), eq(connexions.etat, "coupee"))).returning();
      if (!c) throw conflit("pas-coupee", "Cette connexion n'est pas coupée.");
      if (c.sorte === "plateforme-livraison") await tx.update(liens).set({ active: true }).where(and(eq(liens.etablissementId, e), eq(liens.plateforme, c.service)));
      await noter(tx, ctx, "connexions.retablie", { etablissementId: e, cible: c.libelle });
    });
  }

  // ---------- Les jetons des développeurs (A52-F7)
  /** Crée un jeton d'accès. Il est montré ici, une seule fois : Feedy n'en garde que l'empreinte. */
  async creerJeton(ctx: Contexte, e: string, p: { nom: string; portee: "lecture" | "ecriture" }): Promise<{ id: string; jeton: string; portee: string; debut: string }> {
    if (!p.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom à ce jeton, pour savoir à quoi il sert.");
    if (p.portee !== "lecture" && p.portee !== "ecriture") throw invalide("portee-invalide", "La portée est « lecture » (lire seulement) ou « ecriture » (lire et écrire).");
    return dans(this.base, ctx, e, APP, "connexions.gerer", async (tx) => {
      const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(jetons).where(and(eq(jetons.etablissementId, e), sql`${jetons.revoqueLe} IS NULL`));
      if ((n?.n ?? 0) >= MAX_JETONS) throw conflit("trop-de-jetons", `Il y a déjà ${MAX_JETONS} jetons actifs. Révoquez ceux qui ne servent plus.`);
      const jeton = `fdy_${randomBytes(32).toString("base64url")}`;
      const [x] = await tx.insert(jetons).values({ compteId: ctx.compteId, etablissementId: e, nom: p.nom.trim(), empreinte: empreinte(jeton), debut: jeton.slice(0, 8), portee: p.portee, creePar: ctx.membreId }).returning({ id: jetons.id });
      await noter(tx, ctx, "connexions.jeton.cree", { etablissementId: e, cible: p.nom.trim(), donnees: { portee: p.portee, jetonId: x!.id } });
      return { id: x!.id, jeton, portee: p.portee, debut: jeton.slice(0, 8) };
    });
  }
  /** Les jetons, sans le jeton lui-même (on ne peut plus le relire). */
  async jetons(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "connexions.gerer", (tx) =>
      tx.select({ id: jetons.id, nom: jetons.nom, debut: jetons.debut, portee: jetons.portee, creeLe: jetons.creeLe, derniereUtilisation: jetons.derniereUtilisation, revoqueLe: jetons.revoqueLe }).from(jetons).where(eq(jetons.etablissementId, e)).orderBy(desc(jetons.creeLe)));
  }
  async revoquerJeton(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "connexions.gerer", async (tx) => {
      const [j] = await tx.update(jetons).set({ revoqueLe: new Date() }).where(and(eq(jetons.id, id), eq(jetons.etablissementId, e), sql`${jetons.revoqueLe} IS NULL`)).returning({ nom: jetons.nom });
      if (!j) throw introuvable("Ce jeton");
      await noter(tx, ctx, "connexions.jeton.revoque", { etablissementId: e, cible: j.nom, donnees: { jetonId: id } });
    });
  }
  /** Le jeton présenté par un développeur : de quel établissement, avec quelle portée. Un jeton inconnu ou révoqué est refusé. */
  async verifierJeton(texte: string | undefined): Promise<{ compteId: string; etablissementId: string; portee: "lecture" | "ecriture"; jetonId: string }> {
    if (!texte || !texte.startsWith("fdy_")) throw nonConnecte("Ce jeton d'accès n'est pas valide. Demandez-en un au gérant du restaurant.");
    const r = (await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, jeton_id, portee FROM reseau_jeton_de(${empreinte(texte)})`))).rows as { compte_id: string; etablissement_id: string; jeton_id: string; portee: "lecture" | "ecriture" }[];
    const j = r[0];
    if (!j) throw nonConnecte("Ce jeton d'accès n'est pas valide ou a été révoqué. Demandez-en un nouveau au gérant du restaurant.");
    await this.base.pourCompte(j.compte_id, (tx) => tx.update(jetons).set({ derniereUtilisation: new Date() }).where(eq(jetons.id, j.jeton_id)));
    return { compteId: j.compte_id, etablissementId: j.etablissement_id, portee: j.portee, jetonId: j.jeton_id };
  }

  // ---------- Les messages automatiques (A52-F7)
  /** Les événements qu'on peut demander : tous ceux que les apps publient, sauf ceux des Connexions elles-mêmes. */
  typesDisponibles(): string[] { return this.registre.toutes().filter((m) => m.cle !== "connexions").flatMap((m) => m.publie).sort(); }

  /** Enregistre une adresse et les types d'événements voulus. Le secret qui signe les envois est montré ici, une seule fois. */
  async creerAbonnement(ctx: Contexte, e: string, p: { url: string; types: string[] }): Promise<{ id: string; secret: string }> {
    const souci = urlAutorisee(p.url ?? "", { local: this.o.urlLocalesAutorisees });
    if (souci) throw invalide("url-invalide", souci);
    const types = [...new Set(p.types ?? [])];
    if (!types.length) throw invalide("types-manquants", "Choisissez au moins un type d'événement à recevoir.");
    if (types.length > MAX_TYPES) throw invalide("trop-de-types", `Choisissez ${MAX_TYPES} types au plus.`);
    const dispo = new Set(this.typesDisponibles()), inconnus = types.filter((t) => !dispo.has(t));
    if (inconnus.length) throw invalide("type-inconnu", `Ces événements n'existent pas : ${inconnus.join(", ")}.`, { inconnus });
    return dans(this.base, ctx, e, APP, "connexions.gerer", async (tx) => {
      const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(abonnements).where(eq(abonnements.etablissementId, e));
      if ((n?.n ?? 0) >= MAX_ABONNEMENTS) throw conflit("trop-d-abonnements", `Il y a déjà ${MAX_ABONNEMENTS} adresses enregistrées. Supprimez celles qui ne servent plus.`);
      const secret = `whsec_${randomBytes(24).toString("base64url")}`;
      const [x] = await tx.insert(abonnements).values({ compteId: ctx.compteId, etablissementId: e, url: p.url.trim(), types, secret, creePar: ctx.membreId }).returning({ id: abonnements.id });
      await noter(tx, ctx, "connexions.abonnement.cree", { etablissementId: e, cible: p.url.trim(), donnees: { types, abonnementId: x!.id } });
      return { id: x!.id, secret };
    });
  }
  /** Les adresses enregistrées, sans leur secret. */
  async abonnements(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "connexions.gerer", (tx) =>
      tx.select({ id: abonnements.id, url: abonnements.url, types: abonnements.types, actif: abonnements.actif, echecsConsecutifs: abonnements.echecsConsecutifs, arreteLe: abonnements.arreteLe,
        derniereErreur: abonnements.derniereErreur, dernierSucces: abonnements.dernierSucces, creeLe: abonnements.creeLe }).from(abonnements).where(eq(abonnements.etablissementId, e)).orderBy(abonnements.creeLe));
  }
  /** Les derniers envois d'une adresse : réussis, en attente, abandonnés, avec l'erreur. */
  async envois(ctx: Contexte, e: string, abonnementId: string) {
    return dans(this.base, ctx, e, APP, "connexions.gerer", async (tx) => {
      const [a] = await tx.select({ id: abonnements.id }).from(abonnements).where(and(eq(abonnements.id, abonnementId), eq(abonnements.etablissementId, e)));
      if (!a) throw introuvable("Cette adresse");
      return tx.select({ id: envois.id, type: envois.type, statut: envois.statut, tentatives: envois.tentatives, prochaineTentative: envois.prochaineTentative, derniereErreur: envois.derniereErreur, creeLe: envois.creeLe, envoyeLe: envois.envoyeLe })
        .from(envois).where(eq(envois.abonnementId, abonnementId)).orderBy(desc(envois.id)).limit(50);
    });
  }
  async supprimerAbonnement(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "connexions.gerer", async (tx) => {
      const [a] = await tx.select().from(abonnements).where(and(eq(abonnements.id, id), eq(abonnements.etablissementId, e)));
      if (!a) throw introuvable("Cette adresse");
      await tx.delete(abonnements).where(eq(abonnements.id, id)); // ses envois partent avec lui
      await noter(tx, ctx, "connexions.abonnement.supprime", { etablissementId: e, cible: a.url });
    });
  }
  /** Reprend les envois vers une adresse arrêtée après des échecs répétés. Les envois abandonnés ne repartent pas : les événements manqués ne sont pas rejoués. */
  async reprendre(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "connexions.gerer", async (tx) => {
      const [a] = await tx.update(abonnements).set({ actif: true, arreteLe: null, echecsConsecutifs: 0, derniereErreur: null }).where(and(eq(abonnements.id, id), eq(abonnements.etablissementId, e), eq(abonnements.actif, false))).returning({ url: abonnements.url });
      if (!a) throw conflit("pas-arretee", "Cette adresse n'est pas arrêtée.");
      await noter(tx, ctx, "connexions.abonnement.repris", { etablissementId: e, cible: a.url });
    });
  }

  /** Met en file, pour chaque adresse qui veut ce type d'événement dans cet établissement, un envoi : le message est figé ici. Un envoi par événement et par adresse, jamais deux. */
  private async mettreEnFile(ev: Evenement): Promise<void> {
    if (!ev.etablissementId || ev.type.startsWith("connexions.")) return;
    await this.base.pourCompte(ev.compteId, async (tx) => {
      const [active] = await tx.select({ app: appsActives.app }).from(appsActives).where(and(eq(appsActives.etablissementId, ev.etablissementId!), eq(appsActives.app, APP.cle)));
      if (!active) return;
      const aboutes = await tx.select({ id: abonnements.id, types: abonnements.types }).from(abonnements).where(and(eq(abonnements.etablissementId, ev.etablissementId!), eq(abonnements.actif, true)));
      const voulus = aboutes.filter((a) => a.types.includes(ev.type));
      if (!voulus.length) return;
      const corps = corpsDe(ev);
      await tx.insert(envois).values(voulus.map((a) => ({ compteId: ev.compteId, abonnementId: a.id, evenementId: ev.id, type: ev.type, corps }))).onConflictDoNothing();
    });
  }

  /**
   * Envoie ce qui est dû (à appeler chaque minute). Chaque envoi est signé, tenté cinq fois au plus avec des délais croissants ; au bout de dix échecs d'affilée,
   * l'adresse est arrêtée. Une adresse qui ne répond pas ne retarde ni les autres adresses ni le reste de Feedy : chaque adresse est traitée à part.
   */
  async tour(maintenant = new Date()): Promise<{ envoyes: number; echecs: number; abandonnes: number }> {
    await this.attendre();
    const dus = (await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, envoi_id FROM reseau_envois_a_faire(${maintenant.toISOString()}::timestamptz, 200)`))).rows as { compte_id: string; envoi_id: string | number }[];
    const bilan = { envoyes: 0, echecs: 0, abandonnes: 0 };
    // on réserve chaque envoi (personne d'autre ne le prend pendant deux minutes), puis chaque adresse est servie à part, ses envois dans l'ordre
    const reserves: { compteId: string; envoiId: number; abonnementId: string; corps: string; type: string; url: string; secret: string }[] = [];
    for (const d of dus) {
      const r = await this.base.pourCompte(d.compte_id, async (tx) => {
        const [x] = await tx.update(envois).set({ prochaineTentative: new Date(maintenant.getTime() + 120_000) })
          .where(and(eq(envois.id, Number(d.envoi_id)), eq(envois.statut, "attente"), sql`${envois.prochaineTentative} <= ${maintenant.toISOString()}::timestamptz`)).returning();
        if (!x) return null;
        const [a] = await tx.select().from(abonnements).where(eq(abonnements.id, x.abonnementId));
        if (!a || !a.actif) { await tx.update(envois).set({ statut: "abandonne", derniereErreur: "Adresse arrêtée ou supprimée." }).where(eq(envois.id, x.id)); bilan.abandonnes++; return null; }
        return { compteId: d.compte_id, envoiId: x.id, abonnementId: a.id, corps: x.corps, type: x.type, url: a.url, secret: a.secret };
      });
      if (r) reserves.push(r);
    }
    const parAdresse = new Map<string, typeof reserves>();
    for (const r of reserves) parAdresse.set(r.abonnementId, [...(parAdresse.get(r.abonnementId) ?? []), r]);
    await Promise.all([...parAdresse.values()].map(async (liste) => {
      for (const r of liste) {
        let erreur: string | null = null;
        try {
          const t = Math.floor(maintenant.getTime() / 1000);
          const { statut } = await this.expediteur.envoyer({ url: r.url, corps: r.corps, entetes: { "feedy-signature": signer(r.secret, r.corps, t), "feedy-evenement": r.type, "feedy-envoi": String(r.envoiId) } });
          if (statut < 200 || statut >= 300) erreur = `L'adresse a répondu ${statut}.`;
        } catch (err) { erreur = `L'adresse n'a pas répondu : ${(err as Error).message}`.slice(0, 300); }
        let arret = false;
        try { arret = await this.noterResultat(r, erreur, maintenant, bilan); } catch (err) { console.error("Connexions : résultat d'un envoi non enregistré.", err); }
        if (arret) break; // l'adresse vient d'être arrêtée : on n'insiste pas dans cette ronde
      }
    }));
    return bilan;
  }

  private async noterResultat(r: { compteId: string; envoiId: number; abonnementId: string }, erreur: string | null, maintenant: Date, bilan: { envoyes: number; echecs: number; abandonnes: number }): Promise<boolean> {
    return this.base.pourCompte(r.compteId, async (tx) => {
      if (!erreur) {
        await tx.update(envois).set({ statut: "envoye", envoyeLe: maintenant, tentatives: sql`${envois.tentatives} + 1`, derniereErreur: null }).where(eq(envois.id, r.envoiId));
        await tx.update(abonnements).set({ echecsConsecutifs: 0, dernierSucces: maintenant, derniereErreur: null }).where(eq(abonnements.id, r.abonnementId));
        bilan.envoyes++;
        return false;
      }
      const [e] = await tx.update(envois).set({ tentatives: sql`${envois.tentatives} + 1`, derniereErreur: erreur }).where(eq(envois.id, r.envoiId)).returning({ tentatives: envois.tentatives });
      const [a] = await tx.update(abonnements).set({ echecsConsecutifs: sql`${abonnements.echecsConsecutifs} + 1`, derniereErreur: erreur }).where(eq(abonnements.id, r.abonnementId)).returning();
      const d = apresEchec(e!.tentatives, a!.echecsConsecutifs);
      bilan.echecs++;
      if (d.abandonner) { await tx.update(envois).set({ statut: "abandonne" }).where(eq(envois.id, r.envoiId)); bilan.abandonnes++; }
      else await tx.update(envois).set({ prochaineTentative: new Date(maintenant.getTime() + d.prochaineDansMinutes! * 60_000) }).where(eq(envois.id, r.envoiId));
      if (d.arreter && a!.actif) {
        await tx.update(abonnements).set({ actif: false, arreteLe: maintenant }).where(eq(abonnements.id, a!.id));
        const reste = await tx.update(envois).set({ statut: "abandonne", derniereErreur: "Adresse arrêtée après des échecs répétés." }).where(and(eq(envois.abonnementId, a!.id), eq(envois.statut, "attente"))).returning({ id: envois.id });
        bilan.abandonnes += reste.length;
        await noter(tx, { compteId: r.compteId }, "connexions.abonnement.arrete", { etablissementId: a!.etablissementId, cible: a!.url, donnees: { echecs: a!.echecsConsecutifs } });
        await this.evenements.publier(tx, r.compteId, "connexions", "connexions.abonnement.arrete", { etablissementId: a!.etablissementId, donnees: { abonnementId: a!.id, url: a!.url } });
      }
      return d.arreter;
    });
  }
}
