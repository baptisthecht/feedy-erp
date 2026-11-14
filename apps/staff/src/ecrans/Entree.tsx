/** Le cadre des écrans d'entrée (connexion, inscription), aux couleurs de Feedy seul : on ne sait pas encore de quel restaurant il s'agit. */
import logo from "@design/logo/feedy-logo-encre.svg";
import { type ReactNode, useEffect } from "react";
import { useMedia } from "../outils";

export function Entree({ titre, sous, children, pied }: { titre: string; sous: string; children: ReactNode; pied?: ReactNode }) {
  const large = useMedia("(min-width: 700px)");
  useEffect(() => {
    const racine = document.documentElement;
    racine.dataset.tint = "brique";
    racine.dataset.density = "comfort";
    document.title = `${titre} · Feedy`;
  }, [titre]);
  if (large) return (
    <main className="st-entree">
      <div className="st-entree-in">
        <img className="fd-logo-ink st-entree-logo" src={logo} alt="feedy" />
        <div className="st-entree-feuille">
          <div><h1 className="fd-screen-title">{titre}</h1><p className="st-entree-sous">{sous}</p></div>
          {children}
        </div>
        {pied && <p className="st-entree-pied">{pied}</p>}
      </div>
    </main>
  );
  return (
    <main className="fd-screen st-entree-tel">
      <div className="fd-screen-top">
        <img className="fd-logo-ink st-entree-logo" src={logo} alt="feedy" />
        <h1 className="fd-screen-title">{titre}</h1>
        <div className="fd-label">{sous}</div>
      </div>
      <div className="fd-sheet">
        {children}
        {pied && <p className="st-entree-pied">{pied}</p>}
      </div>
    </main>
  );
}
