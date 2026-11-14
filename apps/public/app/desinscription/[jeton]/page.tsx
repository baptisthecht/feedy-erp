import type { Metadata } from "next";
import { lu } from "@/lib/serveur";
import type { DesinscriptionPage } from "@/lib/fidelisation";
import { Echec } from "../../soirees/_commun";
import { Desinscription } from "./Desinscription";

type Props = { params: Promise<{ jeton: string }> };

export const metadata: Metadata = { title: "Se désinscrire", robots: { index: false, follow: false } };

/** Le lien marche même si le restaurant a coupé l'app : on ne retient jamais quelqu'un qui veut ne plus rien recevoir. */
export default async function Page({ params }: Props) {
  const { jeton } = await params;
  const p = await lu<DesinscriptionPage>(`/desinscription/${encodeURIComponent(jeton)}`);
  if (p.sorte !== "ok") return <Echec p={p} inconnu={{ titre: "Ce lien ne mène à aucune inscription", texte: "Utilisez le lien en bas du dernier message reçu. S’il ne marche pas, répondez à ce message ou contactez le restaurant." }} />;
  return <Desinscription jeton={jeton} page={p.donnees} />;
}
