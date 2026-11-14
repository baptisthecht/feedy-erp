/** Prévisions (A41) : les couverts et le chiffre d'affaires des sept prochains jours, la prévision face à la réalité, et les événements locaux. */
import { ecrireMontant } from "@feedy/core";
import { CalendarPlus, TrendingUp, Trash2 } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, aujourdhuiDans, ajouterJours, Avertissement, Echec, ecrireDate, ecrireJour, ERREUR_ENTIER, fuseauDe, lireEntier, majuscule, NBSP, Onglets, pluriel, Refus, signe, Trait } from "./commun";
import type { Comparaison, Confiance, EvenementLocal, PrevisionJour, Semaine } from "./formes";

const ONGLETS = [["semaine", "Les sept jours"], ["comparaison", "Prévu et réel"], ["evenements", "Événements locaux"]] as const;
type Onglet = (typeof ONGLETS)[number][0];
const CONFIANCE: Record<Confiance, { mot: string; classe: string }> = { faible: { mot: "Confiance faible", classe: " fd-tag--warning" }, moyenne: { mot: "Confiance moyenne", classe: "" }, bonne: { mot: "Bonne confiance", classe: " fd-tag--positive" } };
const entier = (n: number) => Math.round(n).toLocaleString("fr-FR");

export function Previsions() {
  const [params, setParams] = useSearchParams();
  const onglet: Onglet = ONGLETS.find(([k]) => k === params.get("onglet"))?.[0] ?? "semaine";
  return (
    <>
      <Tete titre="Prévisions" sous="Couverts et chiffre d’affaires attendus" />
      <Onglets liste={ONGLETS} actif={onglet} onChoix={(k) => setParams((p) => { const n = new URLSearchParams(p); n.set("onglet", k); return n; }, { replace: true })} nom="Prévisions" />
      {onglet === "semaine" && <SemaineEcran />}
      {onglet === "comparaison" && <ComparaisonEcran />}
      {onglet === "evenements" && <EvenementsEcran />}
    </>
  );
}

// ---------- Les sept prochains jours

function SemaineEcran() {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<Semaine>("GET", `${base}/previsions`), [base]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les prévisions" />;
  if (etat.phase === "chargement") return <Attente quoi="des prévisions" lignes={7} />;
  const s = etat.donnees;
  const prevus = s.jours.filter((j): j is Extract<PrevisionJour, { prevu: true }> => j.prevu);
  const maxCouverts = Math.max(1, ...prevus.map((j) => j.couverts.haut));
  if (prevus.length === 0) return (
    <div className="st-col qt-prev">
      <Vide icone={TrendingUp} pastel={5} titre="Pas encore de prévision">
        Feedy prévoit d’après vos ventes passées, jour de la semaine par jour de la semaine. Il lui faut quelques semaines de ventes : {s.jours[0] && !s.jours[0].prevu ? s.jours[0].message : "revenez après quelques services."}
      </Vide>
    </div>
  );
  return (
    <div className="st-col st-col--large qt-prev">
      <p className="fd-caption">Chiffre d’affaires {s.chiffreEnTtc ? "toutes taxes comprises" : "hors taxes"}. La fourchette montre ce qui est probable, pas ce qui est sûr.</p>
      <div role="list">{s.jours.map((j) => (
        <div className="fd-row qt-prev-jour" role="listitem" key={j.jour}>
          <span className="fd-row-main">
            <span className="fd-row-title">{majuscule(j.nomDuJour)} {ecrireJour(j.jour).split(" ").slice(1).join(" ")}{j.jour === s.aujourdhui ? " (aujourd’hui)" : ""}</span>
            {j.prevu ? (
              <>
                <span className="fd-row-sub st-sub-souple">Entre {entier(j.couverts.bas)} et {entier(j.couverts.haut)} couverts · chiffre d’affaires entre {ecrireMontant(j.ca.bas)} et {ecrireMontant(j.ca.haut)}{j.reservations > 0 ? ` · ${pluriel(j.reservations, "couvert réservé", "couverts réservés")}` : ""}</span>
                <Trait part={j.couverts.prevu / maxCouverts} />
                {j.raisons.length > 0 && <span className="fd-row-sub st-sub-souple">{j.raisons.join(" ; ")}</span>}
              </>
            ) : <span className="fd-row-sub st-sub-souple">{j.message}</span>}
          </span>
          {j.prevu ? (
            <span className="qt-fin">
              <span className="fd-row-end">{pluriel(j.couverts.prevu, "couvert", "couverts")}</span>
              <span className="fd-row-end">{ecrireMontant(j.ca.prevu)}</span>
              <span className={`fd-tag${CONFIANCE[j.confiance].classe}`}>{CONFIANCE[j.confiance].mot}</span>
            </span>
          ) : <span className="fd-tag">{j.raison === "ferme-habituellement" ? "Fermé d’habitude" : "Pas assez de ventes"}</span>}
        </div>
      ))}</div>
      {!s.meteo.branchee && <Avertissement>{s.meteo.message}</Avertissement>}
      <Avertissement ton={s.joursFeries.connu ? "" : "warning"} titre={s.joursFeries.connu ? undefined : "Jours fériés inconnus pour votre pays"}>{s.joursFeries.avertissement}</Avertissement>
    </div>
  );
}

// ---------- Ce qui était prévu, face à ce qui s'est passé

function ComparaisonEcran() {
  const { base, etablissement } = useEtablissement();
  const hier = ajouterJours(aujourdhuiDans(fuseauDe(etablissement)), -1);
  const [du, setDu] = useState(ajouterJours(hier, -13)), [au, setAu] = useState(hier);
  const [applique, setApplique] = useState({ du, au });
  const [etat, recharger] = useCharge(() => api<Comparaison>("GET", `${base}/previsions/comparaison?du=${applique.du}&au=${applique.au}`), [base, applique]);
  const periode = (
    <form className="qt-periode" onSubmit={(e) => { e.preventDefault(); if (du && au && du <= au) setApplique({ du, au }); }} noValidate>
      <Champ id="pv-du" libelle="Du" type="date" valeur={du} onChange={setDu} />
      <Champ id="pv-au" libelle="Au" type="date" valeur={au} onChange={setAu} erreur={du > au ? "La fin doit venir après le début." : undefined} />
      <Bouton type="submit" classe="fd-btn--small fd-btn--inline">Afficher cette période</Bouton>
    </form>
  );
  if (etat.phase === "erreur") return <>{periode}<Echec erreur={etat.erreur} recharger={recharger} quoi="la comparaison des prévisions" /></>;
  if (etat.phase === "chargement") return <>{periode}<Attente quoi="de la comparaison" /></>;
  const c = etat.donnees;
  if (c.comparaisons.length === 0) return <>{periode}<Vide icone={TrendingUp} pastel={5} titre="Rien à comparer sur cette période">Feedy garde ses prévisions des jours à venir : quand ces jours seront passés, vous verrez ici si elles étaient justes. Ouvrez l’onglet Les sept jours pour qu’elles soient gardées.</Vide></>;
  return (
    <div className="st-col st-col--large qt-prev">
      {periode}
      <div className="qt-chiffres">
        <div className="fd-kpi"><span>Jours dans la fourchette</span><b>{c.bilan.dansLaFourchette}{NBSP}sur{NBSP}{c.bilan.jours}</b></div>
        <div className="fd-kpi"><span>Erreur moyenne sur les couverts</span><b>{c.bilan.erreurMoyennePourcent === null ? "Inconnue" : `${c.bilan.erreurMoyennePourcent.toLocaleString("fr-FR")}${NBSP}%`}</b></div>
      </div>
      <div role="list">{[...c.comparaisons].reverse().map((x) => (
        <div className="fd-row" role="listitem" key={x.jour}>
          <span className="fd-row-main">
            <span className="fd-row-title">{majuscule(ecrireJour(x.jour))}</span>
            <span className="fd-row-sub st-sub-souple">Couverts : {entier(x.couverts.prevu)} prévus, {entier(x.couverts.reel)} réels{x.couverts.ecartPourcent !== null ? ` (${signe(x.couverts.ecartPourcent)}${NBSP}%)` : ""} · chiffre d’affaires : {ecrireMontant(x.ca.prevu)} prévus, {ecrireMontant(x.ca.reel)} réels</span>
          </span>
          <span className={`fd-tag${x.couverts.dansLaFourchette ? " fd-tag--positive" : " fd-tag--warning"}`}>{x.couverts.dansLaFourchette ? "Dans la fourchette" : "Hors fourchette"}</span>
        </div>
      ))}</div>
      {c.sansPrevision.length > 0 && <p className="fd-caption">Sans prévision gardée : {pluriel(c.sansPrevision.length, "jour", "jours")} sur la période.</p>}
    </div>
  );
}

// ---------- Les événements locaux

function EvenementsEcran() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<EvenementLocal[]>("GET", `${base}/previsions/evenements`), [base]);
  const [ajout, setAjout] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const peutAjouter = peut("previsions.evenements");
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les événements locaux" />;
  if (etat.phase === "chargement") return <Attente quoi="des événements" lignes={3} />;
  const supprimer = async (e: EvenementLocal) => {
    setRefus(null);
    try { await api("DELETE", `${base}/previsions/evenements/${e.id}`); await recharger(); dire(`${e.nom} est retiré.`); } catch (er) { setRefus(messageDe(er)); }
  };
  return (
    <div className="st-col st-col--large qt-prev">
      <div className="st-line qt-entete">
        <p className="fd-caption qt-grow">Un match, un marché, un concert : dites ce qu’il change, et la prévision de ce jour-là en tient compte.</p>
        {peutAjouter && <button type="button" className="fd-btn fd-btn--small fd-btn--inline" onClick={() => setAjout(true)}><Ic i={CalendarPlus} />Ajouter un événement</button>}
      </div>
      <Refus>{refus}</Refus>
      {etat.donnees.length === 0 ? (
        <Vide icone={CalendarPlus} pastel={5} titre="Aucun événement à venir">Ajoutez ce qui peut changer votre fréquentation : un match à la télé, un marché, un concert, une fête de quartier.</Vide>
      ) : (
        <div role="list">{etat.donnees.map((e) => (
          <div className="fd-row" role="listitem" key={e.id}>
            <span className="fd-row-main"><span className="fd-row-title">{e.nom}</span><span className="fd-row-sub">{majuscule(ecrireDate(e.jour))} · effet attendu : {signe(e.effet)}{NBSP}%</span></span>
            {peutAjouter && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => void supprimer(e)} aria-label={`Retirer ${e.nom}`}><Ic i={Trash2} />Retirer</button>}
          </div>
        ))}</div>
      )}
      {ajout && <Evenement onFermer={() => setAjout(false)} onFait={async () => { await recharger(); dire("L’événement est ajouté. Les prévisions en tiennent compte."); }} />}
    </div>
  );
}

function Evenement({ onFermer, onFait }: { onFermer: () => void; onFait: () => Promise<void> }) {
  const { base, etablissement } = useEtablissement();
  const [jour, setJour] = useState(aujourdhuiDans(fuseauDe(etablissement))), [nom, setNom] = useState(""), [effet, setEffet] = useState("");
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const e: Record<string, string> = {}, v = lireEntier(effet);
    if (!jour) e.jour = "Indiquez le jour de l’événement.";
    if (!nom.trim()) e.nom = "Donnez un nom à l’événement : match, marché, concert…";
    if (v === null || v === "erreur") e.effet = v === null ? "Écrivez l’effet attendu en pourcents." : ERREUR_ENTIER; else if (v < -90 || v > 300) e.effet = "L’effet va de −90 à 300 %.";
    setErreurs(e);
    if (Object.keys(e).length) return;
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/previsions/evenements`, { jour, nom: nom.trim(), effet: v }); onFermer(); await onFait(); }
    catch (er) { setRefus(messageDe(er)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter un événement" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter l’événement</Bouton></>}>
      <Champ id="ev-nom" libelle="Nom" valeur={nom} onChange={(v) => { setNom(v); setErreurs({}); }} erreur={erreurs.nom} autoComplete="off" autoFocus />
      <Champ id="ev-jour" libelle="Jour" type="date" valeur={jour} onChange={(v) => { setJour(v); setErreurs({}); }} erreur={erreurs.jour} />
      <Champ id="ev-effet" libelle="Effet attendu sur la fréquentation, en %" valeur={effet} onChange={(v) => { setEffet(v); setErreurs({}); }} erreur={erreurs.effet} inputMode="text" autoComplete="off"
        aide="−20 si l’événement fait fuir du monde, 30 s’il en amène." />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
