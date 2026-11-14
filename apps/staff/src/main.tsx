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
import { Reglages } from "./ecrans/Reglages";
import { Structure } from "./ecrans/Structure";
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
            <Route element={<Structure />}>
              <Route path="/carte" element={<CarteListe />} />
              <Route path="/carte/nouveau" element={<PlatFiche />} />
              <Route path="/carte/:platId" element={<PlatFiche />} />
              <Route path="/ingredients" element={<Ingredients />} />
              <Route path="/reglages" element={<Reglages />} />
            </Route>
            <Route path="*" element={<Navigate to="/carte" replace />} />
          </Routes>
        </FournirMessages>
      </FournirSession>
    </BrowserRouter>
  </StrictMode>,
);
