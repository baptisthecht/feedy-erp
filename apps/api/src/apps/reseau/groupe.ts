/**
 * Le Groupe (A44) : piloter plusieurs établissements d'un même compte. Comparer, consolider, copier une carte, pousser un changement de prix.
 * Chaque établissement garde sa caisse et sa conformité propres (règle A44-R1) ; on ne voit que ceux auxquels on a accès (règle A44-R2).
 * Hors périmètre : transferts de stock, fournisseurs communs, employés partagés, rôles de groupe, marge consolidée.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import { exiger } from "../../socle/auth.js";
import type { Base, Tx } from "../../socle/base/base.js";
import { etablissements } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable, invalide, Refus } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Carte } from "../carte/carte.js";
import { categories, groupes, ingredients, options, platIngredients, plats } from "../carte/schema.js";
import type { Chiffres, Demande } from "../gestion/chiffres.js";
import { dans } from "../salle/outils.js";
import { cle, comparer, type ChiffresEtablissement, consolider, separer } from "./groupe.calcul.js";

const APP = { cle: "groupe", nom: "Le Groupe" };
const CARTE = { cle: "carte", nom: "La Carte" };

export class Groupe {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly chiffres: Chiffres, private readonly carte: Carte) {}

  /** Les établissements que la personne peut voir, et eux seuls (règle A44-R2). */
  async etablissements(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APP, "groupe.voir", async (tx) => {
      const es = await tx.select({ id: etablissements.id, nom: etablissements.nom, pays: etablissements.pays, monnaie: etablissements.monnaie }).from(etablissements).orderBy(etablissements.nom);
      return es.filter((x) => ctx.etablissements.has(x.id));
    });
  }
  private async choisir(tx: Tx, ctx: Contexte, demandes?: string[]) {
    const tous = (await tx.select({ id: etablissements.id, nom: etablissements.nom }).from(etablissements).orderBy(etablissements.nom)).filter((x) => ctx.etablissements.has(x.id));
    if (!demandes?.length) return tous;
    for (const d of demandes) if (!tous.some((x) => x.id === d)) throw introuvable("Cet établissement"); // celui qu'on ne voit pas n'existe pas
    return tous.filter((x) => demandes.includes(x.id));
  }

  /**
   * Les chiffres de chaque établissement côte à côte, et les chiffres consolidés (A44-F1, A44-F4, critère A44-C1).
   * Chaque chiffre vient de Chiffres, établissement par établissement : il est le même ici et là. Un établissement où Chiffres est coupé est signalé, les autres s'affichent.
   */
  async comparer(ctx: Contexte, e: string, q: Demande & { etablissements?: string[] } = {}) {
    const choisis = await dans(this.base, ctx, e, APP, "groupe.voir", (tx) => this.choisir(tx, ctx, q.etablissements));
    const { etablissements: _x, ...demande } = q;
    const lus: ChiffresEtablissement[] = [], indisponibles: { etablissementId: string; nom: string; message: string }[] = [];
    let periode: unknown = null;
    for (const x of choisis) {
      try {
        const r = await this.chiffres.voir(ctx, x.id, demande);
        lus.push({ etablissementId: x.id, nom: x.nom, monnaie: r.monnaie, resume: r.chiffres.resume });
        periode ??= r.periode;
      } catch (err) {
        if (!(err instanceof Refus)) throw err;
        indisponibles.push({ etablissementId: x.id, nom: x.nom, message: err.message });
      }
    }
    return { periode, etablissements: comparer(lus), consolide: consolider(lus), indisponibles };
  }

  /**
   * Copie une carte d'un établissement vers un autre (A44-F2) : catégories, ingrédients (avec leurs allergènes), plats avec leurs ingrédients et leurs options.
   * Ce qui existe déjà dans l'établissement d'arrivée (même nom) n'est ni remplacé ni dupliqué : ses prix restent les siens. Après la copie, les prix se règlent séparément (A44-F6).
   * Les traductions, les formules et les photos téléversées ne sont pas copiées.
   */
  async copierCarte(ctx: Contexte, e: string, p: { de: string; vers: string; platIds?: string[] }) {
    exiger(ctx, "carte.modifier");
    return dans(this.base, ctx, e, APP, "groupe.gerer", async (tx) => {
      if (p.de === p.vers) throw invalide("meme-etablissement", "Choisissez deux établissements différents : on ne copie pas une carte sur elle-même.");
      const [source, cible] = await this.choisir(tx, ctx, [p.de, p.vers]).then((l) => [l.find((x) => x.id === p.de), l.find((x) => x.id === p.vers)]);
      if (!source || !cible) throw introuvable("Cet établissement");
      await exigerAppActive(tx, p.de, CARTE.cle, CARTE.nom);
      await exigerAppActive(tx, p.vers, CARTE.cle, CARTE.nom);
      const aCopier = (await tx.select().from(plats).where(and(eq(plats.etablissementId, p.de), isNull(plats.supprimeLe)))).filter((x) => !p.platIds || p.platIds.includes(x.id));
      if (p.platIds) for (const id of p.platIds) if (!aCopier.some((x) => x.id === id)) throw introuvable("Un des plats choisis");
      const existants = await tx.select({ nom: plats.nom }).from(plats).where(and(eq(plats.etablissementId, p.vers), isNull(plats.supprimeLe)));
      const { aCopier: nouveaux, deja } = separer(aCopier, existants);

      // les catégories et les ingrédients dont les plats à copier ont besoin, retrouvés par leur nom dans l'établissement d'arrivée
      const catSource = await tx.select().from(categories).where(eq(categories.etablissementId, p.de));
      const catCible = new Map((await tx.select().from(categories).where(eq(categories.etablissementId, p.vers))).map((c) => [cle(c.nom), c.id]));
      const [ordreCat] = (await tx.execute(sql`SELECT coalesce(max(ordre), 0)::int AS n FROM carte_categories WHERE etablissement_id = ${p.vers}::uuid`)).rows as { n: number }[];
      let ordre = ordreCat!.n, creeesCat = 0;
      const mapCat = new Map<string, string>();
      for (const c of catSource.filter((c) => nouveaux.some((x) => x.categorieId === c.id))) {
        let id = catCible.get(cle(c.nom));
        if (!id) { [{ id }] = await tx.insert(categories).values({ compteId: ctx.compteId, etablissementId: p.vers, nom: c.nom, ordre: ++ordre }).returning({ id: categories.id }) as [{ id: string }]; catCible.set(cle(c.nom), id); creeesCat++; }
        mapCat.set(c.id, id);
      }
      const ids = nouveaux.map((x) => x.id);
      const liens = ids.length ? await tx.select().from(platIngredients).where(inArray(platIngredients.platId, ids)) : [];
      const gs = ids.length ? await tx.select().from(groupes).where(inArray(groupes.platId, ids)).orderBy(groupes.ordre) : [];
      const os = gs.length ? await tx.select().from(options).where(inArray(options.groupeId, gs.map((g) => g.id))).orderBy(options.ordre) : [];
      const besoin = new Set([...liens.map((l) => l.ingredientId), ...os.map((o) => o.ingredientId).filter((x): x is string => !!x)]);
      const ingSource = besoin.size ? await tx.select().from(ingredients).where(inArray(ingredients.id, [...besoin])) : [];
      const ingCible = new Map((await tx.select().from(ingredients).where(eq(ingredients.etablissementId, p.vers))).map((i) => [cle(i.nom), i.id]));
      const mapIng = new Map<string, string>();
      let creesIng = 0;
      for (const i of ingSource) {
        let id = ingCible.get(cle(i.nom));
        if (!id) { [{ id }] = await tx.insert(ingredients).values({ compteId: ctx.compteId, etablissementId: p.vers, nom: i.nom, allergenes: i.allergenes }).returning({ id: ingredients.id }) as [{ id: string }]; ingCible.set(cle(i.nom), id); creesIng++; }
        mapIng.set(i.id, id);
      }
      const [ordrePlat] = (await tx.execute(sql`SELECT coalesce(max(ordre), 0)::int AS n FROM carte_plats WHERE etablissement_id = ${p.vers}::uuid`)).rows as { n: number }[];
      let o = ordrePlat!.n;
      for (const x of nouveaux.sort((a, b) => a.ordre - b.ordre)) {
        const [np] = await tx.insert(plats).values({
          compteId: ctx.compteId, etablissementId: p.vers, categorieId: x.categorieId ? mapCat.get(x.categorieId) ?? null : null, nom: x.nom, description: x.description, prixSurPlace: x.prixSurPlace,
          prixEmporter: x.prixEmporter, prixLivraison: x.prixLivraison, familleTva: x.familleTva, poste: x.poste, photo: x.photo, enVente: x.enVente, ordre: ++o, disponibilite: x.disponibilite,
        }).returning({ id: plats.id });
        const mes = liens.filter((l) => l.platId === x.id);
        if (mes.length) await tx.insert(platIngredients).values(mes.map((l) => ({ compteId: ctx.compteId, platId: np!.id, ingredientId: mapIng.get(l.ingredientId)!, indispensable: l.indispensable })));
        for (const g of gs.filter((g) => g.platId === x.id)) {
          const [ng] = await tx.insert(groupes).values({ compteId: ctx.compteId, platId: np!.id, nom: g.nom, choixMin: g.choixMin, choixMax: g.choixMax, ordre: g.ordre }).returning({ id: groupes.id });
          const mo = os.filter((y) => y.groupeId === g.id);
          if (mo.length) await tx.insert(options).values(mo.map((y) => ({ compteId: ctx.compteId, groupeId: ng!.id, nom: y.nom, supplement: y.supplement, ingredientId: y.ingredientId ? mapIng.get(y.ingredientId) ?? null : null, ordre: y.ordre })));
        }
      }
      const resultat = { copies: nouveaux.length, dejaPresents: deja.map((x) => x.nom), categoriesCreees: creeesCat, ingredientsCrees: creesIng };
      await noter(tx, ctx, "groupe.carte.copiee", { etablissementId: p.vers, cible: cible.nom, donnees: { de: source.nom, ...resultat } });
      await this.evenements.publier(tx, ctx.compteId, "groupe", "groupe.carte.copiee", { etablissementId: p.vers, donnees: { de: p.de, ...resultat } });
      return resultat;
    });
  }

  /**
   * Change le prix d'un plat dans plusieurs établissements d'un coup (A44-F7). Le plat est retrouvé par son nom dans chaque établissement ; chaque changement passe par la Carte,
   * avec ses règles et ses événements. Un établissement sans ce plat, ou où la Carte est coupée, est signalé sans arrêter les autres.
   */
  async pousserPrix(ctx: Contexte, e: string, p: { nom: string; prixSurPlace?: number; prixEmporter?: number | null; prixLivraison?: number | null; vers: string[] }) {
    exiger(ctx, "carte.modifier");
    const prix = { ...(p.prixSurPlace !== undefined && { prixSurPlace: p.prixSurPlace }), ...(p.prixEmporter !== undefined && { prixEmporter: p.prixEmporter }), ...(p.prixLivraison !== undefined && { prixLivraison: p.prixLivraison }) };
    if (!p.nom?.trim()) throw invalide("nom-manquant", "Indiquez le nom du plat dont le prix change.");
    if (!Object.keys(prix).length) throw invalide("prix-manquant", "Indiquez au moins un prix : sur place, à emporter ou en livraison.");
    for (const [k, v] of Object.entries(prix)) if (v !== null && (!Number.isSafeInteger(v) || (v as number) < 0)) throw invalide("prix-invalide", `Le prix « ${k} » doit être un montant en centimes, positif.`, { champ: k });
    if (!p.vers?.length) throw invalide("etablissements-manquants", "Choisissez au moins un établissement.");
    const cibles = await dans(this.base, ctx, e, APP, "groupe.gerer", async (tx) => {
      const choisis = await this.choisir(tx, ctx, [...new Set(p.vers)]);
      const trouves = await tx.select({ id: plats.id, etablissementId: plats.etablissementId, nom: plats.nom }).from(plats)
        .where(and(inArray(plats.etablissementId, choisis.map((x) => x.id)), isNull(plats.supprimeLe)));
      return choisis.map((x) => ({ ...x, plat: trouves.find((t) => t.etablissementId === x.id && cle(t.nom) === cle(p.nom)) }));
    });
    const modifies: { etablissementId: string; nom: string; platId: string }[] = [], sansPlat: { etablissementId: string; nom: string }[] = [], echecs: { etablissementId: string; nom: string; message: string }[] = [];
    for (const c of cibles) {
      if (!c.plat) { sansPlat.push({ etablissementId: c.id, nom: c.nom }); continue; }
      try { await this.carte.modifierPlat(ctx, c.id, c.plat.id, prix); modifies.push({ etablissementId: c.id, nom: c.nom, platId: c.plat.id }); }
      catch (err) { if (!(err instanceof Refus)) throw err; echecs.push({ etablissementId: c.id, nom: c.nom, message: err.message }); }
    }
    await dans(this.base, ctx, e, APP, "groupe.gerer", async (tx) => {
      await noter(tx, ctx, "groupe.prix.pousses", { etablissementId: e, cible: p.nom.trim(), donnees: { prix, modifies: modifies.length, sansPlat: sansPlat.length, echecs: echecs.length } });
      await this.evenements.publier(tx, ctx.compteId, "groupe", "groupe.prix.pousses", { etablissementId: e, donnees: { nom: p.nom.trim(), prix, modifies: modifies.map((m) => m.etablissementId) } });
    });
    return { modifies, sansPlat, echecs };
  }
}
