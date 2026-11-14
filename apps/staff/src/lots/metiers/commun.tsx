/** Ce que les écrans de ce lot partagent : mots, dates, états de page (chargement, vide, refus, app pas activée), onglets. */
import { Check, CloudOff, Copy, Lock, Power, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Route, Routes } from "react-router";
import { api, type ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useDire } from "../../outils";
import { Plein } from "../../salle/commun";
import { useEtablissement } from "../../session";

/** Un écran plein cadre (sans menu) : le cadre commun attend une route fille. */
export function DansPlein({ children }: { children: ReactNode }) {
  return <Routes><Route element={<Plein />}><Route path="*" element={children} /></Route></Routes>;
}

export const NBSP = " ";
export const pluriel = (n: number, un: string, plusieurs: string) => `${n.toLocaleString("fr-FR")}${NBSP}${n > 1 ? plusieurs : un}`;
export const enSaisie = (centimes: number) => (centimes / 100).toFixed(2).replace(".", ",");

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 14 novembre 2026 » pour « 2026-11-14 ». */
export function ecrireDate(date: string): string {
  const j = Number(date.slice(8));
  return `${j === 1 ? "1er" : j} ${MOIS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}
export const aujourdhui = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
export const ajouterJours = (date: string, n: number) => new Date(new Date(`${date}T12:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export function heureDe(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(":", `${NBSP}h${NBSP}`);
}
export const REPAS: Record<string, string> = { "petit-dejeuner": "Petit-déjeuner", dejeuner: "Déjeuner", diner: "Dîner" };
export const FORMULES: [string, string][] = [["chambre-seule", "Chambre seule"], ["petit-dejeuner", "Petit-déjeuner compris"], ["demi-pension", "Demi-pension"], ["pension-complete", "Pension complète"]];
export const nomFormule = (f: string) => FORMULES.find(([k]) => k === f)?.[1] ?? f;

const APPS: Record<string, { nom: string; titre: string; fait: string; texte: string; besoin: string }> = {
  livraison: { nom: "la Livraison", titre: "La Livraison n’est pas encore activée", fait: "La Livraison est activée.", besoin: "la Livraison", texte: "La Livraison confie les commandes en livraison à vos livreurs et suit chaque course. Activez-la pour commencer." },
  borne: { nom: "la Borne de commande", titre: "La Borne de commande n’est pas encore activée", fait: "La Borne de commande est activée.", besoin: "la Borne de commande", texte: "La Borne de commande laisse vos clients commander et payer debout. Activez-la pour ajouter vos bornes." },
  hotels: { nom: "les Hôtels", titre: "Les Hôtels ne sont pas encore activés", fait: "Les Hôtels sont activés.", besoin: "les Hôtels", texte: "Les Hôtels gèrent les chambres, les séjours et les additions portées sur une chambre. Activez-les pour commencer." },
  site: { nom: "le Site du restaurant", titre: "Le Site du restaurant n’est pas encore activé", fait: "Le Site du restaurant est activé.", besoin: "le Site du restaurant", texte: "Le Site du restaurant publie votre présentation, vos horaires et votre carte. Activez-le pour commencer." },
};

/** Le chargement a échoué : pas de droit, app pas activée (on propose de l'activer), ou panne. */
export function Echec({ erreur, recharger, quoi, app }: { erreur: ErreurApi; recharger: () => Promise<void>; quoi: string; app: keyof typeof APPS }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  if (erreur.statut === 403) return (
    <Vide icone={Lock} pastel={8} titre={`Votre rôle ne permet pas de voir ${quoi}`}>
      Si vous en avez besoin, demandez au gérant de vous donner ce droit : il se règle dans Réglages, puis Équipe et droits.
    </Vide>
  );
  const cle = typeof erreur.detail?.app === "string" && APPS[erreur.detail.app] ? erreur.detail.app : app;
  const a = APPS[cle]!;
  if (erreur.code === "app-coupee") {
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try { await api("POST", `${base}/apps/${cle}`, { avecCeQuIlFaut: true }); await recharger(); dire(a.fait); }
      catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={Power} pastel={2} titre={a.titre}
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => void activer()}>Activer {a.nom}</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        {a.texte}
      </Vide>
    );
  }
  return (
    <Vide icone={CloudOff} pastel={6} titre="La page ne s’est pas chargée"
      actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={async () => { setOccupe(true); await recharger(); setOccupe(false); }}>Réessayer</Bouton>}>
      {erreur.message}
    </Vide>
  );
}

export function Attente({ quoi, lignes = 4 }: { quoi: string; lignes?: number }) {
  return (
    <div className="st-bloc" role="status" aria-label={`Chargement ${quoi}`}>
      {Array.from({ length: lignes }, (_, n) => (
        <div className="fd-row" key={n} aria-hidden="true">
          <span className="fd-row-main st-col mt-attente"><span className="fd-skeleton fd-skeleton--text mt-w40" /><span className="fd-skeleton fd-skeleton--text mt-w60" /></span>
          <span className="fd-skeleton fd-skeleton--text mt-w10" />
        </div>
      ))}
    </div>
  );
}

export function Refus({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{children}</span>;
}

/** Les onglets d'un écran. */
export function Onglets<T extends string>({ liste, valeur, onChange, nom }: { liste: readonly (readonly [T, string])[]; valeur: T; onChange: (v: T) => void; nom: string }) {
  return (
    <div className="fd-tabs st-onglets" role="tablist" aria-label={nom}>
      {liste.map(([k, n]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={valeur === k} onClick={() => onChange(k)}>{n}</button>)}
    </div>
  );
}

/** Copie une adresse dans le presse-papiers et le dit. */
export function Copier({ texte, libelle }: { texte: string; libelle: string }) {
  const dire = useDire();
  const [fait, setFait] = useState(false);
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); setFait(true); dire("L’adresse est copiée."); setTimeout(() => setFait(false), 2500); }
    catch { dire("L’adresse n’a pas pu être copiée. Sélectionnez-la et copiez-la à la main.", { alerte: true }); }
  };
  return <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => void copier()}><Ic i={fait ? Check : Copy} />{libelle}</Bouton>;
}

export function PasDroit({ children }: { children: ReactNode }) {
  return <p className="fd-caption st-note">{children}</p>;
}
