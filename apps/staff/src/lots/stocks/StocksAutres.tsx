/** Stocks : l'historique des mouvements, et les lieux de stockage. */
import { ClipboardCheck, History, type LucideIcon, MapPin, PackageMinus, PackagePlus, Pencil, Plus, Soup, Trash2, Utensils } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { MenuActions } from "../../ecrans/CarteListe";
import { Confirmer, ecrireMoment, FenetreNom, Squelette } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Echec, ecrireEcart, ecrireQuantite, Onglets, ONGLETS_STOCKS, Selection } from "./commun";
import type { Article, Lieu, Mouvement, SorteMouvement } from "./types";

const SORTES: Record<SorteMouvement, { nom: string; icone: LucideIcon; pastel: number }> = {
  reception: { nom: "Livraison reçue", icone: PackagePlus, pastel: 1 },
  vente: { nom: "Vente", icone: Utensils, pastel: 5 },
  perte: { nom: "Perte", icone: Trash2, pastel: 6 },
  casse: { nom: "Casse", icone: PackageMinus, pastel: 2 },
  "repas-personnel": { nom: "Repas du personnel", icone: Soup, pastel: 8 },
  inventaire: { nom: "Correction d’inventaire", icone: ClipboardCheck, pastel: 3 },
};
const PAR_PAGE = 50;

export function StocksMouvements() {
  const { base } = useEtablissement();
  const dire = useDire();
  const [params, setParams] = useSearchParams();
  const ingredientId = params.get("ingredient") ?? "";
  const [sorte, setSorte] = useState<SorteMouvement | "">("");
  const requete = (avant?: number) => `${base}/stocks/mouvements?limite=${PAR_PAGE}${ingredientId ? `&ingredientId=${ingredientId}` : ""}${sorte ? `&sorte=${sorte}` : ""}${avant ? `&avant=${avant}` : ""}`;
  const [etat, recharger] = useCharge(async () => {
    const [mouvements, articles] = await Promise.all([api<Mouvement[]>("GET", requete()), api<Article[]>("GET", `${base}/stocks`)]);
    return { mouvements, articles };
  }, [base, ingredientId, sorte]);
  // les pages suivantes s'ajoutent sous la première ; changer de filtre repart du début
  const [suite, setSuite] = useState<Mouvement[]>([]);
  const [fin, setFin] = useState(false);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { setSuite([]); setFin(false); }, [base, ingredientId, sorte]);

  if (etat.phase === "erreur") return <><Tete titre="Stocks" /><Echec erreur={etat.erreur} recharger={recharger} /></>;

  const articles = etat.phase === "pret" ? etat.donnees.articles : [];
  const unites = new Map(articles.map((a) => [a.ingredientId, a.unite]));
  const mouvements = etat.phase === "pret" ? [...etat.donnees.mouvements, ...suite] : [];
  const ilEnReste = etat.phase === "pret" && !fin && (suite.length ? suite.length % PAR_PAGE === 0 : etat.donnees.mouvements.length === PAR_PAGE);
  const plus = async () => {
    setOccupe(true);
    try {
      const page = await api<Mouvement[]>("GET", requete(mouvements[mouvements.length - 1]?.id));
      setSuite((s) => [...s, ...page]);
      if (page.length < PAR_PAGE) setFin(true);
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  const filtre = ingredientId || sorte;
  /** Sans son unité (un ingrédient retiré depuis), on ne peut écrire que le nombre. */
  const ecrire = (q: number, id: string, signe: boolean) => { const u = unites.get(id); return u ? (signe ? ecrireEcart(q, u) : ecrireQuantite(q, u)) : `${signe ? (q < 0 ? "− " : "+ ") : ""}${signe ? Math.abs(q) : q}`; };

  return (
    <>
      <Tete titre="Stocks" sous={etat.phase === "chargement" ? "Chargement des mouvements" : "Tout ce qui est entré et sorti du stock, du plus récent au plus ancien"} />
      <Onglets nom="Stocks" liste={ONGLETS_STOCKS} courant="/stocks/mouvements" />
      <div className="fd-form st-bloc sk-filtres">
        <Selection id="mv-ingredient" libelle="Ingrédient" valeur={ingredientId} onChange={(v) => setParams(v ? { ingredient: v } : {}, { replace: true })}>
          <option value="">Tous les ingrédients</option>
          {articles.map((a) => <option key={a.ingredientId} value={a.ingredientId}>{a.nom}</option>)}
        </Selection>
        <Selection id="mv-sorte" libelle="Mouvement" valeur={sorte} onChange={(v) => setSorte(v as SorteMouvement | "")}>
          <option value="">Tous les mouvements</option>
          {(Object.keys(SORTES) as SorteMouvement[]).map((s) => <option key={s} value={s}>{SORTES[s].nom}</option>)}
        </Selection>
      </div>

      {etat.phase === "chargement" ? <Squelette quoi="des mouvements" lignes={5} /> : mouvements.length === 0 ? (
        filtre ? (
          <Vide icone={History} pastel={5} titre="Aucun mouvement pour ce filtre" actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => { setSorte(""); setParams({}, { replace: true }); }}>Voir tous les mouvements</button>}>
            Choisissez un autre ingrédient ou un autre mouvement.
          </Vide>
        ) : (
          <Vide icone={History} pastel={5} titre="Aucun mouvement pour l’instant" actions={<Link className="fd-btn fd-btn--inline" to="/stocks">Voir l’état du stock</Link>}>
            Les mouvements s’écrivent d’eux-mêmes : à chaque vente d’un plat dont un ingrédient est suivi, à chaque livraison reçue, perte notée ou inventaire clôturé.
          </Vide>
        )
      ) : (
        <div className="st-bloc" role="list" aria-label="Mouvements du stock">
          {mouvements.map((m) => {
            const s = SORTES[m.sorte];
            return (
              <div className="fd-row st-ing" role="listitem" key={m.id}>
                <span className="fd-badge" data-pastel={s.pastel} aria-hidden="true"><Ic i={s.icone} /></span>
                <span className="fd-row-main">
                  <span className="fd-row-title st-titre-souple">{m.ingredient}</span>
                  <span className="fd-row-sub">{s.nom}{m.raison ? ` : ${m.raison}` : ""}, {m.parNom ? `par ${m.parNom}` : "noté par Feedy"}, {ecrireMoment(m.le).replace(/^[AHL]/, (c) => c.toLowerCase())}</span>
                </span>
                <span className="fd-row-end st-row-etat"><span>{ecrire(m.quantite, m.ingredientId, true)}</span><span className="fd-caption">reste {ecrire(m.stockApres, m.ingredientId, false)}</span></span>
              </div>
            );
          })}
        </div>
      )}
      {ilEnReste && <div className="st-line st-bloc"><Bouton classe="fd-btn--small" occupe={occupe} onClick={() => void plus()}>Afficher les mouvements plus anciens</Bouton></div>}
    </>
  );
}

export function StocksLieux() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [lieux, articles] = await Promise.all([api<Lieu[]>("GET", `${base}/stocks/lieux`), api<Article[]>("GET", `${base}/stocks`)]);
    return { lieux, articles };
  }, [base]);
  const [fenetre, setFenetre] = useState<null | "nouveau" | { sorte: "renommer" | "supprimer"; lieu: Lieu }>(null);
  const peutRegler = peut("stocks.regler");

  if (etat.phase === "erreur") return <><Tete titre="Stocks" /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  const lieux = etat.phase === "pret" ? etat.donnees.lieux : [];
  const ranges = (id: string) => (etat.phase === "pret" ? etat.donnees.articles.filter((a) => a.lieuId === id) : []);
  const ajouter = peutRegler && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre("nouveau")}><Ic i={Plus} />Ajouter un lieu</button>;

  return (
    <>
      <Tete titre="Stocks" sous={etat.phase === "chargement" ? "Chargement de vos lieux" : lieux.length === 0 ? "Aucun lieu de stockage pour l’instant" : `${lieux.length} ${lieux.length > 1 ? "lieux" : "lieu"} de stockage`}>
        {lieux.length > 0 && ajouter}
      </Tete>
      <Onglets nom="Stocks" liste={ONGLETS_STOCKS} courant="/stocks/lieux" />

      {etat.phase === "chargement" ? <Squelette quoi="de vos lieux de stockage" lignes={3} /> : lieux.length === 0 ? (
        <Vide icone={MapPin} pastel={7} titre="Ajoutez vos lieux de stockage" actions={ajouter}>
          La réserve, le frigo, le bar : rangez chaque ingrédient dans son lieu, et l’inventaire se fera lieu par lieu, à plusieurs.
        </Vide>
      ) : (
        <div className="st-bloc" role="list" aria-label="Lieux de stockage">
          {lieux.map((l) => {
            const n = ranges(l.id);
            return (
              <div className="fd-row st-ing" role="listitem" key={l.id}>
                <span className="fd-badge" data-pastel="7" aria-hidden="true"><Ic i={MapPin} /></span>
                <span className="fd-row-main">
                  <span className="fd-row-title">{l.nom}</span>
                  <span className="fd-row-sub">{n.length === 0 ? "Aucun ingrédient rangé ici" : n.map((a) => a.nom).join(", ")}</span>
                </span>
                {peutRegler && (
                  <MenuActions nom={l.nom}>
                    {(fermer) => (
                      <>
                        <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); setFenetre({ sorte: "renommer", lieu: l }); }}><Ic i={Pencil} />Renommer</button>
                        <div className="fd-menu-sep" role="separator" />
                        <button type="button" className="fd-menu-item is-danger" role="menuitem" onClick={() => { fermer(); setFenetre({ sorte: "supprimer", lieu: l }); }}><Ic i={Trash2} />Supprimer</button>
                      </>
                    )}
                  </MenuActions>
                )}
              </div>
            );
          })}
        </div>
      )}
      {etat.phase === "pret" && lieux.length > 0 && <p className="fd-caption st-note">Pour ranger un ingrédient dans un lieu, ouvrez « Régler le suivi » depuis <Link className="st-lien" to="/stocks">l’état du stock</Link>.</p>}

      {fenetre === "nouveau" && (
        <FenetreNom titre="Ajouter un lieu de stockage" libelle="Nom du lieu" exemple="Ex. Réserve" bouton="Ajouter le lieu" onFermer={() => setFenetre(null)}
          faire={async (nom) => { await api("POST", `${base}/stocks/lieux`, { nom }); await recharger(); dire(`Le lieu « ${nom} » est ajouté.`); }} />
      )}
      {fenetre && fenetre !== "nouveau" && fenetre.sorte === "renommer" && (
        <FenetreNom titre="Renommer le lieu" libelle="Nom du lieu" bouton="Renommer" depart={fenetre.lieu.nom} onFermer={() => setFenetre(null)}
          faire={async (nom) => { await api("PATCH", `${base}/stocks/lieux/${fenetre.lieu.id}`, { nom }); await recharger(); dire(`Le lieu s’appelle maintenant « ${nom} ».`); }} />
      )}
      {fenetre && fenetre !== "nouveau" && fenetre.sorte === "supprimer" && (
        <Confirmer titre={`Supprimer le lieu « ${fenetre.lieu.nom} » ?`} bouton="Supprimer le lieu" onFermer={() => setFenetre(null)}
          faire={async () => { await api("DELETE", `${base}/stocks/lieux/${fenetre.lieu.id}`); await recharger(); dire(`Le lieu « ${fenetre.lieu.nom} » est supprimé. Ses ingrédients restent en stock, sans lieu.`); }}>
          Ses ingrédients restent en stock, sans lieu : vous pourrez les ranger ailleurs. Le lieu, lui, ne se récupère pas.
        </Confirmer>
      )}
    </>
  );
}
