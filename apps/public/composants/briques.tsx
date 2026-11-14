"use client";
import { Utensils } from "lucide-react";
/** Les briques communes aux écrans des clients : fenêtre, haut d'écran, pied fixe, avatar, bandeau de connexion. */
import { ChevronLeft, RefreshCw, WifiOff } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { heure, initiales, pastelDe } from "@/lib/texte";
import { useTable } from "./Table";

/** Une fenêtre qui monte du bas : l'élément natif <dialog>, donc Échap et le piège du focus marchent tout seuls. */
export function Fenetre({ ouverte, fermer, titre, children }: { ouverte: boolean; fermer: () => void; titre: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouverte && !d.open) d.showModal();
    if (!ouverte && d.open) d.close();
  }, [ouverte]);
  return (
    <dialog ref={ref} className="fd-dialog fd-dialog--sheet pc-fenetre" aria-labelledby={id} onClose={fermer}
      onClick={(e) => { if (e.target === ref.current) fermer(); }}>
      {ouverte && (
        <div className="fd-dialog-body">
          <h2 className="fd-dialog-title" id={id}>{titre}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** Le rond d'une personne : son initiale sur un pastel, avec son nom pour les lecteurs d'écran. */
export function Avatar({ nom, moi }: { nom: string | null; moi?: boolean }) {
  // sans prénom : le plat a été saisi par un serveur, pour la table. Une icône, jamais un caractère à la place.
  const texte = nom ? (moi ? `Vous (${nom})` : nom) : "Pour la table";
  return (
    <span className="fd-avatar pc-avatar-sm" data-pastel={nom ? pastelDe(nom) : undefined} role="img" aria-label={texte} title={texte}>
      {nom ? nom.charAt(0).toUpperCase() : <Utensils aria-hidden="true" width={14} height={14} />}
    </span>
  );
}

/** Le rond du restaurant : ses initiales, à l'encre de sa teinte. */
export function Enseigne() {
  const { carte } = useTable();
  return <span className="fd-avatar pc-enseigne" aria-hidden="true">{initiales(carte.restaurant.nom)}</span>;
}

/** Le haut teinté d'un écran : un retour, une mention à droite, puis un titre ou un grand montant. */
export function Haut({ retour, retourNom, droite, titre, grand, sous, children }: { retour?: string; retourNom?: string; droite?: ReactNode; titre?: string; grand?: string; sous?: ReactNode; children?: ReactNode }) {
  return (
    <header className="fd-screen-top">
      <div className="pc-line pc-entre">
        {retour ? <Link className="fd-round pc-retour" href={retour} aria-label={retourNom}><ChevronLeft className="fd-icon" aria-hidden="true" /></Link> : <Enseigne />}
        {droite}
      </div>
      {titre && <h1 className="fd-screen-title pc-haut-titre">{titre}</h1>}
      {grand && <h1 className="fd-hero pc-haut-titre">{grand}</h1>}
      {sous && <div className="fd-label">{sous}</div>}
      {children}
    </header>
  );
}

/** Le pied fixe d'un écran : le bouton principal, toujours sous le pouce. */
export function Pied({ ligne, children }: { ligne?: boolean; children: ReactNode }) {
  return <div className={`pc-pied${ligne ? " is-row" : ""}`}>{children}</div>;
}

/** Dit que la connexion est coupée, et depuis quand la carte n'a pas été relue. */
export function BandeauConnexion() {
  const { enLigne, carteLe, recharger } = useTable();
  if (enLigne) return null;
  return (
    <div className="fd-banner fd-banner--warning" role="status">
      <WifiOff className="fd-icon" aria-hidden="true" />
      <div className="fd-banner-main">
        <b>La connexion est coupée.</b>
        <span>{carteLe ? `Vous voyez les informations de ${heure(carteLe)}. ` : ""}Nous essayons de la rétablir.</span>
        <div className="pc-banner-action"><button className="fd-btn fd-btn--small" type="button" onClick={() => void recharger()}><RefreshCw className="fd-icon" aria-hidden="true" />Réessayer</button></div>
      </div>
    </div>
  );
}

/** La seule mention de Feedy côté clients. */
export function Propulse() {
  return <p className="fd-powered">Propulsé par <img src="/logo-feedy.svg" alt="feedy" /></p>;
}
