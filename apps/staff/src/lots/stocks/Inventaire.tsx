/** Stocks : l'inventaire. Pensé pour la tablette et le doigt : on compte lieu par lieu, à plusieurs, puis on clôture et on lit les écarts. */
import { Check, ClipboardCheck, ClipboardList, PackageCheck, PackageX, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Confirmer, ecrireMoment, Squelette } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Ic, minuscule, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ChampQuantite, Echec, ERREUR_QUANTITE, ecrireEcart, ecrireMontantSigne, ecrireQuantite, lireQuantite, Onglets, ONGLETS_STOCKS, saisieDepuis, type SaisieQ, Selection } from "./commun";
import type { ArticleInventaire, Cloture, EcartsInventaire, InventaireEnCours, InventairePasse, Lieu } from "./types";

const moment = (iso: string) => minuscule(ecrireMoment(iso));

export function Inventaire() {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [{ inventaire }, passes, lieux] = await Promise.all([api<{ inventaire: InventaireEnCours | null }>("GET", `${base}/stocks/inventaire`), api<InventairePasse[]>("GET", `${base}/stocks/inventaires`), api<Lieu[]>("GET", `${base}/stocks/lieux`)]);
    return { inventaire, passes, lieux };
  }, [base]);
  const [occupe, setOccupe] = useState(false);

  if (etat.phase === "erreur") return <><Tete titre="Stocks" /><Onglets nom="Stocks" liste={ONGLETS_STOCKS} courant="/stocks/inventaire" /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre="Stocks" sous="Chargement de l’inventaire" /><Onglets nom="Stocks" liste={ONGLETS_STOCKS} courant="/stocks/inventaire" /><Squelette quoi="de l’inventaire" /></>;
  const { inventaire, passes, lieux } = etat.donnees;
  if (inventaire) return <Comptage inventaire={inventaire} lieux={lieux} recharger={recharger} />;

  const ouvrir = async () => {
    setOccupe(true);
    try { await api("POST", `${base}/stocks/inventaire`); await recharger(); }
    catch (e) { dire(messageDe(e), { alerte: true }); if (e instanceof ErreurApi && e.code === "inventaire-en-cours") await recharger(); }
    finally { setOccupe(false); }
  };
  const bouton = <Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => void ouvrir()}><Ic i={ClipboardList} />Ouvrir un inventaire</Bouton>;

  return (
    <>
      <Tete titre="Stocks" sous={passes.length === 0 ? "Aucun inventaire pour l’instant" : `Dernier inventaire clôturé ${moment(passes[0]!.clotureLe)}`}>{passes.length > 0 && bouton}</Tete>
      <Onglets nom="Stocks" liste={ONGLETS_STOCKS} courant="/stocks/inventaire" />
      {passes.length === 0 ? (
        <Vide icone={ClipboardList} pastel={3} titre="Faites votre premier inventaire" actions={bouton}>
          Comptez ce que vous avez, lieu par lieu, sur une tablette. À la clôture, le stock prend ce que vous avez compté et Feedy vous donne l’écart de chaque produit, en quantité et en valeur.
        </Vide>
      ) : (
        <>
          <h2 className="fd-section-title st-bloc">Inventaires clôturés</h2>
          <div role="list" aria-label="Inventaires clôturés">
            {passes.map((p) => (
              <div role="listitem" key={p.id}>
                <Link className="fd-row" to={`/stocks/inventaire/${p.id}`}>
                  <span className="fd-badge" data-pastel="3" aria-hidden="true"><Ic i={ClipboardCheck} /></span>
                  <span className="fd-row-main">
                    <span className="fd-row-title">Inventaire clôturé {moment(p.clotureLe)}</span>
                    <span className="fd-row-sub">{p.produits} {p.produits > 1 ? "produits comptés" : "produit compté"}</span>
                  </span>
                  <span className="fd-row-end st-row-etat"><span>{p.valeur === 0 ? "Aucun écart" : ecrireMontantSigne(p.valeur)}</span><span className="fd-caption">écart en valeur</span></span>
                </Link>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

const cle = (ingredientId: string, lieu: string) => `${ingredientId}|${lieu}`;

/** L'inventaire en cours. Chacun choisit son lieu et saisit ce qu'il compte : chaque quantité s'enregistre dès qu'on quitte son champ. */
function Comptage({ inventaire, lieux, recharger }: { inventaire: InventaireEnCours; lieux: Lieu[]; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const articles = inventaire.articles;
  const sansLieu = articles.some((a) => !a.lieuId || !lieux.some((l) => l.id === a.lieuId));
  // « » : les produits qui n'ont pas de lieu
  const [lieu, setLieu] = useState<string>(() => lieux.find((l) => articles.some((a) => a.lieuId === l.id))?.id ?? (sansLieu || !lieux.length ? "" : lieux[0]!.id));
  const [saisies, setSaisies] = useState<Record<string, SaisieQ>>({});
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [ajoutes, setAjoutes] = useState<Record<string, string[]>>({});
  const [fenetre, setFenetre] = useState<null | "cloturer" | "abandonner">(null);

  const compteIci = (a: ArticleInventaire) => a.comptages.find((c) => (c.lieuId ?? "") === lieu) ?? null;
  const ici = (a: ArticleInventaire) => (lieu === "" ? !a.lieuId || !lieux.some((l) => l.id === a.lieuId) : a.lieuId === lieu) || compteIci(a) !== null || (ajoutes[lieu] ?? []).includes(a.ingredientId);
  const visibles = articles.filter(ici), autres = articles.filter((a) => !ici(a));
  const comptes = articles.filter((a) => a.compte !== null).length;
  const valeur = (a: ArticleInventaire) => saisies[cle(a.ingredientId, lieu)] ?? saisieDepuis(compteIci(a)?.quantite ?? null, a.unite);

  const noter = async (a: ArticleInventaire) => {
    const k = cle(a.ingredientId, lieu), v = lireQuantite(valeur(a));
    if (v === "erreur") { setErreurs((e) => ({ ...e, [k]: ERREUR_QUANTITE })); return; }
    setErreurs(({ [k]: _corrigee, ...reste }) => reste);
    if (v === (compteIci(a)?.quantite ?? null)) return;
    try {
      await api("PUT", `${base}/stocks/inventaires/${inventaire.id}/comptages`, { ingredientId: a.ingredientId, lieuId: lieu || null, quantite: v });
      await recharger();
    } catch (e) {
      setErreurs((x) => ({ ...x, [k]: messageDe(e) }));
      // l'inventaire a été clôturé ou abandonné par quelqu'un d'autre : on revient à l'accueil de l'inventaire
      if (e instanceof ErreurApi && (e.code === "inventaire-cloture" || e.statut === 404)) { dire(messageDe(e), { alerte: true }); await recharger(); }
    }
  };

  const nomLieu = lieu === "" ? "Sans lieu" : lieux.find((l) => l.id === lieu)?.nom ?? "";
  const pilules: [string, string][] = [...lieux.map((l) => [l.id, l.nom] as [string, string]), ...(sansLieu || !lieux.length ? [["", lieux.length ? "Sans lieu" : "Tous les produits"] as [string, string]] : [])];

  return (
    <>
      <Tete titre="Inventaire en cours" sous={<><Link to="/stocks">Stocks</Link>, ouvert {moment(inventaire.ouvertLe)}</>}>
        <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("abandonner")}>Abandonner</button>
        <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre("cloturer")}><Ic i={ClipboardCheck} />Clôturer l’inventaire</button>
      </Tete>

      {articles.length === 0 ? (
        <Vide icone={ClipboardList} pastel={3} titre="Aucun ingrédient à compter" actions={<Link className="fd-btn fd-btn--inline" to="/stocks">Choisir les ingrédients suivis</Link>}>
          L’inventaire compte les ingrédients suivis en stock, et aucun ne l’est encore. Choisissez-les, puis revenez compter.
        </Vide>
      ) : (
        // au doigt, sur tablette : les mesures « confort » même sur un grand écran
        <div data-density="comfort" className="sk-inventaire">
          <p className="sk-avance" role="status"><b className="fd-amount">{comptes} sur {articles.length}</b> <span className="fd-caption">{articles.length > 1 ? "produits comptés" : "produit compté"}. Chaque quantité s’enregistre dès que vous quittez son champ.</span></p>
          {pilules.length > 1 && (
            <div className="fd-pills" role="group" aria-label="Lieu où vous comptez">
              {pilules.map(([id, nom]) => {
                const n = articles.filter((a) => (id === "" ? !a.lieuId || !lieux.some((l) => l.id === a.lieuId) : a.lieuId === id)).length;
                return <button type="button" className="fd-pill st-cible" key={id || "sans"} aria-pressed={lieu === id} onClick={() => setLieu(id)}>{nom} ({n})</button>;
              })}
            </div>
          )}

          {visibles.length === 0 ? (
            <p className="fd-caption st-bloc">Aucun produit n’est rangé dans ce lieu. Vous pouvez y compter un produit rangé ailleurs.</p>
          ) : (
            <div role="list" aria-label={`Produits à compter : ${nomLieu}`}>
              {visibles.map((a) => {
                const c = compteIci(a), k = cle(a.ingredientId, lieu);
                const ailleurs = a.comptages.filter((x) => (x.lieuId ?? "") !== lieu).reduce((s, x) => s + x.quantite, 0);
                return (
                  <div className="fd-row sk-ligne" role="listitem" key={a.ingredientId}>
                    <span className="fd-row-main">
                      <span className="fd-row-title st-titre-souple">{a.nom}{c && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Compté</span>}</span>
                      <span className="fd-row-sub st-sub-souple">
                        Le stock attend {ecrireQuantite(a.attendu, a.unite)}
                        {a.comptages.some((x) => (x.lieuId ?? "") !== lieu) && `, ${ecrireQuantite(ailleurs, a.unite)} déjà ${ailleurs > 1 ? "comptés" : "compté"} ailleurs`}
                        {c?.parNom && `, compté par ${c.parNom}`}
                      </span>
                    </span>
                    <span className="sk-ligne-champ">
                      <ChampQuantite id={`inv-${a.ingredientId}`} libelle={`Quantité comptée de ${minuscule(a.nom)}`} cache unite={a.unite} valeur={valeur(a)} erreur={erreurs[k]} placeholder="Compté"
                        onChange={(v) => setSaisies((s) => ({ ...s, [k]: v }))} onBlur={() => void noter(a)} />
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {autres.length > 0 && (
            <div className="st-bloc sk-etroit">
              <Selection id="inv-autre" libelle="Compter ici un produit rangé ailleurs" valeur="" onChange={(id) => { if (id) setAjoutes((x) => ({ ...x, [lieu]: [...(x[lieu] ?? []), id] })); }}>
                <option value="">Choisir un produit</option>
                {autres.map((a) => <option key={a.ingredientId} value={a.ingredientId}>{a.nom}{a.lieu ? ` (${a.lieu})` : ""}</option>)}
              </Selection>
            </div>
          )}
          <div className="st-line st-bloc">
            <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre("cloturer")}><Ic i={ClipboardCheck} />Clôturer l’inventaire</button>
          </div>
        </div>
      )}

      {fenetre === "cloturer" && (
        <Confirmer titre="Clôturer l’inventaire ?" bouton="Clôturer l’inventaire" onFermer={() => setFenetre(null)}
          faire={async () => {
            const cloture = await api<Cloture>("POST", `${base}/stocks/inventaires/${inventaire.id}/cloture`);
            aller(`/stocks/inventaire/${cloture.inventaireId}`, { state: { cloture } });
          }}>
          {comptes === 0 ? "Rien n’a encore été compté : comptez au moins un produit avant de clôturer."
            : `${comptes} ${comptes > 1 ? "produits comptés" : "produit compté"} sur ${articles.length}. Le stock de chaque produit compté prendra la quantité comptée. ${comptes < articles.length ? "Les produits non comptés ne changent pas. " : ""}Un produit compté à zéro passera en rupture. Une clôture ne s’annule pas.`}
        </Confirmer>
      )}
      {fenetre === "abandonner" && (
        <Confirmer titre="Abandonner cet inventaire ?" bouton="Abandonner l’inventaire" onFermer={() => setFenetre(null)}
          faire={async () => { await api("DELETE", `${base}/stocks/inventaires/${inventaire.id}`); await recharger(); dire("L’inventaire est abandonné. Le stock n’a pas changé."); }}>
          Tout ce qui a été compté sera effacé, et le stock ne changera pas. Vous pourrez ouvrir un nouvel inventaire quand vous voudrez.
        </Confirmer>
      )}
    </>
  );
}

/** Les écarts d'un inventaire clôturé : par produit, en quantité et en valeur. */
export function InventaireEcarts() {
  const { inventaireId } = useParams();
  const { base } = useEtablissement();
  const cloture = (useLocation().state as { cloture?: Cloture } | null)?.cloture;
  const [etat, recharger] = useCharge(() => api<EcartsInventaire>("GET", `${base}/stocks/inventaires/${inventaireId}`).catch((e) => { if (e instanceof ErreurApi && e.statut === 404) return null; throw e; }), [base, inventaireId]);
  const [filtre, setFiltre] = useState<"tous" | "ecarts">("tous");
  const fil = <><Link to="/stocks/inventaire">Stocks, inventaire</Link></>;

  if (etat.phase === "erreur") return <><Tete titre="Écarts d’inventaire" sous={fil} /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre="Écarts d’inventaire" sous={fil} /><Squelette quoi="des écarts" lignes={5} /></>;
  if (!etat.donnees) return (
    <>
      <Tete titre="Inventaire introuvable" sous={fil} />
      <Vide icone={ClipboardList} pastel={6} titre="Cet inventaire n’existe pas, ou n’est pas clôturé" actions={<Link className="fd-btn fd-btn--inline" to="/stocks/inventaire">Revenir à l’inventaire</Link>}>
        Les écarts se lisent une fois l’inventaire clôturé.
      </Vide>
    </>
  );
  const inv = etat.donnees;
  const avecEcart = inv.ecarts.filter((e) => e.ecart !== 0);
  const lignes = filtre === "tous" ? inv.ecarts : avecEcart;

  return (
    <>
      <Tete titre="Écarts d’inventaire" sous={<><Link to="/stocks/inventaire">Stocks, inventaire</Link> clôturé {moment(inv.clotureLe)}</>}>
        <Link className="fd-btn fd-btn--small" to="/stocks">Voir l’état du stock</Link>
      </Tete>

      {cloture?.inventaireId === inv.inventaireId && (
        <div role="status">
          <div className="fd-banner fd-banner--positive st-banner"><Ic i={Check} /><div className="fd-banner-main"><b>L’inventaire est clôturé. Le stock est à jour.</b>
            <span>{cloture.nonComptes.length === 0 ? "Tous les produits suivis ont été comptés." : `Non comptés, donc inchangés : ${cloture.nonComptes.map((n) => minuscule(n.ingredient)).join(", ")}.`}</span></div></div>
          {cloture.ruptures.map((r) => <div className="fd-banner fd-banner--warning st-banner" key={r}><Ic i={PackageX} /><div className="fd-banner-main"><b>{r}</b><span>Compté à zéro : toute l’équipe a été prévenue.</span></div></div>)}
          {cloture.retours.map((r) => <div className="fd-banner st-banner" key={r}><Ic i={PackageCheck} /><div className="fd-banner-main"><b>{r}</b></div></div>)}
        </div>
      )}

      <p className="st-bloc sk-total">
        <span className="fd-caption">Écart total en valeur</span> <b className="fd-amount">{inv.valeur === 0 ? "Aucun écart" : ecrireMontantSigne(inv.valeur)}</b>
        <span className="fd-caption"> {inv.ecarts.length} {inv.ecarts.length > 1 ? "produits comptés" : "produit compté"}, {avecEcart.length === 0 ? "tous justes" : `${avecEcart.length} avec un écart`}. {inv.valeur < 0 && "Il manque de la marchandise par rapport à ce que le stock attendait."}</span>
      </p>
      {avecEcart.length > 0 && avecEcart.length < inv.ecarts.length && (
        <div className="fd-pills st-bloc" role="group" aria-label="Produits à afficher">
          <button type="button" className="fd-pill st-cible" aria-pressed={filtre === "tous"} onClick={() => setFiltre("tous")}>Tous les produits</button>
          <button type="button" className="fd-pill st-cible" aria-pressed={filtre === "ecarts"} onClick={() => setFiltre("ecarts")}>Écarts seulement</button>
        </div>
      )}
      <div className="st-bloc" role="list" aria-label="Écarts par produit">
        {lignes.map((e) => (
          <div className="fd-row st-ing" role="listitem" key={e.ingredientId}>
            <span className="fd-row-main">
              <span className="fd-row-title st-titre-souple">{e.ingredient}
                {e.ecart === 0 ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Juste</span>
                  : e.ecart < 0 ? <span className="fd-tag fd-tag--alert"><Ic i={TrendingDown} />Il manque {ecrireQuantite(-e.ecart, e.unite)}</span>
                  : <span className="fd-tag fd-tag--warning"><Ic i={TrendingUp} />{ecrireQuantite(e.ecart, e.unite)} en trop</span>}
              </span>
              <span className="fd-row-sub">Le stock attendait {ecrireQuantite(e.attendu, e.unite)}, vous avez compté {ecrireQuantite(e.compte, e.unite)}</span>
            </span>
            <span className="fd-row-end st-row-etat"><span>{e.ecart === 0 ? ecrireQuantite(e.compte, e.unite) : ecrireEcart(e.ecart, e.unite)}</span>{e.ecart !== 0 && <span className="fd-caption">{ecrireMontantSigne(e.valeur)}</span>}</span>
          </div>
        ))}
      </div>
      <p className="fd-caption st-note">Les écarts sont valorisés au coût moyen du stock.</p>
      <div className="st-line st-bloc"><Link className="fd-btn fd-btn--small" to="/stocks/inventaire">Revenir aux inventaires</Link></div>
    </>
  );
}
