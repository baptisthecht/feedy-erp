/** Les apps de l'établissement (activer, couper) et la session : quel restaurant est ouvert, se déconnecter. */
import { Check, LogOut, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { api, type AppVue, ErreurApi, messageDe } from "../../api";
import { Bouton, enumerer, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { Cadre, Squelette } from "./commun";

export function Compte() {
  const { etat, choisirEtablissement, choisirCompte, deconnecter } = useSession();
  const { etablissement, base, peut } = useEtablissement();
  const dire = useDire();
  const [charge, recharger] = useCharge(() => api<AppVue[]>("GET", `${base}/apps`), [base]);
  const [enCours, setEnCours] = useState<string | null>(null);
  /** Le refus d'une app, affiché sous sa ligne jusqu'au geste suivant. */
  const [refus, setRefus] = useState<{ cle: string; message: string } | null>(null);
  const [manquantes, setManquantes] = useState<{ app: AppVue; message: string; noms: string[] } | null>(null);
  if (etat.phase !== "prete") return null;
  const compte = etat.comptes.find((c) => c.membreId === etat.contexte.membreId);
  const peutModifier = peut("etablissements.modifier");
  const apps = charge.phase === "pret" ? charge.donnees : [];
  const nomDe = (cle: string) => apps.find((a) => a.cle === cle)?.nom ?? cle;

  const activer = async (app: AppVue, avecCeQuIlFaut = false) => {
    setEnCours(app.cle); setRefus(null);
    try {
      const { activees } = await api<{ activees: string[] }>("POST", `${base}/apps/${app.cle}`, avecCeQuIlFaut ? { avecCeQuIlFaut: true } : {});
      await recharger();
      dire(activees.length > 1 ? `Activées : ${enumerer(activees.map(nomDe))}.` : `L’app ${app.nom} est activée.`);
    } catch (e) {
      if (e instanceof ErreurApi && e.code === "apps-manquantes" && Array.isArray(e.detail?.manquent)) setManquantes({ app, message: e.message, noms: (e.detail.manquent as string[]).map(nomDe) });
      else setRefus({ cle: app.cle, message: messageDe(e) });
    } finally { setEnCours(null); }
  };
  const couper = async (app: AppVue) => {
    setEnCours(app.cle); setRefus(null);
    try {
      await api("DELETE", `${base}/apps/${app.cle}`);
      await recharger();
      dire(`L’app ${app.nom} est coupée. Ses données sont gardées.`);
    } catch (e) { setRefus({ cle: app.cle, message: messageDe(e) }); } finally { setEnCours(null); }
  };

  return (
    <Cadre onglet="compte" titre="Apps et session">
      <div className="st-cols st-cols--deux">
        <div>
          <div className="fd-section-header"><h2>Apps de l’établissement</h2>{charge.phase === "pret" && <span className="fd-caption">{apps.filter((a) => a.active).length} activées sur {apps.length}</span>}</div>
          {charge.phase === "chargement" ? <Squelette quoi="des apps" /> : charge.phase === "erreur" ? (
            <div className="fd-banner fd-banner--alert st-banner" role="alert">
              <Ic i={TriangleAlert} />
              <div className="fd-banner-main"><b>La liste des apps ne s’est pas chargée.</b><span>{charge.erreur.message}</span></div>
              <button type="button" className="fd-btn fd-btn--small" onClick={() => void recharger()}>Réessayer</button>
            </div>
          ) : (
            <div role="list" aria-label="Apps de l’établissement">
              {apps.map((a) => (
                <div className="fd-row st-ing" role="listitem" key={a.cle}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{a.nom} {a.active ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Activée</span> : <span className="fd-tag">Coupée</span>}</span>
                    <span className="fd-row-sub st-sub-souple">{a.toujoursActive ? "Fait partie du socle : toujours activée." : a.besoinDe.length ? `A besoin de : ${enumerer(a.besoinDe.map(nomDe))}.` : "Ne dépend d’aucune autre app."}</span>
                    {refus?.cle === a.cle && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus.message}</span>}
                  </span>
                  {!a.toujoursActive && peutModifier && (
                    <Bouton classe="fd-btn--small" occupe={enCours === a.cle} disabled={enCours !== null} aria-label={`${a.active ? "Couper" : "Activer"} ${a.nom}`} onClick={() => void (a.active ? couper(a) : activer(a))}>{a.active ? "Couper" : "Activer"}</Bouton>
                  )}
                </div>
              ))}
            </div>
          )}
          <p className="fd-caption st-note">Couper une app ne supprime rien : ses données reviennent quand vous la réactivez.</p>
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

      {manquantes && (
        <Fenetre titre={`Activer l’app ${manquantes.app.nom}`} onFermer={() => setManquantes(null)} onValider={() => { const { app } = manquantes; setManquantes(null); void activer(app, true); }}
          actions={<><Bouton classe="fd-btn--secondary" onClick={() => setManquantes(null)}>Annuler</Bouton><Bouton type="submit">{manquantes.noms.length > 1 ? `Activer les ${manquantes.noms.length + 1} apps` : "Activer les deux"}</Bouton></>}>
          <p>{manquantes.message}</p>
          <p>Seront activées : {enumerer([...manquantes.noms, manquantes.app.nom])}.</p>
        </Fenetre>
      )}
    </Cadre>
  );
}
