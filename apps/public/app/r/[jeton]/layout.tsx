import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Accueil } from "@/composants/Accueil";
import { HorsPage } from "@/composants/communs";
import { lu } from "@/lib/serveur";
import type { PageAccueil } from "@/lib/types";

type Props = { params: Promise<{ jeton: string }>; children: ReactNode };
const lirePage = (jeton: string) => lu<PageAccueil>(`/r/${encodeURIComponent(jeton)}`);

/** L'onglet porte le nom du restaurant, pas celui de Feedy. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lirePage((await params).jeton);
  return p.sorte === "ok" ? { title: p.donnees.restaurant.nom, description: `Réserver une table chez ${p.donnees.restaurant.nom}.` } : { title: "Réserver une table" };
}

/** Le restaurant est lu par le serveur : la page arrive remplie, sans attendre le JavaScript. */
export default async function RestaurantDuJeton({ params, children }: Props) {
  const { jeton } = await params;
  const p = await lirePage(jeton);
  if (p.sorte === "inconnu") return <HorsPage sorte="inconnu" titre="Ce lien ne mène à aucun restaurant" texte="Vérifiez l’adresse, ou demandez le lien au restaurant." />;
  if (p.sorte !== "ok") return <HorsPage sorte="panne" titre="La page ne s’affiche pas" texte={p.sorte === "refus" ? p.message : "Le service ne répond pas pour l’instant. Vérifiez votre réseau, puis réessayez. Vous pouvez aussi appeler le restaurant."} />;
  return <Accueil jeton={jeton} page={p.donnees}>{children}</Accueil>;
}
