import type { Metadata } from "next";
import { Avis, nomDe } from "@/composants/Avis";
import { HorsPage } from "@/composants/communs";
import { lu } from "@/lib/serveur";
import type { AvisPage } from "@/lib/types";

type Props = { params: Promise<{ jeton: string }> };
const lirePage = (jeton: string) => lu<AvisPage>(`/avis/${encodeURIComponent(jeton)}`);

/** L'onglet porte le nom du restaurant, pas celui de Feedy. Le lien est personnel : les moteurs de recherche n'ont rien à en faire. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lirePage((await params).jeton);
  return { title: p.sorte === "ok" ? `Votre avis, ${nomDe(p.donnees.restaurant)}` : "Donner son avis", robots: { index: false, follow: false } };
}

/** La visite est lue par le serveur : la page arrive remplie, sans attendre le JavaScript. */
export default async function Page({ params }: Props) {
  const { jeton } = await params;
  const p = await lirePage(jeton);
  if (p.sorte === "inconnu") return <HorsPage sorte="inconnu" titre="Ce lien ne mène à aucun avis" texte="Vérifiez l’adresse, ou utilisez le lien reçu par e-mail après votre visite." />;
  // l'app Avis n'est pas activée chez ce restaurant : le message de l'API s'adresse au restaurateur, on dit au client quoi faire
  if (p.sorte === "refus" && p.code === "app-coupee") return <HorsPage sorte="ferme" titre="Ce restaurant ne recueille plus d’avis ici" texte="Votre visite a bien eu lieu : vous n’avez rien à faire. Pour un message au restaurant, contactez-le directement." />;
  if (p.sorte !== "ok") return <HorsPage sorte="panne" titre="La page ne s’affiche pas" texte={p.sorte === "refus" ? p.message : "Le service ne répond pas pour l’instant. Vérifiez votre réseau, puis réessayez : votre lien reste valable."} />;
  return <Avis jeton={jeton} page={p.donnees} />;
}
