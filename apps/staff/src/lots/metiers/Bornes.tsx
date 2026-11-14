/** Borne de commande (A46), côté gérant : les bornes (ajout, hors service, adresse) et leurs réglages. */
import { Check, Plus, PowerOff, TabletSmartphone, Wifi, WifiOff } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Copier, Echec, NBSP, Onglets, PasDroit, pluriel, Refus } from "./commun";
import type { BorneVue, ReglagesBorne } from "./formes";

const ONGLETS = [["bornes", "Bornes"], ["reglages", "Réglages"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Bornes() {
  const { peut } = useEtablissement();
  const [onglet, setOnglet] = useState<Onglet>("bornes");
  return (
    <>
      <Tete titre="Bornes de commande" sous="Vos clients commandent et paient debout" />
      <Onglets liste={ONGLETS} valeur={onglet} onChange={setOnglet} nom="Bornes de commande" />
      {onglet === "bornes" ? <Liste gere={peut("borne.gerer")} /> : <Reglages gere={peut("borne.gerer")} />}
    </>
  );
}

const ETAT = { "en-ligne": [Wifi, "En ligne", "fd-tag--positive"], "hors-ligne": [WifiOff, "Hors ligne", "fd-tag--warning"], "jamais-connectee": [WifiOff, "Pas encore connectée", ""] } as const;

function Liste({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<BorneVue[]>("GET", `${base}/bornes`), [base]);
  const [ajout, setAjout] = useState(false);
  const [service, setService] = useState<BorneVue | null>(null);
  const dire = useDire();
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les bornes" app="borne" />;
  if (etat.phase === "chargement") return <Attente quoi="des bornes" lignes={3} />;
  const remettre = async (b: BorneVue) => {
    setOccupe(b.id);
    try { await api("PUT", `${base}/bornes/${b.id}/service`, { horsService: false }); await recharger(); dire(`${b.nom} est de nouveau en service.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <>
      {gere && <div className="mt-actions st-bloc"><Bouton classe="fd-btn--small" onClick={() => setAjout(true)}><Ic i={Plus} />Ajouter une borne</Bouton></div>}
      {etat.donnees.length === 0 ? (
        <Vide icone={TabletSmartphone} pastel={4} titre="Aucune borne">
          Ajoutez une borne, puis ouvrez son adresse sur la tablette ou l’écran de la borne : l’appareil est reconnu par ce lien, sans compte.
        </Vide>
      ) : (
        <div role="list" aria-label="Bornes" className="st-bloc">
          {etat.donnees.map((b) => {
            const [icone, mot, classe] = ETAT[b.etat];
            return (
              <div className="fd-row mt-row" role="listitem" key={b.id}>
                <span className="fd-row-main">
                  <span className="fd-row-title st-titre-souple">{b.nom}</span>
                  <span className="st-line st-line--serre">
                    <span className={`fd-tag ${classe}`.trim()}><Ic i={icone} />{mot}</span>
                    {b.horsService && <span className="fd-tag fd-tag--warning"><Ic i={PowerOff} />Hors service</span>}
                    <span className="fd-caption">{pluriel(b.commandesDuJour, "commande payée", "commandes payées")} sur 24{NBSP}h</span>
                  </span>
                  {b.horsService && b.message && <span className="fd-caption">Message affiché : {b.message}</span>}
                  <span className="fd-caption mt-adresse">{b.adresse}</span>
                </span>
                <span className="fd-row-end mt-ligne-fin">
                  <Copier texte={b.adresse} libelle="Copier l’adresse" />
                  {gere && (b.horsService
                    ? <Bouton classe="fd-btn--small" occupe={occupe === b.id} onClick={() => void remettre(b)}><Ic i={Check} />Remettre en service</Bouton>
                    : <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setService(b)}>Mettre hors service</Bouton>)}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {!gere && <PasDroit>Votre rôle permet de voir les bornes, pas de les modifier.</PasDroit>}
      {ajout && <AjouterBorne onFermer={() => setAjout(false)} onFait={recharger} />}
      {service && <HorsService borne={service} onFermer={() => setService(null)} onFait={recharger} />}
    </>
  );
}

function AjouterBorne({ onFermer, onFait }: { onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!nom.trim()) { setErreur("Donnez un nom à la borne, par exemple « Borne de l’entrée »."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/bornes`, { nom: nom.trim() }); await onFait(); dire("La borne est ajoutée. Copiez son adresse pour l’ouvrir sur l’appareil."); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter une borne" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter</Bouton></>}>
      <Champ id="borne-nom" libelle="Nom de la borne" valeur={nom} onChange={(v) => { setNom(v); setErreur(undefined); }} erreur={erreur} placeholder="Borne de l’entrée" autoComplete="off" autoFocus />
    </Fenetre>
  );
}

function HorsService({ borne, onFermer, onFait }: { borne: BorneVue; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true);
    try { await api("PUT", `${base}/bornes/${borne.id}/service`, { horsService: true, ...(message.trim() ? { message: message.trim() } : {}) }); await onFait(); dire(`${borne.nom} est hors service.`); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Mettre « ${borne.nom} » hors service`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Mettre hors service</Bouton></>}>
      <Champ id="borne-msg" libelle="Message pour les clients" valeur={message} onChange={setMessage} placeholder="Commandez au comptoir, merci." autoComplete="off" aide="Facultatif. Sans message, la borne renvoie les clients au comptoir." />
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

function Reglages({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ReglagesBorne>("GET", `${base}/bornes/reglages`), [base]);
  const [brouillon, setBrouillon] = useState<{ langues: string; inactivite: string } | null>(null);
  const [erreur, setErreur] = useState<{ inactivite?: string; langues?: string; lieu?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages des bornes" app="borne" />;
  if (etat.phase === "chargement") return <Attente quoi="des réglages" lignes={3} />;
  const r = etat.donnees;
  const v = brouillon ?? { langues: r.langues.join(", "), inactivite: String(r.inactiviteSecondes) };

  const envoyer = async (corps: Partial<ReglagesBorne>, message: string) => {
    setOccupe(true); setErreur({});
    try { await api("PUT", `${base}/bornes/reglages`, corps); await recharger(); setBrouillon(null); dire(message); }
    catch (e) { setErreur({ autre: messageDe(e) }); } finally { setOccupe(false); }
  };
  const lieu = async (cle: "surPlace" | "aEmporter", valeur: boolean) => {
    const autre = cle === "surPlace" ? r.aEmporter : r.surPlace;
    if (!valeur && !autre) { setErreur({ lieu: "La borne doit proposer au moins « sur place » ou « à emporter »." }); return; }
    await envoyer({ [cle]: valeur }, "Les réglages de la borne sont enregistrés.");
  };
  const enregistrer = async () => {
    const langues = v.langues.split(/[,\s]+/).map((l) => l.trim().toLowerCase()).filter(Boolean);
    const e: typeof erreur = {};
    if (langues.some((l) => !/^[a-z]{2}$/.test(l))) e.langues = "Une langue s’écrit avec deux lettres, par exemple « en ».";
    if (!/^\d+$/.test(v.inactivite.trim()) || Number(v.inactivite) < 15 || Number(v.inactivite) > 600) e.inactivite = "Le délai va de 15 à 600 secondes.";
    setErreur(e);
    if (Object.keys(e).length) return;
    await envoyer({ langues, inactiviteSecondes: Number(v.inactivite) }, "Les réglages de la borne sont enregistrés.");
  };
  return (
    <div className="st-bloc st-col">
      <fieldset className="mt-fiche st-col" disabled={!gere || occupe}>
        <label className="fd-setting">
          <span className="st-setting-texte"><b>Suggestions</b><span className="fd-caption">Propose des plats souvent commandés avec ceux du panier</span></span>
          <input className="fd-switch" type="checkbox" role="switch" checked={r.suggestions} onChange={(e) => void envoyer({ suggestions: e.target.checked }, e.target.checked ? "La borne fera des suggestions." : "La borne ne fera plus de suggestions.")} />
        </label>
        <label className="fd-setting">
          <span className="st-setting-texte"><b>Sur place</b><span className="fd-caption">Le client mange au restaurant</span></span>
          <input className="fd-switch" type="checkbox" role="switch" checked={r.surPlace} onChange={(e) => void lieu("surPlace", e.target.checked)} />
        </label>
        <label className="fd-setting">
          <span className="st-setting-texte"><b>À emporter</b><span className="fd-caption">Le client repart avec sa commande</span></span>
          <input className="fd-switch" type="checkbox" role="switch" checked={r.aEmporter} onChange={(e) => void lieu("aEmporter", e.target.checked)} />
        </label>
        <Refus>{erreur.lieu}</Refus>
      </fieldset>
      <form onSubmit={(ev) => { ev.preventDefault(); void enregistrer(); }} noValidate>
        <fieldset className="mt-fiche st-col" disabled={!gere || occupe}>
          <div className="fd-form">
            <Champ id="bo-inact" libelle="Retour à l’accueil après, en secondes" type="number" min={15} max={600} inputMode="numeric" valeur={v.inactivite} onChange={(t) => { setBrouillon({ ...v, inactivite: t }); setErreur({}); }} erreur={erreur.inactivite} aide="Sans geste du client, la borne vide le panier et revient à l’accueil." />
            <Champ id="bo-langues" libelle="Langues proposées en plus" valeur={v.langues} onChange={(t) => { setBrouillon({ ...v, langues: t }); setErreur({}); }} erreur={erreur.langues} placeholder="en, es" autoComplete="off" aide="Deux lettres par langue, séparées par une virgule. Les traductions viennent de la Carte." />
          </div>
          <Refus>{erreur.autre}</Refus>
        </fieldset>
        {gere ? <Bouton type="submit" classe="st-bloc" occupe={occupe}>Enregistrer</Bouton> : <PasDroit>Votre rôle permet de lire ces réglages, pas de les changer.</PasDroit>}
      </form>
    </div>
  );
}
