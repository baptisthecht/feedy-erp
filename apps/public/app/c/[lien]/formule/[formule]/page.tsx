import { FormuleEnLigne } from "@/composants/Formule";

export default async function Page({ params }: { params: Promise<{ formule: string }> }) {
  const { formule } = await params;
  // la clé remet la page à neuf quand on passe d'un menu à un autre
  return <FormuleEnLigne id={formule} key={formule} />;
}
