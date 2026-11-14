/** Réglages : l'établissement ouvert, la teinte de l'équipe, la session. Les autres réglages viendront avec leurs écrans. */
import { LogOut } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../api";
import { Ic, useDire } from "../outils";
import { useEtablissement, useSession } from "../session";
import { Tete } from "./Tete";

/** Les douze teintes du système, dans l'ordre de tokens.css. */
const TEINTES: [string, string][] = [["givre", "Givre"], ["rose", "Rose"], ["sauge", "Sauge"], ["lilas", "Lilas"], ["beurre", "Beurre"], ["peche", "Pêche"], ["lagon", "Lagon"], ["sable", "Sable"], ["olive", "Olive"], ["ambre", "Ambre"], ["brique", "Brique"], ["sapin", "Sapin"]];

export function Reglages() {
  const { etat, choisirEtablissement, choisirCompte, rafraichir, deconnecter } = useSession();
  const { etablissement, base, peut } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  if (etat.phase !== "prete") return null;
  const compte = etat.comptes.find((c) => c.membreId === etat.contexte.membreId);
  const nomTeinte = TEINTES.find(([cle]) => cle === etablissement.teinteEquipe)?.[1] ?? etablissement.teinteEquipe;

  const teinter = async (cle: string) => {
    if (cle === etablissement.teinteEquipe || occupe) return;
    setOccupe(true);
    try {
      await api("PATCH", base, { teinteEquipe: cle });
      await rafraichir();
      dire("La teinte est changée pour toute l’équipe.");
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };

  return (
    <>
      <Tete titre="Réglages" sous={etablissement.nom} />
      <div className="st-col st-col--large st-bloc st-etroit">
        {(etat.etablissements.length > 1 || etat.comptes.length > 1) && (
          <div className="fd-form">
            {etat.comptes.length > 1 && (
              <div className="fd-field">
                <label htmlFor="compte">Restaurant</label>
                <select className="fd-input" id="compte" value={compte?.compteId ?? ""} onChange={(e) => void choisirCompte(e.target.value).catch((err) => dire(messageDe(err), { alerte: true }))}>
                  {etat.comptes.map((c) => <option key={c.compteId} value={c.compteId}>{c.nom}</option>)}
                </select>
              </div>
            )}
            {etat.etablissements.length > 1 && (
              <div className="fd-field">
                <label htmlFor="etablissement">Établissement ouvert</label>
                <select className="fd-input" id="etablissement" value={etablissement.id} onChange={(e) => choisirEtablissement(e.target.value)}>
                  {etat.etablissements.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
                </select>
              </div>
            )}
          </div>
        )}

        <div>
          <h2 className="fd-section-title st-bloc-titre">Teinte de l’équipe</h2>
          <div className="st-swatches" role="group" aria-label="Teinte de l’équipe">
            {TEINTES.map(([cle, nom]) => (
              <button type="button" className="fd-swatch" key={cle} data-tint={cle} data-tip={nom} aria-label={nom} aria-pressed={cle === etablissement.teinteEquipe} disabled={!peut("etablissements.modifier")} onClick={() => void teinter(cle)} />
            ))}
          </div>
          <p className="fd-caption st-note">Teinte choisie : {nomTeinte}. C’est la couleur du haut des écrans de votre équipe. La carte de vos clients a sa propre teinte.</p>
        </div>

        <div>
          <h2 className="fd-section-title st-bloc-titre">Session</h2>
          <div className="fd-card">
            <div className="fd-setting">
              <span className="st-setting-texte"><b>{etat.nom}</b><span className="fd-caption">Connecté à {compte?.nom ?? etablissement.nom}</span></span>
              <button type="button" className="fd-btn fd-btn--small" onClick={() => void deconnecter()}><Ic i={LogOut} />Se déconnecter</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
