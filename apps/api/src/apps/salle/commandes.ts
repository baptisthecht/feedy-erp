/** La Prise de commande (A03) et l'Écran cuisine (A19), sur le moteur de commande commun (M2). */
import { randomUUID } from "node:crypto";
import { type FamilleTva, type Lieu, tauxTva } from "@feedy/core";
import { and, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { exiger } from "../../socle/auth.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "../carte/carte.js";
import { type ChoixFait, lignesDeFormule, titreFormule } from "../carte/formules.calcul.js";
import type { Formules } from "../carte/formules.js";
import { categories } from "../carte/schema.js";
import { additionDe, APPS, commandeOuverte, dans, etablissement } from "./outils.js";
import { commandes, type EtatLigne, lignes, type OptionChoisie, tables } from "./schema.js";

export interface LigneSaisie {
  platId: string;
  quantite?: number;
  /** Les options choisies, par leur identifiant. */
  options?: string[];
  note?: string;
  couvert?: number;
  /** Identifiant donné par l'appareil : la même saisie envoyée deux fois (réseau coupé) n'est enregistrée qu'une fois. */
  cle?: string;
}

/** Une formule commandée : un plat choisi à chaque étape. Le prix de la formule est réparti sur les lignes qui en naissent. */
export interface FormuleSaisie {
  formuleId: string;
  /** Combien de fois la formule : chaque exemplaire donne ses propres lignes. */
  quantite?: number;
  choix: ChoixFait[];
  note?: string;
  couvert?: number;
  /** Identifiant donné par l'appareil : la même saisie envoyée deux fois n'est enregistrée qu'une fois. */
  cle?: string;
}
/** Ce qui rattache une ligne à sa formule, et son prix : la part du prix de la formule, plus le supplément du plat. */
interface DeFormule { formuleId: string; commandeeId: string; nom: string; etape: string; part: number; supplement: number; creeLe: Date }

export class Commandes {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte, private readonly formules: Formules) {}

  /**
   * Ajoute un plat à une commande. C'est le seul endroit où une ligne naît, que la saisie vienne d'un serveur ou d'un client :
   * le plat doit être en vente, les choix obligatoires faits, et le prix et la TVA sont recopiés à cet instant.
   * Le prix et la TVA sont ceux du canal de la commande (règle A12-R2) : à emporter et en livraison, le prix du plat pour ce canal et la TVA du lieu de consommation ; sinon, sur place.
   */
  async ajouterDans(tx: Tx, c: { id: string; compteId: string; etablissementId: string; canal?: string }, l: LigneSaisie, qui: { origine: "serveur" | "client"; auteurId?: string; convive?: string }, deFormule?: DeFormule): Promise<string> {
    const quantite = l.quantite ?? 1;
    if (!Number.isInteger(quantite) || quantite < 1 || quantite > 99) throw invalide("quantite-invalide", "Indiquez une quantité entre 1 et 99.");
    if (l.cle) {
      const [deja] = await tx.select({ id: lignes.id }).from(lignes).where(and(eq(lignes.commandeId, c.id), eq(lignes.cle, l.cle)));
      if (deja) return deja.id;
    }
    const plat = (await this.carte.calculer(tx, c.etablissementId)).find((p) => p.id === l.platId);
    if (!plat || plat.etat === "masque") throw introuvable("Ce plat");
    if (!plat.commandable)
      throw conflit("plat-indisponible", plat.etat === "epuise" ? `${plat.nom} est épuisé aujourd'hui.` : `${plat.nom} n'est pas disponible : ${plat.ruptures.map((r) => r.nom.toLowerCase()).join(", ")} en rupture.`, { platId: plat.id, etat: plat.etat });
    const choisies: OptionChoisie[] = [], voulues = new Set(l.options ?? []);
    for (const g of plat.groupes) {
      const prises = g.options.filter((o) => voulues.has(o.id));
      const indispo = prises.find((o) => !o.disponible);
      if (indispo) throw conflit("option-indisponible", `« ${indispo.nom} » n'est pas disponible aujourd'hui.`);
      if (prises.length < g.choixMin) throw invalide("choix-manquant", `Choisissez ${g.choixMin === 1 ? "une option" : `${g.choixMin} options`} pour « ${g.nom} ».`, { groupe: g.nom });
      if (prises.length > g.choixMax) throw invalide("choix-en-trop", `« ${g.nom} » accepte ${g.choixMax} choix au plus.`, { groupe: g.nom });
      for (const o of prises) { choisies.push({ groupe: g.nom, nom: o.nom, supplement: o.supplement }); voulues.delete(o.id); }
    }
    if (voulues.size) throw invalide("option-inconnue", "Une des options ne fait pas partie de ce plat.");
    const e = await etablissement(tx, c.etablissementId);
    const canal = c.canal ?? (await tx.select({ canal: commandes.canal }).from(commandes).where(eq(commandes.id, c.id)))[0]?.canal;
    const lieu: Lieu = canal === "emporter" || canal === "livraison" ? canal : "sur-place";
    // dans une formule, le plat ne coûte pas son prix à la carte : il porte sa part du prix de la formule
    const prix = deFormule ? deFormule.part + deFormule.supplement : lieu === "emporter" ? plat.prix.emporter : lieu === "livraison" ? plat.prix.livraison : plat.prix.surPlace;
    const [cat] = plat.categorieId ? await tx.select({ nom: categories.nom }).from(categories).where(eq(categories.id, plat.categorieId)) : [];
    const [x] = await tx.insert(lignes).values({
      compteId: c.compteId, commandeId: c.id, platId: plat.id, nom: plat.nom, prixUnitaire: prix + choisies.reduce((a, o) => a + o.supplement, 0), options: choisies,
      familleTva: plat.familleTva, tauxTva: tauxTva(e.pays, plat.familleTva as FamilleTva, lieu), poste: plat.poste, categorie: cat?.nom ?? null, quantite, note: l.note?.trim() || null,
      couvert: l.couvert ?? null, convive: qui.convive?.trim() || null, origine: qui.origine, auteurId: qui.auteurId ?? null, cle: l.cle ?? null,
      ...(deFormule && { formuleCommandeeId: deFormule.commandeeId, formuleId: deFormule.formuleId, formuleNom: deFormule.nom, formuleEtape: deFormule.etape, creeLe: deFormule.creeLe }),
    }).returning({ id: lignes.id });
    return x!.id;
  }

  /**
   * Ajoute une formule à une commande : une ligne par plat choisi, par `ajouterDans` (le plat doit donc être en vente, ses choix faits, sa TVA recopiée).
   * La formule doit être commandable (en vente, dans ses horaires, assez de plats à chaque étape). Rend l'identifiant de chaque formule commandée.
   */
  async ajouterFormuleDans(tx: Tx, c: { id: string; compteId: string; etablissementId: string; canal?: string }, s: FormuleSaisie, qui: { origine: "serveur" | "client"; auteurId?: string; convive?: string }): Promise<string[]> {
    const quantite = s.quantite ?? 1;
    if (!Number.isInteger(quantite) || quantite < 1 || quantite > 20) throw invalide("quantite-invalide", "Indiquez une quantité entre 1 et 20.");
    if (s.cle) {
      const [deja] = await tx.select({ id: lignes.formuleCommandeeId }).from(lignes).where(and(eq(lignes.commandeId, c.id), eq(lignes.cle, `${s.cle}:0:0`)));
      if (deja?.id) return [deja.id];
    }
    const f = (await this.formules.calculer(tx, c.etablissementId)).find((x) => x.id === s.formuleId);
    if (!f || f.etat === "masque") throw introuvable("Cette formule");
    if (!f.commandable) throw conflit("formule-indisponible", f.etat === "hors-horaire" ? `${titreFormule(f.nom)} n'est pas proposé${/^formule/i.test(f.nom) ? "e" : ""} à cette heure.` : (f.raison ?? `${titreFormule(f.nom)} n'est pas disponible.`), { formuleId: f.id, etat: f.etat });
    const canal = c.canal ?? (await tx.select({ canal: commandes.canal }).from(commandes).where(eq(commandes.id, c.id)))[0]?.canal;
    const lieu: Lieu = canal === "emporter" || canal === "livraison" ? canal : "sur-place";
    const parPlat = lignesDeFormule(f, s.choix, lieu);
    const ids: string[] = [], debut = Date.now();
    for (let k = 0; k < quantite; k++) {
      const commandeeId = randomUUID();
      ids.push(commandeeId);
      for (const [i, l] of parPlat.entries())
        await this.ajouterDans(tx, c, { platId: l.platId, options: l.options, note: i === 0 ? s.note : undefined, couvert: s.couvert, cle: s.cle ? `${s.cle}:${k}:${i}` : undefined }, qui,
          { formuleId: f.id, commandeeId, nom: f.nom, etape: l.etape, part: l.part, supplement: l.supplement,
            // les lignes d'une même transaction auraient toutes la même heure : on les décale d'une milliseconde pour garder l'ordre des étapes
            creeLe: new Date(debut + k * parPlat.length + i) });
    }
    return ids;
  }

  /** Envoie des lignes en cuisine : elles forment un bon, avec le numéro de l'envoi. */
  async envoyerDans(tx: Tx, c: { id: string; compteId: string; etablissementId: string }, ids: string[], par: string | null): Promise<number> {
    const [n] = await tx.select({ n: sql<number>`coalesce(max(${lignes.envoi}), 0)::int` }).from(lignes).where(eq(lignes.commandeId, c.id));
    const envoi = (n?.n ?? 0) + 1;
    const envoyees = await tx.update(lignes).set({ etat: "envoyee", envoi, envoyeeLe: new Date() }).where(and(eq(lignes.commandeId, c.id), inArray(lignes.id, ids), inArray(lignes.etat, ["a-envoyer", "a-valider"])))
      .returning({ id: lignes.id, nom: lignes.nom, quantite: lignes.quantite });
    if (!envoyees.length) throw conflit("rien-a-envoyer", "Il n'y a rien à envoyer en cuisine.");
    const [t] = await tx.select({ nom: tables.nom }).from(commandes).leftJoin(tables, eq(tables.id, commandes.tableId)).where(eq(commandes.id, c.id));
    await this.evenements.publier(tx, c.compteId, "prise-de-commande", "prise-de-commande.commande.envoyee", { etablissementId: c.etablissementId, donnees: { commandeId: c.id, envoi, table: t?.nom ?? null, plats: envoyees.map((l) => `${l.quantite} ${l.nom}`), par } });
    return envoi;
  }

  // ---------- Côté serveur
  /** Le détail d'une commande : ses lignes et son addition. */
  async commande(ctx: Contexte, e: string, commandeId: string) {
    return dans(this.base, ctx, e, APPS.commande, null, async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId, { fermeeAcceptee: true });
      const [t] = c.tableId ? await tx.select({ nom: tables.nom }).from(tables).where(eq(tables.id, c.tableId)) : [];
      const a = await additionDe(tx, commandeId);
      return { ...c, table: t?.nom ?? null, lignes: a.lignes, remises: a.remises, paiements: a.paiements, addition: a.addition };
    });
  }
  async ajouter(ctx: Contexte, e: string, commandeId: string, l: LigneSaisie): Promise<string> {
    return dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const id = await this.ajouterDans(tx, c, l, { origine: "serveur", auteurId: ctx.membreId });
      await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.commande.modifiee", { etablissementId: e, donnees: { commandeId, tableId: c.tableId } });
      return id;
    });
  }
  /** Ajoute une formule à la commande (un plat à chaque étape). Rend l'identifiant de chaque formule commandée. */
  async ajouterFormule(ctx: Contexte, e: string, commandeId: string, s: FormuleSaisie): Promise<string[]> {
    return dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const ids = await this.ajouterFormuleDans(tx, c, s, { origine: "serveur", auteurId: ctx.membreId });
      await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.commande.modifiee", { etablissementId: e, donnees: { commandeId, tableId: c.tableId } });
      return ids;
    });
  }
  /** Une ligne non envoyée se modifie librement (règle A03-R1). */
  async modifier(ctx: Contexte, e: string, commandeId: string, ligneId: string, m: { quantite?: number; note?: string | null; couvert?: number | null }): Promise<void> {
    if (m.quantite !== undefined && (!Number.isInteger(m.quantite) || m.quantite < 1 || m.quantite > 99)) throw invalide("quantite-invalide", "Indiquez une quantité entre 1 et 99.");
    await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      await commandeOuverte(tx, e, commandeId);
      if (m.quantite !== undefined) {
        const [f] = await tx.select({ nom: lignes.formuleNom }).from(lignes).where(and(eq(lignes.id, ligneId), eq(lignes.commandeId, commandeId), isNotNull(lignes.formuleCommandeeId)));
        if (f) throw conflit("ligne-de-formule", `Ce plat fait partie de « ${f.nom} » : ajoutez ou retirez la formule entière pour changer la quantité.`);
      }
      const champs = { ...(m.quantite !== undefined && { quantite: m.quantite }), ...(m.note !== undefined && { note: m.note?.trim() || null }), ...(m.couvert !== undefined && { couvert: m.couvert }) };
      const r = Object.keys(champs).length ? await tx.update(lignes).set(champs).where(and(eq(lignes.id, ligneId), eq(lignes.commandeId, commandeId), inArray(lignes.etat, ["a-envoyer", "a-valider"]))).returning({ id: lignes.id }) : [{ id: ligneId }];
      if (!r.length) throw conflit("ligne-envoyee", "Ce plat est déjà parti en cuisine. Pour le retirer, annulez-le avec une raison.");
      await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.commande.modifiee", { etablissementId: e, donnees: { commandeId } });
    });
  }
  /** Retire une ligne. Non envoyée : elle disparaît. Envoyée : il faut une raison et le droit, et la cuisine est prévenue. */
  async retirer(ctx: Contexte, e: string, commandeId: string, ligneId: string, raison?: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const [l] = await tx.select().from(lignes).where(and(eq(lignes.id, ligneId), eq(lignes.commandeId, commandeId)));
      if (!l || l.etat === "annulee") throw introuvable("Cette ligne");
      if (l.formuleCommandeeId) {
        // une ligne de formule ne s'annule pas seule : avant l'envoi, retirer un plat retire toute la formule ; après, il faut annuler la formule entière
        if (l.etat === "a-envoyer" || l.etat === "a-valider") return this.retirerFormuleDans(tx, ctx, e, c, l.formuleCommandeeId, raison);
        throw conflit("ligne-de-formule", `Ce plat fait partie de « ${l.formuleNom} ». Pour l'annuler, annulez la formule entière avec une raison.`, { formuleCommandeeId: l.formuleCommandeeId });
      }
      if (l.etat === "a-envoyer" || l.etat === "a-valider") {
        await tx.delete(lignes).where(eq(lignes.id, ligneId));
        await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.commande.modifiee", { etablissementId: e, donnees: { commandeId, tableId: c.tableId } });
        return;
      }
      exiger(ctx, "prise-de-commande.annuler-envoye");
      if (!raison?.trim()) throw invalide("raison-manquante", "Indiquez pourquoi ce plat est annulé : la cuisine et le gérant le verront.");
      if (c.regleeLe) throw conflit("addition-reglee", "L'addition est déjà réglée. Rouvrez-la avant d'annuler un plat.");
      await tx.update(lignes).set({ etat: "annulee", raison: raison.trim() }).where(eq(lignes.id, ligneId));
      await noter(tx, ctx, "commande.ligne.annulee", { etablissementId: e, cible: l.nom, donnees: { commandeId, raison: raison.trim(), montant: l.prixUnitaire * l.quantite } });
      await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.ligne.annulee", { etablissementId: e, donnees: { commandeId, tableId: c.tableId, ligneId, plat: l.nom, raison: raison.trim() } });
    });
  }
  /** Retire une formule entière. Non envoyée : toutes ses lignes disparaissent. Envoyée : il faut une raison et le droit (comme pour une ligne ordinaire), et toutes ses lignes sont annulées. */
  async retirerFormule(ctx: Contexte, e: string, commandeId: string, formuleCommandeeId: string, raison?: string): Promise<void> {
    await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      await this.retirerFormuleDans(tx, ctx, e, c, formuleCommandeeId, raison);
    });
  }
  private async retirerFormuleDans(tx: Tx, ctx: Contexte, e: string, c: { id: string; tableId: string | null; regleeLe: Date | null }, formuleCommandeeId: string, raison?: string): Promise<void> {
    const ls = await tx.select().from(lignes).where(and(eq(lignes.commandeId, c.id), eq(lignes.formuleCommandeeId, formuleCommandeeId), ne(lignes.etat, "annulee")));
    if (!ls.length) throw introuvable("Cette formule");
    if (ls.every((l) => l.etat === "a-envoyer" || l.etat === "a-valider")) {
      await tx.delete(lignes).where(inArray(lignes.id, ls.map((l) => l.id)));
      await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.commande.modifiee", { etablissementId: e, donnees: { commandeId: c.id, tableId: c.tableId } });
      return;
    }
    exiger(ctx, "prise-de-commande.annuler-envoye");
    if (!raison?.trim()) throw invalide("raison-manquante", "Indiquez pourquoi cette formule est annulée : la cuisine et le gérant le verront.");
    if (c.regleeLe) throw conflit("addition-reglee", "L'addition est déjà réglée. Rouvrez-la avant d'annuler une formule.");
    await tx.update(lignes).set({ etat: "annulee", raison: raison.trim() }).where(inArray(lignes.id, ls.map((l) => l.id)));
    for (const l of ls) {
      await noter(tx, ctx, "commande.ligne.annulee", { etablissementId: e, cible: l.nom, donnees: { commandeId: c.id, raison: raison.trim(), montant: l.prixUnitaire * l.quantite, formule: l.formuleNom } });
      await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.ligne.annulee", { etablissementId: e, donnees: { commandeId: c.id, tableId: c.tableId, ligneId: l.id, plat: l.nom, raison: raison.trim(), formule: l.formuleNom } });
    }
  }
  /** Envoie en cuisine ce qui attend : tout, ou seulement les lignes données (envoi service par service). Valide aussi ce qu'un client a commandé. */
  async envoyer(ctx: Contexte, e: string, commandeId: string, ids?: string[]): Promise<{ envoi: number }> {
    return dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const attente = await tx.select({ id: lignes.id, formuleCommandeeId: lignes.formuleCommandeeId }).from(lignes).where(and(eq(lignes.commandeId, commandeId), sql`(${lignes.etat} = 'a-valider' OR (${lignes.etat} = 'a-envoyer' AND ${lignes.origine} = 'serveur'))`));
      const voulues = ids ? attente.filter((l) => ids.includes(l.id)) : attente;
      // une formule part d'un seul bloc : si l'un de ses plats est envoyé, les autres le sont avec lui
      const formules = new Set(voulues.map((l) => l.formuleCommandeeId).filter((x): x is string => !!x));
      const choisies = ids ? attente.filter((l) => voulues.includes(l) || (l.formuleCommandeeId && formules.has(l.formuleCommandeeId))) : attente;
      return { envoi: await this.envoyerDans(tx, c, choisies.map((l) => l.id), ctx.membreId) };
    });
  }
  async reglerCommande(ctx: Contexte, e: string, commandeId: string, m: { couverts?: number; allergies?: string | null }): Promise<void> {
    await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      await commandeOuverte(tx, e, commandeId);
      const champs = { ...(m.couverts !== undefined && { couverts: m.couverts }), ...(m.allergies !== undefined && { allergies: m.allergies?.trim() || null }) };
      if (Object.keys(champs).length) await tx.update(commandes).set(champs).where(eq(commandes.id, commandeId));
      await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.commande.modifiee", { etablissementId: e, donnees: { commandeId } });
    });
  }
  /** Le serveur a posé le plat sur la table. */
  async servir(ctx: Contexte, e: string, commandeId: string, ids: string[]): Promise<void> {
    await dans(this.base, ctx, e, APPS.commande, "prise-de-commande.prendre", async (tx) => {
      const c = await commandeOuverte(tx, e, commandeId);
      const r = await tx.update(lignes).set({ etat: "servie", servieLe: new Date() }).where(and(eq(lignes.commandeId, commandeId), inArray(lignes.id, ids), inArray(lignes.etat, ["envoyee", "en-preparation", "prete"]))).returning({ id: lignes.id });
      if (r.length) await this.evenements.publier(tx, ctx.compteId, "prise-de-commande", "prise-de-commande.ligne.servie", { etablissementId: e, donnees: { commandeId, tableId: c.tableId, lignes: r.map((x) => x.id) } });
    });
  }

  // ---------- Écran cuisine
  /**
   * Les bons à l'écran : un bon réunit les plats d'un même envoi d'une table, pour un poste.
   * Ordre d'arrivée, temps écoulé, retard au-delà du temps visé (réglage « tempsViseCuisine », 15 minutes par défaut), allergie en toutes lettres.
   */
  async bons(ctx: Contexte, e: string, o: { poste?: string } = {}) {
    return dans(this.base, ctx, e, APPS.cuisine, "ecran-cuisine.bons", async (tx) => {
      const etab = await etablissement(tx, e);
      const vise = typeof etab.reglages.tempsViseCuisine === "number" ? etab.reglages.tempsViseCuisine : 15;
      const ls = await tx.select({ l: lignes, numero: commandes.numero, couverts: commandes.couverts, allergies: commandes.allergies, table: tables.nom, canal: commandes.canal }).from(lignes)
        .innerJoin(commandes, eq(commandes.id, lignes.commandeId)).leftJoin(tables, eq(tables.id, commandes.tableId))
        .where(and(eq(commandes.etablissementId, e), isNull(commandes.fermeeLe), inArray(lignes.etat, ["envoyee", "en-preparation", "prete"]), ...(o.poste ? [eq(lignes.poste, o.poste)] : [])))
        .orderBy(lignes.envoyeeLe, lignes.creeLe);
      const bons = new Map<string, { commandeId: string; envoi: number; numero: number; couverts: number; table: string | null; canal: string; allergies: string | null; envoyeLe: Date; minutes: number; enRetard: boolean; pret: boolean;
        lignes: { id: string; nom: string; quantite: number; options: string[]; note: string | null; couvert: number | null; poste: string | null; etat: EtatLigne; formule?: string; etape?: string }[] }>();
      const maintenant = Date.now();
      for (const { l, numero, couverts, allergies, table, canal } of ls) {
        const cle = `${l.commandeId}:${l.envoi}`, minutes = Math.floor((maintenant - (l.envoyeeLe?.getTime() ?? maintenant)) / 60000);
        const b = bons.get(cle) ?? { commandeId: l.commandeId, envoi: l.envoi!, numero, couverts, table, canal, allergies, envoyeLe: l.envoyeeLe!, minutes, enRetard: false, pret: true, lignes: [] };
        b.lignes.push({ id: l.id, nom: l.nom, quantite: l.quantite, options: l.options.map((x) => x.nom), note: l.note, couvert: l.couvert, poste: l.poste, etat: l.etat, ...(l.formuleNom && { formule: l.formuleNom, etape: l.formuleEtape ?? undefined }) });
        if (l.etat !== "prete") b.pret = false;
        bons.set(cle, b);
      }
      return [...bons.values()].map((b) => ({ ...b, tempsVise: vise, enRetard: !b.pret && b.minutes >= vise }));
    });
  }
  /** La cuisine fait avancer un plat : en préparation, puis prêt. Chaque changement est daté : il sert au suivi du client et aux alertes de la salle. */
  async avancer(ctx: Contexte, e: string, ids: string[], etat: "en-preparation" | "prete" | "envoyee"): Promise<void> {
    await dans(this.base, ctx, e, APPS.cuisine, "ecran-cuisine.bons", async (tx) => {
      const depuis: EtatLigne[] = etat === "en-preparation" ? ["envoyee"] : etat === "prete" ? ["envoyee", "en-preparation"] : ["en-preparation", "prete"]; // « envoyee » : rappeler un bon parti par erreur
      const r = await tx.update(lignes).set({ etat, preteLe: etat === "prete" ? new Date() : null })
        .where(and(inArray(lignes.id, ids), inArray(lignes.etat, depuis), sql`${lignes.commandeId} IN (SELECT id FROM commandes WHERE etablissement_id = ${e}::uuid AND fermee_le IS NULL)`))
        .returning({ id: lignes.id, commandeId: lignes.commandeId, envoi: lignes.envoi, nom: lignes.nom });
      if (!r.length) return;
      for (const commandeId of new Set(r.map((x) => x.commandeId))) {
        const miennes = r.filter((x) => x.commandeId === commandeId);
        // chaque événement porte la table : c'est ce qui permet de prévenir le téléphone des clients de cette table, et d'eux seuls
        const [{ tableId } = { tableId: null }] = await tx.select({ tableId: commandes.tableId }).from(commandes).where(eq(commandes.id, commandeId));
        if (etat !== "prete") { await this.evenements.publier(tx, ctx.compteId, "ecran-cuisine", "ecran-cuisine.plat.avance", { etablissementId: e, donnees: { commandeId, tableId, etat, lignes: miennes.map((x) => x.id) } }); continue; }
        await this.evenements.publier(tx, ctx.compteId, "ecran-cuisine", "ecran-cuisine.plat.pret", { etablissementId: e, donnees: { commandeId, tableId, plats: miennes.map((x) => x.nom), lignes: miennes.map((x) => x.id) } });
        for (const envoi of new Set(miennes.map((x) => x.envoi))) {
          const [reste] = await tx.select({ n: sql<number>`count(*)::int` }).from(lignes).where(and(eq(lignes.commandeId, commandeId), eq(lignes.envoi, envoi!), inArray(lignes.etat, ["envoyee", "en-preparation"])));
          if ((reste?.n ?? 0) === 0) {
            const [t] = await tx.select({ nom: tables.nom }).from(commandes).leftJoin(tables, eq(tables.id, commandes.tableId)).where(eq(commandes.id, commandeId));
            await this.evenements.publier(tx, ctx.compteId, "ecran-cuisine", "ecran-cuisine.bon.pret", { etablissementId: e, donnees: { commandeId, tableId, envoi, table: t?.nom ?? null } });
          }
        }
      }
    });
  }
}
