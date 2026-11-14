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
export interface CarteVue {
  restaurant: { nom: string; teinte: string; langue: string; monnaie: string };
  table: string;
  peut: { commander: boolean; payer: boolean };
  montre: { tempsEstime: boolean; suiviParPlat: boolean; pourboires: number[]; pourboireParDefaut: number | null };
  /** Les langues dans lesquelles la carte existe, en plus de celle du restaurant. */
  langues?: string[];
  categories: { id: string; nom: string }[];
  plats: PlatVu[];
}

export type Etape = "en-attente" | "recue" | "en-preparation" | "prete" | "servie";
export interface LigneVue { id: string; nom: string; quantite: number; prix: number; options: string[]; note: string | null; convive: string | null }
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
