/** Campagnes (A34) : la liste, les modèles, les réglages d'envoi. La rédaction et le suivi d'une campagne ont chacun leur écran. */
import { ecrireMontant } from "@feedy/core";
import { Megaphone, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Echec, ecrireInstant, entierDe, fuseauDe, pluriel, Refus, Zone } from "./commun";
import type { CampagneLigne, Canal, EtatCampagne, Groupe, Modeles, ReglagesCampagnes } from "./formes";

export const NOMS_GROUPES: Record<Groupe, string> = { habitues: "Les habitués", perdus: "Les clients perdus de vue", anniversaire: "Les anniversaires du jour", tous: "Tous les clients" };
export const NOMS_CANAUX: Record<Canal, string> = { email: "E-mail", sms: "SMS" };
export const ETATS: Record<EtatCampagne, [string, string]> = {
  brouillon: ["Brouillon", ""], programmee: ["Programmée", "fd-status--warning"], envoyee: ["Envoyée", "fd-status--positive"],
  active: ["Active", "fd-status--positive"], "en-pause": ["En pause", "fd-status--warning"], annulee: ["Annulée", "fd-status--alert"],
};

const ONGLETS = [["campagnes", "Campagnes"], ["modeles", "Modèles"], ["reglages", "Réglages"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Campagnes() {
  const { peut } = useEtablissement();
  const [onglet, setOnglet] = useState<Onglet>("campagnes");
  return (
    <>
      <Tete titre="Campagnes" sous="E-mails et SMS aux clients qui ont donné leur accord">
        {peut("campagnes.ecrire") && <Link className="fd-btn fd-btn--small" to="/campagnes/nouvelle"><Ic i={Plus} />Écrire une campagne</Link>}
      </Tete>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Campagnes">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setOnglet(k)}>{nom}</button>)}
      </div>
      {onglet === "campagnes" && <Liste />}
      {onglet === "modeles" && <ListeModeles />}
      {onglet === "reglages" && <Reglages />}
    </>
  );
}

function Liste() {
  const { base, peut, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const [etat, recharger] = useCharge(() => api<CampagneLigne[]>("GET", `${base}/campagnes`), [base]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les campagnes" />;
  if (etat.phase === "chargement") return <Attente quoi="des campagnes" />;
  const cs = etat.donnees;
  if (cs.length === 0) return (
    <Vide icone={Megaphone} pastel={4} titre="Aucune campagne"
      actions={peut("campagnes.ecrire") ? <Link className="fd-btn fd-btn--inline" to="/campagnes/nouvelle">Écrire une campagne</Link> : undefined}>
      Une campagne écrit par e-mail ou par SMS aux clients qui ont donné leur accord : les habitués, ceux qu’on n’a pas vus depuis un moment, ou les anniversaires du jour. Chaque message laisse le moyen de ne plus rien recevoir.
    </Vide>
  );
  return (
    <div role="list" className="fi-section" aria-label="Campagnes">
      {cs.map((c) => {
        const [mot, classe] = ETATS[c.etat];
        const quand = c.envoyeeLe ? `Envoyée le ${ecrireInstant(c.envoyeeLe, fuseau)}` : c.programmeeLe ? `Prévue le ${ecrireInstant(c.programmeeLe, fuseau)}` : c.automatique ? "Part toute seule" : "Pas encore envoyée";
        return (
          <Link className="fd-row fi-row" role="listitem" key={c.id} to={`/campagnes/${c.id}`}>
            <span className="fd-row-main">
              <span className="fd-row-title">{c.nom}</span>
              <span className="fd-row-sub">{NOMS_CANAUX[c.canal]} · {NOMS_GROUPES[c.groupe]}{c.automatique ? " · Automatique" : ""} · {quand}</span>
            </span>
            <span className="fd-row-end st-col fi-fin">
              <span className={`fd-status ${classe}`.trim()}>{mot}</span>
              {c.envoyes > 0 && <span className="fd-caption">{pluriel(c.envoyes, "message", "messages")}</span>}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

// ---------- Les modèles

function ListeModeles() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const navigate = useNavigate();
  const [etat, recharger] = useCharge(() => api<Modeles>("GET", `${base}/campagnes-modeles`), [base]);
  const [ajout, setAjout] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les modèles" />;
  if (etat.phase === "chargement") return <Attente quoi="des modèles" lignes={3} />;
  const m = etat.donnees;
  const retirer = async (id: string) => {
    setOccupe(id);
    try { await api("DELETE", `${base}/campagnes-modeles/${id}`); await recharger(); dire("Le modèle est supprimé."); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  const peutEcrire = peut("campagnes.ecrire");
  return (
    <div className="st-col st-col--large fi-section">
      <section aria-label="Vos modèles">
        <div className="fd-section-header"><h2>Vos modèles</h2>{peutEcrire && <Bouton classe="fd-btn--small" onClick={() => setAjout(true)}>Enregistrer un modèle</Bouton>}</div>
        {m.enregistres.length === 0 ? <p className="fd-caption">Aucun modèle à vous pour l’instant. Reprenez un modèle de départ ci-dessous, ou enregistrez le vôtre.</p> : (
          <div role="list">{m.enregistres.map((x) => (
            <div className="fd-row fi-row" role="listitem" key={x.id}>
              <span className="fd-row-main"><span className="fd-row-title">{x.nom}</span><span className="fd-row-sub">{NOMS_CANAUX[x.canal]}{x.sujet ? ` · ${x.sujet}` : ""}</span></span>
              {peutEcrire && <span className="fd-row-end st-line">
                <Bouton classe="fd-btn--small" onClick={() => navigate("/campagnes/nouvelle", { state: { canal: x.canal, sujet: x.sujet, corps: x.corps, nom: x.nom } })}>Utiliser</Bouton>
                <Bouton classe="fd-btn--secondary fd-btn--small" occupe={occupe === x.id} onClick={() => void retirer(x.id)}>Supprimer</Bouton>
              </span>}
            </div>
          ))}</div>
        )}
      </section>
      <section aria-label="Modèles de départ">
        <div className="fd-section-header"><h2>Modèles de départ</h2></div>
        <div role="list">{m.depart.map((x) => (
          <div className="fd-row fi-row" role="listitem" key={x.cle}>
            <span className="fd-row-main"><span className="fd-row-title">{x.nom}</span><span className="fd-row-sub">{NOMS_GROUPES[x.groupe]}</span></span>
            {peutEcrire && <span className="fd-row-end st-line">
              <Bouton classe="fd-btn--small" onClick={() => navigate("/campagnes/nouvelle", { state: { canal: "email", groupe: x.groupe, sujet: x.sujet, corps: x.corps, nom: x.nom } })}>Écrire un e-mail</Bouton>
              <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => navigate("/campagnes/nouvelle", { state: { canal: "sms", groupe: x.groupe, corps: x.corpsSms, nom: x.nom } })}>Écrire un SMS</Bouton>
            </span>}
          </div>
        ))}</div>
      </section>
      {ajout && <AjouterModele onFermer={() => setAjout(false)} onFait={async () => { await recharger(); dire("Le modèle est enregistré."); }} />}
    </div>
  );
}

function AjouterModele({ onFermer, onFait }: { onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [s, setS] = useState({ nom: "", canal: "email" as Canal, sujet: "", corps: "" });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = <K extends keyof typeof s>(k: K, v: (typeof s)[K]) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {};
    if (!s.nom.trim()) e.nom = "Donnez un nom à ce modèle.";
    if (!s.corps.trim()) e.corps = "Écrivez le message du modèle.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try { await api("POST", `${base}/campagnes-modeles`, { nom: s.nom.trim(), canal: s.canal, sujet: s.canal === "email" ? s.sujet.trim() : undefined, corps: s.corps.trim() }); await onFait(); onFermer(); }
    catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Enregistrer un modèle" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer le modèle</Bouton></>}>
      <div className="fd-form">
        <Champ id="mod-nom" libelle="Nom du modèle" valeur={s.nom} onChange={(v) => regler("nom", v)} erreur={erreur.nom} autoFocus autoComplete="off" />
        <div className="fd-field">
          <label htmlFor="mod-canal">Canal</label>
          <select className="fd-input" id="mod-canal" value={s.canal} onChange={(e) => regler("canal", e.target.value as Canal)}><option value="email">E-mail</option><option value="sms">SMS</option></select>
        </div>
        {s.canal === "email" && <Champ id="mod-sujet" classe="is-wide" libelle="Objet de l’e-mail" valeur={s.sujet} onChange={(v) => regler("sujet", v)} autoComplete="off" />}
        <Zone id="mod-corps" classe="is-wide" libelle="Message" valeur={s.corps} onChange={(v) => regler("corps", v)} erreur={erreur.corps} aide="Vous pouvez écrire {prenom} et {restaurant} : Feedy les remplace pour chaque client." />
      </div>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

// ---------- Les réglages d'envoi

function Reglages() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<ReglagesCampagnes>("GET", `${base}/campagnes-reglages`), [base]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages des campagnes" />;
  if (etat.phase === "chargement") return <Attente quoi="des réglages" lignes={3} />;
  return <FormulaireReglages r={etat.donnees} modifiable={peut("campagnes.regler")} onFait={recharger} />;
}

function FormulaireReglages({ r, modifiable, onFait }: { r: ReglagesCampagnes; modifiable: boolean; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [s, setS] = useState({ expediteurNom: r.expediteurNom ?? "", adresseReponse: r.adresseReponse ?? "", frequenceMax: String(r.frequenceMax), frequenceJours: String(r.frequenceJours) });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = (k: keyof typeof s, v: string) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {}, max = entierDe(s.frequenceMax), jours = entierDe(s.frequenceJours);
    if (max === null || max < 1 || max > 50) e.frequenceMax = "Le nombre maximal de messages va de 1 à 50.";
    if (jours === null || jours < 1 || jours > 365) e.frequenceJours = "La période va de 1 à 365 jours.";
    if (s.adresseReponse.trim() && !/^\S+@\S+\.\S+$/.test(s.adresseReponse.trim())) e.adresseReponse = "Cette adresse e-mail n’est pas valide. Vérifiez-la.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try {
      await api("PUT", `${base}/campagnes-reglages`, { expediteurNom: s.expediteurNom.trim() || null, adresseReponse: s.adresseReponse.trim() || null, frequenceMax: max, frequenceJours: jours });
      await onFait(); dire("Les réglages des campagnes sont enregistrés.");
    } catch (x) { setErreur({ autre: messageDe(x) }); } finally { setOccupe(false); }
  };
  return (
    <form className="fi-section" onSubmit={(ev) => { ev.preventDefault(); void valider(); }} noValidate>
      <fieldset className="fi-fiche st-col st-col--large" disabled={!modifiable || occupe}>
        <p className="fd-caption">Ces réglages valent pour toutes les campagnes. La fréquence maximale protège vos clients : au-delà, ils ne reçoivent plus de message.</p>
        <div className="fd-form">
          <Champ id="camp-nom" libelle="Nom de l’expéditeur" valeur={s.expediteurNom} onChange={(v) => regler("expediteurNom", v)} placeholder="Le nom de votre restaurant" aide="Vide : le nom du restaurant." autoComplete="off" />
          <Champ id="camp-reponse" libelle="Adresse pour vous répondre" type="email" valeur={s.adresseReponse} onChange={(v) => regler("adresseReponse", v)} erreur={erreur.adresseReponse} aide="Facultative. Elle figure en bas des e-mails." autoComplete="off" />
          <Champ id="camp-max" libelle="Messages au plus par client" type="number" min={1} max={50} inputMode="numeric" valeur={s.frequenceMax} onChange={(v) => regler("frequenceMax", v)} erreur={erreur.frequenceMax} />
          <Champ id="camp-jours" libelle="Sur combien de jours" type="number" min={1} max={365} inputMode="numeric" valeur={s.frequenceJours} onChange={(v) => regler("frequenceJours", v)} erreur={erreur.frequenceJours} aide={`Par exemple ${s.frequenceMax || "2"} messages au plus tous les ${s.frequenceJours || "30"} jours.`} />
        </div>
        <Refus>{erreur.autre}</Refus>
      </fieldset>
      {modifiable ? <Bouton type="submit" classe="st-bloc" occupe={occupe}>Enregistrer les réglages</Bouton> : <p className="fd-caption st-note">Votre rôle permet de lire ces réglages, pas de les changer.</p>}
    </form>
  );
}

/** « 12 destinataires, 0,84 € de SMS » : ce que dit l'estimation avant un envoi. */
export function resumerEstimation(e: { destinataires: number; sms: { cout: number; exemple: boolean } | null }): string {
  return `${pluriel(e.destinataires, "destinataire", "destinataires")}${e.sms ? `, environ ${ecrireMontant(e.sms.cout)} de SMS${e.sms.exemple ? " (prix d’exemple)" : ""}` : ""}`;
}
