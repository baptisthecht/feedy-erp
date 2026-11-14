"use client";
/**
 * Les briques des pages hors de la table : réserver, la file d'attente, commander en ligne, suivre sa commande.
 * Celles de briques.tsx lisent la table du client (useTable) ; ici, tout arrive par les propriétés.
 */
import { CalendarX, Check, ChevronLeft, Copy, Link2Off, Minus, Plus, RefreshCw, Store, TriangleAlert, Unplug, WifiOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useId, useState } from "react";
import { adressePhoto, initiales } from "@/lib/texte";

// ---------- L'écran : la teinte du restaurant, et le court message du bas

const Dire = createContext<(message: string) => void>(() => {});
/** Affiche un court message en bas de l'écran. */
export const useDire = () => useContext(Dire);

export function Ecran({ teinte, children }: { teinte?: string; children: ReactNode }) {
  const [message, setMessage] = useState<{ texte: string; n: number } | null>(null);
  const dire = useCallback((texte: string) => setMessage((m) => ({ texte, n: (m?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 4500);
    return () => clearTimeout(t);
  }, [message]);
  return (
    <Dire.Provider value={dire}>
      <div className="pc-app" data-tint={teinte} data-density="comfort">
        {children}
        <div className="fd-toasts pc-toasts" aria-live="polite">
          {message && <span className="fd-toast" role="status" key={message.n}><Check className="fd-icon" aria-hidden="true" />{message.texte}</span>}
        </div>
      </div>
    </Dire.Provider>
  );
}

/** Le haut teinté : le rond du restaurant (ou un retour), son nom, une mention, puis un titre. Sans titre, le nom du restaurant est le titre de la page. */
/** Le rond du restaurant : son logo s'il en a un, sinon ses initiales à l'encre de sa teinte. */
export function Rond({ nom, logo, classe = "" }: { nom: string; logo?: string | null; classe?: string }) {
  return logo ? <img className={`fd-avatar pc-enseigne pc-logo ${classe}`.trim()} src={adressePhoto(logo)} alt="" />
    : <span className={`fd-avatar pc-enseigne ${classe}`.trim()} aria-hidden="true">{initiales(nom)}</span>;
}

export function HautResto({ nom, logo, sous, retour, retourNom, droite, titre, grand, mention, children }: { nom: string; logo?: string | null; sous?: ReactNode; retour?: string | (() => void); retourNom?: string; droite?: ReactNode; titre?: string; grand?: string; mention?: ReactNode; children?: ReactNode }) {
  const Nom = titre || grand ? "p" : "h1";
  return (
    <header className="fd-screen-top">
      <div className="pc-line pc-entre">
        <div className="pc-line pc-serre">
          {typeof retour === "string" ? <Link className="fd-round pc-retour" href={retour} aria-label={retourNom}><ChevronLeft className="fd-icon" aria-hidden="true" /></Link>
            : retour ? <button className="fd-round pc-retour" type="button" aria-label={retourNom} onClick={retour}><ChevronLeft className="fd-icon" aria-hidden="true" /></button>
            : <Rond nom={nom} logo={logo} />}
          <div className="pc-min0"><Nom className="fd-card-title pc-resto-nom pc-m0">{nom}</Nom>{sous && <div className="fd-label pc-coupe">{sous}</div>}</div>
        </div>
        {droite}
      </div>
      {titre && <h1 className="fd-screen-title pc-haut-titre" tabIndex={-1}>{titre}</h1>}
      {grand && <h1 className="fd-hero pc-haut-titre" tabIndex={-1}>{grand}</h1>}
      {mention && <div className="fd-label pc-mention">{mention}</div>}
      {children}
    </header>
  );
}

/** Dit que la connexion est coupée : ce qui est affiché date peut-être un peu. */
export function Coupure({ enLigne, reessayer }: { enLigne: boolean; reessayer?: () => void }) {
  if (enLigne) return null;
  return (
    <div className="fd-banner fd-banner--warning" role="status">
      <WifiOff className="fd-icon" aria-hidden="true" />
      <div className="fd-banner-main">
        <b>La connexion est coupée.</b>
        <span>Ce que vous voyez n’est peut-être plus à jour. Nous essayons de la rétablir.</span>
        {reessayer && <div className="pc-banner-action"><button className="fd-btn fd-btn--small" type="button" onClick={reessayer}><RefreshCw className="fd-icon" aria-hidden="true" />Réessayer</button></div>}
      </div>
    </div>
  );
}

/** Un refus ou une erreur, dit dans la page : ce qui s'est passé, puis quoi faire. */
export function Alerte({ titre, children, action }: { titre: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="fd-banner fd-banner--alert" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />
      <div className="fd-banner-main"><b>{titre}</b>{children && <span>{children}</span>}{action && <div className="pc-banner-action">{action}</div>}</div></div>
  );
}

/** Le compteur de personnes ou de quantité, avec des touches à la taille du doigt. */
export function Compteur({ valeur, min = 1, max, changer, nom, un = "Retirer un", plus = "Ajouter un" }: { valeur: number; min?: number; max: number; changer: (n: number) => void; nom: string; un?: string; plus?: string }) {
  return (
    <div className="fd-stepper pc-compteur" role="group" aria-label={nom}>
      <button type="button" aria-label={un} disabled={valeur <= min} onClick={() => changer(Math.max(min, valeur - 1))}><Minus className="fd-icon" aria-hidden="true" /></button>
      <output aria-live="polite">{valeur}</output>
      <button type="button" aria-label={plus} disabled={valeur >= max} onClick={() => changer(Math.min(max, valeur + 1))}><Plus className="fd-icon" aria-hidden="true" /></button>
    </div>
  );
}

/** Une adresse à garder : on la lit, on la copie d'un geste. */
export function LienAGarder({ adresse, nom }: { adresse: string; nom: string }) {
  const id = useId(), dire = useDire();
  const [copie, setCopie] = useState(false);
  const copier = async () => {
    try { await navigator.clipboard.writeText(adresse); setCopie(true); dire("Le lien est copié."); }
    catch { dire("Le lien n’a pas pu être copié. Sélectionnez-le, puis copiez-le."); }
  };
  return (
    <div className="fd-field">
      <label htmlFor={id}>{nom}</label>
      <input className="fd-input pc-lien" id={id} readOnly value={adresse} onFocus={(e) => e.currentTarget.select()} />
      <button className="fd-btn fd-btn--secondary" type="button" onClick={() => void copier()}>{copie ? <Check className="fd-icon" aria-hidden="true" /> : <Copy className="fd-icon" aria-hidden="true" />}{copie ? "Lien copié" : "Copier le lien"}</button>
    </div>
  );
}

// ---------- Les pages sans restaurant : lien inconnu, page pas ouverte, service en panne

const ICONES = { inconnu: Link2Off, ferme: Store, panne: Unplug, perime: CalendarX };
/** Une page qui ne peut pas s'afficher. Pas de marque de restaurant quand on ne la connaît pas. */
export function HorsPage({ sorte, titre, texte, lien, teinte }: { sorte: keyof typeof ICONES; titre: string; texte: string; lien?: { href: string; nom: string }; teinte?: string }) {
  const routeur = useRouter();
  const [encours, setEncours] = useState(false);
  const Icone = ICONES[sorte];
  return (
    <div className={`pc-app${teinte ? "" : " pc-attend"}`} data-tint={teinte} data-density="comfort">
      <main className="fd-sheet pc-seul">
        <div className="fd-empty" role={sorte === "panne" ? "alert" : undefined}>
          <span className="fd-badge" data-pastel={sorte === "panne" ? 2 : 5} aria-hidden="true"><Icone className="fd-icon" /></span>
          <h1 className="fd-card-title pc-vide-titre">{titre}</h1>
          <p>{texte}</p>
          {sorte === "panne" && (
            <button className="fd-btn fd-btn--inline" type="button" aria-busy={encours} onClick={() => { setEncours(true); routeur.refresh(); setTimeout(() => setEncours(false), 2500); }}>
              {encours ? <span className="fd-spinner" aria-hidden="true" /> : <RefreshCw className="fd-icon" aria-hidden="true" />}Réessayer
            </button>
          )}
          {lien && <Link className="fd-btn fd-btn--inline" href={lien.href}>{lien.nom}</Link>}
        </div>
      </main>
    </div>
  );
}
