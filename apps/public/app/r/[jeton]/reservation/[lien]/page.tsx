import { HorsPage } from "@/composants/communs";
import { MaReservation } from "@/composants/MaReservation";
import { lu } from "@/lib/serveur";
import type { PageAccueil, ReservationVue } from "@/lib/types";

export const metadata = { title: "Votre réservation" };

export default async function Page({ params }: { params: Promise<{ jeton: string; lien: string }> }) {
  const { jeton, lien } = await params;
  const j = encodeURIComponent(jeton);
  const [page, r] = await Promise.all([lu<PageAccueil>(`/r/${j}`), lu<ReservationVue>(`/r/${j}/reservations/${encodeURIComponent(lien)}`)]);
  if (page.sorte !== "ok") return null; // la mise en page a déjà dit ce qui ne va pas
  const resto = page.donnees.restaurant, reserver = page.donnees.reservations ? { href: `/r/${j}`, nom: "Réserver une table" } : undefined;
  if (r.sorte === "inconnu") return <HorsPage sorte="perime" teinte={resto.teinte} titre="Ce lien n’est plus valable" texte={r.message ?? "Cette réservation est introuvable. Utilisez le lien du dernier e-mail reçu, ou appelez le restaurant."} lien={reserver} />;
  if (r.sorte === "refus") return <HorsPage sorte="ferme" teinte={resto.teinte} titre="Cette réservation ne s’affiche pas" texte={r.code === "app-coupee" ? `${resto.nom} ne gère plus ses réservations en ligne. ${resto.telephone ? `Appelez le restaurant au ${resto.telephone}.` : "Contactez directement le restaurant."}` : r.message} />;
  if (r.sorte !== "ok") return <HorsPage sorte="panne" teinte={resto.teinte} titre="Votre réservation ne s’affiche pas" texte="Le service ne répond pas pour l’instant. Votre réservation n’a pas changé. Vérifiez votre réseau, puis réessayez." />;
  return <MaReservation lienInitial={lien} initiale={r.donnees} />;
}
