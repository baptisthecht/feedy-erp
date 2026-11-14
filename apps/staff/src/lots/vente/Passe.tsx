/** L'écran du passe (app Écran du passe). Plein écran, thème sombre, densité « confort », comme l'écran cuisine :
    il se lit à deux ou trois mètres. Par table ou par commande à emporter : ce qui est prêt, ce qui manque et à quel poste, dans l'ordre de départ.
    On n'y saisit rien : ce sont les gestes de l'écran cuisine qui le font avancer. */
import { Check, ChevronLeft, Clock, CookingPot, Hourglass, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../../api";
import { Ic } from "../../outils";
import { HorsConnexion, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { nomTable, pluriel } from "../../salle/formes";
import { useEtablissement } from "../../session";
import { EchecVente } from "./commun";
import { CANAUX, type Depart, nomPoste, type PlatPasse } from "./formes";

const detail = (p: PlatPasse) => [...p.options, p.note ?? ""].filter(Boolean).join(", ");

export function Passe() {
  const { base } = useEtablissement();
  const { etat, recharger, horsLigne } = useVivant(() => api<Depart[]>("GET", `${base}/passe`), [base]);
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, bientot);
  const [heure, setHeure] = useState(() => new Date());
  // le temps passe : l'horloge, et les minutes de chaque départ
  useEffect(() => { const m = setInterval(() => { setHeure(new Date()); void recharger(); }, 30000); return () => clearInterval(m); }, [recharger]);
  useEffect(() => { document.title = "Passe · Feedy"; }, []);

  const departs = etat.phase === "pret" ? etat.donnees : [];
  const prets = departs.filter((d) => d.pret), enCours = departs.filter((d) => !d.pret);

  const bon = (d: Depart) => {
    const titre = d.table ? nomTable(d.table) : `N° ${d.numero}${CANAUX[d.canal] ? `, ${CANAUX[d.canal]}` : ""}`;
    const manque = d.manquants.reduce((a, p) => a + p.quantite, 0);
    const etatDit = d.pret ? `prête à partir${d.rang ? `, départ n° ${d.rang}` : ""}` : `il manque ${pluriel(manque, "plat", "plats")}`;
    return (
      <article className={`fd-bon${d.pret ? " st-bon-pret" : ""}`} key={`${d.commandeId}:${d.envoi}`} aria-label={`${titre}, ${etatDit}, ${d.minutes} min`}>
        <div className="fd-bon-head"><b>{titre}</b><span className="fd-bon-time"><Ic i={d.pret ? Check : Clock} />{d.minutes} min</span></div>
        {d.pret
          ? <div className="vt-passe-etat vt-passe-etat--pret"><Ic i={Check} /><span>Prête à partir</span>{d.rang !== null && <span className="fd-tag fd-tag--positive">Départ n° {d.rang}</span>}</div>
          : <div className="vt-passe-etat vt-passe-etat--manque"><Ic i={Hourglass} /><span>Il manque {pluriel(manque, "plat", "plats")}</span></div>}
        {d.allergies && <div className="fd-cart-alert st-bon-allergie" role="note"><Ic i={TriangleAlert} />Allergie : {d.allergies}</div>}
        <div className="fd-bon-meta">Commande n° {d.numero}{d.client && !d.table ? `, ${d.client}` : ""}{d.envoi > 1 ? `, envoi ${d.envoi}` : ""}</div>
        <ul className="fd-bon-lines">
          {d.manquants.map((p) => (
            <li key={p.id} className="vt-passe-ligne vt-passe-ligne--manque">
              <b>{p.quantite}</b>
              <span>{p.nom}{detail(p) && <small>{detail(p)}</small>}</span>
              <span className="fd-tag fd-tag--warning"><Ic i={p.etat === "en-preparation" ? CookingPot : Hourglass} />{p.poste ? `${nomPoste(p.poste)}, ` : ""}{p.etat === "en-preparation" ? "en préparation" : "à faire"}</span>
            </li>
          ))}
          {d.prets.map((p) => (
            <li key={p.id} className="vt-passe-ligne">
              <b>{p.quantite}</b>
              <span>{p.nom}{detail(p) && <small>{detail(p)}</small>}</span>
              <span className="fd-tag fd-tag--positive"><Ic i={Check} />Prêt</span>
            </li>
          ))}
        </ul>
      </article>
    );
  };

  return (
    <>
      <header className="st-kds-barre">
        <Link className="fd-round" to="/service" aria-label="Revenir au service"><Ic i={ChevronLeft} /></Link>
        <h1 className="fd-screen-title st-kds-titre">Passe</h1>
        <div className="st-kds-fin">
          <TempsReel coupe={coupe && !horsLigne} teinte />
          <div className="fd-kpi"><span>Prêts à partir</span><b>{prets.length ? pluriel(prets.length, "départ", "départs") : "aucun"}</b></div>
          <div className="fd-kpi"><span>En préparation</span><b>{enCours.length ? pluriel(enCours.length, "départ", "départs") : "aucun"}</b></div>
          <span className="fd-hero st-kds-heure" aria-label="Heure">{String(heure.getHours()).padStart(2, "0")}:{String(heure.getMinutes()).padStart(2, "0")}</span>
        </div>
      </header>
      <main className="st-kds">
        {horsLigne && <HorsConnexion>Le passe affiché n’est plus à jour. Il se rechargera au retour du réseau.</HorsConnexion>}
        {etat.phase === "erreur" ? <EchecVente erreur={etat.erreur} recharger={recharger} />
          : etat.phase === "chargement" ? <div className="st-kds-grille" role="status" aria-label="Chargement du passe">{[0, 1, 2, 3].map((n) => <span className="fd-skeleton st-kds-attente" key={n} aria-hidden="true" />)}</div>
          : departs.length === 0 ? (
            <div className="fd-empty st-kds-vide"><span className="fd-badge" data-pastel="1" aria-hidden="true"><Ic i={Check} /></span><b className="st-vide-titre">Rien au passe</b>
              <p>Les tables s’afficheront ici dès qu’une commande part en cuisine, avec ce qui est prêt et ce qui manque encore.</p></div>
          ) : <>
            {prets.length > 0 && <>
              <h2 className="fd-section-title st-kds-section vt-passe-section">Prêts à partir, dans l’ordre</h2>
              <div className="st-kds-grille" aria-live="polite">{prets.map(bon)}</div>
            </>}
            {enCours.length > 0 && <>
              <h2 className="fd-section-title st-kds-section">En préparation</h2>
              <div className="st-kds-grille">{enCours.map(bon)}</div>
            </>}
          </>}
      </main>
    </>
  );
}
