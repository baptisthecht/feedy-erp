/** La Corbeille des plats (app Carte) : un plat retiré de la carte n'est jamais effacé d'un geste, il se restaure ici. */
import { RotateCcw, Trash2, Utensils } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, messageDe, type PlatCorbeille } from "../api";
import { Bouton, Ic, useCharge, useDire } from "../outils";
import { useEtablissement } from "../session";
import { ecrireMoment } from "./reglages/commun";
import { Echec, Tete, Vide } from "./Tete";

export function Corbeille() {
  const { base } = useEtablissement();
  const dire = useDire();
  const [charge, recharger] = useCharge(() => api<PlatCorbeille[]>("GET", `${base}/carte/corbeille`), [base]);
  const [enCours, setEnCours] = useState<string | null>(null);
  const fil = <><Link to="/carte">Carte</Link>, Corbeille</>;

  const restaurer = async (p: PlatCorbeille) => {
    setEnCours(p.id);
    try {
      await api("POST", `${base}/carte/corbeille/${p.id}/restaurer`);
      await recharger();
      dire(`« ${p.nom} » est de retour sur votre carte, comme avant.`);
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setEnCours(null); }
  };

  if (charge.phase === "erreur") return <><Tete titre="Corbeille" sous={fil} /><Echec erreur={charge.erreur} recharger={recharger} /></>;
  const plats = charge.phase === "pret" ? charge.donnees : [];
  const sous = charge.phase === "chargement" ? fil : <>{fil}. {plats.length === 0 ? "Aucun plat" : plats.length === 1 ? "1 plat" : `${plats.length} plats`}</>;

  return (
    <>
      <Tete titre="Corbeille" sous={sous}><Link className="fd-btn fd-btn--small" to="/carte">Revenir à la carte</Link></Tete>
      {charge.phase === "chargement" ? (
        <div className="st-bloc" role="status" aria-label="Chargement de la Corbeille">
          {[0, 1, 2].map((n) => (
            <div className="fd-row" key={n} aria-hidden="true"><span className="fd-skeleton fd-skeleton--badge" /><span className="fd-row-main"><span className="fd-skeleton fd-skeleton--text" style={{ width: "40%" }} /></span></div>
          ))}
        </div>
      ) : plats.length === 0 ? (
        <Vide icone={Trash2} pastel={7} titre="La Corbeille est vide" actions={<Link className="fd-btn fd-btn--inline" to="/carte">Revenir à la carte</Link>}>
          Un plat mis à la Corbeille n’est plus sur votre carte, mais il reste ici : vous pouvez l’en ressortir quand vous voulez.
        </Vide>
      ) : (
        <div className="st-bloc" role="list" aria-label="Plats dans la Corbeille">
          {plats.map((p) => (
            <div className="fd-row st-ing" role="listitem" key={p.id}>
              <span className="fd-badge" data-pastel="7" aria-hidden="true"><Ic i={Utensils} /></span>
              <span className="fd-row-main"><span className="fd-row-title">{p.nom}</span><span className="fd-row-sub">Mis à la Corbeille {ecrireMoment(p.supprimeLe).replace(/^./, (c) => c.toLowerCase())}</span></span>
              <Bouton classe="fd-btn--small" occupe={enCours === p.id} disabled={enCours !== null} onClick={() => void restaurer(p)} aria-label={`Restaurer ${p.nom}`}><Ic i={RotateCcw} />Restaurer</Bouton>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
