/** Analyse de la carte (A42) : quels plats garder, pousser, revoir ou retirer. Aucune règle ici : voir analyse.calcul.ts. */
import { type FamilleTva, tauxTva, tvaComprise } from "@feedy/core";
import { and, eq, isNull } from "drizzle-orm";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { introuvable, invalide } from "../../socle/erreurs.js";
import { categories, plats } from "../carte/schema.js";
import { dans, etablissement } from "../salle/outils.js";
import { analyserCarte, type Couts, effetPrix, type PlatCarte, platsAnnules, platsEnsemble } from "./analyse.calcul.js";
import { calculerChiffres } from "./chiffres.calcul.js";
import { enCsv, montantCsv } from "./csv.js";
import { APPS, chargerCommandes, type Etablissement, lirePeriode, reperes } from "./lecture.js";
import { ajouterJours, momentLocal, type Periode, periodeDeComparaison } from "./periode.js";

/**
 * D'où viennent les coûts des plats : une fonction qui rend, pour un établissement, le coût hors taxes d'une portion par identifiant de plat (en centimes).
 * C'est le point d'entrée des Fiches techniques (A20). Un plat absent de la réponse est classé sur ses ventes seules.
 */
export type SourceDeCouts = (tx: Tx, etablissementId: string) => Promise<Couts>;

export class AnalyseDeLaCarte {
  constructor(private readonly base: Base, private couts: SourceDeCouts | null = null) {}

  /** Branche les coûts des plats. À appeler une fois, à l'assemblage (racine.ts), quand les Fiches techniques existent. */
  brancherCouts(source: SourceDeCouts): void { this.couts = source; }

  /** La période demandée, ou les derniers jours d'après le réglage « analyse.jours » (30 par défaut), aujourd'hui compris. */
  private periode(e: Etablissement, q: { du?: string; au?: string }): Periode {
    if (q.du || q.au) return lirePeriode(q, e.fuseau);
    const jours = (e.reglages.analyse as { jours?: unknown } | undefined)?.jours, n = typeof jours === "number" && Number.isInteger(jours) && jours >= 1 && jours <= 400 ? jours : 30;
    const au = momentLocal(new Date(), e.fuseau).date;
    return { du: ajouterJours(au, 1 - n), au };
  }
  private async carte(tx: Tx, e: Etablissement): Promise<(PlatCarte & { taux: number })[]> {
    const ps = await tx.select({ id: plats.id, nom: plats.nom, categorie: categories.nom, prix: plats.prixSurPlace, famille: plats.familleTva, enVente: plats.enVente }).from(plats)
      .leftJoin(categories, eq(categories.id, plats.categorieId)).where(and(eq(plats.etablissementId, e.id), isNull(plats.supprimeLe))).orderBy(plats.nom);
    return ps.map((p) => { const taux = tauxTva(e.pays, p.famille as FamilleTva, "sur-place"); return { id: p.id, nom: p.nom, categorie: p.categorie, prixTtc: p.prix, prixHt: p.prix - tvaComprise(p.prix, taux), enVente: p.enVente, taux }; });
  }
  private async calculer(tx: Tx, e: Etablissement, periode: Periode) {
    const avant = periodeDeComparaison(periode, "precedente"), r = reperes(e);
    const commandes = await chargerCommandes(tx, e, periode), carte = await this.carte(tx, e), couts = this.couts ? await this.couts(tx, e.id) : {};
    const analyse = analyserCarte({ plats: carte, couts, ventes: calculerChiffres(commandes, { ...r, periode }).parPlat, avant: calculerChiffres(await chargerCommandes(tx, e, avant), { ...r, periode: avant }).parPlat });
    return { periode, periodeAvant: avant, commandes, carte, couts, analyse };
  }

  /** Chaque plat de la carte dans un des quatre groupes, avec la raison (critère A42-C1), les plats commandés ensemble et les plats souvent annulés. */
  async voir(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}) {
    return dans(this.base, ctx, e, APPS.analyse, "analyse-de-la-carte.voir", async (tx) => {
      const etab = await etablissement(tx, e), x = await this.calculer(tx, etab, this.periode(etab, q));
      return { periode: x.periode, periodeAvant: x.periodeAvant, monnaie: etab.monnaie, ...x.analyse, ensemble: platsEnsemble(x.commandes), annules: platsAnnules(x.commandes) };
    });
  }

  /** L'effet d'un nouveau prix sur un plat, d'après ses ventes de la période (A42-F3). */
  async prix(ctx: Contexte, e: string, q: { platId: string; prix: number; du?: string; au?: string }) {
    if (!Number.isSafeInteger(q.prix) || q.prix <= 0) throw invalide("prix-invalide", "Indiquez le nouveau prix, en centimes : 1650 pour 16,50 €.");
    return dans(this.base, ctx, e, APPS.analyse, "analyse-de-la-carte.voir", async (tx) => {
      const etab = await etablissement(tx, e), x = await this.calculer(tx, etab, this.periode(etab, q));
      const plat = x.carte.find((p) => p.id === q.platId), vu = x.analyse.plats.find((p) => p.platId === q.platId);
      if (!plat || !vu) throw introuvable("Ce plat");
      return { periode: x.periode, plat: { platId: plat.id, nom: plat.nom, quantite: vu.quantite, cout: vu.cout }, ...effetPrix({ quantite: vu.quantite, prixTtc: plat.prixTtc, nouveauPrixTtc: q.prix, tauxTva: plat.taux, cout: vu.cout }) };
    });
  }

  async exporter(ctx: Contexte, e: string, q: { du?: string; au?: string }): Promise<{ nom: string; csv: string }> {
    return dans(this.base, ctx, e, APPS.analyse, "analyse-de-la-carte.voir", async (tx) => {
      const etab = await etablissement(tx, e), x = await this.calculer(tx, etab, this.periode(etab, q)), vide = (v: number | null) => (v === null ? "" : montantCsv(v));
      return { nom: `analyse-de-la-carte-${x.periode.du}-${x.periode.au}.csv`,
        csv: enCsv(["Plat", "Catégorie", "Groupe", "Quantité vendue", "Quantité, période d'avant", "Chiffre toutes taxes comprises", "Chiffre hors taxes", "Coût d'une portion (hors taxes)", "Marge par portion (hors taxes)", "Classé sur", "Raison", "Suggestion"],
          x.analyse.plats.map((p) => [p.nom, p.categorie, p.libelle, p.quantite, p.avant?.quantite ?? "", montantCsv(p.chiffre.ttc), montantCsv(p.chiffre.ht), vide(p.cout), vide(p.margeUnitaire), p.surVentesSeules ? "ventes seules" : "ventes et marge", p.raison, p.suggestion])) };
    });
  }
}
