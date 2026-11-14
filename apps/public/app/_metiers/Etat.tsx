/** Ce que dit une page quand sa lecture par le serveur n'a pas donné de restaurant : lien inconnu, app pas activée, erreur du serveur. */
import { HorsPage } from "@/composants/communs";
import type { Lu } from "@/lib/serveur";

interface Textes { inconnu: { titre: string; texte: string }; coupe: { titre: string; texte: string }; panne: string }

/** Rend la page d'explication, ou rien quand la lecture a réussi. */
export function horsDe(p: Lu<unknown>, t: Textes) {
  if (p.sorte === "ok") return null;
  if (p.sorte === "inconnu") return <HorsPage sorte="inconnu" titre={t.inconnu.titre} texte={t.inconnu.texte} />;
  // l'app n'est pas activée chez ce restaurant : le message de l'API s'adresse au restaurateur, on dit au client quoi faire
  if (p.sorte === "refus" && p.code === "app-coupee") return <HorsPage sorte="ferme" titre={t.coupe.titre} texte={t.coupe.texte} />;
  return <HorsPage sorte="panne" titre={t.panne} texte={p.sorte === "refus" ? p.message : "Le service ne répond pas pour l’instant. Vérifiez votre réseau, puis réessayez."} />;
}

/** La langue demandée dans l'adresse (?langue=en), si elle s'écrit bien. */
export const langueDe = (l: string | string[] | undefined) => (typeof l === "string" && /^[a-z]{2}$/.test(l) ? l : undefined);
