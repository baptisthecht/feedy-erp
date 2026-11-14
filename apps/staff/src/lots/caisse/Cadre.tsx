/** Le cadre plein écran de l'encaissement : pas de menu, densité « confort » même sur grand écran, parce qu'on touche l'écran du doigt. */
import { type ReactNode, useEffect } from "react";
import { Navigate } from "react-router";
import { Squelette } from "../../salle/commun";
import { useSession } from "../../session";

export function Cadre({ children }: { children: ReactNode }) {
  const { etat } = useSession();
  const etablissement = etat.phase === "prete" ? etat.etablissements.find((e) => e.id === etat.etablissementId) ?? null : null;
  const teinte = etablissement?.teinteEquipe ?? "brique";
  useEffect(() => {
    const racine = document.documentElement;
    racine.dataset.tint = teinte;
    racine.dataset.density = "comfort";
  }, [teinte]);

  if (etat.phase === "absente" || etat.phase === "choix" || etat.phase === "erreur") return <Navigate to="/connexion" replace />;
  if (etat.phase === "prete" && !etablissement) return <Navigate to="/service" replace />;
  return (
    <div className="fd-app st-plein">
      {etat.phase === "chargement" ? <main className="fd-sheet st-plein-feuille"><Squelette lignes={4} nom="Chargement" /></main> : children}
    </div>
  );
}
