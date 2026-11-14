/** Les pourboires d'une période, répartis selon la règle du restaurant. Le gérant voit la part de chacun et règle la règle ;
    un employé voit la règle, le total et sa part : le serveur ne lui envoie rien d'autre. */
import { ecrireMontant } from "@feedy/core";
import { Coins, Info, Settings2 } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Champ, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ajouterJours, aujourdhui, Avatar, EchecLot, ecrireDate, ecrireDuree, FenetreAgir, jourDe, lundiDe, Pilules, Squelette } from "./commun";
import type { Fiche, Pourboires as Donnees, ReglePourboires } from "./types";

const REGLES: Record<ReglePourboires, { nom: string; phrase: string }> = {
  egal: { nom: "Parts égales", phrase: "Chacun reçoit la même part." },
  heures: { nom: "Selon les heures", phrase: "La part de chacun suit ses heures pointées sur la période." },
  poste: { nom: "Selon le poste", phrase: "Chaque poste a un poids : 1 pour une part, 1,5 pour une part et demie." },
};

export function Pourboires({ fiches, gere }: { fiches: Fiche[]; gere: boolean }) {
  const { base } = useEtablissement();
  const lundi = lundiDe(aujourdhui());
  const [du, setDu] = useState(lundi);
  const [au, setAu] = useState(ajouterJours(lundi, 6));
  const valide = du !== "" && au !== "" && au >= du;
  const [etat, recharger] = useCharge(async () => (valide ? api<Donnees>("GET", `${base}/equipe/pourboires?du=${du}&au=${au}`) : null), [base, du, au]);
  const [regler, setRegler] = useState(false);
  const ceMois = () => { const d = new Date(); setDu(jourDe(new Date(d.getFullYear(), d.getMonth(), 1))); setAu(jourDe(new Date(d.getFullYear(), d.getMonth() + 1, 0))); };

  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  const p = etat.phase === "pret" ? etat.donnees : null;
  return (
    <div className="st-col st-bloc st-etroit">
      <div className="eq-periode">
        <div className="eq-duo">
          <Champ id="pb-du" libelle="Du" type="date" valeur={du} onChange={setDu} />
          <Champ id="pb-au" libelle="Au (compris)" type="date" valeur={au} min={du} onChange={setAu} erreur={du && au && au < du ? "La fin vient avant le début." : undefined} />
        </div>
        <div className="st-line">
          <button type="button" className="st-lien" onClick={() => { setDu(lundi); setAu(ajouterJours(lundi, 6)); }}>Cette semaine</button>
          <button type="button" className="st-lien" onClick={ceMois}>Ce mois</button>
        </div>
      </div>

      {etat.phase === "chargement" ? <Squelette quoi="des pourboires" lignes={3} /> : !p ? null : (
        <>
          <div className="fd-card st-col">
            <div className="eq-kpis">
              <div className="fd-kpi"><span>Pourboires du {ecrireDate(p.du)} au {ecrireDate(p.au)}</span><b>{ecrireMontant(p.total)}</b></div>
              <div className="fd-kpi"><span>Votre part</span><b>{ecrireMontant(p.maPart)}</b></div>
            </div>
            <div className="st-line st-entre">
              <span><b>{REGLES[p.regle].nom}.</b> {REGLES[p.regle].phrase}</span>
              {gere && <button type="button" className="fd-btn fd-btn--small" onClick={() => setRegler(true)}><Ic i={Settings2} />Changer la règle</button>}
            </div>
            {p.repli && <p className="fd-caption st-note st-line st-line--serre"><Ic i={Info} />Personne n’a d’heure pointée sur cette période : les pourboires sont partagés à parts égales.</p>}
          </div>
          {p.total === 0 && <Vide icone={Coins} pastel={3} titre="Aucun pourboire sur cette période">Les pourboires laissés au moment de payer s’ajoutent ici d’eux-mêmes. Choisissez une autre période pour voir les précédents.</Vide>}
          {p.parts && p.total > 0 && (
            <section>
              <div className="fd-day"><span>La part de chacun</span><span>{ecrireMontant(p.total)}</span></div>
              <div role="list">
                {p.parts.map((l) => (
                  <div className="fd-row" role="listitem" key={l.ficheId}>
                    <Avatar nom={l.nom} />
                    <span className="fd-row-main"><span className="fd-row-title">{l.nom}</span><span className="fd-row-sub">{[l.poste, l.minutes ? `${ecrireDuree(l.minutes)} pointées` : "aucune heure pointée"].filter(Boolean).join(", ")}</span></span>
                    <span className="fd-row-end">{ecrireMontant(l.part)}</span>
                  </div>
                ))}
              </div>
              <p className="fd-caption st-note">Pour sortir quelqu’un du partage, ouvrez sa fiche et décochez « Participe aux pourboires ».</p>
            </section>
          )}
          {!p.parts && <p className="fd-caption st-note">Vous voyez la règle, le total et votre part. La part de vos collègues n’est visible que par le gérant.</p>}
        </>
      )}
      {regler && p && <FenetreRegle regle={p.regle} postes={[...new Set(fiches.map((f) => f.poste).filter((x): x is string => !!x))]} onFermer={() => setRegler(false)} recharger={recharger} />}
    </div>
  );
}

function FenetreRegle({ regle: depart, postes, onFermer, recharger }: { regle: ReglePourboires; postes: string[]; onFermer: () => void; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [regle, setRegle] = useState(depart);
  const [poids, setPoids] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string>();
  return (
    <FenetreAgir titre="Règle de partage des pourboires" bouton="Enregistrer la règle" onFermer={onFermer}
      faire={async () => {
        const lus: Record<string, number> = {};
        for (const poste of postes) {
          const v = Number((poids[poste] ?? "1").replace(",", "."));
          if (!Number.isFinite(v) || v < 0) { setErreur(`Le poids du poste « ${poste} » est un nombre positif : 1, ou 1,5.`); return false; }
          lus[poste] = v;
        }
        await api("PUT", `${base}/equipe/pourboires/regle`, { regle, ...(regle === "poste" && { poids: lus }) });
        await recharger();
        dire(`Les pourboires sont maintenant partagés ainsi : ${REGLES[regle].nom.toLowerCase()}.`);
        return true;
      }}>
      <Pilules nom="Règle" valeur={regle} onChange={(r) => { setRegle(r); setErreur(undefined); }} options={(Object.keys(REGLES) as ReglePourboires[]).map((r) => [r, REGLES[r].nom])} />
      <p>{REGLES[regle].phrase} La règle vaut pour toutes les périodes : elle est notée dans le journal quand elle change.</p>
      {regle === "poste" && (postes.length === 0
        ? <p>Aucune fiche n’a encore de poste. Indiquez le poste de chacun dans sa fiche, puis revenez ici.</p>
        : <div className="eq-duo">{postes.map((poste, n) => <Champ key={poste} id={`pb-poids-${n}`} libelle={poste} inputMode="decimal" valeur={poids[poste] ?? "1"} onChange={(v) => { setPoids({ ...poids, [poste]: v }); setErreur(undefined); }} />)}</div>)}
      {regle === "poste" && postes.length > 0 && <p className="fd-caption">Les poids déjà enregistrés ne sont pas relus ici : ils repartent de 1. Vérifiez-les avant d’enregistrer.</p>}
      {erreur && <span className="fd-error" role="alert">{erreur}</span>}
    </FenetreAgir>
  );
}
