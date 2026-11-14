/** L'affichage mural « commande prête », posé en salle sur une télévision. Public : le jeton de l'adresse est la seule clé, aucune session.
    Deux colonnes, des numéros ou des prénoms en très gros, aux couleurs du restaurant (sa teinte côté clients). Rien d'autre ne s'y affiche.
    Mis à jour par le flux public de l'écran, qui ne dit que « quelque chose a changé » : l'écran relit alors ses deux colonnes. */
import logo from "@design/logo/feedy-logo-encre.svg";
import { Check, CookingPot, MonitorOff, Volume2, WifiOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { api, ErreurApi } from "../../api";
import { Ic } from "../../outils";
import type { EcranVue } from "./formes";
import "./vente.css";

type Etat = { phase: "chargement" } | { phase: "erreur"; erreur: ErreurApi } | { phase: "pret"; donnees: EcranVue };

/** Le flux public de l'écran. EventSource se reconnecte seul ; si le serveur refuse, on réessaie un peu plus tard. */
function useFluxEcran(jeton: string, surChangement: () => void): boolean {
  const [coupe, setCoupe] = useState(false);
  const fn = useRef(surChangement);
  fn.current = surChangement;
  useEffect(() => {
    let source: EventSource | null = null, minuteur: ReturnType<typeof setTimeout> | undefined, arrete = false;
    const ouvrir = () => {
      source = new EventSource(`/api/pretes/${encodeURIComponent(jeton)}/flux`);
      source.onmessage = (m) => {
        let type = "";
        try { type = (JSON.parse(m.data as string) as { type?: string }).type ?? ""; } catch { return; }
        setCoupe(false);
        // « connecte » arrive aussi après une coupure : on a pu manquer un changement, l'écran relit tout
        if (type === "connecte" || type === "commandes") fn.current();
      };
      source.onerror = () => {
        setCoupe(true);
        if (source?.readyState === EventSource.CLOSED && !arrete) { source.close(); minuteur = setTimeout(ouvrir, 5000); }
      };
    };
    ouvrir();
    return () => { arrete = true; source?.close(); if (minuteur) clearTimeout(minuteur); };
  }, [jeton]);
  return coupe;
}

export function Mur() {
  const { jeton = "" } = useParams();
  const [etat, setEtat] = useState<Etat>({ phase: "chargement" });
  const [horsLigne, setHorsLigne] = useState(false);
  const [heure, setHeure] = useState(() => new Date());
  const tour = useRef(0), connues = useRef<Set<string> | null>(null), audio = useRef<AudioContext | null>(null);
  const [sonPret, setSonPret] = useState(false);

  /** Deux notes brèves : une commande vient de passer « prête ». Sans effet tant que le navigateur n'a pas autorisé le son. */
  const sonner = useCallback(() => {
    const a = audio.current;
    if (!a || a.state !== "running") return;
    [660, 880].forEach((frequence, n) => {
      const note = a.createOscillator(), volume = a.createGain(), debut = a.currentTime + n * 0.22;
      note.frequency.value = frequence;
      volume.gain.setValueAtTime(0.0001, debut);
      volume.gain.exponentialRampToValueAtTime(0.4, debut + 0.03);
      volume.gain.exponentialRampToValueAtTime(0.0001, debut + 0.5);
      note.connect(volume).connect(a.destination);
      note.start(debut); note.stop(debut + 0.55);
    });
  }, []);
  /** Les navigateurs ne laissent sonner une page qu'après un geste : on essaie, et sinon l'écran propose un bouton. */
  const activerSon = useCallback(async () => {
    try {
      audio.current ??= new AudioContext();
      if (audio.current.state !== "running") await audio.current.resume();
      setSonPret(audio.current.state === "running");
    } catch { setSonPret(false); }
  }, []);

  const charger = useCallback(async () => {
    const moi = ++tour.current;
    try {
      // la route est publique : ni jeton de session, ni compte dans la requête
      const donnees = await api<EcranVue>("GET", `/pretes/${encodeURIComponent(jeton)}`, undefined, { sansSession: true });
      if (moi !== tour.current) return;
      const pretes = new Set(donnees.pretes.map((c) => c.affiche));
      if (connues.current && donnees.son && [...pretes].some((x) => !connues.current!.has(x))) sonner();
      connues.current = pretes;
      setEtat({ phase: "pret", donnees }); setHorsLigne(false);
    } catch (e) {
      if (moi !== tour.current) return;
      const erreur = e instanceof ErreurApi ? e : new ErreurApi(0, "erreur", "L’écran ne répond pas pour le moment.");
      // sans réseau, on garde ce qui est affiché et on le dit ; un vrai refus (écran inconnu, app coupée) remplace l'affichage
      if (connues.current && (erreur.statut === 0 || erreur.statut >= 500)) setHorsLigne(true);
      else { connues.current = null; setEtat({ phase: "erreur", erreur }); }
    }
  }, [jeton, sonner]);

  useEffect(() => { connues.current = null; setEtat({ phase: "chargement" }); void charger(); }, [charger]);
  const coupe = useFluxEcran(jeton, () => void charger());
  // filet de sécurité : l'horloge avance, et l'écran se relit même si un message du flux s'est perdu
  useEffect(() => { const m = setInterval(() => { setHeure(new Date()); void charger(); }, 30000); return () => clearInterval(m); }, [charger]);

  const donnees = etat.phase === "pret" ? etat.donnees : null;
  const teinte = donnees?.restaurant.teinte, son = donnees?.son ?? false;
  // l'écran est aux couleurs du restaurant, toujours en clair et en « confort » : il se lit de loin
  useEffect(() => {
    const racine = document.documentElement;
    if (teinte) racine.dataset.tint = teinte;
    racine.dataset.theme = "light";
    racine.dataset.density = "comfort";
  }, [teinte]);
  useEffect(() => { document.title = donnees ? `Commandes prêtes · ${donnees.restaurant.nom}` : "Commandes prêtes"; }, [donnees]);
  // sans geste sur la page, le navigateur refuserait : on n'essaie seul que s'il y en a déjà eu un
  useEffect(() => { if (son && navigator.userActivation?.hasBeenActive) void activerSon(); }, [son, activerSon]);

  if (etat.phase === "chargement") return (
    <div className="vt-mur" role="status" aria-label="Chargement de l’écran">
      <div className="vt-mur-tete"><span className="fd-skeleton fd-skeleton--text vt-mur-attente-nom" aria-hidden="true" /></div>
      <div className="vt-mur-colonnes">{[0, 1].map((n) => <span className="fd-skeleton vt-mur-attente" key={n} aria-hidden="true" />)}</div>
    </div>
  );
  if (etat.phase === "erreur") {
    const inconnu = etat.erreur.statut === 404;
    return (
      <div className="vt-mur">
        <main className="vt-mur-refus fd-empty">
          <span className="fd-badge" data-pastel="6" aria-hidden="true"><Ic i={inconnu ? MonitorOff : WifiOff} /></span>
          <b className="fd-section-title">{inconnu ? "Cet écran n’existe pas" : "L’écran ne peut pas s’afficher"}</b>
          <p>{inconnu ? "Vérifiez l’adresse : elle se copie depuis Feedy, à l’écran « Commandes prêtes »." : etat.erreur.message}</p>
          <button type="button" className="fd-btn fd-btn--inline" onClick={() => { setEtat({ phase: "chargement" }); void charger(); }}>Réessayer</button>
        </main>
      </div>
    );
  }

  const d = etat.donnees;
  return (
    <div className="vt-mur" data-afficher={d.afficher}>
      <header className="vt-mur-tete">
        <h1 className="vt-mur-nom">{d.restaurant.nom}</h1>
        <div className="vt-mur-fin">
          {(coupe || horsLigne) && <span className="fd-tag st-tag-teinte" role="status"><Ic i={WifiOff} />Connexion coupée, reconnexion en cours</span>}
          {d.son && !sonPret && <button type="button" className="fd-pill fd-pill--tint st-cible" onClick={() => void activerSon()}><Ic i={Volume2} />Activer le son</button>}
          <span className="vt-mur-heure" aria-label="Heure">{String(heure.getHours()).padStart(2, "0")}:{String(heure.getMinutes()).padStart(2, "0")}</span>
        </div>
      </header>
      <main className="vt-mur-colonnes">
        <section className="vt-mur-colonne" aria-labelledby="vt-mur-preparation">
          <h2 className="vt-mur-titre" id="vt-mur-preparation"><Ic i={CookingPot} />En préparation</h2>
          {d.enPreparation.length === 0 ? <p className="vt-mur-vide">Aucune commande en préparation.</p>
            : <ul className="vt-mur-liste">{d.enPreparation.map((c, n) => <li key={`${c.affiche}-${n}`}>{c.affiche}</li>)}</ul>}
        </section>
        <section className="vt-mur-colonne vt-mur-colonne--pretes" aria-labelledby="vt-mur-pretes">
          <h2 className="vt-mur-titre" id="vt-mur-pretes"><Ic i={Check} />Prêtes</h2>
          {d.pretes.length === 0 ? <p className="vt-mur-vide">Aucune commande prête pour le moment.</p>
            : <ul className="vt-mur-liste" aria-live="polite">{d.pretes.map((c, n) => <li key={`${c.affiche}-${n}`}>{c.affiche}</li>)}</ul>}
        </section>
      </main>
      <footer className="fd-powered vt-mur-pied">Propulsé par <img src={logo} alt="feedy" /></footer>
    </div>
  );
}
