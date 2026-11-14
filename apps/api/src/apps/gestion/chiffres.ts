/** Chiffres (A36) : comprendre comment va le restaurant. Le service charge les lignes et appelle le calcul (chiffres.calcul.ts) : aucune règle ici. */
import { ecrireTaux } from "@feedy/core";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { invalide } from "../../socle/erreurs.js";
import { dans, etablissement } from "../salle/outils.js";
import { additionsDe, calculerChiffres, comparer, type Filtre, objectifs } from "./chiffres.calcul.js";
import { enCsv, montantCsv } from "./csv.js";
import { APPS, chargerCommandes, type Etablissement, lirePeriode, nomsEquipe, placesDe, reperes } from "./lecture.js";
import { ajouterJours, type Periode, periodeDeComparaison } from "./periode.js";

export interface Demande { du?: string; au?: string; compare?: "precedente" | "semaine" | "annee"; du2?: string; au2?: string }
export const VUES = ["jours", "heures", "services", "canaux", "zones", "categories", "plats", "serveurs", "paiements", "tva", "additions"] as const;
export type Vue = (typeof VUES)[number];

export class Chiffres {
  constructor(private readonly base: Base) {}

  /** Les chiffres d'une période, dans une transaction déjà ouverte. Sert aussi au Brief du jour et à l'Analyse de la carte. */
  async calculer(tx: Tx, e: Etablissement, p: Periode, maintenant = new Date()) {
    const commandes = await chargerCommandes(tx, e, p), noms = await nomsEquipe(tx);
    return { commandes, noms, chiffres: calculerChiffres(commandes, { ...reperes(e, maintenant), periode: p, places: await placesDe(tx, e.id), noms }) };
  }

  /** Les chiffres d'une période (aujourd'hui par défaut), et la comparaison avec une autre période si on la demande (A36-F5, A36-F6). */
  async voir(ctx: Contexte, e: string, q: Demande = {}) {
    return dans(this.base, ctx, e, APPS.chiffres, "chiffres.voir", async (tx) => {
      const etab = await etablissement(tx, e), periode = lirePeriode(q, etab.fuseau);
      const { chiffres } = await this.calculer(tx, etab, periode);
      const autre = q.du2 || q.au2 ? lirePeriode({ du: q.du2, au: q.au2 }, etab.fuseau) : q.compare ? periodeDeComparaison(periode, q.compare) : null;
      const reference = autre ? (await this.calculer(tx, etab, autre)).chiffres : null;
      return {
        periode, fuseau: etab.fuseau, monnaie: etab.monnaie, chiffres,
        comparaison: autre && reference ? { periode: autre, resume: reference.resume, parJour: reference.parJour, ecarts: comparer(chiffres.resume, reference.resume) } : null,
      };
    });
  }

  /** Le tableau de bord du jour, pour le gérant qui n'est pas sur place (A36-F12) : aujourd'hui, le même jour la semaine dernière, et les objectifs. */
  async jour(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.chiffres, "chiffres.voir", async (tx) => {
      const etab = await etablissement(tx, e), periode = lirePeriode({}, etab.fuseau), avant = { du: ajouterJours(periode.du, -7), au: ajouterJours(periode.du, -7) };
      const { chiffres } = await this.calculer(tx, etab, periode), reference = (await this.calculer(tx, etab, avant)).chiffres;
      return {
        jour: periode.du, monnaie: etab.monnaie, resume: chiffres.resume, parHeure: chiffres.parHeure, parService: chiffres.parService, parMoyen: chiffres.parMoyen,
        objectifs: objectifs(chiffres.resume, etab.reglages.chiffres),
        semaineDerniere: { jour: avant.du, resume: reference.resume, ecarts: comparer(chiffres.resume, reference.resume) },
      };
    });
  }

  /** Les additions qui composent un chiffre : celui d'un jour, d'une heure, d'un plat, d'un serveur… (règle A36-R2). */
  async additions(ctx: Contexte, e: string, q: { du?: string; au?: string } & Filtre) {
    return dans(this.base, ctx, e, APPS.chiffres, "chiffres.voir", async (tx) => {
      const etab = await etablissement(tx, e), periode = lirePeriode(q.jour ? { du: q.du ?? q.jour, au: q.au ?? q.jour } : q, etab.fuseau);
      const { du: _du, au: _au, ...filtre } = q;
      const additions = additionsDe(await chargerCommandes(tx, etab, periode), filtre, { ...reperes(etab), noms: await nomsEquipe(tx) });
      const total = { ttc: 0, tva: 0, ht: 0, encaisse: 0 };
      for (const a of additions) { total.ttc += a.part.ttc; total.tva += a.part.tva; total.ht += a.part.ht; total.encaisse += a.encaisse; }
      return { periode, filtre, total, additions };
    });
  }

  /** L'export pour un tableur (A36-F11). Chaque montant a sa colonne toutes taxes et sa colonne hors taxes. */
  async exporter(ctx: Contexte, e: string, q: { du?: string; au?: string; vue?: string }): Promise<{ nom: string; csv: string }> {
    const vue = (q.vue ?? "jours") as Vue;
    if (!VUES.includes(vue)) throw invalide("vue-inconnue", `Cet export n'existe pas. Exports proposés : ${VUES.join(", ")}.`);
    return dans(this.base, ctx, e, APPS.chiffres, "chiffres.voir", async (tx) => {
      const etab = await etablissement(tx, e), periode = lirePeriode(q, etab.fuseau);
      const { chiffres: c, commandes, noms } = await this.calculer(tx, etab, periode);
      const m = (x: { ttc: number; tva: number; ht: number }) => [montantCsv(x.ttc), montantCsv(x.tva), montantCsv(x.ht)], M = ["Toutes taxes comprises", "TVA", "Hors taxes"];
      const tableau: Record<Vue, () => [string[], (string | number | null)[][]]> = {
        jours: () => [["Jour", "Additions", "Couverts", ...M], c.parJour.map((x) => [x.jour, x.additions, x.couverts, ...m(x)])],
        heures: () => [["Heure", "Additions", ...M], c.parHeure.map((x) => [`${x.heure} h`, x.additions, ...m(x)])],
        services: () => [["Service", "Additions", "Couverts", ...M], c.parService.map((x) => [x.service, x.additions, x.couverts, ...m(x)])],
        canaux: () => [["Canal", "Additions", "Couverts", ...M], c.parCanal.map((x) => [x.canal, x.additions, x.couverts, ...m(x)])],
        zones: () => [["Zone", "Additions", "Couverts", ...M], c.parZone.map((x) => [x.zone, x.additions, x.couverts, ...m(x)])],
        categories: () => [["Catégorie", "Quantité", ...M], c.parCategorie.map((x) => [x.categorie, x.quantite, ...m(x)])],
        plats: () => [["Plat", "Catégorie", "Quantité", ...M], c.parPlat.map((x) => [x.nom, x.categorie, x.quantite, ...m(x)])],
        serveurs: () => [["Serveur", "Additions", "Couverts", "Ticket moyen (toutes taxes comprises)", ...M], c.parServeur.map((x) => [x.nom, x.additions, x.couverts, x.ticketMoyen === null ? "" : montantCsv(x.ticketMoyen), ...m(x)])],
        paiements: () => [["Moyen de paiement", "Paiements", "Montant", "Pourboires"], c.parMoyen.map((x) => [x.moyen, x.nombre, montantCsv(x.montant), montantCsv(x.pourboires)])],
        tva: () => [["Taux de TVA", ...M], c.parTaux.map((x) => [ecrireTaux(x.taux), ...m(x)])],
        additions: () => [["Jour", "Heure", "Service", "Numéro", "Table", "Serveur", "Couverts", ...M, "Remise", "Offerts", "Annulations", "Pourboires", "Payé", "Reste à payer"],
          additionsDe(commandes, {}, { ...reperes(etab), noms }).map((a) => [a.jour, a.heure, a.service, a.numero, a.table, a.serveur, a.couverts, ...m(a), ...[a.remise, a.offerts, a.annulations, a.pourboires, a.paye, a.reste].map(montantCsv)])],
      };
      const [entetes, lignes] = tableau[vue]();
      return { nom: `chiffres-${vue}-${periode.du}${periode.au === periode.du ? "" : `-${periode.au}`}.csv`, csv: enCsv(entetes, lignes) };
    });
  }
}
