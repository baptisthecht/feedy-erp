/**
 * LES FORFAITS ET LES PRIX DE CE FICHIER SONT UN EXEMPLE, À FIXER (cahier des charges, A54, « À trancher »).
 * Aucun n'est décidé. Les clés d'apps doivent exister dans src/apps/manifestes.ts (un test le vérifie). Montants en centimes, par mois et par établissement.
 * Une app qui n'est pas dans la liste des prix coûte PRIX_PAR_DEFAUT. Une app de la phase 1 ou du socle est comprise, sans supplément.
 */
export interface Forfait { nom: string; description: string; prix: number; apps: string[] }
export interface Tarifs { forfaits: Record<string, Forfait>; prixApps: Record<string, number>; prixParDefaut: number }

export const ESSAI_JOURS = 30;
/** Après la fin d'un essai sans choix, rien n'est coupé pendant ce délai. */
export const GRACE_ESSAI_JOURS = 7;
/** Un impayé laisse ce délai avant toute coupure (règle A54-R2). */
export const DELAI_IMPAYE_JOURS = 14;

export const TARIFS_EXEMPLE: Tarifs = {
  forfaits: {
    essentiel: { nom: "Essentiel (exemple)", description: "Les chiffres, les clients et les avis.", prix: 1900, apps: ["chiffres", "clients", "avis"] },
    gestion: { nom: "Gestion (exemple)", description: "Piloter, comprendre ses clients, préparer la comptabilité.", prix: 3900,
      apps: ["chiffres", "brief-du-jour", "controle", "analyse-de-la-carte", "clients", "reservations", "avis", "comptabilite", "factures"] },
    complet: { nom: "Complet (exemple)", description: "Toutes les apps de la phase 2.", prix: 7900,
      apps: ["chiffres", "brief-du-jour", "controle", "analyse-de-la-carte", "clients", "reservations", "file-d-attente", "avis", "comptabilite", "factures", "fiches-techniques", "stocks", "achats",
        "equipe", "planning", "pointage", "taches", "annonces", "commande-en-ligne", "ecran-commande-prete", "ecran-du-passe"] },
  },
  prixApps: {
    "chiffres": 800, "brief-du-jour": 400, "controle": 600, "analyse-de-la-carte": 600, "clients": 600, "reservations": 900, "file-d-attente": 500, "avis": 600, "comptabilite": 1000, "factures": 800,
    "fiches-techniques": 600, "stocks": 700, "achats": 700, "equipe": 900, "planning": 700, "pointage": 700, "taches": 400, "annonces": 300,
    "commande-en-ligne": 1500, "ecran-commande-prete": 300, "ecran-du-passe": 300,
  },
  prixParDefaut: 500,
};
export const MENTION_TARIFS = "Forfaits et prix donnés à titre d'exemple : ils ne sont pas encore fixés.";
