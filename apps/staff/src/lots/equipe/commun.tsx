/** Ce que les écrans de la famille Équipe partagent : les jours et les heures écrits à la française, la semaine, l'état « app pas activée »,
    et quelques champs. Rien ici ne change les fichiers communs : tout s'appuie sur outils.tsx et sur le système de design. */
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardList, Clock, CloudOff, Lock, type LucideIcon, Megaphone, TriangleAlert, Users } from "lucide-react";
import { type ReactNode, useState } from "react";
import { api, ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, ErreurChamp, Fenetre, Ic, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import "./equipe.css";

// ---------- Les jours et les heures. Le navigateur est supposé réglé sur l'heure du restaurant.

const deux = (n: number) => String(n).padStart(2, "0");
const NB = " ";
const parties = (jour: string): [number, number, number] => { const [a, m, j] = jour.split("-").map(Number); return [a ?? 1970, m ?? 1, j ?? 1]; };
export const jourDe = (d: Date): string => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
export const aujourdhui = (): string => jourDe(new Date());
export const dateDe = (jour: string): Date => { const [a, m, j] = parties(jour); return new Date(a, m - 1, j); };
export const ajouterJours = (jour: string, n: number): string => { const [a, m, j] = parties(jour); return jourDe(new Date(a, m - 1, j + n)); };
/** 1 = lundi … 7 = dimanche. */
export const jourSemaine = (jour: string): number => dateDe(jour).getDay() || 7;
/** Le lundi de la semaine de ce jour : les semaines commencent le lundi. */
export const lundiDe = (jour: string): string => ajouterJours(jour, 1 - jourSemaine(jour));
export const semaineDe = (lundi: string): string[] => Array.from({ length: 7 }, (_, n) => ajouterJours(lundi, n));
export const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
export const JOURS_COURTS = ["lun.", "mar.", "mer.", "jeu.", "ven.", "sam.", "dim."];
export const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const quantieme = (j: number) => (j === 1 ? "1er" : String(j));
/** « 16 novembre », avec l'année si ce n'est pas celle en cours. */
export function ecrireDate(jour: string): string {
  const [a, m, j] = parties(jour);
  return `${quantieme(j)}${NB}${MOIS[m - 1]}${a === new Date().getFullYear() ? "" : ` ${a}`}`;
}
/** « lundi 16 novembre ». */
export const ecrireJour = (jour: string): string => `${JOURS[jourSemaine(jour) - 1]} ${ecrireDate(jour)}`;
/** « Lundi 16 novembre ». */
export const majuscule = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** « Semaine du 16 au 22 novembre ». */
export function ecrireSemaine(lundi: string): string {
  const dimanche = ajouterJours(lundi, 6), [, m1, j1] = parties(lundi), [, m2] = parties(dimanche);
  return `Semaine du ${m1 === m2 ? quantieme(j1) : ecrireDate(lundi)} au ${ecrireDate(dimanche)}`;
}
/** « novembre 2026 » pour « 2026-11 ». */
export const ecrireMois = (mois: string): string => { const [a, m] = mois.split("-").map(Number); return `${MOIS[(m ?? 1) - 1]} ${a}`; };
/** « 11:58 » devient « 11 h 58 », « 09:00 » devient « 9 h ». */
export function ecrireHeure(heure: string): string {
  const [h, m] = heure.split(":").map(Number);
  return `${h ?? 0}${NB}h${m ? `${NB}${deux(m)}` : ""}`;
}
/** L'heure d'un instant (texte ISO), à l'heure du navigateur. */
export const heureDe = (iso: string): string => { const d = new Date(iso); return ecrireHeure(`${d.getHours()}:${deux(d.getMinutes())}`); };
/** L'heure d'un instant sous la forme d'un champ « time » : « 11:58 ». */
export const heureChamp = (iso: string): string => { const d = new Date(iso); return `${deux(d.getHours())}:${deux(d.getMinutes())}`; };
/** « Lundi 16 novembre à 11 h 58 ». */
export const ecrireMoment = (iso: string): string => `${majuscule(ecrireJour(jourDe(new Date(iso))))} à ${heureDe(iso)}`;
/** « 7 h 30 », « 45 min ». */
export function ecrireDuree(minutes: number): string {
  const h = Math.floor(Math.abs(minutes) / 60), m = Math.abs(minutes) % 60;
  return `${minutes < 0 ? "moins " : ""}${h ? `${h}${NB}h${m ? `${NB}${deux(m)}` : ""}` : `${m}${NB}min`}`;
}
/** L'instant (texte ISO) d'un jour et d'une heure au restaurant. */
export const instantDe = (jour: string, heure: string): string => { const [a, m, j] = parties(jour), [h, mi] = heure.split(":").map(Number); return new Date(a, m - 1, j, h ?? 0, mi ?? 0).toISOString(); };
/** Un message du serveur, remis à la française : « 11:58 » devient « 11 h 58 », et l'apostrophe est la bonne. */
export const alaFrancaise = (message: string): string => message.replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_, h: string, m: string) => ecrireHeure(`${h}:${m}`)).replace(/'/g, "’");
/** Le message d'un refus, prêt à être montré. */
export const refusDe = (e: unknown): string => alaFrancaise(messageDe(e));
export const prenom = (nom: string): string => nom.trim().split(/\s+/)[0] ?? nom;

// ---------- La personne : ses initiales sur un pastel (fd-avatar)

export function Avatar({ nom }: { nom: string }) {
  const mots = nom.trim().split(/\s+/), initiales = ((mots[0]?.[0] ?? "") + (mots.length > 1 ? mots[mots.length - 1]?.[0] ?? "" : "")).toUpperCase();
  const pastel = ([...nom].reduce((s, c) => s + c.charCodeAt(0), 0) % 8) + 1;
  return <span className="fd-avatar" data-pastel={pastel} aria-hidden="true">{initiales}</span>;
}

// ---------- La semaine : précédente, suivante, et le retour à celle en cours

export function NavSemaine({ lundi, onChange }: { lundi: string; onChange: (lundi: string) => void }) {
  const courante = lundiDe(aujourdhui());
  return (
    <div className="st-line eq-semaine">
      <button type="button" className="fd-pager-btn st-cible" aria-label="Semaine précédente" onClick={() => onChange(ajouterJours(lundi, -7))}><Ic i={ChevronLeft} /></button>
      <b className="eq-semaine-nom" aria-live="polite">{ecrireSemaine(lundi)}</b>
      <button type="button" className="fd-pager-btn st-cible" aria-label="Semaine suivante" onClick={() => onChange(ajouterJours(lundi, 7))}><Ic i={ChevronRight} /></button>
      {lundi !== courante && <button type="button" className="st-lien" onClick={() => onChange(courante)}>Revenir à cette semaine</button>}
    </div>
  );
}

// ---------- Onglets d'une page (fd-tabs)

export function Onglets<T extends string>({ nom, onglets, actif, onChange }: { nom: string; onglets: [T, string][]; actif: T; onChange: (o: T) => void }) {
  return (
    <div className="fd-tabs st-onglets" role="tablist" aria-label={nom}>
      {onglets.map(([cle, libelle]) => <button type="button" className="fd-tabs-item" role="tab" key={cle} aria-selected={cle === actif} onClick={() => onChange(cle)}>{libelle}</button>)}
    </div>
  );
}

// ---------- États de page : app pas activée, sans droit, panne

const APPS: Record<string, { nom: string; titre: string; fait: string; texte: string; icone: LucideIcon; pastel: number }> = {
  equipe: { nom: "l’Équipe", titre: "L’Équipe n’est pas encore activée", fait: "L’Équipe est activée. Vous pouvez créer les fiches de vos employés.", icone: Users, pastel: 5,
    texte: "L’Équipe réunit les fiches de vos employés : coordonnées, contrat, documents, congés et pourboires. Activez-la pour commencer." },
  planning: { nom: "le Planning", titre: "Le Planning n’est pas encore activé", fait: "Le Planning est activé. Vous pouvez bâtir votre première semaine.", icone: CalendarDays, pastel: 2,
    texte: "Le Planning sert à bâtir la semaine de l’équipe, à la publier, et à gérer les échanges entre collègues. Activez-le pour commencer : l’Équipe sera activée avec lui." },
  pointage: { nom: "le Pointage", titre: "Le Pointage n’est pas encore activé", fait: "Le Pointage est activé. L’équipe peut pointer.", icone: Clock, pastel: 3,
    texte: "Le Pointage garde les heures réellement faites : arrivées, pauses, départs, puis la feuille d’heures à valider. Activez-le pour commencer : le Planning et l’Équipe seront activés avec lui." },
  taches: { nom: "les Tâches et consignes", titre: "Les Tâches et consignes ne sont pas encore activées", fait: "Les Tâches et consignes sont activées. Vous pouvez créer votre première liste.", icone: ClipboardList, pastel: 1,
    texte: "Les Tâches et consignes réunissent les listes d’ouverture et de fermeture, les tâches de chacun et le cahier de transmission. Activez-les pour commencer." },
  annonces: { nom: "les Annonces", titre: "Les Annonces ne sont pas encore activées", fait: "Les Annonces sont activées. Vous pouvez publier la première.", icone: Megaphone, pastel: 4,
    texte: "Les Annonces montrent à l’équipe ce qu’il faut savoir en prenant son poste : consignes, plat du jour, ruptures. Activez-les pour commencer." },
};

/** Le chargement a échoué. App pas activée : on propose de l'activer (avec ce dont elle a besoin). Droit manquant : on le dit. Sinon : réessayer. */
export function EchecLot({ erreur, recharger }: { erreur: ErreurApi; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const cle = typeof erreur.detail?.app === "string" ? erreur.detail.app : "";
  const app = APPS[cle];
  if (erreur.code === "app-coupee" && app) {
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try { await api("POST", `${base}/apps/${cle}`, { avecCeQuIlFaut: true }); await recharger(); dire(app.fait); }
      catch (e) { setRefus(refusDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={app.icone} pastel={app.pastel} titre={app.titre}
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => void activer()}>Activer {app.nom}</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        {app.texte}
      </Vide>
    );
  }
  if (erreur.code === "droit-manquant") return (
    <Vide icone={Lock} pastel={8} titre="Cet écran ne vous est pas ouvert">
      Votre rôle ne permet pas de voir cette page. Si vous en avez besoin, demandez-le à un responsable : il peut changer vos droits dans les réglages.
    </Vide>
  );
  return (
    <Vide icone={CloudOff} pastel={6} titre="La page ne s’est pas chargée"
      actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={async () => { setOccupe(true); await recharger(); setOccupe(false); }}>Réessayer</Bouton>}>
      {alaFrancaise(erreur.message)}
    </Vide>
  );
}

/** Des lignes grises pendant un chargement. */
export function Squelette({ quoi, lignes = 4 }: { quoi: string; lignes?: number }) {
  return (
    <div className="st-bloc" role="status" aria-label={`Chargement ${quoi}`}>
      {Array.from({ length: lignes }, (_, n) => (
        <div className="fd-row" key={n} aria-hidden="true">
          <span className="fd-skeleton fd-skeleton--badge" />
          <span className="fd-row-main st-col eq-serre"><span className="fd-skeleton fd-skeleton--text eq-w40" /><span className="fd-skeleton fd-skeleton--text eq-w60" /></span>
        </div>
      ))}
    </div>
  );
}

// ---------- Agir : faire, recharger, dire ce qui s'est passé ; un refus s'affiche tel que le serveur l'a écrit

export function useAgir(recharger?: () => Promise<void>) {
  const dire = useDire();
  return async (fn: () => Promise<string | void>): Promise<boolean> => {
    try {
      const message = await fn();
      if (recharger) await recharger();
      if (message) dire(message);
      return true;
    } catch (e) { dire(refusDe(e), { alerte: true }); return false; }
  };
}

/** Une fenêtre qui porte un petit formulaire. « faire » rend faux (ou lève un refus) pour rester ouverte ; le refus s'affiche dans la fenêtre. */
export function FenetreAgir({ titre, bouton, faire, onFermer, children, danger }: { titre: string; bouton: string; faire: () => Promise<boolean | void>; onFermer: () => void; children: ReactNode; danger?: boolean }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setErreur(null);
    try { if ((await faire()) === false) setOccupe(false); else onFermer(); } catch (e) { setErreur(refusDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={titre} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe} classe={danger ? "eq-btn-danger" : ""}>{bouton}</Bouton></>}>
      {children}
      {erreur && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreur}</span>}
    </Fenetre>
  );
}

// ---------- Champs que outils.tsx n'a pas : liste de choix, texte long, interrupteur

export function Choix({ id, libelle, valeur, onChange, options, aide, classe = "" }: { id: string; libelle: string; valeur: string; onChange: (v: string) => void; options: [string, string][]; aide?: string; classe?: string }) {
  return (
    <div className={`fd-field ${classe}`.trim()}>
      <label htmlFor={id}>{libelle}</label>
      <select className="fd-input" id={id} value={valeur} onChange={(e) => onChange(e.target.value)} aria-describedby={aide ? `${id}-a` : undefined}>
        {options.map(([v, nom]) => <option key={v} value={v}>{nom}</option>)}
      </select>
      {aide && <small id={`${id}-a`}>{aide}</small>}
    </div>
  );
}
export function Zone({ id, libelle, valeur, onChange, erreur, aide, classe = "", ...reste }: {
  id: string; libelle: string; valeur: string; onChange: (v: string) => void; erreur?: string; aide?: string; classe?: string;
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "value" | "onChange" | "className">) {
  const decrit = [erreur && `${id}-e`, aide && `${id}-a`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`fd-field ${classe}`.trim()}>
      <label htmlFor={id}>{libelle}</label>
      <textarea className="fd-input" id={id} value={valeur} onChange={(e) => onChange(e.target.value)} aria-invalid={erreur ? true : undefined} aria-describedby={decrit} {...reste} />
      <ErreurChamp id={`${id}-e`}>{erreur}</ErreurChamp>
      {aide && <small id={`${id}-a`}>{aide}</small>}
    </div>
  );
}
/** Une ligne de réglage avec un interrupteur : le libellé entier se touche. */
export function Interrupteur({ id, libelle, detail, actif, onChange }: { id: string; libelle: string; detail?: string; actif: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="fd-setting">
      <label className="st-setting-texte" htmlFor={id}><b>{libelle}</b>{detail && <span className="fd-caption">{detail}</span>}</label>
      <input type="checkbox" role="switch" className="fd-switch" id={id} checked={actif} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}
/** Un groupe de pilules où l'on choisit une seule valeur (vrais boutons, aria-pressed). */
export function Pilules<T extends string>({ nom, options, valeur, onChange }: { nom: string; options: [T, string][]; valeur: T; onChange: (v: T) => void }) {
  return (
    <div className="fd-pills" role="group" aria-label={nom}>
      {options.map(([v, libelle]) => <button type="button" className="fd-pill st-cible" key={v} aria-pressed={v === valeur} onClick={() => onChange(v)}>{libelle}</button>)}
    </div>
  );
}
