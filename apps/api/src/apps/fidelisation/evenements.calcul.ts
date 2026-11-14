/**
 * Les règles des Événements (A35), sans base de données : lignes d'un devis, totaux par taux de TVA, acompte, ce qu'il reste à faire avant le jour J.
 */
import { pourcentage } from "@feedy/core";
import { invalide } from "../../socle/erreurs.js";
import { totaux, type Totaux } from "../factures/document.js";

export interface LigneDevis { libelle: string; quantite: number; prixUnitaire: number; taux: number; platId?: string | null }

/** Vérifie et nettoie les lignes saisies. Les prix sont toutes taxes comprises, comme sur la carte ; une ligne négative est une remise. */
export function lireLignes(brutes: { libelle: string; quantite: number; prixUnitaire: number; taux: number; platId?: string | null }[]): LigneDevis[] {
  if (!brutes.length) throw invalide("devis-vide", "Ajoutez au moins une ligne au devis.");
  return brutes.map((l, i) => {
    const libelle = l.libelle.trim().slice(0, 200);
    if (!libelle) throw invalide("ligne-sans-libelle", `La ligne ${i + 1} n'a pas de libellé.`, { ligne: i + 1 });
    if (!Number.isInteger(l.quantite) || l.quantite < 1 || l.quantite > 10_000) throw invalide("ligne-quantite", `Indiquez une quantité entière pour « ${libelle} ».`, { ligne: i + 1 });
    if (!Number.isSafeInteger(l.prixUnitaire)) throw invalide("ligne-prix", `Indiquez le prix de « ${libelle} » en centimes.`, { ligne: i + 1 });
    if (!Number.isInteger(l.taux) || l.taux < 0 || l.taux > 300) throw invalide("ligne-taux", `Le taux de TVA de « ${libelle} » est invalide.`, { ligne: i + 1 });
    return { libelle, quantite: l.quantite, prixUnitaire: l.prixUnitaire, taux: l.taux, platId: l.platId ?? null };
  });
}
/** Le devis : TVA par taux et totaux, avec le calcul des factures. */
export function calculerDevis(lignes: LigneDevis[]): Totaux { return totaux(lignes); }
/** L'acompte demandé pour un devis. */
export const acompteDe = (totalTtc: number, pourcent: number): number => (totalTtc > 0 ? pourcentage(totalTtc, pourcent) : 0);

export type EtatEvenement = "demande" | "devis-envoye" | "accepte" | "confirme" | "passe" | "annule";
export interface PointAFaire { cle: string; libelle: string; echeance: string | null; fait: boolean; origine: "deduit" | "manuel"; id?: string }
const avant = (date: string, jours: number) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - jours); return d.toISOString().slice(0, 10); };
/** Les tâches qui s'ajoutent à la confirmation d'un événement : le menu, et pour le traiteur la livraison. Chacune se coche. */
export function tachesDeBase(sorte: "groupe" | "privatisation" | "traiteur", dateEvenement: string): { libelle: string; echeance: string }[] {
  return [
    { libelle: "Faire valider le menu, les allergies et le nombre de convives", echeance: avant(dateEvenement, 7) },
    ...(sorte === "traiteur" ? [{ libelle: "Organiser la livraison, le matériel et le personnel", echeance: avant(dateEvenement, 3) }] : [{ libelle: "Prévenir la cuisine et la salle de l'événement", echeance: avant(dateEvenement, 3) }]),
  ];
}
/**
 * Ce qu'il reste à faire avant le jour J (fonction A35-F9) : ce que Feedy déduit de l'état (devis, acompte, confirmation), puis les tâches de l'événement.
 * Rien n'est déduit pour un événement annulé ou passé.
 */
export function resteAFaire(e: { etat: EtatEvenement; dateEvenement: string; sorte: "groupe" | "privatisation" | "traiteur"; devis: { etat: string } | null; acompte: { etat: "a-recevoir" | "recu"; montant: number } | null },
  taches: { id: string; libelle: string; echeance: string | null; fait: boolean }[]): PointAFaire[] {
  const o: PointAFaire[] = [];
  if (e.etat !== "annule" && e.etat !== "passe") {
    o.push({ cle: "devis", libelle: "Envoyer le devis au client", echeance: null, fait: e.devis !== null && e.devis.etat !== "brouillon", origine: "deduit" });
    o.push({ cle: "acceptation", libelle: "Obtenir l'accord du client sur le devis", echeance: null, fait: ["accepte", "confirme"].includes(e.etat), origine: "deduit" });
    if (e.acompte && e.acompte.montant > 0) o.push({ cle: "acompte", libelle: "Encaisser l'acompte", echeance: null, fait: e.acompte.etat === "recu", origine: "deduit" });
    o.push({ cle: "confirmation", libelle: "Confirmer l'événement", echeance: null, fait: e.etat === "confirme", origine: "deduit" });
  }
  for (const t of taches) o.push({ cle: `tache-${t.id}`, id: t.id, libelle: t.libelle, echeance: t.echeance, fait: t.fait, origine: "manuel" });
  return o;
}
