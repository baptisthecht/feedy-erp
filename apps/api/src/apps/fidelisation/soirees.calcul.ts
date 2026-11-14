/**
 * Les règles des Soirées à thème (A18), sans base de données : prix d'un billet avec options, vente ouverte ou non, remboursement.
 */
import { invalide } from "../../socle/erreurs.js";

export interface OptionSoiree { nom: string; supplement: number }
export interface ChoixPris { nom: string; quantite: number; supplement: number }

/** Le prix d'un billet : les places, plus les options choisies (accord mets et vins, menu végétarien). Une option ne se prend pas plus de fois qu'il y a de places. */
export function prixBillet(prix: number, places: number, options: OptionSoiree[], choix: { nom: string; quantite: number }[]): { montant: number; choix: ChoixPris[] } {
  if (!Number.isInteger(places) || places < 1) throw invalide("places-invalides", "Indiquez le nombre de places souhaité.", { champ: "places" });
  const pris: ChoixPris[] = [];
  for (const c of choix) {
    const o = options.find((x) => x.nom === c.nom);
    if (!o) throw invalide("option-inconnue", `L'option « ${c.nom} » n'existe pas pour cette soirée.`, { champ: "choix" });
    if (!Number.isInteger(c.quantite) || c.quantite < 1 || c.quantite > places) throw invalide("option-quantite", `Choisissez « ${c.nom} » pour 1 à ${places} personne${places > 1 ? "s" : ""}.`, { champ: "choix" });
    if (pris.some((p) => p.nom === c.nom)) throw invalide("option-en-double", `L'option « ${c.nom} » est indiquée deux fois.`, { champ: "choix" });
    pris.push({ nom: o.nom, quantite: c.quantite, supplement: o.supplement });
  }
  return { montant: prix * places + pris.reduce((a, p) => a + p.supplement * p.quantite, 0), choix: pris };
}

/** Pourquoi la vente est fermée, ou null si elle est ouverte. */
export function venteFermee(s: { etat: string; finVentes: Date; debut: Date }, maintenant: Date): { code: string; message: string } | null {
  if (s.etat === "annulee") return { code: "soiree-annulee", message: "Cette soirée est annulée." };
  if (s.etat !== "publiee") return { code: "soiree-fermee", message: "Cette soirée n'est pas encore ouverte à la vente." };
  if (maintenant >= s.debut) return { code: "soiree-passee", message: "Cette soirée a déjà eu lieu." };
  if (maintenant >= s.finVentes) return { code: "ventes-closes", message: "La vente des places est terminée. Appelez le restaurant pour savoir s'il reste de la place." };
  return null;
}

/** Ce qui est rendu au client qui annule lui-même : tout avant la date limite annoncée, rien après, et rien si la soirée est non remboursable. */
export function montantRembourse(s: { regle: "remboursable" | "non-remboursable"; limiteAnnulation: Date | null }, montant: number, maintenant: Date): number {
  if (s.regle !== "remboursable" || !s.limiteAnnulation) return 0;
  return maintenant <= s.limiteAnnulation ? montant : 0;
}

/** Pas de 0, O, 1, I, L : le code se lit à l'entrée. Huit caractères, deux groupes de quatre. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function codeBillet(octets: Uint8Array): string {
  const c = Array.from(octets.slice(0, 8), (o) => ALPHABET[o % ALPHABET.length]).join("");
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}
export const normaliserCodeBillet = (s: string): string => { const n = s.toUpperCase().replace(/[^A-Z0-9]/g, ""); return n.length === 8 ? `${n.slice(0, 4)}-${n.slice(4)}` : s.trim().toUpperCase(); };
