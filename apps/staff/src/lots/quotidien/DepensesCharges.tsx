/** Dépenses : les charges d'un mois, les charges qui reviennent (loyer, énergie…) et les catégories. Montants hors taxes. */
import { ecrireMontant } from "@feedy/core";
import { Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { useState } from "react";
import { adressePhoto, api, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, aujourdhuiDans, Avertissement, ChampPhoto, Echec, ecrireDate, ecrireMois, enSaisie, ERREUR_ENTIER, ERREUR_MONTANT, fuseauDe, Interrupteur, jourCourt, lireEntier, lireEuros, Refus, Selection } from "./commun";
import type { CategorieCharge, ChargesDuMois, Frequence, Recurrente, SorteCharge } from "./formes";

const FREQUENCES: Record<Frequence, string> = { mensuelle: "Chaque mois", trimestrielle: "Chaque trimestre", annuelle: "Chaque année" };
const SORTES: Record<SorteCharge, string> = { fixe: "Fixe", variable: "Variable" };

// ---------- Les charges du mois

export function Charges({ mois }: { mois: string }) {
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ChargesDuMois>("GET", `${base}/depenses/charges?mois=${mois}`), [base, mois]);
  const [categories] = useCharge(() => api<CategorieCharge[]>("GET", `${base}/depenses/categories`), [base]);
  const [ajout, setAjout] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const peutSaisir = peut("depenses.saisir");
  const aujourdhui = aujourdhuiDans(fuseauDe(etablissement));

  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les charges" />;
  if (etat.phase === "chargement") return <Attente quoi="des charges" />;
  const c = etat.donnees;

  const supprimer = async (id: string, libelle: string) => {
    setRefus(null);
    try {
      await api("DELETE", `${base}/depenses/charges/${id}`); await recharger();
      dire(`${libelle} est retirée du mois.`, { action: { libelle: "Annuler", faire: () => { void (async () => { try { await api("POST", `${base}/depenses/charges/${id}/restaurer`); await recharger(); } catch (e) { setRefus(messageDe(e)); } })(); } } });
    } catch (e) { setRefus(messageDe(e)); }
  };

  return (
    <div className="st-col st-col--large qt-charges">
      <div className="st-line qt-entete">
        <p className="fd-caption qt-grow">Hors taxes. Les charges qui reviennent entrent d’elles-mêmes dans le mois.</p>
        {peutSaisir && <button type="button" className="fd-btn fd-btn--small fd-btn--inline" onClick={() => setAjout(true)}><Ic i={Plus} />Saisir une charge</button>}
      </div>
      <div className="qt-chiffres">
        <div className="fd-kpi"><span>Total du mois</span><b>{ecrireMontant(c.total)}</b></div>
        <div className="fd-kpi"><span>Charges fixes</span><b>{ecrireMontant(c.fixes)}</b></div>
        <div className="fd-kpi"><span>Charges variables</span><b>{ecrireMontant(c.variables)}</b></div>
      </div>
      <Refus>{refus}</Refus>
      {c.charges.length === 0 ? (
        <Vide icone={Plus} pastel={5} titre={`Aucune charge en ${ecrireMois(mois)}`}
          actions={peutSaisir ? <button type="button" className="fd-btn fd-btn--inline" onClick={() => setAjout(true)}>Saisir une charge</button> : undefined}>
          Saisissez une facture d’électricité, un loyer, un abonnement : elle compte tout de suite dans le résultat du mois.
        </Vide>
      ) : (
        <div role="list">{c.charges.map((x) => (
          <div className="fd-row" role="listitem" key={`${x.origine}-${x.id}-${x.jour}`}>
            <span className="fd-row-main">
              <span className="fd-row-title">{x.libelle}</span>
              <span className="fd-row-sub st-sub-souple">{x.categorie} · {SORTES[x.sorte].toLowerCase()} · {jourCourt(x.jour)}{x.origine === "recurrente" ? " · charge qui revient" : ""}</span>
            </span>
            <span className="fd-row-end">{ecrireMontant(x.montant)}</span>
            {peutSaisir && x.origine === "saisie" && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => void supprimer(x.id, x.libelle)} aria-label={`Retirer ${x.libelle}`}><Ic i={Trash2} />Retirer</button>}
          </div>
        ))}</div>
      )}
      {ajout && <ChargeFenetre categories={categories.phase === "pret" ? categories.donnees.filter((k) => k.actif) : []} jourParDefaut={aujourdhui.startsWith(mois) ? aujourdhui : `${mois}-01`} onFermer={() => setAjout(false)} onFait={async () => { await recharger(); dire("La charge est saisie."); }} />}
    </div>
  );
}

function ChargeFenetre({ categories, jourParDefaut, onFermer, onFait }: { categories: CategorieCharge[]; jourParDefaut: string; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [categorie, setCategorie] = useState(""), [libelle, setLibelle] = useState(""), [montant, setMontant] = useState(""), [jour, setJour] = useState(jourParDefaut);
  const [justificatif, setJustificatif] = useState<string | null>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const e: Record<string, string> = {}, m = lireEuros(montant);
    if (!categorie) e.categorie = "Choisissez une catégorie.";
    if (!libelle.trim()) e.libelle = "Écrivez ce que c’est : « Facture d’électricité d’octobre »…";
    if (m === null || m === "erreur") e.montant = m === null ? "Écrivez le montant hors taxes." : ERREUR_MONTANT;
    if (!jour) e.jour = "Indiquez la date.";
    setErreurs(e);
    if (Object.keys(e).length) return;
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/depenses/charges`, { categorieId: categorie, libelle: libelle.trim(), montant: m, jour, ...(justificatif && { justificatif }) }); onFermer(); await onFait(); }
    catch (er) { setRefus(messageDe(er)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Saisir une charge" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Saisir la charge</Bouton></>}>
      <Selection id="ch-cat" libelle="Catégorie" valeur={categorie} onChange={(v) => { setCategorie(v); setErreurs({}); }} erreur={erreurs.categorie}>
        <option value="">Choisir une catégorie</option>
        {categories.map((k) => <option key={k.id} value={k.id}>{k.nom} ({SORTES[k.sorte].toLowerCase()})</option>)}
      </Selection>
      <Champ id="ch-libelle" libelle="Libellé" valeur={libelle} onChange={(v) => { setLibelle(v); setErreurs({}); }} erreur={erreurs.libelle} autoComplete="off" />
      <div className="qt-deux">
        <Champ id="ch-montant" libelle="Montant hors taxes, en €" valeur={montant} onChange={(v) => { setMontant(v); setErreurs({}); }} erreur={erreurs.montant} inputMode="decimal" autoComplete="off" />
        <Champ id="ch-jour" libelle="Date" type="date" valeur={jour} onChange={(v) => { setJour(v); setErreurs({}); }} erreur={erreurs.jour} />
      </div>
      <ChampPhoto valeur={justificatif} onChange={setJustificatif} libelle="Photo de la facture (facultatif)" />
      {justificatif && <a className="fd-caption" href={adressePhoto(justificatif)} target="_blank" rel="noreferrer">Voir la photo déposée</a>}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Les charges qui reviennent, et les catégories

export function ChargesQuiReviennent() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [recurrentes, categories] = await Promise.all([api<Recurrente[]>("GET", `${base}/depenses/recurrentes`), api<CategorieCharge[]>("GET", `${base}/depenses/categories`)]);
    return { recurrentes, categories };
  }, [base]);
  const [fenetre, setFenetre] = useState<{ r: Recurrente | null } | null>(null);
  const [categorie, setCategorie] = useState<{ k: CategorieCharge | null } | null>(null);
  const peutRegler = peut("depenses.regler");

  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les charges qui reviennent" />;
  if (etat.phase === "chargement") return <Attente quoi="des charges" />;
  const { recurrentes, categories } = etat.donnees;
  const nomCategorie = (id: string) => categories.find((k) => k.id === id)?.nom ?? "Sans catégorie";

  return (
    <div className="st-col st-col--large qt-recurrentes">
      <section aria-label="Charges qui reviennent">
        <div className="fd-section-header"><h2>Charges qui reviennent</h2>{peutRegler && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ r: null })}><Ic i={Plus} />Ajouter une charge qui revient</button>}</div>
        {recurrentes.length === 0 ? (
          <Vide icone={Repeat} pastel={5} titre="Aucune charge qui revient">Le loyer, l’énergie, l’assurance ou un abonnement entrent d’eux-mêmes dans chaque mois concerné, sans ressaisie.</Vide>
        ) : (
          <div role="list">{recurrentes.map((r) => (
            <div className="fd-row" role="listitem" key={r.id}>
              <span className="fd-row-main">
                <span className="fd-row-title">{r.libelle}{!r.actif && <span className="fd-tag"> Arrêtée</span>}</span>
                <span className="fd-row-sub st-sub-souple">{nomCategorie(r.categorieId)} · {FREQUENCES[r.frequence].toLowerCase()}, le {r.jourDuMois} · depuis le {ecrireDate(r.debut)}{r.fin ? ` jusqu’au ${ecrireDate(r.fin)}` : ""}</span>
              </span>
              <span className="fd-row-end">{ecrireMontant(r.montant)}</span>
              {peutRegler && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setFenetre({ r })} aria-label={`Modifier ${r.libelle}`}><Ic i={Pencil} />Modifier</button>}
            </div>
          ))}</div>
        )}
        <p className="fd-caption st-note">Montants hors taxes.</p>
      </section>

      <section aria-label="Catégories de charges">
        <div className="fd-section-header"><h2>Catégories</h2>{peutRegler && <button type="button" className="fd-btn fd-btn--small" onClick={() => setCategorie({ k: null })}><Ic i={Plus} />Ajouter une catégorie</button>}</div>
        <p className="fd-caption">Une charge fixe est la même chaque mois (loyer) ; une charge variable suit l’activité (énergie, entretien). Le seuil de rentabilité s’appuie sur cette différence.</p>
        <div role="list">{categories.map((k) => (
          <div className="fd-row" role="listitem" key={k.id}>
            <span className="fd-row-main"><span className="fd-row-title">{k.nom}{!k.actif && <span className="fd-tag"> Désactivée</span>}</span><span className="fd-row-sub">Charge {SORTES[k.sorte].toLowerCase()}</span></span>
            {peutRegler && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setCategorie({ k })} aria-label={`Modifier la catégorie ${k.nom}`}><Ic i={Pencil} />Modifier</button>}
          </div>
        ))}</div>
        {!peutRegler && <Avertissement>Seul le gérant, ou une personne à qui il a donné le droit, règle les charges qui reviennent et les catégories.</Avertissement>}
      </section>

      {fenetre && <RecurrenteFenetre r={fenetre.r} categories={categories.filter((k) => k.actif || k.id === fenetre.r?.categorieId)} onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("La charge qui revient est enregistrée."); }} />}
      {categorie && <CategorieFenetre k={categorie.k} onFermer={() => setCategorie(null)} onFait={async () => { await recharger(); dire("La catégorie est enregistrée."); }} />}
    </div>
  );
}

function RecurrenteFenetre({ r, categories, onFermer, onFait }: { r: Recurrente | null; categories: CategorieCharge[]; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base, etablissement } = useEtablissement();
  const [categorie, setCategorie] = useState(r?.categorieId ?? ""), [libelle, setLibelle] = useState(r?.libelle ?? ""), [montant, setMontant] = useState(enSaisie(r?.montant ?? null));
  const [frequence, setFrequence] = useState<Frequence>(r?.frequence ?? "mensuelle"), [jourDuMois, setJourDuMois] = useState(String(r?.jourDuMois ?? 1));
  const [debut, setDebut] = useState(r?.debut ?? aujourdhuiDans(fuseauDe(etablissement)).slice(0, 7) + "-01"), [fin, setFin] = useState(r?.fin ?? "");
  const [actif, setActif] = useState(r?.actif ?? true);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const e: Record<string, string> = {}, m = lireEuros(montant), j = lireEntier(jourDuMois);
    if (!r && !categorie) e.categorie = "Choisissez une catégorie.";
    if (!libelle.trim()) e.libelle = "Écrivez ce que c’est : « Loyer du local »…";
    if (m === null || m === "erreur") e.montant = m === null ? "Écrivez le montant hors taxes." : ERREUR_MONTANT;
    if (j === null || j === "erreur") e.jour = j === null ? "Indiquez le jour du mois." : ERREUR_ENTIER; else if (j < 1 || j > 28) e.jour = "Le jour va de 1 à 28, pour que chaque mois l’ait.";
    if (!debut) e.debut = "Indiquez la date de début.";
    if (fin && debut && fin < debut) e.fin = "La fin doit être après le début.";
    setErreurs(e);
    if (Object.keys(e).length) return;
    setOccupe(true); setRefus(null);
    try {
      if (r) await api("PATCH", `${base}/depenses/recurrentes/${r.id}`, { libelle: libelle.trim(), montant: m, frequence, jourDuMois: j, fin: fin || null, actif });
      else await api("POST", `${base}/depenses/recurrentes`, { categorieId: categorie, libelle: libelle.trim(), montant: m, frequence, jourDuMois: j, debut, ...(fin && { fin }) });
      onFermer(); await onFait();
    } catch (er) { setRefus(messageDe(er)); setOccupe(false); }
  };
  return (
    <Fenetre titre={r ? `Modifier ${r.libelle}` : "Ajouter une charge qui revient"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer la charge</Bouton></>}>
      {!r && (
        <Selection id="rec-cat" libelle="Catégorie" valeur={categorie} onChange={(v) => { setCategorie(v); setErreurs({}); }} erreur={erreurs.categorie}>
          <option value="">Choisir une catégorie</option>
          {categories.map((k) => <option key={k.id} value={k.id}>{k.nom} ({SORTES[k.sorte].toLowerCase()})</option>)}
        </Selection>
      )}
      <Champ id="rec-libelle" libelle="Libellé" valeur={libelle} onChange={(v) => { setLibelle(v); setErreurs({}); }} erreur={erreurs.libelle} autoComplete="off" />
      <div className="qt-deux">
        <Champ id="rec-montant" libelle="Montant hors taxes, en €" valeur={montant} onChange={(v) => { setMontant(v); setErreurs({}); }} erreur={erreurs.montant} inputMode="decimal" autoComplete="off" />
        <Selection id="rec-freq" libelle="Fréquence" valeur={frequence} onChange={(v) => setFrequence(v as Frequence)}>
          {(Object.keys(FREQUENCES) as Frequence[]).map((f) => <option key={f} value={f}>{FREQUENCES[f]}</option>)}
        </Selection>
        <Champ id="rec-jour" libelle="Jour du mois" valeur={jourDuMois} onChange={(v) => { setJourDuMois(v); setErreurs({}); }} erreur={erreurs.jour} inputMode="numeric" autoComplete="off" />
        <Champ id="rec-debut" libelle="Début" type="date" valeur={debut} onChange={(v) => { setDebut(v); setErreurs({}); }} erreur={erreurs.debut} disabled={!!r} />
        <Champ id="rec-fin" libelle="Fin (facultatif)" type="date" valeur={fin} onChange={(v) => { setFin(v); setErreurs({}); }} erreur={erreurs.fin} />
      </div>
      {r && <Interrupteur id="rec-actif" libelle="Charge active" aide="Arrêtée, elle n’entre plus dans les mois à venir." coche={actif} onChange={setActif} />}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function CategorieFenetre({ k, onFermer, onFait }: { k: CategorieCharge | null; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState(k?.nom ?? ""), [sorte, setSorte] = useState<SorteCharge>(k?.sorte ?? "fixe"), [actif, setActif] = useState(k?.actif ?? true);
  const [erreur, setErreur] = useState<string>();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!nom.trim()) return setErreur("Donnez un nom à la catégorie : « Loyer », « Énergie »…");
    setOccupe(true); setRefus(null);
    try {
      if (k) await api("PATCH", `${base}/depenses/categories/${k.id}`, { nom: nom.trim(), sorte, actif }); else await api("POST", `${base}/depenses/categories`, { nom: nom.trim(), sorte });
      onFermer(); await onFait();
    } catch (er) { setRefus(messageDe(er)); setOccupe(false); }
  };
  return (
    <Fenetre titre={k ? `Modifier ${k.nom}` : "Ajouter une catégorie"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer la catégorie</Bouton></>}>
      <Champ id="cat-nom" libelle="Nom" valeur={nom} onChange={(v) => { setNom(v); setErreur(undefined); }} erreur={erreur} autoComplete="off" autoFocus />
      <Selection id="cat-sorte" libelle="Sorte de charge" valeur={sorte} onChange={(v) => setSorte(v as SorteCharge)} aide="Fixe : identique chaque mois. Variable : elle suit l’activité.">
        <option value="fixe">Fixe</option><option value="variable">Variable</option>
      </Selection>
      {k && <Interrupteur id="cat-actif" libelle="Catégorie active" aide="Désactivée, elle ne se propose plus pour de nouvelles charges ; les charges existantes sont conservées." coche={actif} onChange={setActif} />}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
