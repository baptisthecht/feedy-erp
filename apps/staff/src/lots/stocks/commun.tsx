/** Ce que les écrans des Fiches techniques, des Stocks et des Achats partagent : quantités lisibles, champs, onglets, états de page. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { BookOpenText, CloudOff, Lock, type LucideIcon, Package, Truck, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router";
import { api, type ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, ErreurChamp, Ic, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import type { Prix, Unite } from "./types";

// ---------- Quantités : l'API compte en entiers dans l'unité de base, l'écran parle en kilos, en litres et en pièces

const nombre = (v: number) => (Math.round(v * 1000) / 1000).toString().replace(".", ",");
/** « 1,5 kg », « 250 g », « 75 cl », « 12 pièces » : la même écriture que l'API (calcul.ts). */
export function ecrireQuantite(q: number, unite: Unite): string {
  if (unite === "piece") return `${q} ${Math.abs(q) > 1 ? "pièces" : "pièce"}`;
  if (unite === "g") return Math.abs(q) >= 1000 ? `${nombre(q / 1000)} kg` : `${q} g`;
  return Math.abs(q) >= 1000 ? `${nombre(q / 1000)} l` : Math.abs(q) >= 10 && q % 10 === 0 ? `${q / 10} cl` : `${q} ml`;
}
/** Une quantité avec son signe : « + 2 kg », « − 250 g ». */
export const ecrireEcart = (q: number, unite: Unite) => `${q < 0 ? "−" : "+"} ${ecrireQuantite(Math.abs(q), unite)}`;
/** Un montant avec son signe : « + 4,20 € », « − 12,00 € ». */
export const ecrireMontantSigne = (c: number) => `${c < 0 ? "−" : "+"} ${ecrireMontant(Math.abs(c))}`;

/** Les mesures dans lesquelles on saisit une quantité : [nom, ce qu'elle vaut dans l'unité de base]. */
export const MESURES: Record<Unite, [string, number][]> = { g: [["g", 1], ["kg", 1000]], ml: [["ml", 1], ["cl", 10], ["l", 1000]], piece: [["pièces", 1]] };
export const NOM_UNITE: Record<Unite, string> = { g: "grammes", ml: "millilitres", piece: "pièces" };
/** La mesure à laquelle on ramène un prix : le kilo, le litre, la pièce. */
export const MESURE_PRIX: Record<Unite, { nom: string; base: number }> = { g: { nom: "le kilo", base: 1000 }, ml: { nom: "le litre", base: 1000 }, piece: { nom: "la pièce", base: 1 } };

/** Ce que la personne tape : un nombre et sa mesure (ce qu'elle vaut dans l'unité de base). */
export interface SaisieQ { texte: string; mesure: number }
export function saisieDepuis(q: number | null, unite: Unite | null, parDefaut?: number): SaisieQ {
  const mesures = unite ? MESURES[unite] : [];
  if (q === null || !unite) return { texte: "", mesure: parDefaut ?? mesures[0]?.[1] ?? 1 };
  // la plus grande mesure qui garde un nombre simple : 1500 g s'écrit « 1,5 kg », 250 g reste « 250 g »
  const mesure = [...mesures].reverse().find(([, f]) => Math.abs(q) >= f && (f === 1 || unite !== "ml" || f !== 10 || q % 10 === 0))?.[1] ?? 1;
  return { texte: nombre(q / mesure), mesure };
}
/** La quantité dans l'unité de base. null : rien n'est saisi. « erreur » : ce n'est pas une quantité entière dans l'unité de base. */
export function lireQuantite(s: SaisieQ): number | null | "erreur" {
  const t = s.texte.trim().replace(/\s/g, "").replace(",", ".");
  if (!t) return null;
  if (!/^\d+(\.\d+)?$/.test(t)) return "erreur";
  const v = Number(t) * s.mesure;
  return Math.abs(v - Math.round(v)) < 1e-6 ? Math.round(v) : "erreur";
}
export const ERREUR_QUANTITE = "Écrivez la quantité en chiffres, par exemple 150 ou 1,5.";

/** Le coût d'une quantité à un prix donné, arrondi au centime (comme calcul.ts). */
export const coutDe = (quantite: number, prix: Prix) => Math.round((quantite * prix.centimes) / prix.pour);
/** « 12,00 € le kilo » : un prix d'achat ramené au kilo, au litre ou à la pièce. */
export const ecrirePrix = (prix: Prix, unite: Unite) => `${ecrireMontant(coutDe(MESURE_PRIX[unite].base, prix))} ${MESURE_PRIX[unite].nom}`;
/** Un taux en millièmes : 712 devient « 71,2 % ». */
export const ecrireTaux = (milliemes: number) => `${(milliemes / 10).toString().replace(".", ",")} %`;
/** « 1950 » devient « 19,50 », sans le signe de la monnaie : c'est ce que la personne tape. */
export const montantSaisi = (centimes: number | null) => (centimes === null ? "" : ecrireMontant(centimes, "").trim());
/** Le montant en centimes. null : rien n'est saisi. « erreur » : ce n'est pas un montant. */
export function lireMontantSaisi(texte: string): number | null | "erreur" {
  if (!texte.trim()) return null;
  try { const v = lireMontant(texte); return v < 0 ? "erreur" : v; } catch { return "erreur"; }
}
export const ERREUR_MONTANT = "Écrivez le montant en chiffres, par exemple 12,50.";
/** Un nombre entier positif saisi au clavier. null : vide. « erreur » : pas un entier. */
export function lireEntier(texte: string): number | null | "erreur" {
  const t = texte.trim();
  if (!t) return null;
  return /^\d+$/.test(t) ? Number(t) : "erreur";
}

export const JOURS: [number, string, string][] = [[1, "Lun", "lundi"], [2, "Mar", "mardi"], [3, "Mer", "mercredi"], [4, "Jeu", "jeudi"], [5, "Ven", "vendredi"], [6, "Sam", "samedi"], [7, "Dim", "dimanche"]];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 2026-11-14 » devient « 14 novembre 2026 ». */
export function ecrireJour(iso: string): string {
  const [a, m, j] = iso.slice(0, 10).split("-").map(Number);
  return a && m && j ? `${j === 1 ? "1er" : j} ${MOIS[m - 1]} ${a}` : iso;
}

// ---------- Champs

/** Une quantité à saisir : le nombre, puis sa mesure (g ou kg, ml, cl ou l). Le libellé peut n'être lu que par les lecteurs d'écran. */
export function ChampQuantite({ id, libelle, unite, valeur, onChange, erreur, aide, cache, disabled, onBlur, placeholder }: {
  id: string; libelle: string; unite: Unite; valeur: SaisieQ; onChange: (v: SaisieQ) => void; erreur?: string; aide?: string; cache?: boolean; disabled?: boolean; onBlur?: () => void; placeholder?: string;
}) {
  const mesures = MESURES[unite];
  const decrit = [erreur && `${id}-e`, aide && `${id}-a`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="fd-field">
      <label htmlFor={id} className={cache ? "fd-sr" : undefined}>{libelle}</label>
      <div className="sk-quantite">
        <input className="fd-input" id={id} inputMode="decimal" autoComplete="off" value={valeur.texte} disabled={disabled} placeholder={placeholder}
          onChange={(e) => onChange({ ...valeur, texte: e.target.value })} onBlur={onBlur} aria-invalid={erreur ? true : undefined} aria-describedby={decrit} />
        {mesures.length > 1 ? (
          <select className="fd-input" aria-label={`Mesure : ${libelle}`} value={valeur.mesure} disabled={disabled} onChange={(e) => onChange({ ...valeur, mesure: Number(e.target.value) })} onBlur={onBlur}>
            {mesures.map(([nom, f]) => <option key={nom} value={f}>{nom}</option>)}
          </select>
        ) : <span className="sk-mesure">{mesures[0]![0]}</span>}
      </div>
      <ErreurChamp id={`${id}-e`}>{erreur}</ErreurChamp>
      {aide && <small id={`${id}-a`}>{aide}</small>}
    </div>
  );
}

/** Une liste à choix avec son libellé (élément natif <select>). */
export function Selection({ id, libelle, valeur, onChange, children, erreur, aide, cache, disabled }: {
  id: string; libelle: string; valeur: string; onChange: (v: string) => void; children: ReactNode; erreur?: string; aide?: string; cache?: boolean; disabled?: boolean;
}) {
  return (
    <div className="fd-field">
      <label htmlFor={id} className={cache ? "fd-sr" : undefined}>{libelle}</label>
      <select className="fd-input" id={id} value={valeur} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-invalid={erreur ? true : undefined} aria-describedby={erreur ? `${id}-e` : aide ? `${id}-a` : undefined}>{children}</select>
      <ErreurChamp id={`${id}-e`}>{erreur}</ErreurChamp>
      {aide && <small id={`${id}-a`}>{aide}</small>}
    </div>
  );
}

/** Le refus de l'API, en bas d'une fenêtre. */
export function Refus({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{children}</span>;
}

// ---------- Onglets d'une app : chaque onglet est une page

export function Onglets({ nom, liste, courant }: { nom: string; liste: [string, string][]; courant: string }) {
  const aller = useNavigate();
  return (
    <div className="fd-tabs st-onglets" role="tablist" aria-label={nom}>
      {liste.map(([chemin, mot]) => (
        <button type="button" className="fd-tabs-item" role="tab" key={chemin} aria-selected={chemin === courant} onClick={() => aller(chemin)}>{mot}</button>
      ))}
    </div>
  );
}
export const ONGLETS_FICHES: [string, string][] = [["/fiches", "Plats"], ["/fiches/ingredients", "Ingrédients"]];
export const ONGLETS_STOCKS: [string, string][] = [["/stocks", "État du stock"], ["/stocks/inventaire", "Inventaire"], ["/stocks/mouvements", "Mouvements"], ["/stocks/lieux", "Lieux de stockage"]];
export const ONGLETS_ACHATS: [string, string][] = [["/achats", "Commandes"], ["/achats/a-commander", "À commander"], ["/achats/fournisseurs", "Fournisseurs"]];

/** Des filtres dans une page (fd-pills) : un seul choisi à la fois. */
export function Filtres<T extends string>({ nom, liste, courant, onChange }: { nom: string; liste: [T, string][]; courant: T; onChange: (v: T) => void }) {
  return (
    <div className="fd-pills st-bloc" role="group" aria-label={nom}>
      {liste.map(([cle, mot]) => <button type="button" className="fd-pill st-cible" key={cle} aria-pressed={cle === courant} onClick={() => onChange(cle)}>{mot}</button>)}
    </div>
  );
}

// ---------- États de page

/** Les trois apps du lot : de quoi proposer de les activer quand l'API répond « app-coupee ». */
const APPS: Record<string, { nom: string; titre: string; fait: string; texte: string; icone: LucideIcon; pastel: number }> = {
  "fiches-techniques": { nom: "les Fiches techniques", titre: "Les Fiches techniques ne sont pas encore activées", fait: "Les Fiches techniques sont activées. Commencez par régler vos ingrédients.", icone: BookOpenText, pastel: 3,
    texte: "Les Fiches techniques donnent la recette de chaque plat, son coût et sa marge. Activez-les pour commencer." },
  stocks: { nom: "les Stocks", titre: "Les Stocks ne sont pas encore activés", fait: "Les Stocks sont activés. Choisissez les ingrédients à suivre.", icone: Package, pastel: 5,
    texte: "Les Stocks baissent à chaque vente, préviennent quand un ingrédient est bas et se recalent à l’inventaire. Ils ont besoin des Fiches techniques, activées en même temps." },
  achats: { nom: "les Achats", titre: "Les Achats ne sont pas encore activés", fait: "Les Achats sont activés. Ajoutez votre premier fournisseur.", icone: Truck, pastel: 7,
    texte: "Les Achats réunissent vos fournisseurs, vos commandes et vos livraisons. Ils ont besoin des Stocks et des Fiches techniques, activés en même temps." },
};

/** Le chargement a échoué : app pas activée (on propose de l'activer), rôle sans le droit, ou panne. */
export function Echec({ erreur, recharger }: { erreur: ErreurApi; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const cle = typeof erreur.detail?.app === "string" ? erreur.detail.app : "";
  const app = APPS[cle];
  if (erreur.code === "app-coupee" && app) {
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try {
        await api("POST", `${base}/apps/${cle}`, { avecCeQuIlFaut: true });
        await recharger();
        dire(app.fait);
      } catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={app.icone} pastel={app.pastel} titre={app.titre}
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={activer}>Activer {app.nom}</Bouton>}
        apres={<Refus>{refus}</Refus>}>
        {app.texte}
      </Vide>
    );
  }
  if (erreur.statut === 403) return <Vide icone={Lock} pastel={8} titre="Votre rôle n’ouvre pas cet écran">{erreur.message}</Vide>;
  return (
    <Vide icone={CloudOff} pastel={6} titre="La page ne s’est pas chargée"
      actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={async () => { setOccupe(true); await recharger(); setOccupe(false); }}>Réessayer</Bouton>}>
      {erreur.message}
    </Vide>
  );
}
