/** Analyse de la carte (A42) : chaque plat dans un des quatre groupes, avec la raison et la suggestion. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { Check, CircleMinus, Lightbulb, List, type LucideIcon, Megaphone, PencilRuler, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, ChoixPeriode, EchecGestion, ecrirePeriode, Exporter, pluriel, pourcent, usePeriode } from "./commun";
import type { AnalyseVue, EffetPrix, Groupe, PlatAnalyse } from "./formes";

const GROUPES: Record<Groupe, { nom: string; sens: string; icone: LucideIcon; pastel: number }> = {
  "a-garder": { nom: "À garder", sens: "Ils se vendent bien et rapportent.", icone: Check, pastel: 1 },
  "a-pousser": { nom: "À pousser", sens: "Ils rapportent, mais se vendent peu.", icone: Megaphone, pastel: 5 },
  "a-revoir": { nom: "À revoir", sens: "Ils se vendent bien, mais rapportent peu.", icone: PencilRuler, pastel: 3 },
  "a-retirer": { nom: "À retirer", sens: "Ils se vendent peu et rapportent peu.", icone: CircleMinus, pastel: 6 },
};
const ORDRE = Object.keys(GROUPES) as Groupe[];
const ONGLETS: [string, string][] = [["classement", "Classement"], ["ensemble", "Commandés ensemble"], ["annules", "Souvent annulés"]];

export function Analyse() {
  const { base, etablissement } = useEtablissement();
  const p = usePeriode(["habituelle", "semaine", "mois", "libre"]);
  const [params, setParams] = useSearchParams();
  const [aEssayer, setAEssayer] = useState<PlatAnalyse | null>(null);
  const [etat, recharger] = useCharge(() => api<AnalyseVue>("GET", `${base}/analyse-de-la-carte?${p.requete}`), [base, p.requete]);

  const vue = ONGLETS.some(([k]) => k === params.get("vue")) ? params.get("vue")! : "classement";
  const groupe = ORDRE.includes(params.get("groupe") as Groupe) ? (params.get("groupe") as Groupe) : null;
  const regler = (cles: Record<string, string | null>) => setParams((avant) => { const q = new URLSearchParams(avant); for (const [k, v] of Object.entries(cles)) { if (v === null) q.delete(k); else q.set(k, v); } return q; }, { replace: true });

  if (etat.phase === "erreur" && (etat.erreur.statut === 403 || etat.erreur.code === "app-coupee")) return <><Tete titre="Analyse de la carte" /><EchecGestion erreur={etat.erreur} recharger={recharger} quoi="l’analyse de la carte" /></>;
  const d = etat.phase === "pret" ? etat.donnees : null;
  const jours = (etablissement.reglages.analyse as { jours?: unknown } | undefined)?.jours;
  const choix = <ChoixPeriode p={p} libelles={{ habituelle: `${typeof jours === "number" && jours >= 1 ? jours : 30} derniers jours` }} />;
  const tete = (
    <Tete titre="Analyse de la carte" sous={d ? ecrirePeriode(d.periode) : undefined}>
      {d && d.plats.length > 0 && <Exporter chemin={`${base}/analyse-de-la-carte/export?${p.requete}`}>Exporter le classement</Exporter>}
    </Tete>
  );
  if (etat.phase === "erreur") return <>{tete}{choix}<EchecGestion erreur={etat.erreur} recharger={recharger} quoi="l’analyse de la carte" /></>;
  if (!d) return <>{tete}{choix}<Attente quoi="de l’analyse" /></>;

  if (d.plats.length === 0) return (
    <>
      {tete}
      <Vide icone={List} pastel={2} titre="Votre carte est vide" actions={<Link className="fd-btn fd-btn--inline" to="/carte">Ouvrir la carte</Link>}>
        L’analyse range les plats de votre carte d’après leurs ventes. Ajoutez d’abord vos plats.
      </Vide>
    </>
  );

  const aucuneVente = d.plats.every((x) => x.quantite === 0);
  const plats = groupe ? d.plats.filter((x) => x.groupe === groupe) : d.plats;

  return (
    <>
      {tete}{choix}
      {d.avertissement && (
        <div className="fd-banner fd-banner--warning gs-alerte" role="note">
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main"><b>Classement sur les ventes seules</b><span>{d.avertissement} Sans le coût d’un plat, Feedy ne connaît pas sa marge.</span></div>
        </div>
      )}
      {aucuneVente && (
        <div className="fd-banner gs-alerte" role="note">
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main"><b>Aucune vente sur cette période</b><span>Tous les plats se retrouvent « à retirer », faute de ventes. Choisissez une période plus longue pour un classement utile.</span></div>
        </div>
      )}

      <div className="fd-tabs st-onglets" role="tablist" aria-label="Analyse de la carte">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={vue === k} onClick={() => regler({ vue: k })}>{nom}</button>)}
      </div>

      {vue === "classement" && (
        <>
          <div className="fd-pills st-bloc" role="group" aria-label="Filtrer par groupe">
            <button type="button" className="fd-pill st-cible" aria-pressed={!groupe} onClick={() => regler({ groupe: null })}>Tous les plats, {d.plats.length}</button>
            {ORDRE.map((g) => <button type="button" className="fd-pill st-cible" key={g} aria-pressed={groupe === g} onClick={() => regler({ groupe: g })}>{GROUPES[g].nom}, {d.groupes[g]}</button>)}
          </div>
          <p className="fd-caption gs-serre">
            Repères du classement : un plat se vend bien à partir de {pluriel(d.reperes.quantite, "vente", "ventes")} ;
            il rapporte à partir de {d.reperes.marge !== null ? `${ecrireMontant(d.reperes.marge)} de marge par portion` : `${ecrireMontant(d.reperes.chiffre)} de chiffre hors taxes`}.
          </p>
          {ORDRE.filter((g) => !groupe || g === groupe).map((g) => {
            const duGroupe = plats.filter((x) => x.groupe === g), G = GROUPES[g];
            return (
              <section key={g} aria-label={G.nom}>
                <div className="fd-day"><span>{G.nom}. {G.sens}</span><span>{pluriel(duGroupe.length, "plat", "plats")}</span></div>
                {duGroupe.length === 0 ? <p className="fd-caption gs-serre">Aucun plat dans ce groupe.</p> : (
                  <div role="list">
                    {duGroupe.map((x) => (
                      <div className="fd-row gs-row gs-plat" role="listitem" key={x.platId}>
                        <span className="fd-badge" data-pastel={G.pastel} aria-hidden="true"><Ic i={G.icone} /></span>
                        <span className="fd-row-main">
                          <span className="fd-row-title st-titre-souple">
                            <Link className="gs-lien-nu" to={`/carte/${x.platId}`}>{x.nom}</Link>
                            <span className="fd-tag">{G.nom}</span>
                            {x.surVentesSeules && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Ventes seules</span>}
                            {!x.enVente && <span className="fd-tag">Pas en vente</span>}
                          </span>
                          <span className="fd-row-sub st-sub-souple">
                            {x.categorie ?? "Sans catégorie"}, {ecrireMontant(x.prixTtc)} à la carte, {ecrireMontant(x.chiffre.ht)} hors taxes vendus
                            {x.margeUnitaire !== null && `, ${ecrireMontant(x.margeUnitaire)} de marge par portion`}
                            {x.avant && `, ${pluriel(x.avant.quantite, "vente", "ventes")} sur la période d’avant`}{x.evolution !== null && ` (${x.evolution > 0 ? "+" : x.evolution < 0 ? "−" : ""} ${pourcent(Math.abs(x.evolution))})`}
                          </span>
                          <span className="gs-texte">{x.raison}</span>
                          <span className="gs-texte gs-conseil"><Ic i={Lightbulb} /><span>{x.suggestion}</span></span>
                        </span>
                        <span className="gs-plat-fin">
                          <span className="fd-row-end">{x.quantite}<small className="gs-row-unite">{x.quantite > 1 ? "ventes" : "vente"}</small></span>
                          <button type="button" className="fd-btn fd-btn--small" onClick={() => setAEssayer(x)} aria-label={`Essayer un prix pour ${x.nom}`}>Essayer un prix</button>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}

      {vue === "ensemble" && (d.ensemble.length === 0 ? (
        <p className="fd-caption st-bloc">Aucune paire de plats ne revient sur au moins deux additions pendant cette période.</p>
      ) : (
        <div className="st-bloc" role="list" aria-label="Plats souvent commandés ensemble">
          {d.ensemble.map((x) => (
            <div className="fd-row gs-row" role="listitem" key={`${x.a.platId} ${x.b.platId}`}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{x.a.nom} et {x.b.nom}</span>
                <span className="fd-row-sub st-sub-souple">Ensemble sur {pourcent(x.part)} des additions. Quand le moins vendu des deux est commandé, l’autre l’accompagne {x.ensemble} fois sur 100.</span>
              </span>
              <span className="fd-row-end">{x.additions}<small className="gs-row-unite">additions</small></span>
            </div>
          ))}
        </div>
      ))}

      {vue === "annules" && (d.annules.length === 0 ? (
        <p className="fd-caption st-bloc">Aucun plat n’a été annulé après son envoi en cuisine pendant cette période.</p>
      ) : (
        <div className="st-bloc" role="list" aria-label="Plats souvent annulés">
          {d.annules.map((x) => (
            <div className="fd-row gs-row" role="listitem" key={x.platId}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{x.nom}</span>
                <span className="fd-row-sub st-sub-souple">{pluriel(x.annules, "annulé", "annulés")} sur {pluriel(x.envoyes, "envoyé", "envoyés")} en cuisine. Raisons données : {x.raisons.map((r) => `${r.raison} (${r.nombre})`).join(", ")}.</span>
              </span>
              <span className="fd-row-end">{pourcent(x.taux)}<small className="gs-row-unite">annulés</small></span>
            </div>
          ))}
        </div>
      ))}

      {aEssayer && <EssayerPrix plat={aEssayer} requete={p.requete} onFermer={() => setAEssayer(null)} />}
    </>
  );
}

/** L'effet d'un changement de prix, à ventes égales. On ne devine pas comment les clients réagiront : on dit combien de ventes il faudrait. */
function EssayerPrix({ plat, requete, onFermer }: { plat: PlatAnalyse; requete: string; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [prix, setPrix] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const [effet, setEffet] = useState<EffetPrix | null>(null);

  const calculer = async () => {
    let centimes: number;
    try { centimes = lireMontant(prix); } catch { centimes = 0; }
    if (centimes <= 0) { setErreur("Indiquez le nouveau prix en euros, par exemple 16,50."); return; }
    setOccupe(true); setErreur(undefined);
    try { setEffet(await api<EffetPrix>("GET", `${base}/analyse-de-la-carte/prix?platId=${plat.platId}&prix=${centimes}${requete ? `&${requete}` : ""}`)); }
    catch (e) { setErreur(messageDe(e)); setEffet(null); } finally { setOccupe(false); }
  };
  const signe = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""} ${ecrireMontant(Math.abs(v))}`;
  return (
    <Fenetre titre={`Essayer un prix pour « ${plat.nom} »`} onFermer={onFermer} onValider={() => void calculer()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Fermer</Bouton><Bouton type="submit" occupe={occupe}>Calculer l’effet</Bouton></>}>
      <p>Prix actuel : {ecrireMontant(plat.prixTtc)}. {plat.quantite ? `${pluriel(plat.quantite, "vente", "ventes")} sur la période.` : "Aucune vente sur la période."} Rien n’est changé sur votre carte.</p>
      <Champ id="prix-nouveau" libelle="Nouveau prix, en euros" valeur={prix} onChange={(v) => { setPrix(v); setErreur(undefined); setEffet(null); }} erreur={erreur} aide="Toutes taxes comprises, comme sur la carte." inputMode="decimal" autoComplete="off" autoFocus />
      {effet && (
        <div className="fd-card" role="status">
          <div className="fd-sum"><span>Chiffre hors taxes aujourd’hui</span><span>{ecrireMontant(effet.avant.chiffreHt)}</span></div>
          <div className="fd-sum"><span>Chiffre hors taxes à {ecrireMontant(effet.apres.prixTtc)}</span><span>{ecrireMontant(effet.apres.chiffreHt)}</span></div>
          {effet.ecart.marge !== null && effet.avant.marge !== null && effet.apres.marge !== null && <>
            <div className="fd-sum"><span>Marge aujourd’hui</span><span>{ecrireMontant(effet.avant.marge)}</span></div>
            <div className="fd-sum"><span>Marge à ce prix</span><span>{ecrireMontant(effet.apres.marge)}</span></div>
          </>}
          <div className="fd-sum fd-sum--total"><span>Écart, à ventes égales</span><b>{signe(effet.ecart.marge ?? effet.ecart.chiffreHt)}</b></div>
          <p className="fd-caption gs-serre">
            {effet.ventesPourEgaler === null ? "À ce prix, aucun nombre de ventes ne permet de faire aussi bien qu’aujourd’hui."
              : `Pour faire au moins aussi bien qu’aujourd’hui, il faut ${pluriel(effet.ventesPourEgaler, "vente", "ventes")} à ce prix, contre ${effet.plat.quantite} sur la période.`}
            {" "}Feedy ne devine pas comment vos clients réagiront{effet.surVentesSeules ? ", et ne connaît pas la marge de ce plat sans son coût" : ""}.
          </p>
        </div>
      )}
    </Fenetre>
  );
}
