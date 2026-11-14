/** Les Factures (A38) : émettre une facture depuis une addition, un avoir, suivre l'envoi et le paiement. */
import { and, desc, eq, sql } from "drizzle-orm";
import { bigint, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { Base, Tx } from "../../socle/base/base.js";
import { etablissements } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { additionDe, dans } from "../salle/outils.js";
import { commandes } from "../salle/schema.js";
import { type Facture, inverser, type LigneFacture, lignesDepuisAddition, type Partie, texte, totaux, type Totaux, ubl } from "./document.js";

const le = (nom: string) => timestamp(nom, { withTimezone: true });
const factures = pgTable("factures", {
  id: uuid("id").primaryKey().defaultRandom(), compteId: uuid("compte_id").notNull(), etablissementId: uuid("etablissement_id").notNull(), numero: text("numero").notNull(),
  sorte: text("sorte").$type<"facture" | "avoir">().notNull(), commandeId: uuid("commande_id"), corrige: uuid("corrige"), vendeur: jsonb("vendeur").$type<Partie>().notNull(), client: jsonb("client").$type<Partie>().notNull(),
  lignes: jsonb("lignes").$type<LigneFacture[]>().notNull(), tva: jsonb("tva").$type<Totaux["tva"]>().notNull(), totalTtc: integer("total_ttc").notNull(), totalHt: integer("total_ht").notNull(),
  mentions: text("mentions").notNull().default(""), raison: text("raison"), emiseLe: le("emise_le").notNull().defaultNow(), par: uuid("par"),
});
const suivi = pgTable("facture_suivi", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(), compteId: uuid("compte_id").notNull(), factureId: uuid("facture_id").notNull(),
  sorte: text("sorte").$type<"envoyee" | "payee" | "relance">().notNull(), montant: integer("montant"), detail: text("detail"), le: le("le").notNull().defaultNow(), par: uuid("par"),
});
const APP = { cle: "factures", nom: "Les Factures" };
type Ligne = typeof factures.$inferSelect;

export class Factures {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie) {}

  /** Le prochain numéro, sans trou ni doublon : le compteur est verrouillé le temps de l'émission (règle A38-R1). */
  private async numero(tx: Tx, compteId: string, e: string, fuseau: string): Promise<string> {
    const r = await tx.execute(sql`
      INSERT INTO facture_compteurs (compte_id, etablissement_id, annee, dernier) VALUES (${compteId}::uuid, ${e}::uuid, extract(year FROM now() AT TIME ZONE ${fuseau})::int, 1)
      ON CONFLICT (etablissement_id, annee) DO UPDATE SET dernier = facture_compteurs.dernier + 1 RETURNING annee, dernier`);
    const { annee, dernier } = r.rows[0] as { annee: number; dernier: number };
    return `${annee}-${String(dernier).padStart(4, "0")}`;
  }
  private document(f: Ligne, numeroCorrige?: string | null): Facture {
    return { numero: f.numero, sorte: f.sorte, emiseLe: f.emiseLe, vendeur: f.vendeur, client: f.client, lignes: f.lignes, totaux: { tva: f.tva, totalTtc: f.totalTtc, totalHt: f.totalHt }, mentions: f.mentions, corrige: numeroCorrige ?? null, raison: f.raison };
  }

  /**
   * Émet une facture à partir d'une addition réglée. Elle reprend les plats dus, la remise et la TVA par taux de l'addition (règle A38-R3).
   * Une addition n'a qu'une facture en cours : pour la refaire, on émet d'abord un avoir.
   */
  async emettre(ctx: Contexte, e: string, commandeId: string, client: Partie): Promise<{ id: string; numero: string }> {
    if (!client.nom?.trim()) throw invalide("client-manquant", "Indiquez le nom de l'entreprise à facturer.", { champ: "nom" });
    if (client.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(client.email.trim())) throw invalide("email-invalide", "Cette adresse e-mail n'est pas valide. Vérifiez-la.", { champ: "email" });
    return dans(this.base, ctx, e, APP, "factures.emettre", async (tx) => {
      const [c] = await tx.select().from(commandes).where(and(eq(commandes.id, commandeId), eq(commandes.etablissementId, e)));
      if (!c) throw introuvable("Cette addition");
      const a = await additionDe(tx, commandeId);
      if (!a.addition.reglee) throw conflit("addition-non-reglee", "Cette addition n'est pas encore réglée. La facture se fait une fois le paiement reçu.");
      const deja = await tx.select({ sorte: factures.sorte, numero: factures.numero }).from(factures).where(eq(factures.commandeId, commandeId)).orderBy(desc(factures.emiseLe)).limit(1);
      if (deja[0]?.sorte === "facture") throw conflit("deja-facturee", `Cette addition a déjà la facture n° ${deja[0].numero}. Pour la corriger, émettez d'abord un avoir.`, { numero: deja[0].numero });
      const [etab] = await tx.select().from(etablissements).where(eq(etablissements.id, e));
      const lignes = lignesDepuisAddition(a.lignes, a.addition.remise), t = totaux(lignes);
      const [f] = await tx.insert(factures).values({
        compteId: ctx.compteId, etablissementId: e, numero: await this.numero(tx, ctx.compteId, e, etab!.fuseau), sorte: "facture", commandeId, par: ctx.membreId,
        vendeur: { nom: etab!.nom, adresse: etab!.adresse, codePostal: etab!.codePostal, ville: etab!.ville, pays: etab!.pays, numeroTva: etab!.numeroEntreprise, email: etab!.email },
        client: { nom: client.nom.trim(), adresse: client.adresse?.trim() || null, codePostal: client.codePostal?.trim() || null, ville: client.ville?.trim() || null, pays: client.pays?.trim() || etab!.pays, numeroTva: client.numeroTva?.trim() || null, email: client.email?.trim().toLowerCase() || null },
        lignes, tva: t.tva, totalTtc: t.totalTtc, totalHt: t.totalHt, mentions: typeof etab!.reglages.mentionsFacture === "string" ? etab!.reglages.mentionsFacture : "",
      }).returning({ id: factures.id, numero: factures.numero });
      // l'addition est réglée : la facture est payée dès son émission
      await tx.insert(suivi).values({ compteId: ctx.compteId, factureId: f!.id, sorte: "payee", montant: t.totalTtc, detail: "Réglée à l'addition", par: ctx.membreId });
      await noter(tx, ctx, "facture.emise", { etablissementId: e, cible: f!.numero, donnees: { client: client.nom.trim(), total: t.totalTtc } });
      await this.evenements.publier(tx, ctx.compteId, "factures", "factures.facture.emise", { etablissementId: e, donnees: { factureId: f!.id, numero: f!.numero, total: t.totalTtc } });
      return f!;
    });
  }
  /** Un avoir annule une facture : c'est la seule façon de la corriger (règle A38-R1). */
  async avoir(ctx: Contexte, e: string, factureId: string, raison: string): Promise<{ id: string; numero: string }> {
    if (!raison.trim()) throw invalide("raison-manquante", "Indiquez pourquoi cette facture est annulée : la raison figure sur l'avoir.");
    return dans(this.base, ctx, e, APP, "factures.emettre", async (tx) => {
      const [f] = await tx.select().from(factures).where(and(eq(factures.id, factureId), eq(factures.etablissementId, e)));
      if (!f || f.sorte !== "facture") throw introuvable("Cette facture");
      const [deja] = await tx.select({ numero: factures.numero }).from(factures).where(eq(factures.corrige, factureId));
      if (deja) throw conflit("deja-annulee", `Cette facture est déjà annulée par l'avoir n° ${deja.numero}.`);
      const [etab] = await tx.select({ fuseau: etablissements.fuseau }).from(etablissements).where(eq(etablissements.id, e));
      const lignes = inverser(f.lignes), t = totaux(lignes);
      const [a] = await tx.insert(factures).values({ compteId: ctx.compteId, etablissementId: e, numero: await this.numero(tx, ctx.compteId, e, etab!.fuseau), sorte: "avoir", commandeId: f.commandeId, corrige: factureId, par: ctx.membreId,
        vendeur: f.vendeur, client: f.client, lignes, tva: t.tva, totalTtc: t.totalTtc, totalHt: t.totalHt, mentions: f.mentions, raison: raison.trim() }).returning({ id: factures.id, numero: factures.numero });
      await noter(tx, ctx, "facture.avoir", { etablissementId: e, cible: a!.numero, donnees: { annule: f.numero, raison: raison.trim() } });
      await this.evenements.publier(tx, ctx.compteId, "factures", "factures.avoir.emis", { etablissementId: e, donnees: { factureId: a!.id, numero: a!.numero, annule: f.numero } });
      return a!;
    });
  }

  /** Les factures et les avoirs, du plus récent au plus ancien, avec leur état : payée, envoyée, annulée par un avoir. */
  async liste(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "factures.voir", async (tx) => {
      const fs = await tx.select().from(factures).where(eq(factures.etablissementId, e)).orderBy(desc(factures.emiseLe), desc(factures.numero));
      const ss = await tx.select().from(suivi);
      return fs.map((f) => ({ id: f.id, numero: f.numero, sorte: f.sorte, client: f.client.nom, totalTtc: f.totalTtc, emiseLe: f.emiseLe,
        annuleePar: fs.find((x) => x.corrige === f.id)?.numero ?? null, corrige: fs.find((x) => x.id === f.corrige)?.numero ?? null,
        payee: ss.some((s) => s.factureId === f.id && s.sorte === "payee"), envoyee: ss.some((s) => s.factureId === f.id && s.sorte === "envoyee") }));
    });
  }
  /** Une facture : son contenu figé, son texte, son fichier électronique et son suivi. */
  async detail(ctx: Contexte, e: string, factureId: string) {
    return dans(this.base, ctx, e, APP, "factures.voir", async (tx) => {
      const { f, doc, fuseau, monnaie } = await this.charger(tx, e, factureId);
      return { id: f.id, ...doc, texte: texte(doc, fuseau), ubl: ubl(doc, monnaie), suivi: await tx.select({ sorte: suivi.sorte, montant: suivi.montant, detail: suivi.detail, le: suivi.le }).from(suivi).where(eq(suivi.factureId, factureId)).orderBy(suivi.id) };
    });
  }
  private async charger(tx: Tx, e: string, factureId: string) {
    const [f] = await tx.select().from(factures).where(and(eq(factures.id, factureId), eq(factures.etablissementId, e)));
    if (!f) throw introuvable("Cette facture");
    const [origine] = f.corrige ? await tx.select({ numero: factures.numero }).from(factures).where(eq(factures.id, f.corrige)) : [];
    const [etab] = await tx.select({ fuseau: etablissements.fuseau, monnaie: etablissements.monnaie }).from(etablissements).where(eq(etablissements.id, e));
    return { f, doc: this.document(f, origine?.numero), fuseau: etab!.fuseau, monnaie: etab!.monnaie };
  }
  /** Envoie la facture au client par e-mail, au nom du restaurant. L'envoi est noté dans le suivi ; la facture ne change pas. */
  async envoyer(ctx: Contexte, e: string, factureId: string, email?: string): Promise<{ email: string }> {
    return dans(this.base, ctx, e, APP, "factures.emettre", async (tx) => {
      const { f, doc, fuseau } = await this.charger(tx, e, factureId);
      const adresse = (email ?? f.client.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adresse)) throw invalide("email-manquant", "Indiquez l'adresse e-mail du client pour lui envoyer la facture.", { champ: "email" });
      await this.messagerie.ecrire(tx, { canal: "email", destinataire: adresse, expediteur: f.vendeur.nom, modele: "facture", compteId: ctx.compteId,
        sujet: `${f.sorte === "avoir" ? "Avoir" : "Facture"} n° ${f.numero}, ${f.vendeur.nom}`, corps: `Bonjour,\n\nVoici votre ${f.sorte === "avoir" ? "avoir" : "facture"}.\n\n${texte(doc, fuseau)}\n\nMerci de votre confiance.\n${f.vendeur.nom}` });
      await tx.insert(suivi).values({ compteId: ctx.compteId, factureId, sorte: "envoyee", detail: adresse, par: ctx.membreId });
      return { email: adresse };
    });
  }
}
