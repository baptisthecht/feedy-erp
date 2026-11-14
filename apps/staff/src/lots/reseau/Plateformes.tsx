/** Plateformes de livraison (A06) : les commandes des plateformes arrivent dans Feedy, la carte et les ruptures partent vers elles.
    Aucune vraie plateforme n'est reliée pour l'instant : le seul connecteur est une plateforme simulée, et l'écran le dit. */
import { ecrireMontant } from "@feedy/core";
import { Bike, Check, CircleX, Pause, Play, Plus, Settings2, ShoppingBag, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, messageDe, type Plat } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { HorsConnexion, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { heure } from "../../salle/formes";
import { useEtablissement } from "../../session";
import { aujourdhuiDans, ajouterJours, ecrireDate, fuseauDe } from "../complements/commun";
import { Attente, EchecReseau, ecrireTaux, lireNombre, pluriel, Refus, saisieTaux, symbole } from "./commun";
import type { AcceptationFaite, ChiffresPlateformes, CommandePlateforme, PlateformeDisponible, PlateformeVue } from "./formes";
import "./reseau.css";

const ONGLETS = [["commandes", "Commandes"], ["plateformes", "Plateformes reliées"], ["chiffres", "Chiffres"]] as const;
type Onglet = (typeof ONGLETS)[number][0];
const MESSAGE_SIMULEE = "Plateforme simulée : aucune vraie plateforme n’est reliée.";

export function Plateformes() {
  const [params, setParams] = useSearchParams();
  const onglet: Onglet = ONGLETS.find(([k]) => k === params.get("onglet"))?.[0] ?? "commandes";
  return (
    <>
      <Tete titre="Plateformes de livraison" sous="Les commandes des plateformes, sur le même écran que les vôtres" />
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Plateformes de livraison">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setParams({ onglet: k }, { replace: true })}>{nom}</button>)}
      </div>
      {onglet === "commandes" && <Commandes />}
      {onglet === "plateformes" && <Reliees />}
      {onglet === "chiffres" && <Chiffres />}
    </>
  );
}

// ---------- Les commandes

type Ouverte = { sorte: "accepter" | "refuser"; c: CommandePlateforme };

function Commandes() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const liste = useVivant(() => api<CommandePlateforme[]>("GET", `${base}/plateformes/commandes`), [base]);
  const bientot = useBientot(() => void liste.recharger());
  const { coupe } = useFlux(base, (m) => {
    if (m.type === "plateformes.commande.recue") dire("Une commande de plateforme vient d’arriver.");
    if (m.type.startsWith("plateformes.")) bientot();
  });
  useEffect(() => { const m = setInterval(() => void liste.recharger(), 60000); return () => clearInterval(m); }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  const [fenetre, setFenetre] = useState<Ouverte | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (liste.etat.phase === "erreur") return <EchecReseau erreur={liste.etat.erreur} recharger={liste.recharger} quoi="les commandes des plateformes" />;
  if (liste.etat.phase === "chargement") return <div className="rs-grille st-bloc" role="status" aria-label="Chargement des commandes"><span className="fd-skeleton rs-attente-carte" /><span className="fd-skeleton rs-attente-carte" /></div>;
  const cs = liste.etat.donnees, traite = peut("plateformes.traiter");
  const aRepondre = cs.filter((c) => c.statut === "recue"), faites = cs.filter((c) => c.statut !== "recue");
  const recent = (c: CommandePlateforme) => c.decideeLe !== null && Date.now() - new Date(c.decideeLe).getTime() < 12 * 3_600_000;

  const remettre = async (c: CommandePlateforme) => {
    if (!c.commandeId) return;
    setOccupe(`${c.id}:remise`);
    try { await api("POST", `${base}/plateformes/livraisons/${c.commandeId}/remise`); await liste.recharger(); dire("La commande part avec le livreur : elle est fermée."); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <div className="st-col st-col--large">
      <div className="rs-actions st-bloc"><TempsReel coupe={coupe} /></div>
      {(liste.horsLigne) && <HorsConnexion>Les commandes affichées datent de la dernière connexion. Elles se mettront à jour au retour du réseau.</HorsConnexion>}
      <section aria-label="Commandes à accepter">
        <div className="fd-section-header"><h2>À accepter <span className="fd-caption">{aRepondre.length}</span></h2></div>
        {aRepondre.length === 0 ? (
          <Vide icone={ShoppingBag} pastel={2} titre="Aucune commande en attente">Les commandes des plateformes reliées apparaissent ici dès qu’elles arrivent. Pour essayer, envoyez une commande d’essai depuis « Plateformes reliées ».</Vide>
        ) : <div className="rs-grille">{aRepondre.map((c) => <Carte c={c} key={c.id} traite={traite} occupe={occupe} onAccepter={() => setFenetre({ sorte: "accepter", c })} onRefuser={() => setFenetre({ sorte: "refuser", c })} />)}</div>}
        {!traite && aRepondre.length > 0 && <p className="fd-caption st-note">Votre rôle permet de voir les commandes, pas de les accepter ni de les refuser.</p>}
      </section>
      {faites.length > 0 && (
        <section aria-label="Commandes déjà traitées">
          <div className="fd-section-header"><h2>Déjà traitées</h2></div>
          <div className="rs-grille">{faites.map((c) => <Carte c={c} key={c.id} traite={traite} occupe={occupe} onRemettre={c.statut === "acceptee" && c.commandeId && recent(c) ? () => void remettre(c) : undefined} />)}</div>
        </section>
      )}
      {fenetre?.sorte === "accepter" && <Accepter c={fenetre.c} onFermer={() => setFenetre(null)} onFait={liste.recharger} />}
      {fenetre?.sorte === "refuser" && <Refuser c={fenetre.c} onFermer={() => setFenetre(null)} onFait={liste.recharger} />}
    </div>
  );
}

function Carte({ c, traite, occupe, onAccepter, onRefuser, onRemettre }: { c: CommandePlateforme; traite: boolean; occupe: string | null; onAccepter?: () => void; onRefuser?: () => void; onRemettre?: () => void }) {
  const mot = c.statut === "recue" ? { t: "À accepter", s: " fd-tag--warning", i: null } : c.statut === "acceptee" ? { t: "Acceptée", s: " fd-tag--positive", i: Check } : { t: "Refusée", s: " fd-tag--alert", i: CircleX };
  return (
    <article className="fd-card rs-commande" aria-label={`Commande ${c.reference} de ${c.libelle ?? "plateforme"}`}>
      <div className="rs-commande-tete">
        <b>{c.libelle ?? c.plateforme ?? "Plateforme"}</b>
        <span className={`fd-tag${mot.s}`}>{mot.i && <Ic i={mot.i} />}{mot.t}</span>
      </div>
      <span className="fd-caption">Référence {c.reference}, reçue à {heure(c.recueLe)}</span>
      {c.client && (c.client.nom || c.client.telephone) && <span>{[c.client.nom, c.client.telephone].filter(Boolean).join(", ")}</span>}
      <ul className="rs-plats">
        {c.lignes.map((l, n) => <li key={n}><b>{l.quantite}</b><span>{l.nom}{l.note && <small>{l.note}</small>}</span></li>)}
      </ul>
      {c.totalPlateforme !== null && <span className="fd-caption">Total annoncé par la plateforme : {ecrireMontant(c.totalPlateforme)}</span>}
      {c.statut === "acceptee" && <span className="fd-caption">Préparation annoncée : {c.delaiMinutes ?? c.delaiParDefaut ?? "?"}{" "}minutes. La commande est en cuisine comme les vôtres.</span>}
      {c.statut === "refusee" && c.raisonRefus && <span className="fd-caption">Motif : {c.raisonRefus}</span>}
      {c.statut === "recue" && traite && (
        <div className="rs-actions">
          <Bouton classe="fd-btn--small" onClick={onAccepter}><Ic i={Check} />Accepter</Bouton>
          <Bouton classe="fd-btn--small fd-btn--secondary" onClick={onRefuser}>Refuser</Bouton>
        </div>
      )}
      {onRemettre && traite && <div className="rs-actions"><Bouton classe="fd-btn--small fd-btn--secondary" occupe={occupe === `${c.id}:remise`} onClick={onRemettre}>{occupe !== `${c.id}:remise` && <Ic i={Bike} />}Remise au livreur</Bouton></div>}
    </article>
  );
}

function Accepter({ c, onFermer, onFait }: { c: CommandePlateforme; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [delai, setDelai] = useState(String(c.delaiParDefaut ?? 20));
  const [erreur, setErreur] = useState<{ delai?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const n = lireNombre(delai);
    if (!Number.isInteger(n) || n < 1 || n > 180) { setErreur({ delai: "Le délai de préparation est entre 1 et 180 minutes." }); return; }
    setOccupe(true); setErreur({});
    try {
      const r = await api<AcceptationFaite>("POST", `${base}/plateformes/commandes/${c.id}/acceptation`, { delaiMinutes: n });
      await onFait();
      dire(`Commande acceptée : le n° ${r.numero} part en cuisine.${r.plateformeInformee ? "" : " La plateforme n’a pas encore été prévenue : Feedy réessaiera."}${r.simulee ? ` ${MESSAGE_SIMULEE}` : ""}`);
      onFermer();
    } catch (e) { setErreur({ autre: messageDe(e) }); setOccupe(false); await onFait(); }
  };
  return (
    <Fenetre titre="Accepter cette commande ?" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Pas maintenant</Bouton><Bouton type="submit" occupe={occupe}>Accepter et envoyer en cuisine</Bouton></>}>
      <p>La commande {c.reference} devient une commande Feedy et part en cuisine. La plateforme est prévenue du délai.</p>
      <Champ id="pf-delai" libelle="Délai de préparation (minutes)" valeur={delai} onChange={(v) => { setDelai(v); setErreur({}); }} erreur={erreur.delai} inputMode="numeric" autoFocus autoComplete="off" />
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

const RAISONS = ["Trop de commandes en cuisine", "Un plat n’est plus disponible", "Nous fermons plus tôt"];
function Refuser({ c, onFermer, onFait }: { c: CommandePlateforme; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [raison, setRaison] = useState(RAISONS[0]!);
  const [erreur, setErreur] = useState<{ raison?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!raison.trim()) { setErreur({ raison: "Dites pourquoi vous refusez cette commande : la plateforme la transmet au client." }); return; }
    setOccupe(true); setErreur({});
    try {
      const r = await api<{ plateformeInformee: boolean }>("POST", `${base}/plateformes/commandes/${c.id}/refus`, { raison: raison.trim() });
      await onFait(); dire(`Commande refusée.${r.plateformeInformee ? "" : " La plateforme n’a pas encore été prévenue : Feedy réessaiera."}`); onFermer();
    } catch (e) { setErreur({ autre: messageDe(e) }); setOccupe(false); await onFait(); }
  };
  return (
    <Fenetre titre="Refuser cette commande ?" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne pas refuser</Bouton><Bouton type="submit" occupe={occupe}>Refuser la commande</Bouton></>}>
      <p>La plateforme transmet votre motif au client.</p>
      <div className="rs-actions">{RAISONS.map((r) => <button type="button" key={r} className={`fd-btn fd-btn--small${raison === r ? "" : " fd-btn--secondary"}`} aria-pressed={raison === r} onClick={() => setRaison(r)}>{r}</button>)}</div>
      <Champ id="pf-raison" libelle="Motif" valeur={raison} onChange={(v) => { setRaison(v); setErreur({}); }} erreur={erreur.raison} autoComplete="off" />
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

// ---------- Les plateformes reliées

function Reliees() {
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<PlateformeVue[]>("GET", `${base}/plateformes`), [base]);
  const [fenetre, setFenetre] = useState<null | "relier" | { regler: PlateformeVue } | { essai: PlateformeVue }>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="les plateformes" />;
  if (etat.phase === "chargement") return <Attente quoi="des plateformes" />;
  const gere = peut("plateformes.gerer"), traite = peut("plateformes.traiter"), fuseau = fuseauDe(etablissement);
  const pause = async (p: PlateformeVue) => {
    setOccupe(p.id);
    try { await api("POST", `${base}/plateformes/${p.id}/${p.enPause ? "reprise" : "pause"}`, p.enPause ? undefined : {}); await recharger(); dire(p.enPause ? `${p.libelle} reprend les commandes.` : `${p.libelle} est en pause : elle ne prend plus de commande.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <div className="st-col st-col--large">
      <div className="fd-banner st-bloc" role="note"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Seule une plateforme simulée existe pour l’instant.</b><span>Relier Uber Eats, Deliveroo ou une autre demande leur contrat, leurs clés et un connecteur à écrire. En attendant, la plateforme simulée sert à essayer : elle reçoit votre carte et vos ruptures, et vous pouvez lui faire envoyer des commandes d’essai.</span></div></div>
      {gere && <div className="rs-actions"><Bouton classe="fd-btn--small" onClick={() => setFenetre("relier")}><Ic i={Plus} />Relier une plateforme</Bouton></div>}
      {etat.donnees.length === 0 ? (
        <Vide icone={Bike} pastel={3} titre="Aucune plateforme reliée">Reliez une plateforme pour recevoir ses commandes dans Feedy et lui envoyer votre carte et vos ruptures.</Vide>
      ) : (
        <div role="list" aria-label="Plateformes reliées">
          {etat.donnees.map((p) => (
            <div className="fd-row rs-row" role="listitem" key={p.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{p.libelle} {p.simulee && <span className="fd-tag">Simulée</span>}
                  {!p.active ? <span className="fd-tag">Connexion coupée</span> : p.enPause ? <span className="fd-tag fd-tag--warning">En pause</span> : p.etat === "panne" ? <span className="fd-tag fd-tag--warning">En panne</span> : <span className="fd-tag fd-tag--positive">Fonctionne</span>}</span>
                <span className="fd-row-sub st-sub-souple">Commission {ecrireTaux(p.commissionBp)}, préparation {p.delaiPreparation}{" "}minutes, acceptation {p.acceptationAuto ? "automatique" : "à la main"}.</span>
                {p.enPause && <span className="fd-row-sub st-sub-souple">En pause : {p.pauseRaison ?? "cuisine débordée"}. Les commandes qui arrivent quand même sont refusées.</span>}
                {p.enAttente > 0 && <span className="fd-row-sub st-sub-souple">{pluriel(p.enAttente, "envoi attend", "envois attendent")} la plateforme (carte, ruptures). Feedy réessaie seul.</span>}
                {p.derniereErreur && <span className="fd-row-sub st-sub-souple">Dernière erreur : {p.derniereErreur}</span>}
                <span className="fd-row-sub st-sub-souple">Dernière synchronisation : {p.derniereSynchro ? new Date(p.derniereSynchro).toLocaleString("fr-FR", { timeZone: fuseau, dateStyle: "long", timeStyle: "short" }) : "jamais"}.</span>
                <span className="rs-actions st-bloc">
                  <Link className="fd-btn fd-btn--small fd-btn--secondary" to={`/plateformes/${p.id}/carte`}>Carte et prix</Link>
                  {gere && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setFenetre({ regler: p })}><Ic i={Settings2} />Régler</button>}
                  {traite && <Bouton classe="fd-btn--small fd-btn--secondary" occupe={occupe === p.id} onClick={() => void pause(p)}>{occupe !== p.id && <Ic i={p.enPause ? Play : Pause} />}{p.enPause ? "Reprendre les commandes" : "Mettre en pause"}</Bouton>}
                  {gere && p.simulee && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setFenetre({ essai: p })}>Envoyer une commande d’essai</button>}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
      {!gere && <p className="fd-caption">Votre rôle ne permet pas de relier ni de régler une plateforme.</p>}
      {fenetre === "relier" && <Relier deja={etat.donnees.map((p) => p.plateforme)} onFermer={() => setFenetre(null)} onFait={recharger} />}
      {fenetre && typeof fenetre === "object" && "regler" in fenetre && <Regler p={fenetre.regler} onFermer={() => setFenetre(null)} onFait={recharger} />}
      {fenetre && typeof fenetre === "object" && "essai" in fenetre && <Essai p={fenetre.essai} onFermer={() => setFenetre(null)} onFait={recharger} />}
    </div>
  );
}

function lireReglages(commission: string, delai: string): { commissionBp: number; delaiPreparation: number } | { erreur: { commission?: string; delai?: string } } {
  const c = lireNombre(commission), d = lireNombre(delai), erreur: { commission?: string; delai?: string } = {};
  if (commission.trim() === "" || !Number.isFinite(c) || c < 0 || c > 100) erreur.commission = "La commission est un taux entre 0 et 100 %, par exemple 25.";
  if (!Number.isInteger(d) || d < 1 || d > 180) erreur.delai = "Le délai de préparation est entre 1 et 180 minutes.";
  return erreur.commission || erreur.delai ? { erreur } : { commissionBp: Math.round(c * 100), delaiPreparation: d };
}

function Relier({ deja, onFermer, onFait }: { deja: string[]; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [dispo] = useCharge(() => api<PlateformeDisponible[]>("GET", `${base}/plateformes/disponibles`), [base]);
  const libres = dispo.phase === "pret" ? dispo.donnees.filter((d) => !deja.includes(d.plateforme)) : [];
  const [choix, setChoix] = useState("");
  const [libelle, setLibelle] = useState("");
  const [commission, setCommission] = useState("0");
  const [delai, setDelai] = useState("20");
  const [auto, setAuto] = useState(false);
  const [avecCarte, setAvecCarte] = useState(true);
  const [accord, setAccord] = useState(false);
  const [erreur, setErreur] = useState<{ commission?: string; delai?: string; accord?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const plateforme = choix || libres[0]?.plateforme || "";
  const valider = async () => {
    const r = lireReglages(commission, delai);
    if ("erreur" in r) { setErreur(r.erreur); return; }
    if (!accord) { setErreur({ accord: "Relier une plateforme lui donne la carte et les ruptures, et vous envoie ses commandes : cochez la case pour confirmer votre accord." }); return; }
    if (!plateforme) { setErreur({ autre: "Il n’y a aucune plateforme à relier." }); return; }
    setOccupe(true); setErreur({});
    try { const res = await api<{ message?: string }>("POST", `${base}/plateformes`, { plateforme, ...(libelle.trim() && { libelle: libelle.trim() }), ...r, acceptationAuto: auto, avecCarte, accord: true }); await onFait(); dire(res.message ?? "La plateforme est reliée."); onFermer(); }
    catch (e) { setErreur({ autre: messageDe(e) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Relier une plateforme" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe} disabled={libres.length === 0}>Relier la plateforme</Bouton></>}>
      {dispo.phase === "chargement" ? <p className="fd-caption" role="status">Chargement…</p> : dispo.phase === "erreur" ? <Refus>{dispo.erreur.message}</Refus> : libres.length === 0 ? <p>Toutes les plateformes disponibles sont déjà reliées.</p> : (
        <>
          <div className="fd-field"><label htmlFor="pf-choix">Plateforme</label>
            <select className="fd-input" id="pf-choix" value={plateforme} onChange={(e) => setChoix(e.target.value)}>{libres.map((d) => <option key={d.plateforme} value={d.plateforme}>{d.nom}{d.simulee ? " (simulée)" : ""}</option>)}</select>
          </div>
          <Champ id="pf-libelle" libelle="Nom affiché (facultatif)" valeur={libelle} onChange={setLibelle} autoComplete="off" />
          <div className="rs-champs">
            <Champ id="pf-commission" libelle="Commission (%)" valeur={commission} onChange={(v) => { setCommission(v); setErreur({}); }} erreur={erreur.commission} inputMode="decimal" autoComplete="off" />
            <Champ id="pf-delai-def" libelle="Préparation (minutes)" valeur={delai} onChange={(v) => { setDelai(v); setErreur({}); }} erreur={erreur.delai} inputMode="numeric" autoComplete="off" />
          </div>
          <label className="rs-case"><input className="fd-tick" type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Accepter les commandes automatiquement</label>
          <label className="rs-case"><input className="fd-tick" type="checkbox" checked={avecCarte} onChange={(e) => setAvecCarte(e.target.checked)} />Proposer toute ma carte sur cette plateforme</label>
          <label className="rs-case"><input className="fd-tick" type="checkbox" checked={accord} onChange={(e) => { setAccord(e.target.checked); setErreur({}); }} />Je donne mon accord : la plateforme reçoit ma carte et mes ruptures, et m’envoie ses commandes.</label>
          <Refus>{erreur.accord}</Refus>
        </>
      )}
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

function Regler({ p, onFermer, onFait }: { p: PlateformeVue; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [commission, setCommission] = useState(saisieTaux(p.commissionBp));
  const [delai, setDelai] = useState(String(p.delaiPreparation));
  const [auto, setAuto] = useState(p.acceptationAuto);
  const [erreur, setErreur] = useState<{ commission?: string; delai?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const r = lireReglages(commission, delai);
    if ("erreur" in r) { setErreur(r.erreur); return; }
    setOccupe(true); setErreur({});
    try { await api("PATCH", `${base}/plateformes/${p.id}`, { ...r, acceptationAuto: auto }); await onFait(); dire("Les réglages sont enregistrés."); onFermer(); }
    catch (e) { setErreur({ autre: messageDe(e) }); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Régler ${p.libelle}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer les réglages</Bouton></>}>
      <div className="rs-champs">
        <Champ id="pr-commission" libelle="Commission (%)" valeur={commission} onChange={(v) => { setCommission(v); setErreur({}); }} erreur={erreur.commission} aide="Le taux que la plateforme garde sur chaque commande." inputMode="decimal" autoFocus autoComplete="off" />
        <Champ id="pr-delai" libelle="Préparation (minutes)" valeur={delai} onChange={(v) => { setDelai(v); setErreur({}); }} erreur={erreur.delai} inputMode="numeric" autoComplete="off" />
      </div>
      <label className="rs-case"><input className="fd-tick" type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Accepter les commandes automatiquement</label>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

function Essai({ p, onFermer, onFait }: { p: PlateformeVue; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [plats] = useCharge(() => api<Plat[]>("GET", `${base}/carte`), [base]);
  const [lignes, setLignes] = useState<{ platId: string; quantite: string }[]>([{ platId: "", quantite: "1" }]);
  const [client, setClient] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const liste = plats.phase === "pret" ? plats.donnees : [];
  const valider = async () => {
    const valides = lignes.filter((l) => l.platId).map((l) => ({ platId: l.platId, quantite: Math.round(lireNombre(l.quantite)) }));
    if (valides.length === 0 || valides.some((l) => !Number.isInteger(l.quantite) || l.quantite < 1)) { setErreur("Choisissez au moins un plat, avec une quantité d’au moins 1."); return; }
    setOccupe(true); setErreur(null);
    try {
      await api("POST", `${base}/plateformes/${p.id}/commande-d-essai`, { reference: `ESSAI-${Date.now().toString(36).toUpperCase()}`, lignes: valides, ...(client.trim() && { client: { nom: client.trim() } }) });
      await onFait(); dire(`Commande d’essai envoyée. ${MESSAGE_SIMULEE} Elle apparaît dans « Commandes ».`); onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Envoyer une commande d’essai" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Envoyer la commande d’essai</Bouton></>}>
      <p>{MESSAGE_SIMULEE} Cette commande fait comme si {p.libelle} l’avait envoyée : à vous de l’accepter ou de la refuser.</p>
      {lignes.map((l, n) => (
        <div className="rs-champs" key={n}>
          <div className="fd-field"><label htmlFor={`es-plat-${n}`}>Plat</label>
            <select className="fd-input" id={`es-plat-${n}`} value={l.platId} onChange={(e) => setLignes((ls) => ls.map((x, i) => i === n ? { ...x, platId: e.target.value } : x))}>
              <option value="">Choisir un plat</option>{liste.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}
            </select>
          </div>
          <Champ id={`es-qte-${n}`} libelle="Quantité" valeur={l.quantite} onChange={(v) => setLignes((ls) => ls.map((x, i) => i === n ? { ...x, quantite: v } : x))} inputMode="numeric" autoComplete="off" />
        </div>
      ))}
      <div className="rs-actions"><button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setLignes((ls) => [...ls, { platId: "", quantite: "1" }])}><Ic i={Plus} />Ajouter un plat</button></div>
      <Champ id="es-client" libelle="Nom du client (facultatif)" valeur={client} onChange={setClient} autoComplete="off" />
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

// ---------- Les chiffres

function Chiffres() {
  const { base, etablissement } = useEtablissement();
  const aujourdhui = aujourdhuiDans(fuseauDe(etablissement));
  const [du, setDu] = useState(ajouterJours(aujourdhui, -6));
  const [au, setAu] = useState(aujourdhui);
  const valide = du !== "" && au !== "" && du <= au;
  const [etat, recharger] = useCharge(async () => (valide ? api<ChiffresPlateformes>("GET", `${base}/plateformes/chiffres?du=${du}&au=${au}`) : null), [base, du, au]);
  return (
    <div className="st-col st-col--large">
      <div className="rs-champs st-bloc">
        <Champ id="pc-du" libelle="Du" type="date" valeur={du} onChange={setDu} max={au} />
        <Champ id="pc-au" libelle="Au" type="date" valeur={au} onChange={setAu} min={du} />
      </div>
      {!valide && <Refus>Indiquez une période : le premier jour ne peut pas venir après le dernier.</Refus>}
      {etat.phase === "erreur" ? <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="les chiffres des plateformes" />
        : etat.phase === "chargement" ? <Attente quoi="des chiffres" lignes={3} />
        : etat.donnees === null ? null : <TableauChiffres c={etat.donnees} />}
    </div>
  );
}

function TableauChiffres({ c }: { c: ChiffresPlateformes }) {
  const m = symbole(c.monnaie);
  if (c.plateformes.length === 0) return <Vide icone={Bike} pastel={3} titre="Aucune plateforme reliée">Les chiffres apparaissent dès qu’une plateforme est reliée et qu’elle a des commandes.</Vide>;
  return (
    <>
      <p className="fd-caption">Du {ecrireDate(c.periode.du)} au {ecrireDate(c.periode.au)}. {c.note}</p>
      <div className="rs-chiffres">
        <div className="fd-kpi rs-chiffre"><span>Ventes des plateformes</span><b>{ecrireMontant(c.total.ttc, m)}</b></div>
        <div className="fd-kpi rs-chiffre"><span>Commissions</span><b>{ecrireMontant(c.total.commission, m)}</b></div>
        <div className="fd-kpi rs-chiffre"><span>Ce que vous gardez, avant versement</span><b>{ecrireMontant(c.total.net, m)}</b></div>
        <div className="fd-kpi rs-chiffre"><span>Reste du restaurant</span><b>{ecrireMontant(c.restaurant.ttc, m)}</b></div>
      </div>
      <div role="list" aria-label="Chiffres par plateforme">
        {c.plateformes.map((p) => (
          <div className="fd-row rs-row" role="listitem" key={p.plateforme}>
            <span className="fd-row-main">
              <span className="fd-row-title st-titre-souple">{p.libelle}</span>
              <span className="fd-row-sub st-sub-souple">{pluriel(p.commandes, "commande", "commandes")}{p.ticketMoyen !== null ? `, ${ecrireMontant(p.ticketMoyen, m)} en moyenne` : ""}. Commission {ecrireTaux(p.commissionBp)} : {ecrireMontant(p.commission, m)}. Vous gardez {ecrireMontant(p.net, m)}.</span>
            </span>
            <span className="fd-row-end">{ecrireMontant(p.ttc, m)}</span>
          </div>
        ))}
      </div>
    </>
  );
}
