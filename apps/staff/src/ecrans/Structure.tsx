/** La structure d'un écran connecté. Large : menu à gauche, variante « affinée », densité « dense ».
    En dessous de 1024 px : densité « confort » ; sous 900 px, la navigation passe dans la barre flottante du bas. */
import logo from "@design/logo/feedy-logo-encre.svg";
import { Carrot, ChefHat, Ellipsis, House, List, Map as IconePlan, Settings, Store } from "lucide-react";
import { useEffect } from "react";
import { Navigate, NavLink, Outlet } from "react-router";
import { Ic, useLarge } from "../outils";
import { useSession } from "../session";
import { LOTS } from "../lots";
import { type Entree, SECTIONS } from "../lots/types";

const ENTREES: Entree[] = [
  { vers: "/service", nom: "Service", icone: House, section: "Feedy Salle", principale: true },
  { vers: "/plan", nom: "Plan de salle", icone: IconePlan, court: "Salle", section: "Feedy Salle", principale: true },
  { vers: "/cuisine", nom: "Cuisine", icone: ChefHat, section: "Feedy Salle", principale: true },
  { vers: "/carte", nom: "Carte", icone: List, section: "Feedy Salle", principale: true },
  { vers: "/ingredients", nom: "Ingrédients", icone: Carrot, section: "Feedy Salle" },
  ...LOTS.flatMap((l) => l.menu),
  { vers: "/reglages", nom: "Réglages", icone: Settings, section: "Réglages" },
];
/** Le menu de gauche, rangé par app vendue (le socle d’abord). Un groupe vide ne s’affiche pas. */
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
const FAMILLES = SECTIONS.map((section) => ({ section, entrees: ENTREES.filter((e) => e.section === section).sort((x, y) => rang(x) - rang(y)) })).filter((f) => f.entrees.length);
/** La barre du bas, sur téléphone : les entrées principales, puis « Plus » qui mène à tout le menu. */
const BARRE = ENTREES.filter((e) => e.principale).slice(0, 4);

export function Structure() {
  const { etat, deconnecter } = useSession();
  const large = useLarge();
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
