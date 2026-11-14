/**
 * Une commande qui n'est pas prise en salle, par la plateforme d'un tiers ou pour une enseigne, devient une commande Feedy comme une autre (règle A06-R1) :
 * elle naît par le moteur de commande commun (`Commandes.ajouterDans`, `envoyerDans`), part sur le même écran de cuisine, entre dans les mêmes chiffres, touche au même stock.
 * Seuls changent son canal (livraison ou à emporter), son origine et son enseigne, et le prix de ses lignes, propres à la plateforme ou à l'enseigne.
 */
import { and, eq } from "drizzle-orm";
import type { Tx } from "../../socle/base/base.js";
import type { Commandes } from "../salle/commandes.js";
import { additionDe, prochainNumero } from "../salle/outils.js";
import { commandes, lignes, paiements } from "../salle/schema.js";

export interface LigneExterne { platId: string; quantite: number; options?: string[]; note?: string; /** Le prix de ce plat pour cette plateforme ou cette enseigne, en centimes. Sans lui, le prix de la carte pour ce canal. */ prix?: number }
export interface CommandeExterne {
  compteId: string; etablissementId: string;
  canal: "livraison" | "emporter";
  origine?: string | null; enseigne?: string | null;
  client?: { nom?: string; telephone?: string };
  lignes: LigneExterne[];
  /** Si la commande est encaissée par un tiers (une plateforme), on note le paiement « plateforme » : l'addition est réglée, les chiffres en tiennent compte. */
  encaisseeParUnTiers?: boolean;
  membreId?: string | null;
}

/** Crée la commande, ses lignes (prix propres compris) et l'envoie en cuisine. Rend l'identifiant de la commande et son total. À appeler dans une transaction : si une ligne est refusée (plat épuisé), rien n'est gardé. */
export async function creerCommandeExterne(tx: Tx, moteur: Commandes, c: CommandeExterne): Promise<{ commandeId: string; numero: number; total: number }> {
  const [cmd] = await tx.insert(commandes).values({
    compteId: c.compteId, etablissementId: c.etablissementId, canal: c.canal, numero: await prochainNumero(tx, c.etablissementId), couverts: 1,
    clientNom: c.client?.nom?.trim().slice(0, 100) || null, clientTelephone: c.client?.telephone?.trim().slice(0, 30) || null, origine: c.origine ?? null, enseigne: c.enseigne ?? null, accepteeLe: new Date(),
  }).returning();
  const ids: string[] = [];
  for (const l of c.lignes) {
    const id = await moteur.ajouterDans(tx, cmd!, { platId: l.platId, quantite: l.quantite, options: l.options, note: l.note }, { origine: "client", auteurId: c.membreId ?? undefined });
    if (l.prix !== undefined) {
      const [x] = await tx.select().from(lignes).where(eq(lignes.id, id));
      const supplements = x!.options.reduce((a, o) => a + o.supplement, 0);
      await tx.update(lignes).set({ prixUnitaire: l.prix + supplements }).where(and(eq(lignes.id, id)));
    }
    ids.push(id);
  }
  await moteur.envoyerDans(tx, cmd!, ids, c.membreId ?? null);
  const { addition } = await additionDe(tx, cmd!.id);
  if (c.encaisseeParUnTiers && addition.total > 0)
    await tx.insert(paiements).values({ compteId: c.compteId, commandeId: cmd!.id, montant: addition.total, moyen: "plateforme", origine: "serveur", statut: "reussi", reference: c.origine ?? null });
  return { commandeId: cmd!.id, numero: cmd!.numero, total: addition.total };
}
