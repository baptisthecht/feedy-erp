/** Contrôle (A43) : ce qui sort de l'ordinaire. Les alertes d'abord, puis le détail par serveur et geste par geste. Une alerte signale un écart, elle n'accuse personne. */
import { ecrireMontant } from "@feedy/core";
import { Ban, Gift, type LucideIcon, Percent, RotateCcw, Send, ShieldCheck, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { Confirmer } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, enumerer, ErreurChamp, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { Attente, ChoixPeriode, EchecGestion, ecrireHeure, ecrireInstant, ecrireJourCourt, ecrirePeriode, Exporter, fuseauDe, nomTable, Pages, pluriel, points, pourcent, usePeriode } from "./commun";
import type { ActionVue, Alerte, Compte, ControleVu, Part, RapportEnvoye, Seuils, SorteAction } from "./formes";

const ONGLETS: [string, string][] = [["alertes", "Alertes"], ["serveurs", "Par serveur"], ["gestes", "Détail des gestes"], ["tables", "Tables sans commande"]];
const GESTES: Record<SorteAction, { nom: string; pluriel: string; icone: LucideIcon }> = {
  annulation: { nom: "Annulation", pluriel: "Annulations", icone: Ban },
  remise: { nom: "Remise", pluriel: "Remises", icone: Percent },
  offert: { nom: "Plat offert", pluriel: "Plats offerts", icone: Gift },
  remboursement: { nom: "Addition rouverte", pluriel: "Additions rouvertes", icone: RotateCcw },
};
const SORTE_DE: Partial<Record<Alerte["sorte"], SorteAction>> = { annulations: "annulation", remises: "remise", offerts: "offert", "additions-rouvertes": "remboursement" };
const PAR_PAGE = 25;

export function Controle() {
  const { base, etablissement } = useEtablissement();
  const large = useLarge();
  const dire = useDire();
  const p = usePeriode(["aujourdhui", "hier", "semaine", "mois", "libre"]);
  const [params, setParams] = useSearchParams();
  const [fenetre, setFenetre] = useState<null | "seuils" | "rapport">(null);
  const [page, setPage] = useState(0);
  const [etat, recharger] = useCharge(() => api<ControleVu>("GET", `${base}/controle?${p.requete}`), [base, p.requete]);

  const vue = ONGLETS.some(([k]) => k === params.get("vue")) ? params.get("vue")! : "alertes";
  const sorte = params.get("sorte") as SorteAction | null, serveur = params.get("serveur");
  const regler = (cles: Record<string, string | null>) => setParams((avant) => { const q = new URLSearchParams(avant); for (const [k, v] of Object.entries(cles)) { if (v === null) q.delete(k); else q.set(k, v); } return q; }, { replace: true });
  useEffect(() => setPage(0), [sorte, serveur, p.requete]);

  if (etat.phase === "erreur" && (etat.erreur.statut === 403 || etat.erreur.code === "app-coupee")) return <><Tete titre="Contrôle" /><EchecGestion erreur={etat.erreur} recharger={recharger} quoi="le contrôle" /></>;
  const d = etat.phase === "pret" ? etat.donnees : null;
  const tete = (
    <Tete titre="Contrôle" sous={d ? ecrirePeriode(d.periode) : p.periode ? ecrirePeriode(p.periode) : undefined}>
      {d && <Exporter chemin={`${base}/controle/export?${p.requete}`}>Exporter les gestes</Exporter>}
      <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("rapport")}><Ic i={Send} />Envoyer le rapport</button>
      <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("seuils")}><Ic i={SlidersHorizontal} />Seuils</button>
    </Tete>
  );
  const choix = <ChoixPeriode p={p} />;
  const fenetres = (
    <>
      {fenetre === "seuils" && d && <ReglerSeuils seuils={d.seuils} onFermer={() => setFenetre(null)} onRegle={recharger} />}
      {fenetre === "rapport" && (
        <Confirmer titre="Envoyer le rapport de la semaine ?" bouton="Envoyer le rapport" onFermer={() => setFenetre(null)}
          faire={async () => {
            const r = await api<RapportEnvoye>("POST", `${base}/controle/rapport`);
            dire(`Le rapport ${ecrirePeriode(r.periode).toLowerCase()} est parti à ${enumerer(r.destinataires)}.`);
          }}>
          Le rapport des sept derniers jours, aujourd’hui non compris, part par e-mail aux gérants qui ont accès à cet établissement. Il reprend les alertes et mène au détail.
        </Confirmer>
      )}
    </>
  );
  if (etat.phase === "erreur") return <>{tete}{choix}<EchecGestion erreur={etat.erreur} recharger={recharger} quoi="le contrôle" /></>;
  if (!d) return <>{tete}{choix}<Attente quoi="du contrôle" /></>;

  const rien = d.moyenne.additions === 0 && d.actions.length === 0 && d.tablesSansCommande.length === 0;
  const fuseau = fuseauDe(etablissement), plusieursJours = d.periode.du !== d.periode.au;
  const nomServeur = serveur ? d.parServeur.find((s) => s.serveurId === serveur)?.nom ?? null : null;
  const gestes = d.actions.filter((a) => (!sorte || a.sorte === sorte) && (!serveur || (a.serveurId ?? "aucun") === serveur));
  const visibles = gestes.slice(page * PAR_PAGE, (page + 1) * PAR_PAGE);
  const depasse = (x: Part, seuil: number) => x.taux !== null && x.montant > 0 && x.taux > seuil;

  const versDetail = (a: Alerte): Record<string, string | null> => a.sorte === "table-sans-commande" ? { vue: "tables" } : { vue: "gestes", sorte: SORTE_DE[a.sorte] ?? null, serveur: a.serveurId ?? null };
  const part = (x: Part, ecart: number | null, seuil: number) => (
    <>
      <span className="is-strong">{ecrireMontant(x.montant)}</span>
      <span className="gs-sous">{pluriel(x.nombre, "fois", "fois")}{x.taux !== null && `, ${pourcent(x.taux)} des ventes`}{ecart !== null && ecart !== 0 && `, ${points(ecart)} par rapport à l’équipe`}</span>
      {depasse(x, seuil) && <span className="fd-status fd-status--warning gs-sous"><Ic i={TriangleAlert} />Au-dessus du seuil de {pourcent(seuil)}</span>}
    </>
  );
  const compte = (x: Compte) => <><span className="is-strong">{x.nombre}</span>{x.nombre > 0 && <span className="gs-sous">{ecrireMontant(x.montant)} remboursés</span>}</>;
  const etiquettes = (a: ActionVue) => a.apresEncaissement && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Après un encaissement</span>;

  return (
    <>
      {tete}{choix}
      <p className="fd-caption gs-serre st-etroit">Une alerte signale un écart, elle n’accuse personne. Regardez le détail, avec l’heure et la raison de chaque geste, avant d’en parler à l’équipe.</p>

      {rien ? (
        <Vide icone={ShieldCheck} pastel={7} titre="Rien à contrôler sur cette période">
          Aucune addition, aucune annulation, aucune remise. Choisissez une autre période, ou revenez après le service.
        </Vide>
      ) : (
        <>
          <div className="fd-tabs st-onglets" role="tablist" aria-label="Contrôle">
            {ONGLETS.map(([k, nom]) => (
              <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={vue === k} onClick={() => regler({ vue: k, sorte: null, serveur: null })}>
                {nom}{k === "alertes" && d.alertes.length > 0 && <span className="fd-count gs-count">{d.alertes.length}</span>}
              </button>
            ))}
          </div>

          {vue === "alertes" && (d.alertes.length === 0 ? (
            <Vide icone={ShieldCheck} pastel={7} titre="Rien ne sort de l’ordinaire">
              Aucun seuil n’est dépassé sur cette période. Le détail par serveur et geste par geste reste disponible dans les autres onglets.
            </Vide>
          ) : (
            <div className="st-col st-bloc">
              {d.alertes.map((a, i) => (
                <div className="fd-banner fd-banner--warning gs-alerte" key={i}>
                  <Ic i={TriangleAlert} />
                  <div className="fd-banner-main"><b>À regarder</b><span>{a.message}</span></div>
                  <button type="button" className="fd-btn fd-btn--small" onClick={() => regler(versDetail(a))}>Voir le détail</button>
                </div>
              ))}
            </div>
          ))}

          {vue === "serveurs" && (large ? (
            <table className="fd-table st-table gs-table gs-table--haute">
              <thead><tr><th>Sur les tables de</th><th className="is-num">Additions</th><th className="is-num">Ventes</th><th>Annulations</th><th>Remises</th><th>Plats offerts</th><th>Additions rouvertes</th></tr></thead>
              <tbody>
                {d.parServeur.map((s) => (
                  <tr key={s.serveurId}>
                    <td><button type="button" className="st-lien" onClick={() => regler({ vue: "gestes", sorte: null, serveur: s.serveurId })}>{s.nom}</button></td>
                    <td className="is-num">{s.additions}</td>
                    <td className="is-num">{ecrireMontant(s.chiffre)}</td>
                    <td className="is-wrap">{part(s.annulations, s.ecarts.annulations, d.seuils.annulationsPourcent)}</td>
                    <td className="is-wrap">{part(s.remises, s.ecarts.remises, d.seuils.remisesPourcent)}</td>
                    <td className="is-wrap">{part(s.offerts, s.ecarts.offerts, d.seuils.offertsPourcent)}</td>
                    <td className="is-wrap">{compte(s.rouvertes)}</td>
                  </tr>
                ))}
                {d.parServeur.length > 1 && (
                  <tr>
                    <td className="is-soft">Toute l’équipe</td>
                    <td className="is-num is-soft">{d.moyenne.additions}</td>
                    <td className="is-num is-soft">{ecrireMontant(d.moyenne.chiffre)}</td>
                    <td className="is-wrap">{part(d.moyenne.annulations, null, Infinity)}</td>
                    <td className="is-wrap">{part(d.moyenne.remises, null, Infinity)}</td>
                    <td className="is-wrap">{part(d.moyenne.offerts, null, Infinity)}</td>
                    <td className="is-wrap">{compte(d.moyenne.rouvertes)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : (
            <div className="st-col st-bloc">
              {d.parServeur.map((s) => (
                <section className="fd-card gs-fiche" key={s.serveurId} aria-label={s.nom}>
                  <div className="fd-section-header"><h2>{s.nom}</h2><button type="button" className="st-lien" onClick={() => regler({ vue: "gestes", sorte: null, serveur: s.serveurId })}>Voir ses gestes</button></div>
                  <p className="fd-caption gs-serre">{pluriel(s.additions, "addition", "additions")}, {ecrireMontant(s.chiffre)} de ventes</p>
                  <dl className="gs-dl">
                    <div><dt>Annulations</dt><dd>{part(s.annulations, s.ecarts.annulations, d.seuils.annulationsPourcent)}</dd></div>
                    <div><dt>Remises</dt><dd>{part(s.remises, s.ecarts.remises, d.seuils.remisesPourcent)}</dd></div>
                    <div><dt>Plats offerts</dt><dd>{part(s.offerts, s.ecarts.offerts, d.seuils.offertsPourcent)}</dd></div>
                    <div><dt>Additions rouvertes</dt><dd>{compte(s.rouvertes)}</dd></div>
                  </dl>
                </section>
              ))}
            </div>
          ))}

          {vue === "gestes" && (
            <>
              <div className="fd-pills st-bloc" role="group" aria-label="Filtrer les gestes">
                <button type="button" className="fd-pill st-cible" aria-pressed={!sorte} onClick={() => regler({ sorte: null })}>Tous</button>
                {(Object.keys(GESTES) as SorteAction[]).map((k) => <button type="button" className="fd-pill st-cible" key={k} aria-pressed={sorte === k} onClick={() => regler({ sorte: k })}>{GESTES[k].pluriel}</button>)}
              </div>
              {nomServeur && <p className="fd-caption gs-serre">Sur les tables de {nomServeur}. <button type="button" className="st-lien" onClick={() => regler({ serveur: null })}>Voir toute l’équipe</button></p>}
              {gestes.length === 0 ? (
                <p className="fd-caption st-bloc">Aucun geste de cette sorte sur la période.</p>
              ) : large ? (
                <table className="fd-table st-table gs-table">
                  <thead><tr>{plusieursJours && <th>Jour</th>}<th>Heure</th><th>Geste</th><th>Fait par</th><th>Table</th><th>Plat</th><th className="is-num">Montant</th><th>Raison</th></tr></thead>
                  <tbody>
                    {visibles.map((a) => (
                      <tr key={a.id}>
                        {plusieursJours && <td className="is-soft">{ecrireJourCourt(a.jour)}</td>}
                        <td className="is-soft">{ecrireHeure(a.heure)}</td>
                        <td><span className="gs-geste"><Ic i={GESTES[a.sorte].icone} />{GESTES[a.sorte].nom}</span> {etiquettes(a)}</td>
                        <td>{a.auteur}</td>
                        <td>{nomTable(a.table, a.numero)}{a.serveur !== a.auteur && <span className="is-soft st-sous"> servie par {a.serveur}</span>}</td>
                        <td className="is-wrap">{a.plat ?? ""}</td>
                        <td className="is-num is-strong">{ecrireMontant(a.montant)}</td>
                        <td className="is-wrap">{a.raison ?? <span className="is-soft">Sans raison</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div role="list" aria-label="Gestes">
                  {visibles.map((a) => (
                    <div className="fd-row gs-row" role="listitem" key={a.id}>
                      <span className="fd-row-main">
                        <span className="fd-row-title st-titre-souple"><Ic i={GESTES[a.sorte].icone} />{GESTES[a.sorte].nom}{a.plat ? ` : ${a.plat}` : ""}{etiquettes(a)}</span>
                        <span className="fd-row-sub st-sub-souple">{plusieursJours ? `${ecrireJourCourt(a.jour)}, ` : ""}{ecrireHeure(a.heure)}, par {a.auteur}, {nomTable(a.table, a.numero).toLowerCase()}</span>
                        <span className="fd-row-sub st-sub-souple">{a.raison ? `Raison : ${a.raison}` : "Sans raison"}</span>
                      </span>
                      <span className="fd-row-end">{ecrireMontant(a.montant)}</span>
                    </div>
                  ))}
                </div>
              )}
              <Pages page={page} parPage={PAR_PAGE} total={gestes.length} quoi="gestes" onPage={setPage} />
            </>
          )}

          {vue === "tables" && (d.tablesSansCommande.length === 0 ? (
            <p className="fd-caption st-bloc">Aucune table n’est restée ouverte plus de {d.seuils.tableSansCommandeMinutes} minutes sans commande envoyée en cuisine.</p>
          ) : (
            <div className="st-bloc" role="list" aria-label="Tables ouvertes sans commande">
              {d.tablesSansCommande.map((t) => (
                <div className="fd-row gs-row" role="listitem" key={t.commandeId}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{nomTable(t.table, t.numero)}{t.enCours ? <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Encore ouverte</span> : <span className="fd-tag">Libérée</span>}</span>
                    <span className="fd-row-sub st-sub-souple">{ecrireInstant(t.ouverteLe, fuseau)}, {t.serveur}</span>
                  </span>
                  <span className="fd-row-end">{t.minutes} min<small className="gs-row-unite">sans commande</small></span>
                  {t.enCours && <Link className="fd-btn fd-btn--small" to={`/commandes/${t.commandeId}`}>Ouvrir la table</Link>}
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {fenetres}
    </>
  );
}

const CHAMPS: [keyof Seuils, string, string][] = [
  ["annulationsPourcent", "Annulations, en % des ventes d’un serveur", "Au-dessus, une alerte signale les annulations sur ses tables."],
  ["remisesPourcent", "Remises, en % des ventes d’un serveur", ""],
  ["offertsPourcent", "Plats offerts, en % des ventes d’un serveur", ""],
  ["tableSansCommandeMinutes", "Table ouverte sans commande, en minutes", "Une table ouverte plus longtemps sans rien envoyer en cuisine est signalée."],
  ["additionsRouvertes", "Additions rouvertes tolérées sur la période", "À 0, chaque addition réglée puis rouverte est signalée."],
];

/** Les seuils d'alerte du restaurant (réglage « controle »). */
function ReglerSeuils({ seuils, onFermer, onRegle }: { seuils: Seuils; onFermer: () => void; onRegle: () => Promise<void> }) {
  const { base } = useEtablissement();
  const { rafraichir } = useSession();
  const dire = useDire();
  const [s, setS] = useState(() => Object.fromEntries(CHAMPS.map(([k]) => [k, String(seuils[k]).replace(".", ",")])) as Record<keyof Seuils, string>);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [occupe, setOccupe] = useState(false);

  const valider = async () => {
    const lus = {} as Seuils, soucis: Record<string, string> = {};
    for (const [k] of CHAMPS) {
      const v = Number(s[k].trim().replace(",", "."));
      if (!s[k].trim() || !Number.isFinite(v) || v < 0) soucis[k] = "Indiquez un nombre, 0 ou plus.";
      else lus[k] = k.endsWith("Pourcent") ? v : Math.round(v);
    }
    if (Object.keys(soucis).length) { setErreurs(soucis); return; }
    setOccupe(true);
    try {
      await api("PATCH", base, { reglages: { controle: lus } });
      await rafraichir(); await onRegle();
      dire("Les seuils sont enregistrés. Les alertes en tiennent compte.");
      onFermer();
    } catch (e) { setErreurs({ general: messageDe(e) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Seuils d’alerte" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer les seuils</Bouton></>}>
      {CHAMPS.map(([k, libelle, aide], i) => (
        <Champ key={k} id={`seuil-${k}`} libelle={libelle} valeur={s[k]} onChange={(v) => { setS((x) => ({ ...x, [k]: v })); setErreurs({}); }} erreur={erreurs[k]} aide={aide || undefined} inputMode="decimal" autoComplete="off" autoFocus={i === 0} classe="gs-champ-court" />
      ))}
      <ErreurChamp id="seuil-e">{erreurs.general}</ErreurChamp>
    </Fenetre>
  );
}
