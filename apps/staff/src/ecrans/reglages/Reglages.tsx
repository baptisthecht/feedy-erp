/** Les réglages du gérant : quatre onglets d'une même page (maquettes 16 à 19), plus les apps et la session. */
import { Navigate, useParams } from "react-router";
import { Compte } from "./Compte";
import { Equipe } from "./Equipe";
import { Etablissement } from "./Etablissement";
import { Materiel } from "./Materiel";
import { Pays } from "./Pays";

export function Reglages() {
  const { onglet = "etablissement" } = useParams();
  if (onglet === "etablissement") return <Etablissement />;
  if (onglet === "equipe") return <Equipe />;
  if (onglet === "materiel") return <Materiel />;
  if (onglet === "pays") return <Pays />;
  if (onglet === "compte") return <Compte />;
  return <Navigate to="/reglages" replace />;
}
