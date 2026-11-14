/** Écran 19 : le pays et ses règles. Rien à régler ici : l'écran sert à comprendre ce que Feedy applique. */
import { Calculator, Check, Clock, FileText, Info, type LucideIcon, Receipt, Scale, Shield } from "lucide-react";
import { api, type PaysVu } from "../../api";
import { Ic, useCharge } from "../../outils";
import { useEtablissement } from "../../session";
import { Echec } from "../Tete";
import { Cadre, Squelette } from "./commun";

const ICONES: Record<string, { icone: LucideIcon; pastel: number }> = {
  tickets: { icone: Receipt, pastel: 1 }, caisse: { icone: Calculator, pastel: 3 }, facture: { icone: FileText, pastel: 7 }, donnees: { icone: Shield, pastel: 5 },
};
const MONNAIES: Record<string, string> = { EUR: "Euro (€)" };

function EtatRegle({ etat }: { etat: PaysVu["regles"][number]["etat"] }) {
  if (etat === "en-place") return <span className="fd-tag fd-tag--positive"><Ic i={Check} />En place</span>;
  if (etat === "en-preparation") return <span className="fd-tag fd-tag--warning"><Ic i={Clock} />En préparation</span>;
  return <span className="fd-tag">Par votre caisse</span>;
}

export function Pays() {
  const { base } = useEtablissement();
  const [charge, recharger] = useCharge(() => api<PaysVu>("GET", `${base}/pays`), [base]);

  if (charge.phase === "erreur") return <Cadre onglet="pays" titre="Pays et règles"><Echec erreur={charge.erreur} recharger={recharger} /></Cadre>;
  if (charge.phase === "chargement") return <Cadre onglet="pays" titre="Pays et règles"><Squelette quoi="des règles du pays" /></Cadre>;
  const p = charge.donnees;

  return (
    <Cadre onglet="pays" titre="Pays et règles">
      <div className="fd-banner st-banner">
        <Ic i={Info} />
        <div className="fd-banner-main"><b>Ces règles viennent du pays de votre établissement.</b><span>{p.avertissement}</span></div>
      </div>
      <div className="st-cols st-cols--deux">
        <div className="st-col">
          <div className="fd-form">
            <div className="fd-field"><label htmlFor="py-pays">Pays de l’établissement</label><input className="fd-input" id="py-pays" value={p.nom} readOnly aria-describedby="py-pays-a" /><small id="py-pays-a">Le pays ne se change pas.</small></div>
            <div className="fd-field"><label htmlFor="py-monnaie">Monnaie</label><input className="fd-input" id="py-monnaie" value={MONNAIES[p.monnaie] ?? p.monnaie} readOnly /></div>
          </div>
          <div className="fd-section-header st-bloc"><h2>Taux de TVA appliqués</h2></div>
          <table className="fd-table">
            <thead><tr><th>Ce qui est vendu</th><th>Où</th><th className="is-num">Taux</th></tr></thead>
            <tbody>
              {p.tva.map((t) => (
                <tr key={`${t.quoi}-${t.ou}`}><td className="is-strong is-wrap">{t.quoi}</td><td className="is-soft is-wrap">{t.ou}</td><td className="is-num is-strong">{t.tauxEcrit}</td></tr>
              ))}
            </tbody>
          </table>
          <p className="fd-caption st-note">Feedy calcule la TVA de chaque vente avec ces taux. Vous n’avez rien à saisir.</p>
        </div>
        <div className="st-col">
          <div className="fd-section-header"><h2>Ce que le pays demande</h2></div>
          <div role="list" aria-label="Ce que le pays demande">
            {p.regles.map((r) => {
              const { icone, pastel } = ICONES[r.cle] ?? { icone: Scale, pastel: 8 };
              return (
                <div className="fd-row" role="listitem" key={r.cle}>
                  <span className="fd-badge" data-pastel={pastel} aria-hidden="true"><Ic i={icone} /></span>
                  <span className="fd-row-main"><span className="fd-row-title st-titre-souple">{r.nom} <EtatRegle etat={r.etat} /></span><span className="fd-row-sub st-sub-souple">{r.detail}</span></span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Cadre>
  );
}
