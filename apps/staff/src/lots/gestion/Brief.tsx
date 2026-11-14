/** Brief du jour (A40) : l'aperçu du matin et du soir, les briefs déjà envoyés, l'envoi à la demande et ses réglages. Chaque ligne mène à l'écran où agir. */
import { Banknote, ChartNoAxesColumn, Check, ChevronRight, DoorClosed, Ellipsis, Info, type LucideIcon, Newspaper, PackageX, Receipt, Send, Settings2, Target, Timer, TrendingUp, TriangleAlert, Utensils } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, enumerer, ErreurChamp, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { Attente, EchecGestion, ecrireHeure, ecrireInstant, ecrireJour, fuseauDe, majuscule } from "./commun";
import type { Brief as BriefVu, BriefEnvoye, LigneBrief, SorteBrief } from "./formes";

const ONGLETS: [string, string][] = [["matin", "Brief du matin"], ["soir", "Bilan du soir"], ["envoyes", "Déjà envoyés"]];
const RUBRIQUES: Record<string, { icone: LucideIcon; pastel: number }> = {
  fermeture: { icone: DoorClosed, pastel: 2 }, tables: { icone: Utensils, pastel: 2 }, reste: { icone: Receipt, pastel: 2 }, ruptures: { icone: PackageX, pastel: 2 }, incidents: { icone: TriangleAlert, pastel: 2 },
  repere: { icone: ChartNoAxesColumn, pastel: 5 }, chiffre: { icone: Banknote, pastel: 5 }, comparaison: { icone: TrendingUp, pastel: 5 }, objectif: { icone: Target, pastel: 5 }, attente: { icone: Timer, pastel: 5 },
  suite: { icone: Ellipsis, pastel: 8 }, rien: { icone: Check, pastel: 1 },
};

interface Reglage { matin: string | null; soir: string | null; destinataires: string[] }
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/, ADRESSE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Le réglage « brief », lu comme le fait le serveur : 8 h et 23 h par défaut, « false » coupe un envoi. */
function lireReglage(brut: unknown): Reglage {
  const x = (brut ?? {}) as Record<string, unknown>;
  const heure = (v: unknown, defaut: string) => (v === false || v === null ? null : typeof v === "string" && HEURE.test(v) ? v : defaut);
  return { matin: heure(x.matin, "08:00"), soir: heure(x.soir, "23:00"), destinataires: Array.isArray(x.destinataires) ? x.destinataires.filter((a): a is string => typeof a === "string") : [] };
}

/** Les lignes d'un brief : une icône, la phrase, et le lien vers l'écran où agir (règle A40-R2). */
function Lignes({ lignes }: { lignes: LigneBrief[] }) {
  return (
    <div role="list">
      {lignes.map((l, i) => {
        const r = RUBRIQUES[l.rubrique] ?? { icone: Info, pastel: 8 };
        return (
          <div role="listitem" key={i}>
            <Link className="fd-row gs-row" to={l.chemin}>
              <span className="fd-badge" data-pastel={r.pastel} aria-hidden="true"><Ic i={r.icone} /></span>
              <span className="fd-row-main gs-texte">{l.texte}</span>
              <Ic i={ChevronRight} />
            </Link>
          </div>
        );
      })}
    </div>
  );
}

export function Brief() {
  const { base, etablissement } = useEtablissement();
  const [params, setParams] = useSearchParams();
  const [reglages, setReglages] = useState(false);
  const [ouvert, setOuvert] = useState<BriefEnvoye | null>(null);
  // la liste des briefs envoyés porte aussi les états de la page : sans droit, app pas activée, panne
  const [etat, recharger] = useCharge(() => api<BriefEnvoye[]>("GET", `${base}/briefs`), [base]);

  const defaut = new Date().getHours() < 16 ? "matin" : "soir";
  const onglet = ONGLETS.some(([k]) => k === params.get("vue")) ? params.get("vue")! : defaut;
  if (etat.phase === "erreur") return <><Tete titre="Brief du jour" /><EchecGestion erreur={etat.erreur} recharger={recharger} quoi="le brief du jour" /></>;

  const r = lireReglage(etablissement.reglages.brief), fuseau = fuseauDe(etablissement);
  const envoi = [r.matin && `le matin à ${ecrireHeure(r.matin)}`, r.soir && `le soir à ${ecrireHeure(r.soir)}`].filter(Boolean).join(", ");
  const sous = envoi ? `Envoi automatique ${envoi}, ${r.destinataires.length ? `à ${enumerer(r.destinataires)}` : "aux gérants de l’établissement"}` : "Aucun envoi automatique";
  const envoyes = etat.phase === "pret" ? etat.donnees : [];

  return (
    <>
      <Tete titre="Brief du jour" sous={sous}>
        <button type="button" className="fd-btn fd-btn--small" onClick={() => setReglages(true)}><Ic i={Settings2} />Régler l’envoi</button>
      </Tete>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Brief du jour">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setParams({ vue: k }, { replace: true })}>{nom}</button>)}
      </div>

      {onglet !== "envoyes" ? <Apercu key={onglet} sorte={onglet as SorteBrief} envoyes={envoyes} onEnvoye={recharger} />
        : etat.phase === "chargement" ? <Attente quoi="des briefs envoyés" />
        : envoyes.length === 0 ? (
          <Vide icone={Newspaper} pastel={5} titre="Aucun brief envoyé pour le moment"
            actions={<button type="button" className="fd-btn fd-btn--inline" onClick={() => setParams({ vue: defaut }, { replace: true })}>Voir le brief du {defaut}</button>}>
            {envoi ? `Le prochain part tout seul, ${envoi}.` : "L’envoi automatique est coupé."} Vous pouvez aussi en envoyer un tout de suite depuis son aperçu.
          </Vide>
        ) : (
          <div className="st-bloc" role="list" aria-label="Briefs envoyés">
            {envoyes.map((b) => (
              <div role="listitem" key={b.id}>
                <button type="button" className="fd-row gs-row" onClick={() => setOuvert(b)}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{b.sujet}<span className="fd-tag">{b.automatique ? "Automatique" : "À la demande"}</span></span>
                    <span className="fd-row-sub st-sub-souple">{ecrireInstant(b.creeLe, fuseau)}, à {enumerer(b.destinataires)}</span>
                  </span>
                  <span className="st-lien">Relire</span>
                </button>
              </div>
            ))}
          </div>
        )}

      {ouvert && (
        <Fenetre titre={ouvert.sujet} onFermer={() => setOuvert(null)} onValider={() => setOuvert(null)} actions={<Bouton type="submit">Fermer</Bouton>}>
          <p>{ecrireInstant(ouvert.creeLe, fuseau)}, à {enumerer(ouvert.destinataires)}.</p>
          <Lignes lignes={ouvert.lignes} />
        </Fenetre>
      )}
      {reglages && <ReglerBrief depart={r} onFermer={() => setReglages(false)} />}
    </>
  );
}

/** Le brief tel qu'il serait écrit maintenant. Rien ne part tant qu'on ne le demande pas. */
function Apercu({ sorte, envoyes, onEnvoye }: { sorte: SorteBrief; envoyes: BriefEnvoye[]; onEnvoye: () => Promise<void> }) {
  const { base, etablissement } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<BriefVu>("GET", `${base}/brief?sorte=${sorte}`), [base, sorte]);
  const [occupe, setOccupe] = useState(false);

  if (etat.phase === "erreur") return <EchecGestion erreur={etat.erreur} recharger={recharger} quoi="le brief du jour" />;
  if (etat.phase === "chargement") return <Attente quoi="du brief" lignes={3} />;
  const b = etat.donnees, deja = envoyes.find((x) => x.jour === b.jour && x.sorte === sorte);
  const envoyer = async () => {
    setOccupe(true);
    try {
      const r = await api<BriefVu & { destinataires: string[] }>("POST", `${base}/brief/envoyer`, { sorte });
      dire(`${sorte === "matin" ? "Le brief du matin" : "Le bilan du soir"} est parti à ${enumerer(r.destinataires)}.`);
      await onEnvoye();
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  return (
    <div className="st-etroit">
      <div className="fd-section-header st-bloc"><h2>{b.sujet}</h2></div>
      <p className="fd-caption gs-serre">
        Aperçu : {sorte === "matin" ? `ce qui attend le restaurant ce ${ecrireJour(b.jour)}` : `le bilan de ce ${ecrireJour(b.jour)}`}, tel qu’il serait écrit maintenant. Chaque ligne mène à l’écran où agir.
      </p>
      <Lignes lignes={b.lignes} />
      <div className="st-line st-bloc">
        <Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => void envoyer()}>{!occupe && <Ic i={Send} />}Envoyer ce {sorte === "matin" ? "brief" : "bilan"} maintenant</Bouton>
      </div>
      <p className="fd-caption st-note">
        {deja ? `${majuscule(sorte === "matin" ? "le brief" : "le bilan")} d’aujourd’hui est déjà parti (${ecrireInstant(deja.creeLe, fuseauDe(etablissement)).toLowerCase()}). Un nouvel envoi le remplace dans la liste des briefs envoyés.`
          : "Il part par e-mail aux personnes réglées pour le recevoir, et se garde dans la liste des briefs envoyés."}
      </p>
    </div>
  );
}

/** Les réglages du brief (réglage « brief ») : l'heure du matin, l'heure du soir, à qui l'envoyer. */
function ReglerBrief({ depart, onFermer }: { depart: Reglage; onFermer: () => void }) {
  const { base } = useEtablissement();
  const { rafraichir } = useSession();
  const dire = useDire();
  const [matin, setMatin] = useState(depart.matin !== null), [heureMatin, setHeureMatin] = useState(depart.matin ?? "08:00");
  const [soir, setSoir] = useState(depart.soir !== null), [heureSoir, setHeureSoir] = useState(depart.soir ?? "23:00");
  const [adresses, setAdresses] = useState(depart.destinataires.join("\n"));
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [occupe, setOccupe] = useState(false);

  const valider = async () => {
    const liste = adresses.split(/[\n,;]+/).map((a) => a.trim().toLowerCase()).filter(Boolean), fausses = liste.filter((a) => !ADRESSE.test(a));
    const soucis: Record<string, string> = {};
    if (fausses.length) soucis.adresses = `${fausses.length > 1 ? "Ces adresses ne sont pas valides" : "Cette adresse n’est pas valide"} : ${fausses.join(", ")}. Corrigez-${fausses.length > 1 ? "les" : "la"}.`;
    if ((matin && !HEURE.test(heureMatin)) || (soir && !HEURE.test(heureSoir))) soucis.heures = "Indiquez une heure, par exemple 08:00.";
    if (Object.keys(soucis).length) { setErreurs(soucis); return; }
    setOccupe(true);
    try {
      await api("PATCH", base, { reglages: { brief: { matin: matin ? heureMatin : false, soir: soir ? heureSoir : false, destinataires: [...new Set(liste)] } } });
      await rafraichir();
      dire("Les réglages du brief sont enregistrés.");
      onFermer();
    } catch (e) { setErreurs({ general: messageDe(e) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Régler l’envoi du brief" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer les réglages</Bouton></>}>
      <div>
        <div className="fd-setting gs-setting">
          <label className="st-setting-texte" htmlFor="brief-matin"><b>Brief du matin</b><span className="fd-caption">Ce qui attend le restaurant.</span></label>
          <label className="fd-sr" htmlFor="brief-heure-matin">Heure d’envoi du brief du matin</label>
          <input className="fd-input fd-num gs-heure" id="brief-heure-matin" type="time" value={heureMatin} disabled={!matin} onChange={(e) => { setHeureMatin(e.target.value); setErreurs({}); }} />
          <input className="fd-switch" id="brief-matin" type="checkbox" role="switch" checked={matin} onChange={(e) => setMatin(e.target.checked)} />
        </div>
        <div className="fd-setting gs-setting">
          <label className="st-setting-texte" htmlFor="brief-soir"><b>Bilan du soir</b><span className="fd-caption">Le chiffre, les couverts, les incidents.</span></label>
          <label className="fd-sr" htmlFor="brief-heure-soir">Heure d’envoi du bilan du soir</label>
          <input className="fd-input fd-num gs-heure" id="brief-heure-soir" type="time" value={heureSoir} disabled={!soir} onChange={(e) => { setHeureSoir(e.target.value); setErreurs({}); }} />
          <input className="fd-switch" id="brief-soir" type="checkbox" role="switch" checked={soir} onChange={(e) => setSoir(e.target.checked)} />
        </div>
        <ErreurChamp id="brief-heures-e">{erreurs.heures}</ErreurChamp>
      </div>
      <div className="fd-field">
        <label htmlFor="brief-adresses">Destinataires</label>
        <textarea className="fd-input" id="brief-adresses" value={adresses} onChange={(e) => { setAdresses(e.target.value); setErreurs({}); }} aria-invalid={erreurs.adresses ? true : undefined} aria-describedby="brief-adresses-e brief-adresses-a" placeholder="gerant@exemple.fr" />
        <ErreurChamp id="brief-adresses-e">{erreurs.adresses}</ErreurChamp>
        <small id="brief-adresses-a">Une adresse e-mail par ligne. Laissez vide pour l’envoyer aux gérants de l’établissement.</small>
      </div>
      <ErreurChamp id="brief-e">{erreurs.general}</ErreurChamp>
    </Fenetre>
  );
}
