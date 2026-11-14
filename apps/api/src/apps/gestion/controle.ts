/** Contrôle (A43) : repérer ce qui sort de l'ordinaire. Il lit le journal (jamais modifié, règle A43-R1) et les tables de la salle. Aucune règle ici : voir controle.calcul.ts. */
import type { Base, Tx } from "../../socle/base/base.js";
import { etablissements, membreEtablissements, membres, roles, utilisateurs } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { conflit } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { and, eq } from "drizzle-orm";
import { dans, etablissement } from "../salle/outils.js";
import { calculerControle, ecrireRapport, lireSeuils } from "./controle.calcul.js";
import { enCsv, montantCsv } from "./csv.js";
import { APPS, chargerActions, chargerCommandes, chargerOuvertes, type Etablissement, lirePeriode, nomsEquipe, reperes } from "./lecture.js";
import { ajouterJours, momentLocal, type Periode } from "./periode.js";

/** Les adresses des gérants qui ont accès à l'établissement : c'est à eux que partent le rapport et le brief. */
export async function gerants(tx: Tx, etablissementId: string): Promise<string[]> {
  const r = await tx.select({ email: utilisateurs.email }).from(membres).innerJoin(roles, eq(roles.id, membres.roleId)).innerJoin(utilisateurs, eq(utilisateurs.id, membres.utilisateurId))
    .innerJoin(membreEtablissements, eq(membreEtablissements.membreId, membres.id)).innerJoin(etablissements, eq(etablissements.id, membreEtablissements.etablissementId))
    .where(and(eq(roles.cle, "gerant"), eq(membres.actif, true), eq(etablissements.id, etablissementId))).orderBy(utilisateurs.email);
  return r.map((x) => x.email);
}

export class Controle {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly urlEquipe: string) {}

  /** Le contrôle d'une période, dans une transaction déjà ouverte. Les tables encore ouvertes sont regardées même si elles datent d'avant la période. */
  async calculer(tx: Tx, e: Etablissement, p: Periode, maintenant = new Date()) {
    const periode = await chargerCommandes(tx, e, p), connues = new Set(periode.map((c) => c.id));
    const commandes = [...periode, ...(await chargerOuvertes(tx, e)).filter((c) => !connues.has(c.id) && !c.lignes.some((l) => l.envoyeeLe || l.etat === "annulee"))];
    return calculerControle(commandes, await chargerActions(tx, e, p), { ...reperes(e, maintenant), noms: await nomsEquipe(tx), seuils: lireSeuils(e.reglages.controle) });
  }

  /** Annulations, remises et offerts par serveur, additions rouvertes, tables ouvertes sans commande, comparaison avec la moyenne, alertes. */
  async voir(ctx: Contexte, e: string, q: { du?: string; au?: string } = {}) {
    return dans(this.base, ctx, e, APPS.controle, "controle.voir", async (tx) => {
      const etab = await etablissement(tx, e), periode = lirePeriode(q, etab.fuseau);
      return { periode, monnaie: etab.monnaie, ...(await this.calculer(tx, etab, periode)) };
    });
  }

  /** Le détail des gestes, pour un tableur : une ligne par geste, avec l'heure, l'auteur et la raison. */
  async exporter(ctx: Contexte, e: string, q: { du?: string; au?: string }): Promise<{ nom: string; csv: string }> {
    return dans(this.base, ctx, e, APPS.controle, "controle.voir", async (tx) => {
      const etab = await etablissement(tx, e), periode = lirePeriode(q, etab.fuseau), c = await this.calculer(tx, etab, periode);
      const sortes = { annulation: "Annulation", remise: "Remise", offert: "Plat offert", remboursement: "Addition rouverte" };
      return { nom: `controle-${periode.du}${periode.au === periode.du ? "" : `-${periode.au}`}.csv`,
        csv: enCsv(["Jour", "Heure", "Geste", "Auteur", "Table", "Numéro", "Serveur de la table", "Plat", "Montant", "Raison", "Après un encaissement"],
          c.actions.map((a) => [a.jour, a.heure, sortes[a.sorte], a.auteur, a.table, a.numero, a.serveur, a.plat, montantCsv(a.montant), a.raison, a.apresEncaissement ? "oui" : "non"])) };
    });
  }

  /** Envoie au gérant le rapport des sept derniers jours, aujourd'hui non compris (A43-F9). */
  async envoyerRapport(ctx: Contexte, e: string): Promise<{ periode: Periode; destinataires: string[]; sujet: string; corps: string }> {
    return dans(this.base, ctx, e, APPS.controle, "controle.voir", async (tx) => {
      const etab = await etablissement(tx, e), hier = ajouterJours(momentLocal(new Date(), etab.fuseau).date, -1), periode = { du: ajouterJours(hier, -6), au: hier };
      const destinataires = await gerants(tx, e);
      if (!destinataires.length) throw conflit("aucun-destinataire", "Aucun gérant n'a accès à cet établissement. Donnez-lui l'accès dans l'équipe, puis renvoyez le rapport.");
      const texte = ecrireRapport(await this.calculer(tx, etab, periode), { etablissement: etab.nom, ...periode, lien: `${this.urlEquipe}/controle?du=${periode.du}&au=${periode.au}` });
      for (const destinataire of destinataires) await this.messagerie.ecrire(tx, { canal: "email", destinataire, expediteur: "Feedy", modele: "controle-rapport", compteId: ctx.compteId, ...texte });
      await this.evenements.publier(tx, ctx.compteId, "controle", "controle.rapport.envoye", { etablissementId: e, donnees: { ...periode, destinataires: destinataires.length } });
      return { periode, destinataires, ...texte };
    });
  }
}
