/** Ce que les pages de fidélisation lisent à l'API publique (apps/api/src/apps/fidelisation) : soirées à billets, désinscription, carte de fidélité, devis. */
import { NB } from "./texte";

export interface RestoVu { nom: string; teinte?: string; logo?: string | null }

export interface OptionSoiree { nom: string; supplement: number }
export interface SoireePage {
  restaurant: RestoVu; titre: string; description: string; debut: string; menu: string; prix: number; options: OptionSoiree[];
  placesRestantes: number; complet: boolean; venteOuverte: boolean; raisonFermeture: string | null; finVentes: string;
  regle: "remboursable" | "non-remboursable"; limiteAnnulation: string | null; regleAnnoncee: string; placesMaxParBillet: number;
}
export interface BilletPris { jeton: string; montant: number; places: number; choix: { nom: string; quantite: number; supplement: number }[]; code?: string; secret?: string; prestataire?: string; retenuJusquAu?: string }
export interface BilletVu {
  restaurant: string; soiree: { titre: string; debut: string; menu: string; etat: "brouillon" | "publiee" | "annulee" };
  nom: string; places: number; choix: { nom: string; quantite: number; supplement: number }[]; montant: number;
  etat: "a-payer" | "paye" | "arrive" | "annule" | "expire"; code: string | null; rembourse: number; regleAnnoncee: string;
}
export interface DesinscriptionPage { restaurant: string; canal: "email" | "sms"; dejaFait: boolean }
export interface CarteFidelite {
  restaurant: RestoVu; prenom: string; mode: "points" | "tampons"; solde: number; periment: { points: number; le: string } | null;
  recompenses: { nom: string; cout: number; disponible: boolean }[];
  historique: { le: string; sorte: string; points: number; libelle: string }[];
}
export interface DevisVu {
  restaurant: RestoVu; evenement: { sorte: "groupe" | "privatisation" | "traiteur"; date: string; heure: string | null; convives: number };
  lignes: { libelle: string; quantite: number; prixUnitaire: number; taux: number }[]; tva: { taux: number; ht: number; tva: number; ttc: number }[];
  totalHt: number; totalTtc: number; acompte: number; conditions: string; etat: "brouillon" | "envoye" | "accepte" | "refuse" | "remplace";
  valableJusquAu: string | null; expire: boolean; accepteLe: string | null;
}

// Le serveur ne dit pas le fuseau du restaurant dans ces pages : on écrit à l'heure de Paris, partout pareil côté serveur et côté téléphone.
const FUSEAU = "Europe/Paris";
const maj = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** « Samedi 14 novembre, 20 h 30 » */
export function quand(iso: string): string {
  const d = new Date(iso);
  const jour = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, weekday: "long", day: "numeric", month: "long" }).format(d).replace(/ 1 /, " 1er ");
  const h = new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${maj(jour)}, ${Number(h.slice(0, 2))}${NB}h${NB}${h.slice(3, 5)}`;
}
/** « 14 novembre 2026 » */
export const jourLong = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)).replace(/^1 /, "1er ");
/** Un jour « 2026-11-14 » sans l'heure. */
export const jourDe = (date: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${date}T12:00:00Z`)).replace(/ 1 /, " 1er ");
export const heureDe = (h: string) => `${Number(h.slice(0, 2))}${NB}h${NB}${h.slice(3, 5)}`;
export const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n}${NB}${n > 1 ? plusieurs : un}`;
