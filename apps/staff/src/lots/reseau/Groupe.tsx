/** Groupe (A44) : comparer les établissements d'un même compte, voir leurs chiffres consolidés, copier une carte et pousser un changement de prix. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { Building2, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { api, messageDe, type Plat } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhuiDans, ajouterJours, ecrireDate, fuseauDe } from "../complements/commun";
import { Attente, EchecReseau, NBSP, pluriel, Refus, symbole } from "./commun";
import type { Comparaison, CopieCarte, EtablissementDuGroupe, PrixPousses } from "./formes";
import "./reseau.css";

const ONGLETS = [["chiffres", "Chiffres"], ["carte", "Carte partagée"]] as const;
type Onglet = (typeof ONGLETS)[number][0];
const COMPARER: [string, string][] = [["", "Sans comparaison"], ["precedente", "La période précédente"], ["semaine", "La semaine d’avant"], ["annee", "L’année d’avant"]];

export function Groupe() {
  const { base } = useEtablissement();
  const [params, setParams] = useSearchParams();
  const onglet: Onglet = ONGLETS.find(([k]) => k === params.get("onglet"))?.[0] ?? "chiffres";
  const [etat, recharger] = useCharge(() => api<EtablissementDuGroupe[]>("GET", `${base}/groupe/etablissements`), [base]);
  const tete = <Tete titre="Groupe" sous="Vos établissements, côte à côte" />;
  if (etat.phase === "erreur") return <>{tete}<EchecReseau erreur={etat.erreur} recharger={recharger} quoi="le groupe" /></>;
  if (etat.phase === "chargement") return <>{tete}<Attente quoi="du groupe" /></>;
  const liste = etat.donnees;
  return (
    <>
      {tete}
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Groupe">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setParams({ onglet: k }, { replace: true })}>{nom}</button>)}
      </div>
      {liste.length < 2 && (
        <div className="fd-banner rs-bandeau"><Ic i={Building2} /><div className="fd-banner-main"><b>Un seul établissement pour l’instant.</b><span>Le groupe sert à comparer plusieurs établissements de votre compte. Vous ne voyez que ceux auxquels votre rôle donne accès.</span></div></div>
      )}
      {onglet === "chiffres" ? <Chiffres liste={liste} /> : <CartePartagee liste={liste} />}
    </>
  );
}

// ---------- Les chiffres

function Chiffres({ liste }: { liste: EtablissementDuGroupe[] }) {
  const { base, etablissement } = useEtablissement();
  const large = useLarge();
  const aujourdhui = aujourdhuiDans(fuseauDe(etablissement));
  const [du, setDu] = useState(ajouterJours(aujourdhui, -6));
  const [au, setAu] = useState(aujourdhui);
  const [compare, setCompare] = useState("");
  const [exclus, setExclus] = useState<Set<string>>(new Set());
  const choisis = liste.filter((e) => !exclus.has(e.id)).map((e) => e.id);
  const valide = /^\d{4}-\d{2}-\d{2}$/.test(du) && /^\d{4}-\d{2}-\d{2}$/.test(au) && du <= au;
  const [etat, recharger] = useCharge(async () => {
    if (!valide || choisis.length === 0) return null;
    const q = new URLSearchParams({ du, au });
    if (compare) q.set("compare", compare);
    if (choisis.length < liste.length) q.set("etablissements", choisis.join(","));
    return api<Comparaison>("GET", `${base}/groupe/comparaison?${q}`);
  }, [base, du, au, compare, choisis.join(",")]);

  const periodes: [string, string, string][] = [["Aujourd’hui", aujourdhui, aujourdhui], ["7 derniers jours", ajouterJours(aujourdhui, -6), aujourdhui], ["Ce mois-ci", `${aujourdhui.slice(0, 7)}-01`, aujourdhui]];
  return (
    <div className="st-col st-col--large">
      <div className="st-bloc st-col">
        <div className="rs-champs">
          <Champ id="g-du" libelle="Du" type="date" valeur={du} onChange={setDu} max={au} />
          <Champ id="g-au" libelle="Au" type="date" valeur={au} onChange={setAu} min={du} />
          <div className="fd-field">
            <label htmlFor="g-compare">Comparer avec</label>
            <select className="fd-input" id="g-compare" value={compare} onChange={(e) => setCompare(e.target.value)}>{COMPARER.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
          </div>
        </div>
        <div className="rs-actions">{periodes.map(([nom, a, b]) => <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" key={nom} onClick={() => { setDu(a); setAu(b); }}>{nom}</button>)}</div>
        {liste.length > 1 && (
          <fieldset className="rs-fiche">
            <legend>Établissements à comparer</legend>
            <div className="rs-cases">{liste.map((e) => (
              <label className="rs-case" key={e.id}>
                <input className="fd-tick" type="checkbox" checked={!exclus.has(e.id)} onChange={(x) => setExclus((s) => { const n = new Set(s); if (x.target.checked) n.delete(e.id); else n.add(e.id); return n; })} />
                {e.nom}
              </label>
            ))}</div>
          </fieldset>
        )}
        {!valide && <Refus>Indiquez une période : le premier jour ne peut pas venir après le dernier.</Refus>}
      </div>

      {etat.phase === "erreur" ? <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="les chiffres du groupe" />
        : etat.phase === "chargement" ? <Attente quoi="des chiffres" />
        : etat.donnees === null ? <Vide icone={Building2} pastel={5} titre="Rien à comparer">{choisis.length === 0 ? "Cochez au moins un établissement." : "Corrigez la période pour voir les chiffres."}</Vide>
        : <Resultat c={etat.donnees} large={large} />}
    </div>
  );
}

function Resultat({ c, large }: { c: Comparaison; large: boolean }) {
  const dire = c.periode;
  return (
    <>
      {c.indisponibles.length > 0 && (
        <div className="fd-banner fd-banner--warning" role="status"><Ic i={TriangleAlert} /><div className="fd-banner-main">
          <b>{c.indisponibles.length > 1 ? "Ces établissements n’ont pas pu être comptés" : "Un établissement n’a pas pu être compté"}</b>
          {c.indisponibles.map((x) => <span key={x.etablissementId}>{x.nom} : {x.message}</span>)}
        </div></div>
      )}
      {dire && <p className="fd-caption">Du {ecrireDate(dire.du)} au {ecrireDate(dire.au)}. Chaque chiffre est celui de l’app Chiffres de l’établissement, tel quel. Les monnaies ne s’additionnent pas : une ligne par monnaie.</p>}
      {c.consolide.length === 0 ? <Vide icone={Building2} pastel={5} titre="Aucun chiffre sur cette période">Aucun établissement n’a de vente sur ces jours. Choisissez une autre période.</Vide> : (
        <>
          {c.consolide.map((x) => (
            <section aria-label={`Chiffres du groupe en ${x.monnaie}`} key={x.monnaie}>
              <div className="fd-section-header"><h2>Le groupe{c.consolide.length > 1 ? ` en ${x.monnaie}` : ""} <span className="fd-caption">{pluriel(x.etablissements, "établissement", "établissements")}</span></h2></div>
              <div className="rs-chiffres">
                <div className="fd-kpi rs-chiffre"><span>Ventes toutes taxes</span><b>{ecrireMontant(x.ttc, symbole(x.monnaie))}</b></div>
                <div className="fd-kpi rs-chiffre"><span>Hors taxes</span><b>{ecrireMontant(x.ht, symbole(x.monnaie))}</b></div>
                <div className="fd-kpi rs-chiffre"><span>Additions</span><b>{x.additions.toLocaleString("fr-FR")}</b></div>
                <div className="fd-kpi rs-chiffre"><span>Couverts</span><b>{x.couverts.toLocaleString("fr-FR")}</b></div>
                <div className="fd-kpi rs-chiffre"><span>Addition moyenne</span><b>{x.ticketMoyen === null ? "–" : ecrireMontant(x.ticketMoyen, symbole(x.monnaie))}</b></div>
                <div className="fd-kpi rs-chiffre"><span>Pourboires</span><b>{ecrireMontant(x.pourboires, symbole(x.monnaie))}</b></div>
              </div>
            </section>
          ))}
          <section aria-label="Comparaison des établissements">
            <div className="fd-section-header"><h2>Établissement par établissement</h2></div>
            {large ? (
              <table className="fd-table st-table">
                <thead><tr><th>Établissement</th><th className="is-num">Ventes toutes taxes</th><th className="is-num">Part</th><th className="is-num">Additions</th><th className="is-num">Couverts</th><th className="is-num">Addition moyenne</th><th className="is-num">Remises</th><th className="is-num">Pourboires</th></tr></thead>
                <tbody>{c.etablissements.map((l) => (
                  <tr key={l.etablissementId}>
                    <td><b>{l.nom}</b></td><td className="is-num is-strong">{ecrireMontant(l.ttc, symbole(l.monnaie))}</td><td className="is-num">{l.part === null ? "–" : `${l.part}${NBSP}%`}</td>
                    <td className="is-num">{l.additions}</td><td className="is-num">{l.couverts}</td><td className="is-num">{l.ticketMoyen === null ? "–" : ecrireMontant(l.ticketMoyen, symbole(l.monnaie))}</td>
                    <td className="is-num">{ecrireMontant(l.remises, symbole(l.monnaie))}</td><td className="is-num">{ecrireMontant(l.pourboires, symbole(l.monnaie))}</td>
                  </tr>
                ))}</tbody>
              </table>
            ) : (
              <div role="list">{c.etablissements.map((l) => (
                <div className="fd-row rs-row" role="listitem" key={l.etablissementId}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{l.nom}</span>
                    <span className="fd-row-sub st-sub-souple">{pluriel(l.additions, "addition", "additions")}, {pluriel(l.couverts, "couvert", "couverts")}{l.part !== null ? `, ${l.part}${NBSP}% du groupe` : ""}</span>
                    {l.ticketMoyen !== null && <span className="fd-row-sub st-sub-souple">Addition moyenne {ecrireMontant(l.ticketMoyen, symbole(l.monnaie))}</span>}
                  </span>
                  <span className="fd-row-end">{ecrireMontant(l.ttc, symbole(l.monnaie))}</span>
                </div>
              ))}</div>
            )}
          </section>
        </>
      )}
    </>
  );
}

// ---------- La carte partagée

function CartePartagee({ liste }: { liste: EtablissementDuGroupe[] }) {
  const { peut } = useEtablissement();
  const gere = peut("groupe.gerer") && peut("carte.modifier");
  if (liste.length < 2) return <Vide icone={Copy} pastel={4} titre="Il faut deux établissements">Copier une carte ou pousser un prix demande au moins deux établissements auxquels vous avez accès.</Vide>;
  return (
    <div className="st-col st-col--large rs-etroit">
      {!gere && <p className="fd-caption">Votre rôle permet de voir le groupe, pas de modifier les cartes : copier une carte demande le droit « Copier une carte » du groupe et le droit de modifier la carte. Demandez-le au gérant.</p>}
      <Copier liste={liste} gere={gere} />
      <Prix liste={liste} gere={gere} />
    </div>
  );
}

function Copier({ liste, gere }: { liste: EtablissementDuGroupe[]; gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [de, setDe] = useState(liste[0]!.id);
  const [vers, setVers] = useState(liste[1]!.id);
  const [tout, setTout] = useState(true);
  const [choisis, setChoisis] = useState<Set<string>>(new Set());
  const [plats, setPlats] = useState<Plat[] | null | "echec">(null);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [fait, setFait] = useState<CopieCarte | null>(null);
  useEffect(() => {
    if (tout) return;
    let vivant = true;
    setPlats(null); setChoisis(new Set());
    api<Plat[]>("GET", `/etablissements/${de}/carte`).then((p) => { if (vivant) setPlats(p); }).catch(() => { if (vivant) setPlats("echec"); });
    return () => { vivant = false; };
  }, [de, tout]);
  const nom = (id: string) => liste.find((e) => e.id === id)?.nom ?? "";
  const copier = async () => {
    setRefus(null); setFait(null);
    if (de === vers) { setRefus("Choisissez deux établissements différents : on ne copie pas une carte sur elle-même."); return; }
    if (!tout && choisis.size === 0) { setRefus("Cochez au moins un plat, ou choisissez de copier toute la carte."); return; }
    setOccupe(true);
    try {
      const r = await api<CopieCarte>("POST", `${base}/groupe/copie-de-carte`, { de, vers, ...(!tout && { platIds: [...choisis] }) });
      setFait(r); dire(r.copies > 0 ? `${pluriel(r.copies, "plat copié", "plats copiés")} vers ${nom(vers)}.` : "Rien à copier : tous ces plats existent déjà.");
    } catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
  };
  return (
    <section aria-label="Copier une carte">
      <div className="fd-section-header"><h2>Copier une carte</h2></div>
      <p>Les plats, leurs ingrédients avec leurs allergènes, leurs options et leurs catégories passent d’un établissement à l’autre. Un plat qui porte déjà le même nom dans l’établissement d’arrivée n’est ni remplacé ni dupliqué : il garde ses prix. Les traductions, les formules et les photos déposées ne sont pas copiées.</p>
      <div className="st-col st-bloc">
        <div className="rs-champs">
          <div className="fd-field"><label htmlFor="copie-de">Copier depuis</label><select className="fd-input" id="copie-de" value={de} onChange={(e) => setDe(e.target.value)}>{liste.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select></div>
          <div className="fd-field"><label htmlFor="copie-vers">Vers</label><select className="fd-input" id="copie-vers" value={vers} onChange={(e) => setVers(e.target.value)}>{liste.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select></div>
        </div>
        <label className="rs-case"><input className="fd-tick" type="checkbox" checked={tout} onChange={(e) => setTout(e.target.checked)} />Copier toute la carte</label>
        {!tout && (
          plats === null ? <p className="fd-caption" role="status">Chargement des plats…</p>
            : plats === "echec" ? <Refus>La carte de {nom(de)} n’a pas pu être lue : vérifiez que la Carte y est activée et que votre rôle y a accès.</Refus>
            : plats.length === 0 ? <p className="fd-caption">{nom(de)} n’a aucun plat à copier.</p>
            : <div className="rs-cases rs-liste-types" role="group" aria-label="Plats à copier">{plats.map((p) => (
              <label className="rs-case" key={p.id}><input className="fd-tick" type="checkbox" checked={choisis.has(p.id)} onChange={(e) => setChoisis((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />{p.nom}</label>
            ))}</div>
        )}
        <Refus>{refus}</Refus>
        <div className="rs-actions"><Bouton classe="fd-btn--small" occupe={occupe} disabled={!gere} onClick={() => void copier()}>{!occupe && <Ic i={Copy} />}Copier la carte</Bouton></div>
        {fait && (
          <div className="fd-banner" role="status"><div className="fd-banner-main">
            <b>{pluriel(fait.copies, "plat copié", "plats copiés")} vers {nom(vers)}</b>
            <span>{pluriel(fait.categoriesCreees, "catégorie créée", "catégories créées")}, {pluriel(fait.ingredientsCrees, "ingrédient créé", "ingrédients créés")}.</span>
            {fait.dejaPresents.length > 0 && <span>Déjà présents, laissés tels quels : {fait.dejaPresents.join(", ")}. Réglez les prix de ce qui vient d’arriver avec « Pousser un prix » ou dans la Carte de {nom(vers)}.</span>}
            {fait.dejaPresents.length === 0 && fait.copies > 0 && <span>Les prix sont ceux de {nom(de)} : réglez-les avec « Pousser un prix » ou dans la Carte de {nom(vers)}.</span>}
          </div></div>
        )}
      </div>
    </section>
  );
}

function Prix({ liste, gere }: { liste: EtablissementDuGroupe[]; gere: boolean }) {
  const { base, etablissement } = useEtablissement();
  const dire = useDire();
  const [nom, setNom] = useState("");
  const [surPlace, setSurPlace] = useState("");
  const [emporter, setEmporter] = useState("");
  const [livraison, setLivraison] = useState("");
  const [vers, setVers] = useState<Set<string>>(new Set([etablissement.id]));
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [fait, setFait] = useState<PrixPousses | null>(null);
  const [plats] = useCharge(() => api<Plat[]>("GET", `${base}/carte`).catch(() => [] as Plat[]), [base]);
  const connus = plats.phase === "pret" ? plats.donnees : [];
  const nomsDe = (id: string) => liste.find((e) => e.id === id)?.nom ?? "";

  const pousser = async () => {
    setRefus(null); setFait(null);
    const corps: Record<string, unknown> = { nom: nom.trim(), vers: [...vers] };
    try {
      if (surPlace.trim()) corps.prixSurPlace = lireMontant(surPlace);
      if (emporter.trim()) corps.prixEmporter = lireMontant(emporter);
      if (livraison.trim()) corps.prixLivraison = lireMontant(livraison);
    } catch { setRefus("Un des prix n’est pas lisible. Écrivez un montant en euros, par exemple 14,50."); return; }
    if (!nom.trim()) { setRefus("Indiquez le nom du plat dont le prix change."); return; }
    if (corps.prixSurPlace === undefined && corps.prixEmporter === undefined && corps.prixLivraison === undefined) { setRefus("Indiquez au moins un prix : sur place, à emporter ou en livraison."); return; }
    if (vers.size === 0) { setRefus("Cochez au moins un établissement."); return; }
    setOccupe(true);
    try { const r = await api<PrixPousses>("POST", `${base}/groupe/prix`, corps); setFait(r); dire(r.modifies.length ? `Le prix change dans ${pluriel(r.modifies.length, "établissement", "établissements")}.` : "Aucun prix n’a changé : lisez le détail ci-dessous."); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
  };
  return (
    <section aria-label="Pousser un prix">
      <div className="fd-section-header"><h2>Pousser un prix</h2></div>
      <p>Le plat est retrouvé par son nom dans chaque établissement choisi, et son prix change d’un coup. Laissez vide un prix que vous ne voulez pas changer. Un établissement sans ce plat, ou qui refuse le changement, est signalé sans arrêter les autres.</p>
      <div className="st-col st-bloc">
        <Champ id="px-nom" libelle="Nom du plat" valeur={nom} onChange={setNom} list="px-plats" autoComplete="off" />
        <datalist id="px-plats">{connus.map((p) => <option key={p.id} value={p.nom} />)}</datalist>
        <div className="rs-champs">
          <Champ id="px-place" libelle="Prix sur place (€)" valeur={surPlace} onChange={setSurPlace} inputMode="decimal" autoComplete="off" />
          <Champ id="px-emporter" libelle="Prix à emporter (€)" valeur={emporter} onChange={setEmporter} inputMode="decimal" autoComplete="off" />
          <Champ id="px-livraison" libelle="Prix en livraison (€)" valeur={livraison} onChange={setLivraison} inputMode="decimal" autoComplete="off" />
        </div>
        <fieldset className="rs-fiche">
          <legend>Établissements concernés</legend>
          <div className="rs-cases">{liste.map((e) => (
            <label className="rs-case" key={e.id}>
              <input className="fd-tick" type="checkbox" checked={vers.has(e.id)} onChange={(x) => setVers((s) => { const n = new Set(s); if (x.target.checked) n.add(e.id); else n.delete(e.id); return n; })} />{e.nom}
            </label>
          ))}</div>
        </fieldset>
        <Refus>{refus}</Refus>
        <div className="rs-actions"><Bouton classe="fd-btn--small" occupe={occupe} disabled={!gere} onClick={() => void pousser()}>Changer le prix</Bouton></div>
        {fait && (
          <div className="fd-banner" role="status"><div className="fd-banner-main">
            <b>{pluriel(fait.modifies.length, "établissement modifié", "établissements modifiés")}</b>
            {fait.modifies.length > 0 && <span>Modifié : {fait.modifies.map((m) => m.nom).join(", ")}.</span>}
            {fait.sansPlat.length > 0 && <span>Pas de plat à ce nom : {fait.sansPlat.map((m) => m.nom).join(", ")}. Vérifiez l’orthographe, ou copiez d’abord la carte.</span>}
            {fait.echecs.map((x) => <span key={x.etablissementId}>{nomsDe(x.etablissementId) || x.nom} : {x.message}</span>)}
          </div></div>
        )}
      </div>
    </section>
  );
}
