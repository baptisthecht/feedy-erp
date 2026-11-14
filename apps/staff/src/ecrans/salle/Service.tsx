/** Écran 8 : le service en cours (app Service). Trois colonnes sur écran large, une liste au doigt en dessous. */
import { ecrireMontant } from "@feedy/core";
import { BellRing, Megaphone, TriangleAlert, Utensils, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageDe } from "../../api";
import { Bouton, enumerer, Ic, minuscule, useDire, useLarge } from "../../outils";
import { EchecSalle, HorsConnexion, OuvrirTable, Squelette, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFile } from "../../salle/file";
import { useFlux } from "../../salle/flux";
import { type Appel, heure, nomTable, pluriel, type ServiceVue, type TableVue } from "../../salle/formes";
import { lireTable, versTable } from "../../salle/tables";
import { useEtablissement, useSession } from "../../session";
import { Tete, Vide } from "../Tete";

const ANNONCES = new Set(["carte.ingredient.rupture", "carte.ingredient.retour", "carte.plat.reactive"]);
interface Annonce { id: number; type: string; message: string }
const APPELS: Record<Appel["sorte"], string> = { serveur: "un client vous appelle", addition: "l’addition est demandée", retour: "un client a laissé un message" };
const somme = (ts: TableVue[]) => ecrireMontant(ts.reduce((a, t) => a + (t.commande?.total ?? 0), 0));

function useMaintenant(): Date {
  const [d, setD] = useState(() => new Date());
  useEffect(() => { const m = setInterval(() => setD(new Date()), 30000); return () => clearInterval(m); }, []);
  return d;
}

export function Service() {
  const { base } = useEtablissement();
  const { etat: session } = useSession();
  const large = useLarge();
  const dire = useDire();
  const aller = useNavigate();
  const maintenant = useMaintenant();
  const [mes, setMes] = useState(false);
  const [seulementATraiter, setSeulementATraiter] = useState(false);
  const [annonces, setAnnonces] = useState<Annonce[]>([]);
  const [aOuvrir, setAOuvrir] = useState<TableVue | null>(null);
  const [appelEnCours, setAppelEnCours] = useState<string | null>(null);

  const { etat, recharger, horsLigne, aJourLe } = useVivant(() => api<ServiceVue>("GET", `${base}/service${mes ? "?mesTables=1" : ""}`), [base, mes]);
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, (m) => {
    if (ANNONCES.has(m.type) && typeof m.donnees.message === "string") { const message = m.donnees.message; setAnnonces((a) => [...a.slice(-2), { id: Date.now() + Math.random(), type: m.type, message }]); }
    bientot();
  });
  // les minutes passent, et un retard peut apparaître sans qu'aucun message n'arrive
  useEffect(() => { const m = setInterval(() => void recharger(), 60000); return () => clearInterval(m); }, [recharger]);
  const attente = useFile(() => void recharger());

  const midi = maintenant.getHours() < 16;
  const titre = midi ? "Service du midi" : "Service du soir";
  const jour = maintenant.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const sous = `${jour.charAt(0).toUpperCase()}${jour.slice(1)}, ${horsLigne && aJourLe ? `à jour à ${heure(aJourLe)}` : heure(maintenant)}`;

  if (etat.phase === "erreur") return <><Tete titre="Service" /><EchecSalle erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre={titre} sous={sous} /><div className="st-bloc"><Squelette lignes={6} nom="Chargement du service" /></div></>;

  const s = etat.donnees;
  const enRetard = new Set(s.alertes.retards.map((r) => r.table));
  const retardsParTable = [...new Set(s.alertes.retards.map((r) => r.table))].map((t) => [t, s.alertes.retards.filter((r) => r.table === t)] as const);
  const traiter = async (a: Appel) => {
    setAppelEnCours(a.id);
    try { await api("POST", `${base}/appels/${a.id}/traiter`); await recharger(); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setAppelEnCours(null); }
  };

  const rang = (t: TableVue) => {
    const l = lireTable(t, enRetard.has(t.nom));
    return (
      <div role="listitem" key={t.id}>
        <Link className="fd-row" to={versTable(t)}>
          <span className="fd-badge" data-pastel={l.pastel} aria-hidden="true"><Ic i={l.icone} /></span>
          <span className="fd-row-main">
            <span className="fd-row-title">{nomTable(t.nom)}{l.etiquettes.map((e) => <span className={`fd-tag fd-tag--${e.sorte}`} key={e.texte}><Ic i={e.icone} />{e.texte}</span>)}{l.aEnvoyer && <span className="fd-dot" aria-hidden="true" />}</span>
            <span className="fd-row-sub">{l.detail}</span>
          </span>
          <span className="fd-row-end">{ecrireMontant(t.commande?.total ?? 0)}</span>
        </Link>
      </div>
    );
  };
  const libre = (t: TableVue) => (
    <div role="listitem" key={t.id}>
      <button type="button" className="fd-row" onClick={() => setAOuvrir(t)}>
        <span className="fd-badge" data-pastel="7" aria-hidden="true"><Ic i={lireTable(t).icone} /></span>
        <span className="fd-row-main"><span className="fd-row-title">{nomTable(t.nom)}</span><span className="fd-row-sub">{t.places} places, libre</span></span>
        <span className="fd-row-end st-lien">Ouvrir</span>
      </button>
    </div>
  );
  const colonne = (nom: string, tables: TableVue[], vide: string, fin?: string) => (
    <section aria-label={nom}>
      <div className="fd-day st-day-haut"><span>{nom}</span><span>{fin ?? somme(tables)}</span></div>
      {tables.length ? <div role="list">{tables.map((t) => t.commande ? rang(t) : libre(t))}</div> : <p className="fd-caption st-note">{vide}</p>}
    </section>
  );

  const ouvertes = s.aTraiter.length + s.enCours.length;
  const chiffres = (
    <div className="fd-kpis">
      <div className="fd-kpi"><span>Aujourd’hui</span><b>{pluriel(s.chiffres.couverts, "couvert", "couverts")}</b></div>
      {s.chiffres.encaisse !== undefined && <div className="fd-kpi"><span>Encaissé</span><b>{ecrireMontant(s.chiffres.encaisse)}</b></div>}
      <div className="fd-kpi"><span>Attente des plats</span><b>{s.chiffres.attenteMoyenne} min</b></div>
    </div>
  );
  const alertes = (
    <>
      {horsLigne && <HorsConnexion>{aJourLe ? `Les tables affichées datent de ${heure(aJourLe)}. ` : ""}{attente.length ? `${pluriel(attente.length, "plat attend", "plats attendent")} l’envoi : ils partiront au retour du réseau.` : "Les commandes prises sur cet appareil partiront au retour du réseau."}</HorsConnexion>}
      {!horsLigne && attente.length > 0 && <div className="fd-banner fd-banner--warning st-bandeau" role="status"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>{pluriel(attente.length, "plat attend", "plats attendent")} l’envoi.</b><span>Ils partent dès que Feedy répond.</span></div></div>}
      {annonces.map((a) => (
        <div className={`fd-banner st-bandeau${a.type === "carte.ingredient.rupture" ? " fd-banner--alert" : ""}`} role="status" key={a.id}>
          <Ic i={a.type === "carte.ingredient.rupture" ? TriangleAlert : Megaphone} />
          <div className="fd-banner-main"><b>{a.type === "carte.ingredient.rupture" ? "Rupture." : a.type === "carte.ingredient.retour" ? "De retour." : "Plat réactivé."}</b><span>{a.message}</span></div>
          <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label="Fermer ce message" onClick={() => setAnnonces((x) => x.filter((y) => y.id !== a.id))}><Ic i={X} /></button>
        </div>
      ))}
      {s.alertes.appels.map((a) => (
        <div className="fd-banner fd-banner--warning st-bandeau" key={a.id}>
          <Ic i={BellRing} />
          <div className="fd-banner-main"><b>{nomTable(a.table)} : {APPELS[a.sorte]}.</b><span>{a.message ? `« ${a.message} » ` : ""}Depuis {heure(a.le)}.</span></div>
          <Bouton classe="fd-btn--small" occupe={appelEnCours === a.id} onClick={() => void traiter(a)}>C’est fait</Bouton>
        </div>
      ))}
      {s.alertes.retards.length > 0 && (
        <div className="fd-banner fd-banner--alert st-bandeau">
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main"><b>{pluriel(s.alertes.retards.length, "plat en retard", "plats en retard")}.</b><span>{retardsParTable.map(([t, rs]) => `${nomTable(t)} : ${rs.length > 2 ? `${rs.length} plats` : rs.map((r) => minuscule(r.plat)).join(" et ")}, depuis ${Math.max(...rs.map((r) => r.minutes))} min`).join(" ; ")}.</span></div>
        </div>
      )}
      {s.alertes.ruptures.length > 0 && (
        <div className="fd-banner st-bandeau">
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main"><b>En rupture : {enumerer(s.alertes.ruptures.map((r) => r.nom.toLowerCase()))}.</b><span>Les plats concernés ne peuvent plus être commandés.</span></div>
          <Link className="fd-btn fd-btn--small" to="/ingredients">Voir</Link>
        </div>
      )}
    </>
  );
  const fenetre = aOuvrir && <OuvrirTable table={aOuvrir} onFermer={() => setAOuvrir(null)} onOuverte={(id) => aller(`/commandes/${id}`)} />;
  const aucune = (
    <Vide icone={Utensils} pastel={7} titre="Aucune table ouverte" actions={<Link className="fd-btn fd-btn--inline" to="/plan">Ouvrir une table</Link>}>
      {mes ? "Vous n’avez aucune table en cours. Ouvrez-en une depuis le plan de salle, ou dans la liste des tables libres." : "Le service n’a pas commencé. Ouvrez une table depuis le plan de salle, ou dans la liste des tables libres."}
    </Vide>
  );

  if (large) return (
    <>
      <Tete titre={titre} sous={sous}>{chiffres}</Tete>
      {alertes}
      <div className="fd-section-header st-bloc">
        <h2>Tables</h2>
        <div className="st-line"><TempsReel coupe={coupe && !horsLigne} /><div className="fd-pills" role="group" aria-label="Filtrer les tables"><button type="button" className="fd-pill" aria-pressed={!mes} onClick={() => setMes(false)}>Toutes</button><button type="button" className="fd-pill" aria-pressed={mes} onClick={() => setMes(true)}>Mes tables</button></div></div>
      </div>
      <div className="st-trois">
        {ouvertes === 0 ? <div className="st-trois-large">{aucune}</div> : <>
          {colonne("À traiter", s.aTraiter, "Rien ne presse pour le moment.")}
          {colonne("En cours", s.enCours, "Aucune autre table en cours.")}
        </>}
        {colonne("Libres", s.libres, "Toutes les tables sont occupées.", pluriel(s.libres.length, "table", "tables"))}
      </div>
      {fenetre}
    </>
  );

  // ---------- Au doigt : le grand chiffre, les filtres, puis une seule liste (maquette 8, téléphone)
  const prenom = session.phase === "prete" ? session.nom.split(" ")[0] : "";
  return (
    <>
      <Tete titre={titre} sous={prenom ? `Bonjour ${prenom}` : sous} />
      <div className="st-bloc">
        <div className="fd-hero">{s.chiffres.encaisse !== undefined ? ecrireMontant(s.chiffres.encaisse) : pluriel(s.chiffres.couverts, "couvert", "couverts")}</div>
        <div className="fd-label">{s.chiffres.encaisse !== undefined ? `encaissés, ${pluriel(s.chiffres.couverts, "couvert", "couverts")} aujourd’hui` : "aujourd’hui"}, attente des plats {s.chiffres.attenteMoyenne} min</div>
      </div>
      <div className="fd-pills st-bloc" role="group" aria-label="Filtrer les tables">
        <button type="button" className="fd-pill st-cible" aria-pressed={!mes && !seulementATraiter} onClick={() => { setMes(false); setSeulementATraiter(false); }}>Toutes</button>
        <button type="button" className="fd-pill st-cible" aria-pressed={seulementATraiter} onClick={() => setSeulementATraiter((v) => !v)}>À traiter</button>
        <button type="button" className="fd-pill st-cible" aria-pressed={mes} onClick={() => setMes((v) => !v)}>Mes tables</button>
      </div>
      {alertes}
      <div className="fd-section-header st-bloc"><h2>Tables</h2>{coupe && !horsLigne ? <TempsReel coupe /> : horsLigne && aJourLe ? <span className="fd-caption">à jour à {heure(aJourLe)}</span> : <Link to="/plan">Plan de salle</Link>}</div>
      {ouvertes === 0 ? aucune : <>
        {colonne("À traiter", s.aTraiter, "Rien ne presse pour le moment.")}
        {!seulementATraiter && colonne("En cours", s.enCours, "Aucune autre table en cours.")}
      </>}
      {!seulementATraiter && colonne("Libres", s.libres, "Toutes les tables sont occupées.", pluriel(s.libres.length, "table", "tables"))}
      {fenetre}
    </>
  );
}
