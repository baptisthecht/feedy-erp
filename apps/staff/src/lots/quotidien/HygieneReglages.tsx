/** Hygiène : les réglages. Les appareils (seuils, heures, jours) et le plan de nettoyage. */
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Avertissement, ChoixHeures, ChoixJours, degres, Echec, ERREUR_NOMBRE, Interrupteur, lireNombre, nombre, NBSP, nomJour, Refus, Selection } from "./commun";
import type { AppareilHyg, SorteAppareil, Seuils, TacheHyg } from "./formes";

interface Donnees { seuils: Seuils; appareils: AppareilHyg[]; plan: TacheHyg[] }
const NOMS: Record<SorteAppareil, string> = { frigo: "Frigo", congelateur: "Congélateur", friteuse: "Friteuse" };

export const quand = (heures: string[], jours: number[]) =>
  `${heures.length ? heures.map((h) => h.replace(":", `${NBSP}h${NBSP}`)).join(", ") : "Aucune heure"} · ${jours.length === 0 || jours.length === 7 ? "tous les jours" : jours.map(nomJour).join(", ")}`;

export function HygieneReglages() {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge<Donnees>(async () => {
    const [seuils, appareils, plan] = await Promise.all([api<Seuils>("GET", `${base}/hygiene/seuils`), api<AppareilHyg[]>("GET", `${base}/hygiene/appareils`), api<TacheHyg[]>("GET", `${base}/hygiene/plan`)]);
    return { seuils, appareils, plan };
  }, [base]);
  const [appareil, setAppareil] = useState<{ a: AppareilHyg | null } | null>(null);
  const [tache, setTache] = useState<{ t: TacheHyg | null } | null>(null);

  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages d’hygiène" />;
  if (etat.phase === "chargement") return <Attente quoi="des réglages" lignes={4} />;
  const { seuils, appareils, plan } = etat.donnees;
  const fait = (m: string) => async () => { await recharger(); dire(m); };

  return (
    <div className="st-col st-col--large qt-reglages">
      <Avertissement ton="warning" titre="Seuils à faire valider">{seuils.avertissement}{!seuils.connu && ` Votre pays (${seuils.pays}) n’a pas de seuils connus : ceux de la France sont proposés.`}</Avertissement>

      <section aria-label="Appareils">
        <div className="fd-section-header"><h2>Appareils</h2><button type="button" className="fd-btn fd-btn--small" onClick={() => setAppareil({ a: null })}><Ic i={Plus} />Ajouter un appareil</button></div>
        {appareils.length === 0 ? <Vide icone={Plus} pastel={5} titre="Aucun appareil">Ajoutez vos frigos, congélateurs et friteuses : Feedy vous rappellera chaque relevé aux heures choisies.</Vide> : (
          <div role="list">{appareils.map((a) => (
            <div className="fd-row" role="listitem" key={a.id}>
              <span className="fd-row-main">
                <span className="fd-row-title">{a.nom}{!a.actif && <span className="fd-tag"> Désactivé</span>}</span>
                <span className="fd-row-sub st-sub-souple">{NOMS[a.sorte]} · {a.sorte === "friteuse" ? `jusqu’à ${nombre(a.seuilMax)}${NBSP}% de composés polaires` : a.seuilMin === null ? `jusqu’à ${degres(a.seuilMax)}` : `de ${degres(a.seuilMin)} à ${degres(a.seuilMax)}`}</span>
                <span className="fd-row-sub st-sub-souple">{quand(a.heures, a.jours)}</span>
              </span>
              <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setAppareil({ a })} aria-label={`Modifier ${a.nom}`}><Ic i={Pencil} />Modifier</button>
            </div>
          ))}</div>
        )}
      </section>

      <section aria-label="Plan de nettoyage">
        <div className="fd-section-header"><h2>Plan de nettoyage</h2><button type="button" className="fd-btn fd-btn--small" onClick={() => setTache({ t: null })}><Ic i={Plus} />Ajouter une tâche</button></div>
        {plan.length === 0 ? <p className="fd-caption">Aucune tâche : ajoutez le plan de travail, le sol, la hotte…</p> : (
          <div role="list">{plan.map((t) => (
            <div className="fd-row" role="listitem" key={t.id}>
              <span className="fd-row-main">
                <span className="fd-row-title">{t.nom}{!t.actif && <span className="fd-tag"> Désactivée</span>}</span>
                <span className="fd-row-sub st-sub-souple">{t.zone ?? "Sans zone"} · {quand(t.heures, t.jours)}</span>
              </span>
              <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setTache({ t })} aria-label={`Modifier ${t.nom}`}><Ic i={Pencil} />Modifier</button>
            </div>
          ))}</div>
        )}
      </section>

      {appareil && <AppareilFenetre a={appareil.a} seuils={seuils} onFermer={() => setAppareil(null)} onFait={fait("L’appareil est enregistré.")} />}
      {tache && <TacheFenetre t={tache.t} onFermer={() => setTache(null)} onFait={fait("La tâche est enregistrée.")} />}
    </div>
  );
}

function AppareilFenetre({ a, seuils, onFermer, onFait }: { a: AppareilHyg | null; seuils: Seuils; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const defaut = (s: SorteAppareil) => (s === "friteuse" ? { min: "", max: String(seuils.friteuse.max) } : { min: String(seuils[s].min), max: String(seuils[s].max) });
  const [nom, setNom] = useState(a?.nom ?? "");
  const [sorte, setSorte] = useState<SorteAppareil>(a?.sorte ?? "frigo");
  const [min, setMin] = useState(a ? (a.seuilMin === null ? "" : String(a.seuilMin)) : defaut("frigo").min);
  const [max, setMax] = useState(a ? String(a.seuilMax) : defaut("frigo").max);
  const [heures, setHeures] = useState<string[]>(a?.heures ?? seuils.heuresDeReleve);
  const [jours, setJours] = useState<number[]>(a?.jours ?? []);
  const [actif, setActif] = useState(a?.actif ?? true);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const friteuse = sorte === "friteuse";

  const choisirSorte = (s: SorteAppareil) => { setSorte(s); setMin(defaut(s).min); setMax(defaut(s).max); setErreurs({}); };
  const valider = async () => {
    const e: Record<string, string> = {}, mn = friteuse ? null : lireNombre(min), mx = lireNombre(max);
    if (!nom.trim()) e.nom = "Donnez un nom à l’appareil : « Frigo bar », « Congélateur cuisine »…";
    if (mx === null || mx === "erreur") e.max = mx === null ? "Écrivez le seuil maximum." : ERREUR_NOMBRE;
    if (!friteuse && mn === "erreur") e.min = ERREUR_NOMBRE;
    if (typeof mn === "number" && typeof mx === "number" && mn > mx) e.min = "Le seuil minimum doit être plus bas que le maximum.";
    if (heures.length === 0) e.heures = "Ajoutez au moins une heure de relevé.";
    setErreurs(e);
    if (Object.keys(e).length) return;
    setOccupe(true); setRefus(null);
    try {
      const corps = { nom: nom.trim(), seuilMax: mx, heures, jours, ...(!friteuse && { seuilMin: typeof mn === "number" ? mn : null }) };
      if (a) await api("PATCH", `${base}/hygiene/appareils/${a.id}`, { ...corps, actif }); else await api("POST", `${base}/hygiene/appareils`, { ...corps, sorte });
      onFermer(); await onFait();
    } catch (er) { setRefus(messageDe(er)); setOccupe(false); }
  };
  return (
    <Fenetre titre={a ? `Modifier ${a.nom}` : "Ajouter un appareil"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer l’appareil</Bouton></>}>
      <Champ id="app-nom" libelle="Nom" valeur={nom} onChange={(v) => { setNom(v); setErreurs({}); }} erreur={erreurs.nom} autoComplete="off" autoFocus />
      {!a && (
        <Selection id="app-sorte" libelle="Sorte d’appareil" valeur={sorte} onChange={(v) => choisirSorte(v as SorteAppareil)}>
          <option value="frigo">Frigo</option><option value="congelateur">Congélateur</option><option value="friteuse">Friteuse</option>
        </Selection>
      )}
      <div className="qt-deux">
        {!friteuse && <Champ id="app-min" libelle="Seuil minimum, en °C" valeur={min} onChange={(v) => { setMin(v); setErreurs({}); }} erreur={erreurs.min} inputMode="decimal" autoComplete="off" />}
        <Champ id="app-max" libelle={friteuse ? "Composés polaires maximum, en %" : "Seuil maximum, en °C"} valeur={max} onChange={(v) => { setMax(v); setErreurs({}); }} erreur={erreurs.max} inputMode="decimal" autoComplete="off" />
      </div>
      <ChoixHeures valeur={heures} onChange={(v) => { setHeures(v); setErreurs({}); }} erreur={erreurs.heures} />
      <ChoixJours valeur={jours} onChange={setJours} />
      {a && <Interrupteur id="app-actif" libelle="Appareil actif" aide="Un appareil désactivé n’est plus rappelé ni relevé." coche={actif} onChange={setActif} />}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function TacheFenetre({ t, onFermer, onFait }: { t: TacheHyg | null; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState(t?.nom ?? "");
  const [zone, setZone] = useState(t?.zone ?? "");
  const [heures, setHeures] = useState<string[]>(t?.heures ?? ["22:00"]);
  const [jours, setJours] = useState<number[]>(t?.jours ?? []);
  const [actif, setActif] = useState(t?.actif ?? true);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const e: Record<string, string> = {};
    if (!nom.trim()) e.nom = "Donnez un nom à la tâche : « Plan de travail », « Sol de la cuisine »…";
    if (heures.length === 0) e.heures = "Ajoutez au moins une heure.";
    setErreurs(e);
    if (Object.keys(e).length) return;
    setOccupe(true); setRefus(null);
    try {
      const corps = { nom: nom.trim(), zone: zone.trim() || null, heures, jours };
      if (t) await api("PATCH", `${base}/hygiene/plan/${t.id}`, { ...corps, actif }); else await api("POST", `${base}/hygiene/plan`, corps);
      onFermer(); await onFait();
    } catch (er) { setRefus(messageDe(er)); setOccupe(false); }
  };
  return (
    <Fenetre titre={t ? `Modifier ${t.nom}` : "Ajouter une tâche"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer la tâche</Bouton></>}>
      <Champ id="tache-nom" libelle="Nom" valeur={nom} onChange={(v) => { setNom(v); setErreurs({}); }} erreur={erreurs.nom} autoComplete="off" autoFocus />
      <Champ id="tache-zone" libelle="Zone (facultatif)" valeur={zone} onChange={setZone} autoComplete="off" aide="« Cuisine », « Salle », « Plonge »…" />
      <ChoixHeures valeur={heures} onChange={(v) => { setHeures(v); setErreurs({}); }} erreur={erreurs.heures} />
      <ChoixJours valeur={jours} onChange={setJours} />
      {t && <Interrupteur id="tache-actif" libelle="Tâche active" aide="Une tâche désactivée n’est plus rappelée." coche={actif} onChange={setActif} />}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
