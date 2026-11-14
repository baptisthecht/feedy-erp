/** Le journal fiscal de la Caisse (A05) : la clôture de journée (rapport Z, numéroté sans trou), les clôtures passées et l'export des écritures avec le contrôle de leur chaîne. */
import { ecrireMontant } from "@feedy/core";
import { CalendarCheck, Download, Eye, ShieldCheck, ShieldX } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Bandeau, Echec, ecrireInstant, fuseauDe, NBSP, pluriel, Refus, SansDroit } from "./commun";
import type { ClotureListee, ClotureVue, Conformite, ExportCaisse } from "./formes";

const jour = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function Clotures() {
  const { base, etablissement, peut } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const large = useLarge();
  const dire = useDire();
  const [fenetre, setFenetre] = useState<null | "cloturer">(null);
  const [vue, setVue] = useState<ClotureVue | null>(null);
  const [controle, setControle] = useState<ExportCaisse["controle"] | null>(null);
  const [exportEnCours, setExportEnCours] = useState(false);
  const [voirOccupe, setVoirOccupe] = useState<string | null>(null);
  const [etat, recharger] = useCharge(() => api<{ clotures: ClotureListee[]; conformite: Conformite }>("GET", `${base}/caisse/rapports/z`), [base]);

  const tete = <Tete titre="Clôtures" sous="Rapports Z et export des écritures" />;
  if (!peut("caisse.voir")) return <>{tete}<SansDroit quoi="les clôtures" /></>;
  if (etat.phase === "erreur") return <>{tete}<Echec erreur={etat.erreur} recharger={recharger} quoi="les clôtures" /></>;
  if (etat.phase === "chargement") return <>{tete}<Attente quoi="des clôtures" /></>;
  const { clotures, conformite } = etat.donnees;

  const voir = async (id: string) => {
    setVoirOccupe(id);
    try { setVue(await api<ClotureVue>("GET", `${base}/caisse/rapports/z/${id}`)); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setVoirOccupe(null); }
  };
  const exporter = async () => {
    setExportEnCours(true);
    try {
      const x = await api<ExportCaisse>("GET", `${base}/caisse/export`);
      setControle(x.controle);
      const adresse = URL.createObjectURL(new Blob([JSON.stringify(x, null, 2)], { type: "application/json" })), lien = document.createElement("a");
      lien.href = adresse; lien.download = `ecritures-caisse-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(lien); lien.click(); lien.remove();
      setTimeout(() => URL.revokeObjectURL(adresse), 2000);
      dire(`Export téléchargé : ${pluriel(x.tickets.length, "ticket", "tickets")} et ${pluriel(x.clotures.length, "clôture", "clôtures")}.`);
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setExportEnCours(false); }
  };

  return (
    <>
      {tete}
      <div className="st-col st-col--large cs-page">
        <Bandeau conformite={conformite} />

        {peut("caisse.cloturer") && (
          <section aria-label="Clôturer la journée">
            <div className="fd-section-header"><h2>Fin de journée</h2></div>
            <div className="fd-row cs-ligne">
              <span className="fd-row-main"><span className="fd-row-title st-titre-souple">Clôturer la journée</span><span className="fd-row-sub st-sub-souple">Fige les tickets depuis la dernière clôture dans un rapport Z numéroté. Fermez d’abord chaque session de caisse.</span></span>
              <Bouton classe="fd-btn--small" onClick={() => setFenetre("cloturer")}><Ic i={CalendarCheck} />Clôturer</Bouton>
            </div>
            <div className="fd-row cs-ligne">
              <span className="fd-row-main"><span className="fd-row-title st-titre-souple">Exporter les écritures</span><span className="fd-row-sub st-sub-souple">Tous les tickets et toutes les clôtures dans un fichier, avec le contrôle de leur chaîne. C’est un export de Feedy, pas le format exigé par un pays.</span></span>
              <Bouton classe="fd-btn--small" occupe={exportEnCours} onClick={() => void exporter()}>{!exportEnCours && <Ic i={Download} />}Exporter</Bouton>
            </div>
            {controle && (
              <div className={`fd-banner${controle.ok ? "" : " fd-banner--warning"} cs-bandeau`} role="status">
                <Ic i={controle.ok ? ShieldCheck : ShieldX} />
                <div className="fd-banner-main"><b>{controle.ok ? "La chaîne des tickets est intacte" : "La chaîne des tickets est rompue"}</b><span>{controle.ok ? "Les numéros se suivent sans trou et aucun ticket n’a été modifié depuis son émission." : controle.probleme}</span></div>
              </div>
            )}
          </section>
        )}

        <section aria-label="Clôtures passées">
          <div className="fd-section-header"><h2>Clôtures passées</h2>{clotures.length > 0 && <span className="fd-caption">{pluriel(clotures.length, "clôture", "clôtures")}</span>}</div>
          {clotures.length === 0 ? (
            <Vide icone={CalendarCheck} pastel={4} titre="Aucune journée clôturée">La première clôture figera les tickets émis jusque-là dans le rapport Z n° 1.</Vide>
          ) : large ? (
            <table className="fd-table st-table">
              <thead><tr><th>Rapport Z</th><th>Journée</th><th>Clôturée</th><th className="is-num">Total</th><th className="is-num">Cumul</th><th><span className="fd-sr">Actions</span></th></tr></thead>
              <tbody>{clotures.map((z) => (
                <tr key={z.id}>
                  <td className="is-strong">n°{NBSP}{z.numero}</td><td>{jour(z.journee)}</td><td>{ecrireInstant(z.creeLe, fuseau)}</td>
                  <td className="is-num is-strong">{ecrireMontant(z.total)}</td><td className="is-num">{ecrireMontant(z.cumul)}</td>
                  <td><Bouton classe="fd-btn--small" occupe={voirOccupe === z.id} onClick={() => void voir(z.id)} aria-label={`Voir le rapport Z n° ${z.numero}`}>{voirOccupe !== z.id && <Ic i={Eye} />}Voir</Bouton></td>
                </tr>
              ))}</tbody>
            </table>
          ) : (
            <div role="list">{clotures.map((z) => (
              <div className="fd-row cs-ligne" role="listitem" key={z.id}>
                <span className="fd-row-main"><span className="fd-row-title st-titre-souple">Rapport Z n°{NBSP}{z.numero}</span><span className="fd-row-sub st-sub-souple">{jour(z.journee)}. Cumul {ecrireMontant(z.cumul)}</span></span>
                <span className="fd-row-end">{ecrireMontant(z.total)}</span>
                <Bouton classe="fd-btn--small" occupe={voirOccupe === z.id} onClick={() => void voir(z.id)} aria-label={`Voir le rapport Z n° ${z.numero}`}>Voir</Bouton>
              </div>
            ))}</div>
          )}
        </section>
      </div>

      {fenetre === "cloturer" && <Cloturer base={base} onFermer={() => setFenetre(null)} onFait={(z) => { setFenetre(null); setVue(z); void recharger(); dire(`Journée clôturée : rapport Z n° ${z.numero}.`); }} />}
      {vue && (
        <Fenetre titre={`Rapport Z n° ${vue.numero}`} onFermer={() => setVue(null)} onValider={() => setVue(null)} actions={<Bouton type="submit">Fermer</Bouton>}>
          <pre className="st-ticket cs-ticket" tabIndex={0} aria-label={`Rapport Z n° ${vue.numero}`}>{vue.texte}</pre>
        </Fenetre>
      )}
    </>
  );
}

function Cloturer({ base, onFermer, onFait }: { base: string; onFermer: () => void; onFait: (z: ClotureVue) => void }) {
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { onFait(await api<ClotureVue>("POST", `${base}/caisse/rapports/z`)); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Clôturer la journée ?" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne pas clôturer</Bouton><Bouton type="submit" occupe={occupe}>Clôturer la journée</Bouton></>}>
      <p>Les tickets émis depuis la dernière clôture sont figés dans un rapport Z, avec le cumul général. Une journée clôturée ne bouge plus et la clôture ne se défait pas.</p>
      <p>Toutes les sessions de caisse doivent être fermées, tiroir compté.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
