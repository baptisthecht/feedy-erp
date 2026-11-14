/** Ce que les écrans de gestion partagent : les dates, la période choisie, les états de page, l'export, les barres. */
import { ecrireMontant } from "@feedy/core";
import { ChevronLeft, ChevronRight, CloudOff, Download, Lock, type LucideIcon, Minus, Power, TrendingDown, TrendingUp, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, ErreurApi, memoire, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import type { Ecart, Periode } from "./formes";

// ---------- Les mots : espaces insécables, nombres, pluriels

export const NBSP = " ";
export const pluriel = (n: number, un: string, plusieurs: string) => `${n.toLocaleString("fr-FR")}${NBSP}${n > 1 ? plusieurs : un}`;
export const pourcent = (t: number) => `${t.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}${NBSP}%`;
export const points = (t: number) => `${t > 0 ? "+" : t < 0 ? "−" : ""}${NBSP}${Math.abs(t).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}${NBSP}${Math.abs(t) > 1 ? "points" : "point"}`.trim();
export const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const CANAUX: Record<string, string> = { table: "À table", emporter: "À emporter", livraison: "En livraison", "en-ligne": "Commande en ligne" };
export const nomCanal = (c: string) => CANAUX[c] ?? majuscule(c);
const MOYENS: Record<string, string> = { carte: "Carte bancaire", especes: "Espèces", caisse: "Caisse du restaurant", "en-ligne": "Paiement en ligne" };
export const nomMoyen = (m: string) => MOYENS[m] ?? majuscule(m);
export const nomTable = (table: string | null, numero: number | null) => (table ? `Table ${table}` : numero !== null ? `Commande n°${NBSP}${numero}` : "Table inconnue");

// ---------- Les dates, en jours du restaurant (« 2026-11-14 »)

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const utc = (date: string) => new Date(`${date}T12:00:00Z`);
export const ajouterJours = (date: string, n: number) => new Date(utc(date).getTime() + n * 86_400_000).toISOString().slice(0, 10);
/** 1 = lundi, 7 = dimanche. */
export const jourDeLaSemaine = (date: string) => utc(date).getUTCDay() || 7;
export const nombreDeJours = (p: Periode) => Math.round((utc(p.au).getTime() - utc(p.du).getTime()) / 86_400_000) + 1;
/** Le jour qu'il est au restaurant, dans son fuseau. */
export function aujourdhuiDans(fuseau: string | undefined): string {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  catch { return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
}
const numero = (date: string) => (Number(date.slice(8)) === 1 ? "1er" : String(Number(date.slice(8))));
const mois = (date: string) => MOIS[Number(date.slice(5, 7)) - 1]!;
/** « samedi 14 novembre ». */
export const ecrireJour = (date: string) => `${JOURS[jourDeLaSemaine(date) - 1]} ${numero(date)} ${mois(date)}`;
/** « sam. 14 nov. », pour une colonne étroite. */
export const ecrireJourCourt = (date: string) => `${JOURS[jourDeLaSemaine(date) - 1]!.slice(0, 3)}. ${numero(date)} ${mois(date).length > 4 ? `${mois(date).slice(0, 4)}.` : mois(date)}`;
/** « Samedi 14 novembre », ou « Du 9 au 14 novembre ». */
export function ecrirePeriode(p: Periode): string {
  if (p.du === p.au) return majuscule(ecrireJour(p.du));
  const annee = p.du.slice(0, 4) === p.au.slice(0, 4) ? "" : ` ${p.du.slice(0, 4)}`;
  const debut = p.du.slice(0, 7) === p.au.slice(0, 7) ? numero(p.du) : `${numero(p.du)} ${mois(p.du)}${annee}`;
  return `Du ${debut} au ${numero(p.au)} ${mois(p.au)}${annee ? ` ${p.au.slice(0, 4)}` : ""}`;
}
/** « Le 14 novembre à 17 h 57 », pour un instant donné par l'API. */
export function ecrireInstant(iso: string, fuseau: string | undefined): string {
  const d = new Date(iso);
  let h = "";
  try { h = new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d); } catch { h = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; }
  const jour = (() => { try { return new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).format(d); } catch { return d.toISOString().slice(0, 10); } })();
  return `Le ${numero(jour)} ${mois(jour)} à ${ecrireHeure(h)}`;
}
/** « 17:57 » devient « 17 h 57 ». */
export const ecrireHeure = (hhmm: string) => `${Number(hhmm.slice(0, 2))}${NBSP}h${NBSP}${hhmm.slice(3, 5)}`;
export const fuseauDe = (etablissement: object) => (typeof (etablissement as { fuseau?: unknown }).fuseau === "string" ? (etablissement as { fuseau: string }).fuseau : undefined);

// ---------- La période choisie. Elle vit dans l'adresse de la page : un lien garde la période, et le bouton « page précédente » la retrouve.

export type Choix = "aujourdhui" | "hier" | "semaine" | "mois" | "habituelle" | "libre";
const LIBELLES: Record<Choix, string> = { aujourdhui: "Aujourd’hui", hier: "Hier", semaine: "Cette semaine", mois: "Ce mois", habituelle: "Période habituelle", libre: "Dates libres" };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface PeriodeChoisie {
  choix: Choix; choisis: Choix[];
  /** Vide quand on laisse le serveur choisir (« période habituelle »). */
  periode: Periode | null;
  /** « du=…&au=… », à mettre dans la requête et dans les liens. */
  requete: string;
  choisir: (c: Choix) => void;
  regler: (du: string, au: string) => void;
}

export function usePeriode(choisis: Choix[]): PeriodeChoisie {
  const { etablissement } = useEtablissement();
  const [params, setParams] = useSearchParams();
  const auj = aujourdhuiDans(fuseauDe(etablissement));
  const du = params.get("du"), au = params.get("au"), demande = params.get("p") as Choix | null;
  const libre = !!du && !!au && DATE.test(du) && DATE.test(au);
  const choix: Choix = demande && choisis.includes(demande) && (demande !== "libre" || libre) ? demande : libre && choisis.includes("libre") ? "libre" : choisis[0]!;
  const periode: Periode | null = choix === "aujourdhui" ? { du: auj, au: auj }
    : choix === "hier" ? { du: ajouterJours(auj, -1), au: ajouterJours(auj, -1) }
    : choix === "semaine" ? { du: ajouterJours(auj, 1 - jourDeLaSemaine(auj)), au: auj }
    : choix === "mois" ? { du: `${auj.slice(0, 8)}01`, au: auj }
    : choix === "libre" ? { du: du!, au: au! } : null;
  const changer = (fn: (p: URLSearchParams) => void) => setParams((avant) => { const p = new URLSearchParams(avant); fn(p); return p; }, { replace: true });
  return {
    choix, choisis, periode, requete: periode ? `du=${periode.du}&au=${periode.au}` : "",
    choisir: (c) => changer((p) => {
      p.set("p", c);
      if (c === "libre") { p.set("du", periode?.du ?? auj); p.set("au", periode?.au ?? auj); } else { p.delete("du"); p.delete("au"); }
    }),
    regler: (d, a) => changer((p) => { p.set("p", "libre"); p.set("du", d); p.set("au", a); }),
  };
}

/** Deux dates, dans l'ordre : changer l'une au-delà de l'autre déplace l'autre. */
export function DeuxDates({ id, du, au, onChange }: { id: string; du: string; au: string; onChange: (du: string, au: string) => void }) {
  return (
    <div className="gs-dates">
      <label className="gs-date" htmlFor={`${id}-du`}><span>Du</span>
        <input className="fd-input fd-num" id={`${id}-du`} type="date" value={du} onChange={(e) => { const v = e.target.value; if (DATE.test(v)) onChange(v, v > au ? v : au); }} /></label>
      <label className="gs-date" htmlFor={`${id}-au`}><span>au</span>
        <input className="fd-input fd-num" id={`${id}-au`} type="date" value={au} onChange={(e) => { const v = e.target.value; if (DATE.test(v)) onChange(v < du ? v : du, v); }} /></label>
    </div>
  );
}

/** Le choix de la période : quelques raccourcis, et deux dates quand on veut autre chose. */
export function ChoixPeriode({ p, libelles = {}, children }: { p: PeriodeChoisie; libelles?: Partial<Record<Choix, string>>; children?: ReactNode }) {
  return (
    <div className="gs-periode">
      <div className="fd-pills" role="group" aria-label="Période">
        {p.choisis.map((c) => <button type="button" className="fd-pill st-cible" key={c} aria-pressed={p.choix === c} onClick={() => p.choisir(c)}>{libelles[c] ?? LIBELLES[c]}</button>)}
      </div>
      {p.choix === "libre" && p.periode && <DeuxDates id="periode" du={p.periode.du} au={p.periode.au} onChange={p.regler} />}
      {children}
    </div>
  );
}

// ---------- Les états d'une page : sans droit, app pas activée, panne

interface AppGestion { nom: string; titre: string; fait: string; texte: string }
const APPS: Record<string, AppGestion> = {
  chiffres: { nom: "les Chiffres", titre: "Les Chiffres ne sont pas encore activés", fait: "Les Chiffres sont activés.", texte: "Les Chiffres montrent comment va votre restaurant : le chiffre du jour, les couverts, le ticket moyen, et le détail jusqu’à chaque addition. Activez-les pour commencer." },
  controle: { nom: "le Contrôle", titre: "Le Contrôle n’est pas encore activé", fait: "Le Contrôle est activé.", texte: "Le Contrôle repère ce qui sort de l’ordinaire : annulations, remises, plats offerts, additions rouvertes. Il signale des écarts, il n’accuse personne. Activez-le pour commencer." },
  "analyse-de-la-carte": { nom: "l’Analyse de la carte", titre: "L’Analyse de la carte n’est pas encore activée", fait: "L’Analyse de la carte est activée.", texte: "L’Analyse de la carte range chaque plat dans un groupe : à garder, à pousser, à revoir ou à retirer, avec la raison. Activez-la pour commencer." },
  "brief-du-jour": { nom: "le Brief du jour", titre: "Le Brief du jour n’est pas encore activé", fait: "Le Brief du jour est activé.", texte: "Le matin, le Brief du jour vous dit ce qui attend le restaurant. Le soir, il fait le bilan du service. Activez-le pour le recevoir." },
  factures: { nom: "les Factures", titre: "Les Factures ne sont pas encore activées", fait: "Les Factures sont activées.", texte: "Les Factures servent à vos clients professionnels : une facture à partir d’une addition réglée, un avoir pour la corriger, l’envoi par e-mail. Activez-les pour commencer." },
};

/** Le chargement a échoué. Sans le droit, on le dit sans montrer de zéro ; si l'app n'est pas activée, on propose de l'activer ; sinon, de réessayer. */
export function EchecGestion({ erreur, recharger, quoi = "ces chiffres" }: { erreur: ErreurApi; recharger: () => Promise<void>; quoi?: string }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

  if (erreur.statut === 403) return (
    <Vide icone={Lock} pastel={8} titre={`Votre rôle ne permet pas de voir ${quoi}`}>
      Si vous en avez besoin, demandez au gérant de vous donner ce droit : il se règle dans Réglages, puis Équipe et droits.
    </Vide>
  );
  const cle = typeof erreur.detail?.app === "string" ? erreur.detail.app : "";
  const app = APPS[cle];
  if (erreur.code === "app-coupee" && app) {
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try { await api("POST", `${base}/apps/${cle}`, { avecCeQuIlFaut: true }); await recharger(); dire(app.fait); }
      catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={Power} pastel={2} titre={app.titre}
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => void activer()}>Activer {app.nom}</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        {app.texte}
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

/** Des lignes grises pendant le chargement. */
export function Attente({ quoi, lignes = 5 }: { quoi: string; lignes?: number }) {
  return (
    <div className="st-bloc" role="status" aria-label={`Chargement ${quoi}`}>
      {Array.from({ length: lignes }, (_, n) => (
        <div className="fd-row" key={n} aria-hidden="true">
          <span className="fd-row-main st-col gs-attente"><span className="fd-skeleton fd-skeleton--text gs-w40" /><span className="fd-skeleton fd-skeleton--text gs-w60" /></span>
          <span className="fd-skeleton fd-skeleton--text gs-w10" />
        </div>
      ))}
    </div>
  );
}

// ---------- L'export : le fichier vient de l'API, avec l'en-tête d'autorisation, puis le navigateur l'enregistre

export function enregistrer(contenu: Blob, nom: string) {
  const adresse = URL.createObjectURL(contenu), lien = document.createElement("a");
  lien.href = adresse; lien.download = nom;
  document.body.append(lien); lien.click(); lien.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 2000);
}
export async function telecharger(chemin: string): Promise<string> {
  const enTetes: Record<string, string> = {};
  const jeton = memoire.jeton(), compte = memoire.compte();
  if (jeton) enTetes.Authorization = `Bearer ${jeton}`;
  if (compte) enTetes["X-Feedy-Compte"] = compte;
  let reponse: Response;
  try { reponse = await fetch(`/api${chemin}`, { headers: enTetes }); }
  catch { throw new ErreurApi(0, "hors-ligne", "Feedy ne répond pas. Vérifiez votre connexion à Internet, puis réessayez."); }
  if (!reponse.ok) {
    let refus: { code?: string; message?: string; detail?: Record<string, unknown> } = {};
    try { refus = await reponse.json(); } catch { /* pas du JSON */ }
    throw new ErreurApi(reponse.status, refus.code ?? "erreur", refus.message ?? "Le fichier n’a pas pu être préparé. Réessayez dans un instant.", refus.detail);
  }
  const nom = /filename="([^"]+)"/.exec(reponse.headers.get("Content-Disposition") ?? "")?.[1] ?? "export.csv";
  enregistrer(await reponse.blob(), nom);
  return nom;
}
/** Le bouton d'export : il dit ce qu'il exporte, montre qu'il travaille, puis confirme le nom du fichier. */
export function Exporter({ chemin, children = "Exporter" }: { chemin: string; children?: ReactNode }) {
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const faire = async () => {
    setOccupe(true);
    try { dire(`Le fichier ${await telecharger(chemin)} est téléchargé. Il s’ouvre dans un tableur.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  return <Bouton classe="fd-btn--small" occupe={occupe} onClick={() => void faire()}>{!occupe && <Ic i={Download} />}{children}</Bouton>;
}

// ---------- Un chiffre clé : un libellé, une valeur, parfois un lien vers ce qui le compose

export function Chiffre({ nom, valeur, sous, vers }: { nom: string; valeur: string; sous?: ReactNode; vers?: string }) {
  const dedans = <><span>{nom}</span><b>{valeur}</b>{sous && <small>{sous}</small>}</>;
  return vers ? <Link className="fd-kpi gs-chiffre" to={vers}>{dedans}</Link> : <div className="fd-kpi gs-chiffre">{dedans}</div>;
}

/** L'écart avec une autre période : une flèche, un signe et des mots. Jamais la couleur seule, et pas de vert ni de rouge : ce n'est pas un statut. */
export function EcartVu({ e, ecrire = ecrireMontant, reference }: { e: Ecart; ecrire?: (v: number) => string; reference: string }) {
  const signe = e.valeur > 0 ? "+" : e.valeur < 0 ? "−" : "";
  const icone: LucideIcon = e.valeur > 0 ? TrendingUp : e.valeur < 0 ? TrendingDown : Minus;
  return (
    <span className="gs-ecart">
      <Ic i={icone} />
      {e.valeur === 0 ? `Comme ${reference}` : <>{signe}{NBSP}{ecrire(Math.abs(e.valeur))}{e.pourcent !== null && ` (${signe}${NBSP}${pourcent(Math.abs(e.pourcent))})`} par rapport à {reference}</>}
    </span>
  );
}

// ---------- Les barres, dessinées à la main en SVG avec les jetons. Chaque barre porte sa valeur écrite.

export interface Point { nom: string; valeur: number; ecrit: string }
const HAUT = 20, CORPS = 96, BAS = 22;
/** Des barres verticales, pour une suite courte (les heures d'un service, les jours d'une semaine). */
export function Barres({ titre, points: ps }: { titre: string; points: Point[] }) {
  const max = Math.max(1, ...ps.map((p) => p.valeur)), pas = 100 / ps.length;
  return (
    <figure className="gs-figure">
      <figcaption className="fd-caption">{titre}</figcaption>
      <svg className="gs-barres" role="img" aria-label={`${titre} : ${ps.map((p) => `${p.nom}, ${p.ecrit}`).join(" ; ")}`} height={HAUT + CORPS + BAS}>
        <line className="gs-barres-sol" x1="0" x2="100%" y1={HAUT + CORPS + 0.5} y2={HAUT + CORPS + 0.5} />
        {ps.map((p, i) => {
          const h = p.valeur > 0 ? Math.max(2, Math.round((p.valeur / max) * CORPS)) : 0;
          return (
            <g key={p.nom}>
              <rect className="gs-barre" x={`${i * pas + pas * 0.2}%`} width={`${pas * 0.6}%`} y={HAUT + CORPS - h} height={h} />
              <text className="gs-barres-valeur" x={`${i * pas + pas / 2}%`} y={HAUT + CORPS - h - 6} textAnchor="middle">{p.ecrit}</text>
              <text className="gs-barres-nom" x={`${i * pas + pas / 2}%`} y={HAUT + CORPS + 16} textAnchor="middle">{p.nom}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
/** Une barre horizontale dans une ligne : la part de cette ligne dans la plus grande. La valeur est écrite à côté. */
export function Trait({ part }: { part: number }) {
  const p = Math.max(0, Math.min(1, part));
  return (
    <svg className="gs-trait" aria-hidden="true" focusable="false">
      <rect className="gs-trait-fond" width="100%" height="100%" />
      {p > 0 && <rect className="gs-barre" width={`${Math.max(1.5, p * 100)}%`} height="100%" />}
    </svg>
  );
}
/** Un montant sans centimes, pour tenir au-dessus d'une barre : « 1 240 ». */
export const enEuros = (centimes: number) => Math.round(centimes / 100).toLocaleString("fr-FR");

// ---------- Les pages d'une longue liste

export function Pages({ page, parPage, total, quoi, onPage }: { page: number; parPage: number; total: number; quoi: string; onPage: (n: number) => void }) {
  const pages = Math.ceil(total / parPage);
  if (pages <= 1) return null;
  return (
    <div className="fd-pager st-pager">
      <span className="fd-pager-info">{page * parPage + 1} à {Math.min(total, (page + 1) * parPage)} sur {total} {quoi}</span>
      <button type="button" className="fd-pager-btn st-cible" aria-label="Page précédente" disabled={page === 0} onClick={() => onPage(page - 1)}><Ic i={ChevronLeft} /></button>
      <span className="fd-pager-info gs-pager-ou">Page {page + 1} sur {pages}</span>
      <button type="button" className="fd-pager-btn st-cible" aria-label="Page suivante" disabled={page >= pages - 1} onClick={() => onPage(page + 1)}><Ic i={ChevronRight} /></button>
    </div>
  );
}
