/**
 * Les formes que renvoie l'API pour les pages des apps de métier : borne, chambre d'hôtel, site du restaurant, suivi d'une livraison
 * (apps/api/src/apps/metiers/borne.ts, hotels.ts, site.ts, livraison.ts) et le calcul d'un panier gardé sur l'appareil.
 */
import { montant } from "./texte";
import type { FormuleVue, LignePanier, Ouverture, PlatVu } from "./types";

// ---------- La borne de commande (A46)

export type LieuBorne = "sur-place" | "emporter";
export interface BorneIndisponible { disponible: false; message: string; restaurant: { nom: string; teinte: string; logo?: string | null; langue: string; monnaie: string }; borne: { nom: string } }
export interface BorneDisponible {
  disponible: true; message: null;
  restaurant: { nom: string; teinte: string; logo?: string | null; langue: string; monnaie: string; ouverture: Ouverture | null };
  borne: { nom: string };
  choix: { surPlace: boolean; aEmporter: boolean };
  suggestions: boolean; inactiviteSecondes: number;
  categories: { id: string; nom: string }[]; langues: string[];
  plats: PlatVu[]; formules: FormuleVue[];
}
export type BornePage = BorneIndisponible | BorneDisponible;
export interface BorneCommandee { commandeId: string; numero: number; total: number; paiement: { paiementId: string; secret: string; prestataire: string; terminal: "fixe" } }
export interface BorneConfirmee { statut: "reussi" | "echoue" | "en-cours" | "rembourse"; numero: number; ticket: string | null }

// ---------- La commande depuis une chambre (A48)

export type LieuChambre = "chambre" | "restaurant";
export type Repas = "petit-dejeuner" | "dejeuner" | "diner";
export const REPAS: { cle: Repas; libelle: string }[] = [{ cle: "petit-dejeuner", libelle: "Petit-déjeuner" }, { cle: "dejeuner", libelle: "Déjeuner" }, { cle: "diner", libelle: "Dîner" }];
export interface ChambrePage {
  restaurant: { nom: string; teinte: string; logo?: string | null; langue: string; monnaie: string; ouverture: Ouverture | null };
  chambre: string; peutCommander: boolean;
  sejour: { formule: string; formuleLibelle: string; repasCompris: Repas[]; repasDejaPris: (Repas | null)[] } | null;
  categories: { id: string; nom: string }[]; plats: PlatVu[]; formules: FormuleVue[];
}
export interface ChambreCommandee { commandeId: string; numero: number; lieu: LieuChambre; compris: boolean; raison: string; aPayer: number; valeurDuRepas: number }
export interface ChambreEtat { numero: number; lieu: LieuChambre; compris: boolean; servie: boolean; lignes: { nom: string; quantite: number; etat: string; offert: boolean }[]; total: number; reste: number; reglee: boolean }
export interface ChambrePortee { verification: true; chambre: string; montant: number; envoyeALHotel: boolean; reference: string | null }

// ---------- Le site du restaurant (A13)

export interface SitePage {
  restaurant: { nom: string; teinte: string; langue: string; monnaie: string; logo: string | null; cuisine: string | null; adresse: string | null; codePostal: string | null; ville: string | null; pays: string; telephone: string | null; email: string | null };
  pages: string[]; langue: string; langues: string[];
  presentation: string; histoire: string;
  equipe: { nom: string; role?: string; photo?: string }[]; photos: { url: string; legende?: string }[];
  horaires: { jour: number; nom: string; ferme: boolean; services: { de: string; a: string }[] }[];
  fermetures: { du: string; au: string; raison?: string }[];
  ouverture: Ouverture | null;
  carte: { categories: { id: string; nom: string }[]; plats: PlatVu[]; formules: FormuleVue[] };
  annonces: { id: string; sorte: "fermeture" | "soiree" | "menu" | "info"; titre: string; texte: string; debut: string | null; fin: string | null }[];
  liens: { reserver: string | null; commander: string | null };
  seo: { titre: string; description: string; url: string | null; jsonLd: Record<string, unknown> };
}

// ---------- Le suivi d'une livraison (A07)

export type EtapeCourse = "attribuee" | "partie" | "livree" | "echec";
export interface LivraisonVue {
  restaurant: { nom: string; teinte: string; logo?: string | null; telephone: string | null };
  numero: number; etape: EtapeCourse; message: string;
  etapes: { cle: EtapeCourse | "en-cuisine"; libelle: string }[];
  adresse: string | null; livreur: string | null; arriveeEstimee: string | null; livreeLe: string | null;
  codeRemise: string | null; aPayer: number;
}

// ---------- Le panier gardé sur l'appareil

export interface LigneResolue { cle: string; platId: string; nom: string; quantite: number; options: string[]; optionIds: string[]; note: string; unitaire: number; prix: number; dispo: boolean }
/** Les lignes du panier rapprochées de la carte du moment : leur prix, leurs choix, et si elles peuvent encore être commandées. */
export function resoudreLignes(lignes: LignePanier[], plats: PlatVu[], prixDe: (p: PlatVu) => number): { lignes: LigneResolue[]; total: number; articles: number; toutesDispo: boolean } {
  const resolues = lignes.map((l): LigneResolue => {
    const p = plats.find((x) => x.id === l.platId);
    const connues = p?.groupes.flatMap((g) => g.options) ?? [];
    const choisies = l.options.map((id) => connues.find((o) => o.id === id)).filter((o) => !!o);
    const dispo = !!p && p.commandable && choisies.length === l.options.length;
    const unitaire = p ? prixDe(p) + choisies.reduce((a, o) => a + o.supplement, 0) : 0;
    return { cle: l.cle, platId: l.platId, nom: p?.nom ?? l.nom, quantite: l.quantite, options: choisies.map((o) => o.nom), optionIds: l.options, note: l.note, unitaire, prix: dispo ? unitaire * l.quantite : 0, dispo };
  });
  return { lignes: resolues, total: resolues.reduce((a, l) => a + l.prix, 0), articles: lignes.reduce((a, l) => a + l.quantite, 0), toutesDispo: resolues.every((l) => l.dispo) };
}
/** Ce que l'API attend pour une ligne de commande. */
export const lignesEnvoyees = (lignes: LignePanier[]) => lignes.map((l) => ({ platId: l.platId, quantite: l.quantite, options: l.options, ...(l.note && { note: l.note }), cle: l.cle }));

/** Le prix d'un plat par canal : sur place, à emporter ou en livraison. */
export const prixSurPlace = (p: PlatVu) => p.prix.surPlace;
export const prixEmporter = (p: PlatVu) => p.prix.emporter;
export const prixLivraison = (p: PlatVu) => p.prix.livraison;

/** Les mêmes mots que ceux du serveur pour un lieu de borne. */
export const nomLieuBorne = (l: LieuBorne) => (l === "sur-place" ? "Sur place" : "À emporter");

export { montant };
