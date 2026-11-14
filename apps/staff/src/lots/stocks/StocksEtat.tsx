/** Stocks : l'état du stock. Ce qu'il reste de chaque ingrédient suivi, ce qui est bas ou en rupture, et ce que le stock vaut. */
import { ecrireMontant } from "@feedy/core";
import { Check, History, Package, PackageMinus, PackageX, Scale, Search, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { MenuActions } from "../../ecrans/CarteListe";
import { Squelette } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, simple, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { FenetreComparer } from "./Fournisseurs";
import { ChampQuantite, Echec, ERREUR_QUANTITE, ecrireQuantite, Filtres, lireQuantite, Onglets, ONGLETS_STOCKS, Refus, saisieDepuis, Selection } from "./commun";
import type { Article, Lieu, SorteSortie } from "./types";

/** L'état d'un ingrédient en stock, toujours avec un mot et une icône. */
export function EtatArticle({ article: a }: { article: Article }) {
  if (a.enRupture) return <span className="fd-tag fd-tag--alert"><Ic i={PackageX} />En rupture</span>;
  if (!a.suivi) return <span className="fd-tag">Non suivi</span>;
  if (a.quantite < 0) return <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />À recompter</span>;
  if (a.bas) return <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Bas</span>;
  return <span className="fd-tag fd-tag--positive"><Ic i={Check} />En stock</span>;
}

type Filtre = "suivis" | "a-recommander" | "non-suivis";

export function StocksEtat() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [etat, recharger] = useCharge(async () => {
    const [articles, lieux] = await Promise.all([api<Article[]>("GET", `${base}/stocks`), api<Lieu[]>("GET", `${base}/stocks/lieux`)]);
    return { articles, lieux };
  }, [base]);
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<Filtre>("suivis");
  const [fenetre, setFenetre] = useState<null | { sorte: "suivi" | "sortie" | "prix"; article: Article } | { sorte: "sortie"; article: null }>(null);
  const peutRegler = peut("stocks.regler"), peutSortir = peut("stocks.mouvements"), voitValeur = peut("stocks.valeur");

  const articles = etat.phase === "pret" ? etat.donnees.articles : [];
  const suivis = articles.filter((a) => a.suivi);
  const aRecommander = suivis.filter((a) => a.bas || a.enRupture);
  // rien n'est suivi : on montre d'abord ce qui peut l'être
  const filtreVu: Filtre = etat.phase === "pret" && suivis.length === 0 && filtre === "suivis" ? "non-suivis" : filtre;
  const vus = useMemo(() => {
    const q = simple(recherche.trim());
    return articles.filter((a) => (filtreVu === "suivis" ? a.suivi : filtreVu === "a-recommander" ? a.suivi && (a.bas || a.enRupture) : !a.suivi) && (!q || simple(a.nom).includes(q)));
  }, [articles, recherche, filtreVu]);

  if (etat.phase === "erreur") return <><Tete titre="Stocks" /><Echec erreur={etat.erreur} recharger={recharger} /></>;

  const valeur = suivis.reduce((s, a) => s + (a.valeur ?? 0), 0);
  const sous = etat.phase === "chargement" ? "Chargement de votre stock" : articles.length === 0 ? "Aucun ingrédient à suivre pour l’instant"
    : suivis.length === 0 ? "Aucun ingrédient suivi pour l’instant"
    : `${suivis.length} ${suivis.length > 1 ? "ingrédients suivis" : "ingrédient suivi"}, ${aRecommander.length === 0 ? "aucun à recommander" : `${aRecommander.length} à recommander`}`;

  return (
    <>
      <Tete titre="Stocks" sous={sous}>
        {articles.length > 0 && <>
          <label className="fd-sr" htmlFor="q-stock">Chercher un ingrédient</label>
          <div className="st-search"><Ic i={Search} /><input id="q-stock" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un ingrédient" /></div>
          {peutSortir && suivis.length > 0 && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ sorte: "sortie", article: null })}><Ic i={PackageMinus} />Noter une sortie</button>}
        </>}
      </Tete>
      <Onglets nom="Stocks" liste={ONGLETS_STOCKS} courant="/stocks" />

      {etat.phase === "chargement" ? <Squelette quoi="de votre stock" lignes={5} /> : articles.length === 0 ? (
        <Vide icone={Package} pastel={5} titre="Réglez d’abord vos ingrédients" actions={<Link className="fd-btn fd-btn--inline" to="/fiches/ingredients">Régler les ingrédients</Link>}>
          Pour suivre un ingrédient en stock, Feedy doit savoir s’il se compte en grammes, en millilitres ou en pièces. Cela se règle dans les Fiches techniques.
        </Vide>
      ) : (
        <>
          <Filtres nom="Ingrédients à afficher" courant={filtreVu} onChange={setFiltre}
            liste={[["suivis", `Suivis (${suivis.length})`], ["a-recommander", `À recommander (${aRecommander.length})`], ["non-suivis", `Non suivis (${articles.length - suivis.length})`]]} />
          {suivis.length === 0 && (
            <div className="fd-banner st-banner">
              <Ic i={Package} />
              <div className="fd-banner-main"><b>Choisissez les ingrédients à suivre.</b><span>Inutile de compter le sel : suivez ce qui coûte ou ce qui manque souvent. Le stock de départ viendra de votre premier inventaire ou d’une livraison.</span></div>
            </div>
          )}
          {voitValeur && suivis.length > 0 && filtreVu === "suivis" && !recherche.trim() && (
            <p className="st-bloc sk-total"><span className="fd-caption">Valeur du stock, au coût moyen</span> <b className="fd-amount">{ecrireMontant(valeur)}</b></p>
          )}
          {vus.length === 0 ? (
            recherche.trim() ? (
              <Vide icone={Search} pastel={5} titre={`Aucun ingrédient pour « ${recherche.trim()} »`} actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => setRecherche("")}>Effacer la recherche</button>}>
                Vérifiez l’orthographe, ou regardez dans un autre filtre.
              </Vide>
            ) : filtreVu === "a-recommander" ? (
              <Vide icone={Check} pastel={1} titre="Rien à recommander">Aucun ingrédient suivi n’est à son seuil ni en rupture.</Vide>
            ) : (
              <Vide icone={Check} pastel={1} titre="Tous vos ingrédients réglés sont suivis">Pour en ajouter, donnez une unité à d’autres ingrédients dans les Fiches techniques.</Vide>
            )
          ) : (
            <div className="st-bloc" role="list" aria-label="Ingrédients en stock">
              {vus.map((a) => (
                <div className="fd-row st-ing" role="listitem" key={a.ingredientId}>
                  <span className="fd-badge" data-pastel={a.enRupture ? 6 : a.suivi && (a.bas || a.quantite < 0) ? 3 : 5} aria-hidden="true"><Ic i={a.enRupture ? PackageX : Package} /></span>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{a.nom}<EtatArticle article={a} /></span>
                    <span className="fd-row-sub">
                      {a.suivi
                        ? [a.lieu ?? "Sans lieu de stockage", a.seuil === null ? "pas de seuil d’alerte" : `seuil à ${ecrireQuantite(a.seuil, a.unite)}`, voitValeur && a.valeur !== null && `vaut ${ecrireMontant(a.valeur)}`].filter(Boolean).join(", ")
                        : "Les ventes ne le retirent pas du stock."}
                    </span>
                  </span>
                  {a.suivi && <span className="fd-row-end sk-quantite-lue">{a.lisible}</span>}
                  <span className="st-line">
                    {!a.suivi && peutRegler && <button type="button" className="fd-btn fd-btn--small" aria-label={`Suivre ${a.nom} en stock`} onClick={() => setFenetre({ sorte: "suivi", article: a })}>Suivre</button>}
                    {a.suivi && peutSortir && <button type="button" className="fd-btn fd-btn--small" aria-label={`Noter une sortie de ${a.nom}`} onClick={() => setFenetre({ sorte: "sortie", article: a })}>Sortie</button>}
                    <MenuActions nom={a.nom}>
                      {(fermer) => (
                        <>
                          <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutRegler} onClick={() => { fermer(); setFenetre({ sorte: "suivi", article: a }); }}><Ic i={SlidersHorizontal} />Régler le suivi</button>
                          <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); aller(`/stocks/mouvements?ingredient=${a.ingredientId}`); }}><Ic i={History} />Voir ses mouvements</button>
                          <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); setFenetre({ sorte: "prix", article: a }); }}><Ic i={Scale} />Comparer les prix</button>
                        </>
                      )}
                    </MenuActions>
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {fenetre?.sorte === "suivi" && (
        <FenetreSuivi article={fenetre.article} lieux={etat.phase === "pret" ? etat.donnees.lieux : []} onFermer={() => setFenetre(null)}
          fait={async (texte) => { await recharger(); dire(texte); }} />
      )}
      {fenetre?.sorte === "sortie" && (
        <FenetreSortie articles={suivis} depart={fenetre.article} onFermer={() => setFenetre(null)}
          fait={async (texte, rupture) => { await recharger(); dire(texte); if (rupture) dire(rupture, { alerte: true }); }} />
      )}
      {fenetre?.sorte === "prix" && <FenetreComparer ingredientId={fenetre.article.ingredientId} nom={fenetre.article.nom} onFermer={() => setFenetre(null)} />}
    </>
  );
}

/** Le suivi d'un ingrédient : suivi ou non, son seuil d'alerte, la quantité à recommander et son lieu de stockage. */
function FenetreSuivi({ article: a, lieux, fait, onFermer }: { article: Article; lieux: Lieu[]; fait: (texte: string) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  // ouvrir la fenêtre d'un ingrédient non suivi, c'est vouloir le suivre : l'interrupteur est déjà en place
  const [suivi, setSuivi] = useState(true);
  const [seuil, setSeuil] = useState(() => saisieDepuis(a.seuil, a.unite));
  const [aRecommander, setARecommander] = useState(() => saisieDepuis(a.aRecommander, a.unite));
  const [lieuId, setLieuId] = useState(a.lieuId ?? "");
  const [erreurs, setErreurs] = useState<{ seuil?: string; aRecommander?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);

  const valider = async () => {
    const s = lireQuantite(seuil), r = lireQuantite(aRecommander);
    const err: typeof erreurs = {};
    if (s === "erreur") err.seuil = ERREUR_QUANTITE;
    if (r === "erreur" || r === 0) err.aRecommander = ERREUR_QUANTITE;
    setErreurs(err);
    if (Object.keys(err).length) return;
    setOccupe(true);
    try {
      await api("PUT", `${base}/stocks/ingredients/${a.ingredientId}`, { suivi, seuil: s, aRecommander: r, lieuId: lieuId || null });
      await fait(!suivi ? `${a.nom} n’est plus suivi en stock.` : a.suivi ? `Le suivi de ${a.nom} est enregistré.` : `${a.nom} est suivi en stock. Son stock de départ viendra d’un inventaire ou d’une livraison.`);
      onFermer();
    } catch (e) {
      const champ = e instanceof ErreurApi && typeof e.detail?.champ === "string" ? e.detail.champ : null;
      setErreurs(champ === "seuil" || champ === "aRecommander" ? { [champ]: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };

  return (
    <Fenetre titre={`Suivi : ${a.nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer le suivi</Bouton></>}>
      <label className="fd-setting">
        <span className="st-setting-texte"><b>Suivre cet ingrédient en stock</b><span className="fd-caption">Chaque vente le retire du stock. À zéro, ses plats deviennent indisponibles.</span></span>
        <input className="fd-switch" type="checkbox" role="switch" checked={suivi} onChange={(e) => setSuivi(e.target.checked)} />
      </label>
      {suivi && <>
        <ChampQuantite id="suivi-seuil" libelle="Seuil d’alerte" unite={a.unite} valeur={seuil} onChange={setSeuil} erreur={erreurs.seuil} aide="À ce niveau ou dessous, l’ingrédient est signalé « bas » et proposé à la commande. Vide : pas d’alerte." />
        <ChampQuantite id="suivi-recommander" libelle="Quantité à recommander" unite={a.unite} valeur={aRecommander} onChange={setARecommander} erreur={erreurs.aRecommander} aide="Ce que vous commandez au moins à chaque fois. Facultatif." />
        <Selection id="suivi-lieu" libelle="Lieu de stockage" valeur={lieuId} onChange={setLieuId} aide={lieux.length === 0 ? "Vous n’avez pas encore de lieu. Ils se créent dans l’onglet « Lieux de stockage »." : undefined}>
          <option value="">Sans lieu</option>
          {lieux.map((l) => <option key={l.id} value={l.id}>{l.nom}</option>)}
        </Selection>
      </>}
      <Refus>{erreurs.general}</Refus>
    </Fenetre>
  );
}

const SORTIES: [SorteSortie, string, string][] = [["perte", "Perte", "Perte notée"], ["casse", "Casse", "Casse notée"], ["repas-personnel", "Repas du personnel", "Repas du personnel noté"]];

/** Noter ce qui sort du stock sans être vendu : une perte, une casse, un repas du personnel. */
export function FenetreSortie({ articles, depart, fait, onFermer }: { articles: Article[]; depart: Article | null; fait: (texte: string, rupture: string | null) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [ingredientId, setIngredientId] = useState(depart?.ingredientId ?? "");
  const [sorte, setSorte] = useState<SorteSortie>("perte");
  const article = articles.find((a) => a.ingredientId === ingredientId);
  const [quantite, setQuantite] = useState(() => saisieDepuis(null, depart?.unite ?? null));
  const [raison, setRaison] = useState("");
  const [erreurs, setErreurs] = useState<{ ingredient?: string; quantite?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);

  const choisir = (id: string) => {
    setIngredientId(id);
    const a = articles.find((x) => x.ingredientId === id);
    setQuantite((q) => ({ ...saisieDepuis(null, a?.unite ?? null), texte: q.texte }));
  };
  const valider = async () => {
    const q = lireQuantite(quantite);
    const err: typeof erreurs = {};
    if (!article) err.ingredient = "Choisissez l’ingrédient sorti du stock.";
    if (q === null || q === 0) err.quantite = "Indiquez la quantité sortie."; else if (q === "erreur") err.quantite = ERREUR_QUANTITE;
    setErreurs(err);
    if (!article || Object.keys(err).length) return;
    setOccupe(true);
    try {
      const r = await api<{ quantite: number; rupture: string | null }>("POST", `${base}/stocks/mouvements`, { ingredientId, sorte, quantite: q, ...(raison.trim() && { raison: raison.trim() }) });
      await fait(`${SORTIES.find(([cle]) => cle === sorte)![2]} : il reste ${ecrireQuantite(r.quantite, article.unite)} de ${article.nom}.`, r.rupture);
      onFermer();
    } catch (e) {
      setErreurs(e instanceof ErreurApi && e.detail?.champ === "quantite" ? { quantite: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };

  return (
    <Fenetre titre="Noter une sortie" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Noter la sortie</Bouton></>}>
      <Selection id="sortie-ingredient" libelle="Ingrédient" valeur={ingredientId} onChange={choisir} erreur={erreurs.ingredient}>
        <option value="">Choisir un ingrédient</option>
        {articles.map((a) => <option key={a.ingredientId} value={a.ingredientId}>{a.nom} ({a.lisible} en stock)</option>)}
      </Selection>
      <div className="fd-field">
        <span className="fd-field-label" id="sortie-sorte">Ce qui s’est passé</span>
        <div className="fd-pills" role="group" aria-labelledby="sortie-sorte">
          {SORTIES.map(([cle, mot]) => <button type="button" className="fd-pill st-cible" key={cle} aria-pressed={sorte === cle} onClick={() => setSorte(cle)}>{mot}</button>)}
        </div>
      </div>
      {article && <ChampQuantite id="sortie-quantite" libelle="Quantité sortie" unite={article.unite} valeur={quantite} onChange={setQuantite} erreur={erreurs.quantite} />}
      <Champ id="sortie-raison" libelle="Raison (facultatif)" valeur={raison} onChange={setRaison} autoComplete="off" placeholder="Ex. Date dépassée" />
      <Refus>{erreurs.general}</Refus>
    </Fenetre>
  );
}
