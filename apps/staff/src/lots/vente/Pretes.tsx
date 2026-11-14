/** Les commandes prêtes, côté équipe (app Écran commande prête) : ce qui est en préparation, ce qui est prêt et attend son client,
    « Retirée » pour la faire disparaître de l'écran de la salle, et à côté l'adresse et les réglages de cet écran. */
import { Check, CookingPot, Monitor, PackageCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useDire } from "../../outils";
import { HorsConnexion, Squelette, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { pluriel } from "../../salle/formes";
import { useEtablissement } from "../../session";
import { Adresse, EchecVente, useMaintenant } from "./commun";
import { type Affichee, minutesDepuis, type PretesVue, type ReglagesEcran } from "./formes";

export function Pretes() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const maintenant = useMaintenant();
  const { etat, recharger, horsLigne } = useVivant(() => api<PretesVue>("GET", `${base}/commandes-pretes`), [base]);
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, bientot);
  const [occupe, setOccupe] = useState<string | null>(null);
  useEffect(() => { const m = setInterval(() => void recharger(), 60000); return () => clearInterval(m); }, [recharger]);

  if (etat.phase === "erreur") return <><Tete titre="Commandes prêtes" /><EchecVente erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase !== "pret") return <><Tete titre="Commandes prêtes" /><div className="st-bloc"><Squelette lignes={5} nom="Chargement des commandes prêtes" /></div></>;

  const v = etat.donnees;
  const peutRetirer = peut("ecran-commande-prete.retirer"), peutRegler = peut("ecran-commande-prete.regler");
  const adresse = `${location.origin}/pretes/${v.jeton}`;
  const nom = (c: Affichee) => `N° ${c.numero}${c.affiche !== String(c.numero) ? `, ${c.affiche}` : ""}`;

  const retirer = async (c: Affichee) => {
    setOccupe(c.id);
    try { await api("POST", `${base}/commandes-pretes/${c.id}/retirer`); await recharger(); dire(`La commande n° ${c.numero} est retirée. Elle a quitté l’écran de la salle.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); await recharger(); } finally { setOccupe(null); }
  };
  const regler = async (m: Partial<ReglagesEcran>, fait: string) => {
    setOccupe("reglages");
    try { await api("PUT", `${base}/commandes-pretes/reglages`, m); await recharger(); dire(fait); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };

  return (
    <>
      <Tete titre="Commandes prêtes" sous="À emporter et au comptoir"><TempsReel coupe={coupe && !horsLigne} /></Tete>
      {horsLigne && <HorsConnexion>Les commandes affichées ne sont plus à jour. Elles se rechargeront au retour du réseau.</HorsConnexion>}
      <div className="st-cols">
        <div className="st-col st-col--large">
          {v.pretes.length + v.enPreparation.length === 0 && (
            <Vide icone={PackageCheck} pastel={1} titre="Aucune commande à emporter en cuisine">
              Les commandes à emporter et au comptoir s’affichent ici dès qu’elles partent en cuisine. Quand un client a pris la sienne, touchez « Retirée ».
            </Vide>
          )}
          {v.pretes.length > 0 && (
            <section aria-label="Prêtes">
              <div className="fd-day"><span>Prêtes, à remettre au client</span><span>{pluriel(v.pretes.length, "commande", "commandes")}</span></div>
              <div role="list">{v.pretes.map((c) => (
                <div className="fd-row" role="listitem" key={c.id}>
                  <span className="fd-badge" data-pastel="1" aria-hidden="true"><Ic i={Check} /></span>
                  <span className="fd-row-main">
                    <span className="fd-row-title">{nom(c)}<span className="fd-tag fd-tag--positive"><Ic i={Check} />Prête</span></span>
                    <span className="fd-row-sub">{c.depuis ? `Prête depuis ${minutesDepuis(c.depuis, maintenant)} min` : "Prête"}</span>
                  </span>
                  {peutRetirer && <Bouton classe="fd-btn--small" occupe={occupe === c.id} aria-label={`Marquer la commande n° ${c.numero} retirée`} onClick={() => void retirer(c)}>Retirée</Bouton>}
                </div>
              ))}</div>
            </section>
          )}
          {v.enPreparation.length > 0 && (
            <section aria-label="En préparation">
              <div className="fd-day"><span>En préparation</span><span>{pluriel(v.enPreparation.length, "commande", "commandes")}</span></div>
              <div role="list">{v.enPreparation.map((c) => (
                <div className="fd-row" role="listitem" key={c.id}>
                  <span className="fd-badge" data-pastel="4" aria-hidden="true"><Ic i={CookingPot} /></span>
                  <span className="fd-row-main">
                    <span className="fd-row-title">{nom(c)}</span>
                    <span className="fd-row-sub">{c.depuis ? `En cuisine depuis ${minutesDepuis(c.depuis, maintenant)} min` : "En cuisine"}</span>
                  </span>
                </div>
              ))}</div>
            </section>
          )}
        </div>

        <aside className="fd-card st-col" aria-labelledby="vt-ecran-titre">
          <div className="st-line"><span className="fd-badge fd-badge--sm" data-pastel="5" aria-hidden="true"><Ic i={Monitor} /></span><h2 className="fd-card-title" id="vt-ecran-titre">L’écran de la salle</h2></div>
          <p className="fd-caption st-note">Ouvrez cette adresse sur une télévision, face à vos clients. Elle se met à jour seule et ne demande pas de se connecter.</p>
          <Adresse adresse={adresse} ouvrir="Ouvrir l’écran" />
          <fieldset className="st-groupe" disabled={!peutRegler || occupe === "reglages"}>
            <div className="fd-setting st-setting-choix">
              <span className="st-setting-texte"><b>Afficher</b><span className="fd-caption">{v.reglages.afficher === "prenom" ? "Le prénom du client, ou le numéro s’il n’en a pas donné" : "Le numéro de la commande"}</span></span>
              <div className="fd-pills" role="group" aria-label="Ce que l’écran affiche">
                <button type="button" className="fd-pill st-cible" aria-pressed={v.reglages.afficher === "numero"} onClick={() => void regler({ afficher: "numero" }, "L’écran affiche maintenant les numéros.")}>Le numéro</button>
                <button type="button" className="fd-pill st-cible" aria-pressed={v.reglages.afficher === "prenom"} onClick={() => void regler({ afficher: "prenom" }, "L’écran affiche maintenant les prénoms.")}>Le prénom</button>
              </div>
            </div>
            <label className="fd-setting">
              <span className="st-setting-texte"><b>Son à l’appel</b><span className="fd-caption">Un signal quand une commande devient prête</span></span>
              <input className="fd-switch" type="checkbox" role="switch" checked={v.reglages.son} onChange={(e) => void regler({ son: e.target.checked }, e.target.checked ? "L’écran sonnera à chaque commande prête." : "L’écran ne sonnera plus.")} />
            </label>
          </fieldset>
          {!peutRegler && <p className="fd-caption st-note">Votre rôle ne permet pas de régler cet écran.</p>}
        </aside>
      </div>
    </>
  );
}
