/** Événements privés (A35) : les demandes de groupes, de privatisations et de traiteur, leur saisie, et les réglages des devis. */
import { CalendarHeart, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhui, Attente, Echec, ecrireDate, entierDe, pluriel, Refus, Zone } from "./commun";
import type { DemandeSaisie, EtatEvenement, EvenementLigne, ReglagesEvenements, SorteEvenement } from "./formes";

export const NOMS_SORTES: Record<SorteEvenement, string> = { groupe: "Repas de groupe", privatisation: "Privatisation", traiteur: "Traiteur" };
export const ETATS_EVENEMENT: Record<EtatEvenement, [string, string]> = {
  demande: ["À traiter", "fd-status--warning"], "devis-envoye": ["Devis envoyé", "fd-status--warning"], accepte: ["Devis accepté", "fd-status--positive"],
  confirme: ["Confirmé", "fd-status--positive"], passe: ["Passé", ""], annule: ["Annulé", "fd-status--alert"],
};
const FILTRES: [EtatEvenement | "", string][] = [["", "Tous"], ["demande", "À traiter"], ["devis-envoye", "Devis envoyés"], ["accepte", "Acceptés"], ["confirme", "Confirmés"], ["passe", "Passés"], ["annule", "Annulés"]];
const ONGLETS = [["liste", "Événements"], ["reglages", "Devis et acompte"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Evenements() {
  const { peut } = useEtablissement();
  const [onglet, setOnglet] = useState<Onglet>("liste");
  const [creation, setCreation] = useState(false);
  const navigate = useNavigate();
  const dire = useDire();
  return (
    <>
      <Tete titre="Événements" sous="Groupes, privatisations et traiteur, de la demande au jour J">
        {peut("evenements.gerer") && <Bouton classe="fd-btn--small" onClick={() => setCreation(true)}><Ic i={Plus} />Saisir une demande</Bouton>}
      </Tete>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Événements">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setOnglet(k)}>{nom}</button>)}
      </div>
      {onglet === "liste" && <Liste onCreer={() => setCreation(true)} />}
      {onglet === "reglages" && <Reglages />}
      {creation && <Saisir onFermer={() => setCreation(false)} onFaite={(id) => { dire("La demande est enregistrée. Il reste à faire le devis."); navigate(`/evenements/${id}`); }} />}
    </>
  );
}

function Liste({ onCreer }: { onCreer: () => void }) {
  const { base, peut } = useEtablissement();
  const [filtre, setFiltre] = useState<EtatEvenement | "">("");
  const [etat, recharger] = useCharge(() => api<EvenementLigne[]>("GET", `${base}/evenements${filtre ? `?etat=${filtre}` : ""}`), [base, filtre]);
  return (
    <>
      <div className="fd-pills fi-pills" role="group" aria-label="Filtrer par état">
        {FILTRES.map(([k, nom]) => <button type="button" className="fd-pill st-cible" key={k || "tous"} aria-pressed={filtre === k} onClick={() => setFiltre(k)}>{nom}</button>)}
      </div>
      {etat.phase === "erreur" && <Echec erreur={etat.erreur} recharger={recharger} quoi="les événements" />}
      {etat.phase === "chargement" && <Attente quoi="des événements" />}
      {etat.phase === "pret" && (etat.donnees.length === 0 ? (
        <Vide icone={CalendarHeart} pastel={5} titre={filtre ? "Aucun événement dans cet état" : "Aucune demande"}
          actions={!filtre && peut("evenements.gerer") ? <Bouton classe="fd-btn--inline" onClick={onCreer}>Saisir une demande</Bouton> : undefined}>
          {filtre ? "Essayez un autre état, ou affichez tous les événements." : "Les demandes du formulaire de votre site arrivent ici. Vous pouvez aussi saisir une demande reçue par téléphone ou en personne."}
        </Vide>
      ) : (
        <div role="list" className="fi-section" aria-label="Événements">
          {etat.donnees.map((x) => {
            const [mot, classe] = ETATS_EVENEMENT[x.etat];
            return (
              <Link className="fd-row fi-row" role="listitem" key={x.id} to={`/evenements/${x.id}`}>
                <span className="fd-row-main">
                  <span className="fd-row-title">{x.nom}</span>
                  <span className="fd-row-sub">{NOMS_SORTES[x.sorte]} · {ecrireDate(x.date)}{x.heure ? ` · ${x.heure}` : ""} · {pluriel(x.convives, "personne", "personnes")}{x.origine === "en-ligne" ? " · Depuis le site" : ""}</span>
                </span>
                <span className="fd-row-end"><span className={`fd-status ${classe}`.trim()}>{mot}</span></span>
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );
}

function Saisir({ onFermer, onFaite }: { onFermer: () => void; onFaite: (id: string) => void }) {
  const { base } = useEtablissement();
  const [s, setS] = useState({ sorte: "groupe" as SorteEvenement, nom: "", email: "", telephone: "", date: "", heure: "", convives: "", lieu: "", message: "" });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = <K extends keyof typeof s>(k: K, v: (typeof s)[K]) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {}, convives = entierDe(s.convives);
    if (!s.nom.trim()) e.nom = "Indiquez le nom du client.";
    if (!s.email.trim() && !s.telephone.trim()) e.email = "Indiquez une adresse e-mail ou un téléphone pour pouvoir répondre.";
    if (!s.date) e.date = "Indiquez la date de l’événement.";
    else if (s.date < aujourdhui()) e.date = "Cette date est déjà passée. Choisissez une date à venir.";
    if (convives === null || convives < 1 || convives > 5000) e.convives = "Indiquez le nombre de personnes.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    const corps: DemandeSaisie = { sorte: s.sorte, nom: s.nom.trim(), email: s.email.trim() || null, telephone: s.telephone.trim() || null, date: s.date, heure: s.heure.trim() || null, convives: convives!, lieu: s.lieu.trim() || null, message: s.message.trim() || null };
    try { const r = await api<{ id: string }>("POST", `${base}/evenements`, corps); onFaite(r.id); onFermer(); }
    catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Saisir une demande" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer la demande</Bouton></>}>
      <div className="fd-form">
        <div className="fd-field is-wide">
          <label htmlFor="ev-sorte">Sorte d’événement</label>
          <select className="fd-input" id="ev-sorte" value={s.sorte} onChange={(e) => regler("sorte", e.target.value as SorteEvenement)}>
            {(Object.keys(NOMS_SORTES) as SorteEvenement[]).map((k) => <option key={k} value={k}>{NOMS_SORTES[k]}</option>)}
          </select>
        </div>
        <Champ id="ev-nom" libelle="Nom du client" valeur={s.nom} onChange={(v) => regler("nom", v)} erreur={erreur.nom} autoFocus autoComplete="off" />
        <Champ id="ev-mail" libelle="E-mail" type="email" valeur={s.email} onChange={(v) => regler("email", v)} erreur={erreur.email} autoComplete="off" />
        <Champ id="ev-tel" libelle="Téléphone" type="tel" valeur={s.telephone} onChange={(v) => regler("telephone", v)} autoComplete="off" />
        <Champ id="ev-date" libelle="Date" type="date" min={aujourdhui()} valeur={s.date} onChange={(v) => regler("date", v)} erreur={erreur.date} />
        <Champ id="ev-heure" libelle="Heure" valeur={s.heure} onChange={(v) => regler("heure", v)} placeholder="20 h 00" autoComplete="off" />
        <Champ id="ev-convives" libelle="Nombre de personnes" type="number" min={1} inputMode="numeric" valeur={s.convives} onChange={(v) => regler("convives", v)} erreur={erreur.convives} />
        <Champ id="ev-lieu" classe="is-wide" libelle={s.sorte === "traiteur" ? "Adresse de livraison" : "Lieu"} valeur={s.lieu} onChange={(v) => regler("lieu", v)} autoComplete="off" />
        <Zone id="ev-message" classe="is-wide" libelle="Ce que le client demande" valeur={s.message} onChange={(v) => regler("message", v)} aide="Occasion, allergies, budget, souhaits : tout ce qui aide à faire le devis." />
      </div>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

function Reglages() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<ReglagesEvenements>("GET", `${base}/evenements-reglages`), [base]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages des événements" />;
  if (etat.phase === "chargement") return <Attente quoi="des réglages" lignes={3} />;
  return <FormulaireReglages r={etat.donnees} modifiable={peut("evenements.gerer")} onFait={recharger} />;
}

function FormulaireReglages({ r, modifiable, onFait }: { r: ReglagesEvenements; modifiable: boolean; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [s, setS] = useState({ acomptePourcent: String(r.acomptePourcent), validiteDevisJours: String(r.validiteDevisJours), conditions: r.conditions });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = (k: keyof typeof s, v: string) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {}, acompte = entierDe(s.acomptePourcent), validite = entierDe(s.validiteDevisJours);
    if (acompte === null || acompte > 100) e.acomptePourcent = "L’acompte est un pourcentage de 0 à 100.";
    if (validite === null || validite < 1 || validite > 120) e.validiteDevisJours = "Un devis reste valable de 1 à 120 jours.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try { await api("PUT", `${base}/evenements-reglages`, { acomptePourcent: acompte, validiteDevisJours: validite, conditions: s.conditions.trim() }); await onFait(); dire("Les réglages des événements sont enregistrés."); }
    catch (x) { setErreur({ autre: messageDe(x) }); } finally { setOccupe(false); }
  };
  return (
    <form className="fi-section" onSubmit={(ev) => { ev.preventDefault(); void valider(); }} noValidate>
      <fieldset className="fi-fiche st-col st-col--large" disabled={!modifiable || occupe}>
        <p className="fd-caption">Ces réglages s’appliquent aux nouveaux devis. Un devis déjà fait garde l’acompte et les conditions de son jour.</p>
        <div className="fd-form">
          <Champ id="evr-acompte" libelle="Acompte demandé, en %" type="number" min={0} max={100} inputMode="numeric" valeur={s.acomptePourcent} onChange={(v) => regler("acomptePourcent", v)} erreur={erreur.acomptePourcent} aide="0 pour ne demander aucun acompte." />
          <Champ id="evr-validite" libelle="Un devis reste valable, en jours" type="number" min={1} max={120} inputMode="numeric" valeur={s.validiteDevisJours} onChange={(v) => regler("validiteDevisJours", v)} erreur={erreur.validiteDevisJours} />
          <Zone id="evr-conditions" classe="is-wide" libelle="Conditions d’acompte et d’annulation" valeur={s.conditions} onChange={(v) => regler("conditions", v)} aide="Ce texte figure sur chaque devis envoyé au client." />
        </div>
        <Refus>{erreur.autre}</Refus>
      </fieldset>
      {modifiable ? <Bouton type="submit" classe="st-bloc" occupe={occupe}>Enregistrer les réglages</Bouton> : <p className="fd-caption st-note">Votre rôle permet de lire ces réglages, pas de les changer.</p>}
    </form>
  );
}
