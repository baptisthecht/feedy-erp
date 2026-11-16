/** Le socle et les neuf apps de l'établissement (par l'abonnement), et la session : quel restaurant est ouvert, se déconnecter. */
import { LogOut, TriangleAlert } from "lucide-react";
import { api, messageDe } from "../../api";
import { Ic, useCharge, useDire } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { Commencer, ListeDesApps } from "../../lots/complements/Abonnement";
import type { EtatAbonnement } from "../../lots/complements/formes";
import { Cadre, Squelette } from "./commun";

export function Compte() {
  const { etat, choisirEtablissement, choisirCompte, deconnecter } = useSession();
  const { etablissement, base, peut } = useEtablissement();
  const dire = useDire();
  const [charge, recharger] = useCharge(() => api<EtatAbonnement>("GET", `${base}/abonnement`), [base]);
  if (etat.phase !== "prete") return null;
  const compte = etat.comptes.find((c) => c.membreId === etat.contexte.membreId);
  const gere = peut("abonnement.gerer");

  return (
    <Cadre onglet="compte" titre="Apps et session">
      <div className="st-cols st-cols--deux">
        <div>
          <div className="fd-section-header"><h2>Apps de l’établissement</h2></div>
          {charge.phase === "chargement" ? <Squelette quoi="des apps" /> : charge.phase === "erreur" ? (
            <div className="fd-banner fd-banner--alert st-banner" role="alert">
              <Ic i={TriangleAlert} />
              <div className="fd-banner-main"><b>La liste des apps ne s’est pas chargée.</b><span>{charge.erreur.message}</span></div>
              <button type="button" className="fd-btn fd-btn--small" onClick={() => void recharger()}>Réessayer</button>
            </div>
          ) : (
            <>
              {!charge.donnees.commence && (
                <div className="fd-banner st-banner">
                  <div className="fd-banner-main"><b>Votre essai n’a pas commencé.</b><span>{gere ? `Commencez l’essai de ${charge.donnees.essaiJours} jours, sans carte bancaire, pour ajouter des apps.` : "Demandez au gérant de commencer l’essai pour ajouter des apps."}</span></div>
                  {gere && <Commencer onFait={recharger} />}
                </div>
              )}
              <ListeDesApps abo={charge.donnees} gere={gere} onchange={recharger} court />
            </>
          )}
          <p className="fd-caption st-note">Retirer une app ne supprime rien : ses données reviennent quand vous la remettez. Les forfaits et le prix sont dans l’écran Abonnement.</p>
        </div>

        <div className="st-col st-col--large">
          {(etat.etablissements.length > 1 || etat.comptes.length > 1) && (
            <div>
              <h2 className="fd-section-title st-bloc-titre">Restaurant ouvert</h2>
              <div className="st-col">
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
            </div>
          )}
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
      </div>

    </Cadre>
  );
}
