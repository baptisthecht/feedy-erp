/**
 * Le calcul de l'addition (moteur Addition et paiement, M3). Aucune base de données ici.
 * Règles : le total payé ne dépasse jamais le total dû ; la TVA est donnée par taux ; un paiement en cours réserve sa part.
 */
import { pourcentage, repartir, tvaComprise } from "@feedy/core";

export interface LigneDue { id: string; nom: string; prixUnitaire: number; quantite: number; tauxTva: number; etat: string; offert: boolean; convive: string | null; couvert: number | null }
export interface AdditionCalculee {
  /** Ce qui est dû avant remise : les plats envoyés, non annulés, non offerts. */
  sousTotal: number;
  offerts: number;
  remise: number;
  total: number;
  /** Déjà payé, pourboires non compris. */
  paye: number;
  pourboires: number;
  reste: number;
  /** En cours de paiement sur un téléphone : réservé quelques minutes, pour que deux personnes ne paient pas la même part. */
  reserve: number;
  /** Ce qu'on peut encore payer maintenant. */
  disponible: number;
  tva: { taux: number; ttc: number; tva: number; ht: number }[];
  reglee: boolean;
  /** Ce que chaque convive a commandé, remise répartie. Sert à « payer mes plats ». */
  parConvive: Record<string, number>;
}

const DUES = new Set(["envoyee", "en-preparation", "prete", "servie"]);
export const estDue = (l: { etat: string; offert: boolean }) => DUES.has(l.etat) && !l.offert;

export function calculerAddition(d: {
  lignes: LigneDue[];
  remises: { sorte: "pourcent" | "montant"; valeur: number }[];
  paiements: { montant: number; pourboire: number; statut: string; expireLe: Date | null }[];
  maintenant?: Date;
}): AdditionCalculee {
  const maintenant = d.maintenant ?? new Date();
  const dues = d.lignes.filter(estDue);
  const montant = (l: LigneDue) => l.prixUnitaire * l.quantite;
  const sousTotal = dues.reduce((a, l) => a + montant(l), 0);
  const offerts = d.lignes.filter((l) => DUES.has(l.etat) && l.offert).reduce((a, l) => a + montant(l), 0);
  let remise = 0;
  for (const r of d.remises) remise += r.sorte === "pourcent" ? pourcentage(sousTotal - remise, r.valeur) : r.valeur;
  remise = Math.min(remise, sousTotal);
  const total = sousTotal - remise;
  const reussis = d.paiements.filter((p) => p.statut === "reussi");
  const paye = reussis.reduce((a, p) => a + p.montant, 0);
  const reserve = d.paiements.filter((p) => p.statut === "en-cours" && p.expireLe && p.expireLe > maintenant).reduce((a, p) => a + p.montant, 0);
  const reste = Math.max(0, total - paye);
  // la remise se répartit sur les lignes au prorata, sans perdre un centime
  const nets = dues.map(montant), parts = repartir(remise, nets);
  const parTaux = new Map<number, number>(), parConvive: Record<string, number> = {};
  dues.forEach((l, i) => {
    const net = nets[i]! - parts[i]!;
    parTaux.set(l.tauxTva, (parTaux.get(l.tauxTva) ?? 0) + net);
    if (l.convive) parConvive[l.convive] = (parConvive[l.convive] ?? 0) + net;
  });
  const tva = [...parTaux.entries()].sort((a, b) => a[0] - b[0]).map(([taux, ttc]) => { const t = tvaComprise(ttc, taux); return { taux, ttc, tva: t, ht: ttc - t }; });
  return { sousTotal, offerts, remise, total, paye, pourboires: reussis.reduce((a, p) => a + p.pourboire, 0), reste, reserve, disponible: Math.max(0, reste - reserve), tva, reglee: total > 0 && reste === 0, parConvive };
}
