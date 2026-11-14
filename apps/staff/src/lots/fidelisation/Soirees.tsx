/** Soirées à thème (A18) : la liste et la création d'une soirée, le pointage à l'entrée. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { PartyPopper, Plus, ScanLine, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Echec, ecrireHeure, ecrireInstant, entierDe, fuseauDe, NBSP, pluriel, Refus, Zone, depuisChamp } from "./commun";
import type { BilletValide, EtatSoiree, SoireeLigne, SoireeSaisie } from "./formes";

export const ETATS_SOIREE: Record<EtatSoiree, [string, string]> = { brouillon: ["Brouillon", ""], publiee: ["En vente", "fd-status--positive"], annulee: ["Annulée", "fd-status--alert"] };

export function Soirees() {
  const { base, peut, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const [etat, recharger] = useCharge(() => api<SoireeLigne[]>("GET", `${base}/soirees`), [base]);
  const [creation, setCreation] = useState(false);
  const navigate = useNavigate();
  const dire = useDire();

  const actions = <>
    {peut("soirees.valider") && <Link className="fd-btn fd-btn--secondary fd-btn--small" to="/soirees/entree"><Ic i={ScanLine} />Pointer à l’entrée</Link>}
    {peut("soirees.gerer") && <Bouton classe="fd-btn--small" onClick={() => setCreation(true)}><Ic i={Plus} />Créer une soirée</Bouton>}
  </>;
  if (etat.phase === "erreur") return <><Tete titre="Soirées" /><Echec erreur={etat.erreur} recharger={recharger} quoi="les soirées" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Soirées" sous="Chargement des soirées" /><Attente quoi="des soirées" /></>;
  const ss = etat.donnees;
  const aVenir = ss.filter((s) => s.etat !== "annulee" && new Date(s.debut).getTime() >= Date.now() - 6 * 3_600_000).reverse(), autres = ss.filter((s) => !aVenir.includes(s));

  return (
    <>
      <Tete titre="Soirées" sous="Des places vendues à l’avance pour un repas à thème">{actions}</Tete>
      {ss.length === 0 ? (
        <Vide icone={PartyPopper} pastel={5} titre="Aucune soirée"
          actions={peut("soirees.gerer") ? <Bouton classe="fd-btn--inline" onClick={() => setCreation(true)}>Créer une soirée</Bouton> : undefined}>
          Une soirée a une date, un menu unique, un prix par place et un nombre de places. Vos clients réservent et paient en ligne depuis une page à partager. Les billets se pointent à l’entrée.
        </Vide>
      ) : (
        <div className="st-col st-col--large fi-section">
          {aVenir.length > 0 && <Groupe titre="À venir" soirees={aVenir} fuseau={fuseau} />}
          {autres.length > 0 && <Groupe titre="Passées ou annulées" soirees={autres} fuseau={fuseau} />}
        </div>
      )}
      {creation && <CreerSoiree onFermer={() => setCreation(false)} onFaite={async (id) => { await recharger(); dire("La soirée est créée en brouillon. Publiez-la quand elle est prête."); navigate(`/soirees/${id}`); }} />}
    </>
  );
}

function Groupe({ titre, soirees, fuseau }: { titre: string; soirees: SoireeLigne[]; fuseau: string | undefined }) {
  return (
    <section aria-label={titre}>
      <div className="fd-section-header"><h2>{titre}</h2></div>
      <div role="list">
        {soirees.map((s) => {
          const [mot, classe] = ETATS_SOIREE[s.etat];
          return (
            <Link className="fd-row fi-row" role="listitem" key={s.id} to={`/soirees/${s.id}`}>
              <span className="fd-row-main">
                <span className="fd-row-title">{s.titre}</span>
                <span className="fd-row-sub">{ecrireInstant(s.debut, fuseau)} · {s.prix === 0 ? "Gratuite" : `${ecrireMontant(s.prix)} la place`}</span>
              </span>
              <span className="fd-row-end st-col fi-fin">
                <span className={`fd-status ${classe}`.trim()}>{mot}</span>
                <span className="fd-caption">{s.placesVendues}{NBSP}/{NBSP}{pluriel(s.places, "place", "places")}</span>
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

function CreerSoiree({ onFermer, onFaite }: { onFermer: () => void; onFaite: (id: string) => Promise<void> }) {
  const { base } = useEtablissement();
  const [s, setS] = useState({ titre: "", description: "", debut: "", menu: "", prix: "", places: "", finVentes: "", regle: "remboursable" as "remboursable" | "non-remboursable", limite: "" });
  const [options, setOptions] = useState<{ nom: string; supplement: string }[]>([]);
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "options" | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = <K extends keyof typeof s>(k: K, v: (typeof s)[K]) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {}, debut = depuisChamp(s.debut), places = entierDe(s.places), fin = s.finVentes ? depuisChamp(s.finVentes) : null, limite = s.limite ? depuisChamp(s.limite) : null;
    let prix = 0;
    if (!s.titre.trim()) e.titre = "Donnez un nom à la soirée.";
    if (!s.menu.trim()) e.menu = "Indiquez le menu de la soirée.";
    if (!debut || new Date(debut).getTime() <= Date.now()) e.debut = "Choisissez une date et une heure à venir.";
    try { prix = s.prix.trim() ? lireMontant(s.prix) : 0; if (prix < 0) throw new Error(); } catch { e.prix = "Indiquez le prix d’une place, par exemple 45,00. Laissez 0 si la soirée est gratuite."; }
    if (places === null || places < 1 || places > 5000) e.places = "Indiquez le nombre de places, de 1 à 5 000.";
    if (s.finVentes && (!fin || (debut && new Date(fin) > new Date(debut)))) e.finVentes = "La vente doit se terminer au plus tard au début de la soirée.";
    if (s.regle === "remboursable" && s.limite && (!limite || (debut && new Date(limite) > new Date(debut)))) e.limite = "La date limite d’annulation doit précéder la soirée.";
    const opts: { nom: string; supplement: number }[] = [];
    for (const o of options) {
      if (!o.nom.trim() && !o.supplement.trim()) continue;
      try { const sup = o.supplement.trim() ? lireMontant(o.supplement) : 0; if (!o.nom.trim() || sup < 0) throw new Error(); opts.push({ nom: o.nom.trim(), supplement: sup }); }
      catch { e.options = "Chaque option a un nom et un supplément, par exemple 8,00. Laissez 0 pour une option sans supplément."; }
    }
    if (new Set(opts.map((o) => o.nom)).size !== opts.length) e.options = "Deux options portent le même nom.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    const corps: SoireeSaisie = { titre: s.titre.trim(), description: s.description.trim() || undefined, debut: debut!, menu: s.menu.trim(), prix, places: places!, ...(fin && { finVentes: fin }), ...(opts.length && { options: opts }), regle: s.regle, ...(s.regle === "remboursable" && limite && { limiteAnnulation: limite }) };
    try { const r = await api<{ id: string }>("POST", `${base}/soirees`, corps); await onFaite(r.id); onFermer(); }
    catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Créer une soirée" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Créer la soirée</Bouton></>}>
      <div className="fd-form">
        <Champ id="so-titre" classe="is-wide" libelle="Nom de la soirée" valeur={s.titre} onChange={(v) => regler("titre", v)} erreur={erreur.titre} placeholder="Soirée truffe" autoFocus autoComplete="off" />
        <Champ id="so-debut" libelle="Début" type="datetime-local" valeur={s.debut} onChange={(v) => regler("debut", v)} erreur={erreur.debut} />
        <Champ id="so-prix" libelle="Prix d’une place, en €" inputMode="decimal" valeur={s.prix} onChange={(v) => regler("prix", v)} erreur={erreur.prix} />
        <Champ id="so-places" libelle="Nombre de places" type="number" min={1} max={5000} inputMode="numeric" valeur={s.places} onChange={(v) => regler("places", v)} erreur={erreur.places} />
        <Champ id="so-fin" libelle="Fin des ventes" type="datetime-local" valeur={s.finVentes} onChange={(v) => regler("finVentes", v)} erreur={erreur.finVentes} aide="Vide : la vente dure jusqu’au début de la soirée." />
        <Zone id="so-menu" classe="is-wide" libelle="Menu" valeur={s.menu} onChange={(v) => regler("menu", v)} erreur={erreur.menu} aide="Le menu unique de la soirée, tel que vos clients le liront." />
        <Zone id="so-desc" classe="is-wide" libelle="Description" valeur={s.description} onChange={(v) => regler("description", v)} aide="Facultative." />
      </div>

      <fieldset className="fi-choix fi-section">
        <legend className="fd-label">Options au choix (facultatif)</legend>
        <div className="fi-liste-options">
          {options.map((o, i) => (
            <div className="fi-option-ligne" key={i}>
              <Champ id={`so-opt-${i}`} libelle="Option" valeur={o.nom} onChange={(v) => { setOptions((x) => x.map((y, j) => (j === i ? { ...y, nom: v } : y))); setErreur({}); }} placeholder="Accord mets et vins" autoComplete="off" />
              <Champ id={`so-sup-${i}`} libelle="Supplément, en €" inputMode="decimal" valeur={o.supplement} onChange={(v) => { setOptions((x) => x.map((y, j) => (j === i ? { ...y, supplement: v } : y))); setErreur({}); }} />
              <Bouton classe="fd-btn--secondary fd-btn--small" aria-label={`Retirer l’option ${i + 1}`} onClick={() => setOptions((x) => x.filter((_, j) => j !== i))}><Ic i={Trash2} /></Bouton>
            </div>
          ))}
        </div>
        {erreur.options && <Refus>{erreur.options}</Refus>}
        <Bouton classe="fd-btn--secondary fd-btn--small st-debut" onClick={() => setOptions((x) => [...x, { nom: "", supplement: "" }])}><Ic i={Plus} />Ajouter une option</Bouton>
      </fieldset>

      <fieldset className="fi-choix fi-section">
        <legend className="fd-label">Annulation par le client</legend>
        <label><input className="fd-radio" type="radio" name="regle" checked={s.regle === "remboursable"} onChange={() => regler("regle", "remboursable")} />Remboursable jusqu’à une date limite</label>
        <label><input className="fd-radio" type="radio" name="regle" checked={s.regle === "non-remboursable"} onChange={() => regler("regle", "non-remboursable")} />Non remboursable</label>
        {s.regle === "remboursable" && <Champ id="so-limite" libelle="Date limite d’annulation" type="datetime-local" valeur={s.limite} onChange={(v) => regler("limite", v)} erreur={erreur.limite} aide="Vide : deux jours avant la soirée. Cette règle est annoncée sur la page et dans le billet ; elle ne change plus ensuite." />}
      </fieldset>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

// ---------- Le pointage à l'entrée

interface Passage { heure: string; ok: boolean; texte: string }

export function Entree() {
  const { base, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const [code, setCode] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [dernier, setDernier] = useState<{ ok: true; billet: BilletValide } | { ok: false; message: string } | null>(null);
  const [passages, setPassages] = useState<Passage[]>([]);
  const champ = useRef<HTMLInputElement>(null);

  const valider = async () => {
    const t = code.trim();
    if (!t) { setDernier({ ok: false, message: "Écrivez le code du billet, ou lisez-le sur le billet du client." }); return; }
    setOccupe(true);
    try {
      const b = await api<BilletValide>("POST", `${base}/soirees/valider`, { code: t });
      setDernier({ ok: true, billet: b });
      setPassages((p) => [{ heure: ecrireHeure(new Date().toISOString(), fuseau), ok: true, texte: `${b.nom}, ${pluriel(b.places, "place", "places")}` }, ...p].slice(0, 30));
      setCode("");
    } catch (e) {
      const message = messageDe(e);
      setDernier({ ok: false, message });
      setPassages((p) => [{ heure: ecrireHeure(new Date().toISOString(), fuseau), ok: false, texte: `${t.toUpperCase()} refusé` }, ...p].slice(0, 30));
    } finally { setOccupe(false); champ.current?.focus(); }
  };

  return (
    <>
      <Tete titre="Pointage à l’entrée" sous={<Link to="/soirees">Soirées</Link>} />
      <div className="fi-pointage">
        <form onSubmit={(e) => { e.preventDefault(); void valider(); }} noValidate>
          <div className="fd-field">
            <label htmlFor="pt-code">Code du billet</label>
            <input ref={champ} className="fd-input fi-saisie-code" id="pt-code" value={code} onChange={(e) => { setCode(e.target.value); setDernier(null); }} autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} />
            <small>Chaque billet ne se valide qu’une fois, même si deux personnes le présentent en même temps.</small>
          </div>
          <Bouton type="submit" classe="st-bloc" occupe={occupe}>Valider le billet</Bouton>
        </form>
        {dernier?.ok && (
          <div className="fd-banner fd-banner--positive" role="status"><div className="fd-banner-main">
            <b>Billet valide : {dernier.billet.nom}, {pluriel(dernier.billet.places, "place", "places")}</b>
            <span>{dernier.billet.soiree}{dernier.billet.choix.length ? ` · ${dernier.billet.choix.map((c) => `${c.quantite}${NBSP}× ${c.nom}`).join(", ")}` : ""}</span>
          </div></div>
        )}
        {dernier && !dernier.ok && <div className="fd-banner fd-banner--alert" role="alert"><div className="fd-banner-main"><b>Billet refusé</b><span>{dernier.message}</span></div></div>}
        {passages.length > 0 && (
          <section aria-label="Billets pointés depuis l’ouverture de cette page">
            <div className="fd-section-header"><h2>Depuis l’ouverture de cette page</h2></div>
            <div role="list">{passages.map((p, i) => (
              <div className="fd-row fi-row" role="listitem" key={i}>
                <span className="fd-row-main"><span className="fd-row-title">{p.texte}</span></span>
                <span className="fd-row-end st-line"><span className="fd-caption">{p.heure}</span><span className={`fd-status ${p.ok ? "fd-status--positive" : "fd-status--alert"}`}>{p.ok ? "Validé" : "Refusé"}</span></span>
              </div>
            ))}</div>
          </section>
        )}
      </div>
    </>
  );
}
