"use client";
/**
 * La file d'attente (A16) : s'inscrire en arrivant, puis suivre sa place depuis son téléphone.
 * Le suivi est gardé sur le téléphone pour retrouver sa place en rouvrant la page. Il n'y a pas de flux pour la file : l'état est relu toutes les 20 secondes.
 */
import { BellRing, CircleCheck, Clock, Hourglass, Info, TriangleAlert, Users, UserX } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { appelApi, ecrireLocal, estCoupure, lireLocal, messageDe, useMonte, useSuivi } from "@/lib/client";
import { compter, duree, heure, NB } from "@/lib/texte";
import { type ApercuFile, type PlaceVue, Refus } from "@/lib/types";
import { Fenetre, Pied, Propulse } from "./briques";
import { MentionOuverture, useAccueil } from "./Accueil";
import { Alerte, Compteur, Coupure, HautResto, useDire } from "./communs";

const cleSuivi = (jeton: string) => `feedy.file.${jeton}`;
const attente = (minutes: number | null) => (minutes === null ? null : minutes <= 0 ? "moins de 5 minutes" : duree(minutes));

export function FileAttente({ apercuInitial }: { apercuInitial: ApercuFile }) {
  const { api, page, jeton } = useAccueil();
  const dire = useDire(), monte = useMonte(), resto = page.restaurant, groupeMax = page.fileDAttente?.groupeMax ?? apercuInitial.groupeMax;
  const [apercu, setApercu] = useState(apercuInitial);
  /** Le suivi gardé sur ce téléphone. « undefined » tant qu'on n'a pas regardé. */
  const [suivi, setSuivi] = useState<string | null | undefined>(undefined);
  const [place, setPlace] = useState<PlaceVue | null>(null);
  const [coupe, setCoupe] = useState(false);
  const [nom, setNom] = useState(""), [telephone, setTelephone] = useState(""), [couverts, setCouverts] = useState(Math.min(2, groupeMax)), [accordSms, setAccordSms] = useState(false);
  const [erreurs, setErreurs] = useState<{ nom?: string; telephone?: string }>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [quitter, setQuitter] = useState(false);
  const couvertsVus = useRef(couverts);
  couvertsVus.current = couverts;

  const oublier = useCallback(() => { ecrireLocal(cleSuivi(jeton), null); setSuivi(null); }, [jeton]);
  const relire = useCallback(async () => {
    try {
      if (suivi) {
        const p = await appelApi<PlaceVue>("GET", `${api}/file/${suivi}`);
        setPlace(p);
        // une place terminée ne se retrouve plus en rouvrant la page : on montre ce qu'elle est devenue, puis on l'oublie
        if (p.etat !== "en-attente" && p.etat !== "prevenue") ecrireLocal(cleSuivi(jeton), null);
      } else if (suivi === null) setApercu(await appelApi<ApercuFile>("GET", `${api}/file?couverts=${couvertsVus.current}`));
      setCoupe(false);
    } catch (e) {
      if (e instanceof Refus && e.code === "suivi-invalide") { oublier(); setPlace(null); }
      else if (estCoupure(e)) setCoupe(true);
    }
  }, [api, jeton, suivi, oublier]);

  // en rouvrant la page, on retrouve sa place
  useEffect(() => { setSuivi(lireLocal<string>(cleSuivi(jeton))); }, [jeton]);
  useEffect(() => { if (suivi !== undefined) void relire(); }, [suivi, relire, couverts]);
  const enLigne = useSuivi(null, () => void relire(), { actif: suivi !== undefined && (!place || place.etat === "en-attente" || place.etat === "prevenue") });

  const inscrire = async () => {
    const e: typeof erreurs = {};
    if (!nom.trim()) e.nom = "Indiquez un nom, pour qu’on puisse vous appeler.";
    setErreurs(e); setRefus(null);
    if (e.nom) { document.getElementById("pc-f-nom")?.focus(); return; }
    if (envoi) return;
    setEnvoi(true);
    try {
      const p = await appelApi<PlaceVue & { suivi: string }>("POST", `${api}/file`, { nom: nom.trim(), couverts, telephone: telephone.trim() || null, accordSms: accordSms && !!telephone.trim() });
      ecrireLocal(cleSuivi(jeton), p.suivi); setPlace(p); setSuivi(p.suivi);
    } catch (x) {
      const code = x instanceof Refus ? x.code : "";
      if (code === "nom-manquant") setErreurs({ nom: messageDe(x) });
      else if (code === "telephone-invalide") setErreurs({ telephone: messageDe(x) });
      else setRefus(messageDe(x));
    }
    setEnvoi(false);
  };
  const rendre = async () => {
    if (!suivi) return;
    setEnvoi(true);
    try { await appelApi("DELETE", `${api}/file/${suivi}`); setPlace((p) => (p ? { ...p, etat: "annulee" } : p)); ecrireLocal(cleSuivi(jeton), null); dire("Votre place est rendue."); }
    catch (x) { if (x instanceof Refus && x.code === "inscription-terminee") void relire(); else dire(messageDe(x)); }
    setQuitter(false); setEnvoi(false);
  };
  const recommencer = () => { setPlace(null); oublier(); };

  const bandeau = <Coupure enLigne={enLigne && !coupe} reessayer={() => void relire()} />;

  // ---------- Avant d'avoir regardé ce que le téléphone garde : un squelette, pas le formulaire
  if (suivi === undefined || (suivi && !place)) return (
    <>
      <HautResto nom={resto.nom} logo={resto.logo} sous="File d’attente" />
      <main className="fd-sheet" aria-busy="true" aria-label="Chargement de votre place">{bandeau}<span className="fd-skeleton pc-sq-bloc" /><span className="fd-skeleton pc-sq-ligne" /><span className="fd-skeleton pc-sq-ligne" /></main>
    </>
  );

  // ---------- Sa place dans la file
  if (place) {
    const estime = attente(place.attenteEstimee);
    if (place.etat === "prevenue") return (
      <>
        <HautResto nom={resto.nom} logo={resto.logo} sous="File d’attente" titre="Votre table est prête" mention={monte && place.expireLe ? `Présentez-vous à l’accueil avant ${heure(new Date(place.expireLe))}` : "Présentez-vous à l’accueil"} />
        <main className="fd-sheet">
          {bandeau}
          <div className="fd-banner fd-banner--positive" role="alert"><BellRing className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{place.nom}, votre table est prête.</b>
            <span>{place.table ? `C’est la table ${place.table}. ` : ""}Présentez-vous à l’accueil{monte && place.expireLe ? ` avant ${heure(new Date(place.expireLe))}` : ` dans les ${place.delaiMinutes}${NB}minutes`}. Passé ce délai, elle est proposée au groupe suivant.</span></div></div>
          <div className="fd-sum"><span>Votre groupe</span><span>{compter(place.couverts, "personne")}</span></div>
          <button className="fd-btn fd-btn--secondary" type="button" onClick={() => setQuitter(true)}>Je ne viens plus</button>
          <Propulse />
        </main>
        <FenetreQuitter ouverte={quitter} fermer={() => setQuitter(false)} rendre={rendre} encours={envoi} prete />
      </>
    );
    if (place.etat === "en-attente") return (
      <>
        <HautResto nom={resto.nom} logo={resto.logo} sous="File d’attente" titre={place.devant === 0 ? "Vous êtes le prochain groupe" : `${compter(place.devant, "groupe")} devant vous`} mention={`${place.nom}, ${compter(place.couverts, "personne")}`} />
        <main className="fd-sheet">
          {bandeau}
          <div className="fd-card pc-place" role="status" aria-live="polite">
            <span className="fd-caption">Votre place dans la file</span>
            <span className="fd-hero">{place.position}</span>
            <span className="fd-label">{estime ? `Attente estimée${NB}: ${estime}` : "Nous vous prévenons dès qu’une table se libère"}</span>
          </div>
          {estime && <p className="fd-caption pc-line pc-serre pc-m0"><Clock className="fd-icon" aria-hidden="true" /><span>L’attente est estimée d’après le rythme des tables aujourd’hui. Elle peut changer.</span></p>}
          <div className="fd-banner"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Gardez cette page ouverte.</b>
            <span>Elle se met à jour toute seule et vous dit quand votre table est prête. Si vous la fermez, rouvrez la même adresse sur ce téléphone{NB}: vous retrouverez votre place. Vous aurez alors {place.delaiMinutes}{NB}minutes pour vous présenter.</span></div></div>
          <button className="fd-btn fd-btn--secondary" type="button" onClick={() => setQuitter(true)}>Annuler ma place</button>
          <Propulse />
        </main>
        <FenetreQuitter ouverte={quitter} fermer={() => setQuitter(false)} rendre={rendre} encours={envoi} />
      </>
    );
    // installée, annulée, ou délai dépassé
    const fin = place.etat === "installee" ? { titre: "Vous êtes installé", texte: "Bon appétit. Votre place dans la file est terminée.", icone: <CircleCheck className="fd-icon" />, pastel: 1 }
      : place.etat === "expiree" ? { titre: "Votre place est passée", texte: "Le délai pour vous présenter est dépassé : votre table a été proposée au groupe suivant. Vous pouvez vous réinscrire, ou vous adresser à l’accueil.", icone: <Hourglass className="fd-icon" />, pastel: 3 }
      : { titre: "Votre place est annulée", texte: "Vous n’êtes plus dans la file. Vous pouvez vous réinscrire quand vous le souhaitez.", icone: <UserX className="fd-icon" />, pastel: 5 };
    return (
      <>
        <HautResto nom={resto.nom} logo={resto.logo} sous="File d’attente" titre={fin.titre} />
        <main className="fd-sheet">
          <div className="fd-empty pc-vide-haut" role="status"><span className="fd-badge" data-pastel={fin.pastel} aria-hidden="true">{fin.icone}</span><p>{fin.texte}</p>
            {place.etat !== "installee" && <button className="fd-btn fd-btn--inline" type="button" onClick={recommencer}>M’inscrire à nouveau</button>}</div>
          <Propulse />
        </main>
      </>
    );
  }

  // ---------- S'inscrire
  const ferme = resto.ouverture?.ouvert === false, estime = attente(apercu.attenteEstimee);
  return (
    <>
      <HautResto nom={resto.nom} logo={resto.logo} sous="File d’attente" mention={<MentionOuverture restaurant={resto} />} />
      <main className="fd-sheet">
        {bandeau}
        {refus && <Alerte titre="Vous n’êtes pas inscrit.">{refus}</Alerte>}
        {ferme && <div className="fd-banner fd-banner--warning" role="status"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Le restaurant est fermé pour le moment.</b><span>La file d’attente ouvre pendant les services. Revenez à ce moment-là.</span></div></div>}
        <div className="fd-banner" role="status"><Users className="fd-icon" aria-hidden="true" /><div className="fd-banner-main">
          <b>{apercu.groupes === 0 ? "Personne n’attend en ce moment." : apercu.groupes === 1 ? "1 groupe attend en ce moment." : `${apercu.groupes} groupes attendent en ce moment.`}</b>
          <span>{estime ? `Pour ${compter(couverts, "personne")}, l’attente est estimée à ${estime}.` : "Inscrivez-vous : vous suivez votre place depuis ce téléphone, sans attendre debout."}</span></div></div>

        <form className="pc-form" id="pc-file" noValidate onSubmit={(e) => { e.preventDefault(); void inscrire(); }}>
          <div className="fd-field">
            <label htmlFor="pc-f-nom">Votre nom</label>
            <input className="fd-input" id="pc-f-nom" value={nom} maxLength={80} autoComplete="name" enterKeyHint="next" aria-invalid={erreurs.nom ? true : undefined} aria-describedby={erreurs.nom ? "pc-f-nom-e" : "pc-f-nom-a"} onChange={(e) => { setNom(e.target.value); setErreurs((x) => ({ ...x, nom: undefined })); }} />
            {erreurs.nom ? <span className="fd-error" id="pc-f-nom-e" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurs.nom}</span> : <small id="pc-f-nom-a">C’est le nom que l’accueil appellera.</small>}
          </div>
          <div className="fd-setting pc-reglage">
            <span className="fd-label">Nombre de personnes</span>
            <Compteur valeur={couverts} max={groupeMax} changer={setCouverts} nom="Nombre de personnes" un="Une personne de moins" plus="Une personne de plus" />
          </div>
          {couverts >= groupeMax && <p className="fd-caption pc-m0">La file accueille des groupes de {compter(groupeMax, "personne")} au plus. Pour un groupe plus grand, adressez-vous à l’accueil.</p>}
          <div className="fd-field">
            <label htmlFor="pc-f-tel">Votre téléphone <small>(facultatif)</small></label>
            <input className="fd-input" id="pc-f-tel" type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="done" value={telephone} aria-invalid={erreurs.telephone ? true : undefined} aria-describedby={erreurs.telephone ? "pc-f-tel-e" : undefined}
              onChange={(e) => { setTelephone(e.target.value); if (!e.target.value.trim()) setAccordSms(false); setErreurs((x) => ({ ...x, telephone: undefined })); }} />
            {erreurs.telephone && <span className="fd-error" id="pc-f-tel-e" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurs.telephone}</span>}
          </div>
          <label className="fd-option pc-accord"><span className="fd-option-name">Être prévenu par SMS quand ma table est prête
            <small>{telephone.trim() ? "Un seul message, pour cette attente. Sans cet accord, aucun SMS ne part : suivez votre place sur cette page." : "Indiquez d’abord votre téléphone. Sans SMS, suivez votre place sur cette page."}</small></span>
            <input className="fd-tick" type="checkbox" checked={accordSms} disabled={!telephone.trim()} onChange={(e) => setAccordSms(e.target.checked)} /></label>
        </form>
        <Propulse />
      </main>
      <Pied><button className="fd-btn" type="submit" form="pc-file" disabled={envoi} aria-busy={envoi}>{envoi && <span className="fd-spinner" aria-hidden="true" />}Prendre ma place dans la file</button></Pied>
    </>
  );
}

function FenetreQuitter({ ouverte, fermer, rendre, encours, prete }: { ouverte: boolean; fermer: () => void; rendre: () => Promise<void>; encours: boolean; prete?: boolean }) {
  return (
    <Fenetre ouverte={ouverte} fermer={fermer} titre={`Annuler votre place${NB}?`}>
      <p>{prete ? "Votre table est proposée au groupe suivant. Pour revenir, il faudra vous réinscrire." : "Vous quittez la file. Pour revenir, il faudra vous réinscrire, à la fin de la file."}</p>
      <div className="fd-dialog-actions">
        <button className="fd-btn" type="button" disabled={encours} aria-busy={encours} onClick={() => void rendre()}>{encours && <span className="fd-spinner" aria-hidden="true" />}Annuler ma place</button>
        <button className="fd-btn fd-btn--secondary" type="button" onClick={fermer}>Garder ma place</button>
      </div>
    </Fenetre>
  );
}
