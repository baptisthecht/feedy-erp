import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
// Le système de design « Saison », lu tel quel : jetons (et polices), puis composants. app.css ne fait qu'ajouter.
import "@design/system/tokens.css";
import "@design/system/composants.css";
import "./app.css";
import favicon from "@design/logo/feedy-favicon.svg";
import { CarteListe } from "./ecrans/CarteListe";
import { Connexion } from "./ecrans/Connexion";
import { Ingredients } from "./ecrans/Ingredients";
import { Inscription } from "./ecrans/Inscription";
import { PlatFiche } from "./ecrans/PlatFiche";
import { Reglages } from "./ecrans/reglages/Reglages";
import { Corbeille } from "./ecrans/Corbeille";
import { Import } from "./ecrans/Import";
import { MotDePasseChoisir, MotDePasseOublie } from "./ecrans/MotDePasse";
import { Plus, Structure } from "./ecrans/Structure";
import { LOTS } from "./lots";
import { Addition } from "./ecrans/salle/Addition";
import { Commande } from "./ecrans/salle/Commande";
import { Cuisine } from "./ecrans/salle/Cuisine";
import { PlanSalle } from "./ecrans/salle/PlanSalle";
import { Service } from "./ecrans/salle/Service";
import { Plein } from "./salle/commun";
import { FournirMessages } from "./outils";
import { FournirSession } from "./session";

const icone = document.createElement("link");
icone.rel = "icon";
icone.href = favicon;
document.head.append(icone);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <FournirSession>
        <FournirMessages>
          <Routes>
            <Route path="/connexion" element={<Connexion />} />
            <Route path="/inscription" element={<Inscription />} />
            <Route path="/mot-de-passe" element={<MotDePasseOublie />} />
            <Route path="/mot-de-passe/:jeton" element={<MotDePasseChoisir />} />
            <Route element={<Structure />}>
              <Route path="/service" element={<Service />} />
              <Route path="/plan" element={<PlanSalle />} />
              <Route path="/carte" element={<CarteListe />} />
              <Route path="/carte/nouveau" element={<PlatFiche />} />
              <Route path="/carte/import" element={<Import />} />
              <Route path="/carte/corbeille" element={<Corbeille />} />
              <Route path="/carte/:platId" element={<PlatFiche />} />
              <Route path="/ingredients" element={<Ingredients />} />
              <Route path="/reglages" element={<Reglages />} />
              <Route path="/reglages/:onglet" element={<Reglages />} />
              <Route path="/plus" element={<Plus />} />
              {/* Les écrans de la phase 2 : chaque lot déclare ses routes dans src/lots/<lot>/index.tsx */}
              {LOTS.flatMap((l) => l.routes).map((r) => <Route key={r.chemin} path={r.chemin} element={r.element} />)}
            </Route>
            {LOTS.flatMap((l) => l.plein ?? []).map((r) => <Route key={r.chemin} path={r.chemin} element={r.element} />)}
            {/* La prise de commande, l'addition et la cuisine prennent tout l'écran : pas de menu */}
            <Route element={<Plein />}>
              <Route path="/commandes/:commandeId" element={<Commande />} />
              <Route path="/commandes/:commandeId/addition" element={<Addition />} />
            </Route>
            <Route element={<Plein cuisine />}>
              <Route path="/cuisine" element={<Cuisine />} />
            </Route>
            <Route path="*" element={<Navigate to="/carte" replace />} />
          </Routes>
        </FournirMessages>
      </FournirSession>
    </BrowserRouter>
  </StrictMode>,
);
