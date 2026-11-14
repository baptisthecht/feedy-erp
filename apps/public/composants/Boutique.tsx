"use client";
/**
 * La page de commande en ligne d'un restaurant (/c/<lien>) : sa carte, ce qu'il propose, les créneaux, et le panier.
 * Il n'y a pas de panier côté serveur : il est gardé sur le téléphone, et la commande part en une fois.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { appelApi, ecrireLocal, lireLocal, useSuivi } from "@/lib/client";
import { type FormuleResolue, resoudre } from "@/lib/formules";
import { heureFr, jourFr, montant as ecrire } from "@/lib/texte";
import type { BoutiqueVue, CreneauEnLigne, FormuleVue, FormulePanier, LignePanier, Mode, OptionVue, PlatVu } from "@/lib/types";
import { Ecran } from "./communs";

export const clePanier = (lien: string) => `feedy.panier.${lien}`;
/** La dernière commande passée depuis ce téléphone chez ce restaurant, pour la retrouver. */
export const cleCommande = (lien: string) => `feedy.enligne.${lien}`;
/** Le restaurant d'une commande suivie, pour vider son panier une fois payée. */
export const cleSuiviDe = (suivi: string) => `feedy.suivi.${suivi}`;
export interface CommandeGardee { suivi: string; numero: number }
interface Garde { mode?: Mode; pour?: { date: string; heure: string } | null; lignes?: LignePanier[]; formules?: FormulePanier[] }

/** Une ligne du panier, rapprochée de la carte du moment : son prix, ses choix, et si elle peut encore être commandée. */
export interface LigneResolue { cle: string; nom: string; quantite: number; options: OptionVue[]; note: string; prix: number; dispo: boolean }
interface Valeur {
  lien: string; base: string; api: string; boutique: BoutiqueVue;
  enLigne: boolean; recharger: () => Promise<void>;
  mode: Mode; changerMode: (m: Mode) => void;
  /** Le créneau choisi ; vide pour « dès que possible ». */
  pour: CreneauEnLigne | null; changerPour: (c: { date: string; heure: string } | null) => void;
  /** Le premier créneau encore libre : c'est lui que prend une commande « dès que possible ». */
  premier: CreneauEnLigne | null;
  /** Faux tant que le panier n'a pas été relu sur le téléphone. */
  pret: boolean;
  panier: LignePanier[]; lignes: LigneResolue[];
  /** Les formules du panier : leur prix suit le mode choisi, comme celui des plats. */
  formulesPanier: FormulePanier[]; formulesResolues: FormuleResolue[];
  /** Les plats et les formules du panier ; une formule compte pour un. */
  articles: number; total: number;
  ajouter: (l: Omit<LignePanier, "cle">) => void; retirer: (cle: string) => void; vider: () => void;
  ajouterFormule: (f: Omit<FormulePanier, "cle">) => void; retirerFormule: (cle: string) => void;
  /** Le prix d'une formule selon la façon de commander. */
  prixFormule: (f: FormuleVue) => number;
  prix: (centimes: number) => string;
  /** Le prix d'un plat selon la façon de commander : à emporter ou en livraison (règle A12-R2). */
  prixDe: (p: PlatVu) => number;
  /** « à 19 h 45 », ou « samedi 14 novembre à 12 h 00 » quand ce n'est pas pour le service en cours. */
  ecrireCreneau: (c: { date: string; heure: string }) => string;
}
const Contexte = createContext<Valeur | null>(null);
export function useBoutique(): Valeur {
  const v = useContext(Contexte);
  if (!v) throw new Error("useBoutique s'utilise sous /c/<lien>.");
  return v;
}

export function Boutique({ lien, initiale, children }: { lien: string; initiale: BoutiqueVue; children: ReactNode }) {
  const [boutique, setBoutique] = useState(initiale);
  const [garde, setGarde] = useState<Garde>({});
  const [pret, setPret] = useState(false);
  const api = `/c/${encodeURIComponent(lien)}`;

  useEffect(() => { setGarde(lireLocal<Garde>(clePanier(lien)) ?? {}); setPret(true); }, [lien]);
  const garder = useCallback((f: (g: Garde) => Garde) => setGarde((g) => { const n = f(g); ecrireLocal(clePanier(lien), n); return n; }), [lien]);

  const recharger = useCallback(async () => { try { setBoutique(await appelApi<BoutiqueVue>("GET", api)); } catch { /* le bandeau « connexion coupée » le dit déjà */ } }, [api]);
  // « carte » : un plat a changé ; « ouverture » : le restaurant a mis les commandes en pause ou changé ses réglages. Dans les deux cas, on relit la page.
  const enLigne = useSuivi(`${api}/flux`, () => void recharger(), { toutesLes: 60000 });

  const c = boutique.commande;
  const mode: Mode = garde.mode === "livraison" && c.livraison ? "livraison" : garde.mode === "retrait" && c.retrait ? "retrait" : c.retrait || !c.livraison ? "retrait" : "livraison";
  const creneaux = boutique.creneaux[mode] ?? [];
  const premier = creneaux.find((x) => !x.complet) ?? null;
  // un créneau choisi qui n'est plus proposé, ou devenu complet, revient à « dès que possible »
  const pour = (garde.pour && creneaux.find((x) => x.date === garde.pour!.date && x.heure === garde.pour!.heure && !x.complet)) || null;

  const panier = useMemo(() => garde.lignes ?? [], [garde.lignes]);
  const prixDe = useCallback((p: PlatVu) => (mode === "livraison" ? p.prix.livraison : p.prix.emporter), [mode]);
  const lignes = useMemo<LigneResolue[]>(() => panier.map((l) => {
    const plat = boutique.plats.find((p) => p.id === l.platId);
    const toutes = plat?.groupes.flatMap((g) => g.options) ?? [], options = l.options.map((id) => toutes.find((o) => o.id === id)).filter((o): o is OptionVue => !!o);
    const dispo = !!plat && plat.commandable && options.length === l.options.length;
    return { cle: l.cle, nom: plat?.nom ?? l.nom, quantite: l.quantite, options, note: l.note, prix: plat ? (prixDe(plat) + options.reduce((a, o) => a + o.supplement, 0)) * l.quantite : 0, dispo };
  }), [panier, boutique.plats, prixDe]);
  const prixFormule = useCallback((f: FormuleVue) => (mode === "livraison" ? f.prix.livraison : f.prix.emporter), [mode]);
  const formulesPanier = useMemo(() => garde.formules ?? [], [garde.formules]);
  const formulesResolues = useMemo(() => formulesPanier.map((f) => resoudre(f, boutique.formules ?? [], prixFormule)), [formulesPanier, boutique.formules, prixFormule]);
  const articles = lignes.reduce((a, l) => a + l.quantite, 0) + formulesResolues.reduce((a, f) => a + f.quantite, 0);
  const total = lignes.filter((l) => l.dispo).reduce((a, l) => a + l.prix, 0) + formulesResolues.filter((f) => f.dispo).reduce((a, f) => a + f.prix, 0);

  const ajouter = useCallback((l: Omit<LignePanier, "cle">) => garder((g) => {
    const avant = g.lignes ?? [], pareil = (x: LignePanier) => x.platId === l.platId && x.note === l.note && x.options.length === l.options.length && x.options.every((o) => l.options.includes(o));
    // le même plat avec les mêmes choix : une seule ligne, en plus grand nombre
    const lignes = avant.some(pareil) ? avant.map((x) => (pareil(x) ? { ...x, quantite: Math.min(99, x.quantite + l.quantite) } : x)) : [...avant, { ...l, cle: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }];
    return { ...g, lignes };
  }), [garder]);
  const retirer = useCallback((cle: string) => garder((g) => ({ ...g, lignes: (g.lignes ?? []).filter((x) => x.cle !== cle) })), [garder]);
  const vider = useCallback(() => garder((g) => ({ ...g, lignes: [], formules: [] })), [garder]);
  const ajouterFormule = useCallback((f: Omit<FormulePanier, "cle">) => garder((g) => {
    const avant = g.formules ?? [], signe = (x: Omit<FormulePanier, "cle" | "quantite">) => JSON.stringify([x.formuleId, [...x.choix].map((c) => [c.etapeId, c.platId, [...c.options].sort()]).sort()]);
    // la même formule avec les mêmes choix : une seule ligne, en plus grand nombre
    const pareille = (x: FormulePanier) => signe(x) === signe(f);
    const formules = avant.some(pareille) ? avant.map((x) => (pareille(x) ? { ...x, quantite: Math.min(20, x.quantite + f.quantite) } : x)) : [...avant, { ...f, cle: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` }];
    return { ...g, formules };
  }), [garder]);
  const retirerFormule = useCallback((cle: string) => garder((g) => ({ ...g, formules: (g.formules ?? []).filter((x) => x.cle !== cle) })), [garder]);
  const changerMode = useCallback((m: Mode) => garder((g) => ({ ...g, mode: m, pour: null })), [garder]);
  const changerPour = useCallback((p: { date: string; heure: string } | null) => garder((g) => ({ ...g, pour: p })), [garder]);

  const monnaie = boutique.restaurant.monnaie, ouvert = boutique.restaurant.ouverture?.ouvert === true, premierJour = creneaux[0]?.date;
  const prix = useCallback((x: number) => ecrire(x, monnaie), [monnaie]);
  const ecrireCreneau = useCallback((x: { date: string; heure: string }) => (ouvert && x.date === premierJour ? `à ${heureFr(x.heure)}` : `${jourFr(x.date)} à ${heureFr(x.heure)}`), [ouvert, premierJour]);

  const valeur = useMemo<Valeur>(() => ({ lien, base: `/c/${encodeURIComponent(lien)}`, api, boutique, enLigne, recharger, mode, changerMode, pour, changerPour, premier, pret, panier, lignes, formulesPanier, formulesResolues, articles, total, ajouter, retirer, vider, ajouterFormule, retirerFormule, prixFormule, prix, prixDe, ecrireCreneau }),
    [lien, api, boutique, enLigne, recharger, mode, changerMode, pour, changerPour, premier, pret, panier, lignes, formulesPanier, formulesResolues, articles, total, ajouter, retirer, vider, ajouterFormule, retirerFormule, prixFormule, prix, prixDe, ecrireCreneau]);
  return <Contexte.Provider value={valeur}><Ecran teinte={boutique.restaurant.teinte}>{children}</Ecran></Contexte.Provider>;
}
