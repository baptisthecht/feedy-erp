import type { Metadata } from "next";
import { lu } from "@/lib/serveur";
import type { LivraisonVue } from "@/lib/metiers";
import { horsDe } from "../../_metiers/Etat";
import { SuiviLivraison } from "./SuiviLivraison";

type Props = { params: Promise<{ jeton: string }> };
const lire = (jeton: string) => lu<LivraisonVue>(`/livraison/${encodeURIComponent(jeton)}`);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lire((await params).jeton);
  return { title: p.sorte === "ok" ? `Livraison n° ${p.donnees.numero}, ${p.donnees.restaurant.nom}` : "Votre livraison", robots: { index: false } };
}

/** La livraison est lue par le serveur : la page arrive remplie, puis se tient à jour. */
export default async function Page({ params }: Props) {
  const { jeton } = await params;
  const p = await lire(jeton);
  const hors = horsDe(p, {
    inconnu: { titre: "Ce lien ne mène à aucune livraison", texte: "Utilisez le lien de suivi reçu par e-mail, ou appelez le restaurant." },
    coupe: { titre: "Le suivi n’est plus disponible", texte: "Pour une question sur votre commande, appelez directement le restaurant." },
    panne: "Votre livraison ne s’affiche pas",
  });
  if (hors) return hors;
  return p.sorte === "ok" ? <SuiviLivraison jeton={jeton} initial={p.donnees} /> : null;
}
