import type { Metadata } from "next";
import { lu } from "@/lib/serveur";
import type { DevisVu } from "@/lib/fidelisation";
import { Echec } from "../../soirees/_commun";
import { Devis } from "./Devis";

type Props = { params: Promise<{ lien: string }> };
const lirePage = (lien: string) => lu<DevisVu>(`/devis-public/${encodeURIComponent(lien)}`);

/** Le devis est personnel : les moteurs de recherche n'ont rien à en faire. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lirePage((await params).lien);
  return { title: p.sorte === "ok" ? `Votre devis, ${p.donnees.restaurant.nom}` : "Votre devis", robots: { index: false, follow: false } };
}

export default async function Page({ params }: Props) {
  const { lien } = await params;
  const p = await lirePage(lien);
  if (p.sorte !== "ok") return <Echec p={p} inconnu={{ titre: "Ce lien ne mène à aucun devis", texte: "Vérifiez l’adresse, ou utilisez le lien du dernier e-mail reçu du restaurant." }}
    ferme={{ titre: "Ce devis ne s’affiche plus ici", texte: "Le restaurant n’a plus cette page ouverte. Appelez-le pour répondre à son devis." }}
    perime={{ codes: ["devis-remplace"], titre: "Ce devis a été remplacé" }} />;
  return <Devis lien={lien} devis={p.donnees} />;
}
