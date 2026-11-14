import type { Metadata } from "next";
import { Gift, Info, Star, Stamp } from "lucide-react";
import { Propulse } from "@/composants/briques";
import { Ecran, HautResto } from "@/composants/communs";
import { jourLong } from "@/lib/fidelisation";
import type { CarteFidelite } from "@/lib/fidelisation";
import { lu } from "@/lib/serveur";
import { NB } from "@/lib/texte";
import { Echec } from "../../soirees/_commun";

type Props = { params: Promise<{ lien: string }> };
const lirePage = (lien: string) => lu<CarteFidelite>(`/fidelite-carte/${encodeURIComponent(lien)}`);

/** La carte est personnelle : les moteurs de recherche n'ont rien à en faire. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await lirePage((await params).lien);
  return { title: p.sorte === "ok" ? `Ma carte de fidélité, ${p.donnees.restaurant.nom}` : "Ma carte de fidélité", robots: { index: false, follow: false } };
}

/** La carte est lue par le serveur à chaque ouverture : le solde est toujours celui d'aujourd'hui. */
export default async function Page({ params }: Props) {
  const { lien } = await params;
  const p = await lirePage(lien);
  if (p.sorte !== "ok") return <Echec p={p} inconnu={{ titre: "Ce lien ne mène à aucune carte", texte: "Ce lien est valable 30 jours. Redemandez-le depuis la page du restaurant, ou demandez votre solde au restaurant." }}
    ferme={{ titre: "La carte de fidélité n’est pas ouverte ici", texte: "Pour connaître votre solde, demandez-le directement au restaurant." }} />;
  const c = p.donnees, points = c.mode === "points", unite = points ? "point" : "tampon";
  const prochaine = c.recompenses.find((r) => !r.disponible);
  return (
    <Ecran teinte={c.restaurant.teinte}>
      <HautResto nom={c.restaurant.nom} logo={c.restaurant.logo} titre={c.prenom ? `Bonjour ${c.prenom}` : "Ma carte de fidélité"} />
      <main className="fd-sheet">
        <div className="pc-solde" role="status">
          <span className="fd-label">{points ? "Vos points" : "Vos tampons"}</span>
          <span className="fd-hero">{c.solde}</span>
          {prochaine && <span className="fd-caption">Encore {prochaine.cout - c.solde}{NB}{unite}{prochaine.cout - c.solde > 1 ? "s" : ""} pour « {prochaine.nom} »</span>}
        </div>
        {c.periment && <div className="fd-banner fd-banner--warning" role="status"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{c.periment.points}{NB}{unite}{c.periment.points > 1 ? "s" : ""} expire{c.periment.points > 1 ? "nt" : ""} le {jourLong(c.periment.le)}</b><span>Passez au restaurant avant cette date pour les utiliser.</span></div></div>}

        <div>
          <h2 className="fd-section-title">Récompenses</h2>
          {c.recompenses.length === 0 ? <p className="fd-caption">Le restaurant n’a pas encore proposé de récompense.</p> : c.recompenses.map((r) => (
            <div className="fd-row pc-info" key={r.nom}>
              <span className="fd-badge fd-badge--sm" data-pastel={r.disponible ? 3 : 8} aria-hidden="true"><Gift className="fd-icon" /></span>
              <div className="fd-row-main"><div className="fd-row-title">{r.nom}</div><div className="fd-row-sub">{r.cout}{NB}{unite}{r.cout > 1 ? "s" : ""}</div></div>
              <span className={`fd-tag${r.disponible ? " fd-tag--positive" : ""}`}>{r.disponible ? "Disponible" : "Pas encore"}</span>
            </div>
          ))}
          {c.recompenses.some((r) => r.disponible) && <p className="fd-caption">Pour utiliser une récompense, dites-le au serveur avant de payer.</p>}
        </div>

        <div>
          <h2 className="fd-section-title">Historique</h2>
          {c.historique.length === 0 ? <p className="fd-caption">Rien pour l’instant. Votre première visite apparaîtra ici.</p> : c.historique.map((h, i) => (
            <div className="fd-row pc-info" key={i}>
              <span className="fd-badge fd-badge--sm" data-pastel={h.points >= 0 ? 4 : 5} aria-hidden="true">{points ? <Star className="fd-icon" /> : <Stamp className="fd-icon" />}</span>
              <div className="fd-row-main"><div className="fd-row-title">{h.libelle}</div><div className="fd-row-sub">{jourLong(h.le)}</div></div>
              <b>{h.points > 0 ? "+" : "−"}{Math.abs(h.points)}</b>
            </div>
          ))}
        </div>
        <Propulse />
      </main>
    </Ecran>
  );
}
