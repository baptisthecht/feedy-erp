/** La structure d'un écran connecté. Large : menu à gauche, variante « affinée », densité « dense ».
    En dessous de 1024 px : densité « confort » ; sous 900 px, la navigation passe dans la barre flottante du bas. */
import logo from "@design/logo/feedy-logo-encre.svg";
import { Carrot, ChefHat, House, List, type LucideIcon, Map as IconePlan, Settings, Store } from "lucide-react";
import { useEffect } from "react";
import { Navigate, NavLink, Outlet } from "react-router";
import { Ic, useLarge } from "../outils";
import { useSession } from "../session";

const ENTREES: { vers: string; nom: string; icone: LucideIcon; /** Le nom dans la barre du bas, quand il doit être plus court. */ court?: string }[] = [
  { vers: "/service", nom: "Service", icone: House },
  { vers: "/plan", nom: "Plan de salle", icone: IconePlan, court: "Salle" },
  { vers: "/cuisine", nom: "Cuisine", icone: ChefHat },
  { vers: "/carte", nom: "Carte", icone: List },
  { vers: "/ingredients", nom: "Ingrédients", icone: Carrot },
  { vers: "/reglages", nom: "Réglages", icone: Settings },
];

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
        {ENTREES.map((e) => (
          <NavLink key={e.vers} to={e.vers} className="fd-nav-item"><Ic i={e.icone} /><span>{e.nom}</span></NavLink>
        ))}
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
          {ENTREES.map((e) => (
            <NavLink key={e.vers} to={e.vers} className="fd-tab"><Ic i={e.icone} /><span>{e.court ?? e.nom}</span></NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
