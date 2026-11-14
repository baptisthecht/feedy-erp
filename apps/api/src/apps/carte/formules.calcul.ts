/**
 * Le calcul des menus et formules (A24-F3) : ce qui est commandable et pourquoi, ce que le client choisit, et comment le prix de la formule
 * se répartit sur les plats choisis. Aucune base de données ici : on reçoit la carte déjà calculée (`PlatVu`) et les formules.
 */
import { repartir } from "@feedy/core";
import { conflit, invalide } from "../../socle/erreurs.js";
import type { PlatVu } from "./vue.js";

export type Lieu = "sur-place" | "emporter" | "livraison";
export type Dispo = { jours?: number[]; de?: string; a?: string };

export interface DonneesFormules {
  /** Le moment en cours dans le fuseau de l'établissement : jour (1 = lundi) et heure « 13:05 ». Sans lui, tout est dans ses horaires. */
  maintenant?: { jour: number; heure: string };
  formules: { id: string; nom: string; description: string; prixSurPlace: number; prixEmporter: number | null; prixLivraison: number | null; enVente: boolean; disponibilite?: Dispo | null; ordre: number }[];
  etapes: { id: string; formuleId: string; nom: string; choix: number; ordre: number }[];
  choix: { id: string; etapeId: string; platId: string; supplement: number; ordre: number }[];
}
export type EtatFormule = "en-vente" | "masque" | "hors-horaire" | "indisponible";
export interface PlatDeFormule {
  platId: string; nom: string; description: string; supplement: number; prix: PlatVu["prix"]; familleTva: string; allergenes: PlatVu["allergenes"]; allergenesRenseignes: boolean; groupes: PlatVu["groupes"];
}
export interface EtapeVue {
  id: string; nom: string; choix: number;
  /** Les plats que le client peut choisir maintenant : un plat épuisé, désactivé ou hors horaire n'y figure plus. */
  plats: PlatDeFormule[];
  /** Les plats de l'étape retirés pour l'instant, que l'équipe voit. */
  indisponibles: { platId: string; nom: string }[];
  /** Vrai quand il reste moins de plats que de choix demandés. */
  manque: boolean;
}
export interface FormuleVue {
  id: string; nom: string; description: string;
  prix: { surPlace: number; emporter: number; livraison: number };
  prixSaisis: { emporter: number | null; livraison: number | null };
  enVente: boolean; disponibilite: Dispo | null; ordre: number;
  etat: EtatFormule; commandable: boolean;
  /** Pourquoi la formule n'est pas commandable (quand c'est faute de plats) : « Le menu du midi n'est pas disponible : il n'y a plus de dessert. » */
  raison: string | null;
  etapes: EtapeVue[];
}

const bas = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const voyelle = /^[aeiouyàâäéèêëîïôöùûühœ]/i;
/** « de dessert », « d'entrée ». */
const de = (nom: string) => (voyelle.test(nom.trim()) ? `d'${bas(nom.trim())}` : `de ${bas(nom.trim())}`);
/** « Le menu du midi », « La formule express », ou le nom tel quel pour un nom propre (« Le Grand Tour »). */
export const titreFormule = (nom: string) => (/^menu(\s|$)/i.test(nom) ? `Le ${bas(nom)}` : /^formule(\s|$)/i.test(nom) ? `La ${bas(nom)}` : nom);

export function dansHoraire(dispo: Dispo | null | undefined, m?: { jour: number; heure: string }): boolean {
  return !dispo || !m || ((!dispo.jours?.length || dispo.jours.includes(m.jour)) && (!dispo.de || m.heure >= dispo.de) && (!dispo.a || m.heure < dispo.a));
}

export function calculerFormules(d: DonneesFormules, plats: PlatVu[]): FormuleVue[] {
  const vus = new Map(plats.map((p) => [p.id, p]));
  return [...d.formules].sort((a, b) => a.ordre - b.ordre || a.nom.localeCompare(b.nom, "fr")).map((f) => {
    const etapes: EtapeVue[] = d.etapes.filter((e) => e.formuleId === f.id).sort((a, b) => a.ordre - b.ordre).map((e) => {
      const tous = d.choix.filter((c) => c.etapeId === e.id).sort((a, b) => a.ordre - b.ordre);
      const dispo: PlatDeFormule[] = [], indisponibles: EtapeVue["indisponibles"] = [];
      for (const c of tous) {
        const p = vus.get(c.platId);
        if (!p) continue; // plat à la Corbeille : il n'est plus proposé, et l'équipe n'a rien à y voir
        if (p.commandable) dispo.push({ platId: p.id, nom: p.nom, description: p.description, supplement: c.supplement, prix: p.prix, familleTva: p.familleTva, allergenes: p.allergenes, allergenesRenseignes: p.allergenesRenseignes, groupes: p.groupes });
        else indisponibles.push({ platId: p.id, nom: p.nom });
      }
      return { id: e.id, nom: e.nom, choix: e.choix, plats: dispo, indisponibles, manque: dispo.length < e.choix };
    });
    const manquantes = etapes.filter((e) => e.manque);
    const etat: EtatFormule = !f.enVente ? "masque" : !dansHoraire(f.disponibilite, d.maintenant) ? "hors-horaire" : manquantes.length || !etapes.length ? "indisponible" : "en-vente";
    const morceaux = manquantes.map((e) => (e.plats.length === 0 ? `plus ${de(e.nom)}` : `plus assez de choix pour « ${e.nom} »`));
    return {
      id: f.id, nom: f.nom, description: f.description,
      prix: { surPlace: f.prixSurPlace, emporter: f.prixEmporter ?? f.prixSurPlace, livraison: f.prixLivraison ?? f.prixSurPlace }, prixSaisis: { emporter: f.prixEmporter, livraison: f.prixLivraison },
      enVente: f.enVente, disponibilite: f.disponibilite ?? null, ordre: f.ordre, etat, commandable: etat === "en-vente",
      raison: etat === "indisponible" && morceaux.length ? `${titreFormule(f.nom)} n'est pas disponible : il n'y a ${morceaux.join(" ni ")}.` : null,
      etapes,
    };
  });
}

/** Ce que voit le client : seulement les formules commandables, avec leurs étapes et leurs choix. */
export function formulesPourClients(formules: FormuleVue[]) {
  return formules.filter((f) => f.commandable).map((f) => ({
    id: f.id, nom: f.nom, description: f.description, prix: f.prix,
    etapes: f.etapes.map((e) => ({
      id: e.id, nom: e.nom, choix: e.choix,
      plats: e.plats.map((p) => ({ platId: p.platId, nom: p.nom, description: p.description, supplement: p.supplement, prix: p.prix, allergenes: p.allergenes, allergenesRenseignes: p.allergenesRenseignes,
        groupes: p.groupes.map((g) => ({ ...g, options: g.options.filter((o) => o.disponible).map(({ disponible, ingredientId, ...o }) => o) })) })),
    })),
  }));
}

export interface ChoixFait { etapeId: string; platId: string; options?: string[] }
export interface LigneDeFormule {
  platId: string; etapeId: string; etape: string; options: string[];
  /** Le prix à la carte du plat, pour ce canal. */
  prixCarte: number;
  /** Sa part du prix de la formule. */
  part: number;
  supplement: number;
}
/**
 * Transforme les choix du client en lignes : une par plat choisi, dans l'ordre des étapes. Le prix de la formule est réparti sur les lignes au prorata
 * du prix à la carte de chaque plat, sans perdre un centime ; le supplément d'un plat s'ajoute à sa ligne.
 * Refuse une étape sans choix (ou en trop), un plat qui n'est pas proposé à cette étape, ou qui ne l'est plus.
 */
export function lignesDeFormule(f: FormuleVue, choix: ChoixFait[], lieu: Lieu): LigneDeFormule[] {
  const connues = new Set(f.etapes.map((e) => e.id));
  if (choix.some((c) => !connues.has(c.etapeId))) throw invalide("choix-inconnu", `Un des choix ne fait pas partie de ${bas(titreFormule(f.nom))}.`);
  const lignes: Omit<LigneDeFormule, "part">[] = [];
  for (const e of f.etapes) {
    const faits = choix.filter((c) => c.etapeId === e.id);
    if (faits.length < e.choix) throw invalide("choix-manquant", `Choisissez ${e.choix === 1 ? "un plat" : `${e.choix} plats`} pour « ${e.nom} ».`, { etape: e.nom });
    if (faits.length > e.choix) throw invalide("choix-en-trop", `« ${e.nom} » accepte ${e.choix} choix au plus.`, { etape: e.nom });
    if (new Set(faits.map((c) => c.platId)).size !== faits.length) throw invalide("choix-en-double", `Choisissez des plats différents pour « ${e.nom} ».`, { etape: e.nom });
    for (const c of faits) {
      const p = e.plats.find((x) => x.platId === c.platId);
      if (!p) {
        const retire = e.indisponibles.find((x) => x.platId === c.platId);
        if (retire) throw conflit("plat-indisponible", `${retire.nom} n'est plus disponible pour « ${e.nom} ».`, { platId: c.platId });
        throw invalide("choix-inconnu", `Ce plat n'est pas proposé pour « ${e.nom} ».`, { etape: e.nom });
      }
      lignes.push({ platId: p.platId, etapeId: e.id, etape: e.nom, options: c.options ?? [], prixCarte: p.prix[lieu === "sur-place" ? "surPlace" : lieu], supplement: p.supplement });
    }
  }
  const prix = f.prix[lieu === "sur-place" ? "surPlace" : lieu];
  const poids = lignes.map((l) => l.prixCarte), somme = poids.reduce((a, b) => a + b, 0);
  // des plats tous à zéro (rare) : à parts égales, pour ne rien perdre
  const parts = repartir(prix, somme > 0 ? poids : poids.map(() => 1));
  return lignes.map((l, i) => ({ ...l, part: parts[i]! }));
}

const prixOk = (v: unknown, champ: string) => {
  if (v !== null && v !== undefined && (!Number.isSafeInteger(v) || (v as number) < 0)) throw invalide("prix-invalide", `Le prix « ${champ} » doit être un montant en centimes, positif.`, { champ });
};
export interface FormuleSaisie {
  nom: string;
  description?: string;
  /** En centimes, toutes taxes comprises. */
  prixSurPlace: number;
  prixEmporter?: number | null;
  prixLivraison?: number | null;
  enVente?: boolean;
  disponibilite?: Dispo | null;
  /** Les étapes, dans l'ordre. Remplace la liste entière quand elle est donnée. */
  etapes?: { nom: string; choix?: number; plats: { platId: string; supplement?: number }[] }[];
}
/** Vérifie une saisie de formule (partielle pour une modification). */
export function verifierFormule(s: Partial<FormuleSaisie>, partiel = false): void {
  if (!partiel || s.nom !== undefined) if (!s.nom?.trim()) throw invalide("nom-manquant", "Donnez un nom à la formule.");
  if (!partiel && s.prixSurPlace === undefined) throw invalide("prix-manquant", "Indiquez le prix de la formule, par exemple 22,00.", { champ: "prixSurPlace" });
  prixOk(s.prixSurPlace, "sur place"); prixOk(s.prixEmporter, "à emporter"); prixOk(s.prixLivraison, "en livraison");
  const d = s.disponibilite;
  if (d) {
    const heure = (h?: string) => h === undefined || /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
    if (!heure(d.de) || !heure(d.a) || (d.jours ?? []).some((j) => !Number.isInteger(j) || j < 1 || j > 7)) throw invalide("disponibilite-invalide", "Indiquez les heures sous la forme 12:00, et les jours de lundi à dimanche.");
    if (d.de && d.a && d.de >= d.a) throw invalide("disponibilite-invalide", "L'heure de fin doit venir après l'heure de début.");
  }
  if (!partiel && !s.etapes?.length) throw invalide("etapes-manquantes", "Ajoutez au moins une étape à la formule, par exemple « Plat ».");
  if (s.etapes && !s.etapes.length) throw invalide("etapes-manquantes", "Ajoutez au moins une étape à la formule, par exemple « Plat ».");
  for (const e of s.etapes ?? []) {
    const choix = e.choix ?? 1;
    if (!e.nom?.trim()) throw invalide("etape-invalide", "Donnez un nom à chaque étape, par exemple « Entrée ».");
    if (!Number.isInteger(choix) || choix < 1) throw invalide("etape-invalide", `L'étape « ${e.nom} » doit demander au moins un choix.`);
    if (!e.plats.length) throw invalide("etape-sans-plat", `L'étape « ${e.nom} » ne propose aucun plat : ajoutez-en au moins un.`);
    if (new Set(e.plats.map((p) => p.platId)).size !== e.plats.length) throw invalide("etape-invalide", `L'étape « ${e.nom} » propose deux fois le même plat.`);
    if (e.plats.length < choix) throw invalide("etape-invalide", `L'étape « ${e.nom} » demande plus de choix qu'elle ne propose de plats.`);
    for (const p of e.plats) prixOk(p.supplement, "supplément");
  }
}
