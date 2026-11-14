/** Ce que les écrans du quotidien partagent : les mots, les nombres saisis, les états d'une page, les champs, la photo, le téléchargement. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { Camera, CloudOff, Info, Lock, Power, TriangleAlert, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { adressePhoto, api, deposerPhoto, ErreurApi, memoire, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, ErreurChamp, Ic, useDire } from "../../outils";
import { useEtablissement } from "../../session";

export { ajouterJours, aujourdhuiDans, decalerMois, ecrireDate, ecrireHeure, ecrireJour, ecrireMois, fuseauDe, JOURS_COURTS, majuscule, NBSP, nomJour, pluriel, pourcent } from "../complements/commun";

import { NBSP } from "../complements/commun";

// ---------- Les nombres saisis

/** Un nombre décimal tapé au clavier (« 3,5 », « -18 », « −18 »). null : vide. « erreur » : pas un nombre. */
export function lireNombre(texte: string): number | null | "erreur" {
  const t = texte.trim().replace(/\s/g, "").replace(",", ".").replace("−", "-");
  if (!t) return null;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : "erreur";
}
/** Un entier tapé au clavier. null : vide. « erreur » : pas un entier (le signe moins est permis). */
export function lireEntier(texte: string): number | null | "erreur" {
  const t = texte.trim().replace("−", "-");
  if (!t) return null;
  return /^-?\d+$/.test(t) ? Number(t) : "erreur";
}
/** Un montant hors taxes tapé au clavier, en centimes. null : vide. « erreur » : pas un montant (avec `signe`, un montant négatif est permis). */
export function lireEuros(texte: string, signe = false): number | null | "erreur" {
  if (!texte.trim()) return null;
  try { const v = lireMontant(texte.replace("−", "-")); return v < 0 && !signe ? "erreur" : v; } catch { return "erreur"; }
}
/** « 1950 » devient « 19,50 », sans le signe de la monnaie : c'est ce que la personne tape. */
export const enSaisie = (centimes: number | null) => (centimes === null ? "" : ecrireMontant(centimes, "").trim());
export const ERREUR_MONTANT = "Écrivez le montant en chiffres, par exemple 12,50.";
export const ERREUR_NOMBRE = "Écrivez un nombre, par exemple 3,5.";
export const ERREUR_ENTIER = "Écrivez un nombre entier, par exemple 20.";
/** Un nombre à la française, avec au plus une décimale : « 3,5 ». */
export const nombre = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
export const degres = (n: number) => `${nombre(n)}${NBSP}°C`;
export const signe = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${NBSP}${Math.abs(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}`.trim();
/** Un montant avec son signe : « + 4,20 € », « − 12,00 € ». */
export const montantSigne = (c: number) => `${c < 0 ? "−" : "+"}${NBSP}${ecrireMontant(Math.abs(c))}`;

// ---------- Les dates et les heures

const instantFr = (iso: string, options: Intl.DateTimeFormatOptions) => { try { return new Intl.DateTimeFormat("fr-FR", options).format(new Date(iso)); } catch { return iso; } };
/** « 14 h 05 », à l'heure du restaurant quand on la connaît. */
export const heureDe = (iso: string, fuseau?: string) => instantFr(iso, { timeZone: fuseau, hour: "2-digit", minute: "2-digit" }).replace(":", `${NBSP}h${NBSP}`);
/** « 14 nov., 14 h 05 ». */
export const jourHeureDe = (iso: string, fuseau?: string) => `${instantFr(iso, { timeZone: fuseau, day: "numeric", month: "short" })}, ${heureDe(iso, fuseau)}`;
const MOIS_COURTS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
/** « 14 nov. » pour « 2026-11-14 ». */
export const jourCourt = (date: string) => `${Number(date.slice(8)) === 1 ? "1er" : Number(date.slice(8))} ${MOIS_COURTS[Number(date.slice(5, 7)) - 1]}`;
/** La valeur d'un champ « datetime-local » pour un instant donné, à l'heure de l'appareil. */
export function pourChampHeure(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** Le champ « datetime-local » rendu en instant ISO ; null s'il est vide ou illisible. */
export function depuisChampHeure(v: string): string | null {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}

// ---------- Les états d'une page : sans droit, app pas activée, panne

const APPS: Record<string, { nom: string; titre: string; fait: string; texte: string }> = {
  "mise-en-place": { nom: "la Mise en place", titre: "La Mise en place n’est pas encore activée", fait: "La Mise en place est activée.", texte: "La Mise en place prépare chaque matin la liste de ce qu’il faut préparer avant le service, par poste. Activez-la pour commencer." },
  hygiene: { nom: "l’Hygiène", titre: "L’Hygiène n’est pas encore activée", fait: "L’Hygiène est activée.", texte: "L’Hygiène remplace le classeur : relevés de température, nettoyage, produits reçus, avec rappels et historique pour un contrôle. Activez-la pour commencer." },
  "anti-gaspillage": { nom: "l’Anti-gaspillage", titre: "L’Anti-gaspillage n’est pas encore activé", fait: "L’Anti-gaspillage est activé.", texte: "L’Anti-gaspillage note les pertes, montre ce qu’elles coûtent et repère les produits proches de leur date limite. Activez-le pour commencer." },
  depenses: { nom: "les Dépenses", titre: "Les Dépenses ne sont pas encore activées", fait: "Les Dépenses sont activées.", texte: "Les Dépenses réunissent vos charges pour montrer le résultat du mois, le seuil de rentabilité et la trésorerie. Activez-les pour commencer." },
  previsions: { nom: "les Prévisions", titre: "Les Prévisions ne sont pas encore activées", fait: "Les Prévisions sont activées.", texte: "Les Prévisions annoncent les couverts et le chiffre d’affaires des sept prochains jours. Activez-les pour commencer." },
  stocks: { nom: "les Stocks", titre: "Les Stocks ne sont pas encore activés", fait: "Les Stocks sont activés.", texte: "Une perte sort du stock : les Stocks doivent être activés pour la noter. Activez-les pour continuer." },
  "fiches-techniques": { nom: "les Fiches techniques", titre: "Les Fiches techniques ne sont pas encore activées", fait: "Les Fiches techniques sont activées.", texte: "La liste de préparation se calcule d’après les fiches techniques de vos plats. Activez-les pour continuer." },
  chiffres: { nom: "les Chiffres", titre: "Les Chiffres ne sont pas encore activés", fait: "Les Chiffres sont activés.", texte: "Cet écran s’appuie sur les ventes des Chiffres. Activez-les pour continuer." },
  achats: { nom: "les Achats", titre: "Les Achats ne sont pas encore activés", fait: "Les Achats sont activés.", texte: "Cet écran reprend les livraisons reçues dans les Achats. Activez-les pour continuer." },
  carte: { nom: "la Carte", titre: "La Carte n’est pas encore activée", fait: "La Carte est activée.", texte: "Activez la Carte pour continuer." },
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
          <span className="fd-row-main qt-attente"><span className="fd-skeleton fd-skeleton--text qt-w40" /><span className="fd-skeleton fd-skeleton--text qt-w60" /></span>
          <span className="fd-skeleton fd-skeleton--text qt-w10" />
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

/** Une mise en garde qui vient du serveur : on la montre telle quelle. */
export function Avertissement({ titre, children, ton = "" }: { titre?: string; children: ReactNode; ton?: "warning" | "" }) {
  return (
    <div className={`fd-banner${ton ? ` fd-banner--${ton}` : ""} qt-avert`} role="note">
      <Ic i={ton ? TriangleAlert : Info} />
      <div className="fd-banner-main">{titre && <b>{titre}</b>}<span>{children}</span></div>
    </div>
  );
}

/** Les onglets d'un écran. */
export function Onglets<T extends string>({ liste, actif, onChoix, nom }: { liste: readonly (readonly [T, string])[]; actif: T; onChoix: (k: T) => void; nom: string }) {
  return (
    <div className="fd-tabs st-onglets" role="tablist" aria-label={nom}>
      {liste.map(([k, libelle]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={actif === k} onClick={() => onChoix(k)}>{libelle}</button>)}
    </div>
  );
}

// ---------- Les champs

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

/** Un champ de texte sur plusieurs lignes. */
export function ZoneTexte({ id, libelle, valeur, onChange, erreur, aide, rows = 2 }: { id: string; libelle: string; valeur: string; onChange: (v: string) => void; erreur?: string; aide?: string; rows?: number }) {
  return (
    <div className="fd-field">
      <label htmlFor={id}>{libelle}</label>
      <textarea className="fd-input qt-zone" id={id} rows={rows} value={valeur} onChange={(e) => onChange(e.target.value)} aria-invalid={erreur ? true : undefined} aria-describedby={erreur ? `${id}-e` : aide ? `${id}-a` : undefined} />
      <ErreurChamp id={`${id}-e`}>{erreur}</ErreurChamp>
      {aide && <small id={`${id}-a`}>{aide}</small>}
    </div>
  );
}

/** Un interrupteur dans une ligne, avec son libellé. */
export function Interrupteur({ id, libelle, aide, coche, onChange, disabled }: { id: string; libelle: string; aide?: string; coche: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="fd-row">
      <label className="fd-row-main" htmlFor={id}><span className="fd-row-title">{libelle}</span>{aide && <span className="fd-row-sub st-sub-souple">{aide}</span>}</label>
      <input type="checkbox" role="switch" className="fd-switch" id={id} checked={coche} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

/** Les jours de la semaine à cocher (1 lundi à 7 dimanche). Vide : tous les jours. */
const NOMS_JOURS: [number, string, string][] = [[1, "L", "lundi"], [2, "M", "mardi"], [3, "M", "mercredi"], [4, "J", "jeudi"], [5, "V", "vendredi"], [6, "S", "samedi"], [7, "D", "dimanche"]];
export function ChoixJours({ valeur, onChange }: { valeur: number[]; onChange: (v: number[]) => void }) {
  const bascule = (n: number) => onChange(valeur.includes(n) ? valeur.filter((x) => x !== n) : [...valeur, n].sort());
  return (
    <div className="fd-field" role="group" aria-label="Jours">
      <span className="fd-field-label">Jours</span>
      <div className="st-line st-line--serre">
        {NOMS_JOURS.map(([n, court, long]) => <button type="button" className="fd-pill" key={n} aria-pressed={valeur.includes(n)} aria-label={long} onClick={() => bascule(n)}>{court}</button>)}
      </div>
      <small>{valeur.length === 0 ? "Aucun jour coché : tous les jours." : "Seuls les jours cochés comptent."}</small>
    </div>
  );
}

/** Les heures d'un plan (« 09:00 », « 17:00 ») : une par ligne, ajoutées et retirées une à une. */
export function ChoixHeures({ valeur, onChange, erreur }: { valeur: string[]; onChange: (v: string[]) => void; erreur?: string }) {
  const [neuve, setNeuve] = useState("12:00");
  const ajouter = () => { if (/^\d{2}:\d{2}$/.test(neuve) && !valeur.includes(neuve)) onChange([...valeur, neuve].sort()); };
  return (
    <div className="fd-field" role="group" aria-label="Heures">
      <span className="fd-field-label">Heures</span>
      <div className="st-line st-line--serre">
        {valeur.length === 0 && <span className="fd-caption">Aucune heure : ajoutez-en au moins une.</span>}
        {valeur.map((h) => <span className="fd-tag" key={h}>{h.replace(":", `${NBSP}h${NBSP}`)}<button type="button" className="qt-retirer" aria-label={`Retirer ${h}`} onClick={() => onChange(valeur.filter((x) => x !== h))}><Ic i={X} /></button></span>)}
      </div>
      <div className="st-line">
        <input className="fd-input qt-heure" type="time" aria-label="Nouvelle heure" value={neuve} onChange={(e) => setNeuve(e.target.value)} />
        <Bouton classe="fd-btn--small fd-btn--secondary" onClick={ajouter}>Ajouter cette heure</Bouton>
      </div>
      <ErreurChamp id="heures-e">{erreur}</ErreurChamp>
    </div>
  );
}

/** Une photo à joindre : on la prend ou on la choisit, elle est déposée dans les fichiers, on garde son adresse. */
export function ChampPhoto({ valeur, onChange, libelle = "Photo" }: { valeur: string | null; onChange: (adresse: string | null) => void; libelle?: string }) {
  const { etablissement } = useEtablissement();
  const [etat, setEtat] = useState<{ occupe: boolean; refus?: string }>({ occupe: false });
  const choisir = async (fichier: File | undefined) => {
    if (!fichier) return;
    setEtat({ occupe: true });
    try { const { adresse } = await deposerPhoto(etablissement.id, fichier); onChange(adresse); setEtat({ occupe: false }); }
    catch (e) { setEtat({ occupe: false, refus: messageDe(e) }); }
  };
  return (
    <div className="fd-field">
      <span className="fd-field-label">{libelle}</span>
      {valeur ? (
        <div className="st-line">
          <img className="qt-photo" src={adressePhoto(valeur)} alt="" />
          <Bouton classe="fd-btn--small fd-btn--secondary" onClick={() => onChange(null)}>Retirer la photo</Bouton>
        </div>
      ) : (
        <label className="fd-btn fd-btn--small fd-btn--secondary fd-btn--inline qt-fichier" aria-busy={etat.occupe || undefined}>
          {etat.occupe ? <span className="fd-spinner" aria-hidden="true" /> : <Ic i={Camera} />}
          Prendre ou choisir une photo
          <input type="file" accept="image/*" capture="environment" className="fd-sr" onChange={(e) => { void choisir(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      <Refus>{etat.refus}</Refus>
    </div>
  );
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

/** Une barre dans une ligne : la part de la ligne dans la plus grande. La valeur est écrite à côté, la barre ne porte pas le sens seule. */
export function Trait({ part }: { part: number }) {
  const p = Math.max(0, Math.min(1, part)) * 100;
  return <svg className="qt-trait" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true" focusable="false"><rect className="qt-trait-fond" width="100" height="6" /><rect className="qt-trait-barre" width={p} height="6" /></svg>;
}

// ---------- Hors norme : le commentaire et l'action corrective que le serveur exige

/** Ce qu'on garde d'un relevé hors norme : ce qui s'est passé, ce qu'on a fait, une photo. */
export interface HorsNorme { commentaire: string; actionCorrective: string; photo: string | null }
export const SANS_HORS_NORME: HorsNorme = { commentaire: "", actionCorrective: "", photo: null };
/** Le serveur refuse un relevé hors norme sans commentaire ni action : l'écran demande alors ces champs. */
export const estHorsNorme = (e: unknown) => e instanceof ErreurApi && e.code === "hors-norme-sans-action";

/** Le corps d'une saisie : seulement ce qui est rempli. */
export function saisieDe(h: HorsNorme) {
  return { ...(h.commentaire.trim() && { commentaire: h.commentaire.trim() }), ...(h.actionCorrective.trim() && { actionCorrective: h.actionCorrective.trim() }), ...(h.photo && { photo: h.photo }) };
}

export function ChampsHorsNorme({ valeur, onChange, message }: { valeur: HorsNorme; onChange: (v: HorsNorme) => void; message: string | null }) {
  return (
    <div className="qt-hors-norme st-col">
      <Avertissement ton="warning" titre="Ce relevé est hors norme">{message ?? "Dites ce qui s’est passé et ce que vous avez fait pour l’enregistrer."}</Avertissement>
      <ZoneTexte id="hn-commentaire" libelle="Ce qui s’est passé" valeur={valeur.commentaire} onChange={(v) => onChange({ ...valeur, commentaire: v })} />
      <ZoneTexte id="hn-action" libelle="Ce que vous avez fait (action corrective)" valeur={valeur.actionCorrective} onChange={(v) => onChange({ ...valeur, actionCorrective: v })} aide="Par exemple : produits jetés, appareil réglé, technicien appelé." />
      <ChampPhoto valeur={valeur.photo} onChange={(photo) => onChange({ ...valeur, photo })} libelle="Photo (facultatif)" />
    </div>
  );
}
