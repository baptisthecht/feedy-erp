/** Ce que les pages de fidélisation côté clients ont en commun : le squelette de chargement et le message d'une page qui ne s'affiche pas. */
import { HorsPage } from "@/composants/communs";
import "../fidelisation.css";

/** Pendant que la page arrive : un squelette à la forme d'un formulaire. Avant de connaître le restaurant, le haut reste neutre. */
export function Chargement() {
  return (
    <div className="pc-app pc-attend" data-density="comfort">
      <div className="fd-screen-top">
        <div className="pc-line pc-serre"><span className="fd-skeleton pc-sq-rond" /><span className="fd-skeleton fd-skeleton--text pc-sq-nom" /></div>
      </div>
      <main className="fd-sheet" aria-busy="true" aria-label="Chargement de la page">
        <span className="fd-skeleton fd-skeleton--text pc-sq-titre" />
        <span className="fd-skeleton pc-sq-bloc" />
        <span className="fd-skeleton pc-sq-ligne" />
        <span className="fd-skeleton pc-sq-ligne" />
      </main>
    </div>
  );
}

type Echec = { sorte: "inconnu"; message?: string } | { sorte: "refus"; code: string; message: string } | { sorte: "panne" };
const PANNE = "Le service ne répond pas pour l’instant. Vérifiez votre réseau, puis réessayez : votre lien reste valable.";

/** Le message d'une page qui ne peut pas s'afficher : lien inconnu, page fermée par le restaurant, lien périmé ou service en panne. */
export function Echec({ p, inconnu, ferme, perime }: { p: Echec; inconnu: { titre: string; texte: string }; ferme?: { titre: string; texte: string }; perime?: { codes: string[]; titre: string } }) {
  if (p.sorte === "inconnu") return <HorsPage sorte="inconnu" titre={inconnu.titre} texte={p.message ?? inconnu.texte} />;
  if (p.sorte === "refus" && p.code === "app-coupee" && ferme) return <HorsPage sorte="ferme" titre={ferme.titre} texte={ferme.texte} />;
  if (p.sorte === "refus" && perime?.codes.includes(p.code)) return <HorsPage sorte="perime" titre={perime.titre} texte={p.message} />;
  return <HorsPage sorte="panne" titre="La page ne s’affiche pas" texte={p.sorte === "refus" ? p.message : PANNE} />;
}
