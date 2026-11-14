import type { Metadata } from "next";
import { lu } from "@/lib/serveur";
import type { ChambrePage } from "@/lib/metiers";
import { horsDe, langueDe } from "../../_metiers/Etat";
import { Chambre } from "./Chambre";

type Props = { params: Promise<{ jeton: string }>; searchParams: Promise<{ langue?: string | string[] }> };
const lire = (jeton: string, langue?: string) => lu<ChambrePage>(`/hotel/${encodeURIComponent(jeton)}${langue ? `?langue=${langue}` : ""}`);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const p = await lire((await params).jeton, langueDe((await searchParams).langue));
  return { title: p.sorte === "ok" ? `Commander, chambre ${p.donnees.chambre}, ${p.donnees.restaurant.nom}` : "Commander depuis votre chambre", robots: { index: false } };
}

/** La carte et le séjour sont lus par le serveur : la page arrive remplie. */
export default async function Page({ params, searchParams }: Props) {
  const { jeton } = await params;
  const p = await lire(jeton, langueDe((await searchParams).langue));
  const hors = horsDe(p, {
    inconnu: { titre: "Ce code ne mène à aucune chambre", texte: "Scannez à nouveau le code posé dans votre chambre. S’il ne marche pas, appelez la réception." },
    coupe: { titre: "La commande depuis la chambre n’est pas ouverte", texte: "Pour commander, appelez la réception ou le restaurant." },
    panne: "La carte ne s’affiche pas",
  });
  if (hors) return hors;
  return p.sorte === "ok" ? <Chambre jeton={jeton} page={p.donnees} /> : null;
}
