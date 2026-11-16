/**
 * Ce qui se vend. Feedy compte 55 modules, mais ils dépendent trop les uns des autres pour être vendus un par un :
 * on vend un socle, compris dans tout abonnement, et neuf apps. Chaque module est dans le socle ou dans une seule app,
 * et un module n'a jamais besoin d'un module d'une autre app (un test du serveur le vérifie contre les manifestes).
 * Décidé avec Baptist le 16 nov. 2026.
 */
export interface Offre { cle: string; nom: string; description: string; modules: readonly string[] }

/** Le socle, « Feedy Salle » : de quoi tenir un service, de la carte à l'addition. */
export const SOCLE: Offre = {
  cle: "socle", nom: "Feedy Salle", description: "La carte, le plan de salle, la prise de commande, la cuisine, l'addition, vos clients et vos chiffres du jour.",
  modules: ["etablissements", "utilisateurs", "packs-pays", "abonnement", "materiel", "carte", "import", "plan-de-salle", "service", "prise-de-commande", "ecran-cuisine", "addition", "clients", "chiffres", "equipe"],
};

export const OFFRES: readonly Offre[] = [
  { cle: "caisse", nom: "Caisse", description: "Encaisser au comptoir, clôturer la journée, facturer et préparer la comptabilité.", modules: ["caisse", "factures", "comptabilite"] },
  { cle: "qr-a-table", nom: "QR à table", description: "Vos clients lisent la carte, commandent et paient depuis leur téléphone, à table ou depuis leur chambre.", modules: ["carte-qr", "commande-a-table", "paiement-a-table", "hotels"] },
  { cle: "vente-a-emporter", nom: "Vente à emporter", description: "La commande en ligne, la livraison, la borne, les plateformes et les marques virtuelles.", modules: ["commande-en-ligne", "ecran-commande-prete", "livraison", "borne", "plateformes", "marques-virtuelles"] },
  { cle: "reservations", nom: "Réservations", description: "Les réservations, la file d'attente, les soirées à billets et les événements privés.", modules: ["reservations", "file-d-attente", "evenements", "soirees"] },
  { cle: "fidelisation", nom: "Fidélisation", description: "La fidélité, les campagnes par e-mail et SMS, et les avis.", modules: ["fidelite", "campagnes", "avis"] },
  { cle: "cuisine", nom: "Cuisine", description: "Les fiches techniques, les stocks, les achats, la mise en place, l'hygiène et l'anti-gaspillage.", modules: ["fiches-techniques", "stocks", "achats", "mise-en-place", "hygiene", "anti-gaspillage", "ecran-du-passe"] },
  { cle: "equipe", nom: "Équipe", description: "Le planning, le pointage, les tâches, les annonces et la préparation de la paie.", modules: ["planning", "pointage", "taches", "annonces", "paie"] },
  { cle: "pilotage", nom: "Pilotage", description: "Le brief du jour, l'analyse de la carte, le contrôle, les prévisions et les dépenses.", modules: ["brief-du-jour", "analyse-de-la-carte", "controle", "previsions", "depenses"] },
  { cle: "reseau", nom: "Réseau", description: "Plusieurs établissements, le site du restaurant et les connexions avec d'autres logiciels.", modules: ["groupe", "site", "connexions"] },
];

/** L'app (ou le socle) qui contient ce module. */
export function offreDuModule(module: string): Offre | undefined {
  return SOCLE.modules.includes(module) ? SOCLE : OFFRES.find((o) => o.modules.includes(module));
}
export const offre = (cle: string): Offre | undefined => (cle === SOCLE.cle ? SOCLE : OFFRES.find((o) => o.cle === cle));
