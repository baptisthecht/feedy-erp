/** Hygiène (A22) : les relevés du jour au doigt (températures, huiles, nettoyage), les produits reçus, l'historique pour un contrôle et les réglages. */
import { Brush, Check, Droplets, Minus, Thermometer, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Avertissement, ChampsHorsNorme, degres, Echec, ERREUR_NOMBRE, estHorsNorme, fuseauDe, heureDe, Interrupteur, lireNombre, nombre, NBSP, Onglets, Refus, SANS_HORS_NORME, saisieDe, type HorsNorme } from "./commun";
import type { AppareilHyg, Echeance, ReleveFait, Rappels, TacheHyg } from "./formes";
import { HygieneAutres } from "./HygieneAutres";
import { HygieneHistorique } from "./HygieneHistorique";
import { HygieneRecus } from "./HygieneRecus";
import { HygieneReglages } from "./HygieneReglages";

const ONGLETS = [["jour", "Relevés du jour"], ["autres", "Refroidissement"], ["recus", "Produits reçus"], ["historique", "Historique"], ["reglages", "Réglages"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Hygiene() {
  const { peut } = useEtablissement();
  const [params, setParams] = useSearchParams();
  const liste = ONGLETS.filter(([k]) => k !== "reglages" || peut("hygiene.regler"));
  const onglet: Onglet = liste.find(([k]) => k === params.get("onglet"))?.[0] ?? "jour";
  const choisir = (k: Onglet) => setParams((p) => { const n = new URLSearchParams(p); if (k === "jour") n.delete("onglet"); else n.set("onglet", k); return n; }, { replace: true });
  const doigt = onglet === "jour" || onglet === "autres" || onglet === "recus";
  return (
    <div {...(doigt ? { "data-density": "comfort" } : {})} className={doigt ? "qt-doigt" : undefined}>
      <Tete titre="Hygiène" sous="Relevés, nettoyage et traçabilité" />
      <Onglets liste={liste} actif={onglet} onChoix={choisir} nom="Hygiène" />
      {onglet === "jour" && <Jour />}
      {onglet === "autres" && <HygieneAutres />}
      {onglet === "recus" && <HygieneRecus />}
      {onglet === "historique" && <HygieneHistorique />}
      {onglet === "reglages" && <HygieneReglages />}
    </div>
  );
}

// ---------- Les relevés du jour

interface Donnees { appareils: AppareilHyg[]; plan: TacheHyg[]; rappels: Rappels }
const NOMS_SORTE = { frigo: "Frigo", congelateur: "Congélateur", friteuse: "Friteuse" } as const;

function etatDe(id: string, rappels: Rappels, fuseau: string | undefined): { mot: string; ton: "alert" | "warning" | "positive" } | null {
  const retard = rappels.enRetard.filter((x) => x.id === id), afaire = rappels.aFaire.filter((x) => x.id === id), fait = rappels.faits.filter((x) => x.id === id);
  const h = (e: Echeance) => e.heure.replace(":", `${NBSP}h${NBSP}`);
  if (retard.length) return { mot: `En retard : ${h(retard[0]!)}`, ton: "alert" };
  if (afaire.length) return { mot: `À faire : ${h(afaire[0]!)}`, ton: "warning" };
  const dernier = fait.filter((x) => x.faitLe).sort((a, b) => (b.faitLe ?? "").localeCompare(a.faitLe ?? ""))[0];
  return dernier?.faitLe ? { mot: `Fait à ${heureDe(dernier.faitLe, fuseau)}`, ton: "positive" } : null;
}

function Jour() {
  const { base, etablissement, peut } = useEtablissement();
  const fuseau = fuseauDe(etablissement), dire = useDire();
  const [etat, recharger] = useCharge<Donnees>(async () => {
    const [appareils, plan, rappels] = await Promise.all([api<AppareilHyg[]>("GET", `${base}/hygiene/appareils`), api<TacheHyg[]>("GET", `${base}/hygiene/plan`), api<Rappels>("GET", `${base}/hygiene/rappels`)]);
    return { appareils, plan, rappels };
  }, [base]);
  const [releve, setReleve] = useState<AppareilHyg | null>(null);
  const [probleme, setProbleme] = useState<TacheHyg | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const peutReleves = peut("hygiene.releves");

  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les relevés" />;
  if (etat.phase === "chargement") return <Attente quoi="des relevés" />;
  const { appareils, plan, rappels } = etat.donnees;
  const actifs = appareils.filter((a) => a.actif), taches = plan.filter((t) => t.actif);

  const fait = async (t: TacheHyg) => {
    setOccupe(t.id); setRefus(null);
    try { const r = await api<ReleveFait>("POST", `${base}/hygiene/plan/${t.id}/faits`, { conforme: true }); await recharger(); dire(`${t.nom} : nettoyage noté${r.faitLe ? ` à ${heureDe(r.faitLe, fuseau)}` : ""}.`); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe(null); }
  };

  if (actifs.length === 0 && taches.length === 0) return (
    <Vide icone={Thermometer} pastel={5} titre="Aucun appareil ni tâche à relever">
      {peut("hygiene.regler") ? "Ajoutez vos frigos, congélateurs, friteuses et votre plan de nettoyage dans l’onglet Réglages : Feedy vous rappellera chaque relevé." : "Demandez au gérant d’ajouter les appareils et le plan de nettoyage dans les réglages de l’Hygiène."}
    </Vide>
  );

  return (
    <div className="st-col st-col--large qt-jour-hyg">
      {rappels.enRetard.length > 0 && (
        <Avertissement ton="warning" titre={rappels.enRetard.length > 1 ? `${rappels.enRetard.length} relevés en retard` : "Un relevé en retard"}>
          {[...new Set(rappels.enRetard.map((r) => r.nom))].join(", ")}. Faites-les dès que possible : un oubli d’hier ne se rattrape pas, mais il reste dans l’historique.
        </Avertissement>
      )}
      <Refus>{refus}</Refus>

      <section aria-label="Températures et huiles">
        <div className="fd-section-header"><h2>Températures et huiles</h2></div>
        {actifs.length === 0 ? <p className="fd-caption">Aucun appareil actif.</p> : (
          <div role="list">{actifs.map((a) => {
            const e = etatDe(a.id, rappels, fuseau);
            return (
              <div className="fd-row qt-ligne" role="listitem" key={a.id}>
                <span className="fd-badge" data-pastel={a.sorte === "friteuse" ? 3 : 6} aria-hidden="true"><Ic i={a.sorte === "friteuse" ? Droplets : Thermometer} /></span>
                <span className="fd-row-main">
                  <span className="fd-row-title">{a.nom}</span>
                  <span className="fd-row-sub st-sub-souple">{NOMS_SORTE[a.sorte]} · {consigne(a)}</span>
                  {e && <span className={`fd-tag fd-tag--${e.ton} qt-etat`}>{e.mot}</span>}
                </span>
                {peutReleves && <Bouton classe="fd-btn--small qt-gros" onClick={() => setReleve(a)}>Relever</Bouton>}
              </div>
            );
          })}</div>
        )}
      </section>

      <section aria-label="Nettoyage">
        <div className="fd-section-header"><h2>Nettoyage</h2></div>
        {taches.length === 0 ? <p className="fd-caption">Aucune tâche dans le plan de nettoyage.</p> : (
          <div role="list">{taches.map((t) => {
            const e = etatDe(t.id, rappels, fuseau);
            return (
              <div className="fd-row qt-ligne" role="listitem" key={t.id}>
                <span className="fd-badge" data-pastel={2} aria-hidden="true"><Ic i={Brush} /></span>
                <span className="fd-row-main">
                  <span className="fd-row-title">{t.nom}</span>
                  <span className="fd-row-sub st-sub-souple">{t.zone ?? "Sans zone"}</span>
                  {e && <span className={`fd-tag fd-tag--${e.ton} qt-etat`}>{e.mot}</span>}
                </span>
                {peutReleves && (
                  <span className="qt-actions">
                    <Bouton classe="fd-btn--small qt-gros" occupe={occupe === t.id} onClick={() => void fait(t)}>{occupe !== t.id && <Ic i={Check} />}Fait</Bouton>
                    <Bouton classe="fd-btn--small fd-btn--secondary qt-gros" onClick={() => setProbleme(t)}><Ic i={TriangleAlert} />Problème</Bouton>
                  </span>
                )}
              </div>
            );
          })}</div>
        )}
      </section>

      {releve && <ReleveFenetre appareil={releve} onFermer={() => setReleve(null)} onFait={recharger} />}
      {probleme && <ProblemeFenetre tache={probleme} onFermer={() => setProbleme(null)} onFait={recharger} />}
    </div>
  );
}

function consigne(a: AppareilHyg): string {
  if (a.sorte === "friteuse") return `huile à ${nombre(a.seuilMax)}${NBSP}% de composés polaires au plus`;
  return a.seuilMin === null ? `jusqu’à ${degres(a.seuilMax)}` : `de ${degres(a.seuilMin)} à ${degres(a.seuilMax)}`;
}

// ---------- Relever un appareil : un nombre, un appui

function ReleveFenetre({ appareil: a, onFermer, onFait }: { appareil: AppareilHyg; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const friteuse = a.sorte === "friteuse";
  const [valeur, setValeur] = useState("");
  const [huile, setHuile] = useState(false);
  const [erreur, setErreur] = useState<string>();
  const [horsNorme, setHorsNorme] = useState<{ message: string } | null>(null);
  const [saisie, setSaisie] = useState<HorsNorme>(SANS_HORS_NORME);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const valider = async () => {
    const v = lireNombre(valeur);
    if (v === null || v === "erreur") return setErreur(v === null ? "Écrivez la valeur relevée." : ERREUR_NOMBRE);
    setOccupe(true); setRefus(null);
    try {
      const r = await api<ReleveFait>("POST", `${base}/hygiene/appareils/${a.id}/releves`, { valeur: v, ...(friteuse && { huileChangee: huile }), ...saisieDe(saisie) });
      onFermer(); await onFait();
      dire(r.conforme ? `${a.nom} : ${friteuse ? `${nombre(v)}${NBSP}%` : degres(v)}, conforme.` : `${a.nom} : relevé hors norme enregistré. ${r.message ?? ""}`.trim(), r.conforme ? undefined : { alerte: true });
    } catch (e) {
      if (estHorsNorme(e)) setHorsNorme({ message: (e as ErreurApi).message }); else setRefus(messageDe(e));
      setOccupe(false);
    }
  };
  // le signe moins n'existe pas sur le clavier numérique d'une tablette : un bouton le bascule
  const basculer = () => setValeur((t) => { setErreur(undefined); return t.trim().startsWith("-") || t.trim().startsWith("−") ? t.trim().slice(1) : `-${t.trim()}`; });
  return (
    <Fenetre titre={`Relever ${a.nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer le relevé</Bouton></>}>
      <div className="qt-saisie">
        <Champ id="releve-valeur" libelle={friteuse ? "Composés polaires de l’huile, en %" : "Température, en °C"} valeur={valeur} onChange={(v) => { setValeur(v); setErreur(undefined); }} erreur={erreur}
          inputMode="decimal" autoComplete="off" autoFocus aide={`À respecter : ${consigne(a)}.`} classe="qt-champ-gros" />
        {!friteuse && <Bouton classe="fd-btn--secondary fd-btn--inline qt-signe" onClick={basculer} aria-label="Passer en négatif ou en positif"><Ic i={Minus} />Négatif</Bouton>}
      </div>
      {friteuse && <Interrupteur id="releve-huile" libelle="L’huile a été changée" coche={huile} onChange={setHuile} />}
      {horsNorme && <ChampsHorsNorme valeur={saisie} onChange={setSaisie} message={horsNorme.message} />}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Une tâche de nettoyage qui n'a pas pu être faite correctement

function ProblemeFenetre({ tache, onFermer, onFait }: { tache: TacheHyg; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [saisie, setSaisie] = useState<HorsNorme>(SANS_HORS_NORME);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/hygiene/plan/${tache.id}/faits`, { conforme: false, ...saisieDe(saisie) }); onFermer(); await onFait(); dire(`${tache.nom} : le problème est noté.`, { alerte: true }); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Problème : ${tache.nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Noter le problème</Bouton></>}>
      <ChampsHorsNorme valeur={saisie} onChange={setSaisie} message="Dites ce qui n’a pas pu être fait correctement et ce que vous avez fait ensuite : les deux sont demandés pour enregistrer." />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
