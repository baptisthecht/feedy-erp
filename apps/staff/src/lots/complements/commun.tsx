/** Ce que les écrans de ce lot partagent : les mots, les dates, les états de page, le téléchargement d'un fichier. */
import { CloudOff, Lock, Power, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Route, Routes } from "react-router";
import { api, ErreurApi, memoire, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useDire } from "../../outils";
import { Plein } from "../../salle/commun";
import { useEtablissement } from "../../session";

/** Un écran du lot dans le cadre plein écran commun (session, teinte, densité, sans menu). Le chemin de la route finit par « /* » : le cadre attend une route fille. */
export function DansPlein({ children }: { children: ReactNode }) {
  return <Routes><Route element={<Plein />}><Route path="*" element={children} /></Route></Routes>;
}

// ---------- Les mots

export const NBSP = " ";
export const pluriel = (n: number, un: string, plusieurs: string) => `${n.toLocaleString("fr-FR")}${NBSP}${n > 1 ? plusieurs : un}`;
export const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const pourcent = (milliemes: number) => `${(milliemes / 10).toLocaleString("fr-FR")}${NBSP}%`;
export const note = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** « 22,00 » pour un champ de saisie : sans le signe de la monnaie. */
export const enSaisie = (centimes: number) => (centimes / 100).toFixed(2).replace(".", ",");

const MOYENS: Record<string, string> = { carte: "Carte bancaire", especes: "Espèces", caisse: "Caisse du restaurant", "en-ligne": "Paiement en ligne" };
export const nomMoyen = (m: string) => MOYENS[m] ?? majuscule(m);

// ---------- Les dates

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export const JOURS_COURTS = ["L", "M", "M", "J", "V", "S", "D"];
export const nomJour = (n: number) => JOURS[n - 1] ?? "";
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const utc = (date: string) => new Date(`${date}T12:00:00Z`);
export const ajouterJours = (date: string, n: number) => new Date(utc(date).getTime() + n * 86_400_000).toISOString().slice(0, 10);
export const fuseauDe = (etablissement: object) => (typeof (etablissement as { fuseau?: unknown }).fuseau === "string" ? (etablissement as { fuseau: string }).fuseau : undefined);
/** Le jour qu'il est au restaurant (« 2026-11-14 »). */
export function aujourdhuiDans(fuseau: string | undefined): string {
  try { return new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
  catch { return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); }
}
/** « 14 novembre 2026 », avec « 1er » pour le premier. */
export function ecrireDate(date: string): string {
  const j = Number(date.slice(8));
  return `${j === 1 ? "1er" : j} ${MOIS[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
}
/** « samedi 14 novembre ». */
export function ecrireJour(date: string): string {
  const j = Number(date.slice(8));
  return `${JOURS[(utc(date).getUTCDay() || 7) - 1]} ${j === 1 ? "1er" : j} ${MOIS[Number(date.slice(5, 7)) - 1]}`;
}
export const ecrireMois = (mois: string) => `${MOIS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;
export const decalerMois = (mois: string, n: number) => {
  const d = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};
export const dernierJourDuMois = (date: string) => ajouterJours(`${decalerMois(date.slice(0, 7), 1)}-01`, -1);
export function ecrireInstant(iso: string, fuseau: string | undefined): string {
  try { return new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)); }
  catch { return new Date(iso).toLocaleString("fr-FR"); }
}
export const ecrireHeure = (hhmm: string) => `${Number(hhmm.slice(0, 2))}${NBSP}h${NBSP}${hhmm.slice(3, 5)}`;

// ---------- Les états d'une page : sans droit, app pas activée, panne

const APPS: Record<string, { nom: string; titre: string; fait: string; texte: string }> = {
  carte: { nom: "la Carte", titre: "La Carte n’est pas encore activée", fait: "La Carte est activée.", texte: "Les menus et formules se composent de plats de la Carte. Activez-la pour commencer." },
  comptabilite: { nom: "la Comptabilité", titre: "La Comptabilité n’est pas encore activée", fait: "La Comptabilité est activée.", texte: "La Comptabilité prépare les ventes de votre restaurant pour votre comptable : journal, exports et clôture du mois. Activez-la pour commencer." },
  avis: { nom: "les Avis", titre: "Les Avis ne sont pas encore activés", fait: "Les Avis sont activés.", texte: "Les Avis demandent leur avis à vos clients après la visite et vous laissent y répondre. Activez-les pour commencer." },
  clients: { nom: "les Clients", titre: "Les Clients ne sont pas encore activés", fait: "Les Clients sont activés.", texte: "Les Avis s’appuient sur le fichier clients, où se trouve l’accord de chaque client. Activez-le pour continuer." },
};

/** Le chargement a échoué. Sans le droit, on le dit ; si l'app n'est pas activée, on propose de l'activer ; sinon, de réessayer. */
export function Echec({ erreur, recharger, quoi }: { erreur: ErreurApi; recharger: () => Promise<void>; quoi: string }) {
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
          <span className="fd-row-main st-col cp-attente"><span className="fd-skeleton fd-skeleton--text cp-w40" /><span className="fd-skeleton fd-skeleton--text cp-w60" /></span>
          <span className="fd-skeleton fd-skeleton--text cp-w10" />
        </div>
      ))}
    </div>
  );
}

/** Un refus montré sous un champ ou une fenêtre. */
export function Refus({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{children}</span>;
}

// ---------- Un fichier à télécharger : il vient de l'API avec l'en-tête d'autorisation, puis le navigateur l'enregistre

export async function telecharger(chemin: string, nomParDefaut: string): Promise<string> {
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
  const nom = /filename="([^"]+)"/.exec(reponse.headers.get("Content-Disposition") ?? "")?.[1] ?? nomParDefaut;
  const adresse = URL.createObjectURL(await reponse.blob()), lien = document.createElement("a");
  lien.href = adresse; lien.download = nom;
  document.body.append(lien); lien.click(); lien.remove();
  setTimeout(() => URL.revokeObjectURL(adresse), 2000);
  return nom;
}
