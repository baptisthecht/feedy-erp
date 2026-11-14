/** Marques virtuelles (A47) : plusieurs enseignes servies par une seule cuisine. La liste des enseignes, leurs chiffres, et les bons de cuisine avec le nom de l'enseigne. */
import { ecrireMontant } from "@feedy/core";
import { ChefHat, Plus, Store } from "lucide-react";
import { useEffect } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Champ, Ic, useCharge } from "../../outils";
import { HorsConnexion, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { useState } from "react";
import { aujourdhuiDans, ajouterJours, ecrireDate, fuseauDe } from "../complements/commun";
import { useEtablissement } from "../../session";
import { Attente, EchecReseau, pluriel, Refus, symbole } from "./commun";
import type { BonMarque, ChiffresMarques, EnseigneVue } from "./formes";
import "./reseau.css";

const ONGLETS = [["enseignes", "Enseignes"], ["bons", "Bons de cuisine"], ["chiffres", "Chiffres"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Marques() {
  const [params, setParams] = useSearchParams();
  const onglet: Onglet = ONGLETS.find(([k]) => k === params.get("onglet"))?.[0] ?? "enseignes";
  return (
    <>
      <Tete titre="Marques virtuelles" sous="Plusieurs enseignes, une seule cuisine" />
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Marques virtuelles">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setParams({ onglet: k }, { replace: true })}>{nom}</button>)}
      </div>
      {onglet === "enseignes" && <Enseignes />}
      {onglet === "bons" && <Bons />}
      {onglet === "chiffres" && <Chiffres />}
    </>
  );
}

// ---------- Les enseignes

function Enseignes() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<EnseigneVue[]>("GET", `${base}/marques`), [base]);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="les marques virtuelles" />;
  if (etat.phase === "chargement") return <Attente quoi="des enseignes" />;
  const gere = peut("marques-virtuelles.gerer");
  return (
    <div className="st-col st-col--large">
      <p className="st-bloc">Une enseigne a son nom, ses horaires et son propre choix de plats de la Carte, avec un nom et un prix à elle. Le stock, la cuisine et l’écran sont les mêmes : un plat épuisé l’est pour toutes les enseignes, et la comptabilité reste celle du restaurant.</p>
      {gere && <div className="rs-actions"><Link className="fd-btn fd-btn--small" to="/marques/nouvelle"><Ic i={Plus} />Créer une enseigne</Link></div>}
      {etat.donnees.length === 0 ? (
        <Vide icone={Store} pastel={4} titre="Aucune enseigne">{gere ? "Créez une première enseigne, puis choisissez les plats de la Carte qu’elle vend." : "Aucune enseigne n’a encore été créée. Le gérant peut en créer."}</Vide>
      ) : (
        <div role="list" aria-label="Enseignes">
          {etat.donnees.map((e) => (
            <div className="fd-row rs-row" role="listitem" key={e.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple"><Link to={`/marques/${e.id}`}>{e.nom}</Link> {!e.active ? <span className="fd-tag">Désactivée</span> : e.ouverte ? <span className="fd-tag fd-tag--positive">Ouverte</span> : <span className="fd-tag">Fermée</span>}</span>
                <span className="fd-row-sub st-sub-souple">{pluriel(e.plats, "plat", "plats")}{e.plateformes.length ? `, sur ${e.plateformes.join(", ")}` : ""}{e.horaires ? "" : ", ouverte à toute heure"}.</span>
              </span>
              <Link className="fd-btn fd-btn--small fd-btn--secondary" to={`/marques/${e.id}`} aria-label={`Ouvrir l’enseigne ${e.nom}`}>Ouvrir</Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Les bons de cuisine

function Bons() {
  const { base } = useEtablissement();
  const bons = useVivant(() => api<BonMarque[]>("GET", `${base}/marques/bons`), [base]);
  const bientot = useBientot(() => void bons.recharger());
  const { coupe } = useFlux(base, (m) => { if (m.type.startsWith("marques-virtuelles.") || m.type.startsWith("ecran-cuisine.") || m.type.startsWith("salle.")) bientot(); });
  useEffect(() => { const m = setInterval(() => void bons.recharger(), 30000); return () => clearInterval(m); }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  if (bons.etat.phase === "erreur") return <EchecReseau erreur={bons.etat.erreur} recharger={bons.recharger} quoi="les bons de la cuisine" />;
  if (bons.etat.phase === "chargement") return <Attente quoi="des bons" />;
  const liste = bons.etat.donnees;
  return (
    <div className="st-col st-col--large">
      <p className="fd-caption st-bloc">Ce sont les bons de l’écran cuisine, avec l’enseigne de chaque commande et ses consignes d’emballage.</p>
      <div className="rs-actions"><TempsReel coupe={coupe} /></div>
      {bons.horsLigne && <HorsConnexion>Les bons affichés datent de la dernière connexion.</HorsConnexion>}
      {liste.length === 0 ? (
        <Vide icone={ChefHat} pastel={2} titre="Aucun bon en cuisine">Les commandes de vos enseignes apparaissent ici dès qu’elles partent en cuisine.</Vide>
      ) : (
        <div className="rs-grille">
          {liste.map((b) => (
            <article className="fd-card rs-commande" key={`${b.commandeId}:${b.envoi}`} aria-label={`Bon ${b.numero}${b.enseigne ? `, ${b.enseigne}` : ""}`}>
              <div className="rs-commande-tete">
                <b>{b.enseigne ?? "Restaurant"} · n° {b.numero}</b>
                {b.pret ? <span className="fd-tag fd-tag--positive">Prêt</span> : b.enRetard ? <span className="fd-tag fd-tag--warning">En retard, {b.minutes} min</span> : <span className="fd-tag">{b.minutes} min</span>}
              </div>
              {b.origine && <span className="fd-caption">{b.origine.startsWith("plateforme:") ? `Plateforme : ${b.origine.slice(11)}` : b.origine}</span>}
              {b.allergies && <span className="fd-tag fd-tag--warning">Allergie : {b.allergies}</span>}
              <ul className="rs-plats">{b.lignes.map((l) => <li key={l.id}><b>{l.quantite}</b><span>{l.nom}{(l.options.length > 0 || l.note) && <small>{[...l.options, l.note].filter(Boolean).join(", ")}</small>}</span></li>)}</ul>
              {b.emballage && <span className="fd-caption">Emballage : {b.emballage}</span>}
              {b.consignes && <span className="fd-caption">Consignes : {b.consignes}</span>}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Les chiffres

function Chiffres() {
  const { base, etablissement } = useEtablissement();
  const aujourdhui = aujourdhuiDans(fuseauDe(etablissement));
  const [du, setDu] = useState(ajouterJours(aujourdhui, -6));
  const [au, setAu] = useState(aujourdhui);
  const valide = du !== "" && au !== "" && du <= au;
  const [etat, recharger] = useCharge(async () => (valide ? api<ChiffresMarques>("GET", `${base}/marques/chiffres?du=${du}&au=${au}`) : null), [base, du, au]);
  return (
    <div className="st-col st-col--large">
      <div className="rs-champs st-bloc">
        <Champ id="mc-du" libelle="Du" type="date" valeur={du} onChange={setDu} max={au} />
        <Champ id="mc-au" libelle="Au" type="date" valeur={au} onChange={setAu} min={du} />
      </div>
      {!valide && <Refus>Indiquez une période : le premier jour ne peut pas venir après le dernier.</Refus>}
      {etat.phase === "erreur" ? <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="les chiffres des enseignes" />
        : etat.phase === "chargement" ? <Attente quoi="des chiffres" lignes={3} />
        : etat.donnees === null ? null : <Tableau c={etat.donnees} />}
    </div>
  );
}

function Tableau({ c }: { c: ChiffresMarques }) {
  const m = symbole(c.monnaie);
  const lignes = [...c.enseignes, ...(c.sansEnseigne.commandes > 0 ? [c.sansEnseigne] : [])];
  return (
    <>
      <p className="fd-caption">Du {ecrireDate(c.periode.du)} au {ecrireDate(c.periode.au)}. La comptabilité reste celle du restaurant : les enseignes et le reste font exactement le chiffre du restaurant.</p>
      <div className="rs-chiffres"><div className="fd-kpi rs-chiffre"><span>Chiffre du restaurant, toutes taxes</span><b>{ecrireMontant(c.restaurant.ttc, m)}</b></div><div className="fd-kpi rs-chiffre"><span>Commandes</span><b>{c.restaurant.commandes.toLocaleString("fr-FR")}</b></div></div>
      {lignes.length === 0 ? <Vide icone={Store} pastel={4} titre="Aucune enseigne">Les chiffres apparaissent dès qu’une enseigne existe.</Vide> : (
        <div role="list" aria-label="Chiffres par enseigne">
          {lignes.map((l) => (
            <div className="fd-row rs-row" role="listitem" key={l.enseigne}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{l.enseigne}</span>
                <span className="fd-row-sub st-sub-souple">{pluriel(l.commandes, "commande", "commandes")}{l.ticketMoyen !== null ? `, ${ecrireMontant(l.ticketMoyen, m)} en moyenne` : ""}. Hors taxes {ecrireMontant(l.ht, m)}, TVA {ecrireMontant(l.tva, m)}.</span>
              </span>
              <span className="fd-row-end">{ecrireMontant(l.ttc, m)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
