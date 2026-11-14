/** Brief du jour (A40) : le matin, ce qui attend le restaurant ; le soir, le bilan. Le texte vient de brief.calcul.ts ; ici on charge, on garde et on envoie. */
import { type Fermeture } from "@feedy/core";
import { and, desc, eq, sql } from "drizzle-orm";
import { exigerAppActive } from "../../socle/apps.js";
import type { Base, Tx } from "../../socle/base/base.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit, invalide } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { ingredients } from "../carte/schema.js";
import { dans, etablissement } from "../salle/outils.js";
import { type Brief, briefsDus, composerMatin, composerSoir, type LigneBrief, lireReglage, type Sorte } from "./brief.calcul.js";
import type { Chiffres } from "./chiffres.js";
import { gerants } from "./controle.js";
import { APPS, chargerActions, chargerOuvertes, type Etablissement } from "./lecture.js";
import { ajouterJours, momentLocal, verifierPeriode } from "./periode.js";
import { briefs } from "./schema.js";

/**
 * Une app qui a quelque chose à dire dans le brief : elle rend ses lignes pour un établissement, un jour et un brief donnés.
 * C'est ici que se brancheront les Réservations, la météo, les absences (Planning), les produits à commander (Stocks), les anniversaires (Clients).
 */
export type SourceDeBrief = (tx: Tx, q: { compteId: string; etablissementId: string; jour: string; sorte: Sorte }) => Promise<LigneBrief[]>;

export class BriefDuJour {
  private readonly sources: SourceDeBrief[] = [];
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly chiffres: Chiffres, private readonly urlEquipe: string) {}

  /** Ajoute une source de lignes au brief. À appeler à l'assemblage (racine.ts). */
  brancher(source: SourceDeBrief): void { this.sources.push(source); }

  private async composer(tx: Tx, e: Etablissement, sorte: Sorte, jour: string, maintenant: Date): Promise<Brief> {
    const le = (d: string) => ({ du: d, au: d }), aujourdhui = momentLocal(maintenant, e.fuseau).date;
    const extras = (await Promise.all(this.sources.map((source) => source(tx, { compteId: e.compteId, etablissementId: e.id, jour, sorte })))).flat();
    const reference = (await this.chiffres.calculer(tx, e, le(ajouterJours(jour, -7)), maintenant)).chiffres.resume;
    // les tables encore ouvertes ne se lisent qu'au présent : pour un brief d'un autre jour, on n'en dit rien
    const ouvertes = jour === aujourdhui ? await chargerOuvertes(tx, e) : [], nomTable = (c: { table: string | null; numero: number }) => c.table ?? `commande n° ${c.numero}`;
    const commun = { etablissement: e.nom, jour, lien: this.urlEquipe, reference, extras };
    if (sorte === "matin") {
      const fermeture = ((e.reglages.fermetures as Fermeture[] | undefined) ?? []).find((f) => f.du <= jour && jour <= f.au);
      const ruptures = await tx.select({ nom: ingredients.nom }).from(ingredients).where(and(eq(ingredients.etablissementId, e.id), eq(ingredients.enRupture, true))).orderBy(ingredients.nom);
      return composerMatin({ ...commun, fermeture: fermeture ? { raison: fermeture.raison?.trim() || null } : null, ruptures: ruptures.map((r) => r.nom),
        tablesOubliees: ouvertes.filter((c) => momentLocal(c.ouverteLe, e.fuseau).date < jour).map(nomTable),
        resteHier: (await this.chiffres.calculer(tx, e, le(ajouterJours(jour, -1)), maintenant)).chiffres.resume.resteAPayer });
    }
    const { chiffres } = await this.chiffres.calculer(tx, e, le(jour), maintenant), objectif = (e.reglages.chiffres as { objectifJour?: unknown } | undefined)?.objectifJour;
    return composerSoir({ ...commun, resume: chiffres.resume, objectifJour: typeof objectif === "number" && objectif > 0 ? objectif : null,
      tempsVise: typeof e.reglages.tempsViseCuisine === "number" ? e.reglages.tempsViseCuisine : 15,
      additionsRouvertes: (await chargerActions(tx, e, le(jour))).filter((a) => a.action === "addition.remboursement").length, tablesOuvertes: ouvertes.map(nomTable) });
  }

  /** Écrit le brief, le garde pour le relire dans Feedy, et l'envoie par e-mail. Tout se fait dans la même transaction : un brief qui échoue ne part pas. */
  private async ecrire(tx: Tx, e: Etablissement, sorte: Sorte, jour: string, maintenant: Date, automatique: boolean) {
    const brief = await this.composer(tx, e, sorte, jour, maintenant), destinataires = lireReglage(e.reglages.brief).destinataires ?? (await gerants(tx, e.id));
    if (!destinataires.length) throw conflit("aucun-destinataire", "Personne ne peut recevoir le brief. Indiquez une adresse dans les réglages du brief, ou donnez à un gérant l'accès à cet établissement.");
    const valeurs = { sujet: brief.sujet, corps: brief.corps, lignes: brief.lignes, destinataires, automatique, creeLe: maintenant };
    await tx.insert(briefs).values({ compteId: e.compteId, etablissementId: e.id, jour, sorte, ...valeurs }).onConflictDoUpdate({ target: [briefs.etablissementId, briefs.jour, briefs.sorte], set: valeurs });
    for (const destinataire of destinataires) await this.messagerie.ecrire(tx, { canal: "email", destinataire, expediteur: "Feedy", sujet: `${brief.sujet}, ${e.nom}`, corps: brief.corps, modele: `brief-${sorte}`, compteId: e.compteId });
    await this.evenements.publier(tx, e.compteId, "brief-du-jour", "brief-du-jour.brief.envoye", { etablissementId: e.id, donnees: { jour, sorte, destinataires: destinataires.length, automatique } });
    return { ...brief, destinataires };
  }
  private jour(e: Etablissement, jour: string | undefined, maintenant: Date): string {
    const j = jour ?? momentLocal(maintenant, e.fuseau).date, souci = verifierPeriode({ du: j, au: j });
    if (souci) throw invalide("jour-invalide", souci);
    return j;
  }

  /** Le brief tel qu'il serait écrit maintenant, sans l'envoyer : c'est le brief « dans Feedy » (A40-F3). */
  async voir(ctx: Contexte, e: string, q: { sorte: Sorte; jour?: string }, maintenant = new Date()): Promise<Brief> {
    return dans(this.base, ctx, e, APPS.brief, "brief-du-jour.voir", async (tx) => { const etab = await etablissement(tx, e); return this.composer(tx, etab, q.sorte, this.jour(etab, q.jour, maintenant), maintenant); });
  }
  /** Envoie le brief tout de suite, à la demande. */
  async envoyer(ctx: Contexte, e: string, q: { sorte: Sorte; jour?: string }, maintenant = new Date()) {
    return dans(this.base, ctx, e, APPS.brief, "brief-du-jour.voir", async (tx) => { const etab = await etablissement(tx, e); return this.ecrire(tx, etab, q.sorte, this.jour(etab, q.jour, maintenant), maintenant, false); });
  }
  /** Les derniers briefs écrits, du plus récent au plus ancien. */
  async liste(ctx: Contexte, e: string) {
    return dans(this.base, ctx, e, APPS.brief, "brief-du-jour.voir", (tx) => tx.select({ id: briefs.id, jour: briefs.jour, sorte: briefs.sorte, sujet: briefs.sujet, corps: briefs.corps, lignes: briefs.lignes, destinataires: briefs.destinataires, automatique: briefs.automatique, creeLe: briefs.creeLe })
      .from(briefs).where(eq(briefs.etablissementId, e)).orderBy(desc(briefs.jour), desc(briefs.creeLe)).limit(60));
  }

  /**
   * L'envoi à heure fixe (A40-F8) : pour chaque établissement qui a le Brief du jour, écrit les briefs dont l'heure réglée est passée et qui ne sont pas encore partis aujourd'hui.
   * À appeler régulièrement (toutes les minutes) par l'horloge du serveur. Un établissement en erreur n'empêche pas les autres.
   */
  async tour(maintenant = new Date()): Promise<{ envoyes: number; echecs: number }> {
    const cibles = (await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, etablissement_id FROM gestion_briefs_a_preparer()`))).rows as { compte_id: string; etablissement_id: string }[];
    let envoyes = 0, echecs = 0;
    for (const c of cibles) {
      try {
        envoyes += await this.base.pourCompte(c.compte_id, async (tx) => {
          await exigerAppActive(tx, c.etablissement_id, APPS.brief.cle, APPS.brief.nom);
          const e = await etablissement(tx, c.etablissement_id), m = momentLocal(maintenant, e.fuseau);
          const deja = await tx.select({ sorte: briefs.sorte }).from(briefs).where(and(eq(briefs.etablissementId, e.id), eq(briefs.jour, m.date)));
          const dus = briefsDus(lireReglage(e.reglages.brief), m.hhmm, deja.map((d) => d.sorte));
          for (const sorte of dus) await this.ecrire(tx, e, sorte, m.date, maintenant, true);
          return dus.length;
        });
      } catch (err) { echecs++; console.error(`Brief du jour : l'établissement ${c.etablissement_id} n'a pas pu être traité.`, err); }
    }
    return { envoyes, echecs };
  }
}
