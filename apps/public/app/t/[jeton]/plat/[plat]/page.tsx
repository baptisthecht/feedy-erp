import { FichePlat } from "@/composants/FichePlat";

export default async function Page({ params }: { params: Promise<{ plat: string }> }) {
  const { plat } = await params;
  // la clé remet la fiche à neuf quand on passe d'un plat à un autre
  return <FichePlat id={plat} key={plat} />;
}
