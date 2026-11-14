import { FormuleTable } from "@/composants/Formule";

export default async function Page({ params }: { params: Promise<{ formule: string }> }) {
  const { formule } = await params;
  // la clé remet la page à neuf quand on passe d'un menu à un autre
  return <FormuleTable id={formule} key={formule} />;
}
