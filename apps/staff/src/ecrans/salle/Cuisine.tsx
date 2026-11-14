/** Écran 12 : les bons en cuisine (app Écran cuisine). Plein écran, thème sombre, densité « confort » :
    l'écran se lit à deux ou trois mètres et se touche avec des mains occupées. */
import { Check, ChevronLeft, Clock, CookingPot, TriangleAlert, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, messageDe } from "../../api";
import { Bouton, Ic, useDire } from "../../outils";
import { EchecSalle, HorsConnexion, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { type Bon, detailLigne, nomTable, pluriel } from "../../salle/formes";
import { useEtablissement } from "../../session";

const POSTES: Record<string, string> = { chaud: "Chaud", froid: "Froid", bar: "Bar", patisserie: "Pâtisserie" };
const nomPoste = (p: string) => POSTES[p] ?? p.charAt(0).toUpperCase() + p.slice(1);
const CANAUX: Record<string, string> = { comptoir: "au comptoir", emporter: "à emporter", livraison: "en livraison" };
type LigneBon = Bon["lignes"][number];

export function Cuisine() {
  const { base } = useEtablissement();
  const dire = useDire();
  const { etat, recharger, horsLigne } = useVivant(() => api<Bon[]>("GET", `${base}/cuisine/bons`), [base]);
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, bientot);
  const [poste, setPoste] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [heure, setHeure] = useState(() => new Date());
  // le temps passe : l'horloge, et les minutes de chaque bon
  useEffect(() => { const m = setInterval(() => { setHeure(new Date()); void recharger(); }, 30000); return () => clearInterval(m); }, [recharger]);
  useEffect(() => { document.title = "Cuisine · Feedy"; }, []);

  const tous = etat.phase === "pret" ? etat.donnees : [];
  const postes = [...new Set([...Object.keys(POSTES), ...tous.flatMap((b) => b.lignes.map((l) => l.poste).filter((p): p is string => !!p))])];
  // un bon réunit les plats d'un envoi ; filtré par poste, il ne garde que les plats de ce poste
  const bons = tous.map((b) => {
    const lignes = poste ? b.lignes.filter((l) => l.poste === poste) : b.lignes, pret = lignes.every((l) => l.etat === "prete");
    return { ...b, lignes, pret, enRetard: b.enRetard && !pret };
  }).filter((b) => b.lignes.length);
  const aFaire = bons.filter((b) => !b.pret), prets = bons.filter((b) => b.pret);

  const avancer = async (cle: string, lignes: string[], vers: "en-preparation" | "prete" | "envoyee") => {
    if (!lignes.length) return;
    setOccupe(cle);
    try { await api("POST", `${base}/cuisine/avancer`, { lignes, etat: vers }); await recharger(); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  /** Toucher un plat le fait avancer : à faire, en préparation, prêt. Toucher un plat prêt le rappelle. */
  const toucher = (l: LigneBon) => avancer(l.id, [l.id], l.etat === "envoyee" ? "en-preparation" : l.etat === "en-preparation" ? "prete" : "envoyee");

  const bon = (b: typeof bons[number]) => {
    const cle = `${b.commandeId}:${b.envoi}`, titre = b.table ? nomTable(b.table) : `N° ${b.numero}${CANAUX[b.canal] ? `, ${CANAUX[b.canal]}` : ""}`;
    return (
      <article className={`fd-bon${b.enRetard ? " is-late" : ""}${b.pret ? " st-bon-pret" : ""}`} key={cle} aria-label={`${titre}, ${b.minutes} min${b.enRetard ? ", en retard" : b.pret ? ", prêt" : ""}`}>
        <div className="fd-bon-head"><b>{titre}</b><span className="fd-bon-time"><Ic i={b.enRetard ? TriangleAlert : b.pret ? Check : Clock} />{b.minutes} min{b.enRetard ? ", en retard" : b.pret ? ", prêt" : ""}</span></div>
        {b.allergies && <div className="fd-cart-alert st-bon-allergie" role="note"><Ic i={TriangleAlert} />Allergie : {b.allergies}</div>}
        <div className="fd-bon-meta">Commande n° {b.numero}{b.envoi > 1 ? `, envoi ${b.envoi}` : ""}</div>
        <ul className="fd-bon-lines">
          {b.lignes.map((l) => {
            const detail = detailLigne(l), mot = l.etat === "envoyee" ? "à faire" : l.etat === "en-preparation" ? "en préparation" : "prêt";
            return (
              <li key={l.id} className={l.etat === "prete" ? "is-done" : undefined}>
                <button type="button" className="st-bon-ligne" disabled={occupe === l.id} onClick={() => void toucher(l)}
                  aria-label={`${l.quantite} ${l.nom}${detail ? `, ${detail}` : ""} : ${mot}. Toucher pour ${l.etat === "envoyee" ? "commencer" : l.etat === "en-preparation" ? "marquer prêt" : "rappeler"}.`}>
                  <b>{l.quantite}</b>
                  <span>{l.nom}{detail && <small>{detail}</small>}</span>
                  {l.etat === "en-preparation" && <span className="fd-tag fd-tag--warning"><Ic i={CookingPot} />En préparation</span>}
                  {l.etat === "prete" && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Prêt</span>}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="fd-bon-foot">
          {b.pret
            ? <Bouton classe="fd-btn--secondary" occupe={occupe === cle} onClick={() => void avancer(cle, b.lignes.map((l) => l.id), "envoyee")}><Ic i={Undo2} />Rappeler ce bon</Bouton>
            : <Bouton occupe={occupe === cle} onClick={() => void avancer(cle, b.lignes.filter((l) => l.etat !== "prete").map((l) => l.id), "prete")}>Tout est prêt</Bouton>}
        </div>
      </article>
    );
  };

  const ancien = aFaire.reduce((a, b) => Math.max(a, b.minutes), 0);
  return (
    <>
      <header className="st-kds-barre">
        <Link className="fd-round" to="/service" aria-label="Revenir au service"><Ic i={ChevronLeft} /></Link>
        <h1 className="fd-screen-title st-kds-titre">Cuisine</h1>
        <div className="fd-pills" role="group" aria-label="Poste">
          <button type="button" className="fd-pill fd-pill--tint st-cible" aria-pressed={poste === null} onClick={() => setPoste(null)}>Tous</button>
          {postes.map((p) => <button type="button" className="fd-pill fd-pill--tint st-cible" key={p} aria-pressed={poste === p} onClick={() => setPoste(p)}>{nomPoste(p)}</button>)}
        </div>
        <div className="st-kds-fin">
          <TempsReel coupe={coupe && !horsLigne} teinte />
          <div className="fd-kpi"><span>En cours</span><b>{pluriel(aFaire.length, "bon", "bons")}</b></div>
          <div className="fd-kpi"><span>Le plus ancien</span><b>{aFaire.length ? `${ancien} min` : "aucun"}</b></div>
          <span className="fd-hero st-kds-heure" aria-label="Heure">{String(heure.getHours()).padStart(2, "0")}:{String(heure.getMinutes()).padStart(2, "0")}</span>
        </div>
      </header>
      <main className="st-kds">
        {horsLigne && <HorsConnexion>Les bons affichés ne sont plus à jour. Ils se rechargeront au retour du réseau.</HorsConnexion>}
        {etat.phase === "erreur" ? <EchecSalle erreur={etat.erreur} recharger={recharger} />
          : etat.phase === "chargement" ? <div className="st-kds-grille" role="status" aria-label="Chargement des bons">{[0, 1, 2, 3].map((n) => <span className="fd-skeleton st-kds-attente" key={n} aria-hidden="true" />)}</div>
          : bons.length === 0 ? (
            <div className="fd-empty st-kds-vide"><span className="fd-badge" data-pastel="1" aria-hidden="true"><Ic i={Check} /></span><b className="st-vide-titre">Rien à préparer</b>
              <p>{poste ? `Aucun bon pour le poste « ${nomPoste(poste)} ». ` : ""}Les prochains bons s’afficheront ici dès qu’une commande part en cuisine.</p></div>
          ) : <>
            {aFaire.length > 0 && <div className="st-kds-grille">{aFaire.map(bon)}</div>}
            {prets.length > 0 && <>
              <h2 className="fd-section-title st-kds-section">Prêts, en attente du service</h2>
              <div className="st-kds-grille">{prets.map(bon)}</div>
            </>}
          </>}
      </main>
    </>
  );
}
