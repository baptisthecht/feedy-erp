/**
 * LES FORFAITS ET LES PRIX DE CE FICHIER SONT UN EXEMPLE, À FIXER (cahier des charges, A54, « À trancher »).
 * Aucun n'est décidé. Ce qui se vend, c'est un socle (compris dans tout abonnement) et neuf apps : voir packages/core/src/offres.ts.
 * Les clés d'apps des forfaits et des prix doivent être celles de OFFRES (un test le vérifie). Montants en centimes, par mois et par établissement.
 */
export interface Forfait { nom: string; description: string; prix: number; offres: string[] }
export interface Tarifs { forfaits: Record<string, Forfait>; prixSocle: number; prixOffres: Record<string, number> }

export const ESSAI_JOURS = 30;
/** Après la fin d'un essai sans choix, rien n'est coupé pendant ce délai. */
export const GRACE_ESSAI_JOURS = 7;
/** Un impayé laisse ce délai avant toute coupure (règle A54-R2). */
export const DELAI_IMPAYE_JOURS = 14;

export const TARIFS_EXEMPLE: Tarifs = {
  prixSocle: 2900,
  prixOffres: {
    "caisse": 1500, "qr-a-table": 1200, "vente-a-emporter": 1900, "reservations": 1200, "fidelisation": 1000,
    "cuisine": 1800, "equipe": 1500, "pilotage": 1200, "reseau": 2500,
  },
  forfaits: {
    essentiel: { nom: "Essentiel (exemple)", description: "Le socle seul : la carte, la salle, la cuisine, l'addition, vos clients et vos chiffres du jour.", prix: 2900, offres: [] },
    service: { nom: "Service (exemple)", description: "Le socle, la caisse, le QR à table et les réservations.", prix: 5900, offres: ["caisse", "qr-a-table", "reservations"] },
    complet: { nom: "Complet (exemple)", description: "Le socle et les neuf apps.", prix: 12900,
      offres: ["caisse", "qr-a-table", "vente-a-emporter", "reservations", "fidelisation", "cuisine", "equipe", "pilotage", "reseau"] },
  },
};
export const MENTION_TARIFS = "Forfaits et prix donnés à titre d'exemple : ils ne sont pas encore fixés.";
