/** Les formes que renvoie l'API côté clients (apps/api/src/apps/salle/clients.ts, apps/api/src/apps/carte/vue.ts). */
import type { Allergene } from "@/lib/core";

export interface OptionVue { id: string; nom: string; supplement: number; allergenes: Allergene[] }
export interface GroupeVu { id: string; nom: string; choixMin: number; choixMax: number; options: OptionVue[] }
export interface PlatVu {
  id: string; categorieId: string | null; nom: string; description: string; photo: string | null;
  prix: { surPlace: number; emporter: number; livraison: number };
  commandable: boolean;
  /** Le message du restaurant pour ses clients, quand un ingrédient est remplacé. */
  message: string | null;
  allergenes: Allergene[]; allergenesRenseignes: boolean; allergenesIncertains: boolean;
  groupes: GroupeVu[];
}
/** Un plat proposé dans une étape de formule : le supplément s'ajoute au prix de la formule. */
export interface PlatDeFormuleVu { platId: string; nom: string; description: string; supplement: number; prix: PlatVu["prix"]; allergenes: Allergene[]; allergenesRenseignes: boolean; groupes: GroupeVu[] }
export interface EtapeFormuleVue { id: string; nom: string; /** Combien de plats différents le client choisit à cette étape. */ choix: number; plats: PlatDeFormuleVu[] }
/** Un menu ou une formule à prix fixe, composé d'un plat choisi à chaque étape (apps/api/src/apps/carte/formules.calcul.ts, formulesPourClients). */
export interface FormuleVue { id: string; nom: string; description: string; prix: PlatVu["prix"]; etapes: EtapeFormuleVue[] }
/** Ce que le client a choisi à une étape, tel que l'API l'attend. */
export interface ChoixEnvoye { etapeId: string; platId: string; options?: string[] }
export interface CarteVue {
  restaurant: { nom: string; teinte: string; logo?: string | null; langue: string; monnaie: string };
  table: string;
  peut: { commander: boolean; payer: boolean };
  montre: { tempsEstime: boolean; suiviParPlat: boolean; pourboires: number[]; pourboireParDefaut: number | null };
  /** Les langues dans lesquelles la carte existe, en plus de celle du restaurant. */
  langues?: string[];
  categories: { id: string; nom: string }[];
  plats: PlatVu[];
  /** Seulement les formules qu'on peut commander maintenant. */
  formules?: FormuleVue[];
}

export type Etape = "en-attente" | "recue" | "en-preparation" | "prete" | "servie";
export interface LigneVue {
  id: string; nom: string; quantite: number; prix: number; options: string[]; note: string | null; convive: string | null;
  /** Les lignes d'une formule portent son nom et l'identifiant de cette commande de formule ; retirer l'une retire toutes les autres. */
  formule?: string; formuleCommandee?: string;
  /** Dans le panier : le nom de l'étape de la formule (« Entrée »). Une fois la commande envoyée, le serveur y met l'avancement en cuisine. */
  etape?: string;
}
export interface LigneEnvoyee extends LigneVue { etape?: Etape; offert: boolean }
export interface AdditionVue {
  total: number; remise: number; paye: number; reste: number; disponible: number; reglee: boolean;
  parConvive: Record<string, number>;
  paiements: { montant: number; pourboire: number; convive: string | null; origine: string; le: string }[];
}
export interface EtatTable {
  ouverte: boolean; numero?: number;
  panier: LigneVue[]; commande: LigneEnvoyee[];
  etape?: Etape | null;
  addition: AdditionVue | null;
}

/** Ce que le client a choisi de payer sur l'écran de l'addition, avant le pourboire. */
export interface ChoixPaiement { montant: number; libelle: string; convive?: string }
/** Ce qui vient d'être payé, pour le reçu. */
export interface Recu { paiementId: string; montant: number; pourboire: number; libelle: string; reste: number; reglee: boolean; le: string }

/** Un refus de l'API : le message est écrit pour être montré tel quel. */
export class Refus extends Error {
  constructor(readonly statut: number, readonly code: string, message: string, readonly detail?: Record<string, unknown>) { super(message); }
}

// ---------- Réserver, la file d'attente (apps/api/src/apps/accueil/reservations.ts, file.ts)

export interface Ouverture { ouvert: boolean; raison: string | null; jusqua: string | null }
export interface Lieu { nom: string; logo?: string | null; adresse: string | null; codePostal: string | null; ville: string | null; telephone: string | null }
export interface RestaurantVu extends Lieu { teinte: string; logo?: string | null; langue: string; monnaie: string; ouverture?: Ouverture | null }
/** La règle de la garantie, annoncée avant de choisir un créneau. */
export interface RegleGarantie { sorte: "acompte" | "empreinte"; aPartirDe: number; montantParCouvert: number; montantParCouvertEcrit: string; jours: number[] | null; annulationGratuiteHeures: number }
export interface PageAccueil {
  restaurant: RestaurantVu; aujourdhui: string;
  /** Vide quand l'app n'est pas activée chez ce restaurant. */
  reservations: { groupeMax: number; horizonJours: number; garantie: RegleGarantie | null } | null;
  fileDAttente: { groupeMax: number } | null;
}
export interface GarantieDemandee { sorte: "acompte" | "empreinte"; montant: number; annulationGratuiteHeures: number; politique: string }
export interface CreneauVu { heure: string; libre: boolean }
export interface CreneauxVus { date: string; couverts: number; duree: number; creneaux: CreneauVu[]; message: string | null; garantie: GarantieDemandee | null }
export type EtatReservation = "confirmee" | "en-attente" | "arrivee" | "absente" | "annulee";
export interface ReservationVue {
  nom: string; couverts: number; date: string; heure: string; etat: EtatReservation; demandes: string | null; modifiable: boolean;
  garantie: { sorte: "acompte" | "empreinte"; montant: number; politique: string; etat: "a-demander" | "rendue" | "gardee" | string } | null;
  restaurant: Lieu;
}
export interface ReservationPrise extends ReservationVue { lien: string; confirmationEnvoyee?: boolean }
export interface AnnulationVue { etat: "annulee"; garantie: { sorte: "acompte" | "empreinte"; montant: number; etat: "rendue" | "gardee" } | null }

export interface ApercuFile { restaurant: { nom: string; teinte: string }; groupes: number; couverts: number; groupeMax: number; attenteEstimee: number | null }
export interface PlaceVue {
  nom: string; couverts: number; etat: "en-attente" | "prevenue" | "installee" | "annulee" | "expiree";
  position: number; devant: number; attenteEstimee: number | null; table: string | null; expireLe: string | null; delaiMinutes: number;
  restaurant: { nom: string; teinte: string };
}

// ---------- Commander en ligne, suivre sa commande (apps/api/src/apps/vente/en-ligne.ts, vue.ts)

export type Mode = "retrait" | "livraison";
export interface CreneauEnLigne { date: string; heure: string; complet: boolean }
export interface ZoneVue { nom: string; codesPostaux: string[]; frais: number; minimum: number }
export interface BoutiqueVue {
  restaurant: RestaurantVu;
  commande: { ouverte: boolean; raison: string | null; message: string | null; retrait: boolean; livraison: boolean; minimum: number; delaiPreparation: number; delaiLivraison: number; zones: ZoneVue[]; prestataire: string };
  creneaux: Record<Mode, CreneauEnLigne[]>;
  categories: { id: string; nom: string }[];
  langues?: string[];
  plats: PlatVu[];
  formules?: FormuleVue[];
}
/** Une formule du panier gardé sur le téléphone : un plat par étape, avec ses options. */
export interface FormulePanier { cle: string; formuleId: string; /** Le nom au moment de l'ajout, pour le dire si la formule quitte la carte. */ nom: string; quantite: number; choix: { etapeId: string; platId: string; options: string[] }[] }
/** Une ligne du panier gardé sur le téléphone : il n'y a pas de panier côté serveur. */
export interface LignePanier { cle: string; platId: string; /** Le nom au moment de l'ajout, pour le dire si le plat quitte la carte. */ nom: string; quantite: number; options: string[]; note: string }
export interface PaiementDemande { paiementId: string; secret: string; prestataire: string }
export interface CommandePassee { suivi: string; numero: number; mode: Mode; prevueLe: string | null; total: number; frais: number; aPayer: number; paiement: PaiementDemande }
export type EtapeEnLigne = "a-payer" | "expiree" | "en-attente" | "acceptee" | "en-preparation" | "prete" | "partie" | "retiree" | "refusee";
export interface SuiviVu {
  restaurant: Lieu & { teinte: string; logo?: string | null; langue: string; monnaie: string };
  numero: number; mode: Mode; etape: EtapeEnLigne; etapes: EtapeEnLigne[]; prevueLe: string | null; prenom: string; adresseLivraison: string | null; raisonRefus: string | null;
  lignes: { nom: string; quantite: number; prix: number; options: string[]; note: string | null }[];
  total: number; frais: number; aPayer: number; paiement: "rembourse" | "paye" | "a-payer";
}

// ---------- Donner son avis (apps/api/src/apps/avis/avis.ts)

/** Le serveur donne le nom du restaurant ; la teinte est lue si elle est un jour fournie. */
export interface AvisPage { restaurant: string | { nom: string; teinte?: string }; /** « 2026-11-14 » */ visite: string; dejaRepondu: boolean }
export interface AvisRecu { merci: true; note: number; publier: { propose: boolean; lien: string | null } }
