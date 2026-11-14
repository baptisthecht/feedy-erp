/** Chiffres (A36) : la période, le résumé, puis un découpage à la fois. Chaque chiffre mène aux additions qui le composent. */
import { ecrireMontant, ecrireTaux } from "@feedy/core";
import { ChartNoAxesColumn, ChevronRight, Smartphone } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Ic, useCharge, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { ajouterJours, Attente, Barres, Chiffre, ChoixPeriode, DeuxDates, EcartVu, EchecGestion, ecrireJour, ecrireJourCourt, ecrirePeriode, enEuros, Exporter, majuscule, nombreDeJours, nomCanal, nomMoyen, type Point, pluriel, Trait, usePeriode } from "./commun";
import type { ChiffresVus, Periode } from "./formes";

const VUES: [string, string][] = [["jours", "Jour"], ["heures", "Heure"], ["services", "Service"], ["canaux", "Canal"], ["zones", "Zone"], ["categories", "Catégorie"], ["plats", "Plat"], ["serveurs", "Serveur"], ["paiements", "Moyen de paiement"], ["tva", "Taux de TVA"]];
const COMPARER: [string, string][] = [["", "Ne pas comparer"], ["precedente", "La période d’avant"], ["semaine", "Une semaine plus tôt"], ["annee", "Un an plus tôt, mêmes jours de la semaine"], ["libre", "D’autres dates"]];

/** Une ligne d'un découpage : son nom, ses valeurs écrites, et le lien vers ses additions. */
interface Ligne { cle: string; nom: string; sous?: string; valeur: number; cellules: string[]; vers: string }
interface Decoupage { premiere: string; entetes: string[]; lignes: Ligne[]; vide: string; graphique?: { titre: string; points: Point[] } }

export const nommerPeriode = (p: Periode) => (p.du === p.au ? ecrireJour(p.du) : `la période ${ecrirePeriode(p).toLowerCase()}`);
/** L'adresse des additions qui composent un chiffre : la période, ce qui désigne le chiffre, et son nom pour le titre. */
export function versAdditions(p: Periode, filtre: Record<string, string | number> = {}, nom = ""): string {
  const q = new URLSearchParams({ du: p.du, au: p.au });
  for (const [k, v] of Object.entries(filtre)) q.set(k, String(v));
  if (nom) q.set("nom", nom);
  return `/chiffres/additions?${q.toString()}`;
}

function decouper(vue: string, d: ChiffresVus): Decoupage {
  const c = d.chiffres, p = d.periode, M = ["Toutes taxes comprises", "Hors taxes"];
  const m = (x: { ttc: number; ht: number }) => [ecrireMontant(x.ttc), ecrireMontant(x.ht)];
  const visites = (x: { additions: number; couverts: number }) => [String(x.additions), String(x.couverts)];
  switch (vue) {
    case "jours": {
      const autre = d.comparaison?.parJour;
      return {
        premiere: "Jour", entetes: [...M, "Additions", "Couverts", ...(autre ? ["Période comparée"] : [])], vide: "Aucun jour dans cette période.",
        lignes: c.parJour.map((x, i) => ({ cle: x.jour, nom: majuscule(ecrireJour(x.jour)), valeur: x.ttc, cellules: [...m(x), ...visites(x), ...(autre ? [autre[i] ? ecrireMontant(autre[i].ttc) : ""] : [])], vers: versAdditions(p, { jour: x.jour }, majuscule(ecrireJour(x.jour))) })),
        graphique: c.parJour.length >= 2 && c.parJour.length <= 14 ? { titre: "Chiffre par jour, en euros, toutes taxes comprises", points: c.parJour.map((x) => ({ nom: ecrireJourCourt(x.jour).split(" ").slice(0, 2).join(" "), valeur: x.ttc, ecrit: enEuros(x.ttc) })) } : undefined,
      };
    }
    case "heures": return {
      premiere: "Heure", entetes: [...M, "Additions"], vide: "Aucun plat n’est parti en cuisine sur cette période.",
      lignes: c.parHeure.map((x) => ({ cle: String(x.heure), nom: `De ${x.heure} h à ${(x.heure + 1) % 24} h`, valeur: x.ttc, cellules: [...m(x), String(x.additions)], vers: versAdditions(p, { heure: x.heure }, `De ${x.heure} h à ${(x.heure + 1) % 24} h`) })),
      graphique: c.parHeure.length >= 2 && c.parHeure.length <= 14 ? { titre: "Chiffre par heure, en euros, toutes taxes comprises", points: c.parHeure.map((x) => ({ nom: `${x.heure} h`, valeur: x.ttc, ecrit: enEuros(x.ttc) })) } : undefined,
    };
    case "services": return {
      premiere: "Service", entetes: [...M, "Additions", "Couverts"], vide: "Aucun service sur cette période.",
      lignes: c.parService.map((x) => ({ cle: x.service, nom: x.service === "midi" ? "Midi" : "Soir", valeur: x.ttc, cellules: [...m(x), ...visites(x)], vers: versAdditions(p, { service: x.service }, x.service === "midi" ? "Service du midi" : "Service du soir") })),
    };
    case "canaux": return {
      premiere: "Canal", entetes: [...M, "Additions", "Couverts"], vide: "Aucune vente sur cette période.",
      lignes: c.parCanal.map((x) => ({ cle: x.canal, nom: nomCanal(x.canal), valeur: x.ttc, cellules: [...m(x), ...visites(x)], vers: versAdditions(p, { canal: x.canal }, nomCanal(x.canal)) })),
    };
    case "zones": return {
      premiere: "Zone", entetes: [...M, "Additions", "Couverts"], vide: "Aucune vente sur cette période.",
      lignes: c.parZone.map((x) => ({ cle: x.zone, nom: x.zone, valeur: x.ttc, cellules: [...m(x), ...visites(x)], vers: versAdditions(p, { zone: x.zone }, `Zone ${x.zone}`) })),
    };
    case "categories": return {
      premiere: "Catégorie", entetes: [...M, "Quantité vendue"], vide: "Aucun plat vendu sur cette période.",
      lignes: c.parCategorie.map((x) => ({ cle: x.categorie, nom: x.categorie, valeur: x.ttc, cellules: [...m(x), String(x.quantite)], vers: versAdditions(p, { categorie: x.categorie }, x.categorie) })),
    };
    case "plats": return {
      premiere: "Plat", entetes: ["Quantité vendue", ...M], vide: "Aucun plat vendu sur cette période.",
      lignes: c.parPlat.map((x) => ({ cle: x.platId, nom: x.nom, sous: x.categorie, valeur: x.quantite, cellules: [String(x.quantite), ...m(x)], vers: versAdditions(p, { platId: x.platId }, x.nom) })),
    };
    case "serveurs": return {
      premiere: "Serveur", entetes: [...M, "Additions", "Couverts", "Ticket moyen"], vide: "Aucune vente sur cette période.",
      lignes: c.parServeur.map((x) => ({ cle: x.serveurId, nom: x.nom, valeur: x.ttc, cellules: [...m(x), ...visites(x), x.ticketMoyen === null ? "" : ecrireMontant(x.ticketMoyen)], vers: versAdditions(p, { serveurId: x.serveurId }, x.nom) })),
    };
    case "paiements": return {
      premiere: "Moyen de paiement", entetes: ["Encaissé", "Paiements", "Pourboires"], vide: "Aucun paiement reçu sur cette période.",
      lignes: c.parMoyen.map((x) => ({ cle: x.moyen, nom: nomMoyen(x.moyen), valeur: x.montant, cellules: [ecrireMontant(x.montant), String(x.nombre), ecrireMontant(x.pourboires)], vers: versAdditions(p, { moyen: x.moyen }, nomMoyen(x.moyen)) })),
    };
    default: return {
      premiere: "Taux de TVA", entetes: [...M, "TVA"], vide: "Aucune vente sur cette période.",
      lignes: c.parTaux.map((x) => ({ cle: String(x.taux), nom: `TVA à ${ecrireTaux(x.taux)}`, valeur: x.ttc, cellules: [...m(x), ecrireMontant(x.tva)], vers: versAdditions(p, { tauxTva: x.taux }, `TVA à ${ecrireTaux(x.taux)}`) })),
    };
  }
}

export function Chiffres() {
  const { base } = useEtablissement();
  const large = useLarge();
  const p = usePeriode(["aujourdhui", "hier", "semaine", "mois", "libre"]);
  const [params, setParams] = useSearchParams();
  const regler = (cles: Record<string, string | null>) => setParams((avant) => { const q = new URLSearchParams(avant); for (const [k, v] of Object.entries(cles)) { if (v === null || v === "") q.delete(k); else q.set(k, v); } return q; }, { replace: true });

  const c = COMPARER.some(([k]) => k === params.get("c")) ? params.get("c")! : "";
  const du2 = params.get("du2") ?? "", au2 = params.get("au2") ?? "";
  const comparer = c === "libre" ? (du2 && au2 ? `&du2=${du2}&au2=${au2}` : "") : c ? `&compare=${c}` : "";
  const [etat, recharger] = useCharge(() => api<ChiffresVus>("GET", `${base}/chiffres?${p.requete}${comparer}`), [base, p.requete, comparer]);

  if (etat.phase === "erreur" && (etat.erreur.statut === 403 || etat.erreur.code === "app-coupee")) return <><Tete titre="Chiffres" /><EchecGestion erreur={etat.erreur} recharger={recharger} /></>;

  const d = etat.phase === "pret" ? etat.donnees : null;
  const unJour = p.periode ? p.periode.du === p.periode.au : true;
  const vue = VUES.some(([k]) => k === params.get("vue")) ? params.get("vue")! : unJour ? "heures" : "jours";
  const choix = (
    <ChoixPeriode p={p}>
      <div className="gs-comparer">
        <label className="fd-label" htmlFor="comparer">Comparer avec</label>
        <select className="fd-input gs-select" id="comparer" value={c} onChange={(e) => {
          const v = e.target.value, debut = p.periode ?? { du: "", au: "" }, n = p.periode ? nombreDeJours(p.periode) : 1;
          regler(v === "libre" ? { c: v, du2: du2 || ajouterJours(debut.du, -n), au2: au2 || ajouterJours(debut.au, -n) } : { c: v, du2: null, au2: null });
        }}>
          {COMPARER.map(([k, nom]) => <option key={k} value={k}>{nom}</option>)}
        </select>
        {c === "libre" && du2 && au2 && <DeuxDates id="comparer" du={du2} au={au2} onChange={(a, b) => regler({ du2: a, au2: b })} />}
      </div>
    </ChoixPeriode>
  );
  const tete = (
    <Tete titre="Chiffres" sous={d ? ecrirePeriode(d.periode) : p.periode ? ecrirePeriode(p.periode) : undefined}>
      <Link className="fd-btn fd-btn--small" to="/chiffres/jour"><Ic i={Smartphone} />Tableau du jour</Link>
      {d && <Exporter chemin={`${base}/chiffres/export?${p.requete}&vue=${vue}`}>Exporter ce tableau</Exporter>}
    </Tete>
  );

  if (etat.phase === "erreur") return <>{tete}{choix}<EchecGestion erreur={etat.erreur} recharger={recharger} /></>;
  if (!d) return <>{tete}{choix}<Attente quoi="des chiffres" /></>;

  const r = d.chiffres.resume, periode = d.periode;
  if (r.additions === 0 && r.total.ttc === 0 && r.annulations.nombre === 0) return (
    <>
      {tete}{choix}
      <Vide icone={ChartNoAxesColumn} pastel={5} titre={unJour ? `Aucune vente ${p.choix === "aujourdhui" ? "aujourd’hui" : `le ${ecrireJour(periode.du)}`}` : "Aucune vente sur cette période"}
        actions={p.choix === "aujourdhui" ? <Link className="fd-btn fd-btn--inline" to="/plan">Ouvrir une table</Link> : undefined}>
        Les chiffres arrivent dès qu’un plat part en cuisine. {p.choix === "aujourdhui" ? "Ouvrez une table, ou choisissez une autre période." : "Choisissez une autre période."}
      </Vide>
    </>
  );

  const toutes = versAdditions(periode);
  const decoupage = decouper(vue, d), max = Math.max(1, ...decoupage.lignes.map((l) => l.valeur));
  const comparaison = d.comparaison;

  return (
    <>
      {tete}{choix}

      <section className="gs-resume" aria-label="Résumé de la période">
        <Link className="gs-total" to={toutes}>
          <span className="fd-hero">{ecrireMontant(r.total.ttc)}</span>
          <span className="fd-label">toutes taxes comprises, {ecrireMontant(r.total.ht)} hors taxes</span>
        </Link>
        {r.resteAPayer > 0 && <p className="fd-caption gs-serre">Dont {ecrireMontant(r.resteAPayer)} encore à encaisser, sur des additions en cours.</p>}
        {comparaison && (comparaison.resume.additions > 0
          ? <p className="gs-serre"><EcartVu e={comparaison.ecarts.chiffre} reference={nommerPeriode(comparaison.periode)} /></p>
          : <p className="fd-caption gs-serre">Aucune vente pour {nommerPeriode(comparaison.periode)} : il n’y a rien à comparer.</p>)}
        <div className="gs-chiffres">
          <Chiffre nom="Additions" valeur={String(r.additions)} vers={toutes} sous={comparaison && comparaison.resume.additions > 0 ? `${comparaison.resume.additions} sur l’autre période` : undefined} />
          <Chiffre nom="Couverts" valeur={String(r.couverts)} vers={toutes} sous={comparaison && comparaison.resume.additions > 0 ? `${comparaison.resume.couverts} sur l’autre période` : undefined} />
          <Chiffre nom="Ticket moyen" valeur={r.ticketMoyen.parAddition ? ecrireMontant(r.ticketMoyen.parAddition.ttc) : "Aucun"} vers={toutes}
            sous={r.ticketMoyen.parCouvert ? `${ecrireMontant(r.ticketMoyen.parCouvert.ttc)} par couvert, toutes taxes comprises` : undefined} />
          <Chiffre nom="Attente en cuisine" valeur={r.attenteCuisine.minutes === null ? "Pas mesurée" : `${r.attenteCuisine.minutes} min`} sous={r.attenteCuisine.minutes === null ? "Aucun plat marqué prêt" : `en moyenne, sur ${pluriel(r.attenteCuisine.plats, "plat", "plats")}`} />
          <Chiffre nom="Remises" valeur={ecrireMontant(r.remises.montant)} sous={pluriel(r.remises.nombre, "remise", "remises")} vers={r.remises.nombre ? `${toutes}&montre=remises` : undefined} />
          <Chiffre nom="Plats offerts" valeur={ecrireMontant(r.offerts.montant)} sous={pluriel(r.offerts.nombre, "plat", "plats")} vers={r.offerts.nombre ? `${toutes}&montre=offerts` : undefined} />
          <Chiffre nom="Annulations" valeur={ecrireMontant(r.annulations.montant)} sous={pluriel(r.annulations.nombre, "plat", "plats")} vers={r.annulations.nombre ? `${toutes}&montre=annulations` : undefined} />
          <Chiffre nom="Pourboires" valeur={ecrireMontant(r.pourboires)} sous="en plus du chiffre" vers={r.pourboires ? `${toutes}&montre=pourboires` : undefined} />
        </div>
        <p className="fd-caption gs-serre">Chaque chiffre s’explique : choisissez-le pour voir les additions qui le composent.</p>
      </section>

      <div className="fd-tabs st-onglets" role="tablist" aria-label="Découper le chiffre">
        {VUES.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={vue === k} onClick={() => regler({ vue: k })}>{nom}</button>)}
      </div>

      {decoupage.lignes.length === 0 ? <p className="fd-caption st-bloc">{decoupage.vide}</p> : (
        <>
          {decoupage.graphique && <Barres titre={decoupage.graphique.titre} points={decoupage.graphique.points} />}
          {large ? (
            <table className="fd-table st-table gs-table">
              <thead><tr><th>{decoupage.premiere}</th><th aria-hidden="true" />{decoupage.entetes.map((e) => <th className="is-num" key={e}>{e}</th>)}<th><span className="fd-sr">Voir les additions</span></th></tr></thead>
              <tbody>
                {decoupage.lignes.map((l) => (
                  <tr key={l.cle}>
                    <td><Link className="is-strong" to={l.vers}>{l.nom}</Link>{l.sous && <span className="is-soft st-sous"> {l.sous}</span>}</td>
                    <td className="gs-cell-trait"><Trait part={l.valeur / max} /></td>
                    {l.cellules.map((v, i) => <td className={`is-num${i === 0 ? " is-strong" : ""}`} key={i}>{v}</td>)}
                    <td className="is-num"><Link className="st-lien" to={l.vers} aria-label={`Voir les additions : ${l.nom}`}>Additions</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div role="list" aria-label={`Chiffre par ${decoupage.premiere.toLowerCase()}`}>
              {decoupage.lignes.map((l) => (
                <div role="listitem" key={l.cle}>
                  <Link className="fd-row gs-row" to={l.vers}>
                    <span className="fd-row-main">
                      <span className="fd-row-title st-titre-souple">{l.nom}</span>
                      <Trait part={l.valeur / max} />
                      <span className="fd-row-sub st-sub-souple">{l.cellules.slice(1).map((v, i) => (v ? `${decoupage.entetes[i + 1]!.toLowerCase()} : ${v}` : "")).filter(Boolean).join(", ")}</span>
                    </span>
                    <span className="fd-row-end">{l.cellules[0]}<small className="gs-row-unite">{decoupage.entetes[0]!.toLowerCase()}</small></span>
                    <Ic i={ChevronRight} />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
