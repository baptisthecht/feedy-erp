import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Boutique } from "@/composants/Boutique";
import { HorsPage } from "@/composants/communs";
import { lu } from "@/lib/serveur";
import type { BoutiqueVue } from "@/lib/types";

type Props = { params: Promise<{ lien: string }>; children: ReactNode };
const lireBoutique = (lien: string) => lu<BoutiqueVue>(`/c/${encodeURIComponent(lien)}`);

/** L'onglet porte le nom du restaurant, pas celui de Feedy. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lireBoutique((await params).lien);
  return p.sorte === "ok" ? { title: `Commander chez ${p.donnees.restaurant.nom}`, description: `La carte de ${p.donnees.restaurant.nom}, à emporter ou en livraison.` } : { title: "Commander en ligne" };
}

/** La carte et les créneaux sont lus par le serveur : la page arrive remplie, sans attendre le JavaScript. */
export default async function BoutiqueDuLien({ params, children }: Props) {
  const { lien } = await params;
  const p = await lireBoutique(lien);
  if (p.sorte === "inconnu") return <HorsPage sorte="inconnu" titre="Ce lien ne mène à aucun restaurant" texte="Vérifiez l’adresse, ou demandez le lien de commande au restaurant." />;
  // l'app Commande en ligne n'est pas activée chez ce restaurant : le message de l'API s'adresse au restaurateur, on dit au client quoi faire
  if (p.sorte === "refus" && p.code === "app-coupee") return <HorsPage sorte="ferme" titre="Ce restaurant ne prend pas de commande en ligne" texte="Pour commander, contactez directement le restaurant." />;
  if (p.sorte !== "ok") return <HorsPage sorte="panne" titre="La carte ne s’affiche pas" texte={p.sorte === "refus" ? p.message : "Le service ne répond pas pour l’instant. Vérifiez votre réseau, puis réessayez. Vous pouvez aussi appeler le restaurant."} />;
  return <Boutique lien={lien} initiale={p.donnees}>{children}</Boutique>;
}
