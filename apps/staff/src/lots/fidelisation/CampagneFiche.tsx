/** Écrire une campagne (A34) : le message, les destinataires, le coût des SMS ; puis la suivre : envoyer, programmer, activer, résultats. */
import { ecrireMontant } from "@feedy/core";
import { ArrowLeft, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Chiffre, Echec, ecrireInstant, entierDe, fuseauDe, NBSP, pluriel, Refus, Zone, depuisChamp, versChamp } from "./commun";
import type { CampagneLigne, CampagneSaisie, Canal, Envoi, Estimation, Groupe, ResultatsCampagne } from "./formes";
import { ETATS, NOMS_CANAUX, NOMS_GROUPES, resumerEstimation } from "./Campagnes";

const POUR_PARAMETRE: Partial<Record<Groupe, { libelle: string; aide: string; defaut: string }>> = {
  habitues: { libelle: "Nombre de visites au moins", aide: "Un client qui est venu au moins ce nombre de fois, ou qui porte l’étiquette « habitué ».", defaut: "3" },
  perdus: { libelle: "Absent depuis combien de mois", aide: "Un client venu au moins une fois, mais pas depuis ce nombre de mois.", defaut: "3" },
};
const PARAMETRES_DEPART = "{prenom}";

export function CampagneNouvelle() {
  const { base } = useEtablissement();
  const dire = useDire();
  const navigate = useNavigate();
  const depart = (useLocation().state ?? {}) as Partial<{ canal: Canal; groupe: Groupe; sujet: string; corps: string; nom: string }>;
  const [s, setS] = useState({ nom: depart.nom ?? "", canal: depart.canal ?? "email" as Canal, groupe: depart.groupe ?? "tous" as Groupe, parametre: "", sujet: depart.sujet ?? "", corps: depart.corps ?? "", automatique: false, heure: "10", fenetreJours: "7" });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = <K extends keyof typeof s>(k: K, v: (typeof s)[K]) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const param = POUR_PARAMETRE[s.groupe];
  const peutAutomatique = s.groupe === "anniversaire" || s.groupe === "perdus";
  const automatique = s.automatique && peutAutomatique;
  const parametre = param ? (s.parametre.trim() === "" ? Number(param.defaut) : entierDe(s.parametre)) : null;

  // l'estimation se met à jour quand le public ou le message change
  const [estimation, setEstimation] = useState<Estimation | null>(null);
  const [refusEstimation, setRefusEstimation] = useState<string>();
  useEffect(() => {
    if (!s.corps.trim() || (param && (parametre === null || parametre < 1 || parametre > 120))) { setEstimation(null); return; }
    const attente = setTimeout(async () => {
      try {
        setEstimation(await api<Estimation>("POST", `${base}/campagnes/estimation`, { canal: s.canal, groupe: s.groupe, parametre, corps: s.corps.trim(), sujet: s.sujet.trim() || undefined }));
        setRefusEstimation(undefined);
      } catch (e) { setEstimation(null); setRefusEstimation(messageDe(e)); }
    }, 500);
    return () => clearTimeout(attente);
  }, [base, s.canal, s.groupe, s.corps, s.sujet, parametre, param]);

  const valider = async () => {
    const e: typeof erreur = {}, heure = entierDe(s.heure), fenetre = entierDe(s.fenetreJours);
    if (!s.nom.trim()) e.nom = "Donnez un nom à cette campagne : il n’est lu que par vous.";
    if (s.canal === "email" && !s.sujet.trim()) e.sujet = "Donnez un objet à l’e-mail.";
    if (!s.corps.trim()) e.corps = "Écrivez le message.";
    if (s.canal === "sms" && s.corps.trim().length > 300) e.corps = "Un SMS de campagne est limité à 300 caractères. Raccourcissez le message.";
    if (param && (parametre === null || parametre < 1 || parametre > 120)) e.parametre = "Indiquez un nombre entier, de 1 à 120.";
    if (automatique && (heure === null || heure > 23)) e.heure = "L’heure d’envoi va de 0 à 23.";
    if (fenetre === null || fenetre < 1 || fenetre > 60) e.fenetreJours = "La période de mesure va de 1 à 60 jours.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    const corps: CampagneSaisie = { nom: s.nom.trim(), canal: s.canal, groupe: s.groupe, ...(param && { parametre }), ...(s.canal === "email" && { sujet: s.sujet.trim() }), corps: s.corps.trim(), automatique, ...(automatique && heure !== null && { heure }), ...(fenetre !== null && { fenetreJours: fenetre }) };
    try {
      const r = await api<{ id: string }>("POST", `${base}/campagnes`, corps);
      dire("La campagne est enregistrée en brouillon. Vérifiez-la, puis envoyez-la ou programmez-la.");
      navigate(`/campagnes/${r.id}`);
    } catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };

  const restants = 300 - s.corps.length;
  const apercu = s.corps.replace(/\{prenom\}/g, "Camille").replace(/\{restaurant\}/g, "votre restaurant");

  return (
    <>
      <Tete titre="Écrire une campagne" sous={<Link to="/campagnes"><Ic i={ArrowLeft} /> Campagnes</Link>} />
      <form className="st-col st-col--large fi-section" onSubmit={(ev) => { ev.preventDefault(); void valider(); }} noValidate>
        <fieldset className="fi-fiche st-col st-col--large" disabled={occupe}>
          <div className="fd-form">
            <Champ id="nc-nom" classe="is-wide" libelle="Nom de la campagne" valeur={s.nom} onChange={(v) => regler("nom", v)} erreur={erreur.nom} placeholder="Nouvelle carte d’hiver" autoFocus autoComplete="off" />
            <div className="fd-field">
              <label htmlFor="nc-canal">Canal</label>
              <select className="fd-input" id="nc-canal" value={s.canal} onChange={(e) => regler("canal", e.target.value as Canal)}>
                <option value="email">E-mail</option><option value="sms">SMS</option>
              </select>
              <small>Seuls les clients qui ont accepté ce canal reçoivent le message.</small>
            </div>
            <div className="fd-field">
              <label htmlFor="nc-groupe">Clients concernés</label>
              <select className="fd-input" id="nc-groupe" value={s.groupe} onChange={(e) => regler("groupe", e.target.value as Groupe)}>
                {(Object.keys(NOMS_GROUPES) as Groupe[]).map((g) => <option key={g} value={g}>{NOMS_GROUPES[g]}</option>)}
              </select>
            </div>
            {param && <Champ id="nc-param" libelle={param.libelle} type="number" min={1} max={120} inputMode="numeric" valeur={s.parametre} onChange={(v) => regler("parametre", v)} erreur={erreur.parametre} placeholder={param.defaut} aide={param.aide} />}
            {s.canal === "email" && <Champ id="nc-sujet" classe="is-wide" libelle="Objet de l’e-mail" valeur={s.sujet} onChange={(v) => regler("sujet", v)} erreur={erreur.sujet} autoComplete="off" />}
            <Zone id="nc-corps" classe="is-wide" libelle="Message" valeur={s.corps} onChange={(v) => regler("corps", v)} erreur={erreur.corps}
              aide={`Vous pouvez écrire ${PARAMETRES_DEPART} et {restaurant} : Feedy les remplace pour chaque client. Le moyen de ne plus rien recevoir est ajouté à chaque message ; il ne peut pas être retiré.`} />
            {s.canal === "sms" && <p className="fd-caption fi-compteur is-wide" aria-live="polite">{restants >= 0 ? `${restants}${NBSP}caractères restants sur 300` : `${-restants}${NBSP}caractères en trop`}</p>}
          </div>

          {peutAutomatique && (
            <div className="fi-section">
              <div className="fi-interrupteur">
                <label htmlFor="nc-auto"><b>Envoyer toute seule</b><br /><span className="fd-caption">{s.groupe === "anniversaire" ? "Le message part le jour de l’anniversaire de chaque client." : "Le message part aux clients au fur et à mesure qu’ils deviennent perdus de vue."}</span></label>
                <input className="fd-switch" id="nc-auto" type="checkbox" role="switch" checked={s.automatique} onChange={(e) => regler("automatique", e.target.checked)} />
              </div>
              {automatique && <div className="fd-form"><Champ id="nc-heure" libelle="Heure d’envoi" type="number" min={0} max={23} inputMode="numeric" valeur={s.heure} onChange={(v) => regler("heure", v)} erreur={erreur.heure} aide="De 0 à 23 heures, à l’heure du restaurant." /></div>}
            </div>
          )}
          <div className="fd-form fi-section">
            <Champ id="nc-fenetre" libelle="Mesurer les réservations sur, en jours" type="number" min={1} max={60} inputMode="numeric" valeur={s.fenetreJours} onChange={(v) => regler("fenetreJours", v)} erreur={erreur.fenetreJours} aide="Les réservations prises par les destinataires dans ce délai après le message comptent dans les résultats." />
          </div>
        </fieldset>

        <section aria-label="Aperçu et destinataires" className="fi-apercu">
          <span className="fd-label">Aperçu pour un client</span>
          {s.corps.trim() ? <p className="fi-texte">{s.canal === "email" ? `Bonjour Camille,\n\n${apercu}\n\nVotre restaurant\n\nPour ne plus recevoir de messages, un lien figure ici.` : `${apercu} Votre restaurant. Pour ne plus recevoir de messages : un lien figure ici.`}</p> : <p className="fd-caption">Écrivez le message pour voir son aperçu.</p>}
          <span className="fd-label">Qui le recevrait aujourd’hui</span>
          {estimation ? <Destinataires e={estimation} /> : <p className="fd-caption">{refusEstimation ?? "Écrivez le message pour compter les destinataires."}</p>}
          {automatique && <p className="fd-caption">Pour une campagne automatique, ce nombre est celui d’aujourd’hui : il change chaque jour.</p>}
        </section>

        <Refus>{erreur.autre}</Refus>
        <div className="fi-actions"><Bouton type="submit" occupe={occupe}>Enregistrer le brouillon</Bouton><Link className="fd-btn fd-btn--secondary" to="/campagnes">Annuler</Link></div>
      </form>
    </>
  );
}

function Destinataires({ e }: { e: Estimation }) {
  return (
    <div className="st-col">
      <p><b>{pluriel(e.destinataires, "client recevrait", "clients recevraient")} ce message.</b></p>
      <p className="fd-caption">{pluriel(e.candidats, "client a", "clients ont")} accepté ce canal et correspond{e.candidats > 1 ? "ent" : ""} au groupe.
        {e.dejaRecus > 0 ? ` ${pluriel(e.dejaRecus, "l’a", "l’ont")} déjà reçu récemment.` : ""}
        {e.frequenceAtteinte > 0 ? ` ${pluriel(e.frequenceAtteinte, "a atteint", "ont atteint")} la fréquence maximale.` : ""}</p>
      {e.sms && (
        <p>{pluriel(e.sms.segments, "SMS facturé", "SMS facturés")}, soit environ <b>{ecrireMontant(e.sms.cout)}</b>.
          {e.sms.exemple && <span className="fd-caption"> Prix d’exemple de {ecrireMontant(e.sms.prixParSegment)} par SMS : Feedy n’a pas encore de fournisseur de SMS.</span>}</p>
      )}
    </div>
  );
}

// ---------- Une campagne : agir et lire ses résultats

export function CampagneFiche() {
  const { campagneId = "" } = useParams();
  const { base, peut, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => (await api<CampagneLigne[]>("GET", `${base}/campagnes`)).find((c) => c.id === campagneId) ?? null, [base, campagneId]);
  const [fenetre, setFenetre] = useState<"envoyer" | "programmer" | "annuler" | null>(null);
  const [occupe, setOccupe] = useState(false);

  if (etat.phase === "erreur") return <><Tete titre="Campagne" /><Echec erreur={etat.erreur} recharger={recharger} quoi="cette campagne" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Campagne" sous="Chargement" /><Attente quoi="de la campagne" lignes={3} /></>;
  const c = etat.donnees;
  if (!c) return <><Tete titre="Campagne" sous={<Link to="/campagnes"><Ic i={ArrowLeft} /> Campagnes</Link>} /><Vide icone={Info} pastel={6} titre="Campagne introuvable">Cette campagne n’existe pas ou plus. Retournez à la liste des campagnes.</Vide></>;

  const [mot, classe] = ETATS[c.etat], peutEcrire = peut("campagnes.ecrire");
  const modifiable = c.etat === "brouillon" || c.etat === "programmee";
  const bascule = async (action: "activer" | "pause", message: string) => {
    setOccupe(true);
    try { await api("POST", `${base}/campagnes/${c.id}/${action}`); await recharger(); dire(message); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };

  return (
    <>
      <Tete titre={c.nom} sous={<Link to="/campagnes"><Ic i={ArrowLeft} /> Campagnes</Link>} />
      <p className="fi-sous"><span className={`fd-status ${classe}`.trim()}>{mot}</span> · {NOMS_CANAUX[c.canal]} · {NOMS_GROUPES[c.groupe]}{c.automatique ? " · Automatique" : ""}</p>
      <p className="fd-caption st-note">{c.envoyeeLe ? `Envoyée le ${ecrireInstant(c.envoyeeLe, fuseau)}.` : c.programmeeLe && c.etat === "programmee" ? `Part le ${ecrireInstant(c.programmeeLe, fuseau)}, sans que vous ayez rien à faire.` : c.automatique ? "Une campagne automatique part toute seule une fois activée." : "Pas encore envoyée."}</p>

      {peutEcrire ? (
        <div className="fi-actions">
          {modifiable && !c.automatique && <Bouton onClick={() => setFenetre("envoyer")}>Envoyer maintenant</Bouton>}
          {modifiable && !c.automatique && <Bouton classe="fd-btn--secondary" onClick={() => setFenetre("programmer")}>{c.etat === "programmee" ? "Reprogrammer l’envoi" : "Programmer l’envoi"}</Bouton>}
          {c.automatique && (c.etat === "brouillon" || c.etat === "en-pause") && <Bouton occupe={occupe} onClick={() => void bascule("activer", "La campagne est active : elle part toute seule.")}>Activer la campagne</Bouton>}
          {c.automatique && c.etat === "active" && <Bouton classe="fd-btn--secondary" occupe={occupe} onClick={() => void bascule("pause", "La campagne est en pause.")}>Mettre en pause</Bouton>}
          {c.etat !== "envoyee" && c.etat !== "annulee" && <Bouton classe="fd-btn--secondary" onClick={() => setFenetre("annuler")}>Annuler la campagne</Bouton>}
        </div>
      ) : <p className="fd-caption st-note">Votre rôle permet de lire cette campagne, pas de l’envoyer.</p>}

      {(c.envoyes > 0 || c.etat === "envoyee" || c.etat === "active") ? <Resultats campagneId={c.id} /> : <Apercu campagneId={c.id} />}

      {fenetre === "envoyer" && <Envoyer c={c} onFermer={() => setFenetre(null)} onFait={async (r) => { await recharger(); dire(r.envoyes > 0 ? `${pluriel(r.envoyes, "message est parti", "messages sont partis")}.` : "Aucun message n’est parti : personne ne pouvait le recevoir."); }} />}
      {fenetre === "programmer" && <Programmer c={c} onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("L’envoi est programmé."); }} />}
      {fenetre === "annuler" && <Annuler c={c} onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("La campagne est annulée."); }} />}
    </>
  );
}

/** Avant l'envoi : combien de personnes et ce que coûtent les SMS. */
function Apercu({ campagneId }: { campagneId: string }) {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<Estimation>("GET", `${base}/campagnes/${campagneId}/estimation`), [base, campagneId]);
  return (
    <section className="fi-section fi-apercu" aria-label="Qui recevrait la campagne">
      <span className="fd-label">Qui la recevrait aujourd’hui</span>
      {etat.phase === "chargement" && <p className="fd-caption" role="status">Calcul des destinataires…</p>}
      {etat.phase === "erreur" && <Echec erreur={etat.erreur} recharger={recharger} quoi="les destinataires" />}
      {etat.phase === "pret" && <Destinataires e={etat.donnees} />}
    </section>
  );
}

function Resultats({ campagneId }: { campagneId: string }) {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<ResultatsCampagne>("GET", `${base}/campagnes/${campagneId}/resultats`), [base, campagneId]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les résultats" />;
  if (etat.phase === "chargement") return <Attente quoi="des résultats" lignes={2} />;
  const r = etat.donnees;
  return (
    <section className="fi-section" aria-label="Résultats">
      <div className="fd-section-header"><h2>Résultats</h2></div>
      <div className="fi-chiffres">
        <Chiffre nom="Messages envoyés" valeur={r.messages} aide={`à ${pluriel(r.destinataires, "client", "clients")}`} />
        <Chiffre nom="Réservations" valeur={r.reservations} aide={`${r.reservationsVenues} venue${r.reservationsVenues > 1 ? "s" : ""} · ${pluriel(r.couverts, "couvert", "couverts")}`} />
        <Chiffre nom="Dépensé par ces réservations" valeur={ecrireMontant(r.chiffreAffaires)} aide="Une fois la visite enregistrée" />
        <Chiffre nom="Désinscriptions" valeur={r.desinscrits} aide="Clients qui ne veulent plus rien recevoir" />
      </div>
      <p className="fd-caption st-note">Une réservation compte quand un destinataire la prend dans les {pluriel(r.campagne.fenetreJours, "jour", "jours")} qui suivent le message. Les ouvertures de l’e-mail ne sont pas mesurées : le message est du texte simple, sans suivi.</p>
    </section>
  );
}

function Envoyer({ c, onFermer, onFait }: { c: CampagneLigne; onFermer: () => void; onFait: (r: Envoi) => Promise<void> }) {
  const { base } = useEtablissement();
  const [est] = useCharge(() => api<Estimation>("GET", `${base}/campagnes/${c.id}/estimation`), [base, c.id]);
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const envoyer = async () => {
    setOccupe(true);
    try { const r = await api<Envoi>("POST", `${base}/campagnes/${c.id}/envoyer`); await onFait(r); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Envoyer la campagne maintenant" onFermer={onFermer} onValider={() => void envoyer()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Pas maintenant</Bouton><Bouton type="submit" occupe={occupe}>Envoyer la campagne</Bouton></>}>
      <p>« {c.nom} » part tout de suite. Un message envoyé ne se rappelle pas.</p>
      {est.phase === "chargement" && <p className="fd-caption" role="status">Calcul des destinataires…</p>}
      {est.phase === "pret" && <p><b>{resumerEstimation(est.donnees)}.</b></p>}
      {est.phase === "erreur" && <Refus>{est.erreur.message}</Refus>}
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

function Programmer({ c, onFermer, onFait }: { c: CampagneLigne; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [quand, setQuand] = useState(c.programmeeLe ? versChamp(c.programmeeLe) : "");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const iso = depuisChamp(quand);
    if (!iso) { setErreur("Choisissez une date et une heure à venir."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/campagnes/${c.id}/programmer`, { quand: iso }); await onFait(); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Programmer l’envoi" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Programmer l’envoi</Bouton></>}>
      <Champ id="prog-quand" libelle="Date et heure d’envoi" type="datetime-local" valeur={quand} onChange={(v) => { setQuand(v); setErreur(undefined); }} erreur={erreur} autoFocus aide="Le message part tout seul à cette heure : les destinataires sont recomptés à ce moment-là." />
    </Fenetre>
  );
}

function Annuler({ c, onFermer, onFait }: { c: CampagneLigne; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const annuler = async () => {
    setOccupe(true);
    try { await api("POST", `${base}/campagnes/${c.id}/annuler`); await onFait(); onFermer(); } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Annuler la campagne" onFermer={onFermer} onValider={() => void annuler()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder la campagne</Bouton><Bouton type="submit" occupe={occupe}>Annuler la campagne</Bouton></>}>
      <p>« {c.nom} » ne partira plus. Les messages déjà envoyés restent envoyés.</p>
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}
