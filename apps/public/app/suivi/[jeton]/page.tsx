import type { Metadata } from "next";
import { HorsPage } from "@/composants/communs";
import { SuiviEnLigne } from "@/composants/SuiviEnLigne";
import { lu } from "@/lib/serveur";
import type { SuiviVu } from "@/lib/types";

type Props = { params: Promise<{ jeton: string }> };
const lireSuivi = (jeton: string) => lu<SuiviVu>(`/suivi/${encodeURIComponent(jeton)}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lireSuivi((await params).jeton);
  return { title: p.sorte === "ok" ? `Commande n° ${p.donnees.numero}, ${p.donnees.restaurant.nom}` : "Votre commande" };
}

/** La commande est lue par le serveur : la page arrive remplie, puis le flux la tient à jour. */
export default async function Page({ params }: Props) {
  const { jeton } = await params;
  const p = await lireSuivi(jeton);
  if (p.sorte === "inconnu") return <HorsPage sorte="inconnu" titre="Ce lien ne mène à aucune commande" texte="Utilisez le lien de suivi reçu par e-mail, ou appelez le restaurant." />;
  if (p.sorte === "refus" && p.code === "app-coupee") return <HorsPage sorte="ferme" titre="Le suivi n’est plus disponible" texte="Ce restaurant ne prend plus de commande en ligne. Pour une question sur votre commande, appelez-le." />;
  if (p.sorte !== "ok") return <HorsPage sorte="panne" titre="Votre commande ne s’affiche pas" texte={p.sorte === "refus" ? p.message : "Le service ne répond pas pour l’instant. Votre commande n’a pas changé. Vérifiez votre réseau, puis réessayez."} />;
  return <SuiviEnLigne jeton={jeton} initial={p.donnees} />;
}
