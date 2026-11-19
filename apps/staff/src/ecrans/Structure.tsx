/** La structure d'un écran connecté. Large : menu à gauche, variante « affinée », densité « dense ».
    En dessous de 1024 px : densité « confort » ; sous 900 px, la navigation passe dans la barre flottante du bas. */
import logo from "@design/logo/feedy-logo-encre.svg";
import { Carrot, ChefHat, Ellipsis, House, List, Map as IconePlan, Settings, Store } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Navigate, NavLink, Outlet } from "react-router";
import { Ic, useLarge } from "../outils";
import { api, APPS_CHANGEES, type AppVue } from "../api";
import { useSession } from "../session";
import { LOTS } from "../lots";
import { type Entree, SECTIONS } from "../lots/types";

const ENTREES: Entree[] = [
  { vers: "/service", app: "service", nom: "Service", icone: House, section: "Feedy Salle", principale: true },
  { vers: "/plan", app: "plan-de-salle", nom: "Plan de salle", icone: IconePlan, court: "Salle", section: "Feedy Salle", principale: true },
  { vers: "/cuisine", app: "ecran-cuisine", nom: "Cuisine", icone: ChefHat, section: "Feedy Salle", principale: true },
  { vers: "/carte", app: "carte", nom: "Carte", icone: List, section: "Feedy Salle", principale: true },
  { vers: "/ingredients", app: "carte", nom: "Ingrédients", icone: Carrot, section: "Feedy Salle" },
  ...LOTS.flatMap((l) => l.menu),
  { vers: "/reglages", nom: "Réglages", icone: Settings, section: "Réglages" },
];
/** L'ordre dans un groupe : ce qui sert pendant le service d'abord. Une entrée absente de cette liste se range à la fin, dans l'ordre des lots. */
const ORDRE = [
  "/service", "/plan", "/cuisine", "/carte", "/formules", "/ingredients", "/clients", "/chiffres", "/equipe",
  "/caisse", "/caisse/tickets", "/caisse/clotures", "/factures", "/comptabilite", "/caisse/reglages",
  "/commandes-en-ligne", "/commandes-pretes", "/livraison", "/livraison/mes-courses", "/bornes", "/plateformes", "/marques",
  "/reservations", "/file-d-attente", "/evenements", "/soirees",
  "/fiches", "/stocks", "/achats", "/mise-en-place", "/hygiene", "/anti-gaspillage", "/passe",
  "/brief", "/analyse-de-la-carte", "/controle", "/previsions", "/depenses",
  "/groupe", "/site", "/connexions",
  "/reglages", "/abonnement",
];
const rang = (e: Entree) => { const i = ORDRE.indexOf(e.vers); return i < 0 ? ORDRE.length : i; };

/** Les modules en marche dans l'établissement. « null » tant qu'on ne sait pas (ou si la liste ne se lit pas) : on montre alors tout le menu. */
function useAppsActives(): Set<string> | null {
  const { etat } = useSession();
  const id = etat.phase === "prete" ? etat.etablissementId : null;
  const [actives, setActives] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!id) { setActives(null); return; }
    let vivant = true;
    const lire = () => api<AppVue[]>("GET", `/etablissements/${id}/apps`)
      .then((l) => { if (vivant) setActives(new Set(l.filter((a) => a.active).map((a) => a.cle))); })
      .catch(() => { if (vivant) setActives(null); });
    void lire();
    window.addEventListener(APPS_CHANGEES, lire);
    return () => { vivant = false; window.removeEventListener(APPS_CHANGEES, lire); };
  }, [id]);
  return actives;
}

/** Le menu, rangé par app vendue (le socle d'abord), sans les écrans des apps que le restaurant n'a pas prises. Un groupe vide ne s'affiche pas. */
function useMenu() {
  const actives = useAppsActives();
  return useMemo(() => {
    const visibles = ENTREES.filter((e) => !e.app || !actives || actives.has(e.app));
    const familles = SECTIONS.map((section) => ({ section, entrees: visibles.filter((e) => e.section === section).sort((x, y) => rang(x) - rang(y)) })).filter((f) => f.entrees.length);
    // La barre du bas, sur téléphone : les entrées principales, puis « Plus » qui mène à tout le menu.
    return { familles, barre: visibles.filter((e) => e.principale).slice(0, 4) };
  }, [actives]);
}

export function Structure() {
  const { etat, deconnecter } = useSession();
  const large = useLarge();
  const { familles: FAMILLES, barre: BARRE } = useMenu();
  const etablissement = etat.phase === "prete" ? etat.etablissements.find((e) => e.id === etat.etablissementId) ?? null : null;
  const teinte = etablissement?.teinteEquipe ?? "brique";

  // La teinte et la densité se posent sur <html> : les fenêtres et les messages en héritent aussi.
  useEffect(() => {
    const racine = document.documentElement;
    racine.dataset.tint = teinte;
    racine.dataset.density = large ? "dense" : "comfort";
  }, [teinte, large]);

  if (etat.phase === "absente" || etat.phase === "choix" || etat.phase === "erreur") return <Navigate to="/connexion" replace />;

  return (
    <div className="fd-app st-app">
      <nav className="fd-side" aria-label="Navigation">
        <img className="fd-side-logo fd-logo-ink" src={logo} alt="feedy" />
        <div className="st-side-menu">
          {FAMILLES.map((f) => (
            <div key={f.section} className="st-side-famille" role="group" aria-label={f.section}>
              {FAMILLES.length > 3 && <span className="st-side-titre" aria-hidden="true">{f.section}</span>}
              {f.entrees.map((e) => (
                <NavLink key={e.vers} to={e.vers} className="fd-nav-item"><Ic i={e.icone} /><span>{e.nom}</span></NavLink>
              ))}
            </div>
          ))}
        </div>
        {etablissement && <span className="st-side-nom">{etablissement.nom}</span>}
        {etat.phase === "prete" && <div className="fd-side-foot"><b>{etablissement?.nom ?? "Aucun établissement"}</b>{etat.nom}</div>}
      </nav>
      <main className="fd-app-sheet">
        {etat.phase === "chargement" ? (
          <div className="st-col" aria-hidden="true">
            <span className="fd-skeleton fd-skeleton--text" style={{ width: "30%" }} />
            <span className="fd-skeleton" style={{ height: "var(--fd-row-h)" }} />
            <span className="fd-skeleton" style={{ height: "var(--fd-row-h)" }} />
          </div>
        ) : etablissement ? <Outlet /> : (
          <div className="fd-empty st-vide">
            <span className="fd-badge" data-pastel="2" aria-hidden="true"><Ic i={Store} /></span>
            <b>Aucun établissement ne vous est ouvert</b>
            <p>Demandez au gérant de vous donner accès à un établissement, puis reconnectez-vous.</p>
            <button type="button" className="fd-btn fd-btn--inline" onClick={() => void deconnecter()}>Se déconnecter</button>
          </div>
        )}
      </main>
      <nav className="fd-tabbar st-tabbar" aria-label="Navigation">
        <div className="fd-tabbar-items">
          {BARRE.map((e) => (
            <NavLink key={e.vers} to={e.vers} className="fd-tab"><Ic i={e.icone} /><span>{e.court ?? e.nom}</span></NavLink>
          ))}
          <NavLink to="/plus" className="fd-tab"><Ic i={Ellipsis} /><span>Plus</span></NavLink>
        </div>
      </nav>
    </div>
  );
}

/** Sur téléphone, « Plus » montre tout le menu, rangé par famille. */
export function Plus() {
  const { familles: FAMILLES } = useMenu();
  return (
    <div className="st-col">
      <h1 className="fd-screen-title">Plus</h1>
      {FAMILLES.map((f) => (
        <div key={f.section}>
          <div className="fd-day"><span>{f.section}</span></div>
          {f.entrees.map((e) => (
            <NavLink key={e.vers} to={e.vers} className="fd-row"><span className="fd-row-main"><span className="fd-row-title">{e.nom}</span></span><Ic i={e.icone} /></NavLink>
          ))}
        </div>
      ))}
    </div>
  );
}
