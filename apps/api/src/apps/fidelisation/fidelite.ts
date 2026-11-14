/**
 * Fidélité et cartes cadeaux (A15). Les règles sont dans fidelite.calcul.ts : ici, on charge, on écrit, on enchaîne.
 * Une carte cadeau est un paiement d'avance : elle se dépense sur une addition par Addition.encaisserDans, avec le moyen « carte-cadeau ».
 */
import { randomBytes } from "node:crypto";
import { ecrireMontant } from "@feedy/core";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenement, Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { empreinte, nouveauJeton } from "../../socle/securite.js";
import type { FichierClients } from "../accueil/clients.js";
import { normaliserEmail } from "../accueil/contacts.js";
import { enPublic, type Lieu } from "../accueil/outils.js";
import { fiches, identifiants, reservations } from "../accueil/schema.js";
import type { Addition } from "../salle/addition.js";
import { additionDe, commandeOuverte, dans, etablissement } from "../salle/outils.js";
import type { Prestataire } from "../salle/prestataire.js";
import { commandes, remises } from "../salle/schema.js";
import { ajouterMois, codeCarte, formaterCode, gagner, montantUtilisable, prochainePeremption, REGLES_PAR_DEFAUT, remiseDe, type ReglesGain, solde as soldePoints, soldeCarte } from "./fidelite.calcul.js";
import { fidAcces, fidCartes, fidCartesMouvements, fidMouvements, fidRattachements, fidRecompenses, fidReglages, fidUtilisations } from "./schema.js";

const APP = { cle: "fidelite", nom: "La Fidélité et les cartes cadeaux" };
const JOUR = 86_400_000;
const date = (d: Date, fuseau: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, dateStyle: "long" }).format(d);
const adresseValide = (x: string | null | undefined) => normaliserEmail(x);

export interface Reglages extends ReglesGain { validiteMois: number | null; carteValiditeMois: number }
export interface CarteSaisie { valeur: number; acheteurNom?: string | null; acheteurEmail?: string | null; destinataireNom?: string | null; destinataireEmail?: string | null; message?: string | null }
const VALEUR_MIN = 500, VALEUR_MAX = 50_000;

export class Fidelite {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly clients: FichierClients,
              private readonly addition: Addition, private readonly prestataire: Prestataire, private readonly urlPublic: string) {
    // Une addition réglée rapporte des points au client qui y est rattaché (règle A15-R2, fonction A15-F6 : sur place, à emporter et en ligne).
    evenements.ecouter("fidelite", "addition.reglee", async (tx, e) => this.surAdditionReglee(tx, e));
  }

  // ---------- Les réglages
  private async reglagesDe(tx: Tx, e: string): Promise<Reglages> {
    const [r] = await tx.select().from(fidReglages).where(eq(fidReglages.etablissementId, e));
    return r ? { mode: r.mode, pointsParEuro: r.pointsParEuro, tamponsParVisite: r.tamponsParVisite, visiteMinimum: r.visiteMinimum, validiteMois: r.validiteMois, carteValiditeMois: r.carteValiditeMois }
             : { ...REGLES_PAR_DEFAUT, validiteMois: null, carteValiditeMois: 12 };
  }
  async reglages(ctx: Contexte, e: string): Promise<Reglages> { return dans(this.base, ctx, e, APP, "fidelite.voir", (tx) => this.reglagesDe(tx, e)); }
  /** La règle de gain (points par euro ou tampons par visite), la durée de validité des points et celle des cartes cadeaux. */
  async regler(ctx: Contexte, e: string, p: Partial<Reglages>): Promise<void> {
    const entier = (x: unknown, min: number, max: number, champ: string, dire: string) => { if (x !== undefined && x !== null && !(Number.isInteger(x) && (x as number) >= min && (x as number) <= max)) throw invalide(`${champ}-invalide`, dire, { champ }); };
    if (p.mode !== undefined && p.mode !== "points" && p.mode !== "tampons") throw invalide("mode-invalide", "Choisissez des points ou des tampons.", { champ: "mode" });
    entier(p.pointsParEuro, 1, 1000, "pointsParEuro", "Les points par euro vont de 1 à 1 000.");
    entier(p.tamponsParVisite, 1, 10, "tamponsParVisite", "Les tampons par visite vont de 1 à 10.");
    entier(p.visiteMinimum, 0, 10_000_000, "visiteMinimum", "Indiquez le montant minimum d'une visite en centimes.");
    entier(p.validiteMois, 1, 120, "validiteMois", "La validité des points va de 1 à 120 mois.");
    entier(p.carteValiditeMois, 1, 120, "carteValiditeMois", "La validité d'une carte cadeau va de 1 à 120 mois.");
    await dans(this.base, ctx, e, APP, "fidelite.regler", async (tx) => {
      const x = { ...(await this.reglagesDe(tx, e)), ...Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined)) } as Reglages;
      const v = { compteId: ctx.compteId, etablissementId: e, mode: x.mode, pointsParEuro: x.pointsParEuro, tamponsParVisite: x.tamponsParVisite, visiteMinimum: x.visiteMinimum, validiteMois: x.validiteMois, carteValiditeMois: x.carteValiditeMois };
      await tx.insert(fidReglages).values(v).onConflictDoUpdate({ target: fidReglages.etablissementId, set: v });
      await noter(tx, ctx, "fidelite.regle", { etablissementId: e, donnees: { ...x } });
    });
  }

  // ---------- Les récompenses (A15-F2)
  async creerRecompense(ctx: Contexte, e: string, r: { nom: string; cout: number; sorte: "montant" | "pourcent"; valeur: number }): Promise<string> {
    const nom = r.nom.trim().slice(0, 100);
    if (!nom) throw invalide("nom-manquant", "Donnez un nom à cette récompense, par exemple « Un dessert offert ».", { champ: "nom" });
    if (!Number.isInteger(r.cout) || r.cout < 1) throw invalide("cout-invalide", "Indiquez combien de points ou de tampons coûte cette récompense.", { champ: "cout" });
    if (r.sorte !== "montant" && r.sorte !== "pourcent") throw invalide("sorte-invalide", "Choisissez une réduction en euros ou en pourcentage.", { champ: "sorte" });
    if (!Number.isInteger(r.valeur) || r.valeur < 1 || (r.sorte === "pourcent" && r.valeur > 100)) throw invalide("valeur-invalide", r.sorte === "pourcent" ? "Indiquez un pourcentage entre 1 et 100." : "Indiquez le montant de la réduction en centimes.", { champ: "valeur" });
    return dans(this.base, ctx, e, APP, "fidelite.regler", async (tx) => (await tx.insert(fidRecompenses).values({ compteId: ctx.compteId, etablissementId: e, nom, cout: r.cout, sorte: r.sorte, valeur: r.valeur }).returning({ id: fidRecompenses.id }))[0]!.id);
  }
  async recompenses(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "fidelite.voir", (tx) => tx.select().from(fidRecompenses).where(and(eq(fidRecompenses.etablissementId, e), eq(fidRecompenses.actif, true))).orderBy(fidRecompenses.cout));
  }
  /** Une récompense retirée ne se propose plus ; celles déjà utilisées gardent leur trace. */
  async retirerRecompense(ctx: Contexte, e: string, id: string): Promise<void> {
    await dans(this.base, ctx, e, APP, "fidelite.regler", async (tx) => {
      const r = await tx.update(fidRecompenses).set({ actif: false }).where(and(eq(fidRecompenses.id, id), eq(fidRecompenses.etablissementId, e))).returning({ id: fidRecompenses.id });
      if (!r.length) throw introuvable("Cette récompense");
    });
  }

  // ---------- Retrouver un client, sans jamais en créer
  private async chercher(tx: Tx, e: string, pays: string, p: { email?: string | null; telephone?: string | null }): Promise<string | null> {
    const { email, telephone } = this.clients.coordonnees(p, pays);
    if (!email && !telephone) return null;
    const connus = await tx.select().from(identifiants).where(and(eq(identifiants.etablissementId, e), or(
      email ? and(eq(identifiants.sorte, "email"), eq(identifiants.valeur, email)) : undefined, telephone ? and(eq(identifiants.sorte, "telephone"), eq(identifiants.valeur, telephone)) : undefined)));
    const id = (connus.find((i) => i.sorte === "email") ?? connus[0])?.ficheId;
    if (!id) return null;
    const [f] = await tx.select({ id: fiches.id }).from(fiches).where(and(eq(fiches.id, id), isNull(fiches.effaceLe)));
    return f?.id ?? null;
  }

  // ---------- Gagner des points (A15-F1, F6)
  /** Le client d'une addition : celui qu'on y a rattaché, sinon celui de la réservation qui l'a ouverte, sinon celui de la commande en ligne (retrouvé, jamais créé). */
  private async clientDe(tx: Tx, commandeId: string): Promise<{ ficheId: string; etablissementId: string } | null> {
    const [c] = await tx.select().from(commandes).where(eq(commandes.id, commandeId));
    if (!c) return null;
    const [r] = await tx.select({ f: fidRattachements.ficheId }).from(fidRattachements).where(eq(fidRattachements.commandeId, commandeId));
    if (r) return { ficheId: r.f, etablissementId: c.etablissementId };
    const [s] = await tx.select({ f: reservations.clientId }).from(reservations).where(and(eq(reservations.commandeId, commandeId), sql`${reservations.clientId} is not null`)).limit(1);
    if (s?.f) return { ficheId: s.f, etablissementId: c.etablissementId };
    if (c.clientEmail || c.clientTelephone) {
      const etab = await etablissement(tx, c.etablissementId);
      try { const f = await this.chercher(tx, c.etablissementId, etab.pays, { email: c.clientEmail, telephone: c.clientTelephone }); if (f) return { ficheId: f, etablissementId: c.etablissementId }; } catch { /* des coordonnées mal écrites ne bloquent pas l'encaissement */ }
    }
    return null;
  }
  /** Ce que rapporte une addition réglée, une seule fois, sur ce qui a été payé : ni les offerts ni les remises, ni le pourboire (règle A15-R2). */
  async crediterDans(tx: Tx, compteId: string, commandeId: string, par?: string | null): Promise<{ ficheId: string; gagnes: number } | null> {
    const client = await this.clientDe(tx, commandeId);
    if (!client) return null;
    const { addition } = await additionDe(tx, commandeId);
    if (!addition.reglee) return null;
    const regles = await this.reglagesDe(tx, client.etablissementId);
    const gagnes = gagner(regles, Math.min(addition.paye, addition.total));
    if (gagnes <= 0) return null;
    const [m] = await tx.insert(fidMouvements).values({ compteId, etablissementId: client.etablissementId, ficheId: client.ficheId, sorte: "gain", points: gagnes, commandeId, par: par ?? null }).onConflictDoNothing().returning({ id: fidMouvements.id });
    if (!m) return null; // déjà crédité
    await this.evenements.publier(tx, compteId, "fidelite", "fidelite.points.gagnes", { etablissementId: client.etablissementId, donnees: { ficheId: client.ficheId, commandeId, points: gagnes, mode: regles.mode } });
    return { ficheId: client.ficheId, gagnes };
  }
  private async surAdditionReglee(tx: Tx, ev: Evenement): Promise<void> {
    const { commandeId } = ev.donnees as { commandeId?: string };
    if (commandeId) await this.crediterDans(tx, ev.compteId, commandeId);
  }
  /**
   * Rattache une addition à un client, retrouvé par son téléphone ou son e-mail (A15-F5), ou créé s'il est nouveau. Si l'addition est déjà réglée, les points sont donnés tout de suite.
   * Une addition déjà créditée à un client ne change pas de client.
   */
  async rattacher(ctx: Contexte, e: string, commandeId: string, p: { telephone?: string | null; email?: string | null; nom?: string | null }): Promise<{ ficheId: string; gagnes: number }> {
    return dans(this.base, ctx, e, APP, "fidelite.utiliser", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId, { fermeeAcceptee: true });
      const etab = await etablissement(tx, e);
      const trouve = await this.clients.retrouverDans(tx, { compteId: ctx.compteId, etablissementId: e, pays: etab.pays } as Lieu & { pays: string }, p);
      if (!trouve) throw invalide("coordonnees-manquantes", "Indiquez le téléphone ou l'e-mail du client pour retrouver sa carte.");
      const [deja] = await tx.select({ id: fidMouvements.id }).from(fidMouvements).where(and(eq(fidMouvements.commandeId, c.id), eq(fidMouvements.sorte, "gain")));
      if (deja) throw conflit("deja-credite", "Cette addition a déjà donné ses points à un client. Elle ne peut plus être rattachée à un autre.");
      await tx.insert(fidRattachements).values({ commandeId: c.id, compteId: ctx.compteId, etablissementId: e, ficheId: trouve.id, par: ctx.membreId }).onConflictDoUpdate({ target: fidRattachements.commandeId, set: { ficheId: trouve.id, par: ctx.membreId } });
      const r = await this.crediterDans(tx, ctx.compteId, c.id, ctx.membreId);
      return { ficheId: trouve.id, gagnes: r?.gagnes ?? 0 };
    });
  }

  // ---------- La carte d'un client : solde, historique, récompenses (A15-F5, F8)
  private async carteDans(tx: Tx, e: string, ficheId: string, maintenant = new Date()) {
    const regles = await this.reglagesDe(tx, e);
    const ms = await tx.select().from(fidMouvements).where(eq(fidMouvements.ficheId, ficheId)).orderBy(fidMouvements.id);
    const lignes = ms.map((m) => ({ points: m.points, le: m.creeLe }));
    const points = soldePoints(lignes, regles.validiteMois, maintenant);
    const rs = await tx.select().from(fidRecompenses).where(and(eq(fidRecompenses.etablissementId, e), eq(fidRecompenses.actif, true))).orderBy(fidRecompenses.cout);
    return {
      mode: regles.mode, solde: points, periment: prochainePeremption(lignes, regles.validiteMois, maintenant),
      recompenses: rs.map((r) => ({ id: r.id, nom: r.nom, cout: r.cout, disponible: points >= r.cout })),
      historique: [...ms].reverse().map((m) => ({ le: m.creeLe, sorte: m.sorte, points: m.points, libelle: m.sorte === "gain" ? (regles.mode === "points" ? "Points gagnés" : "Visite") : (m.note ?? "Récompense utilisée") })),
    };
  }
  /** Côté équipe : la carte d'un client retrouvé par son téléphone, son e-mail ou sa fiche. */
  async carte(ctx: Contexte, e: string, p: { ficheId?: string; telephone?: string | null; email?: string | null }) {
    return dans(this.base, ctx, e, APP, "fidelite.voir", async (tx) => {
      const etab = await etablissement(tx, e);
      const id = p.ficheId ?? (await this.chercher(tx, e, etab.pays, p));
      const [f] = id ? await tx.select().from(fiches).where(and(eq(fiches.id, id), eq(fiches.etablissementId, e), isNull(fiches.effaceLe))) : [];
      if (!f) throw introuvable("Ce client");
      return { ficheId: f.id, nom: f.nom, ...(await this.carteDans(tx, e, f.id)) };
    });
  }
  /**
   * Utilise une récompense sur une addition ouverte : le client perd les points, l'addition reçoit la réduction avec la raison, et une trace reste (règle A15-R3).
   * La fiche est verrouillée : deux serveurs ne dépensent pas les mêmes points.
   */
  async utiliserRecompense(ctx: Contexte, e: string, commandeId: string, p: { ficheId: string; recompenseId: string }) {
    return dans(this.base, ctx, e, APP, "fidelite.utiliser", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      if (c.regleeLe) throw conflit("addition-reglee", "L'addition est déjà réglée. Rouvrez-la d'abord.");
      const [f] = await tx.select().from(fiches).where(and(eq(fiches.id, p.ficheId), eq(fiches.etablissementId, e), isNull(fiches.effaceLe))).for("update");
      if (!f) throw introuvable("Ce client");
      const [r] = await tx.select().from(fidRecompenses).where(and(eq(fidRecompenses.id, p.recompenseId), eq(fidRecompenses.etablissementId, e), eq(fidRecompenses.actif, true)));
      if (!r) throw introuvable("Cette récompense");
      const carte = await this.carteDans(tx, e, f.id);
      if (carte.solde < r.cout) throw conflit("solde-insuffisant", `Il manque ${r.cout - carte.solde} ${carte.mode === "points" ? "points" : "tampons"} pour cette récompense.`, { solde: carte.solde, cout: r.cout });
      const avant = (await additionDe(tx, c.id)).addition;
      const remise = remiseDe(r, avant.reste);
      if (remise <= 0 || remise >= avant.reste) throw conflit("recompense-impossible", remise <= 0 ? "Il n'y a plus rien à réduire sur cette addition." : "Cette récompense couvrirait toute l'addition. Utilisez-la sur une addition qui reste à payer en partie.");
      await tx.insert(remises).values({ compteId: ctx.compteId, commandeId, sorte: "montant", valeur: remise, raison: `Récompense fidélité : ${r.nom}`, par: ctx.membreId });
      const [u] = await tx.insert(fidUtilisations).values({ compteId: ctx.compteId, etablissementId: e, ficheId: f.id, recompenseId: r.id, nom: r.nom, cout: r.cout, commandeId, remise, par: ctx.membreId }).returning({ id: fidUtilisations.id });
      await tx.insert(fidMouvements).values({ compteId: ctx.compteId, etablissementId: e, ficheId: f.id, sorte: "recompense", points: -r.cout, commandeId, note: r.nom, par: ctx.membreId });
      await noter(tx, ctx, "fidelite.recompense", { etablissementId: e, cible: commandeId, donnees: { ficheId: f.id, recompense: r.nom, cout: r.cout, remise } });
      await this.evenements.publier(tx, ctx.compteId, "fidelite", "fidelite.recompense.utilisee", { etablissementId: e, donnees: { ficheId: f.id, commandeId, recompense: r.nom, remise } });
      const apres = (await additionDe(tx, c.id)).addition;
      return { utilisationId: u!.id, remise, reste: apres.reste, soldeRestant: carte.solde - r.cout };
    });
  }
  /** La trace des récompenses utilisées, sur une addition ou en général. */
  async utilisations(ctx: Contexte, e: string, o: { commandeId?: string } = {}) {
    return dans(this.base, ctx, e, APP, "fidelite.voir", (tx) => tx.select().from(fidUtilisations).where(and(eq(fidUtilisations.etablissementId, e), o.commandeId ? eq(fidUtilisations.commandeId, o.commandeId) : undefined)).orderBy(desc(fidUtilisations.creeLe)).limit(200));
  }

  // ---------- Côté client, sans compte : un lien envoyé à son adresse (A15-F8)
  /**
   * Le client demande son lien en donnant son e-mail ou son téléphone. La réponse est toujours la même : on ne dit pas si la personne est connue.
   * Le lien part à l'adresse de la fiche, jamais à celle qui est tapée.
   */
  async demanderLien(jetonPublic: string, p: { email?: string | null; telephone?: string | null }): Promise<{ envoye: true }> {
    return enPublic(this.base, jetonPublic, APP, async (tx, l) => {
      const etab = await etablissement(tx, l.etablissementId);
      let id: string | null = null;
      try { id = await this.chercher(tx, l.etablissementId, etab.pays, p); } catch { /* même réponse quoi qu'il arrive */ }
      const [f] = id ? await tx.select().from(fiches).where(eq(fiches.id, id)) : [];
      if (f?.email) {
        const j = nouveauJeton();
        await tx.insert(fidAcces).values({ empreinte: j.empreinte, compteId: l.compteId, etablissementId: l.etablissementId, ficheId: f.id, expireLe: new Date(Date.now() + 30 * JOUR) });
        await this.messagerie.ecrire(tx, { canal: "email", destinataire: f.email, expediteur: etab.nom, modele: "fidelite-lien", compteId: l.compteId, sujet: `Votre carte de fidélité, ${etab.nom}`,
          corps: `Bonjour${f.nom ? ` ${f.nom.split(/\s+/)[0]}` : ""},\n\nVous avez demandé à voir votre carte de fidélité. Vos points et leur historique se trouvent ici :\n${this.urlPublic}/fidelite/${j.jeton}\n\nCe lien est valable 30 jours. Si vous n'avez rien demandé, vous pouvez ignorer ce message.\n\n${etab.nom}` });
      }
      return { envoye: true as const };
    });
  }
  async carteParLien(jeton: string) {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, fiche_id FROM fid_acces_du_lien(${empreinte(jeton)})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; fiche_id: string } | undefined;
    if (!x) throw introuvable("Cette carte de fidélité");
    return this.base.pourCompte(x.compte_id, async (tx) => {
      await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom);
      const etab = await etablissement(tx, x.etablissement_id), [f] = await tx.select({ nom: fiches.nom }).from(fiches).where(eq(fiches.id, x.fiche_id));
      const c = await this.carteDans(tx, x.etablissement_id, x.fiche_id);
      return { restaurant: { nom: etab.nom, teinte: etab.teinteClients, logo: etab.logo }, prenom: (f?.nom ?? "").split(/\s+/)[0] ?? "", mode: c.mode, solde: c.solde, periment: c.periment, recompenses: c.recompenses.map(({ nom, cout, disponible }) => ({ nom, cout, disponible })), historique: c.historique };
    });
  }

  // ---------- Les cartes cadeaux (A15-F3, F4, F7)
  private lireCarte(c: CarteSaisie) {
    if (!Number.isInteger(c.valeur) || c.valeur < VALEUR_MIN || c.valeur > VALEUR_MAX) throw invalide("valeur-invalide", `Une carte cadeau vaut de ${ecrireMontant(VALEUR_MIN)} à ${ecrireMontant(VALEUR_MAX)}.`, { champ: "valeur" });
    const [acheteurEmail, destinataireEmail] = [c.acheteurEmail, c.destinataireEmail].map((x) => { const v = adresseValide(x); if (x?.trim() && !v) throw invalide("email-invalide", "Cette adresse e-mail n'est pas valide. Vérifiez-la."); return v; });
    return { valeur: c.valeur, acheteurNom: c.acheteurNom?.trim().slice(0, 120) || null, acheteurEmail, destinataireNom: c.destinataireNom?.trim().slice(0, 120) || null, destinataireEmail, message: c.message?.trim().slice(0, 500) || null };
  }
  /** Un code qui n'existe pas encore. La base refuse les doublons ; on réessaie avec un autre code. */
  private async creerCarteDans(tx: Tx, l: Lieu, v: ReturnType<Fidelite["lireCarte"]>, o: { etat: "a-payer" | "active"; origine: "equipe" | "en-ligne"; validiteMois: number; reference?: string; par?: string | null }) {
    for (let i = 0; i < 5; i++) {
      const [c] = await tx.insert(fidCartes).values({ compteId: l.compteId, etablissementId: l.etablissementId, code: codeCarte(randomBytes(12)), ...v, expireLe: ajouterMois(new Date(), o.validiteMois),
        etat: o.etat, origine: o.origine, referencePaiement: o.reference ?? null, vendueLe: o.etat === "active" ? new Date() : null, par: o.par ?? null }).onConflictDoNothing().returning();
      if (c) return c;
    }
    throw new Error("Impossible de créer un code de carte cadeau unique.");
  }
  private async activerDans(tx: Tx, l: Lieu, carte: typeof fidCartes.$inferSelect, par: string | null) {
    await tx.insert(fidCartesMouvements).values({ compteId: l.compteId, etablissementId: l.etablissementId, carteId: carte.id, sorte: "achat", montant: carte.valeur, par });
    const etab = await etablissement(tx, l.etablissementId);
    const quand = date(carte.expireLe, etab.fuseau), valeur = ecrireMontant(carte.valeur, etab.monnaie === "EUR" ? "€" : etab.monnaie);
    const ecrire = (destinataire: string, sujet: string, corps: string) => this.messagerie.ecrire(tx, { canal: "email", destinataire, expediteur: etab.nom, modele: "carte-cadeau", compteId: l.compteId, sujet, corps });
    // Ce sont des messages que le client a demandés en achetant : ils partent sans autre accord. Ils ne parlent que de la carte.
    if (carte.acheteurEmail) await ecrire(carte.acheteurEmail, `Votre carte cadeau ${etab.nom}`, `Bonjour${carte.acheteurNom ? ` ${carte.acheteurNom.split(/\s+/)[0]}` : ""},\n\nVotre carte cadeau de ${valeur} est prête.\n\nCode : ${carte.code}\nValable jusqu'au ${quand}.\n\nVous pouvez l'imprimer ou la transmettre telle quelle. Elle s'utilise en donnant ce code au restaurant au moment de payer, en une ou plusieurs fois.\n\n${etab.nom}`);
    if (carte.destinataireEmail) await ecrire(carte.destinataireEmail, `${carte.acheteurNom ?? "Quelqu'un"} vous offre une carte cadeau ${etab.nom}`, `Bonjour${carte.destinataireNom ? ` ${carte.destinataireNom.split(/\s+/)[0]}` : ""},\n\n${carte.acheteurNom ?? "Une personne qui pense à vous"} vous offre une carte cadeau de ${valeur} chez ${etab.nom}.${carte.message ? `\n\n« ${carte.message} »` : ""}\n\nCode : ${carte.code}\nValable jusqu'au ${quand}.\n\nElle s'utilise en donnant ce code au restaurant au moment de payer, en une ou plusieurs fois.\n\n${etab.nom}`);
    await this.evenements.publier(tx, l.compteId, "fidelite", "fidelite.carte-cadeau.vendue", { etablissementId: l.etablissementId, donnees: { carteId: carte.id, valeur: carte.valeur, origine: carte.origine } });
  }
  /** Vendre une carte cadeau au comptoir. Le paiement se fait dans la caisse du restaurant ; Feedy crée la carte et envoie le code. */
  async vendreCarte(ctx: Contexte, e: string, c: CarteSaisie): Promise<{ id: string; code: string; expireLe: Date }> {
    const v = this.lireCarte(c);
    return dans(this.base, ctx, e, APP, "fidelite.cartes-cadeaux", async (tx) => {
      const l = { compteId: ctx.compteId, etablissementId: e }, regles = await this.reglagesDe(tx, e);
      const carte = await this.creerCarteDans(tx, l, v, { etat: "active", origine: "equipe", validiteMois: regles.carteValiditeMois, par: ctx.membreId });
      await this.activerDans(tx, l, carte, ctx.membreId);
      await noter(tx, ctx, "fidelite.carte-cadeau", { etablissementId: e, cible: carte.id, donnees: { valeur: v.valeur } });
      return { id: carte.id, code: carte.code, expireLe: carte.expireLe };
    });
  }
  /** Côté client : commencer l'achat d'une carte cadeau en ligne. Le paiement passe par le prestataire (simulé en attendant Stripe). La carte n'existe pour de bon qu'une fois payée. */
  async acheterEnLigne(jetonPublic: string, c: CarteSaisie): Promise<{ achatId: string; secret: string; prestataire: string; montant: number }> {
    const v = this.lireCarte(c);
    if (!v.acheteurEmail) throw invalide("email-manquant", "Indiquez votre adresse e-mail : le code de la carte vous y sera envoyé.", { champ: "acheteurEmail" });
    return enPublic(this.base, jetonPublic, APP, async (tx, l) => {
      const etab = await etablissement(tx, l.etablissementId), regles = await this.reglagesDe(tx, l.etablissementId);
      const { reference, secret } = await this.prestataire.creer({ montant: v.valeur, monnaie: etab.monnaie, description: `${etab.nom}, carte cadeau` });
      const carte = await this.creerCarteDans(tx, l, v, { etat: "a-payer", origine: "en-ligne", validiteMois: regles.carteValiditeMois, reference });
      return { achatId: carte.id, secret, prestataire: this.prestataire.nom, montant: v.valeur };
    });
  }
  /** Le client revient du prestataire : on lui demande si le paiement a réussi. Une carte payée est activée une seule fois. */
  async confirmerAchat(jetonPublic: string, achatId: string): Promise<{ statut: "reussi" | "echoue" | "en-cours"; code?: string; valeur?: number; expireLe?: Date }> {
    return enPublic(this.base, jetonPublic, APP, async (tx, l) => {
      const [carte] = await tx.select().from(fidCartes).where(and(eq(fidCartes.id, achatId), eq(fidCartes.etablissementId, l.etablissementId), eq(fidCartes.origine, "en-ligne"))).for("update");
      if (!carte) throw introuvable("Cet achat");
      if (carte.etat === "active") return { statut: "reussi" as const, code: carte.code, valeur: carte.valeur, expireLe: carte.expireLe };
      if (carte.etat === "annulee") return { statut: "echoue" as const };
      const statut = await this.prestataire.statut(carte.referencePaiement!);
      if (statut === "en-cours") return { statut };
      if (statut === "echoue") { await tx.update(fidCartes).set({ etat: "annulee" }).where(eq(fidCartes.id, carte.id)); return { statut }; }
      const regles = await this.reglagesDe(tx, l.etablissementId), expireLe = ajouterMois(new Date(), regles.carteValiditeMois);
      const [a] = await tx.update(fidCartes).set({ etat: "active", vendueLe: new Date(), expireLe }).where(eq(fidCartes.id, carte.id)).returning();
      await this.activerDans(tx, l, a!, null);
      return { statut, code: a!.code, valeur: a!.valeur, expireLe };
    });
  }
  /** Côté client : le solde et l'historique d'une carte, avec son code (fonction A15-F8). Un code inconnu ne dit rien de plus. */
  async soldeParCode(jetonPublic: string, code: string) {
    return enPublic(this.base, jetonPublic, APP, async (tx, l) => {
      const [c] = await tx.select().from(fidCartes).where(and(eq(fidCartes.etablissementId, l.etablissementId), eq(fidCartes.code, formaterCode(code)), eq(fidCartes.etat, "active")));
      if (!c) throw introuvable("Cette carte cadeau");
      const ms = await tx.select().from(fidCartesMouvements).where(eq(fidCartesMouvements.carteId, c.id)).orderBy(fidCartesMouvements.id);
      const etab = await etablissement(tx, l.etablissementId), expiree = c.expireLe <= new Date();
      return { restaurant: etab.nom, valeur: c.valeur, solde: expiree ? 0 : soldeCarte(ms.map((m) => m.montant)), expireLe: c.expireLe, expiree, mouvements: ms.map((m) => ({ sorte: m.sorte, montant: m.montant, le: m.creeLe })) };
    });
  }
  /**
   * Dépense une carte cadeau sur une addition : le montant (ou tout ce que la carte et l'addition permettent) est encaissé avec le moyen « carte-cadeau », et le solde baisse du même montant.
   * Tout se passe dans une seule transaction, la commande puis la carte verrouillées : un encaissement qui échoue ne retire rien à la carte (critère A15-C1).
   */
  async utiliserCarte(ctx: Contexte, e: string, commandeId: string, p: { code: string; montant?: number }) {
    if (p.montant !== undefined && (!Number.isSafeInteger(p.montant) || p.montant <= 0)) throw invalide("montant-invalide", "Indiquez un montant à payer avec la carte.", { champ: "montant" });
    return dans(this.base, ctx, e, APP, "fidelite.utiliser", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const [carte] = await tx.select().from(fidCartes).where(and(eq(fidCartes.etablissementId, e), eq(fidCartes.code, formaterCode(p.code)))).for("update");
      if (!carte || !carte.vendueLe) throw introuvable("Cette carte cadeau");
      if (carte.etat === "annulee") throw conflit("carte-annulee", "Cette carte cadeau a été annulée. Elle ne peut plus servir.");
      if (carte.expireLe <= new Date()) throw conflit("carte-expiree", "Cette carte cadeau a dépassé sa date limite.", { expireLe: carte.expireLe });
      const solde = soldeCarte((await tx.select({ m: fidCartesMouvements.montant }).from(fidCartesMouvements).where(eq(fidCartesMouvements.carteId, carte.id))).map((x) => x.m));
      if (solde <= 0) throw conflit("carte-vide", "Le solde de cette carte cadeau est épuisé.");
      const a = (await additionDe(tx, c.id)).addition;
      const u = montantUtilisable(solde, a.disponible, p.montant);
      if (u.refus === "rien-a-payer") throw conflit("addition-reglee", a.reste === 0 ? "Cette addition est déjà réglée." : "Un paiement est en cours sur cette addition : réessayez dans un instant.");
      if (u.refus === "solde-insuffisant") throw conflit("solde-insuffisant", `Le solde de la carte est de ${ecrireMontant(solde)}. Choisissez un montant plus petit, ou laissez Feedy prendre le solde.`, { solde });
      const r = await this.addition.encaisserDans(tx, c, { montant: u.montant, moyen: "carte-cadeau", origine: "serveur", par: ctx.membreId });
      await tx.insert(fidCartesMouvements).values({ compteId: ctx.compteId, etablissementId: e, carteId: carte.id, sorte: "utilisation", montant: -u.montant, commandeId, par: ctx.membreId });
      await noter(tx, ctx, "fidelite.carte-cadeau.utilisee", { etablissementId: e, cible: carte.id, donnees: { commandeId, montant: u.montant, solde: solde - u.montant } });
      await this.evenements.publier(tx, ctx.compteId, "fidelite", "fidelite.carte-cadeau.utilisee", { etablissementId: e, donnees: { carteId: carte.id, commandeId, montant: u.montant } });
      return { utilise: u.montant, soldeRestant: solde - u.montant, reste: r.reste, reglee: r.reglee };
    });
  }
  /** Annule une carte (erreur de vente, carte perdue signalée) : le solde restant est retiré, la carte ne sert plus. Rien ne s'efface. */
  async annulerCarte(ctx: Contexte, e: string, id: string, raison: string): Promise<void> {
    if (!raison.trim()) throw invalide("raison-manquante", "Indiquez pourquoi cette carte est annulée.");
    await dans(this.base, ctx, e, APP, "fidelite.cartes-cadeaux", async (tx) => {
      const [c] = await tx.select().from(fidCartes).where(and(eq(fidCartes.id, id), eq(fidCartes.etablissementId, e))).for("update");
      if (!c || !c.vendueLe) throw introuvable("Cette carte cadeau");
      if (c.etat === "annulee") throw conflit("deja-annulee", "Cette carte est déjà annulée.");
      const solde = soldeCarte((await tx.select({ m: fidCartesMouvements.montant }).from(fidCartesMouvements).where(eq(fidCartesMouvements.carteId, id))).map((x) => x.m));
      if (solde > 0) await tx.insert(fidCartesMouvements).values({ compteId: ctx.compteId, etablissementId: e, carteId: id, sorte: "annulation", montant: -solde, par: ctx.membreId });
      await tx.update(fidCartes).set({ etat: "annulee" }).where(eq(fidCartes.id, id));
      await noter(tx, ctx, "fidelite.carte-cadeau.annulee", { etablissementId: e, cible: id, donnees: { raison: raison.trim(), solde } });
    });
  }
  /** Les cartes cadeaux, avec leur solde. Les cartes non payées (achat en ligne en cours) n'y figurent pas. */
  async cartes(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "fidelite.voir", async (tx) => {
      const cs = await tx.select().from(fidCartes).where(and(eq(fidCartes.etablissementId, e), inArray(fidCartes.etat, ["active", "annulee"]), sql`${fidCartes.vendueLe} is not null`)).orderBy(desc(fidCartes.vendueLe));
      const sommes = await this.soldes(tx, cs.map((c) => c.id)), maintenant = new Date();
      return cs.map((c) => ({ id: c.id, code: c.code, valeur: c.valeur, solde: sommes.get(c.id) ?? 0, expireLe: c.expireLe, etat: c.etat === "annulee" ? "annulee" as const : c.expireLe <= maintenant ? "expiree" as const : "active" as const,
        acheteur: c.acheteurNom, destinataire: c.destinataireNom, origine: c.origine, vendueLe: c.vendueLe }));
    });
  }
  async detailCarte(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APP, "fidelite.voir", async (tx) => {
      const [c] = await tx.select().from(fidCartes).where(and(eq(fidCartes.id, id), eq(fidCartes.etablissementId, e)));
      if (!c || !c.vendueLe) throw introuvable("Cette carte cadeau");
      const ms = await tx.select().from(fidCartesMouvements).where(eq(fidCartesMouvements.carteId, id)).orderBy(fidCartesMouvements.id);
      return { id: c.id, code: c.code, valeur: c.valeur, solde: soldeCarte(ms.map((m) => m.montant)), expireLe: c.expireLe, etat: c.etat, acheteur: c.acheteurNom, destinataire: c.destinataireNom, message: c.message,
        mouvements: ms.map((m) => ({ sorte: m.sorte, montant: m.montant, commandeId: m.commandeId, le: m.creeLe })) };
    });
  }
  private async soldes(tx: Tx, ids: string[]): Promise<Map<string, number>> {
    if (!ids.length) return new Map();
    const rs = await tx.select({ id: fidCartesMouvements.carteId, s: sql<number>`sum(${fidCartesMouvements.montant})::int` }).from(fidCartesMouvements).where(inArray(fidCartesMouvements.carteId, ids)).groupBy(fidCartesMouvements.carteId);
    return new Map(rs.map((r) => [r.id, r.s]));
  }
  /**
   * Le suivi des cartes cadeaux, à part des ventes (règle A15-R1) : ce qui a été vendu et ce qui a été dépensé sur la période, ce que le restaurant doit encore en repas
   * (cartes valables), et ce qui n'a pas été dépensé avant la date limite (cartes expirées). Ces montants ne sont pas du chiffre d'affaires : il naît quand la carte paie une addition.
   */
  async suivi(ctx: Contexte, e: string, o: { du?: Date; au?: Date } = {}) {
    return dans(this.base, ctx, e, APP, "fidelite.voir", async (tx) => {
      const cs = await tx.select().from(fidCartes).where(and(eq(fidCartes.etablissementId, e), eq(fidCartes.etat, "active")));
      const sommes = await this.soldes(tx, cs.map((c) => c.id)), maintenant = new Date();
      const du = o.du ?? new Date(0), au = o.au ?? new Date("9999-01-01T00:00:00Z");
      const r = await tx.execute(sql`SELECT
          coalesce(sum(montant) FILTER (WHERE sorte = 'achat'), 0)::int AS vendues, coalesce(-sum(montant) FILTER (WHERE sorte = 'utilisation'), 0)::int AS utilisees,
          coalesce(-sum(montant) FILTER (WHERE sorte = 'annulation'), 0)::int AS annulees,
          count(*) FILTER (WHERE sorte = 'achat')::int AS nombre
        FROM fid_cartes_mouvements WHERE etablissement_id = ${e}::uuid AND cree_le >= ${du.toISOString()}::timestamptz AND cree_le < ${au.toISOString()}::timestamptz`);
      const x = r.rows[0] as { vendues: number; utilisees: number; annulees: number; nombre: number };
      let encours = 0, expirees = 0;
      for (const c of cs) { const s = sommes.get(c.id) ?? 0; if (c.expireLe <= maintenant) expirees += s; else encours += s; }
      return { vendues: x.vendues, nombreVendues: x.nombre, utilisees: x.utilisees, annulees: x.annulees, encours, expirees };
    });
  }
}
