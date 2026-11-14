/** Hygiène : un refroidissement (du chaud au froid, dans le temps permis) et une remise en température. */
import { Minus } from "lucide-react";
import { useState } from "react";
import { api, type ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, ChampsHorsNorme, degres, depuisChampHeure, Echec, ERREUR_NOMBRE, estHorsNorme, lireNombre, pourChampHeure, Refus, SANS_HORS_NORME, saisieDe, type HorsNorme, pluriel } from "./commun";
import type { ReleveFait, Seuils } from "./formes";

export function HygieneAutres() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<Seuils>("GET", `${base}/hygiene/seuils`), [base]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les seuils d’hygiène" />;
  if (etat.phase === "chargement") return <Attente quoi="des seuils" lignes={2} />;
  if (!peut("hygiene.releves")) return <Vide icone={Minus} pastel={8} titre="Votre rôle ne permet pas de faire ces relevés">Demandez au gérant de vous donner le droit de faire les relevés d’hygiène.</Vide>;
  const s = etat.donnees;
  return (
    <div className="st-col st-col--large qt-autres">
      <Refroidissement s={s} />
      <Remise s={s} />
    </div>
  );
}

const durée = (min: number) => pluriel(min, "minute", "minutes");

/** Température tirée d'un champ : « erreur » si illisible, null si vide. */
function Temp({ id, libelle, valeur, onChange, erreur, aide }: { id: string; libelle: string; valeur: string; onChange: (v: string) => void; erreur?: string; aide?: string }) {
  const basculer = () => onChange(valeur.trim().startsWith("-") ? valeur.trim().slice(1) : `-${valeur.trim()}`);
  return (
    <div className="qt-saisie">
      <Champ id={id} libelle={libelle} valeur={valeur} onChange={onChange} erreur={erreur} aide={aide} inputMode="decimal" autoComplete="off" classe="qt-champ-gros" />
      <Bouton classe="fd-btn--secondary fd-btn--inline qt-signe" onClick={basculer} aria-label={`Passer en négatif ou en positif : ${libelle}`}><Ic i={Minus} />Négatif</Bouton>
    </div>
  );
}

function Heure({ id, libelle, valeur, onChange, erreur }: { id: string; libelle: string; valeur: string; onChange: (v: string) => void; erreur?: string }) {
  return <Champ id={id} libelle={libelle} type="datetime-local" valeur={valeur} onChange={onChange} erreur={erreur} classe="qt-champ-heure" />;
}

function Refroidissement({ s }: { s: Seuils }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const maintenant = () => new Date();
  const [produit, setProduit] = useState(""), [debut, setDebut] = useState(""), [fin, setFin] = useState("");
  const [debutLe, setDebutLe] = useState(() => pourChampHeure(new Date(maintenant().getTime() - 90 * 60000))), [finLe, setFinLe] = useState(() => pourChampHeure(maintenant()));
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [horsNorme, setHorsNorme] = useState<{ message: string } | null>(null);
  const [saisie, setSaisie] = useState<HorsNorme>(SANS_HORS_NORME);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const r = s.refroidissement;

  const valider = async () => {
    const e: Record<string, string> = {}, d = lireNombre(debut), f = lireNombre(fin), t0 = depuisChampHeure(debutLe), t1 = depuisChampHeure(finLe);
    if (!produit.trim()) e.produit = "Écrivez le produit refroidi.";
    if (d === null || d === "erreur") e.debut = d === null ? "Écrivez la température de départ." : ERREUR_NOMBRE;
    if (f === null || f === "erreur") e.fin = f === null ? "Écrivez la température d’arrivée." : ERREUR_NOMBRE;
    if (!t0) e.debutLe = "Indiquez l’heure de départ.";
    if (!t1) e.finLe = "Indiquez l’heure d’arrivée.";
    if (t0 && t1 && t1 < t0) e.finLe = "L’arrivée doit être après le départ.";
    setErreurs(e);
    if (Object.keys(e).length) return;
    setOccupe(true); setRefus(null);
    try {
      const res = await api<ReleveFait>("POST", `${base}/hygiene/refroidissements`, { produit: produit.trim(), tempDebut: d, debutLe: t0, tempFin: f, finLe: t1, ...saisieDe(saisie) });
      dire(res.conforme ? `${produit.trim()} : refroidissement conforme.` : `${produit.trim()} : refroidissement hors norme enregistré. ${res.message ?? ""}`.trim(), res.conforme ? undefined : { alerte: true });
      setProduit(""); setDebut(""); setFin(""); setHorsNorme(null); setSaisie(SANS_HORS_NORME);
      setDebutLe(pourChampHeure(new Date(Date.now() - 90 * 60000))); setFinLe(pourChampHeure(new Date()));
    } catch (er) { if (estHorsNorme(er)) setHorsNorme({ message: (er as ErreurApi).message }); else setRefus(messageDe(er)); } finally { setOccupe(false); }
  };
  return (
    <section aria-label="Refroidissement">
      <div className="fd-section-header"><h2>Refroidissement</h2></div>
      <p className="fd-caption">Un plat chaud passe de {degres(r.depart)} à {degres(r.arrivee)} en {durée(r.minutesMax)} au plus.</p>
      <form className="qt-form" onSubmit={(ev) => { ev.preventDefault(); void valider(); }} noValidate>
        <Champ id="rf-produit" libelle="Produit" valeur={produit} onChange={(v) => { setProduit(v); setErreurs({}); }} erreur={erreurs.produit} autoComplete="off" />
        <div className="qt-deux">
          <Temp id="rf-debut" libelle="Température de départ, en °C" valeur={debut} onChange={(v) => { setDebut(v); setErreurs({}); }} erreur={erreurs.debut} />
          <Heure id="rf-debut-le" libelle="Heure de départ" valeur={debutLe} onChange={(v) => { setDebutLe(v); setErreurs({}); }} erreur={erreurs.debutLe} />
          <Temp id="rf-fin" libelle="Température d’arrivée, en °C" valeur={fin} onChange={(v) => { setFin(v); setErreurs({}); }} erreur={erreurs.fin} />
          <Heure id="rf-fin-le" libelle="Heure d’arrivée" valeur={finLe} onChange={(v) => { setFinLe(v); setErreurs({}); }} erreur={erreurs.finLe} />
        </div>
        {horsNorme && <ChampsHorsNorme valeur={saisie} onChange={setSaisie} message={horsNorme.message} />}
        <Refus>{refus}</Refus>
        <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>Enregistrer le refroidissement</Bouton>
      </form>
    </section>
  );
}

function Remise({ s }: { s: Seuils }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [produit, setProduit] = useState(""), [temp, setTemp] = useState("");
  const [debutLe, setDebutLe] = useState(() => pourChampHeure(new Date(Date.now() - 30 * 60000))), [finLe, setFinLe] = useState(() => pourChampHeure(new Date()));
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [horsNorme, setHorsNorme] = useState<{ message: string } | null>(null);
  const [saisie, setSaisie] = useState<HorsNorme>(SANS_HORS_NORME);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const r = s.remiseEnTemperature;

  const valider = async () => {
    const e: Record<string, string> = {}, v = lireNombre(temp), t0 = depuisChampHeure(debutLe), t1 = depuisChampHeure(finLe);
    if (!produit.trim()) e.produit = "Écrivez le produit remis en température.";
    if (v === null || v === "erreur") e.temp = v === null ? "Écrivez la température atteinte." : ERREUR_NOMBRE;
    if (!t0) e.debutLe = "Indiquez l’heure de départ.";
    if (!t1) e.finLe = "Indiquez l’heure d’arrivée.";
    if (t0 && t1 && t1 < t0) e.finLe = "L’arrivée doit être après le départ.";
    setErreurs(e);
    if (Object.keys(e).length) return;
    setOccupe(true); setRefus(null);
    try {
      const res = await api<ReleveFait>("POST", `${base}/hygiene/remises-en-temperature`, { produit: produit.trim(), temp: v, debutLe: t0, finLe: t1, ...saisieDe(saisie) });
      dire(res.conforme ? `${produit.trim()} : remise en température conforme.` : `${produit.trim()} : remise en température hors norme enregistrée. ${res.message ?? ""}`.trim(), res.conforme ? undefined : { alerte: true });
      setProduit(""); setTemp(""); setHorsNorme(null); setSaisie(SANS_HORS_NORME);
      setDebutLe(pourChampHeure(new Date(Date.now() - 30 * 60000))); setFinLe(pourChampHeure(new Date()));
    } catch (er) { if (estHorsNorme(er)) setHorsNorme({ message: (er as ErreurApi).message }); else setRefus(messageDe(er)); } finally { setOccupe(false); }
  };
  return (
    <section aria-label="Remise en température">
      <div className="fd-section-header"><h2>Remise en température</h2></div>
      <p className="fd-caption">Un plat doit atteindre {degres(r.atteindre)} en {durée(r.minutesMax)} au plus.</p>
      <form className="qt-form" onSubmit={(ev) => { ev.preventDefault(); void valider(); }} noValidate>
        <Champ id="rt-produit" libelle="Produit" valeur={produit} onChange={(v) => { setProduit(v); setErreurs({}); }} erreur={erreurs.produit} autoComplete="off" />
        <div className="qt-deux">
          <Temp id="rt-temp" libelle="Température atteinte, en °C" valeur={temp} onChange={(v) => { setTemp(v); setErreurs({}); }} erreur={erreurs.temp} />
          <span />
          <Heure id="rt-debut-le" libelle="Heure de départ" valeur={debutLe} onChange={(v) => { setDebutLe(v); setErreurs({}); }} erreur={erreurs.debutLe} />
          <Heure id="rt-fin-le" libelle="Heure d’arrivée" valeur={finLe} onChange={(v) => { setFinLe(v); setErreurs({}); }} erreur={erreurs.finLe} />
        </div>
        {horsNorme && <ChampsHorsNorme valeur={saisie} onChange={setSaisie} message={horsNorme.message} />}
        <Refus>{refus}</Refus>
        <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>Enregistrer la remise en température</Bouton>
      </form>
    </section>
  );
}
