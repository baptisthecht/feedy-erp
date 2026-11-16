/** Les formes des réponses de l'API pour ce lot (reprises de apps/api : formules, compta, avis, abonnement). */
import type { Disponibilite } from "../../api";

// ---------- Formules
export type EtatFormule = "en-vente" | "masque" | "hors-horaire" | "indisponible";
export interface PlatDeFormule { platId: string; nom: string; description: string; supplement: number }
export interface EtapeVue { id: string; nom: string; choix: number; plats: PlatDeFormule[]; indisponibles: { platId: string; nom: string }[]; manque: boolean }
export interface FormuleVue {
  id: string; nom: string; description: string;
  prix: { surPlace: number; emporter: number; livraison: number };
  prixSaisis: { emporter: number | null; livraison: number | null };
  enVente: boolean; disponibilite: Disponibilite | null; ordre: number;
  etat: EtatFormule; commandable: boolean; raison: string | null;
  etapes: EtapeVue[];
}
export interface FormuleCorbeille { id: string; nom: string; supprimeLe: string }
export interface FormuleSaisie {
  nom: string; description: string; prixSurPlace: number; prixEmporter: number | null; prixLivraison: number | null; enVente: boolean;
  disponibilite: Disponibilite | null;
  etapes: { nom: string; choix: number; plats: { platId: string; supplement: number }[] }[];
}
/** Ce que la commande renvoie d'une ligne : seuls les champs utiles aux formules. */
export interface LigneCommande {
  id: string; nom: string; prixUnitaire: number; quantite: number; etat: string; raison: string | null;
  formuleCommandeeId: string | null; formuleNom: string | null; formuleEtape: string | null;
}
export interface CommandeLue { id: string; numero: number; table: string | null; regleeLe: string | null; fermeeLe: string | null; lignes: LigneCommande[] }

// ---------- Comptabilité
export interface Montant { ttc: number; tva: number; ht: number }
export interface JournalVu {
  mention: string;
  periode: { du: string; au: string };
  monnaie: string;
  clos: string[];
  totaux: {
    total: Montant;
    parJour: { jour: string; ttc: number; tva: number; ht: number; encaisse: number; resteAEncaisser: number; pourboires: number }[];
    parTaux: ({ taux: number } & Montant)[];
    parMoyen: { moyen: string; nombre: number; montant: number; pourboires: number }[];
    pourboires: number;
    acomptes: { etat: "reglee" | "gardee" | "rendue"; nombre: number; montant: number }[];
    rapprochement: { ventes: number; encaisse: number; resteAEncaisser: number; ecart: number };
  };
}
export interface CompteLigne { cle: string; numero: string; libelle: string }
export interface ComptesVus { mention: string; pays: string; parDefaut: CompteLigne[]; regles: CompteLigne[] }
export interface ClotureVue { mois: string; closLe: string; empreinte: string; totaux: { total: Montant } }
export interface ControleCloture { mois: string; identique: boolean; fige: Montant; aujourdhui: Montant }

// ---------- Avis
export interface ResumeAvis { nombre: number; moyenne: number | null; repartition: Record<"1" | "2" | "3" | "4" | "5", number> }
export interface AvisVu {
  id: string; note: number; commentaire: string | null; creeLe: string; client: string | null;
  visite: { le: string; table: string | null; serveur: string | null; plats: { nom: string; quantite: number }[] };
  reponse: { texte: string; le: string | null; par: string | null } | null;
}
export interface TableauAvis {
  periode: { du: string; au: string }; precedente: { du: string; au: string };
  resume: ResumeAvis; precedent: ResumeAvis; evolution: { ecart: number | null; ecartNombre: number };
  parMois: { mois: string; nombre: number; moyenne: number }[];
  sujets: { mot: string; nombre: number }[];
  demandes: { envoyees: number; repondues: number; ecartees: Record<string, number>; raisons: Record<string, string> };
  avis: AvisVu[];
}
export interface ReglagesAvis { delaiJours: number; heure: number; sujet: string | null; message: string | null; lienGoogle: string | null; seuilAlerte: number; canal: "email" }

// ---------- Abonnement
export interface LignePrix { cle: string; libelle: string; montant: number }
export type Situation = "essai" | "essai-termine" | "essai-a-couper" | "actif" | "impaye-en-delai" | "impaye-a-couper" | "resilie-en-cours" | "resilie-a-couper";
/** Ce qu'une app contient : les fonctions de Feedy qu'elle active, avec leur nom. */
export interface ContenuVu { cle: string; nom: string }
/** Le socle, compris dans tout abonnement. */
export interface SocleVu { cle: string; nom: string; description: string; prix: number; modules: ContenuVu[] }
/** Une des neuf apps vendues : « active » si tout ce qu'elle contient est en marche, « dansLeForfait » si le forfait en cours la comprend, « choisie » si elle est choisie à la carte. */
export interface AppVendue { cle: string; nom: string; description: string; prix: number; modules: ContenuVu[]; active: boolean; dansLeForfait: boolean; choisie: boolean }
export interface ForfaitVu { cle: string; nom: string; description: string; prix: number; apps: { cle: string; nom: string }[] }
export interface CatalogueVu { socle: SocleVu; apps: AppVendue[]; forfaits: ForfaitVu[] }
export type EtatAbonnement =
  | (CatalogueVu & { commence: false; mention: string; essaiJours: number; appsActives: string[] })
  | (CatalogueVu & {
    commence: true; mention: string; etat: "essai" | "actif" | "impaye" | "resilie"; situation: Situation; formule: "forfait" | "carte" | null; forfait: string | null; appsChoisies: string[];
    essaiFin: string | null; impayeLimite: string | null; accesJusquAu: string | null; prixMensuel: number; lignes: LignePrix[];
    coutDuMois: { mois: string; total: number; jours: number; joursFactures: number }; appsActives: string[]; monnaie: string;
  });
