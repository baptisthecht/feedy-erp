import { HorsPage } from "@/composants/communs";
import { Reserver } from "@/composants/Reserver";
import { lu } from "@/lib/serveur";
import type { PageAccueil } from "@/lib/types";

export default async function Page({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const p = await lu<PageAccueil>(`/r/${encodeURIComponent(jeton)}`);
  if (p.sorte !== "ok") return null; // la mise en page a déjà dit ce qui ne va pas
  const r = p.donnees.restaurant;
  // l'app Réservations n'est pas activée chez ce restaurant : on le dit, avec ce qui reste possible
  if (!p.donnees.reservations) return (
    <HorsPage sorte="ferme" teinte={r.teinte} titre={`${r.nom} ne prend pas de réservation en ligne`} texte={r.telephone ? `Pour réserver, appelez le restaurant au ${r.telephone}.` : "Pour réserver, contactez directement le restaurant."}
      lien={p.donnees.fileDAttente ? { href: `/r/${encodeURIComponent(jeton)}/file`, nom: "Voir la file d’attente" } : undefined} />
  );
  return <Reserver />;
}
