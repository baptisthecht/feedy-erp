import type { Metadata } from "next";
import { lu } from "@/lib/serveur";
import type { BilletVu } from "@/lib/fidelisation";
import { Echec } from "../../soirees/_commun";
import { Billet } from "./Billet";

type Props = { params: Promise<{ lien: string }> };
const lirePage = (lien: string) => lu<BilletVu>(`/billets-soiree/${encodeURIComponent(lien)}`);

/** Le billet est personnel : les moteurs de recherche n'ont rien à en faire. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lirePage((await params).lien);
  return { title: p.sorte === "ok" ? `Votre billet, ${p.donnees.restaurant}` : "Votre billet", robots: { index: false, follow: false } };
}

export default async function Page({ params }: Props) {
  const { lien } = await params;
  const p = await lirePage(lien);
  if (p.sorte !== "ok") return <Echec p={p} inconnu={{ titre: "Ce lien ne mène à aucun billet", texte: "Vérifiez l’adresse, ou utilisez le lien reçu par e-mail avec votre réservation." }}
    ferme={{ titre: "Ce billet ne s’affiche plus ici", texte: "Le restaurant n’a plus cette page ouverte. Votre code reste valable : montrez-le à votre arrivée, ou appelez le restaurant." }} />;
  return <Billet lien={lien} billet={p.donnees} />;
}
