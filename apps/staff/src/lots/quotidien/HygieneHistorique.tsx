/** Hygiène : l'historique de tout ce qui a été relevé ou reçu, avec les corrections, et son export en CSV pour un contrôle. */
import { Download, FileSearch, Pencil } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, aujourdhuiDans, ajouterJours, degres, Echec, ecrireDate, fuseauDe, jourHeureDe, nombre, NBSP, pluriel, Refus, telecharger } from "./commun";
import type { Historique, RecuHist, ReleveHist } from "./formes";
import { Correction } from "./HygieneRecus";

const SORTES: Record<ReleveHist["sorte"], string> = { temperature: "Température", nettoyage: "Nettoyage", huile: "Huile de friture", refroidissement: "Refroidissement", "remise-en-temperature": "Remise en température" };
const PAGE = 100;

type Element = { cle: string; le: string; releve?: ReleveHist; recu?: RecuHist };

function minutesEntre(a: unknown, b: unknown): number | null {
  if (typeof a !== "string" || typeof b !== "string") return null;
  const m = Math.round((Date.parse(b) - Date.parse(a)) / 60000);
  return Number.isNaN(m) ? null : m;
}
function valeurDe(r: ReleveHist): string {
  const d = r.donnees;
  if (r.sorte === "huile") return `${r.valeur === null ? "" : `${nombre(r.valeur)}${NBSP}% de composés polaires`}${d.huileChangee === true ? ", huile changée" : ""}`;
  if (r.sorte === "temperature") return r.valeur === null ? "" : degres(r.valeur);
  if (r.sorte === "refroidissement") {
    const m = minutesEntre(d.debutLe, d.finLe);
    return `De ${typeof d.tempDebut === "number" ? degres(d.tempDebut) : "?"} à ${r.valeur === null ? "?" : degres(r.valeur)}${m === null ? "" : ` en ${pluriel(m, "minute", "minutes")}`}`;
  }
  if (r.sorte === "remise-en-temperature") {
    const m = minutesEntre(d.debutLe, d.finLe);
    return `${r.valeur === null ? "" : degres(r.valeur)}${m === null ? "" : ` atteints en ${pluriel(m, "minute", "minutes")}`}`;
  }
  return "";
}

export function HygieneHistorique() {
  const { base, etablissement, peut } = useEtablissement();
  const fuseau = fuseauDe(etablissement), dire = useDire();
  const fin0 = aujourdhuiDans(fuseau);
  const [du, setDu] = useState(ajouterJours(fin0, -90)), [au, setAu] = useState(fin0);
  const [applique, setApplique] = useState({ du, au });
  const [etat, recharger] = useCharge(() => api<Historique>("GET", `${base}/hygiene/historique?du=${applique.du}&au=${applique.au}`), [base, applique]);
  const [seulementHorsNorme, setSeulement] = useState(false);
  const [combien, setCombien] = useState(PAGE);
  const [correction, setCorrection] = useState<Element | null>(null);
  const [export_, setExport] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const peutReleves = peut("hygiene.releves");

  const exporter = async () => {
    setExport(true); setRefus(null);
    try { const nom = await telecharger(`${base}/hygiene/historique/export?du=${applique.du}&au=${applique.au}`, "hygiene.csv"); dire(`Le fichier ${nom} est enregistré. Il s’ouvre dans un tableur.`); }
    catch (e) { setRefus(messageDe(e)); } finally { setExport(false); }
  };

  const periode = (
    <form className="qt-periode" onSubmit={(e) => { e.preventDefault(); if (du && au && du <= au) { setApplique({ du, au }); setCombien(PAGE); } }} noValidate>
      <Champ id="h-du" libelle="Du" type="date" valeur={du} onChange={setDu} />
      <Champ id="h-au" libelle="Au" type="date" valeur={au} onChange={setAu} erreur={du > au ? "La fin doit venir après le début." : undefined} />
      <Bouton type="submit" classe="fd-btn--small fd-btn--inline">Afficher cette période</Bouton>
      <Bouton classe="fd-btn--small fd-btn--secondary fd-btn--inline" occupe={export_} onClick={() => void exporter()}>{!export_ && <Ic i={Download} />}Télécharger en CSV</Bouton>
    </form>
  );
  if (etat.phase === "erreur") return <>{periode}<Echec erreur={etat.erreur} recharger={recharger} quoi="l’historique d’hygiène" /></>;
  if (etat.phase === "chargement") return <>{periode}<Attente quoi="de l’historique" /></>;

  const h = etat.donnees;
  const tous: Element[] = [
    ...h.releves.map((r) => ({ cle: `r${r.id}`, le: r.faitLe, releve: r })),
    ...h.produitsRecus.map((r) => ({ cle: `p${r.id}`, le: r.recuLe, recu: r })),
  ].sort((a, b) => b.le.localeCompare(a.le));
  const horsNorme = h.releves.filter((r) => !r.conforme).length;
  const elements = seulementHorsNorme ? tous.filter((e) => e.releve && !e.releve.conforme) : tous;

  return (
    <div className="st-col st-col--large qt-historique">
      {periode}
      <Refus>{refus}</Refus>
      <p className="fd-caption">
        Du {ecrireDate(h.periode.du)} au {ecrireDate(h.periode.au)} : {pluriel(h.releves.length, "relevé", "relevés")}, dont {pluriel(horsNorme, "hors norme", "hors norme")}, et {pluriel(h.produitsRecus.length, "produit reçu", "produits reçus")}.
      </p>
      <div className="st-line"><button type="button" className="fd-pill" aria-pressed={seulementHorsNorme} onClick={() => { setSeulement(!seulementHorsNorme); setCombien(PAGE); }}>Seulement les relevés hors norme</button></div>
      {elements.length === 0 ? (
        <Vide icone={FileSearch} pastel={5} titre={seulementHorsNorme ? "Aucun relevé hors norme" : "Rien sur cette période"}>
          {seulementHorsNorme ? "Tous les relevés de cette période sont conformes." : "Choisissez une autre période, ou faites vos premiers relevés dans l’onglet Relevés du jour."}
        </Vide>
      ) : (
        <>
          <div role="list">{elements.slice(0, combien).map((e) => <Ligne key={e.cle} e={e} fuseau={fuseau} peutCorriger={peutReleves} onCorriger={() => setCorrection(e)} />)}</div>
          {elements.length > combien && <button type="button" className="fd-btn fd-btn--secondary fd-btn--inline" onClick={() => setCombien(combien + PAGE)}>Afficher la suite ({elements.length - combien} restants)</button>}
        </>
      )}
      {correction && (
        <Correction cible={correction.releve ? "releve" : "reception"} id={(correction.releve ?? correction.recu)!.id} avecValeur={correction.releve?.valeur !== null && correction.releve?.valeur !== undefined}
          titre={correction.releve ? correction.releve.libelle : `${correction.recu!.produit}, lot ${correction.recu!.lot}`}
          onFermer={() => setCorrection(null)} onFait={async () => { await recharger(); dire("La correction est ajoutée. L’original reste visible."); }} />
      )}
    </div>
  );
}

function Ligne({ e, fuseau, peutCorriger, onCorriger }: { e: Element; fuseau: string | undefined; peutCorriger: boolean; onCorriger: () => void }) {
  const r = e.releve, p = e.recu;
  const corrections = (r ?? p)!.corrections;
  return (
    <div className="fd-row qt-hist" role="listitem">
      <span className="fd-row-main">
        <span className="fd-row-title">{r ? r.libelle : p!.produit}</span>
        <span className="fd-row-sub st-sub-souple">
          {r ? `${SORTES[r.sorte]}${valeurDe(r) ? ` · ${valeurDe(r)}` : ""}` : `Produit reçu · lot ${p!.lot} · à consommer avant le ${ecrireDate(p!.dlc)} · ${p!.fournisseur}${p!.quantite ? ` · ${p!.quantite}` : ""}`}
        </span>
        <span className="fd-row-sub st-sub-souple">{jourHeureDe(e.le, fuseau)} · {r ? r.par : p!.par}</span>
        {r && !r.conforme && (
          <span className="fd-row-sub st-sub-souple qt-hn">
            {r.commentaire && <>Ce qui s’est passé : {r.commentaire}. </>}{r.actionCorrective && <>Action : {r.actionCorrective}.</>}
          </span>
        )}
        {corrections.map((c) => (
          <span className="fd-row-sub st-sub-souple qt-correction" key={c.id}>
            Correction de {c.par}, le {jourHeureDe(c.le, fuseau)} : {c.texte}{c.valeurCorrigee !== null && <> (valeur corrigée : {degres(c.valeurCorrigee)})</>}
          </span>
        ))}
      </span>
      <span className="qt-fin">
        {r && <span className={`fd-tag fd-tag--${r.conforme ? "positive" : "alert"}`}>{r.conforme ? "Conforme" : "Hors norme"}</span>}
        {peutCorriger && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={onCorriger} aria-label={`Ajouter une correction à ${r ? r.libelle : p!.produit}`}><Ic i={Pencil} />Corriger</button>}
      </span>
    </div>
  );
}

