import type { Metadata } from "next";
import { HorsPage } from "@/composants/communs";
import { FileAttente } from "@/composants/FileAttente";
import { lu } from "@/lib/serveur";
import type { ApercuFile, PageAccueil } from "@/lib/types";

type Props = { params: Promise<{ jeton: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lu<PageAccueil>(`/r/${encodeURIComponent((await params).jeton)}`);
  return { title: p.sorte === "ok" ? `File d’attente, ${p.donnees.restaurant.nom}` : "File d’attente" };
}

export default async function Page({ params }: Props) {
  const { jeton } = await params;
  const j = encodeURIComponent(jeton);
  const [page, apercu] = await Promise.all([lu<PageAccueil>(`/r/${j}`), lu<ApercuFile>(`/r/${j}/file`)]);
  if (page.sorte !== "ok") return null; // la mise en page a déjà dit ce qui ne va pas
  const resto = page.donnees.restaurant;
  // l'app File d'attente n'est pas activée chez ce restaurant
  if (!page.donnees.fileDAttente || (apercu.sorte === "refus" && apercu.code === "app-coupee")) return (
    <HorsPage sorte="ferme" teinte={resto.teinte} titre={`${resto.nom} n’a pas de file d’attente en ligne`} texte="Adressez-vous à l’accueil du restaurant."
      lien={page.donnees.reservations ? { href: `/r/${j}`, nom: "Réserver une table" } : undefined} />
  );
  if (apercu.sorte !== "ok") return <HorsPage sorte="panne" teinte={resto.teinte} titre="La file d’attente ne s’affiche pas" texte={apercu.sorte === "refus" ? apercu.message : "Le service ne répond pas pour l’instant. Vérifiez votre réseau, puis réessayez, ou adressez-vous à l’accueil."} />;
  return <FileAttente apercuInitial={apercu.donnees} />;
}
