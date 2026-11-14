/** Les réglages de la commande en ligne : ce que le restaurant propose, ses délais, ses créneaux, son minimum, ses zones de livraison,
    et les horaires d'ouverture dont dépendent les créneaux. Un seul bouton « Enregistrer » pour les réglages ; les horaires s'enregistrent jour par jour. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { CircleX, Info, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router";
import { api, messageDe } from "../../api";
import { Tete } from "../../ecrans/Tete";
import { Bouton, Champ, ErreurChamp, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { EchecVente } from "./commun";
import type { EnLigneVue, Horaires, ReglagesEnLigne, Zone } from "./formes";

interface Saisie {
  retrait: boolean; livraison: boolean; acceptation: "auto" | "manuelle";
  delaiPreparation: string; delaiLivraison: string; pasCreneau: string; parCreneau: string; joursAvance: string; minimum: string; zones: Zone[];
}
type Nombre = "delaiPreparation" | "delaiLivraison" | "pasCreneau" | "parCreneau" | "joursAvance" | "minimum";
type Erreurs = Partial<Record<Nombre, string>>;
const montant = (c: number) => ecrireMontant(c, "").trim();
const depuis = (r: ReglagesEnLigne): Saisie => ({
  retrait: r.retrait, livraison: r.livraison, acceptation: r.acceptation, delaiPreparation: String(r.delaiPreparation), delaiLivraison: String(r.delaiLivraison), pasCreneau: String(r.pasCreneau),
  parCreneau: r.parCreneau === null ? "" : String(r.parCreneau), joursAvance: String(r.joursAvance), minimum: montant(r.minimum), zones: r.zones,
});
const entier = (s: string) => /^\d{1,4}$/.test(s.trim()) ? Number(s.trim()) : null;
const lire = (s: string): number | null => { try { const c = lireMontant(s); return c >= 0 ? c : null; } catch { return null; } };
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const ecrireHeure = (h: string) => `${Number(h.slice(0, 2))} h ${h.slice(3, 5)}`;

export function EnLigneReglages() {
  const { etablissement, base, peut } = useEtablissement();
  const { rafraichir } = useSession();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<EnLigneVue>("GET", `${base}/commande-en-ligne`), [base]);
  const [s, setS] = useState<Saisie | null>(null);
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [zone, setZone] = useState<{ rang: number | null } | null>(null);
  const [jour, setJour] = useState<number | null>(null);
  const peutRegler = peut("commande-en-ligne.regler"), peutHoraires = peut("etablissements.modifier");
  const recus = etat.phase === "pret" ? etat.donnees.reglages : null;
  // la saisie part des réglages enregistrés ; elle n'est pas effacée quand la page se relit sans qu'ils aient changé (après les horaires)
  const empreinte = recus ? JSON.stringify(recus) : null;
  useEffect(() => { if (recus) { setS(depuis(recus)); setErreurs({}); setRefus(null); } }, [empreinte]); // eslint-disable-line react-hooks/exhaustive-deps

  const retour = <Link to="/commandes-en-ligne">Commandes en ligne</Link>;
  if (etat.phase === "erreur") return <><Tete titre="Réglages de la commande en ligne" sous={retour} /><EchecVente erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase !== "pret" || !s) return (
    <>
      <Tete titre="Réglages de la commande en ligne" sous={retour} />
      <div className="st-col st-bloc" role="status" aria-label="Chargement des réglages">{[0, 1, 2, 3].map((n) => <span className="fd-skeleton st-h-ligne" key={n} aria-hidden="true" />)}</div>
    </>
  );
  const v = etat.donnees;
  const horaires = (etablissement.reglages.horaires ?? {}) as Horaires;
  const regler = <K extends keyof Saisie>(cle: K, valeur: Saisie[K]) => {
    setS((x) => x && ({ ...x, [cle]: valeur }));
    if (cle in erreurs) setErreurs(({ [cle as Nombre]: _corrigee, ...reste }) => reste);
  };

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    const err: Erreurs = {};
    const nombres = { delaiPreparation: entier(s.delaiPreparation), delaiLivraison: entier(s.delaiLivraison), pasCreneau: entier(s.pasCreneau), joursAvance: entier(s.joursAvance) };
    if (nombres.delaiPreparation === null) err.delaiPreparation = "Indiquez un nombre de minutes, par exemple 20.";
    if (nombres.delaiLivraison === null) err.delaiLivraison = "Indiquez un nombre de minutes, par exemple 15.";
    if (nombres.pasCreneau === null) err.pasCreneau = "Indiquez un nombre de minutes entre 5 et 120, par exemple 15.";
    if (nombres.joursAvance === null) err.joursAvance = "Indiquez un nombre de jours entre 0 et 14. Avec 0, on ne commande que pour le jour même.";
    const parCreneau = s.parCreneau.trim() ? entier(s.parCreneau) : null;
    if (s.parCreneau.trim() && !parCreneau) err.parCreneau = "Indiquez un nombre de commandes, ou laissez vide pour ne pas limiter.";
    const minimum = s.minimum.trim() ? lire(s.minimum) : 0;
    if (minimum === null) err.minimum = "Indiquez un montant, par exemple 15,00.";
    setErreurs(err);
    const premiere = (Object.keys(err) as Nombre[])[0];
    if (premiere) { setRefus("Corrigez les champs signalés. Le reste de votre saisie est gardé."); document.getElementById(`vt-${premiere}`)?.focus(); return; }
    setRefus(null); setOccupe(true);
    try {
      await api("PUT", `${base}/commande-en-ligne/reglages`, { retrait: s.retrait, livraison: s.livraison, acceptation: s.acceptation, ...nombres, parCreneau, minimum, zones: s.zones });
      await recharger();
      dire("Les réglages de la commande en ligne sont enregistrés.");
    } catch (e2) { setRefus(messageDe(e2)); } finally { setOccupe(false); }
  };

  const nombre = (cle: Nombre, libelle: string, aide: string, unite: string) => (
    <>
      <div className="fd-setting st-setting-choix">
        <label className="st-setting-texte" htmlFor={`vt-${cle}`}><b>{libelle}</b><span className="fd-caption">{aide}</span></label>
        <span className="st-line st-line--serre st-minutes">
          <input className="fd-input fd-num" id={`vt-${cle}`} inputMode={cle === "minimum" ? "decimal" : "numeric"} value={s[cle]} onChange={(e) => regler(cle, e.target.value)}
            aria-invalid={erreurs[cle] ? true : undefined} aria-describedby={`vt-${cle}-e`} autoComplete="off" />
          <span>{unite}</span>
        </span>
      </div>
      <ErreurChamp id={`vt-${cle}-e`}>{erreurs[cle]}</ErreurChamp>
    </>
  );
  const enregistrerJour = async (services: [string, string][], partout: boolean) => {
    const suite: Horaires = { ...horaires };
    for (const j of partout ? [1, 2, 3, 4, 5, 6, 7] : [jour!]) { if (services.length) suite[String(j)] = services; else delete suite[String(j)]; }
    await api("PATCH", base, { reglages: { horaires: suite } });
    await Promise.all([rafraichir(), recharger()]);
    dire(partout ? "Les horaires sont enregistrés pour tous les jours." : `Les horaires du ${JOURS[jour! - 1]!.toLowerCase()} sont enregistrés.`);
  };

  return (
    <>
      <form onSubmit={enregistrer} noValidate>
        <Tete titre="Réglages de la commande en ligne" sous={retour}>
          <Bouton type="submit" classe="fd-btn--inline" occupe={occupe} disabled={!peutRegler}>Enregistrer</Bouton>
        </Tete>
        {refus && <div className="fd-banner fd-banner--alert st-banner" role="alert"><Ic i={CircleX} /><div className="fd-banner-main"><b>Les réglages ne sont pas enregistrés.</b><span>{refus}</span></div></div>}
        {!peutRegler && <div className="fd-banner st-banner"><Ic i={Info} /><div className="fd-banner-main"><b>Vous pouvez lire ces réglages, pas les modifier.</b><span>Pour en changer un, demandez-le au gérant.</span></div></div>}

        <div className="st-cols st-cols--deux">
          <fieldset className="st-col st-col--large st-groupe" disabled={!peutRegler}>
            <div>
              <h2 className="fd-section-title st-bloc-titre">Ce que vous proposez</h2>
              <label className="fd-setting">
                <span className="st-setting-texte"><b>Retrait sur place</b><span className="fd-caption">Le client vient chercher sa commande</span></span>
                <input className="fd-switch" type="checkbox" role="switch" checked={s.retrait} onChange={(e) => regler("retrait", e.target.checked)} />
              </label>
              <label className="fd-setting">
                <span className="st-setting-texte"><b>Livraison</b><span className="fd-caption">Dans les zones que vous indiquez plus bas</span></span>
                <input className="fd-switch" type="checkbox" role="switch" checked={s.livraison} onChange={(e) => regler("livraison", e.target.checked)} />
              </label>
              <div className="fd-setting st-setting-choix">
                <span className="st-setting-texte"><b>Acceptation des commandes</b>
                  <span className="fd-caption">{s.acceptation === "auto" ? "Une commande payée part en cuisine sans attendre personne." : "Chaque commande attend que quelqu’un l’accepte ou la refuse."}</span></span>
                <div className="fd-pills" role="group" aria-label="Acceptation des commandes">
                  <button type="button" className="fd-pill st-cible" aria-pressed={s.acceptation === "auto"} onClick={() => regler("acceptation", "auto")}>D’office</button>
                  <button type="button" className="fd-pill st-cible" aria-pressed={s.acceptation === "manuelle"} onClick={() => regler("acceptation", "manuelle")}>Une par une</button>
                </div>
              </div>
            </div>

            <div>
              <h2 className="fd-section-title st-bloc-titre">Délais et créneaux</h2>
              {nombre("delaiPreparation", "Délai de préparation", "Entre la commande et le moment où elle est prête", "minutes")}
              {nombre("delaiLivraison", "Délai de livraison", "Le trajet, ajouté pour une livraison", "minutes")}
              {nombre("pasCreneau", "Durée d’un créneau", "L’écart entre deux heures proposées au client", "minutes")}
              {nombre("parCreneau", "Commandes par créneau", "Pour ne pas noyer la cuisine. Vide : pas de limite", "au plus")}
              {nombre("joursAvance", "Commander à l’avance", "0 : pour le jour même seulement", "jours")}
              {nombre("minimum", "Minimum de commande", "Hors frais de livraison. Vide : pas de minimum", "€")}
            </div>

            <div>
              <div className="fd-section-header st-bloc-titre"><h2>Zones de livraison</h2></div>
              {s.zones.length === 0
                ? <p className="fd-caption st-note">{s.livraison ? "Aucune zone pour le moment. Ajoutez-en une : sans zone, la livraison ne peut pas être commandée." : "Aucune zone. Elles ne servent que si vous proposez la livraison."}</p>
                : <div role="list">{s.zones.map((z, n) => (
                    <div className="fd-row vt-zone" role="listitem" key={`${z.nom}-${n}`}>
                      <span className="fd-row-main">
                        <span className="fd-row-title st-libre">{z.nom}</span>
                        <span className="fd-row-sub st-sub-souple">{z.codesPostaux.join(", ")}. Frais de {ecrireMontant(z.frais)}{z.minimum !== undefined ? `, minimum de ${ecrireMontant(z.minimum)}` : ""}.</span>
                      </span>
                      <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Modifier la zone ${z.nom}`} data-tip="Modifier" onClick={() => setZone({ rang: n })}><Ic i={Pencil} /></button>
                      <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer la zone ${z.nom}`} data-tip="Retirer" onClick={() => regler("zones", s.zones.filter((_, k) => k !== n))}><Ic i={Trash2} /></button>
                    </div>
                  ))}</div>}
              <button type="button" className="fd-btn fd-btn--small vt-ajout" onClick={() => setZone({ rang: null })}><Ic i={Plus} />Ajouter une zone</button>
              {v.manque.includes("zones") && <p className="fd-error vt-ajout" role="status"><Ic i={TriangleAlert} />La livraison est proposée mais aucune zone n’est enregistrée.</p>}
            </div>
          </fieldset>

          <section aria-labelledby="vt-horaires-titre">
            <h2 className="fd-section-title" id="vt-horaires-titre">Horaires d’ouverture</h2>
            <p className="fd-caption st-note">Les créneaux proposés à vos clients suivent ces horaires. Ce sont ceux de l’établissement : ils servent aussi ailleurs dans Feedy.</p>
            {v.manque.includes("horaires") && (
              <div className="fd-banner fd-banner--warning st-bandeau"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Aucun horaire n’est saisi.</b><span>Vos clients ne peuvent pas commander tant qu’aucun jour n’est ouvert.</span></div></div>
            )}
            <div role="list" className="st-bloc">
              {JOURS.map((nom, n) => {
                const services = horaires[String(n + 1)] ?? [];
                return (
                  <div className="fd-row" role="listitem" key={nom}>
                    <span className="fd-row-main">
                      <span className="fd-row-title">{nom}</span>
                      <span className="fd-row-sub st-sub-souple">{services.length ? services.map(([de, a]) => `${ecrireHeure(de)} à ${ecrireHeure(a)}`).join(", puis ") : "Fermé"}</span>
                    </span>
                    {peutHoraires && <button type="button" className="fd-btn fd-btn--small" aria-label={`Modifier les horaires du ${nom.toLowerCase()}`} onClick={() => setJour(n + 1)}>Modifier</button>}
                  </div>
                );
              })}
            </div>
            {!peutHoraires && <p className="fd-caption st-note">Votre rôle ne permet pas de changer les horaires. Demandez-le au gérant.</p>}
          </section>
        </div>
      </form>

      {zone && <FenetreZone depart={zone.rang === null ? null : s.zones[zone.rang] ?? null} autres={s.zones.filter((_, k) => k !== zone.rang)} onFermer={() => setZone(null)}
        onValider={(z) => { regler("zones", zone.rang === null ? [...s.zones, z] : s.zones.map((x, k) => k === zone.rang ? z : x)); setZone(null); }} />}
      {jour !== null && <FenetreJour nom={JOURS[jour - 1]!} depart={horaires[String(jour)] ?? []} onFermer={() => setJour(null)} enregistrer={enregistrerJour} />}
    </>
  );
}

/** Une zone de livraison : son nom, ses codes postaux, ses frais, et un minimum de commande si elle en a un à elle. */
function FenetreZone({ depart, autres, onFermer, onValider }: { depart: Zone | null; autres: Zone[]; onFermer: () => void; onValider: (z: Zone) => void }) {
  const [nom, setNom] = useState(depart?.nom ?? "");
  const [codes, setCodes] = useState(depart?.codesPostaux.join(", ") ?? "");
  const [frais, setFrais] = useState(depart ? montant(depart.frais) : "");
  const [minimum, setMinimum] = useState(depart?.minimum !== undefined ? montant(depart.minimum) : "");
  const [err, setErr] = useState<{ nom?: string; codes?: string; frais?: string; minimum?: string }>({});
  const valider = () => {
    const liste = [...new Set(codes.split(/[\s,;]+/).map((c) => c.trim().toUpperCase()).filter(Boolean))];
    const f = frais.trim() ? lire(frais) : 0, m = minimum.trim() ? lire(minimum) : undefined;
    const pris = liste.find((c) => autres.some((z) => z.codesPostaux.includes(c)));
    const e: typeof err = {};
    if (!nom.trim()) e.nom = "Donnez un nom à la zone, par exemple « Centre-ville ».";
    if (!liste.length) e.codes = "Indiquez au moins un code postal.";
    else if (liste.some((c) => !/^[0-9A-Z-]{2,10}$/.test(c))) e.codes = "Un des codes postaux n’est pas valide. Séparez-les par une virgule.";
    else if (pris) e.codes = `Le code postal ${pris} est déjà dans une autre zone. Gardez-le dans une seule.`;
    if (f === null) e.frais = "Indiquez un montant, par exemple 2,50.";
    if (m === null) e.minimum = "Indiquez un montant, ou laissez vide.";
    setErr(e);
    if (Object.keys(e).length) return;
    onValider({ nom: nom.trim(), codesPostaux: liste, frais: f!, ...(m !== undefined && m !== null && { minimum: m }) });
  };
  return (
    <Fenetre titre={depart ? "Modifier la zone" : "Ajouter une zone de livraison"} onFermer={onFermer} onValider={valider}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit">{depart ? "Garder ces changements" : "Ajouter la zone"}</Bouton></>}>
      <Champ id="vt-zone-nom" libelle="Nom de la zone" valeur={nom} onChange={setNom} erreur={err.nom} placeholder="Centre-ville" autoComplete="off" autoFocus />
      <Champ id="vt-zone-codes" libelle="Codes postaux livrés" valeur={codes} onChange={setCodes} erreur={err.codes} aide="Séparés par une virgule." placeholder="1000, 1050" autoComplete="off" />
      <div className="fd-form vt-duo">
        <Champ id="vt-zone-frais" libelle="Frais de livraison, en €" valeur={frais} onChange={setFrais} erreur={err.frais} inputMode="decimal" placeholder="2,50" autoComplete="off" />
        <Champ id="vt-zone-minimum" libelle="Minimum de commande, en €" valeur={minimum} onChange={setMinimum} erreur={err.minimum} aide="Vide : celui du restaurant." inputMode="decimal" autoComplete="off" />
      </div>
      <p>La zone sera enregistrée avec les autres réglages, par le bouton « Enregistrer ».</p>
    </Fenetre>
  );
}

/** Les horaires d'un jour : un ou deux services. Tout vide : le jour est fermé. */
function FenetreJour({ nom, depart, onFermer, enregistrer }: { nom: string; depart: [string, string][]; onFermer: () => void; enregistrer: (services: [string, string][], partout: boolean) => Promise<void> }) {
  const [h, setH] = useState<[string, string, string, string]>([depart[0]?.[0] ?? "", depart[0]?.[1] ?? "", depart[1]?.[0] ?? "", depart[1]?.[1] ?? ""]);
  const [partout, setPartout] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const changer = (n: number, valeur: string) => { setH((x) => x.map((y, k) => k === n ? valeur : y) as typeof x); setRefus(null); };
  const valider = async () => {
    const services: [string, string][] = [];
    for (const [de, a] of [[h[0], h[1]], [h[2], h[3]]] as const) {
      if (!de && !a) continue;
      if (!de || !a) { setRefus("Un service a une heure de début et une heure de fin. Complétez-le, ou videz les deux."); return; }
      if (de >= a) { setRefus("Un service doit finir après avoir commencé. Un service qui passe minuit s’arrête à 23:59."); return; }
      services.push([de, a]);
    }
    services.sort((x, y) => x[0].localeCompare(y[0]));
    if (services.length === 2 && services[1]![0] < services[0]![1]) { setRefus("Les deux services se chevauchent. Faites commencer le second après la fin du premier."); return; }
    setOccupe(true);
    try { await enregistrer(services, partout); onFermer(); } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  const champ = (n: number, libelle: string) => (
    <div className="fd-field"><label htmlFor={`vt-h-${n}`}>{libelle}</label><input className="fd-input fd-num" id={`vt-h-${n}`} type="time" value={h[n]} onChange={(e) => changer(n, e.target.value)} /></div>
  );
  return (
    <Fenetre titre={`Horaires du ${nom.toLowerCase()}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer les horaires</Bouton></>}>
      <p>Laissez tout vide si le restaurant est fermé ce jour-là. Le second service est facultatif.</p>
      <fieldset className="st-groupe"><legend className="fd-label st-bloc-titre">Premier service</legend><div className="fd-form vt-duo">{champ(0, "Ouverture")}{champ(1, "Fermeture")}</div></fieldset>
      <fieldset className="st-groupe"><legend className="fd-label st-bloc-titre">Second service</legend><div className="fd-form vt-duo">{champ(2, "Ouverture")}{champ(3, "Fermeture")}</div></fieldset>
      <label className="st-case"><input className="fd-tick" type="checkbox" checked={partout} onChange={(e) => setPartout(e.target.checked)} />Appliquer ces horaires à tous les jours</label>
      {refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}
    </Fenetre>
  );
}
