/** Paie (A30) : les éléments de paie du mois, préparés à partir du Pointage et de l'Équipe. Feedy ne calcule pas les fiches de paie. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { ChevronLeft, ChevronRight, Download, Lock, LockOpen, Plus, Trash2, TriangleAlert, Wallet } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhuiDans, decalerMois, ecrireInstant, ecrireMois, fuseauDe, telecharger } from "../complements/commun";
import { Attente, ecrireDuree, EchecReseau, lireNombre, NBSP, pluriel, Refus } from "./commun";
import type { Anomalie, FormatPaie, HistoriquePaie, LignePaie, RecapPaie, ReglagesPaie, VariablePaie } from "./formes";
import "./reseau.css";

const ONGLETS = [["recap", "Récapitulatif"], ["variables", "Variables"], ["historique", "Historique"], ["reglages", "Export"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

const SORTES: { cle: VariablePaie["sorte"]; nom: string; aide: string }[] = [
  { cle: "nuit", nom: "Heures de nuit", aide: "En heures, par exemple 7,5 pour 7 h 30." },
  { cle: "ferie", nom: "Jours fériés travaillés", aide: "Un nombre entier de jours." },
  { cle: "repas", nom: "Repas", aide: "Un nombre entier de repas." },
  { cle: "prime", nom: "Prime", aide: "Un montant en euros, par exemple 50,00." },
];
const nomSorte = (s: string) => SORTES.find((x) => x.cle === s)?.nom ?? s;
const ecrireVariable = (v: Pick<VariablePaie, "sorte" | "quantite">) =>
  v.sorte === "nuit" ? ecrireDuree(v.quantite) : v.sorte === "prime" ? ecrireMontant(v.quantite) : String(v.quantite);

export function Paie() {
  const { base, etablissement } = useEtablissement();
  const [params, setParams] = useSearchParams();
  const courant = aujourdhuiDans(fuseauDe(etablissement)).slice(0, 7);
  const demande = params.get("mois");
  const mois = demande && /^\d{4}-(0[1-9]|1[0-2])$/.test(demande) ? demande : courant;
  const onglet: Onglet = ONGLETS.find(([k]) => k === params.get("onglet"))?.[0] ?? "recap";
  const changer = (fn: (p: URLSearchParams) => void) => setParams((p) => { const n = new URLSearchParams(p); fn(n); return n; }, { replace: true });
  const [etat, recharger] = useCharge(() => api<RecapPaie>("GET", `${base}/paie/mois/${mois}`), [base, mois]);

  const tete = <Tete titre="Paie" sous="Les éléments de paie du mois, prêts à envoyer. Feedy ne calcule pas les fiches de paie." />;
  if (etat.phase === "erreur") return <>{tete}<EchecReseau erreur={etat.erreur} recharger={recharger} quoi="la paie" /></>;

  return (
    <>
      {tete}
      <div className="rs-mois">
        <button type="button" className="fd-round" aria-label="Mois précédent" onClick={() => changer((p) => p.set("mois", decalerMois(mois, -1)))}><Ic i={ChevronLeft} /></button>
        <h2 className="fd-section-title rs-mois-nom" aria-live="polite">{ecrireMois(mois)}</h2>
        <button type="button" className="fd-round" aria-label="Mois suivant" disabled={mois >= courant} onClick={() => changer((p) => p.set("mois", decalerMois(mois, 1)))}><Ic i={ChevronRight} /></button>
        {mois !== courant && <button type="button" className="fd-btn fd-btn--small" onClick={() => changer((p) => p.delete("mois"))}>Revenir au mois en cours</button>}
      </div>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Paie">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => changer((p) => p.set("onglet", k))}>{nom}</button>)}
      </div>
      {onglet === "recap" && (etat.phase === "chargement" ? <Attente quoi="du récapitulatif" /> : <Recapitulatif r={etat.donnees} mois={mois} courant={courant} recharger={recharger} />)}
      {onglet === "variables" && <Variables mois={mois} recap={etat.phase === "pret" ? etat.donnees : null} recharger={recharger} />}
      {onglet === "historique" && <Historique mois={mois} />}
      {onglet === "reglages" && <ExportReglages />}
    </>
  );
}

// ---------- Le récapitulatif

function autres(l: Pick<LignePaie, "minutesNuit" | "joursFeries" | "repas" | "primes">): string {
  return [l.minutesNuit && `nuit ${ecrireDuree(l.minutesNuit)}`, l.joursFeries && pluriel(l.joursFeries, "férié", "fériés"), l.repas && pluriel(l.repas, "repas", "repas"), l.primes && `prime ${ecrireMontant(l.primes)}`].filter(Boolean).join(", ");
}
function absences(a: LignePaie["absences"]): string {
  return [a.conge && `${a.conge}${NBSP}j de congé`, a.maladie && `${a.maladie}${NBSP}j de maladie`, a.absence && `${a.absence}${NBSP}j d’absence`, a.recuperation && `${a.recuperation}${NBSP}j de récupération`].filter(Boolean).join(", ");
}

function Recapitulatif({ r, mois, courant, recharger }: { r: RecapPaie; mois: string; courant: string; recharger: () => Promise<void> }) {
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const large = useLarge();
  const [occupe, setOccupe] = useState(false);
  const [fenetre, setFenetre] = useState<"cloture" | "reouverture" | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const fuseau = fuseauDe(etablissement);
  const bloquantes = r.anomalies.filter((a) => a.bloquante), avertissements = r.anomalies.filter((a) => !a.bloquante);
  const termine = mois < courant;

  const exporter = async () => {
    setOccupe(true); setRefus(null);
    try { dire(`Le fichier ${await telecharger(`${base}/paie/mois/${mois}/export`, `paie-${mois}.csv`)} est téléchargé.`); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
  };

  return (
    <div className="st-col st-col--large">
      <div className="rs-actions st-bloc">
        {r.cloture
          ? <span className="fd-tag fd-tag--positive"><Ic i={Lock} />Clôturé{r.clotureLe ? ` le ${ecrireInstant(r.clotureLe, fuseau)}` : ""}</span>
          : <span className="fd-tag">Mois ouvert</span>}
        <span className="rs-actions">
          <Bouton classe="fd-btn--small" occupe={occupe} onClick={() => void exporter()}>{!occupe && <Ic i={Download} />}{r.cloture ? "Télécharger l’export" : "Télécharger l’export provisoire"}</Bouton>
          {!r.cloture && peut("paie.cloturer") && <Bouton classe="fd-btn--small fd-btn--secondary" disabled={!termine || bloquantes.length > 0} onClick={() => setFenetre("cloture")}><Ic i={Lock} />Clôturer le mois</Bouton>}
          {r.cloture && peut("paie.cloturer") && <Bouton classe="fd-btn--small fd-btn--secondary" onClick={() => setFenetre("reouverture")}><Ic i={LockOpen} />Rouvrir le mois</Bouton>}
        </span>
      </div>
      <Refus>{refus}</Refus>
      {r.cloture
        ? <p className="fd-caption">Ce récapitulatif est celui qui a été figé à la clôture : une correction faite ensuite dans le Pointage ne le change pas. Pour le refaire, rouvrez le mois et clôturez-le de nouveau.</p>
        : <p className="fd-caption">{termine ? "Le mois est terminé : il se clôture dès qu’aucune anomalie ne bloque." : "Ce mois n’est pas terminé : l’export est provisoire et le mois se clôturera à partir du mois suivant."}{!peut("paie.cloturer") && " Votre rôle ne permet pas de clôturer un mois : demandez au gérant."}</p>}

      {r.anomalies.length > 0 && (
        <section aria-label="Contrôle avant l’envoi">
          <div className="fd-section-header"><h2>À régler avant l’envoi</h2></div>
          <div role="list">
            {[...bloquantes, ...avertissements].map((a, n) => <LigneAnomalie a={a} key={`${a.ficheId}-${a.sorte}-${n}`} />)}
          </div>
        </section>
      )}
      {r.anomalies.length === 0 && <p className="fd-caption">Aucune anomalie : les heures sont validées et chaque fiche a son contrat.</p>}

      <section aria-label="Récapitulatif par personne">
        <div className="fd-section-header"><h2>Par personne</h2></div>
        {r.lignes.length === 0 ? (
          <Vide icone={Wallet} pastel={5} titre={`Aucun élément de paie en ${ecrireMois(mois)}`}>Le récapitulatif se remplit avec les heures validées dans le Pointage, les congés acceptés et les variables saisies ici.</Vide>
        ) : large ? (
          <table className="fd-table st-table">
            <thead><tr><th>Personne</th><th className="is-num">Jours</th><th className="is-num">Heures</th><th className="is-num">Heures sup.</th><th>Absences</th><th>Autres éléments</th><th className="is-num">Pourboires</th></tr></thead>
            <tbody>
              {r.lignes.map((l) => (
                <tr key={l.ficheId}>
                  <td><b>{l.nom}</b>{l.contrat ? <small className="fd-caption"> {l.contrat}</small> : null}</td>
                  <td className="is-num">{l.joursTravailles}</td><td className="is-num">{ecrireDuree(l.minutesNormales)}</td><td className="is-num">{l.minutesSupplementaires ? ecrireDuree(l.minutesSupplementaires) : "–"}</td>
                  <td>{absences(l.absences) || "–"}</td><td>{autres(l) || "–"}</td><td className="is-num">{l.pourboires ? ecrireMontant(l.pourboires) : "–"}</td>
                </tr>
              ))}
              <tr>
                <td><b>Total</b></td><td className="is-num is-strong">{r.totaux.joursTravailles}</td><td className="is-num is-strong">{ecrireDuree(r.totaux.minutesNormales)}</td><td className="is-num is-strong">{ecrireDuree(r.totaux.minutesSupplementaires)}</td>
                <td>{absences(r.totaux.absences) || "–"}</td><td>{autres(r.totaux) || "–"}</td><td className="is-num is-strong">{ecrireMontant(r.totaux.pourboires)}</td>
              </tr>
            </tbody>
          </table>
        ) : (
          <div role="list">
            {r.lignes.map((l) => (
              <div className="fd-row rs-row" role="listitem" key={l.ficheId}>
                <span className="fd-row-main">
                  <span className="fd-row-title st-titre-souple">{l.nom}</span>
                  <span className="fd-row-sub st-sub-souple">{pluriel(l.joursTravailles, "jour", "jours")}, {ecrireDuree(l.minutesNormales)}{l.minutesSupplementaires ? `, plus ${ecrireDuree(l.minutesSupplementaires)} supplémentaires` : ""}</span>
                  {absences(l.absences) && <span className="fd-row-sub st-sub-souple">{absences(l.absences)}</span>}
                  {autres(l) && <span className="fd-row-sub st-sub-souple">{autres(l)}</span>}
                  {l.pourboires > 0 && <span className="fd-row-sub st-sub-souple">Pourboires {ecrireMontant(l.pourboires)}</span>}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {fenetre === "cloture" && <Cloturer mois={mois} onFermer={() => setFenetre(null)} onFait={recharger} />}
      {fenetre === "reouverture" && <Rouvrir mois={mois} onFermer={() => setFenetre(null)} onFait={recharger} />}
    </div>
  );
}

function LigneAnomalie({ a }: { a: Anomalie }) {
  return (
    <div className="fd-row rs-row" role="listitem">
      <span className="fd-row-main">
        <span className="fd-row-title st-titre-souple">{a.nom} {a.bloquante ? <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Bloque la clôture</span> : <span className="fd-tag">À vérifier</span>}</span>
        <span className="fd-row-sub st-sub-souple">{a.message}</span>
      </span>
    </div>
  );
}

function Cloturer({ mois, onFermer, onFait }: { mois: string; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/paie/mois/${mois}/cloture`); await onFait(); dire(`${ecrireMois(mois)} est clôturé. Son récapitulatif est figé.`); onFermer(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Clôturer ${ecrireMois(mois)} ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne pas clôturer</Bouton><Bouton type="submit" occupe={occupe}>Clôturer le mois</Bouton></>}>
      <p>Le récapitulatif est figé, et les variables ne bougent plus. C’est ce récapitulatif qui part à votre prestataire, même si le Pointage est corrigé ensuite. Vous pourrez rouvrir le mois en disant pourquoi : la raison est gardée.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function Rouvrir({ mois, onFermer, onFait }: { mois: string; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<{ motif?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!motif.trim()) { setErreur({ motif: "Dites pourquoi vous rouvrez ce mois : la raison est gardée." }); return; }
    setOccupe(true); setErreur({});
    try { await api("POST", `${base}/paie/mois/${mois}/reouverture`, { motif: motif.trim() }); await onFait(); dire(`${ecrireMois(mois)} est rouvert. Il faudra le clôturer de nouveau.`); onFermer(); }
    catch (e) { setErreur({ autre: messageDe(e) }); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Rouvrir ${ecrireMois(mois)} ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Laisser clôturé</Bouton><Bouton type="submit" occupe={occupe}>Rouvrir le mois</Bouton></>}>
      <p>Le mois repasse en brouillon : un nouveau récapitulatif sera figé à la prochaine clôture. Le motif est gardé dans l’historique.</p>
      <Champ id="paie-motif" libelle="Pourquoi rouvrir ce mois" valeur={motif} onChange={(v) => { setMotif(v); setErreur({}); }} erreur={erreur.motif} autoFocus autoComplete="off" />
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

// ---------- Les variables

function Variables({ mois, recap, recharger }: { mois: string; recap: RecapPaie | null; recharger: () => Promise<void> }) {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, relire] = useCharge(async () => {
    const [variables, fiches] = await Promise.all([api<VariablePaie[]>("GET", `${base}/paie/mois/${mois}/variables`), api<{ id: string; nom: string }[]>("GET", `${base}/equipe`).catch(() => null)]);
    return { variables, fiches };
  }, [base, mois]);
  const [ouverte, setOuverte] = useState(false);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={relire} quoi="les variables de paie" />;
  if (etat.phase === "chargement") return <Attente quoi="des variables" />;
  const { variables, fiches } = etat.donnees, gere = peut("paie.gerer"), clos = !!recap?.cloture;
  // sans le droit de voir l'équipe, on propose les personnes du récapitulatif
  const choix = fiches ?? (recap?.lignes.map((l) => ({ id: l.ficheId, nom: l.nom })) ?? []);
  const nomDe = (id: string) => choix.find((f) => f.id === id)?.nom ?? "Ancien membre";
  const retirer = async (v: VariablePaie) => {
    try { await api("DELETE", `${base}/paie/variables/${v.id}`); await Promise.all([relire(), recharger()]); dire("La variable est retirée."); }
    catch (e) { dire(messageDe(e), { alerte: true }); }
  };
  return (
    <div className="st-col">
      <p className="fd-caption">Ce que les heures pointées ne disent pas : heures de nuit, jours fériés travaillés, repas et primes. Ils s’ajoutent au récapitulatif de {ecrireMois(mois)}.</p>
      {clos && <p className="fd-caption">Ce mois est clôturé : rouvrez-le pour changer une variable.</p>}
      {gere && !clos && <div className="rs-actions"><Bouton classe="fd-btn--small" onClick={() => setOuverte(true)}><Ic i={Plus} />Ajouter une variable</Bouton></div>}
      {!gere && <p className="fd-caption">Votre rôle permet de lire les variables, pas de les saisir.</p>}
      {variables.length === 0 ? (
        <Vide icone={Wallet} pastel={5} titre={`Aucune variable en ${ecrireMois(mois)}`}>Ajoutez les heures de nuit, les jours fériés travaillés, les repas ou les primes de ce mois.</Vide>
      ) : (
        <div role="list" aria-label="Variables du mois">
          {variables.map((v) => (
            <div className="fd-row rs-row" role="listitem" key={v.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{nomDe(v.ficheId)}</span>
                <span className="fd-row-sub st-sub-souple">{nomSorte(v.sorte)} : {ecrireVariable(v)}{v.libelle ? `, ${v.libelle}` : ""}</span>
              </span>
              {gere && !clos && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" aria-label={`Retirer cette variable de ${nomDe(v.ficheId)}`} onClick={() => void retirer(v)}><Ic i={Trash2} />Retirer</button>}
            </div>
          ))}
        </div>
      )}
      {ouverte && <AjouterVariable mois={mois} choix={choix} onFermer={() => setOuverte(false)} onFait={async () => { await Promise.all([relire(), recharger()]); }} />}
    </div>
  );
}

function AjouterVariable({ mois, choix, onFermer, onFait }: { mois: string; choix: { id: string; nom: string }[]; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [ficheId, setFicheId] = useState(choix[0]?.id ?? "");
  const [sorte, setSorte] = useState<VariablePaie["sorte"]>("nuit");
  const [valeur, setValeur] = useState("");
  const [libelle, setLibelle] = useState("");
  const [erreur, setErreur] = useState<{ ficheId?: string; valeur?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const aide = SORTES.find((s) => s.cle === sorte)!.aide;
  const valider = async () => {
    const e: typeof erreur = {};
    if (!ficheId) e.ficheId = "Choisissez la personne concernée.";
    let quantite = 0;
    try {
      if (sorte === "prime") quantite = lireMontant(valeur);
      else if (sorte === "nuit") { const h = lireNombre(valeur); if (!Number.isFinite(h) || h < 0 || valeur.trim() === "") throw new Error(); quantite = Math.round(h * 60); }
      else { const n = lireNombre(valeur); if (!Number.isInteger(n) || n < 0 || valeur.trim() === "") throw new Error(); quantite = n; }
      if (quantite < 0) throw new Error();
    } catch { e.valeur = `Indiquez une quantité valide. ${aide}`; }
    setErreur(e);
    if (e.ficheId || e.valeur) return;
    setOccupe(true);
    try { await api("POST", `${base}/paie/variables`, { ficheId, mois, sorte, quantite, ...(libelle.trim() && { libelle: libelle.trim() }) }); await onFait(); dire("La variable est ajoutée au mois."); onFermer(); }
    catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Ajouter une variable en ${ecrireMois(mois)}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter la variable</Bouton></>}>
      <div className="fd-field">
        <label htmlFor="var-fiche">Personne</label>
        <select className="fd-input" id="var-fiche" value={ficheId} onChange={(e) => setFicheId(e.target.value)} aria-invalid={erreur.ficheId ? true : undefined}>
          {choix.length === 0 && <option value="">Aucune personne dans l’équipe</option>}
          {choix.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
        </select>
        {erreur.ficheId && <Refus>{erreur.ficheId}</Refus>}
      </div>
      <div className="fd-field">
        <label htmlFor="var-sorte">Variable</label>
        <select className="fd-input" id="var-sorte" value={sorte} onChange={(e) => { setSorte(e.target.value as VariablePaie["sorte"]); setErreur({}); }}>
          {SORTES.map((s) => <option key={s.cle} value={s.cle}>{s.nom}</option>)}
        </select>
      </div>
      <Champ id="var-valeur" libelle="Quantité" valeur={valeur} onChange={(v) => { setValeur(v); setErreur({}); }} erreur={erreur.valeur} aide={aide} inputMode="decimal" autoComplete="off" />
      <Champ id="var-libelle" libelle="Précision (facultatif)" valeur={libelle} onChange={setLibelle} autoComplete="off" />
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

// ---------- L'historique

function Historique({ mois }: { mois: string }) {
  const { base, etablissement } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<HistoriquePaie[]>("GET", `${base}/paie/mois/${mois}/historique`), [base, mois]);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="l’historique de la paie" />;
  if (etat.phase === "chargement") return <Attente quoi="de l’historique" lignes={3} />;
  const fuseau = fuseauDe(etablissement);
  if (etat.donnees.length === 0) return <Vide icone={Lock} pastel={5} titre={`${ecrireMois(mois)} n’a pas été clôturé`}>L’historique garde chaque clôture et chaque réouverture du mois, avec la raison de la réouverture.</Vide>;
  return (
    <div role="list" aria-label="Historique du mois">
      {[...etat.donnees].reverse().map((h, n) => (
        <div className="fd-row rs-row" role="listitem" key={n}>
          <span className="fd-row-main">
            <span className="fd-row-title st-titre-souple">{h.sorte === "cloture" ? "Mois clôturé" : "Mois rouvert"}</span>
            <span className="fd-row-sub st-sub-souple">Le {ecrireInstant(h.le, fuseau)}{h.motif ? ` : ${h.motif}` : ""}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

// ---------- Le format d'export et le prestataire

function ExportReglages() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [reglages, format] = await Promise.all([api<ReglagesPaie>("GET", `${base}/paie/reglages`), api<FormatPaie>("GET", `${base}/paie/format`)]);
    return { reglages, format };
  }, [base]);
  const [prestataire, setPrestataire] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="l’export de paie" />;
  if (etat.phase === "chargement") return <Attente quoi="de l’export" lignes={3} />;
  const { reglages, format } = etat.donnees, gere = peut("paie.gerer"), valeur = prestataire ?? reglages.prestataire ?? "";
  const enregistrer = async () => {
    setOccupe(true); setRefus(null);
    try { await api("PUT", `${base}/paie/reglages`, { prestataire: valeur.trim() || null }); await recharger(); setPrestataire(null); dire("Le prestataire de paie est enregistré."); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
  };
  return (
    <div className="st-col st-col--large rs-etroit">
      <section aria-label="Format du fichier">
        <div className="fd-section-header"><h2>Le fichier d’export</h2></div>
        <p>{format.description}</p>
        <div className="fd-banner fd-banner--warning rs-bandeau"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Un format de Feedy, pas celui d’un prestataire</b><span>Les formats des logiciels de paie et des secrétariats sociaux ne sont pas encore écrits : le fichier est un CSV générique, à faire accepter par votre prestataire. Il n’a pas encore été essayé avec l’un d’eux.</span></div></div>
        <p className="fd-caption st-note">Colonnes, dans l’ordre (format {format.nom}, version {format.version}) : {format.colonnes.join(", ")}.</p>
      </section>
      <section aria-label="Prestataire de paie">
        <div className="fd-section-header"><h2>Votre prestataire de paie</h2></div>
        {gere ? (
          <div className="st-col">
            <Champ id="paie-prestataire" libelle="Nom du prestataire" valeur={valeur} onChange={setPrestataire} aide="Un nom pour mémoire : il n’est pas relié à Feedy." autoComplete="off" />
            <Refus>{refus}</Refus>
            <div className="rs-actions"><Bouton classe="fd-btn--small" occupe={occupe} disabled={prestataire === null} onClick={() => void enregistrer()}>Enregistrer le prestataire</Bouton></div>
          </div>
        ) : <p>{reglages.prestataire ?? "Aucun prestataire n’est indiqué."} <span className="fd-caption">Votre rôle ne permet pas de le changer.</span></p>}
      </section>
    </div>
  );
}
