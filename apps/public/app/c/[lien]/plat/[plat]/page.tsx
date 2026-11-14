import { FicheEnLigne } from "@/composants/FicheEnLigne";

export default async function Page({ params }: { params: Promise<{ plat: string }> }) {
  const { plat } = await params;
  // la clé remet la fiche à neuf quand on passe d'un plat à un autre
  return <FicheEnLigne id={plat} key={plat} />;
}
