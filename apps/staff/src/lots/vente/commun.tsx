/** Ce que les écrans de la vente hors de la table partagent : le cadre plein écran, les états de page (app pas activée, sans droit),
    l'adresse à copier, l'heure qui passe. */
import { Check, Copy, ExternalLink, Lock, Power, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Route, Routes } from "react-router";
import { api, type ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useDire } from "../../outils";
import { EchecSalle, Plein } from "../../salle/commun";
import { useEtablissement } from "../../session";

/** Un écran du lot dans le cadre plein écran commun (sans menu). Le chemin de la route finit par « /* » : le cadre commun attend une route fille. */
export function DansPlein({ cuisine, children }: { cuisine?: boolean; children: ReactNode }) {
  return <Routes><Route element={<Plein cuisine={cuisine} />}><Route path="*" element={children} /></Route></Routes>;
}

const APPS: Record<string, { nom: string; active: string; phrase: string }> = {
  "commande-en-ligne": { nom: "La Commande en ligne", active: "La Commande en ligne est activée. Il reste à vérifier ses réglages.", phrase: "La Commande en ligne laisse vos clients commander à emporter ou en livraison, depuis une page à votre nom." },
  "ecran-commande-prete": { nom: "L’Écran commande prête", active: "L’Écran commande prête est activé.", phrase: "L’Écran commande prête affiche en salle les commandes à emporter en préparation et prêtes, sur une télévision." },
  "ecran-du-passe": { nom: "L’Écran du passe", active: "L’Écran du passe est activé.", phrase: "L’Écran du passe montre, table par table, ce qui est prêt et ce qui manque, pour faire partir les plats ensemble." },
};

/** Le chargement a échoué. App pas activée : on propose de l'activer. Droit manquant : on le dit, et à qui le demander. Le reste : comme en salle. */
export function EchecVente({ erreur, recharger }: { erreur: ErreurApi; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const cle = erreur.code === "app-coupee" && typeof erreur.detail?.app === "string" ? erreur.detail.app : null;
  const app = cle ? APPS[cle] : undefined;

  if (cle && app) {
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try {
        await api("POST", `${base}/apps/${cle}`, { avecCeQuIlFaut: true });
        await recharger();
        dire(app.active);
      } catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={Power} pastel={2} titre={`${app.nom} n’est pas encore dans cet établissement`}
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={activer}>Activer {app.nom.charAt(0).toLowerCase() + app.nom.slice(1)}</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        {app.phrase} Activez-la pour commencer : ce dont elle a besoin sera activé avec elle.
      </Vide>
    );
  }
  if (erreur.statut === 403) return (
    <Vide icone={Lock} pastel={7} titre="Cet écran ne vous est pas ouvert">{erreur.message}</Vide>
  );
  return <EchecSalle erreur={erreur} recharger={recharger} />;
}

/** Une adresse à recopier : l'adresse, un bouton pour la copier, un autre pour l'ouvrir. */
export function Adresse({ adresse, ouvrir }: { adresse: string; ouvrir: string }) {
  const dire = useDire();
  const [copiee, setCopiee] = useState(false);
  useEffect(() => { if (!copiee) return; const m = setTimeout(() => setCopiee(false), 3000); return () => clearTimeout(m); }, [copiee]);
  const copier = async () => {
    try { await navigator.clipboard.writeText(adresse); setCopiee(true); dire("L’adresse est copiée."); }
    catch { dire("L’adresse n’a pas pu être copiée. Sélectionnez-la et copiez-la à la main.", { alerte: true }); }
  };
  return (
    <div className="vt-adresse">
      <span className="vt-adresse-texte">{adresse}</span>
      <div className="st-line">
        <button type="button" className="fd-btn fd-btn--small" onClick={() => void copier()}><Ic i={copiee ? Check : Copy} />{copiee ? "Adresse copiée" : "Copier l’adresse"}</button>
        <a className="fd-btn fd-btn--small" href={adresse} target="_blank" rel="noreferrer"><Ic i={ExternalLink} />{ouvrir}</a>
      </div>
    </div>
  );
}

/** L'heure qui passe, relue toutes les trente secondes. */
export function useMaintenant(): Date {
  const [d, setD] = useState(() => new Date());
  useEffect(() => { const m = setInterval(() => setD(new Date()), 30000); return () => clearInterval(m); }, []);
  return d;
}
