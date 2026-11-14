/** Les commandes en ligne, pour la salle (app Commande en ligne) : ce qui attend une réponse, ce qui est en cours, la pause.
    Une chose principale : la liste des commandes. Les réglages sont sur leur propre page. */
import { ecrireMontant } from "@feedy/core";
import { BellRing, Bike, Check, CircleX, Clock, CookingPot, type LucideIcon, MapPin, PackageCheck, Pause as IconePause, Phone, Play, Settings, ShoppingBag, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useDire } from "../../outils";
import { HorsConnexion, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { heure, pluriel } from "../../salle/formes";
import { useEtablissement } from "../../session";
import { Adresse, EchecVente, useMaintenant } from "./commun";
import { type CommandeEnLigne, type EnLigneVue, type Etape, quand } from "./formes";

const ETAPES: Record<Etape, { mot: string; sorte: string; icone: LucideIcon }> = {
  "a-payer": { mot: "À payer", sorte: "", icone: Clock },
  "expiree": { mot: "Abandonnée", sorte: "", icone: CircleX },
  "en-attente": { mot: "À accepter", sorte: " fd-tag--warning", icone: BellRing },
  "acceptee": { mot: "Acceptée", sorte: "", icone: Check },
  "en-preparation": { mot: "En préparation", sorte: "", icone: CookingPot },
  "prete": { mot: "Prête", sorte: " fd-tag--positive", icone: Check },
  "partie": { mot: "Partie en livraison", sorte: "", icone: Bike },
  "retiree": { mot: "Remise au client", sorte: "", icone: PackageCheck },
  "refusee": { mot: "Refusée", sorte: " fd-tag--alert", icone: CircleX },
};
const EN_COURS: Etape[] = ["en-attente", "acceptee", "en-preparation", "prete"];
const DUREES: [number | null, string][] = [[30, "30 minutes"], [60, "Une heure"], [null, "Jusqu’à nouvel ordre"]];
const RAISONS = ["Trop de commandes en cuisine", "Un plat n’est plus disponible", "Nous fermons plus tôt"];
type Ouverte = { sorte: "pause" } | { sorte: "refuser"; commande: CommandeEnLigne };

export function EnLigne() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const maintenant = useMaintenant();
  const vue = useVivant(() => api<EnLigneVue>("GET", `${base}/commande-en-ligne`), [base]);
  const liste = useVivant(() => api<CommandeEnLigne[]>("GET", `${base}/commande-en-ligne/commandes`), [base]);
  const recharger = async () => { await Promise.all([vue.recharger(), liste.recharger()]); };
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, (m) => {
    if (m.type === "commande-en-ligne.commande.recue") dire(typeof m.donnees.numero === "number" ? `Une commande en ligne vient d’arriver : n° ${m.donnees.numero}.` : "Une commande en ligne vient d’arriver.");
    bientot();
  });
  const [onglet, setOnglet] = useState<"cours" | "terminees">("cours");
  const [fenetre, setFenetre] = useState<Ouverte | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  // une commande pour plus tard part en cuisine sans qu'aucun geste ne le dise à cet écran
  useEffect(() => { const m = setInterval(() => void recharger(), 60000); return () => clearInterval(m); }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  // une pause à durée finit seule : on relit l'état à ce moment-là
  const finPause = vue.etat.phase === "pret" ? vue.etat.donnees.pause.jusqua : null;
  useEffect(() => {
    if (!finPause) return;
    const m = setTimeout(() => void vue.recharger(), Math.max(1000, new Date(finPause).getTime() - Date.now() + 1000));
    return () => clearTimeout(m);
  }, [finPause]); // eslint-disable-line react-hooks/exhaustive-deps

  const erreur = vue.etat.phase === "erreur" ? vue.etat.erreur : liste.etat.phase === "erreur" ? liste.etat.erreur : null;
  if (erreur) return <><Tete titre="Commandes en ligne" /><EchecVente erreur={erreur} recharger={recharger} /></>;
  if (vue.etat.phase !== "pret" || liste.etat.phase !== "pret") return (
    <>
      <Tete titre="Commandes en ligne" />
      <div className="vt-grille st-bloc" role="status" aria-label="Chargement des commandes en ligne">{[0, 1, 2].map((n) => <span className="fd-skeleton vt-attente" key={n} aria-hidden="true" />)}</div>
    </>
  );

  const v = vue.etat.donnees, commandes = liste.etat.donnees;
  const peutTraiter = peut("commande-en-ligne.traiter");
  const horsLigne = vue.horsLigne || liste.horsLigne;
  const aAccepter = commandes.filter((c) => c.etape === "en-attente"), suivies = commandes.filter((c) => EN_COURS.includes(c.etape) && c.etape !== "en-attente");
  const terminees = commandes.filter((c) => !EN_COURS.includes(c.etape)).reverse();
  const fermee = v.manque.includes("horaires");

  const agir = async (c: CommandeEnLigne, geste: "accepter" | "remettre", fait: string) => {
    setOccupe(`${c.id}:${geste}`);
    try { await api("POST", `${base}/commande-en-ligne/commandes/${c.id}/${geste}`); await recharger(); dire(fait); }
    catch (e) { dire(messageDe(e), { alerte: true }); await recharger(); } finally { setOccupe(null); }
  };
  const reprendre = async () => {
    setOccupe("reprendre");
    try { await api("DELETE", `${base}/commande-en-ligne/pause`); await vue.recharger(); dire("Les commandes en ligne ont repris. Vos clients peuvent de nouveau commander."); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };

  const carte = (c: CommandeEnLigne) => {
    const e = ETAPES[c.etape], livraison = c.mode === "livraison", finie = !EN_COURS.includes(c.etape);
    return (
      <article className="fd-card vt-commande" key={c.id} aria-label={`Commande n° ${c.numero}, ${livraison ? "livraison" : "retrait"}, ${e.mot.toLowerCase()}`}>
        <div className="vt-commande-tete">
          <h3 className="fd-card-title vt-numero">N° {c.numero}</h3>
          <span className={`fd-tag${e.sorte}`}><Ic i={e.icone} />{e.mot}</span>
        </div>
        <div className="st-line vt-commande-quand">
          <span className="fd-tag"><Ic i={livraison ? Bike : ShoppingBag} />{livraison ? "Livraison" : "Retrait"}</span>
          <span className="st-fort">{c.prevueLe ? `Pour ${quand(c.prevueLe, maintenant)}` : "Dès que possible"}</span>
          {c.recueLe && <span className="fd-caption">reçue à {heure(c.recueLe)}</span>}
        </div>
        <div className="vt-client">
          <span className="st-fort">{c.client.nom ?? "Client sans nom"}</span>
          {c.client.telephone && <a className="st-lien vt-ligne-icone" href={`tel:${c.client.telephone.replace(/[^+\d]/g, "")}`}><Ic i={Phone} />{c.client.telephone}</a>}
          {c.adresseLivraison && <span className="vt-ligne-icone"><Ic i={MapPin} />{c.adresseLivraison}</span>}
        </div>
        {c.allergies && <div className="fd-cart-alert vt-allergie" role="note"><Ic i={TriangleAlert} />Allergie : {c.allergies}</div>}
        <ul className="vt-plats">
          {c.lignes.map((l) => {
            const detail = [...l.options, l.note ?? ""].filter(Boolean).join(", ");
            return <li key={l.id}><b className="fd-num">{l.quantite}</b><span>{l.nom}{detail && <small>{detail}</small>}</span></li>;
          })}
        </ul>
        <div className="fd-sum vt-total"><span>Payé en ligne{c.frais > 0 ? `, dont ${ecrireMontant(c.frais)} de livraison` : ""}</span><b>{ecrireMontant(c.total + c.frais)}</b></div>
        {c.etape === "refusee" && <p className="fd-caption vt-suite">{c.raisonRefus ? `Raison donnée au client : ${c.raisonRefus}. ` : ""}Le client a été remboursé.</p>}
        {!finie && !peutTraiter && <p className="fd-caption vt-suite">Votre rôle ne permet pas de traiter les commandes en ligne.</p>}
        {!finie && peutTraiter && (c.etape === "en-attente" ? (
          <div className="vt-actions">
            <Bouton classe="fd-btn--secondary" onClick={() => setFenetre({ sorte: "refuser", commande: c })}>Refuser</Bouton>
            <Bouton occupe={occupe === `${c.id}:accepter`} onClick={() => void agir(c, "accepter", `La commande n° ${c.numero} est acceptée. Le client est prévenu.`)}>Accepter</Bouton>
          </div>
        ) : c.enCuisine ? (
          <div className="vt-actions">
            <Bouton classe={c.etape === "prete" ? "" : "fd-btn--secondary"} occupe={occupe === `${c.id}:remettre`}
              onClick={() => void agir(c, "remettre", livraison ? `La commande n° ${c.numero} est partie en livraison. Le client est prévenu.` : `La commande n° ${c.numero} est remise au client.`)}>
              {livraison ? "Partie en livraison" : "Remise au client"}
            </Bouton>
          </div>
        ) : (
          <>
            <p className="fd-caption vt-suite">Elle partira seule en cuisine, à temps pour {c.prevueLe ? quand(c.prevueLe, maintenant) : "le prochain créneau"}.</p>
            <div className="vt-actions"><Bouton classe="fd-btn--secondary" onClick={() => setFenetre({ sorte: "refuser", commande: c })}>Refuser</Bouton></div>
          </>
        ))}
      </article>
    );
  };
  const groupe = (nom: string, cs: CommandeEnLigne[]) => cs.length > 0 && (
    <section aria-label={nom}>
      <div className="fd-day"><span>{nom}</span><span>{pluriel(cs.length, "commande", "commandes")}</span></div>
      <div className="vt-grille">{cs.map(carte)}</div>
    </section>
  );

  return (
    <>
      <Tete titre="Commandes en ligne" sous={v.pause.enPause ? "En pause" : fermee ? "Pas encore ouvertes à vos clients" : v.reglages.acceptation === "auto" ? "Ouvertes, acceptées d’office" : "Ouvertes, à accepter une par une"}>
        <TempsReel coupe={coupe && !horsLigne} />
        {peutTraiter && !v.pause.enPause && <Bouton classe="fd-btn--inline fd-btn--secondary" onClick={() => setFenetre({ sorte: "pause" })}><Ic i={IconePause} />Mettre en pause</Bouton>}
        <Link className="fd-btn fd-btn--inline fd-btn--secondary" to="/commandes-en-ligne/reglages"><Ic i={Settings} />Réglages</Link>
      </Tete>

      {horsLigne && <HorsConnexion>Les commandes affichées ne sont plus à jour. Elles se rechargeront au retour du réseau.</HorsConnexion>}
      {v.pause.enPause && (
        <div className="fd-banner fd-banner--warning st-bandeau vt-pause" role="status">
          <Ic i={IconePause} />
          <div className="fd-banner-main">
            <b>Les commandes en ligne sont en pause{v.pause.jusqua ? ` jusqu’à ${heure(v.pause.jusqua)}` : ""}.</b>
            <span>Vos clients ne peuvent plus commander. Les commandes déjà reçues ne changent pas.{v.pause.jusqua ? " Elles reprendront seules à cette heure." : " Elles reprendront quand vous le déciderez."}</span>
          </div>
          {peutTraiter && <Bouton classe="fd-btn--inline" occupe={occupe === "reprendre"} onClick={() => void reprendre()}><Ic i={Play} />Reprendre les commandes</Bouton>}
        </div>
      )}
      {fermee && (
        <div className="fd-banner fd-banner--warning st-bandeau">
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main"><b>Vos clients ne peuvent pas encore commander.</b><span>Il manque vos horaires d’ouverture : sans eux, aucun créneau n’est proposé.</span></div>
          <Link className="fd-btn fd-btn--small" to="/commandes-en-ligne/reglages">Saisir les horaires</Link>
        </div>
      )}
      {v.manque.includes("zones") && (
        <div className="fd-banner fd-banner--warning st-bandeau">
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main"><b>La livraison ne peut pas encore être commandée.</b><span>Il manque une zone de livraison, avec ses codes postaux et ses frais.</span></div>
          <Link className="fd-btn fd-btn--small" to="/commandes-en-ligne/reglages">Ajouter une zone</Link>
        </div>
      )}

      <div className="fd-tabs st-onglets" role="tablist" aria-label="Commandes en ligne">
        <button type="button" className="fd-tabs-item" role="tab" aria-selected={onglet === "cours"} onClick={() => setOnglet("cours")}>En cours{aAccepter.length + suivies.length > 0 && <span className="fd-count vt-compte">{aAccepter.length + suivies.length}</span>}</button>
        <button type="button" className="fd-tabs-item" role="tab" aria-selected={onglet === "terminees"} onClick={() => setOnglet("terminees")}>Terminées</button>
      </div>

      {onglet === "cours" ? (
        aAccepter.length + suivies.length === 0 ? (
          <Vide icone={ShoppingBag} pastel={2} titre="Aucune commande en ligne en cours">
            {fermee ? "Saisissez vos horaires d’ouverture pour que vos clients puissent commander. Les commandes s’afficheront ici dès qu’elles seront payées."
              : v.pause.enPause ? "Les commandes sont en pause. Reprenez-les pour en recevoir de nouvelles."
              : "Les commandes s’affichent ici dès qu’un client a payé, sans recharger la page. Pour en recevoir, partagez l’adresse de votre page de commande."}
          </Vide>
        ) : <div className="st-col st-col--large st-bloc">{groupe("À accepter", aAccepter)}{groupe("Acceptées", suivies)}</div>
      ) : terminees.length === 0 ? (
        <Vide icone={PackageCheck} pastel={1} titre="Aucune commande terminée">Les commandes remises, parties en livraison ou refusées depuis moins de douze heures s’afficheront ici.</Vide>
      ) : <div className="vt-grille st-bloc">{terminees.map(carte)}</div>}

      <section className="vt-page" aria-labelledby="vt-page-titre">
        <h2 className="fd-section-title" id="vt-page-titre">Votre page de commande</h2>
        <p className="fd-caption st-note">Donnez cette adresse à vos clients, ou posez-la sur votre site : ils y commandent à emporter{v.reglages.livraison ? " ou en livraison" : ""}, sans créer de compte.</p>
        <Adresse adresse={v.adresse} ouvrir="Voir la page" />
      </section>

      {fenetre?.sorte === "pause" && <MettreEnPause base={base} onFermer={() => setFenetre(null)} onFait={async (jusqua) => {
        setFenetre(null); await vue.recharger();
        dire(jusqua ? `Les commandes en ligne sont en pause jusqu’à ${heure(jusqua)}.` : "Les commandes en ligne sont en pause. Pensez à les reprendre.");
      }} />}
      {fenetre?.sorte === "refuser" && <Refuser base={base} commande={fenetre.commande} onFermer={() => setFenetre(null)} onFait={async () => {
        const n = fenetre.commande.numero;
        setFenetre(null); await recharger();
        dire(`La commande n° ${n} est refusée. Le client est prévenu et remboursé.`);
      }} />}
    </>
  );
}

/** La pause : trois durées, rien d'autre à décider. */
function MettreEnPause({ base, onFermer, onFait }: { base: string; onFermer: () => void; onFait: (jusqua: string | null) => Promise<void> }) {
  const [minutes, setMinutes] = useState<number | null>(30);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await onFait((await api<{ enPause: boolean; jusqua: string | null }>("POST", `${base}/commande-en-ligne/pause`, minutes ? { minutes } : {})).jusqua); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Mettre les commandes en pause" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Mettre en pause</Bouton></>}>
      <p>Vos clients ne pourront plus commander en ligne pendant ce temps. Les commandes déjà reçues ne changent pas.</p>
      <div className="fd-pills" role="group" aria-label="Durée de la pause">
        {DUREES.map(([m, mot]) => <button type="button" className="fd-pill st-cible" key={mot} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{mot}</button>)}
      </div>
      {refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}
    </Fenetre>
  );
}

/** Refuser une commande : la raison part au client, qui est remboursé sans rien faire. */
function Refuser({ base, commande, onFermer, onFait }: { base: string; commande: CommandeEnLigne; onFermer: () => void; onFait: () => Promise<void> }) {
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!raison.trim()) { setErreur("Indiquez la raison : elle est envoyée au client avec l’annonce du refus."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/commande-en-ligne/commandes/${commande.id}/refuser`, { raison: raison.trim() }); await onFait(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Refuser la commande n° ${commande.numero}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder la commande</Bouton><Bouton type="submit" occupe={occupe}>Refuser et rembourser</Bouton></>}>
      <p>{commande.client.nom ?? "Le client"} est prévenu par e-mail et remboursé de {ecrireMontant(commande.total + commande.frais)}, sans rien avoir à faire.</p>
      <div className="fd-pills" role="group" aria-label="Raisons courantes">
        {RAISONS.map((r) => <button type="button" className="fd-pill st-cible" key={r} aria-pressed={raison === r} onClick={() => { setRaison(r); setErreur(undefined); }}>{r}</button>)}
      </div>
      <Champ id="vt-raison" libelle="Raison donnée au client" valeur={raison} onChange={(x) => { setRaison(x); setErreur(undefined); }} erreur={erreur} maxLength={300} autoComplete="off" />
    </Fenetre>
  );
}
