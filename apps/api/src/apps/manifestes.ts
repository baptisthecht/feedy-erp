/**
 * Les manifestes des 14 apps de la phase 1 (cahier des charges, partie 8).
 * Quand une app sera construite, son manifeste ira dans son propre dossier : src/apps/<cle>/manifeste.ts.
 */
import type { Manifeste } from "@feedy/core";
import { CARTE } from "./carte/manifeste.js";
import { MANIFESTES_EQUIPE } from "./equipe/manifestes.js";
import { CLIENTS, FILE_D_ATTENTE, RESERVATIONS } from "./accueil/manifeste.js";
import { ACHATS, FICHES_TECHNIQUES, STOCKS } from "./stocks/manifeste.js";
import { GESTION } from "./gestion/manifeste.js";
import { FACTURES } from "./factures/manifeste.js";
import { CAISSE } from "./caisse/manifeste.js";
import { COMPTABILITE } from "./compta/manifeste.js";
import { AVIS } from "./avis/manifeste.js";
import { ABONNEMENT } from "./abonnement/manifeste.js";
import { MANIFESTES_QUOTIDIEN } from "./quotidien/manifestes.js";
import { MANIFESTES_FIDELISATION } from "./fidelisation/manifestes.js";
import { MANIFESTES_METIERS } from "./metiers/manifeste.js";
import { MANIFESTES_RESEAU } from "./reseau/manifestes.js";
import { COMMANDE_EN_LIGNE, ECRAN_COMMANDE_PRETE, ECRAN_DU_PASSE } from "./vente/manifeste.js";

const m = (x: Omit<Manifeste, "phase" | "droits" | "publie" | "ecoute" | "besoinDe"> & Partial<Manifeste>): Manifeste =>
  ({ phase: 1, besoinDe: [], droits: [], publie: [], ecoute: [], ...x });

export const MANIFESTES: Manifeste[] = [
  ...MANIFESTES_EQUIPE, // Équipe, Planning, Pointage, Tâches et consignes, Annonces
  ...MANIFESTES_RESEAU, // Paie, Groupe, Connexions, Plateformes de livraison, Marques virtuelles
  FACTURES,
  CAISSE,
  COMPTABILITE,
  AVIS,
  ABONNEMENT,
  m({ cle: "etablissements", nom: "Établissements", numero: "A49", toujoursActive: true,
      droits: [{ cle: "etablissements.modifier", libelle: "Modifier les réglages de l'établissement" }],
      publie: ["etablissements.compte.cree", "etablissements.app.activee", "etablissements.app.coupee"] }),
  m({ cle: "utilisateurs", nom: "Utilisateurs et droits", numero: "A50", toujoursActive: true,
      droits: [{ cle: "utilisateurs.gerer", libelle: "Inviter des personnes et régler les droits" }],
      publie: ["utilisateurs.membre.ajoute", "utilisateurs.droits.modifies"] }),
  m({ cle: "packs-pays", nom: "Packs pays", numero: "A53", toujoursActive: true }),
  m({ cle: "materiel", nom: "Matériel", numero: "A51",
      droits: [{ cle: "materiel.gerer", libelle: "Ajouter et régler les appareils" }],
      publie: ["materiel.appareil.hors-ligne"], ecoute: ["prise-de-commande.commande.envoyee"] }),
  CARTE,
  FICHES_TECHNIQUES, STOCKS, ACHATS,
  m({ cle: "import", nom: "Import", numero: "A55", besoinDe: ["carte"],
      droits: [{ cle: "import.lancer", libelle: "Importer une carte" }], publie: ["import.carte.importee"] }),
  m({ cle: "plan-de-salle", nom: "Plan de salle", numero: "A02",
      droits: [{ cle: "plan-de-salle.modifier", libelle: "Modifier le plan de salle" }],
      publie: ["plan-de-salle.table.ouverte", "plan-de-salle.table.liberee", "plan-de-salle.table.changee"] }),
  m({ cle: "prise-de-commande", nom: "Prise de commande", numero: "A03", besoinDe: ["carte"],
      droits: [{ cle: "prise-de-commande.prendre", libelle: "Prendre et envoyer des commandes" },
               { cle: "prise-de-commande.annuler-envoye", libelle: "Annuler un plat déjà envoyé" },
               { cle: "prise-de-commande.tables-des-autres", libelle: "Voir les tables des autres serveurs" }],
      publie: ["prise-de-commande.commande.envoyee", "prise-de-commande.ligne.annulee", "prise-de-commande.ligne.servie", "prise-de-commande.commande.modifiee"],
      ecoute: ["carte.ingredient.rupture", "carte.ingredient.retour", "carte.plat.epuise"] }),
  m({ cle: "ecran-cuisine", nom: "Écran cuisine", numero: "A19", besoinDe: ["prise-de-commande"],
      droits: [{ cle: "ecran-cuisine.bons", libelle: "Voir les bons et marquer ce qui est prêt" }],
      publie: ["ecran-cuisine.plat.pret", "ecran-cuisine.bon.pret", "ecran-cuisine.plat.avance"],
      ecoute: ["prise-de-commande.commande.envoyee", "prise-de-commande.ligne.annulee"] }),
  m({ cle: "addition", nom: "Addition", numero: "A04", besoinDe: ["prise-de-commande"],
      droits: [{ cle: "addition.encaisser", libelle: "Marquer une addition payée" },
               { cle: "addition.remise", libelle: "Accorder une remise ou offrir un plat" },
               { cle: "addition.rouvrir", libelle: "Rouvrir une addition réglée" }],
      publie: ["addition.paiement.recu", "addition.reglee", "addition.remise.accordee", "addition.rouverte"],
      ecoute: ["prise-de-commande.commande.envoyee", "prise-de-commande.ligne.annulee"] }),
  m({ cle: "service", nom: "Service", numero: "A01",
      droits: [{ cle: "service.voir-encaisse", libelle: "Voir l'encaissé du jour" }],
      publie: ["service.appel.traite"],
      ecoute: ["prise-de-commande.commande.envoyee", "ecran-cuisine.bon.pret", "addition.reglee", "carte.ingredient.rupture", "carte.plat.reactive",
               "commande-a-table.appel", "commande-a-table.retour", "commande-a-table.commande.a-valider", "paiement-a-table.addition.demandee", "addition.paiement.recu"] }),
  m({ cle: "carte-qr", nom: "Carte QR", numero: "A08", besoinDe: ["carte"],
      ecoute: ["carte.plat.modifie", "carte.plat.epuise", "carte.ingredient.rupture", "carte.ingredient.retour", "carte.plat.reactive"] }),
  m({ cle: "commande-a-table", nom: "Commande à table", numero: "A09", besoinDe: ["carte-qr", "ecran-cuisine"],
      publie: ["commande-a-table.appel", "commande-a-table.retour", "commande-a-table.panier.modifie", "commande-a-table.commande.a-valider"],
      ecoute: ["ecran-cuisine.plat.pret"] }),
  m({ cle: "paiement-a-table", nom: "Paiement à table", numero: "A10", besoinDe: ["addition"],
      publie: ["paiement-a-table.addition.demandee"],
      ecoute: ["addition.reglee"] }),
  COMMANDE_EN_LIGNE, ECRAN_COMMANDE_PRETE, ECRAN_DU_PASSE,
  ...GESTION,
  ...MANIFESTES_QUOTIDIEN, // Prévisions, Mise en place, Hygiène, Anti-gaspillage, Dépenses
  CLIENTS, RESERVATIONS, FILE_D_ATTENTE,
  ...MANIFESTES_METIERS, // Livraison, Borne de commande, Hôtels, Site du restaurant
  ...MANIFESTES_FIDELISATION, // Fidélité et cartes cadeaux, Campagnes, Soirées à thème, Événements
];

/** Les droits que chaque rôle reçoit à la création d'un compte. Le gérant a toujours tous les droits. */
export const DROITS_PAR_DEFAUT: Record<"responsable" | "serveur" | "cuisine" | "comptable", string[]> = {
  responsable: ["carte.epuiser", "plan-de-salle.modifier", "prise-de-commande.prendre", "prise-de-commande.annuler-envoye", "prise-de-commande.tables-des-autres",
                "ecran-cuisine.bons", "addition.encaisser", "addition.remise", "addition.rouvrir", "service.voir-encaisse",
                // phase 2 : ce qu'un responsable de salle fait pendant le service
                "reservations.gerer", "file-d-attente.gerer", "clients.voir", "clients.modifier", "commande-en-ligne.traiter", "ecran-commande-prete.retirer", "ecran-du-passe.voir",
                "stocks.mouvements", "stocks.inventaire", "achats.recevoir", "taches.gerer", "annonces.publier",
                // caisse et phase 3 : ce qu'un responsable fait pendant le service
                "caisse.encaisser", "caisse.sessions", "caisse.annuler", "caisse.mouvements", "caisse.voir", "mise-en-place.voir", "hygiene.voir", "hygiene.releves", "anti-gaspillage.saisir",
                "plateformes.voir", "plateformes.traiter", "livraison.gerer", "hotels.porter", "fidelite.voir", "fidelite.utiliser", "soirees.voir", "soirees.valider", "evenements.voir", "previsions.voir"],
  serveur: ["carte.epuiser", "prise-de-commande.prendre", "prise-de-commande.tables-des-autres", "addition.encaisser",
            "reservations.gerer", "file-d-attente.gerer", "clients.voir", "ecran-commande-prete.retirer", "ecran-du-passe.voir",
            "caisse.encaisser", "caisse.sessions", "hotels.porter", "fidelite.voir", "fidelite.utiliser", "soirees.valider"],
  cuisine: ["carte.epuiser", "ecran-cuisine.bons", "ecran-du-passe.voir", "stocks.mouvements", "stocks.inventaire", "achats.recevoir",
            "mise-en-place.voir", "mise-en-place.faire", "hygiene.voir", "hygiene.releves", "anti-gaspillage.saisir"],
  comptable: ["factures.voir", "comptabilite.voir", "paie.voir", "depenses.voir"],
};
