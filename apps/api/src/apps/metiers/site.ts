/**
 * Le Site du restaurant (A13) : un site vitrine prêt à l'emploi. Ce service rend tout ce qu'il faut pour l'afficher ; l'affichage est celui du site.
 * Les horaires, les fermetures et la carte sont lus dans Feedy à chaque appel : on ne les saisit pas deux fois, et un changement se voit tout de suite (règle A13-R1, critère A13-C1).
 * Le branchement d'un vrai nom de domaine n'est pas fait : le nom saisi est enregistré, rien de plus.
 */
import { type Fermeture, type Horaires, ouverture } from "@feedy/core";
import { and, desc, eq, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import { appsActives } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import { identifiantPublic } from "../accueil/outils.js";
import type { Carte } from "../carte/carte.js";
import type { Formules } from "../carte/formules.js";
import { pourClients } from "../carte/vue.js";
import { dans, etablissement } from "../salle/outils.js";
import { moment, reglagesDe as reglagesVente } from "../vente/outils.js";
import { APPS } from "./outils.js";
import { annonces, site } from "./schema.js";
import { annoncesActives, donneesRestaurant, fermeturesAVenir, horairesLisibles, PAGES, referencement, type ReglagesSite, sectionsDeCarte, versSlug, verifierReglagesSite, verifierSlug } from "./site.calcul.js";

const APP = APPS.site;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
export interface AnnonceSaisie { sorte?: "fermeture" | "soiree" | "menu" | "info"; titre: string; texte?: string; debut?: string | null; fin?: string | null }

export class SiteDuRestaurant {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly carte: Carte, private readonly formules: Formules, private readonly urlPublic: string) {}

  private dans<T>(ctx: Contexte, e: string, droit: string | null, fn: (tx: Tx) => Promise<T>) { return dans(this.base, ctx, e, APP, droit, fn); }
  /** Les réglages du site, créés à la première lecture. Rien n'est montré au public tant que le gérant n'a pas publié. */
  private async ligne(tx: Tx, compteId: string, e: string) {
    await tx.insert(site).values({ compteId, etablissementId: e }).onConflictDoNothing();
    const [s] = await tx.select().from(site).where(eq(site.etablissementId, e));
    return s!;
  }

  // ---------- Côté gérant
  /** Les réglages du site, son adresse publique, et ce qui manque avant de le publier. */
  async reglages(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => {
      const s = await this.ligne(tx, ctx.compteId, e), etab = await etablissement(tx, e), h = etab.reglages.horaires as Horaires | undefined;
      const manque = [...(!s.slug ? ["adresse du site"] : []), ...(!h || !Object.keys(h).length ? ["horaires"] : []), ...(!etab.adresse ? ["adresse du restaurant"] : []), ...(!s.presentation.trim() ? ["présentation"] : [])];
      return { ...s, compteId: undefined, adresse: s.slug ? `${this.urlPublic}/site/${s.slug}` : null, propose: versSlug(etab.nom), manque };
    });
  }
  /** Dit si une adresse de site est libre (ou déjà celle de cet établissement). La vérification passe par tous les restaurants de Feedy, sans rien dire d'eux. */
  async slugDisponible(ctx: Contexte, e: string, slug: string): Promise<{ disponible: boolean; raison: string | null }> {
    const souci = verifierSlug(slug);
    if (souci) return { disponible: false, raison: souci };
    return this.dans(ctx, e, null, async (tx) => {
      const r = await tx.execute(sql`SELECT etablissement_id FROM site_du_slug(${slug})`);
      const x = r.rows[0] as { etablissement_id: string } | undefined;
      return x && x.etablissement_id !== e ? { disponible: false, raison: "Cette adresse est déjà prise. Choisissez-en une autre." } : { disponible: true, raison: null };
    });
  }
  /**
   * Règle le site : pages affichées, textes, photos, langues, nom de domaine, adresse. « actif » le publie ou le retire. Les champs absents ne changent pas.
   * L'adresse (slug) est vérifiée : forme, mots réservés, unicité.
   */
  async regler(ctx: Contexte, e: string, brut: ReglagesSite): Promise<void> {
    const m = { ...brut, ...(brut.domaine && { domaine: brut.domaine.trim().toLowerCase() }) };
    const souci = verifierReglagesSite(m);
    if (souci) throw invalide("reglages-invalides", souci);
    try {
      await this.dans(ctx, e, "site.gerer", async (tx) => {
        const avant = await this.ligne(tx, ctx.compteId, e), slug = m.slug === undefined ? avant.slug : m.slug || null;
        if (m.actif && !slug) throw conflit("slug-manquant", "Choisissez d'abord l'adresse de votre site : sans elle, il n'a pas de lien.");
        const champs = {
          ...(m.slug !== undefined && { slug }), ...(m.actif !== undefined && { actif: m.actif }), ...(m.domaine !== undefined && { domaine: m.domaine?.trim().toLowerCase() || null }), ...(m.logo !== undefined && { logo: m.logo || null }),
          ...(m.presentation !== undefined && { presentation: m.presentation.trim() }), ...(m.histoire !== undefined && { histoire: m.histoire.trim() }), ...(m.cuisine !== undefined && { cuisine: m.cuisine?.trim() || null }),
          ...(m.equipe !== undefined && { equipe: m.equipe.map((p) => ({ nom: p.nom.trim(), ...(p.role?.trim() && { role: p.role.trim() }), ...(p.photo && { photo: p.photo }) })) }),
          ...(m.photos !== undefined && { photos: m.photos.map((p) => ({ url: p.url, ...(p.legende?.trim() && { legende: p.legende.trim() }) })) }),
          ...(m.pages !== undefined && { pages: PAGES.filter((p) => m.pages!.includes(p)) }), ...(m.langues !== undefined && { langues: [...new Set(m.langues)] }), ...(m.traductions !== undefined && { traductions: m.traductions }),
        };
        if (Object.keys(champs).length) await tx.update(site).set(champs).where(eq(site.etablissementId, e));
        await noter(tx, ctx, "site.modifie", { etablissementId: e, donnees: { champs: Object.keys(champs) } });
        await this.evenements.publier(tx, ctx.compteId, "site", "site.site.modifie", { etablissementId: e, donnees: { champs: Object.keys(champs) } });
      });
    } catch (err) {
      if (codePg(err) === "23505") throw conflit(String((err as { cause?: { constraint?: string } }).cause?.constraint ?? "").includes("domaine") ? "domaine-pris" : "slug-pris", "Cette adresse est déjà prise. Choisissez-en une autre.");
      throw err;
    }
  }

  private verifierAnnonce(a: Partial<AnnonceSaisie>, partiel = false): void {
    if ((!partiel || a.titre !== undefined) && !(a.titre ?? "").trim()) throw invalide("titre-manquant", "Donnez un titre à l'annonce, par exemple « Fermé le 25 décembre ».");
    if ((a.titre ?? "").length > 120 || (a.texte ?? "").length > 1000) throw invalide("annonce-trop-longue", "Le titre fait 120 signes au plus, le texte 1 000.");
    for (const d of [a.debut, a.fin]) if (d && !JOUR.test(d)) throw invalide("date-invalide", "Indiquez la date sous la forme 2026-12-25.");
    if (a.debut && a.fin && a.fin < a.debut) throw invalide("dates-inversees", "L'annonce doit finir après avoir commencé.");
  }
  async annonces(ctx: Contexte, e: string) {
    return this.dans(ctx, e, null, async (tx) => (await tx.select().from(annonces).where(eq(annonces.etablissementId, e)).orderBy(desc(annonces.creeLe))).map((a) => ({ id: a.id, sorte: a.sorte, titre: a.titre, texte: a.texte, debut: a.debut, fin: a.fin })));
  }
  async publierAnnonce(ctx: Contexte, e: string, a: AnnonceSaisie): Promise<{ id: string }> {
    this.verifierAnnonce(a);
    return this.dans(ctx, e, "site.gerer", async (tx) => {
      const [x] = await tx.insert(annonces).values({ compteId: ctx.compteId, etablissementId: e, sorte: a.sorte ?? "info", titre: a.titre.trim(), texte: a.texte?.trim() ?? "", debut: a.debut ?? null, fin: a.fin ?? null }).returning({ id: annonces.id });
      await this.evenements.publier(tx, ctx.compteId, "site", "site.site.modifie", { etablissementId: e, donnees: { annonce: x!.id } });
      return x!;
    });
  }
  async modifierAnnonce(ctx: Contexte, e: string, id: string, a: Partial<AnnonceSaisie>): Promise<void> {
    this.verifierAnnonce(a, true);
    await this.dans(ctx, e, "site.gerer", async (tx) => {
      const champs = { ...(a.sorte !== undefined && { sorte: a.sorte }), ...(a.titre !== undefined && { titre: a.titre.trim() }), ...(a.texte !== undefined && { texte: a.texte.trim() }), ...(a.debut !== undefined && { debut: a.debut }), ...(a.fin !== undefined && { fin: a.fin }) };
      const r = Object.keys(champs).length ? await tx.update(annonces).set(champs).where(and(eq(annonces.id, id), eq(annonces.etablissementId, e))).returning({ id: annonces.id }) : [{ id }];
      if (!r.length) throw introuvable("Cette annonce");
    });
  }
  async retirerAnnonce(ctx: Contexte, e: string, id: string): Promise<void> {
    await this.dans(ctx, e, "site.gerer", async (tx) => {
      const r = await tx.delete(annonces).where(and(eq(annonces.id, id), eq(annonces.etablissementId, e))).returning({ id: annonces.id });
      if (!r.length) throw introuvable("Cette annonce");
    });
  }
  /** Le site tel que le public le verra, même avant publication : pour que le gérant relise. */
  async apercu(ctx: Contexte, e: string, langue?: string) { return this.dans(ctx, e, null, (tx) => this.construire(tx, ctx.compteId, e, langue)); }

  // ---------- Côté public, par l'adresse du site
  /** Tout ce qu'il faut pour afficher le site. Un site inconnu ou pas encore publié ne dit rien de plus qu'« introuvable ». */
  async page(slug: string, langue?: string) {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id, actif FROM site_du_slug(${slug})`));
    const x = r.rows[0] as { compte_id: string; etablissement_id: string; actif: boolean } | undefined;
    if (!x || !x.actif) throw introuvable("Ce site");
    return this.base.pourCompte(x.compte_id, async (tx) => {
      await exigerAppActive(tx, x.etablissement_id, APP.cle, APP.nom);
      return this.construire(tx, x.compte_id, x.etablissement_id, langue);
    });
  }
  private async construire(tx: Tx, compteId: string, e: string, langue?: string) {
    const s = await this.ligne(tx, compteId, e), etab = await etablissement(tx, e), m = await moment(tx, e);
    const h = etab.reglages.horaires as Horaires | undefined, fermetures = fermeturesAVenir(etab.reglages.fermetures as Fermeture[] | undefined, m.date);
    const actives = new Set((await tx.select({ app: appsActives.app }).from(appsActives).where(eq(appsActives.etablissementId, e))).map((a) => a.app));
    // les boutons n'existent que si l'app est active, et pointent vers les adresses publiques de ces apps
    const reserver = actives.has("reservations") ? `${this.urlPublic}/r/${await identifiantPublic(tx, { compteId, etablissementId: e })}` : null;
    const commander = actives.has("commande-en-ligne") ? `${this.urlPublic}/c/${(await reglagesVente(tx, compteId, e)).lienCommande}` : null;
    const l = langue && s.langues.includes(langue) ? langue : undefined, t = (l && s.traductions[l]) || {};
    const presentation = t.presentation ?? s.presentation, histoire = t.histoire ?? s.histoire;
    const categories = await this.carte.categoriesDans(tx, e, l), plats = pourClients(await this.carte.calculer(tx, e), "masques", l);
    const url = s.domaine ? `https://${s.domaine}` : s.slug ? `${this.urlPublic}/site/${s.slug}` : null;
    const seo = referencement({ nom: etab.nom, ville: etab.ville, presentation: t.description ?? presentation, cuisine: s.cuisine });
    const ann = annoncesActives((await tx.select().from(annonces).where(eq(annonces.etablissementId, e)).orderBy(desc(annonces.creeLe))).map((a) => ({ id: a.id, sorte: a.sorte, titre: a.titre, texte: a.texte, debut: a.debut, fin: a.fin })), m.date);
    return {
      restaurant: { nom: etab.nom, teinte: etab.teinteClients, langue: etab.langue, monnaie: etab.monnaie, logo: s.logo ?? etab.logo, cuisine: s.cuisine, adresse: etab.adresse, codePostal: etab.codePostal, ville: etab.ville, pays: etab.pays, telephone: etab.telephone, email: etab.email },
      pages: s.pages, langue: l ?? etab.langue, langues: [etab.langue, ...s.langues.filter((x) => x !== etab.langue)],
      presentation, histoire, equipe: s.equipe, photos: s.photos,
      // venus de Feedy, jamais saisis sur le site
      horaires: horairesLisibles(h), fermetures, ouverture: ouverture(h, etab.reglages.fermetures as Fermeture[] | undefined, m),
      carte: { categories: categories.categories, plats, sections: sectionsDeCarte(categories.categories, plats), formules: await this.formules.pourClients(tx, e) },
      annonces: ann, liens: { reserver, commander },
      seo: { ...seo, url, jsonLd: donneesRestaurant({ nom: etab.nom, description: seo.description, url, adresse: etab.adresse, codePostal: etab.codePostal, ville: etab.ville, pays: etab.pays, telephone: etab.telephone, email: etab.email,
        image: s.photos[0]?.url ?? s.logo, cuisine: s.cuisine, horaires: h, fermetures, carte: sectionsDeCarte(categories.categories, plats), monnaie: etab.monnaie, reserver }) },
      // le site ne dépose aucun cookie : pas de bandeau (règle A13-R3)
      cookies: { banniere: false },
      domaine: s.domaine,
    };
  }
}
