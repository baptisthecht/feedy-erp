/** L'encaissement au comptoir (A05-F2) : on compose la vente avec les plats de la Carte, puis on encaisse (plusieurs moyens possibles, rendu de monnaie). Pensé pour le doigt, sur tablette. */
import { ecrireMontant } from "@feedy/core";
import { Check, ChevronLeft, Delete, Plus, Printer, Search, ShoppingBag, TriangleAlert, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { api, ErreurApi, type Categorie, messageDe, type Plat } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire, useMedia } from "../../outils";
import { Compteur } from "../../salle/commun";
import { nouvelleCle } from "../../salle/formes";
import { useEtablissement } from "../../session";
import { Bandeau, Echec, enSaisie, lire, nomMoyen, pluriel, Refus, SansDroit } from "./commun";
import type { Encaisse, PaiementDemande, ReglagesVus, SessionEnCours, VenteFaite } from "./formes";
import { MOYENS } from "./formes";

const AUTRES = "autres";
interface LignePanier { cle: string; plat: Plat; quantite: number; options: string[] }
type Lieu = "sur-place" | "emporter";
const prixDe = (p: Plat, lieu: Lieu, options: string[]) => (lieu === "emporter" ? p.prix.emporter : p.prix.surPlace) + p.groupes.flatMap((g) => g.options).filter((o) => options.includes(o.id)).reduce((a, o) => a + o.supplement, 0);
const nomOptions = (p: Plat, options: string[]) => p.groupes.flatMap((g) => g.options).filter((o) => options.includes(o.id)).map((o) => o.nom).join(", ");

interface Charge { session: SessionEnCours | null; plats: Plat[]; categories: Categorie[]; moyens: string[] }

export function Vente() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const deux = useMedia("(min-width: 900px)");
  const [etat, recharger] = useCharge<Charge>(async () => {
    const [session, plats, categories, reglages] = await Promise.all([
      api<SessionEnCours>("GET", `${base}/caisse/sessions/en-cours`).catch((e: unknown) => { if (e instanceof ErreurApi && e.code === "aucune-session") return null; throw e; }),
      api<Plat[]>("GET", `${base}/carte`),
      api<Categorie[]>("GET", `${base}/carte/categories`),
      peut("caisse.voir") ? api<ReglagesVus>("GET", `${base}/caisse/reglages`).catch(() => null) : null,
    ]);
    return { session, plats: plats.filter((p) => p.etat !== "masque"), categories, moyens: reglages?.moyens ?? [...MOYENS] };
  }, [base]);

  const [panier, setPanier] = useState<LignePanier[]>([]);
  const [lieu, setLieu] = useState<Lieu>("sur-place");
  const [categorie, setCategorie] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [options, setOptions] = useState<Plat | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  /** Une vente créée, en cuisine, qui attend son paiement. */
  const [attente, setAttente] = useState<VenteFaite | null>(null);
  const [paiement, setPaiement] = useState(false);
  const [fini, setFini] = useState<Encaisse | null>(null);
  useEffect(() => { document.title = "Vente au comptoir · Feedy"; }, []);

  const retour = <Link className="fd-round" to="/caisse" aria-label="Revenir à la caisse"><Ic i={ChevronLeft} /></Link>;
  const enTete = (sous?: string) => (
    <header className="fd-screen-top st-top">
      <div className="st-top-ligne">{retour}<div><h1 className="fd-screen-title">Vente au comptoir</h1>{sous && <div className="fd-label">{sous}</div>}</div></div>
    </header>
  );

  if (!peut("caisse.encaisser")) return <>{enTete()}<main className="fd-sheet st-plein-feuille"><SansDroit quoi="l’encaissement" /></main></>;
  if (etat.phase === "chargement") return <>{enTete()}<main className="fd-sheet st-plein-feuille"><div role="status" aria-label="Chargement de la vente"><span className="fd-skeleton fd-skeleton--text cs-attente" /></div></main></>;
  if (etat.phase === "erreur") return <>{enTete()}<main className="fd-sheet st-plein-feuille"><Echec erreur={etat.erreur} recharger={recharger} quoi="l’encaissement" /></main></>;
  const { session, plats, categories, moyens } = etat.donnees;

  if (!session) return (
    <>{enTete()}<main className="fd-sheet st-plein-feuille">
      <Vide icone={ShoppingBag} pastel={3} titre="Ouvrez d’abord une session de caisse" actions={<Link className="fd-btn fd-btn--inline" to="/caisse">Aller à la caisse</Link>}>
        Pour encaisser, une session doit être ouverte avec son fond de caisse : c’est elle qui compte les espèces du tiroir.
      </Vide>
    </main></>
  );

  if (fini) return (
    <>{enTete()}<main className="fd-sheet st-plein-feuille"><Fin encaisse={fini} onNouvelle={() => { setFini(null); setAttente(null); setPanier([]); setRefus(null); }} /></main></>
  );

  // ---------- La carte
  const toutes = categories.filter((c) => plats.some((p) => p.categorieId === c.id)).map((c) => ({ id: c.id, nom: c.nom }));
  if (plats.some((p) => !p.categorieId || !categories.some((c) => c.id === p.categorieId))) toutes.push({ id: AUTRES, nom: "Autres" });
  const categorieId = toutes.find((c) => c.id === categorie)?.id ?? toutes[0]?.id ?? null;
  const q = recherche.trim().toLowerCase();
  const visibles = plats.filter((p) => q ? p.nom.toLowerCase().includes(q) : categorieId === AUTRES ? !categories.some((c) => c.id === p.categorieId) : p.categorieId === categorieId);

  // ---------- Le panier
  const articles = panier.reduce((a, l) => a + l.quantite, 0);
  const total = panier.reduce((a, l) => a + prixDe(l.plat, lieu, l.options) * l.quantite, 0);
  const quantiteDe = (p: Plat) => panier.filter((l) => l.plat.id === p.id).reduce((a, l) => a + l.quantite, 0);
  const ajouter = (p: Plat, choisies: string[] = [], quantite = 1) => {
    setRefus(null);
    setPanier((ls) => {
      const meme = ls.find((l) => l.plat.id === p.id && [...l.options].sort().join() === [...choisies].sort().join());
      return meme ? ls.map((l) => (l === meme ? { ...l, quantite: l.quantite + quantite } : l)) : [...ls, { cle: nouvelleCle(), plat: p, quantite, options: choisies }];
    });
  };
  const toucher = (p: Plat) => { if (p.groupes.length) setOptions(p); else ajouter(p); };
  const changer = (l: LignePanier, v: number) => setPanier((ls) => v <= 0 ? ls.filter((x) => x.cle !== l.cle) : ls.map((x) => x.cle === l.cle ? { ...x, quantite: v } : x));

  /** La vente passe en cuisine, puis on demande le paiement avec le montant que l'Addition calcule. */
  const encaisser = async () => {
    if (attente) { setPaiement(true); return; }
    if (!panier.length) return;
    setOccupe(true); setRefus(null);
    try {
      const v = await api<VenteFaite>("POST", `${base}/caisse/comptoir`, { lieu, lignes: panier.map((l) => ({ platId: l.plat.id, quantite: l.quantite, options: l.options, cle: l.cle })) });
      setAttente(v); setPaiement(true);
    } catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
  };

  const lignesPanier = panier.length === 0 ? (
    <p className="fd-caption">Touchez un plat pour l’ajouter à la vente.</p>
  ) : (
    <div role="list" aria-label="Vente en cours">{panier.map((l) => (
      <div className="fd-row cs-ligne-panier" role="listitem" key={l.cle}>
        <span className="fd-row-main">
          <span className="fd-row-title st-libre">{l.plat.nom}</span>
          {l.options.length > 0 && <span className="fd-row-sub st-libre">{nomOptions(l.plat, l.options)}</span>}
          <span className="st-line st-line--serre cs-panier-actions">
            <Compteur valeur={l.quantite} min={0} occupe={!!attente} onChange={(v) => changer(l, v)} moins={l.quantite > 1 ? `Un ${l.plat.nom} de moins` : `Retirer ${l.plat.nom}`} plus={`Un ${l.plat.nom} de plus`} />
            <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer ${l.plat.nom}`} disabled={!!attente} onClick={() => changer(l, 0)}><Ic i={Trash2} /></button>
          </span>
        </span>
        <span className="fd-row-end">{ecrireMontant(prixDe(l.plat, lieu, l.options) * l.quantite)}</span>
      </div>
    ))}</div>
  );

  const choixLieu = (
    <div className="fd-pills" role="group" aria-label="Où la vente est consommée">
      <button type="button" className="fd-pill st-cible" aria-pressed={lieu === "sur-place"} disabled={!!attente} onClick={() => setLieu("sur-place")}>Sur place</button>
      <button type="button" className="fd-pill st-cible" aria-pressed={lieu === "emporter"} disabled={!!attente} onClick={() => setLieu("emporter")}>À emporter</button>
    </div>
  );
  const boutonEncaisser = (
    <Bouton occupe={occupe} disabled={!attente && panier.length === 0} onClick={() => void encaisser()}>
      {attente ? "Reprendre l’encaissement" : "Encaisser"}<span className="fd-num st-fin-auto">{ecrireMontant(attente ? attente.addition.disponible : total)}</span>
    </Bouton>
  );
  const bandeauAttente = attente && (
    <div className="fd-banner fd-banner--warning st-bandeau" role="status"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>La vente n° {attente.numero} est en cuisine, pas encore payée.</b><span>Reprenez l’encaissement pour la régler. Le panier est figé.</span></div></div>
  );

  const panneau = (
    <section className={`fd-card st-col${deux ? " st-commande" : ""} cs-panier`} aria-label="Vente en cours">
      <div className="fd-section-header"><h2>Vente</h2><span className="fd-caption">{pluriel(articles, "article", "articles")}</span></div>
      {choixLieu}
      {lignesPanier}
      <div className="fd-sum fd-sum--total"><span>Total</span><b>{ecrireMontant(total)}</b></div>
      <Refus>{refus}</Refus>
      {deux && boutonEncaisser}
    </section>
  );

  return (
    <>
      <header className="fd-screen-top st-top">
        <div className="st-top-ligne st-top-entre">
          <div className="st-top-ligne">{retour}<div><h1 className="fd-screen-title">Vente au comptoir</h1><div className="fd-label">Session de {session.poste ? `« ${session.poste} »` : "caisse"} ouverte</div></div></div>
          <div className="fd-pills st-categories" role="group" aria-label="Catégories">
            {toutes.map((c) => <button type="button" className="fd-pill fd-pill--tint st-cible" key={c.id} aria-pressed={!q && c.id === categorieId} onClick={() => { setCategorie(c.id); setRecherche(""); }}>{c.nom}</button>)}
          </div>
        </div>
      </header>
      <main className={`fd-sheet st-plein-feuille${deux ? " st-deux" : " st-avec-pied"}`}>
        <div className="st-col">
          <Bandeau conformite={session.conformite} />
          {bandeauAttente}
          <div><label className="fd-sr" htmlFor="cs-q">Chercher un plat</label><div className="st-search st-search-large"><Ic i={Search} /><input id="cs-q" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un plat" /></div></div>
          {plats.length === 0 ? (
            <Vide icone={ShoppingBag} pastel={5} titre="Aucun plat à vendre" actions={<Link className="fd-btn fd-btn--inline" to="/carte">Ouvrir la Carte</Link>}>Ajoutez des plats à votre carte pour pouvoir les encaisser.</Vide>
          ) : visibles.length === 0 ? (
            <Vide icone={Search} pastel={5} titre={q ? `Aucun plat pour « ${recherche.trim()} »` : "Aucun plat dans cette catégorie"}>{q ? "Vérifiez l’orthographe, ou choisissez une catégorie." : "Choisissez une autre catégorie."}</Vide>
          ) : (
            <div className="cs-plats" role="list" aria-label="Plats">{visibles.map((p) => {
              const n = quantiteDe(p), prix = prixDe(p, lieu, []);
              return (
                <div role="listitem" key={p.id}>
                  <button type="button" className={`fd-card cs-plat${n ? " is-on" : ""}`} disabled={!p.commandable || !!attente} onClick={() => toucher(p)}
                    aria-label={`${p.nom}, ${ecrireMontant(prix)}${p.groupes.length ? ", avec options" : ""}${p.commandable ? "" : p.etat === "epuise" ? ", épuisé" : ", indisponible"}${n ? `, ${n} dans la vente` : ""}`}>
                    <span className="cs-plat-nom">{p.nom}</span>
                    <span className="fd-num cs-plat-prix">{ecrireMontant(prix)}{p.groupes.length > 0 && " et plus"}</span>
                    {!p.commandable ? <span className="fd-tag">{p.etat === "epuise" ? "Épuisé" : "Indisponible"}</span> : n > 0 ? <span className="fd-tag fd-tag--tint">{n} dans la vente</span> : <span className="cs-plat-plus" aria-hidden="true"><Ic i={Plus} /></span>}
                  </button>
                </div>
              );
            })}</div>
          )}
          {!deux && panneau}
        </div>
        {deux && panneau}
      </main>
      {!deux && <div className="st-pied">{boutonEncaisser}</div>}

      {options && <FenetreOptions plat={options} lieu={lieu} onFermer={() => setOptions(null)} onAjouter={(o, qte) => { ajouter(options, o, qte); setOptions(null); }} />}
      {paiement && attente && (
        <Paiement base={base} commandeId={attente.commandeId} du={attente.addition.disponible} moyens={moyens} numero={attente.numero}
          onFermer={() => setPaiement(false)}
          onFait={(e) => { setPaiement(false); setFini(e); void recharger(); dire(`Vente encaissée : ticket n° ${e.ticket.numero}.`); }} />
      )}
    </>
  );
}

// ---------- Les options d'un plat

function FenetreOptions({ plat, lieu, onFermer, onAjouter }: { plat: Plat; lieu: Lieu; onFermer: () => void; onAjouter: (options: string[], quantite: number) => void }) {
  const [choix, setChoix] = useState<Set<string>>(new Set());
  const [quantite, setQuantite] = useState(1);
  const [verifie, setVerifie] = useState(false);
  const pris = (g: Plat["groupes"][number]) => g.options.filter((o) => choix.has(o.id)).length;
  const basculer = (g: Plat["groupes"][number], id: string) => setChoix((s) => {
    const suite = new Set(s);
    if (suite.has(id)) suite.delete(id);
    else {
      if (g.choixMax === 1) for (const o of g.options) suite.delete(o.id);
      else if (pris(g) >= g.choixMax) return s;
      suite.add(id);
    }
    return suite;
  });
  const manque = plat.groupes.filter((g) => pris(g) < g.choixMin);
  const prix = prixDe(plat, lieu, [...choix]) * quantite;
  const valider = () => { setVerifie(true); if (!manque.length) onAjouter([...choix], quantite); };
  return (
    <Fenetre titre={plat.nom} onFermer={onFermer} onValider={valider}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit">Ajouter<span className="fd-num st-fin-auto">{ecrireMontant(prix)}</span></Bouton></>}>
      {plat.groupes.map((g) => (
        <div key={g.id}>
          <div className="fd-label st-bloc-titre">{g.nom} <small className="fd-caption">{g.choixMin > 0 ? (g.choixMin === 1 && g.choixMax === 1 ? "(un choix)" : `(${g.choixMin} au moins)`) : g.choixMax > 1 ? `(facultatif, ${g.choixMax} au plus)` : "(facultatif)"}</small></div>
          <div className="fd-pills" role="group" aria-label={g.nom}>{g.options.map((o) => (
            <button type="button" className="fd-pill st-cible" key={o.id} aria-pressed={choix.has(o.id)} disabled={!o.disponible} onClick={() => basculer(g, o.id)}>
              {o.nom}{o.supplement ? `, +${ecrireMontant(o.supplement)}` : ""}{o.disponible ? "" : ", indisponible"}
            </button>
          ))}</div>
          {verifie && pris(g) < g.choixMin && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />Choisissez {g.choixMin === 1 ? "une option" : `${g.choixMin} options`} pour « {g.nom} ».</span>}
        </div>
      ))}
      <div className="fd-setting st-setting-nu"><span><b className="st-fort">Quantité</b></span><Compteur valeur={quantite} onChange={setQuantite} moins="Un de moins" plus="Un de plus" /></div>
    </Fenetre>
  );
}

// ---------- Le paiement : un ou plusieurs moyens, rendu de monnaie pour les espèces

function Pave({ valeur, onChange }: { valeur: number; onChange: (v: number) => void }) {
  const chiffre = (d: number) => onChange(Math.min(valeur * 10 + d, 99_999_99));
  return (
    <div className="fd-keypad cs-pave" role="group" aria-label="Montant remis par le client">
      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => <button type="button" key={d} onClick={() => chiffre(d)}>{d}</button>)}
      <button type="button" aria-label="Deux zéros" onClick={() => onChange(Math.min(valeur * 100, 99_999_99))}>00</button>
      <button type="button" onClick={() => chiffre(0)}>0</button>
      <button type="button" aria-label="Effacer le dernier chiffre" onClick={() => onChange(Math.floor(valeur / 10))}><Ic i={Delete} /></button>
    </div>
  );
}

export function Paiement({ base, commandeId, du, moyens, numero, titre, onFermer, onFait }: { base: string; commandeId: string; du: number; moyens: string[]; numero: number; titre?: string; onFermer: () => void; onFait: (e: Encaisse) => void }) {
  const [faits, setFaits] = useState<PaiementDemande[]>([]);
  const dejaPaye = faits.reduce((a, p) => a + p.montant, 0), reste = du - dejaPaye;
  const [moyen, setMoyen] = useState(moyens.includes("carte") ? "carte" : moyens[0] ?? "carte");
  const [montantTxt, setMontantTxt] = useState(enSaisie(du));
  const [pourboireTxt, setPourboireTxt] = useState("");
  /** Ce que le client remet en espèces ; null = le compte juste. */
  const [remis, setRemis] = useState<number | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

  const montant = lire(montantTxt), pourboire = moyen === "titres-restaurant" ? 0 : lire(pourboireTxt);
  const aPayer = montant !== null && pourboire !== null ? montant + pourboire : null;
  const erreurMontant = montant === null ? "Indiquez un montant comme 12,50." : montant <= 0 ? "Indiquez le montant payé avec ce moyen." : montant > reste ? `Ce montant dépasse ce qu’il reste à payer (${ecrireMontant(reste)}).` : undefined;
  const erreurPourboire = pourboire === null ? "Indiquez un pourboire comme 2,00, ou laissez vide." : undefined;
  const remisEffectif = moyen === "especes" ? (remis ?? aPayer ?? 0) : null;
  const rendu = moyen === "especes" && aPayer !== null && remisEffectif !== null ? remisEffectif - aPayer : 0;
  const erreurRemis = moyen === "especes" && aPayer !== null && remisEffectif !== null && remisEffectif < aPayer ? `Le client remet ${ecrireMontant(remisEffectif)} pour ${ecrireMontant(aPayer)} : il manque ${ecrireMontant(aPayer - remisEffectif)}.` : undefined;
  const solde = montant !== null && montant === reste;
  const valide = !erreurMontant && !erreurPourboire && !erreurRemis && aPayer !== null;

  const changerMoyen = (m: string) => { setMoyen(m); setRemis(null); setRefus(null); };
  const courant = (): PaiementDemande => ({ moyen, montant: montant!, ...(pourboire ? { pourboire } : {}), ...(moyen === "especes" ? { remis: remisEffectif! } : {}) });
  const valider = async () => {
    if (!valide) return;
    if (!solde) { // un paiement partiel : on le garde, le suivant paiera le reste
      const suite = [...faits, courant()], r = du - suite.reduce((a, p) => a + p.montant, 0);
      setFaits(suite); setMontantTxt(enSaisie(r)); setPourboireTxt(""); setRemis(null); setRefus(null);
      return;
    }
    setOccupe(true); setRefus(null);
    try { onFait(await api<Encaisse>("POST", `${base}/caisse/commandes/${commandeId}/encaisser`, { paiements: [...faits, courant()] })); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  const rapides = useMemo(() => {
    if (aPayer === null || aPayer <= 0) return [];
    return [500, 1000, 2000, 5000].filter((b) => b >= aPayer).slice(0, 4);
  }, [aPayer]);

  return (
    <Fenetre titre={titre ?? `Encaisser la vente n° ${numero}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Plus tard</Bouton><Bouton type="submit" occupe={occupe} disabled={!valide}>{solde ? "Encaisser" : "Ajouter ce paiement"}</Bouton></>}>
      <div className="fd-kpi cs-chiffre"><span>{faits.length ? "Reste à payer" : "À payer"}</span><b className="cs-reste">{ecrireMontant(reste)}</b></div>
      {faits.length > 0 && (
        <div role="list" aria-label="Paiements déjà ajoutés">{faits.map((p, n) => (
          <div className="fd-row cs-ligne" role="listitem" key={n}>
            <span className="fd-row-main"><span className="fd-row-title">{nomMoyen(p.moyen)}</span>{p.pourboire ? <span className="fd-row-sub">dont pourboire {ecrireMontant(p.pourboire)}</span> : null}</span>
            <span className="fd-row-end">{ecrireMontant(p.montant)}</span>
            <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer le paiement ${nomMoyen(p.moyen)} de ${ecrireMontant(p.montant)}`} onClick={() => { setFaits((fs) => fs.filter((_, i) => i !== n)); setMontantTxt(enSaisie(reste + p.montant)); }}><Ic i={Trash2} /></button>
          </div>
        ))}</div>
      )}
      <div className="fd-pills" role="group" aria-label="Moyen de paiement">
        {moyens.map((m) => <button type="button" className="fd-pill st-cible" key={m} aria-pressed={moyen === m} onClick={() => changerMoyen(m)}>{nomMoyen(m)}</button>)}
      </div>
      <Champ id="pay-montant" libelle="Montant payé avec ce moyen (€)" valeur={montantTxt} onChange={(v) => { setMontantTxt(v); setRemis(null); }} erreur={erreurMontant} inputMode="decimal" autoComplete="off" aide={reste !== du || faits.length ? undefined : "Changez-le pour un paiement partagé entre plusieurs moyens."} />
      {moyen !== "titres-restaurant" && <Champ id="pay-pourboire" libelle="Pourboire (facultatif, €)" valeur={pourboireTxt} onChange={(v) => { setPourboireTxt(v); setRemis(null); }} erreur={erreurPourboire} inputMode="decimal" autoComplete="off" />}
      {moyen === "titres-restaurant" && <p className="fd-caption">Les titres-restaurant ne rendent pas la monnaie et ne paient pas de pourboire. Leur total est limité par ticket.</p>}
      {moyen === "especes" && (
        <div className="st-col cs-especes">
          <div className="fd-label">Remis par le client : {ecrireMontant(remisEffectif ?? 0)}</div>
          <div className="fd-pills" role="group" aria-label="Montants rapides">
            <button type="button" className="fd-pill st-cible" aria-pressed={remis === null} onClick={() => setRemis(null)}>Compte juste</button>
            {rapides.map((b) => <button type="button" className="fd-pill st-cible" key={b} aria-pressed={remis === b} onClick={() => setRemis(b)}>{ecrireMontant(b)}</button>)}
          </div>
          <Pave valeur={remis ?? 0} onChange={(v) => setRemis(v)} />
          {erreurRemis ? <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreurRemis}</span>
            : <div className="fd-sum fd-sum--total" aria-live="polite"><span>Monnaie à rendre</span><b>{ecrireMontant(rendu)}</b></div>}
        </div>
      )}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Après l'encaissement

function Fin({ encaisse, onNouvelle }: { encaisse: Encaisse; onNouvelle: () => void }) {
  const [texte, setTexte] = useState(false);
  const t = encaisse.ticket;
  const rendu = t.paiements.reduce((a, p) => a + p.rendu, 0);
  return (
    <div className="st-col st-col--large cs-fin">
      <Vide icone={Check} pastel={1} titre={`Vente encaissée, ticket n° ${t.numero}`}
        actions={<><Bouton classe="fd-btn--inline" onClick={onNouvelle}>Nouvelle vente</Bouton><Bouton classe="fd-btn--secondary fd-btn--inline" onClick={() => setTexte((v) => !v)}><Ic i={Printer} />{texte ? "Masquer le ticket" : "Voir le ticket"}</Bouton></>}
        apres={rendu > 0 ? <div className="fd-kpi cs-chiffre cs-rendu"><span>Monnaie à rendre</span><b>{ecrireMontant(rendu)}</b></div> : null}>
        {ecrireMontant(t.total)} encaissés{t.pourboire ? `, dont ${ecrireMontant(t.pourboire)} de pourboire` : ""}. {encaisse.reste > 0 ? `Il reste ${ecrireMontant(encaisse.reste)} à régler.` : "L’addition est réglée."}
      </Vide>
      {texte && <pre className="st-ticket cs-ticket" tabIndex={0} aria-label={`Ticket n° ${t.numero}`}>{t.texte}</pre>}
      <Bandeau conformite={encaisse.conformite} />
    </div>
  );
}
