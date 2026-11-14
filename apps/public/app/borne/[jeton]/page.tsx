import type { Metadata } from "next";
import { HorsPage } from "@/composants/communs";
import { lu } from "@/lib/serveur";
import type { BornePage } from "@/lib/metiers";
import { horsDe, langueDe } from "../../_metiers/Etat";
import { Borne } from "./Borne";

type Props = { params: Promise<{ jeton: string }>; searchParams: Promise<{ langue?: string | string[] }> };
const lire = (jeton: string, langue?: string) => lu<BornePage>(`/borne/${encodeURIComponent(jeton)}${langue ? `?langue=${langue}` : ""}`);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const p = await lire((await params).jeton, langueDe((await searchParams).langue));
  return { title: p.sorte === "ok" ? `Commander chez ${p.donnees.restaurant.nom}` : "Borne de commande", robots: { index: false } };
}

/** La carte est lue par le serveur : la borne affiche son accueil sans attendre le JavaScript. */
export default async function Page({ params, searchParams }: Props) {
  const { jeton } = await params;
  const langue = langueDe((await searchParams).langue);
  const p = await lire(jeton, langue);
  const hors = horsDe(p, {
    inconnu: { titre: "Cette borne n’est pas reconnue", texte: "Vérifiez l’adresse enregistrée sur la borne, ou demandez au restaurant de la reconfigurer. En attendant, commandez au comptoir." },
    coupe: { titre: "La borne est éteinte", texte: "Ce restaurant n’utilise pas de borne pour l’instant. Merci de commander au comptoir." },
    panne: "La borne ne s’affiche pas",
  });
  if (hors) return hors;
  if (p.sorte !== "ok") return null;
  const b = p.donnees;
  if (!b.disponible) return <HorsPage sorte="ferme" titre="Cette borne est hors service" texte={b.message} teinte={b.restaurant.teinte} />;
  return <Borne jeton={jeton} page={b} langue={langue ?? b.restaurant.langue} />;
}
