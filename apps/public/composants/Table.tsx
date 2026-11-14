"use client";
/**
 * La table du client : la carte, l'état de la table (panier commun, commande, addition), le temps réel,
 * le prénom gardé sur le téléphone. Tous les écrans de /t/<jeton> lisent ici, pour que rien ne se recharge entre deux écrans.
 */
import { CircleCheck } from "lucide-react";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { montant as ecrire, NB, TEMOIN_LANGUE } from "@/lib/texte";
import { type CarteVue, type ChoixEnvoye, type ChoixPaiement, type EtatTable, type Recu, Refus } from "@/lib/types";
import { Fenetre } from "./briques";

const CLE_PRENOM = "feedy.prenom", CLE_DEMANDE = "feedy.prenom.demande";
const COUPEE = `La connexion est coupée. Vérifiez votre réseau, puis réessayez.`;

interface Saisie { platId: string; quantite?: number; options?: string[]; note?: string }
interface SaisieFormule { formuleId: string; quantite?: number; choix: ChoixEnvoye[]; note?: string }
interface Valeur {
  jeton: string;
  /** Le début des adresses de cette table : « /t/<jeton> ». */
  base: string;
  carte: CarteVue;
  etat: EtatTable;
  /** Faux quand le flux temps réel est tombé : l'écran le dit, et se reconnecte tout seul. */
  enLigne: boolean;
  /** L'heure du dernier chargement réussi de la carte. */
  carteLe: Date | null;
  recharger: () => Promise<void>;
  rechargerEtat: () => Promise<EtatTable | null>;
  appel: <T = void>(methode: "GET" | "POST" | "DELETE", chemin: string, corps?: unknown) => Promise<T>;
  /** Ajoute un plat au panier de la table. Demande le prénom la première fois. Renvoie faux si c'est refusé. */
  ajouter: (s: Saisie) => Promise<boolean>;
  /** Ajoute une formule (un plat par étape) au panier de la table. Même prénom demandé, même refus. */
  ajouterFormule: (s: SaisieFormule) => Promise<boolean>;
  /** La langue choisie pour la carte ; vide tant que le client garde celle du restaurant. */
  langue: string;
  changerLangue: (l: string) => Promise<void>;
  prenom: string;
  changerPrenom: (p: string) => void;
  /** Affiche un court message en bas de l'écran. */
  dire: (message: string) => void;
  prix: (centimes: number) => string;
  choix: ChoixPaiement | null;
  choisir: (c: ChoixPaiement | null) => void;
  recu: Recu | null;
  garderRecu: (r: Recu | null) => void;
}
const Contexte = createContext<Valeur | null>(null);
export function useTable(): Valeur {
  const v = useContext(Contexte);
  if (!v) throw new Error("useTable s'utilise sous /t/<jeton>.");
  return v;
}

const lireLocal = (cle: string) => { try { return localStorage.getItem(cle) ?? ""; } catch { return ""; } };
const ecrireLocal = (cle: string, v: string) => { try { localStorage.setItem(cle, v); } catch { /* stockage refusé : le prénom ne sera pas gardé */ } };

export function Table({ jeton, langueInitiale, carteInitiale, etatInitial, children }: { jeton: string; langueInitiale: string; carteInitiale: CarteVue; etatInitial: EtatTable; children: ReactNode }) {
  const [carte, setCarte] = useState(carteInitiale);
  const [etat, setEtat] = useState(etatInitial);
  const [enLigne, setEnLigne] = useState(true);
  const [carteLe, setCarteLe] = useState<Date | null>(null);
  const [prenom, setPrenom] = useState("");
  const [langue, setLangue] = useState(langueInitiale);
  const langueEnCours = useRef(langueInitiale);
  const [message, setMessage] = useState<{ texte: string; n: number } | null>(null);
  const [choix, choisir] = useState<ChoixPaiement | null>(null);
  const [recu, garderRecu] = useState<Recu | null>(null);
  const [demande, setDemande] = useState(false);
  const [saisiePrenom, setSaisiePrenom] = useState("");
  const reponse = useRef<((p: string) => void) | null>(null);
  const api = `/api/t/${encodeURIComponent(jeton)}`;

  const appel = useCallback(async <T,>(methode: "GET" | "POST" | "DELETE", chemin: string, corps?: unknown): Promise<T> => {
    let r: Response;
    try {
      r = await fetch(`${api}${chemin}`, { method: methode, cache: "no-store", headers: corps === undefined ? undefined : { "Content-Type": "application/json" }, body: corps === undefined ? undefined : JSON.stringify(corps) });
    } catch {
      throw new Refus(0, "connexion", COUPEE);
    }
    if (r.status === 204) return undefined as T;
    const texte = await r.text();
    let json: unknown;
    try { json = texte ? JSON.parse(texte) : undefined; } catch { json = undefined; }
    if (!r.ok) {
      const e = json as { code?: string; message?: string; detail?: Record<string, unknown> } | undefined;
      // derrière la réécriture, une API arrêtée répond 500 sans message : c'est une coupure, pas un refus
      if (!e?.message) throw new Refus(r.status, "connexion", `Le service ne répond pas pour l'instant. Réessayez dans un instant.`);
      throw new Refus(r.status, e.code ?? "refus", e.message, e.detail);
    }
    return json as T;
  }, [api]);

  const rechargerCarte = useCallback(async () => {
    try { const l = langueEnCours.current; setCarte(await appel<CarteVue>("GET", l ? `?langue=${l}` : "")); setCarteLe(new Date()); } catch { /* le bandeau « connexion coupée » le dit déjà */ }
  }, [appel]);
  const rechargerEtat = useCallback(async () => {
    try { const e = await appel<EtatTable>("GET", "/etat"); setEtat(e); return e; } catch { return null; }
  }, [appel]);
  const recharger = useCallback(async () => { await Promise.all([rechargerCarte(), rechargerEtat()]); }, [rechargerCarte, rechargerEtat]);

  /** Change la langue de la carte. Le choix est gardé un an sur ce téléphone. */
  const changerLangue = useCallback(async (l: string) => {
    langueEnCours.current = l; setLangue(l);
    document.cookie = `${TEMOIN_LANGUE}=${l}; path=/; max-age=${l ? 31536000 : 0}; samesite=lax`;
    await rechargerCarte();
  }, [rechargerCarte]);

  // Ce que le téléphone garde : le prénom
  useEffect(() => { setPrenom(lireLocal(CLE_PRENOM)); setCarteLe(new Date()); }, []);
  const changerPrenom = useCallback((p: string) => { const propre = p.trim().slice(0, 40); setPrenom(propre); ecrireLocal(CLE_PRENOM, propre); ecrireLocal(CLE_DEMANDE, "1"); }, []);

  // Temps réel : le flux dit seulement « la carte a changé » ou « votre table a changé » ; on recharge ce qui a changé.
  useEffect(() => {
    let source: EventSource | null = null, fini = false, essai = 0, dejaConnecte = false;
    let minuteur: ReturnType<typeof setTimeout> | undefined, alerte: ReturnType<typeof setTimeout> | undefined;
    const ouvrir = () => {
      if (fini) return;
      source = new EventSource(`${api}/flux`);
      source.onmessage = (e) => {
        let type = "";
        try { type = (JSON.parse(e.data) as { type?: string }).type ?? ""; } catch { return; }
        if (type === "connecte") {
          essai = 0; clearTimeout(alerte); alerte = undefined; setEnLigne(true);
          // après une coupure, on a pu manquer des messages : on recharge tout
          if (dejaConnecte) void recharger();
          dejaConnecte = true;
        } else if (type === "carte") void rechargerCarte();
        else if (type === "table") void rechargerEtat();
      };
      source.onerror = () => {
        // une coupure de moins de trois secondes ne mérite pas un bandeau : on ne le montre que si elle dure
        alerte ??= setTimeout(() => setEnLigne(false), 3000);
        source?.close();
        // on réessaie tout seul, de moins en moins souvent (1 s, 2 s, 4 s… 15 s au plus)
        minuteur = setTimeout(ouvrir, Math.min(15000, 1000 * 2 ** essai++));
      };
    };
    ouvrir();
    const retour = () => { if (document.visibilityState === "visible") void recharger(); };
    const reseau = () => { clearTimeout(minuteur); source?.close(); essai = 0; ouvrir(); };
    const coupe = () => setEnLigne(false);
    document.addEventListener("visibilitychange", retour);
    window.addEventListener("online", reseau);
    window.addEventListener("offline", coupe);
    return () => { fini = true; clearTimeout(minuteur); clearTimeout(alerte); source?.close(); document.removeEventListener("visibilitychange", retour); window.removeEventListener("online", reseau); window.removeEventListener("offline", coupe); };
  }, [api, recharger, rechargerCarte, rechargerEtat]);

  // Filet : l'avancée d'un plat en cuisine n'arrive pas toujours par le flux, alors on relit la table de temps en temps.
  useEffect(() => {
    if (!etat.ouverte) return;
    const t = setInterval(() => { if (document.visibilityState === "visible") void rechargerEtat(); }, 20000);
    return () => clearInterval(t);
  }, [etat.ouverte, rechargerEtat]);

  const dire = useCallback((texte: string) => setMessage((m) => ({ texte, n: (m?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 4500);
    return () => clearTimeout(t);
  }, [message]);

  const poster = useCallback(async (chemin: string, s: object) => {
    let qui = lireLocal(CLE_PRENOM);
    if (!qui && !lireLocal(CLE_DEMANDE)) {
      // la première fois, on propose de dire son prénom : il sert à savoir qui a commandé quoi, et à payer ses plats
      setSaisiePrenom(""); setDemande(true);
      qui = await new Promise<string>((ok) => { reponse.current = ok; });
      changerPrenom(qui);
    }
    try {
      await appel("POST", chemin, { ...s, ...(qui && { convive: qui }) });
      await rechargerEtat();
      return true;
    } catch (e) {
      dire(e instanceof Error ? e.message : COUPEE);
      void recharger();
      return false;
    }
  }, [appel, changerPrenom, dire, recharger, rechargerEtat]);
  const ajouter = useCallback((s: Saisie) => poster("/panier", s), [poster]);
  const ajouterFormule = useCallback((s: SaisieFormule) => poster("/panier/formules", s), [poster]);
  const repondre = (p: string) => { setDemande(false); reponse.current?.(p.trim().slice(0, 40)); reponse.current = null; };

  const prix = useCallback((c: number) => ecrire(c, carte.restaurant.monnaie), [carte.restaurant.monnaie]);
  const valeur = useMemo<Valeur>(() => ({ jeton, base: `/t/${encodeURIComponent(jeton)}`, carte, etat, enLigne, carteLe, recharger, rechargerEtat, appel, ajouter, ajouterFormule, langue, changerLangue, prenom, changerPrenom, dire, prix, choix, choisir, recu, garderRecu }),
    [jeton, carte, etat, enLigne, carteLe, recharger, rechargerEtat, appel, ajouter, ajouterFormule, langue, changerLangue, prenom, changerPrenom, dire, prix, choix, recu]);

  return (
    <Contexte.Provider value={valeur}>
      <div className="pc-app" data-tint={carte.restaurant.teinte} data-density="comfort">
        {children}
        <div className="fd-toasts pc-toasts" aria-live="polite">
          {message && <span className="fd-toast" role="status" key={message.n}><CircleCheck className="fd-icon" aria-hidden="true" />{message.texte}</span>}
        </div>
        <Fenetre ouverte={demande} fermer={() => repondre("")} titre={`Quel est votre prénom${NB}?`}>
          <p>Il sert à savoir qui a commandé quoi à votre table, et à payer vos plats. Vous pouvez ne rien indiquer.</p>
          <form onSubmit={(e) => { e.preventDefault(); repondre(saisiePrenom); }}>
            <div className="fd-field">
              <label htmlFor="pc-prenom-demande">Votre prénom <small>(facultatif)</small></label>
              <input className="fd-input" id="pc-prenom-demande" value={saisiePrenom} onChange={(e) => setSaisiePrenom(e.target.value)} maxLength={40} autoComplete="given-name" enterKeyHint="done" />
            </div>
            <div className="fd-dialog-actions">
              <button className="fd-btn" type="submit">Ajouter à la commande</button>
              <button className="fd-btn fd-btn--secondary" type="button" onClick={() => repondre("")}>Continuer sans prénom</button>
            </div>
          </form>
        </Fenetre>
      </div>
    </Contexte.Provider>
  );
}
