/** Dépenses (A39) : le résultat du mois, le seuil de rentabilité, la trésorerie, les factures, et (dans DepensesCharges) les charges. Un outil de pilotage, pas la comptabilité. */
import { ecrireMontant } from "@feedy/core";
import { ChevronLeft, ChevronRight, Landmark, Pencil, Wallet } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, aujourdhuiDans, Avertissement, decalerMois, Echec, ecrireDate, ecrireMois, enSaisie, ERREUR_MONTANT, fuseauDe, jourCourt, lireEuros, majuscule, montantSigne, NBSP, Onglets, pluriel, pourcent, Refus, Trait } from "./commun";
import { Charges, ChargesQuiReviennent } from "./DepensesCharges";
import type { Factures, Resultat, Seuil, Tresorerie } from "./formes";

const ONGLETS = [["resultat", "Résultat du mois"], ["charges", "Charges"], ["recurrentes", "Charges qui reviennent"], ["seuil", "Seuil de rentabilité"], ["tresorerie", "Trésorerie"], ["factures", "Factures"]] as const;
type Onglet = (typeof ONGLETS)[number][0];
export const HT = "Montants hors taxes.";

export function Depenses() {
  const { etablissement, peut } = useEtablissement();
  const [params, setParams] = useSearchParams();
  const courant = aujourdhuiDans(fuseauDe(etablissement)).slice(0, 7);
  const demande = params.get("mois");
  const mois = demande && /^\d{4}-(0[1-9]|1[0-2])$/.test(demande) ? demande : courant;
  const liste = ONGLETS.filter(([k]) => k !== "recurrentes" || peut("depenses.voir"));
  const onglet: Onglet = liste.find(([k]) => k === params.get("onglet"))?.[0] ?? "resultat";
  const changer = (fn: (p: URLSearchParams) => void) => setParams((p) => { const n = new URLSearchParams(p); fn(n); return n; }, { replace: true });
  const parMois = onglet !== "recurrentes" && onglet !== "tresorerie";

  return (
    <>
      <Tete titre="Dépenses" sous="Ce qui sort, et ce qu’il reste" />
      <Onglets liste={liste} actif={onglet} onChoix={(k) => changer((p) => p.set("onglet", k))} nom="Dépenses" />
      {parMois && (
        <div className="qt-mois">
          <button type="button" className="fd-round" aria-label="Mois précédent" onClick={() => changer((p) => p.set("mois", decalerMois(mois, -1)))}><Ic i={ChevronLeft} /></button>
          <h2 className="fd-section-title qt-mois-nom" aria-live="polite">{majuscule(ecrireMois(mois))}</h2>
          <button type="button" className="fd-round" aria-label="Mois suivant" onClick={() => changer((p) => p.set("mois", decalerMois(mois, 1)))}><Ic i={ChevronRight} /></button>
          {mois !== courant && <button type="button" className="fd-btn fd-btn--small" onClick={() => changer((p) => p.delete("mois"))}>Revenir au mois en cours</button>}
        </div>
      )}
      {onglet === "resultat" && <ResultatEcran mois={mois} />}
      {onglet === "charges" && <Charges mois={mois} />}
      {onglet === "recurrentes" && <ChargesQuiReviennent />}
      {onglet === "seuil" && <SeuilEcran mois={mois} />}
      {onglet === "tresorerie" && <TresorerieEcran />}
      {onglet === "factures" && <FacturesEcran mois={mois} />}
    </>
  );
}

const SOURCES_PERSONNEL = { saisie: "Paie saisie", planning: "Coût du planning", aucune: "Aucune donnée de personnel" } as const;

// ---------- Le résultat du mois

function ResultatEcran({ mois }: { mois: string }) {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<Resultat>("GET", `${base}/depenses/resultat?mois=${mois}`), [base, mois]);
  const [paie, setPaie] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="le résultat du mois" />;
  if (etat.phase === "chargement") return <Attente quoi="du résultat" />;
  const r = etat.donnees, l = r.lignes;
  const sansRien = l.ventes.montant === 0 && l.matieres.montant === 0 && l.personnel.montant === 0 && l.autresCharges.montant === 0;
  const retirerPaie = async () => {
    setOccupe(true); setRefus(null);
    try { await api("PUT", `${base}/depenses/personnel/${mois}`, { montant: null }); await recharger(); dire("La paie saisie est retirée : le coût du planning reprend."); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
  };

  return (
    <div className="st-col st-col--large qt-resultat">
      <Avertissement ton="warning" titre="Un outil de pilotage">{r.avertissement}</Avertissement>
      {sansRien ? <Vide icone={Wallet} pastel={5} titre={`Rien à compter en ${ecrireMois(mois)}`}>Ni ventes, ni achats, ni charges ce mois-ci. Saisissez vos charges dans l’onglet Charges, ou choisissez un autre mois.</Vide> : (
        <>
          <div className="qt-chiffres">
            <div className="fd-kpi"><span>Ventes hors taxes</span><b>{ecrireMontant(l.ventes.montant)}</b></div>
            <div className="fd-kpi"><span>{r.resultat >= 0 ? "Bénéfice du mois" : "Perte du mois"}</span><b>{ecrireMontant(r.resultat)}</b></div>
            <div className="fd-kpi"><span>Marge</span><b>{r.margePourcent === null ? "Sans ventes" : pourcent(r.margePourcent * 10)}</b></div>
          </div>
          <section aria-label="Le détail du mois">
            <div className="fd-section-header"><h2>Le détail</h2></div>
            <div role="list">
              <div className="fd-row" role="listitem"><span className="fd-row-main"><span className="fd-row-title">Ventes</span><span className="fd-row-sub">{pluriel(l.ventes.additions, "addition", "additions")} · toutes taxes {ecrireMontant(l.ventes.ttc)}, dont TVA {ecrireMontant(l.ventes.tva)}</span></span><span className="fd-row-end">{ecrireMontant(l.ventes.montant)}</span></div>
              <div className="fd-row" role="listitem"><span className="fd-row-main"><span className="fd-row-title">Matières premières</span><span className="fd-row-sub">{pluriel(l.matieres.livraisons.length, "livraison reçue", "livraisons reçues")}</span></span><span className="fd-row-end">− {ecrireMontant(l.matieres.montant)}</span></div>
              <div className="fd-row" role="listitem">
                <span className="fd-row-main"><span className="fd-row-title">Personnel</span><span className="fd-row-sub st-sub-souple">{SOURCES_PERSONNEL[l.personnel.source]}</span></span>
                <span className="fd-row-end">− {ecrireMontant(l.personnel.montant)}</span>
              </div>
              <div className="fd-row" role="listitem"><span className="fd-row-main"><span className="fd-row-title">Autres charges</span><span className="fd-row-sub">{pluriel(l.autresCharges.parCategorie.length, "catégorie", "catégories")}</span></span><span className="fd-row-end">− {ecrireMontant(l.autresCharges.montant)}</span></div>
              <div className="fd-row qt-total" role="listitem"><span className="fd-row-main"><span className="fd-row-title">{r.resultat >= 0 ? "Bénéfice" : "Perte"}</span></span><span className="fd-row-end">{ecrireMontant(r.resultat)}</span></div>
            </div>
            <Refus>{refus}</Refus>
            {peut("depenses.saisir") && (
              <div className="st-line qt-sous-actions">
                <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setPaie(true)}><Ic i={Pencil} />Saisir la paie du mois</button>
                {l.personnel.source === "saisie" && <Bouton classe="fd-btn--small fd-btn--secondary" occupe={occupe} onClick={() => void retirerPaie()}>Revenir au coût du planning</Bouton>}
              </div>
            )}
            {l.personnel.sansTaux.length > 0 && <p className="fd-caption st-note">Le coût du planning ne compte pas ces personnes, faute de taux horaire : {l.personnel.sansTaux.join(", ")}.</p>}
          </section>

          {l.autresCharges.parCategorie.length > 0 && (
            <section aria-label="Autres charges par catégorie">
              <div className="fd-section-header"><h2>Autres charges par catégorie</h2></div>
              <div role="list">{l.autresCharges.parCategorie.map((c) => (
                <div className="fd-row" role="listitem" key={c.categorieId}>
                  <span className="fd-row-main"><span className="fd-row-title">{c.categorie}</span><span className="fd-row-sub">{c.sorte === "fixe" ? "Charge fixe" : "Charge variable"} · {pluriel(c.lignes.length, "ligne", "lignes")}</span></span>
                  <span className="fd-row-end">{ecrireMontant(c.montant)}</span>
                </div>
              ))}</div>
            </section>
          )}
          {l.matieres.livraisons.length > 0 && (
            <details className="qt-details">
              <summary>Voir les livraisons du mois</summary>
              <div role="list">{l.matieres.livraisons.map((x) => (
                <div className="fd-row" role="listitem" key={x.commandeId}>
                  <span className="fd-row-main"><span className="fd-row-title">{x.fournisseur} · commande n°{NBSP}{x.numero}</span><span className="fd-row-sub">Reçue le {ecrireDate(x.jour)}{x.facture?.numero ? ` · facture ${x.facture.numero}` : ""}</span></span>
                  <span className="fd-row-end">{ecrireMontant(x.total)}</span>
                </div>
              ))}</div>
            </details>
          )}
        </>
      )}
      {paie && <Paie mois={mois} courant={l.personnel.source === "saisie" ? l.personnel.montant : null} onFermer={() => setPaie(false)} onFait={async () => { await recharger(); dire("La paie du mois est enregistrée."); }} />}
    </div>
  );
}

function Paie({ mois, courant, onFermer, onFait }: { mois: string; courant: number | null; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [texte, setTexte] = useState(enSaisie(courant));
  const [erreur, setErreur] = useState<string>();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const v = lireEuros(texte);
    if (v === "erreur" || v === null) return setErreur(v === null ? "Écrivez le coût du personnel du mois." : ERREUR_MONTANT);
    setOccupe(true); setRefus(null);
    try { await api("PUT", `${base}/depenses/personnel/${mois}`, { montant: v }); onFermer(); await onFait(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Paie de ${ecrireMois(mois)}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer la paie</Bouton></>}>
      <p className="fd-caption">Le coût réel du personnel (salaires et charges patronales), quand vous le connaissez mieux que le planning. {HT}</p>
      <Champ id="paie-montant" libelle="Coût du personnel, en €" valeur={texte} onChange={(v) => { setTexte(v); setErreur(undefined); }} erreur={erreur} inputMode="decimal" autoComplete="off" autoFocus />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Le seuil de rentabilité

function SeuilEcran({ mois }: { mois: string }) {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<Seuil>("GET", `${base}/depenses/seuil?mois=${mois}`), [base, mois]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="le seuil de rentabilité" />;
  if (etat.phase === "chargement") return <Attente quoi="du seuil" lignes={3} />;
  const s = etat.donnees;
  return (
    <div className="st-col st-col--large qt-seuil">
      <Avertissement ton="warning" titre="Un outil de pilotage">{s.avertissement}</Avertissement>
      {!s.calculable ? (
        <Vide icone={Landmark} pastel={5} titre="Seuil pas encore calculable">{s.raison}</Vide>
      ) : (
        <>
          <p className="qt-phrase">
            <span className={`fd-tag fd-tag--${s.position === "au-dessus" ? "positive" : "warning"}`}>{s.position === "au-dessus" ? "Au-dessus du seuil" : "En dessous du seuil"}</span>{" "}
            À ce jour, vos ventes sont de {ecrireMontant(s.ventes)} pour un seuil de {ecrireMontant(s.seuilAuJour)} : {s.ecart >= 0 ? `${ecrireMontant(s.ecart)} d’avance` : `${ecrireMontant(-s.ecart)} de retard`}.
          </p>
          <div className="qt-chiffres">
            <div className="fd-kpi"><span>Ventes jusqu’à aujourd’hui</span><b>{ecrireMontant(s.ventes)}</b></div>
            <div className="fd-kpi"><span>Seuil à ce jour</span><b>{ecrireMontant(s.seuilAuJour)}</b></div>
            <div className="fd-kpi"><span>Seuil du mois entier</span><b>{ecrireMontant(s.seuilMois)}</b></div>
            <div className="fd-kpi"><span>Ventes en fin de mois, à ce rythme</span><b>{ecrireMontant(s.projectionFinDeMois)}</b></div>
          </div>
          <p className="fd-caption">
            Le seuil est le chiffre d’affaires qui couvre vos charges fixes ({ecrireMontant(s.chargesFixes)}, personnel compris). Sur {pluriel(s.joursEcoules, "jour écoulé", "jours écoulés")} sur {s.joursDuMois}, chaque euro vendu laisse {pourcent(s.margeSurCoutsVariablesPermille)} une fois les matières et charges variables payées.
          </p>
        </>
      )}
    </div>
  );
}

// ---------- La trésorerie

function TresorerieEcran() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const large = useLarge();
  const [semaines, setSemaines] = useState(8);
  const [etat, recharger] = useCharge(() => api<Tresorerie>("GET", `${base}/depenses/tresorerie?semaines=${semaines}`), [base, semaines]);
  const [solde, setSolde] = useState(false);
  const peutRegler = peut("depenses.regler");
  const fenetre = solde && <Solde onFermer={() => setSolde(false)} onFait={async () => { await recharger(); dire("Le solde est enregistré."); }} />;

  if (etat.phase === "erreur") {
    if (etat.erreur instanceof ErreurApi && etat.erreur.code === "solde-manquant") return (
      <>
        <Vide icone={Landmark} pastel={5} titre="Indiquez d’abord votre solde en banque"
          actions={peutRegler ? <Bouton classe="fd-btn--inline" onClick={() => setSolde(true)}>Indiquer le solde</Bouton> : undefined}>
          {(etat.erreur as ErreurApi).message}{peutRegler ? "" : " Demandez au gérant de le faire."}
        </Vide>
        {fenetre}
      </>
    );
    return <Echec erreur={etat.erreur} recharger={recharger} quoi="la trésorerie" />;
  }
  if (etat.phase === "chargement") return <Attente quoi="de la trésorerie" />;
  const t = etat.donnees;
  return (
    <div className="st-col st-col--large qt-treso">
      <Avertissement ton="warning" titre="Une prévision simple">{t.avertissement}</Avertissement>
      {t.soldeAncien && <Avertissement ton="warning" titre="Le solde est ancien">Il date du {t.soldeLe ? ecrireDate(t.soldeLe) : "jour inconnu"} : mettez-le à jour pour une prévision juste.</Avertissement>}
      {t.premiereSemaineNegative && <Avertissement ton="warning" titre="Le solde passe sous zéro">À ce rythme, il devient négatif la semaine du {ecrireDate(t.premiereSemaineNegative)}. Revoyez vos achats, vos charges ou prévoyez un apport.</Avertissement>}
      <div className="qt-chiffres">
        <div className="fd-kpi"><span>Solde de départ{t.soldeLe ? `, au ${jourCourt(t.soldeLe)}` : ""}</span><b>{ecrireMontant(t.soldeDepart)}</b></div>
        <div className="fd-kpi"><span>Solde dans {pluriel(t.semaines.length, "semaine", "semaines")}</span><b>{ecrireMontant(t.semaines[t.semaines.length - 1]?.soldeFin ?? t.soldeDepart)}</b></div>
        <div className="fd-kpi"><span>Ventes par semaine, en moyenne</span><b>{ecrireMontant(t.base.ventesHebdo)}</b></div>
      </div>
      <div className="st-line">
        <label className="qt-semaines">Horizon <select className="fd-input" value={semaines} onChange={(e) => setSemaines(Number(e.target.value))}>{[4, 8, 13, 26].map((n) => <option key={n} value={n}>{n} semaines</option>)}</select></label>
        {peutRegler && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setSolde(true)}><Ic i={Pencil} />Changer le solde</button>}
      </div>
      <section aria-label="Semaine par semaine">
        <div className="fd-section-header"><h2>Semaine par semaine</h2></div>
        {large ? (
          <table className="fd-table st-table">
            <thead><tr><th>Semaine</th><th className="is-num">Entrées</th><th className="is-num">Sorties</th><th className="is-num">Solde en fin de semaine</th></tr></thead>
            <tbody>{t.semaines.map((s) => (
              <tr key={s.du}>
                <td>{jourCourt(s.du)} au {jourCourt(s.au)}{s.echeances.length > 0 && <span className="fd-caption"><br />{s.echeances.map((e) => `${e.libelle} ${ecrireMontant(e.montant)}`).join(" ; ")}</span>}</td>
                <td className="is-num">{ecrireMontant(s.entrees)}</td><td className="is-num">{ecrireMontant(s.sorties.total)}</td>
                <td className="is-num is-strong">{ecrireMontant(s.soldeFin)}{s.soldeFin < 0 && <span className="fd-tag fd-tag--alert qt-negatif">Négatif</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        ) : (
          <div role="list">{t.semaines.map((s) => (
            <div className="fd-row" role="listitem" key={s.du}>
              <span className="fd-row-main">
                <span className="fd-row-title">{jourCourt(s.du)} au {jourCourt(s.au)}</span>
                <span className="fd-row-sub st-sub-souple">Entrées {ecrireMontant(s.entrees)}, sorties {ecrireMontant(s.sorties.total)}{s.echeances.length > 0 && ` dont ${s.echeances.map((e) => e.libelle).join(", ")}`}</span>
                {s.soldeFin < 0 && <span className="fd-tag fd-tag--alert qt-etat">Solde négatif</span>}
              </span>
              <span className="fd-row-end">{ecrireMontant(s.soldeFin)}</span>
            </div>
          ))}</div>
        )}
        <p className="fd-caption st-note">Les ventes et les achats sont la moyenne des {t.base.semainesObservees} dernières semaines, hors taxes. {t.base.personnelSource === "saisie" ? "Le personnel vient de la paie saisie." : "Le personnel vient du coût du planning."}</p>
      </section>
      {fenetre}
    </div>
  );
}

function Solde({ onFermer, onFait }: { onFermer: () => void; onFait: () => Promise<void> }) {
  const { base, etablissement } = useEtablissement();
  const [texte, setTexte] = useState("");
  const [le, setLe] = useState(aujourdhuiDans(fuseauDe(etablissement)));
  const [erreur, setErreur] = useState<string>();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const v = lireEuros(texte, true);
    if (v === "erreur" || v === null) return setErreur(v === null ? "Écrivez le solde de votre compte." : ERREUR_MONTANT);
    setOccupe(true); setRefus(null);
    try { await api("PUT", `${base}/depenses/solde`, { solde: v, le }); onFermer(); await onFait(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Solde du compte en banque" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer le solde</Bouton></>}>
      <p className="fd-caption">La prévision part de ce solde. Mettez un signe moins s’il est à découvert.</p>
      <Champ id="solde-montant" libelle="Solde, en €" valeur={texte} onChange={(v) => { setTexte(v); setErreur(undefined); }} erreur={erreur} inputMode="text" autoComplete="off" autoFocus />
      <Champ id="solde-le" libelle="À la date du" type="date" valeur={le} onChange={setLe} />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Les factures de fournisseurs, reprises des Achats

function FacturesEcran({ mois }: { mois: string }) {
  const { base } = useEtablissement();
  const du = `${mois}-01`, au = `${decalerMois(mois, 1)}-01`;
  const fin = new Date(new Date(`${au}T12:00:00Z`).getTime() - 86_400_000).toISOString().slice(0, 10);
  const [etat, recharger] = useCharge(() => api<Factures>("GET", `${base}/depenses/factures?du=${du}&au=${fin}`), [base, mois]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les factures" />;
  if (etat.phase === "chargement") return <Attente quoi="des factures" />;
  const f = etat.donnees, max = Math.max(1, ...f.factures.map((x) => x.montant ?? 0));
  if (f.factures.length === 0) return <Vide icone={Wallet} pastel={5} titre={`Aucune facture en ${ecrireMois(mois)}`}>Les factures saisies dans les Achats apparaissent ici d’elles-mêmes, sans ressaisie.</Vide>;
  return (
    <div className="st-col st-col--large qt-factures">
      <p className="fd-caption">{pluriel(f.factures.length, "facture", "factures")} pour {ecrireMontant(f.total)}. {HT} Reprises des Achats.</p>
      <div role="list">{f.factures.map((x) => (
        <div className="fd-row" role="listitem" key={x.commandeId}>
          <span className="fd-row-main">
            <span className="fd-row-title">{x.fournisseur}{x.numero ? ` · facture ${x.numero}` : ""}</span>
            <span className="fd-row-sub st-sub-souple">{x.date ? ecrireDate(x.date) : "Sans date"} · commande n°{NBSP}{x.commande} · reçu pour {ecrireMontant(x.recu)}{x.ecart !== null && x.ecart !== 0 ? ` · écart de ${montantSigne(x.ecart)} avec la livraison` : ""}</span>
            <Trait part={(x.montant ?? 0) / max} />
          </span>
          <span className="fd-row-end">{x.montant === null ? "Sans montant" : ecrireMontant(x.montant)}</span>
        </div>
      ))}</div>
    </div>
  );
}
