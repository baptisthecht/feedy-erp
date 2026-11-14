/** L'app Achats (A26) : les fournisseurs et leurs prix, les commandes, la réception des livraisons et les factures. Montants hors taxes. */
import { and, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { ingredients } from "../carte/schema.js";
import { dans, etablissement } from "../salle/outils.js";
import { comparerOffres, coutDe, ecartsReception, haussesDePrix, plusCher, proposerCommandes, texteCommande } from "./calcul.js";
import { type Fiches, prixDe } from "./fiches.js";
import { APPS } from "./manifeste.js";
import { articles, catalogue, commandesAchat, type EtatCommande, fournisseurs, lignesAchat, mouvements } from "./schema.js";
import type { Stocks } from "./stocks.js";

const entier = (v: unknown, min: number) => Number.isSafeInteger(v) && (v as number) >= min;
/** Sur combien de jours on regarde les ventes pour proposer une commande. */
const JOURS_OBSERVES = 7;

export interface FournisseurSaisi {
  nom: string; email?: string | null; telephone?: string | null;
  /** Jours où l'on commande et jours où il livre : 1 = lundi, 7 = dimanche. */
  joursCommande?: number[]; joursLivraison?: number[];
  /** Minimum de commande, en centimes hors taxes. */
  minimum?: number; note?: string;
}
export interface OffreSaisie { ingredientId: string; reference?: string | null; conditionnement: string; facteur: number; prix: number }
/** Une ligne de commande. Sans conditionnement ni prix, on prend ceux du catalogue du fournisseur. */
export interface LigneSaisie { ingredientId: string; quantite: number; conditionnement?: string; facteur?: number; prix?: number; reference?: string | null }
export interface Reception {
  /** Ce qui est arrivé, ligne par ligne. Une ligne absente est comptée comme non livrée. « prix » : le prix réel par conditionnement, s'il diffère. */
  lignes: { ligneId: string; recue: number; prix?: number }[];
  /** Ce qui est arrivé sans avoir été commandé. */
  ajouts?: (Omit<LigneSaisie, "quantite"> & { recue: number })[];
}

export class Achats {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly stocks: Stocks, private readonly fiches: Fiches) {}

  // ---------- Fournisseurs et catalogue (fonctions A26-F1 et F5)
  private verifier(f: Partial<FournisseurSaisi>, partiel = false): void {
    if (!partiel || f.nom !== undefined) if (!f.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom au fournisseur.", { champ: "nom" });
    for (const j of [...(f.joursCommande ?? []), ...(f.joursLivraison ?? [])]) if (!Number.isInteger(j) || j < 1 || j > 7) throw invalide("jour-invalide", "Indiquez les jours de lundi (1) à dimanche (7).");
    if (f.minimum !== undefined && !entier(f.minimum, 0)) throw invalide("minimum-invalide", "Le minimum de commande est un montant en centimes, positif.", { champ: "minimum" });
    if (f.email && !/^\S+@\S+\.\S+$/.test(f.email.trim())) throw invalide("email-invalide", "Cette adresse e-mail n'est pas complète. Vérifiez-la.", { champ: "email" });
  }
  private champs(f: Partial<FournisseurSaisi>) {
    return {
      ...(f.nom !== undefined && { nom: f.nom.trim() }), ...(f.email !== undefined && { email: f.email?.trim() || null }), ...(f.telephone !== undefined && { telephone: f.telephone?.trim() || null }),
      ...(f.joursCommande !== undefined && { joursCommande: [...new Set(f.joursCommande)].sort() }), ...(f.joursLivraison !== undefined && { joursLivraison: [...new Set(f.joursLivraison)].sort() }),
      ...(f.minimum !== undefined && { minimum: f.minimum }), ...(f.note !== undefined && { note: f.note.trim() }),
    };
  }
  async creerFournisseur(ctx: Contexte, e: string, f: FournisseurSaisi): Promise<string> {
    this.verifier(f);
    return dans(this.base, ctx, e, APPS.achats, "achats.fournisseurs", async (tx) => {
      const [x] = await tx.insert(fournisseurs).values({ compteId: ctx.compteId, etablissementId: e, nom: f.nom.trim(), ...this.champs(f) }).returning({ id: fournisseurs.id });
      await noter(tx, ctx, "achats.fournisseur.cree", { etablissementId: e, cible: f.nom.trim() });
      return x!.id;
    });
  }
  async modifierFournisseur(ctx: Contexte, e: string, fournisseurId: string, f: Partial<FournisseurSaisi>): Promise<void> {
    this.verifier(f, true);
    await dans(this.base, ctx, e, APPS.achats, "achats.fournisseurs", async (tx) => {
      await this.fournisseur(tx, e, fournisseurId);
      const champs = this.champs(f);
      if (Object.keys(champs).length) await tx.update(fournisseurs).set(champs).where(eq(fournisseurs.id, fournisseurId));
    });
  }
  /** Met un fournisseur à la Corbeille. Ses commandes passées restent ; il peut en revenir. */
  async supprimerFournisseur(ctx: Contexte, e: string, fournisseurId: string, supprime = true): Promise<void> {
    await dans(this.base, ctx, e, APPS.achats, "achats.fournisseurs", async (tx) => {
      const [f] = await tx.update(fournisseurs).set({ supprimeLe: supprime ? new Date() : null }).where(and(eq(fournisseurs.id, fournisseurId), eq(fournisseurs.etablissementId, e))).returning({ nom: fournisseurs.nom });
      if (!f) throw introuvable("Ce fournisseur");
      await noter(tx, ctx, supprime ? "achats.fournisseur.corbeille" : "achats.fournisseur.restaure", { etablissementId: e, cible: f.nom });
    });
  }
  private async fournisseur(tx: Tx, e: string, id: string) {
    const [f] = await tx.select().from(fournisseurs).where(and(eq(fournisseurs.id, id), eq(fournisseurs.etablissementId, e), isNull(fournisseurs.supprimeLe)));
    if (!f) throw introuvable("Ce fournisseur");
    return f;
  }
  /** Les fournisseurs, chacun avec son catalogue. « corbeille » : ceux qui y sont. */
  fournisseurs(ctx: Contexte, e: string, o: { corbeille?: boolean } = {}) {
    return dans(this.base, ctx, e, APPS.achats, null, async (tx) => {
      const fs = await tx.select().from(fournisseurs).where(and(eq(fournisseurs.etablissementId, e), o.corbeille ? sql`${fournisseurs.supprimeLe} IS NOT NULL` : isNull(fournisseurs.supprimeLe))).orderBy(fournisseurs.nom);
      const offres = fs.length ? await tx.select({ o: catalogue, nom: ingredients.nom, unite: articles.unite }).from(catalogue).innerJoin(ingredients, eq(ingredients.id, catalogue.ingredientId))
        .innerJoin(articles, eq(articles.ingredientId, catalogue.ingredientId)).where(inArray(catalogue.fournisseurId, fs.map((f) => f.id))).orderBy(ingredients.nom) : [];
      return fs.map((f) => ({
        id: f.id, nom: f.nom, email: f.email, telephone: f.telephone, joursCommande: f.joursCommande, joursLivraison: f.joursLivraison, minimum: f.minimum, note: f.note,
        catalogue: offres.filter((x) => x.o.fournisseurId === f.id).map(({ o, nom, unite }) => ({ ingredientId: o.ingredientId, ingredient: nom, unite, reference: o.reference, conditionnement: o.conditionnement, facteur: o.facteur, prix: o.prix })),
      }));
    });
  }
  private offre(o: { conditionnement?: string; facteur?: number; prix?: number }): void {
    if (!o.conditionnement?.trim() || !entier(o.facteur, 1)) throw invalide("conditionnement-invalide", "Indiquez le conditionnement et ce qu'il contient dans l'unité de l'ingrédient : « caisse de 6 », 6.", { champ: "conditionnement" });
    if (!entier(o.prix, 0)) throw invalide("prix-invalide", "Indiquez le prix du conditionnement, hors taxes, en centimes.", { champ: "prix" });
  }
  /** Ajoute un produit au catalogue d'un fournisseur, ou change son conditionnement et son prix. Un produit par fournisseur. */
  async reglerOffre(ctx: Contexte, e: string, fournisseurId: string, o: OffreSaisie): Promise<void> {
    this.offre(o);
    await dans(this.base, ctx, e, APPS.achats, "achats.fournisseurs", async (tx) => {
      await this.fournisseur(tx, e, fournisseurId);
      await this.article(tx, e, o.ingredientId);
      const v = { reference: o.reference?.trim() || null, conditionnement: o.conditionnement.trim(), facteur: o.facteur, prix: o.prix };
      await tx.insert(catalogue).values({ compteId: ctx.compteId, fournisseurId, ingredientId: o.ingredientId, ...v }).onConflictDoUpdate({ target: [catalogue.fournisseurId, catalogue.ingredientId], set: v });
    });
  }
  async retirerOffre(ctx: Contexte, e: string, fournisseurId: string, ingredientId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.achats, "achats.fournisseurs", async (tx) => {
      await this.fournisseur(tx, e, fournisseurId);
      await tx.delete(catalogue).where(and(eq(catalogue.fournisseurId, fournisseurId), eq(catalogue.ingredientId, ingredientId)));
    });
  }
  /** L'ingrédient et son unité. Sans unité, on ne peut ni le mettre dans un catalogue ni le commander. */
  private async article(tx: Tx, e: string, ingredientId: string) {
    const [x] = await tx.select({ nom: ingredients.nom, a: articles }).from(ingredients).leftJoin(articles, eq(articles.ingredientId, ingredients.id)).where(and(eq(ingredients.id, ingredientId), eq(ingredients.etablissementId, e)));
    if (!x) throw introuvable("Cet ingrédient");
    if (!x.a) throw conflit("unite-manquante", `Indiquez d'abord l'unité de ${x.nom} (grammes, millilitres ou pièces) dans les Fiches techniques.`, { ingredientId });
    return { nom: x.nom, a: x.a };
  }
  /** Le prix d'un même produit chez chaque fournisseur, du moins cher au plus cher, ramené au kilo, au litre ou à la pièce (fonction A26-F7). */
  comparer(ctx: Contexte, e: string, ingredientId: string) {
    return dans(this.base, ctx, e, APPS.achats, null, async (tx) => {
      const { nom, a } = await this.article(tx, e, ingredientId);
      const offres = await tx.select({ fournisseurId: fournisseurs.id, fournisseur: fournisseurs.nom, reference: catalogue.reference, conditionnement: catalogue.conditionnement, facteur: catalogue.facteur, prix: catalogue.prix })
        .from(catalogue).innerJoin(fournisseurs, eq(fournisseurs.id, catalogue.fournisseurId)).where(and(eq(catalogue.ingredientId, ingredientId), eq(fournisseurs.etablissementId, e), isNull(fournisseurs.supprimeLe)));
      return { ingredientId, ingredient: nom, unite: a.unite, mesure: a.unite === "g" ? "kilo" : a.unite === "ml" ? "litre" : "pièce", dernierPrix: prixDe(a), offres: comparerOffres(offres, a.unite) };
    });
  }

  // ---------- Commandes proposées (fonction A26-F2)
  /** Ce qu'il faudrait commander, par fournisseur, d'après le stock, les seuils et les ventes des sept derniers jours. */
  proposition(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.achats, "achats.commander", async (tx) => {
      const as = await tx.select({ a: articles, nom: ingredients.nom }).from(articles).innerJoin(ingredients, eq(ingredients.id, articles.ingredientId)).where(and(eq(articles.etablissementId, e), eq(articles.suivi, true)));
      // les ventes nettes : ce qu'une annulation a remis ne compte pas
      const ventes = new Map((await tx.select({ id: mouvements.ingredientId, n: sql<number>`(-sum(${mouvements.quantite}))::int` }).from(mouvements)
        .where(and(eq(mouvements.etablissementId, e), eq(mouvements.sorte, "vente"), gte(mouvements.creeLe, sql`now() - make_interval(days => ${JOURS_OBSERVES})`))).groupBy(mouvements.ingredientId)).map((v) => [v.id, Math.max(0, v.n)]));
      const fs = await tx.select({ id: fournisseurs.id, nom: fournisseurs.nom, minimum: fournisseurs.minimum }).from(fournisseurs).where(and(eq(fournisseurs.etablissementId, e), isNull(fournisseurs.supprimeLe))).orderBy(fournisseurs.nom);
      const offres = fs.length ? await tx.select().from(catalogue).where(inArray(catalogue.fournisseurId, fs.map((f) => f.id))) : [];
      return { joursObserves: JOURS_OBSERVES, ...proposerCommandes(as.map(({ a, nom }) => ({ ingredientId: a.ingredientId, nom, unite: a.unite, quantite: a.quantite, seuil: a.seuil, aRecommander: a.aRecommander, consommation: ventes.get(a.ingredientId) ?? 0 })), offres, fs) };
    });
  }

  // ---------- Commandes
  /** Les lignes prêtes à écrire : le conditionnement et le prix viennent de la saisie, sinon du catalogue du fournisseur. */
  private async lignes(tx: Tx, e: string, fournisseurId: string, ls: LigneSaisie[]) {
    const offres = await tx.select().from(catalogue).where(eq(catalogue.fournisseurId, fournisseurId));
    const pretes = [];
    for (const [ordre, l] of ls.entries()) {
      const { nom } = await this.article(tx, e, l.ingredientId), o = offres.find((x) => x.ingredientId === l.ingredientId);
      const v = { conditionnement: l.conditionnement ?? o?.conditionnement, facteur: l.facteur ?? o?.facteur, prix: l.prix ?? o?.prix };
      if (v.conditionnement === undefined && !o) throw invalide("hors-catalogue", `${nom} n'est pas au catalogue de ce fournisseur. Indiquez son conditionnement et son prix, ou ajoutez-le au catalogue.`, { ingredientId: l.ingredientId });
      this.offre(v);
      pretes.push({ ingredientId: l.ingredientId, ingredient: nom, reference: (l.reference !== undefined ? l.reference : o?.reference)?.trim() || null, conditionnement: v.conditionnement!.trim(), facteur: v.facteur!, quantite: l.quantite, prix: v.prix!, ordre });
    }
    return pretes;
  }
  private quantites(ls: LigneSaisie[]): void {
    if (!ls.length) throw invalide("commande-vide", "Ajoutez au moins un produit à la commande.");
    if (ls.some((l) => !entier(l.quantite, 1))) throw invalide("quantite-invalide", "Indiquez combien de conditionnements commander, en nombre entier.");
    if (new Set(ls.map((l) => l.ingredientId)).size !== ls.length) throw invalide("produit-en-double", "Un produit apparaît deux fois. Gardez une seule ligne par produit.");
  }
  private async numero(tx: Tx, e: string): Promise<number> {
    const [n] = await tx.select({ n: sql<number>`coalesce(max(${commandesAchat.numero}), 0)::int` }).from(commandesAchat).where(eq(commandesAchat.etablissementId, e));
    return (n?.n ?? 0) + 1;
  }
  /** Prépare une commande : un brouillon, qu'on peut encore changer. */
  async creerCommande(ctx: Contexte, e: string, c: { fournisseurId: string; lignes: LigneSaisie[]; note?: string }): Promise<string> {
    this.quantites(c.lignes);
    return dans(this.base, ctx, e, APPS.achats, "achats.commander", async (tx) => {
      await this.fournisseur(tx, e, c.fournisseurId);
      const ls = await this.lignes(tx, e, c.fournisseurId, c.lignes);
      const [x] = await tx.insert(commandesAchat).values({ compteId: ctx.compteId, etablissementId: e, fournisseurId: c.fournisseurId, numero: await this.numero(tx, e), note: c.note?.trim() ?? "", creePar: ctx.membreId }).returning({ id: commandesAchat.id });
      await tx.insert(lignesAchat).values(ls.map((l) => ({ ...l, compteId: ctx.compteId, commandeId: x!.id })));
      return x!.id;
    });
  }
  private async commandeEn(tx: Tx, e: string, id: string, etats: EtatCommande[], sinon: string) {
    const [c] = await tx.select().from(commandesAchat).where(and(eq(commandesAchat.id, id), eq(commandesAchat.etablissementId, e))).for("update");
    if (!c) throw introuvable("Cette commande");
    if (!etats.includes(c.etat)) throw conflit(`commande-${c.etat}`, sinon, { etat: c.etat });
    return c;
  }
  /** Change les lignes ou la note d'un brouillon. */
  async modifierCommande(ctx: Contexte, e: string, commandeId: string, c: { lignes?: LigneSaisie[]; note?: string }): Promise<void> {
    if (c.lignes) this.quantites(c.lignes);
    await dans(this.base, ctx, e, APPS.achats, "achats.commander", async (tx) => {
      const cmd = await this.commandeEn(tx, e, commandeId, ["brouillon"], "Cette commande est déjà passée : elle ne se modifie plus. Annulez-la et préparez-en une autre, ou notez les écarts à la réception.");
      if (c.note !== undefined) await tx.update(commandesAchat).set({ note: c.note.trim() }).where(eq(commandesAchat.id, commandeId));
      if (c.lignes) {
        const ls = await this.lignes(tx, e, cmd.fournisseurId, c.lignes);
        await tx.delete(lignesAchat).where(eq(lignesAchat.commandeId, commandeId));
        await tx.insert(lignesAchat).values(ls.map((l) => ({ ...l, compteId: ctx.compteId, commandeId })));
      }
    });
  }
  /**
   * Passe la commande : elle ne se modifie plus, et le texte à envoyer au fournisseur est rendu (fonction A26-F6).
   * Feedy n'envoie pas l'e-mail : le texte se copie, ou se lit au téléphone.
   */
  async passerCommande(ctx: Contexte, e: string, commandeId: string) {
    return dans(this.base, ctx, e, APPS.achats, "achats.commander", async (tx) => {
      const c = await this.commandeEn(tx, e, commandeId, ["brouillon"], "Cette commande n'est plus un brouillon : elle a déjà été passée, reçue ou annulée.");
      await tx.update(commandesAchat).set({ etat: "passee", passeeLe: new Date(), passeePar: ctx.membreId }).where(eq(commandesAchat.id, commandeId));
      const vue = await this.voir(tx, e, commandeId);
      await noter(tx, ctx, "achats.commande.passee", { etablissementId: e, cible: `${vue.fournisseur.nom} n° ${c.numero}`, donnees: { total: vue.total } });
      await this.evenements.publier(tx, ctx.compteId, "achats", "achats.commande.passee", { etablissementId: e, donnees: { commandeId, numero: c.numero, fournisseur: vue.fournisseur.nom, total: vue.total } });
      return vue;
    });
  }
  /** Annule une commande qui n'a pas été reçue. */
  async annulerCommande(ctx: Contexte, e: string, commandeId: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.achats, "achats.commander", async (tx) => {
      const c = await this.commandeEn(tx, e, commandeId, ["brouillon", "passee"], "Cette commande est déjà reçue ou annulée.");
      await tx.update(commandesAchat).set({ etat: "annulee" }).where(eq(commandesAchat.id, commandeId));
      await noter(tx, ctx, "achats.commande.annulee", { etablissementId: e, cible: `n° ${c.numero}` });
    });
  }
  commandes(ctx: Contexte, e: string, o: { etat?: EtatCommande } = {}) {
    return dans(this.base, ctx, e, APPS.achats, null, (tx) => tx.select({
      id: commandesAchat.id, numero: commandesAchat.numero, etat: commandesAchat.etat, sansCommande: commandesAchat.sansCommande, fournisseurId: commandesAchat.fournisseurId, fournisseur: fournisseurs.nom,
      creeLe: commandesAchat.creeLe, passeeLe: commandesAchat.passeeLe, recueLe: commandesAchat.recueLe, factureNumero: commandesAchat.factureNumero,
      total: sql<number>`(SELECT coalesce(sum(l.quantite * l.prix), 0)::int FROM achat_commande_lignes l WHERE l.commande_id = ${commandesAchat.id})`,
      totalRecu: sql<number | null>`(SELECT sum(l.recue * coalesce(l.prix_recu, l.prix))::int FROM achat_commande_lignes l WHERE l.commande_id = ${commandesAchat.id})`,
    }).from(commandesAchat).innerJoin(fournisseurs, eq(fournisseurs.id, commandesAchat.fournisseurId))
      .where(and(eq(commandesAchat.etablissementId, e), o.etat ? eq(commandesAchat.etat, o.etat) : undefined)).orderBy(desc(commandesAchat.numero)));
  }
  /** Une commande, avec ses lignes, le texte à envoyer, et les écarts entre la commande, la livraison et la facture (règle A26-R2). */
  commande(ctx: Contexte, e: string, commandeId: string) {
    return dans(this.base, ctx, e, APPS.achats, null, (tx) => this.voir(tx, e, commandeId));
  }
  private async voir(tx: Tx, e: string, commandeId: string) {
    const [c] = await tx.select().from(commandesAchat).where(and(eq(commandesAchat.id, commandeId), eq(commandesAchat.etablissementId, e)));
    if (!c) throw introuvable("Cette commande");
    const [f] = await tx.select().from(fournisseurs).where(eq(fournisseurs.id, c.fournisseurId));
    const ls = await tx.select().from(lignesAchat).where(eq(lignesAchat.commandeId, commandeId)).orderBy(lignesAchat.ordre);
    const total = ls.reduce((s, l) => s + l.quantite * l.prix, 0);
    return {
      id: c.id, numero: c.numero, etat: c.etat, sansCommande: c.sansCommande, note: c.note, creeLe: c.creeLe, passeeLe: c.passeeLe, recueLe: c.recueLe,
      fournisseur: { id: f!.id, nom: f!.nom, email: f!.email, telephone: f!.telephone, minimum: f!.minimum },
      lignes: ls.map((l) => ({ id: l.id, ingredientId: l.ingredientId, ingredient: l.ingredient, reference: l.reference, conditionnement: l.conditionnement, facteur: l.facteur, quantite: l.quantite, prix: l.prix, recue: l.recue, prixRecu: l.prixRecu, prixPrecedent: l.prixPrecedent })),
      total, sousLeMinimum: !c.sansCommande && total < f!.minimum,
      totalRecu: c.etat === "recue" ? ls.reduce((s, l) => s + (l.recue ?? 0) * (l.prixRecu ?? l.prix), 0) : null,
      facture: c.factureNumero ? { numero: c.factureNumero, date: c.factureDate, montant: c.factureMontant } : null,
      ecarts: ecartsReception(ls, { sansCommande: c.sansCommande, factureMontant: c.factureMontant }), hausses: haussesDePrix(ls),
      message: texteCommande({ etablissement: (await etablissement(tx, e)).nom, fournisseur: f!.nom, numero: c.numero, lignes: ls, note: c.note }),
    };
  }

  // ---------- Réception (fonction A26-F3, règle A26-R1, critère A26-C1)
  /**
   * Réceptionne la livraison d'une commande passée. Ce qui est arrivé entre en stock, le prix payé devient le dernier prix d'achat (donc le coût des plats),
   * les ingrédients en rupture reviennent en vente, et les écarts avec la commande sont signalés. Une commande se reçoit en une fois : ce qui manque est un écart.
   */
  async recevoir(ctx: Contexte, e: string, commandeId: string, r: Reception) {
    for (const l of r.lignes) { if (!entier(l.recue, 0)) throw invalide("quantite-invalide", "Indiquez combien de conditionnements sont arrivés, en nombre entier (0 si rien n'est arrivé)."); if (l.prix !== undefined && !entier(l.prix, 0)) throw invalide("prix-invalide", "Indiquez le prix du conditionnement, hors taxes, en centimes."); }
    for (const a of r.ajouts ?? []) if (!entier(a.recue, 1)) throw invalide("quantite-invalide", "Indiquez combien de conditionnements sont arrivés, en nombre entier.");
    return dans(this.base, ctx, e, APPS.achats, "achats.recevoir", async (tx) => {
      const c = await this.commandeEn(tx, e, commandeId, ["passee"], "Seule une commande passée se réceptionne. Passez d'abord cette commande, ou vérifiez qu'elle n'est pas déjà reçue.");
      return this.entrer(tx, ctx, e, c, r);
    });
  }
  /** Réceptionne une livraison qui n'a pas été commandée dans Feedy (une commande passée par téléphone, un marché). */
  async recevoirSansCommande(ctx: Contexte, e: string, l: { fournisseurId: string; lignes: (Omit<LigneSaisie, "quantite"> & { recue: number })[] }) {
    if (!l.lignes.length) throw invalide("livraison-vide", "Ajoutez au moins un produit reçu.");
    if (l.lignes.some((x) => !entier(x.recue, 1))) throw invalide("quantite-invalide", "Indiquez combien de conditionnements sont arrivés, en nombre entier.");
    return dans(this.base, ctx, e, APPS.achats, "achats.recevoir", async (tx) => {
      await this.fournisseur(tx, e, l.fournisseurId);
      const [c] = await tx.insert(commandesAchat).values({ compteId: ctx.compteId, etablissementId: e, fournisseurId: l.fournisseurId, numero: await this.numero(tx, e), etat: "passee", sansCommande: true, creePar: ctx.membreId }).returning();
      return this.entrer(tx, ctx, e, c!, { lignes: [], ajouts: l.lignes });
    });
  }
  private async entrer(tx: Tx, ctx: Contexte, e: string, c: { id: string; numero: number; fournisseurId: string }, r: Reception) {
    const ls = await tx.select().from(lignesAchat).where(eq(lignesAchat.commandeId, c.id)).orderBy(lignesAchat.ordre);
    const inconnue = r.lignes.find((x) => !ls.some((l) => l.id === x.ligneId));
    if (inconnue) throw invalide("ligne-inconnue", "Une des lignes ne fait pas partie de cette commande.", { ligneId: inconnue.ligneId });
    const ajouts = r.ajouts?.length ? await this.lignes(tx, e, c.fournisseurId, r.ajouts.map((a) => ({ ...a, quantite: 0 }))) : [];
    if (ajouts.some((a) => ls.some((l) => l.ingredientId === a.ingredientId)) || new Set(ajouts.map((a) => a.ingredientId)).size !== ajouts.length) throw invalide("produit-en-double", "Un produit ajouté est déjà sur la commande. Indiquez la quantité reçue sur sa ligne.");
    const ajoutees = ajouts.length ? await tx.insert(lignesAchat).values(ajouts.map((a, k) => ({ ...a, compteId: ctx.compteId, commandeId: c.id, ordre: ls.length + k }))).returning() : [];
    const recues = [...ls.map((l) => { const x = r.lignes.find((y) => y.ligneId === l.id); return { l, recue: x?.recue ?? 0, prixRecu: x?.prix ?? l.prix }; }), ...ajoutees.map((l, k) => ({ l, recue: r.ajouts![k]!.recue, prixRecu: l.prix }))]
      .sort((x, y) => x.l.ingredientId.localeCompare(y.l.ingredientId));
    const retours: string[] = [];
    for (const { l, recue, prixRecu } of recues) {
      const [a] = await tx.select().from(articles).where(and(eq(articles.ingredientId, l.ingredientId), eq(articles.etablissementId, e))).for("update");
      const avant = a ? prixDe(a) : null, apres = { centimes: prixRecu, pour: l.facteur };
      await tx.update(lignesAchat).set({ recue, prixRecu, prixPrecedent: avant ? coutDe(l.facteur, avant) : null }).where(eq(lignesAchat.id, l.id));
      if (!a || recue === 0) continue; // l'ingrédient a été retiré de la Carte depuis, ou rien n'est arrivé
      // règle A26-R1 : le prix payé devient le dernier prix d'achat, donc le coût des plats
      if (!avant || plusCher(avant, apres) || plusCher(apres, avant)) {
        await tx.update(articles).set({ prixCentimes: apres.centimes, prixPour: apres.pour }).where(eq(articles.ingredientId, l.ingredientId));
        await this.fiches.prixChange(tx, ctx, e, { id: l.ingredientId, nom: l.ingredient }, avant, apres);
      }
      const m = await this.stocks.bouger(tx, ctx, e, l.ingredientId, { sorte: "reception", delta: recue * l.facteur, cout: recue * prixRecu, origineId: c.id, raison: `Commande n° ${c.numero}`, retour: true });
      if (m?.retour) retours.push(m.retour);
    }
    await tx.update(commandesAchat).set({ etat: "recue", recueLe: new Date(), recuePar: ctx.membreId }).where(eq(commandesAchat.id, c.id));
    const vue = await this.voir(tx, e, c.id);
    await noter(tx, ctx, "achats.livraison.recue", { etablissementId: e, cible: `${vue.fournisseur.nom} n° ${c.numero}`, donnees: { total: vue.totalRecu, ecarts: vue.ecarts.length } });
    await this.evenements.publier(tx, ctx.compteId, "achats", "achats.livraison.recue", { etablissementId: e, donnees: { commandeId: c.id, numero: c.numero, fournisseur: vue.fournisseur.nom, retours } });
    await this.evenements.publier(tx, ctx.compteId, "stocks", "stocks.mouvement.note", { etablissementId: e, donnees: { sorte: "reception", ingredients: recues.filter((x) => x.recue > 0).map((x) => x.l.ingredientId) } });
    await this.signaler(tx, ctx, e, c, vue);
    for (const h of vue.hausses) await this.evenements.publier(tx, ctx.compteId, "achats", "achats.prix.augmente", { etablissementId: e, donnees: { commandeId: c.id, fournisseur: vue.fournisseur.nom, ...h } });
    return { ...vue, retours };
  }
  private async signaler(tx: Tx, ctx: Contexte, e: string, c: { id: string; numero: number }, vue: { fournisseur: { nom: string }; ecarts: { message: string }[] }): Promise<void> {
    if (!vue.ecarts.length) return;
    await this.evenements.publier(tx, ctx.compteId, "achats", "achats.ecart.signale", { etablissementId: e, donnees: { commandeId: c.id, numero: c.numero, fournisseur: vue.fournisseur.nom, ecarts: vue.ecarts,
      message: `${vue.fournisseur.nom}, commande n° ${c.numero} : ${vue.ecarts.length === 1 ? "un écart" : `${vue.ecarts.length} écarts`} à vérifier.` } });
  }

  // ---------- Factures (fonction A26-F4)
  /** Saisit la facture d'une livraison reçue. Un montant différent de ce qui a été reçu est signalé (règle A26-R2). */
  async facturer(ctx: Contexte, e: string, commandeId: string, f: { numero: string; date: string; montant: number }) {
    if (!f.numero.trim()) throw invalide("numero-manquant", "Indiquez le numéro de la facture.", { champ: "numero" });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date) || Number.isNaN(Date.parse(f.date))) throw invalide("date-invalide", "Indiquez la date de la facture sous la forme 2026-11-14.", { champ: "date" });
    if (!entier(f.montant, 0)) throw invalide("montant-invalide", "Indiquez le montant hors taxes de la facture, en centimes.", { champ: "montant" });
    return dans(this.base, ctx, e, APPS.achats, "achats.recevoir", async (tx) => {
      const c = await this.commandeEn(tx, e, commandeId, ["recue"], "La facture se saisit une fois la livraison reçue. Réceptionnez d'abord cette commande.");
      await tx.update(commandesAchat).set({ factureNumero: f.numero.trim(), factureDate: f.date, factureMontant: f.montant }).where(eq(commandesAchat.id, commandeId));
      const vue = await this.voir(tx, e, commandeId);
      await noter(tx, ctx, "achats.facture.saisie", { etablissementId: e, cible: `${vue.fournisseur.nom} ${f.numero.trim()}`, donnees: { montant: f.montant } });
      if (vue.ecarts.some((x) => x.sorte === "facture")) await this.signaler(tx, ctx, e, c, { fournisseur: vue.fournisseur, ecarts: vue.ecarts.filter((x) => x.sorte === "facture") });
      return vue;
    });
  }
}
