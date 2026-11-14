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

/** Le chargement a échoué. Si c'est parce que la Carte n'est pas activée dans l'établissement, on propose de l'activer. */
export function Echec({ erreur, recharger }: { erreur: ErreurApi; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

  if (erreur.code === "app-coupee") {
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try {
        await api("POST", `${base}/apps/carte`, {});
        await recharger();
        dire("La Carte est activée. Vous pouvez ajouter vos plats.");
      } catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={List} pastel={2} titre="La Carte n’est pas encore activée"
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={activer}>Activer la Carte</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        La Carte réunit tout ce que votre restaurant vend : les plats, leurs prix, leurs ingrédients et les ruptures. Activez-la pour commencer.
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
