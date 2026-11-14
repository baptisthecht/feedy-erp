/** L'en-tête d'un écran (fd-app-head) et les états de page partagés par la Carte et les Ingrédients. */
import { CloudOff, List, type LucideIcon, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { api, type ErreurApi, messageDe } from "../api";
import { Bouton, Ic, useDire } from "../outils";
import { useEtablissement } from "../session";

export function Tete({ titre, sous, children }: { titre: string; sous?: ReactNode; children?: ReactNode }) {
  useEffect(() => { document.title = `${titre} · Feedy`; }, [titre]);
  return (
    <div className="fd-app-head">
      <div>
        {sous && <div className="fd-caption st-fil">{sous}</div>}
        <h1 className="fd-screen-title">{titre}</h1>
      </div>
      {children && <div className="st-line st-tete-actions">{children}</div>}
    </div>
  );
}

export function Vide({ icone, pastel, titre, children, actions, apres }: { icone: LucideIcon; pastel: number; titre: string; children: ReactNode; actions?: ReactNode; apres?: ReactNode }) {
  return (
    <div className="fd-empty st-vide">
      <span className="fd-badge" data-pastel={pastel} aria-hidden="true"><Ic i={icone} /></span>
      <b>{titre}</b>
      <p>{children}</p>
      {actions && <div className="st-line">{actions}</div>}
      {apres}
    </div>
  );
}

/** Les apps qu'un écran peut proposer d'activer : leur nom avec l'article, et ce qu'elles apportent. */
const APPS: Record<string, { nom: string; titre: string; fait: string; texte: string }> = {
  carte: { nom: "la Carte", titre: "La Carte n’est pas encore activée", fait: "La Carte est activée. Vous pouvez ajouter vos plats.", texte: "La Carte réunit tout ce que votre restaurant vend : les plats, leurs prix, leurs ingrédients et les ruptures. Activez-la pour commencer." },
  materiel: { nom: "le Matériel", titre: "Le Matériel n’est pas encore activé", fait: "Le Matériel est activé. Vous pouvez ajouter vos appareils.", texte: "Le Matériel réunit les appareils de votre restaurant : imprimantes, écrans de cuisine, tablettes et téléphones. Activez-le pour les ajouter." },
  import: { nom: "l’Import", titre: "L’Import n’est pas encore activé", fait: "L’Import est activé. Vous pouvez déposer votre carte.", texte: "L’Import lit votre carte et vous propose ses plats, pour ne pas tout ressaisir. Activez-le pour commencer." },
};

/** Le chargement a échoué. Si c'est parce que l'app n'est pas activée dans l'établissement, on propose de l'activer (avec ce dont elle a besoin). */
export function Echec({ erreur, recharger }: { erreur: ErreurApi; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

  const cle = typeof erreur.detail?.app === "string" ? erreur.detail.app : "carte";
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
      <Vide icone={List} pastel={2} titre={app.titre}
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={activer}>Activer {app.nom}</Bouton>}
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
