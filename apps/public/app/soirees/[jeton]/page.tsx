import type { Metadata } from "next";
import { lu } from "@/lib/serveur";
import type { SoireePage } from "@/lib/fidelisation";
import { Echec } from "../_commun";
import { Soiree } from "./Soiree";

type Props = { params: Promise<{ jeton: string }> };
const lirePage = (jeton: string) => lu<SoireePage>(`/soirees-public/${encodeURIComponent(jeton)}`);

/** L'onglet porte le nom de la soirée et du restaurant, pas celui de Feedy. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lirePage((await params).jeton);
  return { title: p.sorte === "ok" ? `${p.donnees.titre}, ${p.donnees.restaurant.nom}` : "Soirée" };
}

/** La soirée est lue par le serveur : la page arrive remplie, sans attendre le JavaScript. */
export default async function Page({ params }: Props) {
  const { jeton } = await params;
  const p = await lirePage(jeton);
  if (p.sorte !== "ok") return <Echec p={p} inconnu={{ titre: "Ce lien ne mène à aucune soirée", texte: "Vérifiez l’adresse, ou demandez le lien au restaurant." }}
    ferme={{ titre: "Les soirées ne sont pas ouvertes ici", texte: "Pour réserver, contactez directement le restaurant." }} />;
  return <Soiree jeton={jeton} page={p.donnees} />;
}
