/** Les réglages de la Caisse (A05) : moyens de paiement acceptés, fond de caisse, heure de clôture, textes du ticket. */
import { Lock, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { api, messageDe } from "../../api";
import { Tete } from "../../ecrans/Tete";
import { Bouton, Champ, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Bandeau, Echec, enSaisie, lire, nomMoyen, Refus, SansDroit } from "./commun";
import type { ReglagesVus } from "./formes";
import { MOYENS } from "./formes";

export function ReglagesCaisse() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ReglagesVus>("GET", `${base}/caisse/reglages`), [base]);
  const [moyens, setMoyens] = useState<string[]>([]);
  const [fond, setFond] = useState("");
  const [heure, setHeure] = useState("");
  const [entete, setEntete] = useState("");
  const [pied, setPied] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [vu, setVu] = useState(false);
  const charge = etat.phase === "pret" ? etat.donnees : null;
  useEffect(() => {
    if (!charge) return;
    setMoyens(charge.moyens); setFond(enSaisie(charge.fondDeCaisse)); setHeure(charge.heureCloture); setEntete(charge.entete); setPied(charge.pied);
  }, [charge]);

  const tete = <Tete titre="Réglages de la caisse" sous="Moyens de paiement, fond de caisse et ticket" />;
  if (!peut("caisse.voir")) return <>{tete}<SansDroit quoi="les réglages de la caisse" /></>;
  if (etat.phase === "erreur") return <>{tete}<Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages de la caisse" /></>;
  if (etat.phase === "chargement") return <>{tete}<Attente quoi="des réglages" lignes={4} /></>;

  const peutRegler = peut("caisse.regler");
  const fondValeur = lire(fond);
  const erreurFond = fondValeur === null ? "Indiquez un montant comme 150,00." : undefined;
  const erreurHeure = /^([01]\d|2[0-3]):[0-5]\d$/.test(heure) ? undefined : "Indiquez l’heure sous la forme 04:00.";
  const erreurMoyens = moyens.length === 0 ? "Gardez au moins un moyen de paiement." : undefined;
  const bascule = (m: string) => setMoyens((ms) => ms.includes(m) ? ms.filter((x) => x !== m) : MOYENS.filter((x) => x === m || ms.includes(x)));

  const enregistrer = async () => {
    setVu(true);
    if (erreurFond || erreurHeure || erreurMoyens) return;
    setOccupe(true); setRefus(null);
    try {
      await api("PUT", `${base}/caisse/reglages`, { moyens, fondDeCaisse: fondValeur, heureCloture: heure, entete: entete.trim(), pied: pied.trim() });
      await recharger(); dire("Les réglages de la caisse sont enregistrés."); setVu(false);
    } catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
  };

  return (
    <>
      {tete}
      <form className="st-col st-col--large cs-page cs-form" onSubmit={(e) => { e.preventDefault(); void enregistrer(); }} noValidate>
        <Bandeau conformite={charge?.conformite} />
        {!peutRegler && <div className="fd-banner" role="note"><Ic i={Lock} /><div className="fd-banner-main"><b>Lecture seule</b><span>Votre rôle ne permet pas de régler la caisse. Demandez au gérant de le faire, ou de vous donner ce droit.</span></div></div>}
        <fieldset className="cs-fiche" disabled={!peutRegler}>
          <legend className="fd-section-title">Moyens de paiement acceptés</legend>
          <div className="fd-pills" role="group" aria-label="Moyens de paiement acceptés">
            {MOYENS.map((m) => <button type="button" className="fd-pill st-cible" key={m} aria-pressed={moyens.includes(m)} onClick={() => bascule(m)}>{nomMoyen(m)}</button>)}
          </div>
          {vu && erreurMoyens && <span className="fd-error" role="alert">{erreurMoyens}</span>}
          <div className="fd-form cs-champs">
            <Champ id="rg-fond" libelle="Fond de caisse proposé (€)" valeur={fond} onChange={setFond} erreur={erreurFond} inputMode="decimal" autoComplete="off" aide="Proposé à l’ouverture d’une session." />
            <Champ id="rg-heure" libelle="Heure de clôture" valeur={heure} onChange={setHeure} erreur={vu ? erreurHeure : undefined} inputMode="numeric" autoComplete="off" aide="Sous la forme 04:00." />
          </div>
          <div className="fd-form cs-champs">
            <Champ id="rg-entete" libelle="Texte en haut du ticket" valeur={entete} onChange={setEntete} autoComplete="off" aide="Par exemple un slogan ou un numéro de téléphone." />
            <Champ id="rg-pied" libelle="Texte en bas du ticket" valeur={pied} onChange={setPied} autoComplete="off" aide="Par exemple « Merci de votre visite »." />
          </div>
          <Refus>{refus}</Refus>
          {peutRegler && <div className="st-line"><Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>{!occupe && <Ic i={Save} />}Enregistrer les réglages</Bouton></div>}
        </fieldset>
      </form>
    </>
  );
}
