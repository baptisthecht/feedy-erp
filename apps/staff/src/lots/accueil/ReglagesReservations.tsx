/** Les réglages des réservations : horaires d'ouverture, créneaux, durées de repas, limites en ligne, garantie, rappel.
    Tout est gardé dans les réglages de l'établissement (« reglages.reservations », « reglages.horaires »). Un seul bouton « Enregistrer ». */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { CircleX, Info, Plus, X } from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router";
import { api, type Etablissement, messageDe } from "../../api";
import { Tete } from "../../ecrans/Tete";
import { Bouton, ErreurChamp, Ic, useDire } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { Case } from "./commun";
import type { ReglagesReservations as Reglages } from "./formes";

const JOURS: [number, string, string][] = [[1, "Lun", "Lundi"], [2, "Mar", "Mardi"], [3, "Mer", "Mercredi"], [4, "Jeu", "Jeudi"], [5, "Ven", "Vendredi"], [6, "Sam", "Samedi"], [7, "Dim", "Dimanche"]];
const PAS = [10, 15, 20, 30, 60];
type Horaires = Record<string, [string, string][]>;

interface Saisie {
  horaires: Horaires;
  pas: number; paliers: { jusqua: string; minutes: string }[]; auDela: string;
  delai: string; horizon: string; groupeMax: string; dernierAccueil: string; absences: string;
  garantie: boolean; sorte: "acompte" | "empreinte"; aPartirDe: string; montant: string; jours: number[]; annulation: string;
  rappel: boolean; heuresAvant: string; parEmail: boolean; parSms: boolean;
}

const objet = (x: unknown): Record<string, unknown> => (typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const nombre = (x: unknown, defaut: number) => (typeof x === "number" && Number.isInteger(x) ? x : defaut);
/** Ce qui est enregistré, avec les mêmes valeurs par défaut que l'API. */
function depuis(e: Etablissement): Saisie {
  const r = objet(e.reglages.reservations), g = objet(r.garantie), rappel = r.rappel === null ? null : objet(r.rappel);
  const lues = (Array.isArray(r.durees) ? r.durees : []).map(objet).filter((d) => typeof d.jusqua === "number" && typeof d.minutes === "number").map((d) => ({ jusqua: d.jusqua as number, minutes: d.minutes as number })).sort((a, b) => a.jusqua - b.jusqua);
  const durees = lues.length ? lues : [{ jusqua: 2, minutes: 90 }, { jusqua: 6, minutes: 120 }, { jusqua: 500, minutes: 150 }];
  const canaux = Array.isArray(rappel?.canaux) ? rappel.canaux : ["email"];
  const h = objet(e.reglages.horaires);
  return {
    horaires: Object.fromEntries(JOURS.map(([j]) => [String(j), Array.isArray(h[String(j)]) ? (h[String(j)] as [string, string][]).map(([de, a]) => [de, a] as [string, string]) : []])),
    pas: nombre(r.pas, 15), paliers: durees.slice(0, -1).map((d) => ({ jusqua: String(d.jusqua), minutes: String(d.minutes) })), auDela: String(durees[durees.length - 1]!.minutes),
    delai: String(nombre(r.delaiMinimum, 60)), horizon: String(nombre(r.horizonJours, 60)), groupeMax: String(nombre(r.groupeMaxEnLigne, 8)), dernierAccueil: String(nombre(r.dernierAccueil, 60)), absences: String(nombre(r.absencesSignalees, 2)),
    garantie: g.sorte === "acompte" || g.sorte === "empreinte", sorte: g.sorte === "empreinte" ? "empreinte" : "acompte", aPartirDe: String(nombre(g.aPartirDe, 6)),
    montant: ecrireMontant(nombre(g.montantParCouvert, 1000), "").trim(), jours: Array.isArray(g.jours) ? g.jours.filter((j): j is number => typeof j === "number") : [], annulation: String(nombre(g.annulationGratuiteHeures, 24)),
    rappel: rappel !== null, heuresAvant: String(nombre(rappel?.heuresAvant, 24)), parEmail: canaux.includes("email"), parSms: canaux.includes("sms"),
  };
}

/** Une ligne de réglage dont le contrôle est un nombre suivi de son unité. */
function Nombre({ id, titre, detail, unite, valeur, onChange, erreur }: { id: string; titre: string; detail?: string; unite: string; valeur: string; onChange: (v: string) => void; erreur?: string }) {
  return (
    <>
      <div className="fd-setting st-setting-choix">
        <label className="st-setting-texte" htmlFor={id}><b>{titre}</b>{detail && <span className="fd-caption">{detail}</span>}</label>
        <span className="st-line st-line--serre st-minutes">
          <input className="fd-input fd-num" id={id} inputMode="numeric" value={valeur} onChange={(e) => onChange(e.target.value)} aria-invalid={erreur ? true : undefined} aria-describedby={erreur ? `${id}-e` : undefined} autoComplete="off" />
          <span className="ac-unite">{unite}</span>
        </span>
      </div>
      <ErreurChamp id={`${id}-e`}>{erreur}</ErreurChamp>
    </>
  );
}
const Section = ({ titre, sous, children }: { titre: string; sous?: string; children: ReactNode }) => (
  <section><h2 className="fd-section-title">{titre}</h2>{sous && <p className="st-entree-sous ac-sous">{sous}</p>}<div className="ac-section">{children}</div></section>
);

export function ReglagesReservations() {
  const { rafraichir } = useSession();
  const { etablissement, base, peut } = useEtablissement();
  const dire = useDire();
  const [s, setS] = useState<Saisie>(() => depuis(etablissement));
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const peutModifier = peut("etablissements.modifier");
  useEffect(() => { setS(depuis(etablissement)); setErreurs({}); setRefus(null); }, [etablissement.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const regler = <K extends keyof Saisie>(cle: K, valeur: Saisie[K]) => setS((x) => ({ ...x, [cle]: valeur }));
  const champ = (cle: "delai" | "horizon" | "groupeMax" | "dernierAccueil" | "absences" | "aPartirDe" | "annulation" | "heuresAvant" | "auDela") => ({
    valeur: s[cle], erreur: erreurs[cle], onChange: (v: string) => { regler(cle, v); setErreurs(({ [cle]: _corrigee, ...reste }) => reste); },
  });
  const service = (jour: number, n: number, bout: 0 | 1, v: string) => regler("horaires", { ...s.horaires, [jour]: s.horaires[String(jour)]!.map((x, k) => (k === n ? (bout === 0 ? [v, x[1]] : [x[0], v]) as [string, string] : x)) });
  const ajouterService = (jour: number) => { const xs = s.horaires[String(jour)]!; regler("horaires", { ...s.horaires, [jour]: [...xs, xs.length ? ["19:00", "22:30"] : ["12:00", "14:30"]] }); };

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    const entier = (cle: string, texte: string, min: number, max: number, quoi: string) => {
      const n = Number(texte.trim());
      if (!/^\d+$/.test(texte.trim()) || n < min || n > max) { err[cle] = `Indiquez ${quoi} entre ${min} et ${max}.`; return min; }
      return n;
    };
    const durees = s.paliers.map((p, n) => ({ jusqua: entier(`jusqua-${n}`, p.jusqua, 1, 499, "un nombre de couverts"), minutes: entier(`minutes-${n}`, p.minutes, 15, 600, "une durée en minutes") }));
    durees.forEach((d, n) => { if (n > 0 && d.jusqua <= durees[n - 1]!.jusqua && !err[`jusqua-${n}`]) err[`jusqua-${n}`] = "Chaque ligne va plus loin que la précédente : indiquez un nombre de couverts plus grand."; });
    durees.push({ jusqua: 500, minutes: entier("auDela", s.auDela, 15, 600, "une durée en minutes") });
    let montant = 0;
    if (s.garantie) {
      try { montant = lireMontant(s.montant); if (montant < 1) throw new Error(); } catch { err.montant = "Écrivez le montant par couvert en chiffres, par exemple 10,00."; }
    }
    if (s.rappel && !s.parEmail && !s.parSms) err.canaux = "Choisissez au moins un moyen pour le rappel : e-mail ou SMS.";
    const reservations: Reglages = {
      pas: s.pas, durees,
      delaiMinimum: entier("delai", s.delai, 0, 10080, "un nombre de minutes"), horizonJours: entier("horizon", s.horizon, 1, 730, "un nombre de jours"),
      groupeMaxEnLigne: entier("groupeMax", s.groupeMax, 1, 500, "un nombre de personnes"), dernierAccueil: entier("dernierAccueil", s.dernierAccueil, 0, 600, "un nombre de minutes"),
      absencesSignalees: entier("absences", s.absences, 1, 50, "un nombre d’absences"),
      garantie: s.garantie ? { sorte: s.sorte, aPartirDe: entier("aPartirDe", s.aPartirDe, 1, 500, "un nombre de couverts"), montantParCouvert: montant, jours: s.jours.length && s.jours.length < 7 ? [...s.jours].sort() : null, annulationGratuiteHeures: entier("annulation", s.annulation, 0, 720, "un nombre d’heures") } : null,
      rappel: s.rappel ? { heuresAvant: entier("heuresAvant", s.heuresAvant, 1, 72, "un nombre d’heures"), canaux: [...(s.parEmail ? ["email" as const] : []), ...(s.parSms ? ["sms" as const] : [])] } : null,
    };
    for (const [j, , nomJour] of JOURS) if (s.horaires[String(j)]!.some(([de, a]) => !de || !a || de >= a)) err[`jour-${j}`] = `${nomJour} : un service doit finir après avoir commencé.`;
    setErreurs(err);
    if (Object.keys(err).length) { setRefus("Corrigez les champs signalés. Le reste de votre saisie est gardé."); window.scrollTo({ top: 0 }); return; }
    setRefus(null); setOccupe(true);
    try {
      const horaires = Object.fromEntries(Object.entries(s.horaires).map(([j, xs]) => [j, [...xs].sort((a, b) => a[0].localeCompare(b[0]))]));
      await api("PATCH", base, { reglages: { reservations, horaires } });
      await rafraichir();
      dire("Les réglages des réservations sont enregistrés.");
    } catch (e2) { setRefus(messageDe(e2)); window.scrollTo({ top: 0 }); } finally { setOccupe(false); }
  };

  return (
    <form onSubmit={enregistrer} noValidate>
      <Tete titre="Réglages des réservations" sous={<Link to="/reservations">Réservations</Link>}>
        <Bouton type="submit" classe="fd-btn--inline" occupe={occupe} disabled={!peutModifier}>Enregistrer</Bouton>
      </Tete>
      {refus && <div className="fd-banner fd-banner--alert st-banner" role="alert"><Ic i={CircleX} /><div className="fd-banner-main"><b>Les réglages ne sont pas enregistrés.</b><span>{refus}</span></div></div>}
      {!peutModifier && <div className="fd-banner st-banner"><Ic i={Info} /><div className="fd-banner-main"><b>Vous pouvez lire ces réglages, pas les modifier.</b><span>Pour en changer un, demandez-le au gérant.</span></div></div>}

      <fieldset className="st-col st-col--large st-groupe st-etroit ac-reglages" disabled={!peutModifier}>
        <Section titre="Horaires d’ouverture" sous="On ne réserve que pendant un service. Un jour sans service est fermé.">
          {JOURS.map(([j, , nomJour]) => {
            const services = s.horaires[String(j)]!;
            return (
              <div key={j}>
                <div className="fd-setting st-setting-choix" role="group" aria-label={nomJour}>
                  <span className="st-setting-texte"><b>{nomJour}</b>{services.length === 0 && <span className="fd-caption">Fermé</span>}</span>
                  <span className="st-line ac-services">
                    {services.map(([de, a], n) => (
                      <span className="st-line st-line--serre ac-service" key={n}>
                        <input className="fd-input fd-num ac-heure" type="time" aria-label={`${nomJour}, service ${n + 1}, début`} value={de} onChange={(e) => service(j, n, 0, e.target.value)} />
                        <span>à</span>
                        <input className="fd-input fd-num ac-heure" type="time" aria-label={`${nomJour}, service ${n + 1}, fin`} value={a} onChange={(e) => service(j, n, 1, e.target.value)} />
                        <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer le service ${n + 1} du ${nomJour.toLowerCase()}`} onClick={() => regler("horaires", { ...s.horaires, [j]: services.filter((_, k) => k !== n) })}><Ic i={X} /></button>
                      </span>
                    ))}
                    {services.length < 3 && <button type="button" className="fd-btn fd-btn--small" onClick={() => ajouterService(j)}><Ic i={Plus} />{services.length ? "Service" : "Ouvrir ce jour"}</button>}
                  </span>
                </div>
                <ErreurChamp id={`ac-jour-${j}-e`}>{erreurs[`jour-${j}`]}</ErreurChamp>
              </div>
            );
          })}
        </Section>

        <Section titre="Créneaux et durée d’un repas" sous="Une heure n’est proposée que s’il reste une table de la bonne taille pendant tout le repas.">
          <div className="fd-setting st-setting-choix">
            <span className="st-setting-texte"><b>Un créneau toutes les</b><span className="fd-caption">L’écart entre deux heures proposées</span></span>
            <div className="fd-pills" role="group" aria-label="Écart entre deux créneaux">
              {[...new Set([...PAS, s.pas])].sort((a, b) => a - b).map((p) => <button type="button" className="fd-pill st-cible" key={p} aria-pressed={s.pas === p} onClick={() => regler("pas", p)}>{p} min</button>)}
            </div>
          </div>
          {s.paliers.map((p, n) => (
            <div key={n}>
              <div className="fd-setting st-setting-choix" role="group" aria-label={`Durée, ligne ${n + 1}`}>
                <span className="st-line st-line--serre st-minutes">
                  <span>Jusqu’à</span>
                  <input className="fd-input fd-num" inputMode="numeric" aria-label="Nombre de couverts" value={p.jusqua} aria-invalid={erreurs[`jusqua-${n}`] ? true : undefined} onChange={(e) => regler("paliers", s.paliers.map((x, k) => (k === n ? { ...x, jusqua: e.target.value } : x)))} />
                  <span>couverts</span>
                </span>
                <span className="st-line st-line--serre st-minutes">
                  <input className="fd-input fd-num" inputMode="numeric" aria-label="Durée du repas en minutes" value={p.minutes} aria-invalid={erreurs[`minutes-${n}`] ? true : undefined} onChange={(e) => regler("paliers", s.paliers.map((x, k) => (k === n ? { ...x, minutes: e.target.value } : x)))} />
                  <span className="ac-unite">minutes</span>
                  <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer la ligne ${n + 1}`} onClick={() => regler("paliers", s.paliers.filter((_, k) => k !== n))}><Ic i={X} /></button>
                </span>
              </div>
              <ErreurChamp id={`ac-palier-${n}-e`}>{erreurs[`jusqua-${n}`] ?? erreurs[`minutes-${n}`]}</ErreurChamp>
            </div>
          ))}
          <Nombre id="ac-audela" titre={s.paliers.length ? "Au-delà" : "Durée d’un repas"} detail={s.paliers.length ? "Pour les groupes plus grands" : "Pour tous les groupes"} unite="minutes" {...champ("auDela")} />
          {s.paliers.length < 6 && <button type="button" className="fd-btn fd-btn--small st-debut ac-ajout" onClick={() => regler("paliers", [...s.paliers, { jusqua: String(Number(s.paliers[s.paliers.length - 1]?.jusqua ?? 0) + 2 || 2), minutes: s.auDela }])}><Ic i={Plus} />Ajouter une durée selon les couverts</button>}
          <Nombre id="ac-dernier" titre="Dernier accueil" detail="Avant la fin du service, on ne réserve plus" unite="minutes" {...champ("dernierAccueil")} />
        </Section>

        <Section titre="Réservation en ligne" sous="Ces limites ne valent que pour vos clients. L’équipe peut toujours réserver à la main.">
          <Nombre id="ac-delai" titre="Délai minimum" detail="On ne réserve pas en ligne à moins de" unite="minutes" {...champ("delai")} />
          <Nombre id="ac-horizon" titre="À l’avance" detail="On réserve en ligne jusqu’à" unite="jours" {...champ("horizon")} />
          <Nombre id="ac-groupe" titre="Groupe maximum en ligne" detail="Au-delà, le client est invité à appeler" unite="personnes" {...champ("groupeMax")} />
        </Section>

        <Section titre="Absences">
          <Nombre id="ac-absences" titre="Signaler un client" detail="À partir de combien d’absences il est signalé à l’équipe" unite="absences" {...champ("absences")} />
          <label className="fd-setting">
            <span className="st-setting-texte"><b>Demander une garantie en ligne</b><span className="fd-caption">Un acompte ou une empreinte de carte, avec sa politique d’annulation affichée avant de réserver</span></span>
            <input className="fd-switch" type="checkbox" role="switch" checked={s.garantie} onChange={(e) => regler("garantie", e.target.checked)} />
          </label>
          {s.garantie && <>
            <div className="fd-setting st-setting-choix">
              <span className="st-setting-texte"><b>Sorte de garantie</b><span className="fd-caption">{s.sorte === "acompte" ? "L’acompte est payé à la réservation et déduit de l’addition." : "Rien n’est prélevé si le client vient ou annule à temps."}</span></span>
              <div className="fd-pills" role="group" aria-label="Sorte de garantie">
                <button type="button" className="fd-pill st-cible" aria-pressed={s.sorte === "acompte"} onClick={() => regler("sorte", "acompte")}>Acompte</button>
                <button type="button" className="fd-pill st-cible" aria-pressed={s.sorte === "empreinte"} onClick={() => regler("sorte", "empreinte")}>Empreinte de carte</button>
              </div>
            </div>
            <Nombre id="ac-apartir" titre="À partir de" detail="Les groupes plus petits réservent sans garantie" unite="couverts" {...champ("aPartirDe")} />
            <Nombre id="ac-montant" titre="Montant par couvert" unite="€" valeur={s.montant} erreur={erreurs.montant} onChange={(v) => { regler("montant", v); setErreurs(({ montant: _corrigee, ...reste }) => reste); }} />
            <div className="fd-setting st-setting-choix">
              <span className="st-setting-texte"><b>Quels jours</b><span className="fd-caption">{s.jours.length === 0 || s.jours.length === 7 ? "Tous les jours" : "Seulement les jours choisis"}</span></span>
              <div className="fd-pills st-jours" role="group" aria-label="Jours avec garantie">
                {JOURS.map(([j, court, long]) => <button type="button" className="fd-pill st-cible" key={j} aria-label={long} aria-pressed={s.jours.includes(j)} onClick={() => regler("jours", s.jours.includes(j) ? s.jours.filter((x) => x !== j) : [...s.jours, j])}>{court}</button>)}
              </div>
            </div>
            <Nombre id="ac-annulation" titre="Annulation gratuite" detail="Jusqu’à combien d’heures avant la réservation" unite="heures" {...champ("annulation")} />
          </>}
        </Section>

        <Section titre="Rappel" sous="Le rappel ne part qu’aux clients qui ont donné leur accord pour ce moyen.">
          <label className="fd-setting">
            <span className="st-setting-texte"><b>Envoyer un rappel avant la réservation</b></span>
            <input className="fd-switch" type="checkbox" role="switch" checked={s.rappel} onChange={(e) => regler("rappel", e.target.checked)} />
          </label>
          {s.rappel && <>
            <Nombre id="ac-heures-avant" titre="Combien de temps avant" unite="heures" {...champ("heuresAvant")} />
            <fieldset className="st-groupe ac-canaux">
              <legend className="fd-label">Par quel moyen</legend>
              <Case coche={s.parEmail} onChange={(v) => { regler("parEmail", v); setErreurs(({ canaux: _corrigee, ...reste }) => reste); }}>E-mail</Case>
              <Case coche={s.parSms} onChange={(v) => { regler("parSms", v); setErreurs(({ canaux: _corrigee, ...reste }) => reste); }}>SMS</Case>
              <ErreurChamp id="ac-canaux-e">{erreurs.canaux}</ErreurChamp>
            </fieldset>
          </>}
        </Section>
      </fieldset>
    </form>
  );
}
