/** Fiches techniques : la fiche d'un plat. La quantité de chaque ingrédient et de chaque option, les étapes, et ce que le plat coûte. */
import { ecrireMontant } from "@feedy/core";
import { CircleX, Plus, TriangleAlert, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Ic, minuscule, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ChampQuantite, Echec, ERREUR_QUANTITE, ecrireQuantite, ecrireTaux, lireQuantite, saisieDepuis, type SaisieQ } from "./commun";
import { FenetreReglage } from "./FichesIngredients";
import { FenetreMarges, sousLaMarge } from "./FichesListe";
import type { Etape, Fiche, IngredientRegle } from "./types";

export function FichePlat() {
  const { platId } = useParams();
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(async () => {
    // un plat introuvable (404) n'est pas une panne : la page le dit et renvoie à la liste
    const fiche = await api<Fiche>("GET", `${base}/fiches-techniques/plats/${platId}`).catch((e) => { if (e instanceof ErreurApi && e.statut === 404) return null; throw e; });
    return { fiche, ingredients: await api<IngredientRegle[]>("GET", `${base}/fiches-techniques/ingredients`) };
  }, [base, platId]);
  const fil = <><Link to="/fiches">Fiches techniques</Link>, plats</>;

  if (etat.phase === "erreur") return <><Tete titre="Fiches techniques" /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return (
    <>
      <Tete titre="Fiche technique" sous={fil} />
      <div className="st-col st-bloc" role="status" aria-label="Chargement de la fiche">
        {[0, 1, 2, 3].map((n) => <span className="fd-skeleton" key={n} style={{ height: "var(--fd-input-h)" }} aria-hidden="true" />)}
      </div>
    </>
  );
  if (!etat.donnees.fiche) return (
    <>
      <Tete titre="Plat introuvable" sous={fil} />
      <Vide icone={CircleX} pastel={6} titre="Ce plat n’est plus sur la carte" actions={<Link className="fd-btn fd-btn--inline" to="/fiches">Revenir aux fiches</Link>}>
        Il a peut-être été mis à la Corbeille de la Carte.
      </Vide>
    </>
  );
  return <Formulaire key={platId} fiche={etat.donnees.fiche} ingredients={etat.donnees.ingredients} recharger={recharger} />;
}

function Formulaire({ fiche, ingredients, recharger }: { fiche: Fiche; ingredients: IngredientRegle[]; recharger: () => Promise<void> }) {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const peutModifier = peut("fiches-techniques.modifier"), couts = peut("fiches-techniques.voir-couts");
  // on ne garde que ce que la personne a changé : le reste se lit dans la fiche, qui se recharge après chaque enregistrement
  const [q, setQ] = useState<Record<string, SaisieQ>>({});
  const [qo, setQo] = useState<Record<string, SaisieQ>>({});
  const [etapes, setEtapes] = useState<Etape[] | null>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [fenetre, setFenetre] = useState<null | "marges" | IngredientRegle>(null);

  const quantite = (id: string, valeur: number | null, unite: Fiche["ingredients"][number]["unite"]) => q[id] ?? saisieDepuis(valeur, unite);
  const quantiteOption = (o: Fiche["options"][number]) => qo[o.optionId] ?? saisieDepuis(o.quantite, o.unite);
  const lesEtapes = etapes ?? fiche.etapes;
  const reglerEtapes = (fn: (e: Etape[]) => Etape[]) => setEtapes(fn(lesEtapes));
  const groupes = [...new Set(fiche.options.map((o) => o.groupe))];
  const change = Object.keys(q).length > 0 || Object.keys(qo).length > 0 || etapes !== null;

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    const lignes: { id: string; quantite: number }[] = [], options: { optionId: string; quantite: number }[] = [];
    for (const l of fiche.ingredients) {
      if (!l.unite) continue;
      const v = lireQuantite(quantite(l.ingredientId, l.quantite, l.unite));
      if (v === "erreur" || v === 0) err[l.ingredientId] = ERREUR_QUANTITE; else if (v !== null) lignes.push({ id: l.ingredientId, quantite: v });
    }
    for (const o of fiche.options) {
      if (!o.ingredientId || !o.unite) continue;
      const v = lireQuantite(quantiteOption(o));
      if (v === "erreur" || v === 0) err[o.optionId] = ERREUR_QUANTITE; else if (v !== null) options.push({ optionId: o.optionId, quantite: v });
    }
    setErreurs(err);
    if (Object.keys(err).length) { setRefus("Corrigez les quantités signalées ci-dessous. Le reste de votre saisie est gardé."); return; }
    setRefus(null); setOccupe(true);
    try {
      await api("PUT", `${base}/fiches-techniques/plats/${fiche.platId}`, { ingredients: lignes, options, etapes: lesEtapes.filter((x) => x.texte.trim()).map((x) => ({ texte: x.texte.trim(), photo: x.photo })) });
      await recharger();
      setQ({}); setQo({}); setEtapes(null);
      dire(couts ? "La fiche est enregistrée. Le coût et la marge du plat sont à jour." : "La fiche est enregistrée.");
    } catch (x) { setRefus(messageDe(x)); } finally { setOccupe(false); }
  };

  return (
    <>
      <form onSubmit={enregistrer} noValidate>
        <Tete titre={fiche.nom} sous={<><Link to="/fiches">Fiches techniques</Link>, plats</>}>
          <Link className="fd-btn fd-btn--small" to="/fiches">{change ? "Annuler" : "Revenir aux fiches"}</Link>
          {peutModifier && <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>Enregistrer la fiche</Bouton>}
        </Tete>

        {refus && (
          <div className="fd-banner fd-banner--alert st-banner" role="alert">
            <Ic i={CircleX} />
            <div className="fd-banner-main"><b>La fiche n’est pas enregistrée.</b><span>{refus}</span></div>
          </div>
        )}
        {!fiche.complet && (
          <div className="fd-banner fd-banner--warning st-banner">
            <Ic i={TriangleAlert} />
            <div className="fd-banner-main">
              <b>{fiche.manquants.length > 1 ? `Il manque ${fiche.manquants.length} éléments pour que cette fiche soit complète.` : "Il manque un élément pour que cette fiche soit complète."}</b>
              <span>{fiche.manquants.join(". ")}.{couts && " En attendant, le coût affiché est un minimum."}</span>
            </div>
          </div>
        )}

        <div className="st-cols">
          <div className="st-col st-col--large">
            <div>
              <h2 className="fd-section-title st-bloc-titre">Ingrédients</h2>
              {fiche.ingredients.length === 0 ? (
                <p className="fd-caption st-note">Ce plat n’a pas encore d’ingrédients. Ils se choisissent dans la Carte : <Link className="st-lien" to={`/carte/${fiche.platId}`}>ouvrir le plat dans la Carte</Link>.</p>
              ) : (
                <div role="list" aria-label="Ingrédients du plat">
                  {fiche.ingredients.map((l) => {
                    const reglage = ingredients.find((i) => i.id === l.ingredientId);
                    return (
                      <div className="fd-row sk-ligne" role="listitem" key={l.ingredientId}>
                        <span className="fd-row-main">
                          <span className="fd-row-title st-titre-souple">{l.nom}{!l.indispensable && <span className="fd-tag">Facultatif</span>}</span>
                          <span className="fd-row-sub st-sub-souple">
                            {!l.unite ? "Choisissez son unité pour indiquer sa quantité."
                              : [l.rendement < 100 && (l.brut !== null ? `Rendement ${l.rendement} % : ${ecrireQuantite(l.brut, l.unite)} à sortir du stock` : `Rendement ${l.rendement} %`),
                                couts && l.cout !== null && `coût ${ecrireMontant(l.cout)}`, couts && l.quantite !== null && l.cout === null && "prix d’achat à indiquer"].filter(Boolean).join(", ") || "Dans l’assiette"}
                          </span>
                        </span>
                        {l.unite ? (
                          <span className="sk-ligne-champ">
                            <ChampQuantite id={`q-${l.ingredientId}`} libelle={`Quantité de ${minuscule(l.nom)}`} cache unite={l.unite} disabled={!peutModifier} erreur={erreurs[l.ingredientId]}
                              valeur={quantite(l.ingredientId, l.quantite, l.unite)} onChange={(v) => setQ((x) => ({ ...x, [l.ingredientId]: v }))} />
                          </span>
                        ) : peutModifier && reglage ? <button type="button" className="fd-btn fd-btn--small" aria-label={`Choisir l’unité de ${l.nom}`} onClick={() => setFenetre(reglage)}>Choisir l’unité</button> : null}
                        {l.unite && couts && l.cout === null && l.quantite !== null && peutModifier && reglage && (
                          <button type="button" className="fd-btn fd-btn--small" aria-label={`Indiquer le prix d’achat de ${l.nom}`} onClick={() => setFenetre(reglage)}>Indiquer le prix</button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="fd-caption st-note">Indiquez la quantité dans l’assiette. Avec un rendement, Feedy calcule ce qu’il faut sortir du stock. Pour ajouter ou retirer un ingrédient, <Link className="st-lien" to={`/carte/${fiche.platId}`}>ouvrez le plat dans la Carte</Link>.</p>
            </div>

            {fiche.options.length > 0 && (
              <div>
                <h2 className="fd-section-title st-bloc-titre">Options</h2>
                {groupes.map((g) => (
                  <div key={g}>
                    <div className="fd-day"><span>{g}</span></div>
                    <div role="list" aria-label={`Options : ${g}`}>
                      {fiche.options.filter((o) => o.groupe === g).map((o) => {
                        const reglage = ingredients.find((i) => i.id === o.ingredientId);
                        return (
                          <div className="fd-row sk-ligne" role="listitem" key={o.optionId}>
                            <span className="fd-row-main">
                              <span className="fd-row-title st-titre-souple">{o.nom}{o.supplement > 0 && <span className="fd-tag">+ {ecrireMontant(o.supplement)}</span>}</span>
                              <span className="fd-row-sub st-sub-souple">
                                {!o.ingredientId ? "Sans ingrédient : elle ne coûte rien et ne retire rien du stock."
                                  : [o.ingredient, !o.unite && "unité à choisir", couts && o.cout !== null && o.quantite !== null && `coût ${ecrireMontant(o.cout)}`].filter(Boolean).join(", ")}
                              </span>
                            </span>
                            {o.ingredientId && o.unite ? (
                              <span className="sk-ligne-champ">
                                <ChampQuantite id={`qo-${o.optionId}`} libelle={`Quantité pour l’option ${o.nom}`} cache unite={o.unite} disabled={!peutModifier} erreur={erreurs[o.optionId]}
                                  valeur={quantiteOption(o)} onChange={(v) => setQo((x) => ({ ...x, [o.optionId]: v }))} />
                              </span>
                            ) : o.ingredientId && peutModifier && reglage ? <button type="button" className="fd-btn fd-btn--small" aria-label={`Choisir l’unité de ${reglage.nom}`} onClick={() => setFenetre(reglage)}>Choisir l’unité</button> : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div>
              <div className="fd-section-header">
                <h2>Étapes de préparation</h2>
                {peutModifier && <button type="button" className="fd-btn fd-btn--small" onClick={() => reglerEtapes((x) => [...x, { texte: "", photo: null }])}><Ic i={Plus} />Ajouter une étape</button>}
              </div>
              {lesEtapes.length === 0 ? (
                <p className="fd-caption st-note">Aucune étape pour l’instant. Écrivez la préparation pas à pas : la cuisine la retrouvera au poste.</p>
              ) : (
                <ol className="sk-etapes">
                  {lesEtapes.map((x, n) => (
                    <li key={n}>
                      <span className="fd-badge fd-badge--sm" aria-hidden="true">{n + 1}</span>
                      <div className="fd-field">
                        <label className="fd-sr" htmlFor={`etape-${n}`}>Étape {n + 1}</label>
                        <textarea className="fd-input" id={`etape-${n}`} value={x.texte} disabled={!peutModifier} placeholder="Ex. Tailler le bœuf au couteau, en petits dés."
                          onChange={(e) => reglerEtapes((liste) => liste.map((y, k) => (k === n ? { ...y, texte: e.target.value } : y)))} />
                      </div>
                      {peutModifier && <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer l’étape ${n + 1}`} data-tip="Retirer" onClick={() => reglerEtapes((liste) => liste.filter((_, k) => k !== n))}><Ic i={X} /></button>}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>

          <div className="st-col">
            <div className="fd-card">
              <h2 className="fd-card-title st-bloc-titre">Coût et marge</h2>
              <div className="fd-sum"><span>Prix de vente sur place</span><span>{ecrireMontant(fiche.prix.ttc)}</span></div>
              {couts && fiche.cout !== null && fiche.marge !== null ? (
                <>
                  <div className="fd-sum"><span>Prix hors taxes</span><span>{ecrireMontant(fiche.prix.ht)}</span></div>
                  <div className="fd-sum"><span>{fiche.complet ? "Coût de revient" : "Coût de revient, au moins"}</span><span>{ecrireMontant(fiche.cout)}</span></div>
                  <div className="fd-sum fd-sum--total"><span>{fiche.complet ? "Marge" : "Marge, au plus"}</span><b>{fiche.tauxMarge === null ? ecrireMontant(fiche.marge) : ecrireTaux(fiche.tauxMarge)}</b></div>
                  {fiche.tauxMarge !== null && <p className="fd-caption st-note">Soit {ecrireMontant(fiche.marge)} par plat vendu, hors taxes.</p>}
                </>
              ) : <p className="fd-caption st-note">Votre rôle ne montre ni le coût ni la marge de ce plat.</p>}
            </div>
            {couts && (
              <div className="fd-card">
                <h2 className="fd-card-title st-bloc-titre">Prix conseillé</h2>
                {fiche.margeVisee === null ? (
                  <p className="fd-caption st-note">Indiquez la marge que vous visez : Feedy vous dira à quel prix vendre ce plat.</p>
                ) : (
                  <>
                    <div className="fd-sum"><span>Marge visée</span><span>{fiche.margeVisee} %</span></div>
                    {fiche.prixConseille && <div className="fd-sum fd-sum--total"><span>{fiche.complet ? "Prix conseillé" : "Prix conseillé, au moins"}</span><b>{ecrireMontant(fiche.prixConseille.ttc)}</b></div>}
                    {sousLaMarge(fiche) && <p className="st-note"><span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Prix de vente sous le prix conseillé</span></p>}
                    <p className="fd-caption st-note">Toutes taxes comprises : le prix le plus bas qui laisse la marge visée.</p>
                  </>
                )}
                {peutModifier && <button type="button" className="fd-btn fd-btn--small st-bloc" onClick={() => setFenetre("marges")}>{fiche.margeVisee === null ? "Indiquer la marge visée" : "Changer la marge visée"}</button>}
              </div>
            )}
          </div>
        </div>
      </form>

      {fenetre === "marges" && <FenetreMarges onFermer={() => setFenetre(null)} fait={async () => { await recharger(); dire("La marge visée est enregistrée. Le prix conseillé est à jour."); }} />}
      {fenetre && fenetre !== "marges" && <FenetreReglage ingredient={fenetre} onFermer={() => setFenetre(null)} fait={async (texte) => { await recharger(); dire(texte); }} />}
    </>
  );
}
