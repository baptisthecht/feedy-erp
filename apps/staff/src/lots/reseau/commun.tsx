/** Ce que les écrans de ce lot partagent : les états d'une page (sans droit, app pas activée, panne), l'attente, la copie dans le presse-papiers, quelques mots. */
import { Check, CloudOff, Copy, Lock, Power, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { api, type ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useDire } from "../../outils";
import { useEtablissement } from "../../session";

export const NBSP = " ";
export const pluriel = (n: number, un: string, plusieurs: string) => `${n.toLocaleString("fr-FR")}${NBSP}${n > 1 ? plusieurs : un}`;
/** Des minutes en heures lisibles : 450 devient « 7 h 30 ». */
export const ecrireDuree = (minutes: number) => `${Math.floor(minutes / 60)}${NBSP}h${NBSP}${String(minutes % 60).padStart(2, "0")}`;
/** Un taux en centièmes de pourcent : 2500 devient « 25 % ». */
export const ecrireTaux = (bp: number) => `${(bp / 100).toLocaleString("fr-FR")}${NBSP}%`;
export const saisieTaux = (bp: number) => (bp / 100).toString().replace(".", ",");
export const lireNombre = (t: string) => Number(t.trim().replace(",", "."));

const APPS: Record<string, { nom: string; titre: string; fait: string; texte: string }> = {
  paie: { nom: "la Paie", titre: "La Paie n’est pas encore activée", fait: "La Paie est activée.", texte: "La Paie prépare les éléments de paie du mois à partir du Pointage, sans ressaisie. Elle ne calcule pas les fiches de paie. Activez-la pour commencer." },
  pointage: { nom: "le Pointage", titre: "Le Pointage n’est pas encore activé", fait: "Le Pointage est activé.", texte: "La Paie s’appuie sur les heures pointées. Activez le Pointage pour continuer." },
  groupe: { nom: "le Groupe", titre: "Le Groupe n’est pas encore activé", fait: "Le Groupe est activé.", texte: "Le Groupe compare vos établissements et copie une carte de l’un à l’autre. Activez-le pour commencer." },
  connexions: { nom: "les Connexions", titre: "Les Connexions ne sont pas encore activées", fait: "Les Connexions sont activées.", texte: "Les Connexions réunissent les services reliés à votre restaurant, les clés d’accès des développeurs et les messages automatiques. Activez-les pour commencer." },
  plateformes: { nom: "les Plateformes de livraison", titre: "Les Plateformes de livraison ne sont pas encore activées", fait: "Les Plateformes de livraison sont activées.", texte: "Les commandes des plateformes arrivent dans Feedy, et votre carte et vos ruptures partent vers elles. Activez-les pour commencer." },
  "marques-virtuelles": { nom: "les Marques virtuelles", titre: "Les Marques virtuelles ne sont pas encore activées", fait: "Les Marques virtuelles sont activées.", texte: "Une marque virtuelle est une enseigne de plus, servie par la même cuisine. Activez-les pour commencer." },
  carte: { nom: "la Carte", titre: "La Carte n’est pas encore activée", fait: "La Carte est activée.", texte: "Cet écran s’appuie sur les plats de la Carte. Activez-la pour continuer." },
};

/** Le chargement a échoué. Sans le droit, on le dit ; si l'app n'est pas activée, on propose de l'activer ; sinon, de réessayer. */
export function EchecReseau({ erreur, recharger, quoi }: { erreur: ErreurApi; recharger: () => Promise<void>; quoi: string }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  if (erreur.statut === 403) return (
    <Vide icone={Lock} pastel={8} titre={`Votre rôle ne permet pas de voir ${quoi}`}>
      Si vous en avez besoin, demandez au gérant de vous donner ce droit : il se règle dans Réglages, puis Équipe et droits.
    </Vide>
  );
  const cle = erreur.code === "app-coupee" && typeof erreur.detail?.app === "string" ? erreur.detail.app : "";
  const app = APPS[cle];
  if (app) {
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
export function Attente({ quoi, lignes = 4 }: { quoi: string; lignes?: number }) {
  return (
    <div className="st-bloc" role="status" aria-label={`Chargement ${quoi}`}>
      {Array.from({ length: lignes }, (_, n) => (
        <div className="fd-row" key={n} aria-hidden="true">
          <span className="fd-row-main rs-attente"><span className="fd-skeleton fd-skeleton--text rs-w40" /><span className="fd-skeleton fd-skeleton--text rs-w60" /></span>
        </div>
      ))}
    </div>
  );
}

export function Refus({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{children}</span>;
}

/** Copie un texte dans le presse-papiers. Si le navigateur refuse, on le dit : le texte reste affiché pour le recopier à la main. */
export function BoutonCopier({ texte, libelle, classe = "" }: { texte: string; libelle: string; classe?: string }) {
  const dire = useDire();
  const [copie, setCopie] = useState(false);
  useEffect(() => { if (!copie) return; const m = setTimeout(() => setCopie(false), 3000); return () => clearTimeout(m); }, [copie]);
  const copier = async () => {
    try { await navigator.clipboard.writeText(texte); setCopie(true); }
    catch { dire("Le navigateur n’a pas permis la copie. Sélectionnez le texte et copiez-le à la main.", { alerte: true }); }
  };
  return <button type="button" className={`fd-btn fd-btn--small ${classe}`.trim()} onClick={() => void copier()}><Ic i={copie ? Check : Copy} />{copie ? "Copié" : libelle}</button>;
}

/** « EUR » devient « € » ; les autres monnaies gardent leur code (« CHF »). */
export const symbole = (monnaie: string) => (monnaie === "EUR" ? "€" : monnaie);
/** Un nombre entier de centimes en saisie : « 22,00 ». */
export const saisieMontant = (centimes: number) => (centimes / 100).toFixed(2).replace(".", ",");
