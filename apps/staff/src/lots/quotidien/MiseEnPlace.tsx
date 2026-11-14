/** Mise en place (A21) : la liste de ce qu'il faut préparer avant le service, par poste, à cocher au doigt, avec les restes, les étiquettes et la répartition. */
import { Check, ChevronLeft, ChevronRight, ClipboardList, Copy, Printer, RefreshCw, Settings2, Tag, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ChampQuantite, ecrireQuantite, ERREUR_QUANTITE, lireQuantite, type SaisieQ } from "../stocks/commun";
import { Attente, aujourdhuiDans, ajouterJours, Echec, ecrireJour, fuseauDe, heureDe, lireEntier, NBSP, pluriel, Refus, Selection, Trait } from "./commun";
import type { Etiquette, LigneMep, ListeMep, Membre } from "./formes";

const SOURCES: Record<ListeMep["source"], string> = {
  previsions: "d’après les prévisions", ventes: "d’après les ventes des mêmes jours", reservations: "d’après les réservations", aucune: "",
};

export function MiseEnPlace() {
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const [params, setParams] = useSearchParams();
  const fuseau = fuseauDe(etablissement), aujourdhui = aujourdhuiDans(fuseau);
  const demande = params.get("jour");
  const jour = demande && /^\d{4}-\d{2}-\d{2}$/.test(demande) ? demande : aujourdhui;
  const peutFaire = peut("mise-en-place.faire"), peutRegler = peut("mise-en-place.regler");
  const [etat, recharger] = useCharge(() => api<ListeMep>("GET", `${base}/mise-en-place?jour=${jour}`), [base, jour]);
  const [membres] = useCharge(async () => {
    if (!peutRegler) return [] as Membre[];
    try { return (await api<Membre[]>("GET", "/membres")).filter((m) => m.actif); } catch { return [] as Membre[]; }
  }, [peutRegler]);
  const [masquerFaits, setMasquerFaits] = useState(false);
  const [occupe, setOccupe] = useState<Set<string>>(new Set());
  const [recalcul, setRecalcul] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [reste, setReste] = useState<LigneMep | null>(null);
  const [etiquette, setEtiquette] = useState<{ ligne: LigneMep | null } | null>(null);

  const aller = (j: string) => setParams((p) => { const n = new URLSearchParams(p); if (j === aujourdhui) n.delete("jour"); else n.set("jour", j); return n; }, { replace: true });
  const tete = (
    <Tete titre="Mise en place" sous={ecrireJour(jour)}>
      {peutFaire && <button type="button" className="fd-btn fd-btn--secondary fd-btn--inline" onClick={() => setEtiquette({ ligne: null })}><Ic i={Tag} />Étiquette libre</button>}
      {peutRegler && <Link className="fd-btn fd-btn--secondary fd-btn--inline" to="/mise-en-place/reglages"><Ic i={Settings2} />Réglages</Link>}
    </Tete>
  );
  if (etat.phase === "erreur") return <>{tete}<Echec erreur={etat.erreur} recharger={recharger} quoi="la mise en place" /></>;

  const cocher = async (l: LigneMep) => {
    setRefus(null); setOccupe((s) => new Set(s).add(l.id));
    try { await api("POST", `${base}/mise-en-place/lignes/${l.id}/cocher`, { fait: !l.fait }); await recharger(); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe((s) => { const n = new Set(s); n.delete(l.id); return n; }); }
  };
  const affecter = async (l: LigneMep, membreId: string) => {
    setRefus(null);
    try { await api("PUT", `${base}/mise-en-place/lignes/${l.id}/affectation`, { membreId: membreId || null }); await recharger(); }
    catch (e) { setRefus(messageDe(e)); }
  };
  const recalculer = async () => {
    setRecalcul(true); setRefus(null);
    try { await api("POST", `${base}/mise-en-place/recalculer`, { jour }); await recharger(); dire("La liste est recalculée. Ce qui est déjà coché reste coché."); }
    catch (e) { setRefus(messageDe(e)); } finally { setRecalcul(false); }
  };

  const liste = etat.phase === "pret" ? etat.donnees : null;
  const noms = new Map((membres.phase === "pret" ? membres.donnees : []).map((m) => [m.id, m.nom]));
  const total = liste?.avancement.total ?? 0, faites = liste?.avancement.faites ?? 0;

  return (
    <div data-density="comfort" className="qt-doigt">
      {tete}
      <div className="qt-jour">
        <button type="button" className="fd-round" aria-label="Jour précédent" onClick={() => aller(ajouterJours(jour, -1))}><Ic i={ChevronLeft} /></button>
        <button type="button" className="fd-round" aria-label="Jour suivant" onClick={() => aller(ajouterJours(jour, 1))}><Ic i={ChevronRight} /></button>
        {jour !== aujourdhui && <button type="button" className="fd-btn fd-btn--small" onClick={() => aller(aujourdhui)}>Revenir à aujourd’hui</button>}
        {peutRegler && <Bouton classe="fd-btn--small fd-btn--secondary" occupe={recalcul} onClick={() => void recalculer()}>{!recalcul && <Ic i={RefreshCw} />}Recalculer la liste</Bouton>}
      </div>

      {etat.phase === "chargement" ? <Attente quoi="de la liste" /> : liste && (
        <div className="st-col qt-liste">
          {liste.message && <div className="fd-banner fd-banner--warning" role="note"><Ic i={ClipboardList} /><div className="fd-banner-main"><span>{liste.message}</span></div></div>}
          {liste.couverts !== null && <p className="fd-caption">{pluriel(liste.couverts, "couvert attendu", "couverts attendus")}{SOURCES[liste.source] ? `, ${SOURCES[liste.source]}` : ""}.</p>}
          <Refus>{refus}</Refus>
          {total === 0 ? (
            <Vide icone={UtensilsCrossed} pastel={5} titre="Rien à préparer pour ce jour">
              {liste.message ? "Voyez le message ci-dessus : la liste se remplira dès que Feedy aura de quoi la calculer." : "Quand les ventes, les prévisions ou les réservations permettent de calculer la liste, elle apparaît ici."}
            </Vide>
          ) : (
            <>
              <div className="qt-avance" role="status">
                <b>{faites}{NBSP}sur{NBSP}{total}</b><span> {total > 1 ? "préparations faites" : "préparation faite"}</span>
                <Trait part={total ? faites / total : 0} />
              </div>
              <div className="st-line"><button type="button" className="fd-pill" aria-pressed={masquerFaits} onClick={() => setMasquerFaits(!masquerFaits)}>Masquer ce qui est fait</button></div>
              {liste.postes.map((p) => {
                const lignes = masquerFaits ? p.lignes.filter((l) => !l.fait) : p.lignes;
                if (lignes.length === 0) return null;
                return (
                  <section key={p.poste} aria-label={`Poste : ${p.poste}`}>
                    <div className="fd-section-header"><h2>{p.poste}</h2><span className="fd-caption">{p.lignes.filter((l) => l.fait).length}{NBSP}sur{NBSP}{p.lignes.length}</span></div>
                    <div role="list">
                      {lignes.map((l) => (
                        <div className={`fd-row qt-ligne${l.fait ? " est-fait" : ""}`} role="listitem" key={l.id}>
                          <button type="button" role="checkbox" aria-checked={l.fait} aria-label={`${l.produit} : ${l.fait ? "fait" : "à faire"}`} className="qt-case" disabled={!peutFaire || occupe.has(l.id)} aria-busy={occupe.has(l.id) || undefined} onClick={() => void cocher(l)}>
                            {l.fait && <Ic i={Check} />}
                          </button>
                          <span className="fd-row-main">
                            <span className="fd-row-title">{l.produit}</span>
                            <span className="fd-row-sub st-sub-souple">
                              À préparer : <b>{l.aPreparerLisible}</b>{l.reste > 0 && <> · besoin de {ecrireQuantite(l.besoin, l.unite)}, dont {ecrireQuantite(l.reste, l.unite)} déjà prêts</>}
                              {l.fait && l.faitLe && <> · fait{l.faitParNom ? ` par ${l.faitParNom}` : ""} à {heureDe(l.faitLe, fuseau)}</>}
                            </span>
                            {peutRegler && membres.phase === "pret" && membres.donnees.length > 0
                              ? <Selection id={`aff-${l.id}`} libelle={`Pour ${l.produit}`} cache valeur={l.affecteA ?? ""} onChange={(v) => void affecter(l, v)}>
                                  <option value="">Personne en particulier</option>
                                  {membres.donnees.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
                                  {l.affecteA && !noms.has(l.affecteA) && <option value={l.affecteA}>{l.affecteANom ?? "Ancien membre"}</option>}
                                </Selection>
                              : l.affecteANom && <span className="fd-tag qt-qui">{l.affecteANom}</span>}
                          </span>
                          {peutFaire && (
                            <span className="qt-actions">
                              <button type="button" className="fd-round" aria-label={`Noter le reste de ${l.produit}`} data-tip="Noter le reste" onClick={() => setReste(l)}><Ic i={ClipboardList} /></button>
                              <button type="button" className="fd-round" aria-label={`Imprimer une étiquette pour ${l.produit}`} data-tip="Étiquette" onClick={() => setEtiquette({ ligne: l })}><Ic i={Tag} /></button>
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
              {masquerFaits && faites === total && <p className="fd-caption">Tout est fait pour ce jour.</p>}
            </>
          )}
        </div>
      )}

      {reste && <Reste ligne={reste} jour={jour} onFermer={() => setReste(null)} onFait={() => dire(`Reste noté pour ${reste.produit}. Il sera déduit de la prochaine liste.`)} />}
      {etiquette && <EtiquetteFenetre ligne={etiquette.ligne} onFermer={() => setEtiquette(null)} />}
    </div>
  );
}

// ---------- Noter ce qui reste en fin de service

function Reste({ ligne, jour, onFermer, onFait }: { ligne: LigneMep; jour: string; onFermer: () => void; onFait: () => void }) {
  const { base } = useEtablissement();
  const [q, setQ] = useState<SaisieQ>({ texte: "", mesure: 1 });
  const [erreur, setErreur] = useState<string>();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const v = lireQuantite(q);
    if (v === "erreur") return setErreur(ERREUR_QUANTITE);
    if (v === null) return setErreur("Indiquez ce qui reste, ou 0 s’il ne reste rien.");
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/mise-en-place/restes`, { ingredientId: ligne.ingredientId, quantite: v, jour }); onFait(); onFermer(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Noter le reste : ${ligne.produit}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Noter le reste</Bouton></>}>
      <p className="fd-caption">Ce qui reste en fin de service se déduit de la prochaine liste, tant que le produit se conserve. Écrivez 0 s’il ne reste rien.</p>
      <ChampQuantite id="reste-q" libelle="Ce qui reste" unite={ligne.unite} valeur={q} onChange={(v) => { setQ(v); setErreur(undefined); }} erreur={erreur} />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Une étiquette : du texte prêt à imprimer

const echapper = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function EtiquetteFenetre({ ligne, onFermer }: { ligne: LigneMep | null; onFermer: () => void }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [produit, setProduit] = useState("");
  const [heures, setHeures] = useState("");
  const [erreurs, setErreurs] = useState<{ produit?: string; heures?: string }>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [faite, setFaite] = useState<Etiquette | null>(null);

  const creer = async () => {
    const h = lireEntier(heures), e: typeof erreurs = {};
    if (!ligne && !produit.trim()) e.produit = "Écrivez le nom du produit à étiqueter.";
    if (h === "erreur" || (h !== null && (h < 1 || h > 8760))) e.heures = "La durée s’écrit en heures, de 1 à 8 760.";
    setErreurs(e);
    if (e.produit || e.heures) return;
    setOccupe(true); setRefus(null);
    try {
      setFaite(await api<Etiquette>("POST", `${base}/mise-en-place/etiquettes`, { ...(ligne ? { ligneId: ligne.id } : { produit: produit.trim() }), ...(typeof h === "number" && { conservationHeures: h }) }));
    } catch (er) { setRefus(messageDe(er)); } finally { setOccupe(false); }
  };
  const imprimer = (texte: string) => {
    const f = window.open("", "_blank", "width=420,height=360");
    if (!f) return dire("Le navigateur a bloqué la fenêtre d’impression. Autorisez-la, ou copiez le texte.", { alerte: true });
    f.document.write(`<!doctype html><meta charset="utf-8"><title>Étiquette</title><pre style="font:20px/1.5 sans-serif;white-space:pre-wrap;margin:24px">${echapper(texte)}</pre>`);
    f.document.close(); f.focus(); f.print();
  };
  const copier = async (texte: string) => {
    try { await navigator.clipboard.writeText(texte); dire("Le texte de l’étiquette est copié."); } catch { dire("La copie n’a pas fonctionné. Sélectionnez le texte et copiez-le.", { alerte: true }); }
  };

  if (faite) return (
    <Fenetre titre="Étiquette prête" onFermer={onFermer} onValider={() => imprimer(faite.texte)}
      actions={<>
        <Bouton classe="fd-btn--secondary" onClick={onFermer}>Fermer</Bouton>
        <Bouton classe="fd-btn--secondary" onClick={() => void copier(faite.texte)}><Ic i={Copy} />Copier</Bouton>
        <Bouton type="submit"><Ic i={Printer} />Imprimer</Bouton>
      </>}>
      <pre className="qt-etiquette" aria-label="Texte de l’étiquette">{faite.texte}</pre>
      <p className="fd-caption">Conservation : {pluriel(faite.conservationHeures, "heure", "heures")}.</p>
    </Fenetre>
  );
  return (
    <Fenetre titre={ligne ? `Étiquette : ${ligne.produit}` : "Étiquette libre"} onFermer={onFermer} onValider={() => void creer()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Préparer l’étiquette</Bouton></>}>
      {!ligne && <Champ id="etiq-produit" libelle="Produit" valeur={produit} onChange={(v) => { setProduit(v); setErreurs({}); }} erreur={erreurs.produit} autoComplete="off" autoFocus />}
      <Champ id="etiq-heures" libelle="Conservation, en heures (facultatif)" valeur={heures} onChange={(v) => { setHeures(v); setErreurs({}); }} erreur={erreurs.heures} inputMode="numeric" autoComplete="off"
        aide="Laissez vide pour la durée réglée pour ce produit, ou la durée par défaut." />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
