/** Anti-gaspillage (A45) : noter une perte en quelques appuis, voir ce qu'elles coûtent, repérer les produits proches de leur date limite. */
import { ecrireMontant } from "@feedy/core";
import { Clock, Recycle } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ChampQuantite, ecrireQuantite, ERREUR_QUANTITE, lireQuantite, type SaisieQ } from "../stocks/commun";
import { Attente, aujourdhuiDans, ajouterJours, Avertissement, Echec, ecrireDate, ecrireJour, fuseauDe, jourCourt, jourHeureDe, lireEntier, Onglets, pluriel, pourcent, Refus, Selection, Trait, ZoneTexte } from "./commun";
import type { ArticleStock, Couts, PerteVue, Proches, Raison, RaisonPerte } from "./formes";

const ONGLETS = [["perte", "Noter une perte"], ["couts", "Coût des pertes"], ["proches", "Proches de la limite"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Gaspillage() {
  const { peut } = useEtablissement();
  const [params, setParams] = useSearchParams();
  const liste = ONGLETS.filter(([k]) => (k === "perte" ? peut("anti-gaspillage.saisir") : peut("anti-gaspillage.voir")));
  const onglet: Onglet = liste.find(([k]) => k === params.get("onglet"))?.[0] ?? liste[0]?.[0] ?? "perte";
  const choisir = (k: Onglet) => setParams((p) => { const n = new URLSearchParams(p); n.set("onglet", k); return n; }, { replace: true });
  if (liste.length === 0) return (
    <>
      <Tete titre="Anti-gaspillage" />
      <Vide icone={Recycle} pastel={8} titre="Votre rôle ne permet pas d’ouvrir l’anti-gaspillage">Demandez au gérant de vous donner le droit de noter les pertes ou de les voir : il se règle dans Réglages, puis Équipe et droits.</Vide>
    </>
  );
  return (
    <div {...(onglet === "perte" ? { "data-density": "comfort" } : {})} className={onglet === "perte" ? "qt-doigt" : undefined}>
      <Tete titre="Anti-gaspillage" sous="Pertes, coût et dates limites" />
      <Onglets liste={liste} actif={onglet} onChoix={choisir} nom="Anti-gaspillage" />
      {onglet === "perte" && <Saisie />}
      {onglet === "couts" && <CoutsEcran />}
      {onglet === "proches" && <ProchesEcran />}
    </div>
  );
}

// ---------- Noter une perte

function Saisie() {
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const fuseau = fuseauDe(etablissement);
  const [etat, recharger] = useCharge(async () => {
    const [raisons, articles] = await Promise.all([api<Raison[]>("GET", `${base}/anti-gaspillage/raisons`), api<ArticleStock[]>("GET", `${base}/stocks`)]);
    return { raisons, articles: articles.filter((a) => a.suivi).sort((a, b) => a.nom.localeCompare(b.nom, "fr")) };
  }, [base]);
  const [recentes, rechargerRecentes] = useCharge(async () => {
    if (!peut("anti-gaspillage.voir")) return null;
    return api<PerteVue[]>("GET", `${base}/anti-gaspillage/pertes?limite=15`);
  }, [base]);
  const [ingredient, setIngredient] = useState("");
  const [q, setQ] = useState<SaisieQ>({ texte: "", mesure: 1 });
  const [raison, setRaison] = useState<RaisonPerte | "">("");
  const [commentaire, setCommentaire] = useState("");
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les pertes" />;
  if (etat.phase === "chargement") return <Attente quoi="de la saisie" lignes={3} />;
  const { raisons, articles } = etat.donnees;
  const article = articles.find((a) => a.ingredientId === ingredient);

  if (articles.length === 0) return (
    <Vide icone={Recycle} pastel={5} titre="Aucun ingrédient suivi en stock">Une perte sort du stock : activez le suivi d’au moins un ingrédient dans les Stocks pour pouvoir la noter ici.</Vide>
  );

  const choisirIngredient = (id: string) => {
    setIngredient(id); setErreurs({});
    setQ({ texte: "", mesure: 1 });
  };
  const valider = async () => {
    const e: Record<string, string> = {}, v = lireQuantite(q);
    if (!article) e.ingredient = "Choisissez le produit perdu.";
    if (v === "erreur") e.quantite = ERREUR_QUANTITE; else if (v === null || v < 1) e.quantite = "Indiquez la quantité perdue.";
    if (!raison) e.raison = "Choisissez la raison de la perte.";
    setErreurs(e);
    if (Object.keys(e).length || !article || typeof v !== "number" || !raison) return;
    setOccupe(true); setRefus(null);
    try {
      const r = await api<{ id: string; produit: string; stock: number; rupture: string | null }>("POST", `${base}/anti-gaspillage/pertes`, { ingredientId: article.ingredientId, quantite: v, raison, ...(commentaire.trim() && { commentaire: commentaire.trim() }) });
      dire(`Perte notée : ${ecrireQuantite(v, article.unite)} de ${r.produit}. Il reste ${ecrireQuantite(r.stock, article.unite)} en stock.${r.rupture ? ` ${r.rupture}` : ""}`);
      setIngredient(""); setQ({ texte: "", mesure: 1 }); setRaison(""); setCommentaire("");
      await Promise.all([recharger(), rechargerRecentes()]);
    } catch (er) { setRefus(messageDe(er)); } finally { setOccupe(false); }
  };

  return (
    <div className="st-col st-col--large qt-gaspi">
      <form className="qt-form" onSubmit={(e) => { e.preventDefault(); void valider(); }} noValidate>
        <Selection id="perte-produit" libelle="Produit perdu" valeur={ingredient} onChange={choisirIngredient} erreur={erreurs.ingredient}>
          <option value="">Choisir un produit</option>
          {articles.map((a) => <option key={a.ingredientId} value={a.ingredientId}>{a.nom}</option>)}
        </Selection>
        {article && <ChampQuantite id="perte-q" libelle="Quantité perdue" unite={article.unite} valeur={q} onChange={(v) => { setQ(v); setErreurs({}); }} erreur={erreurs.quantite} aide={`En stock : ${article.lisible}.`} />}
        <div className="fd-field" role="group" aria-label="Raison">
          <span className="fd-field-label">Raison</span>
          <div className="st-line">{raisons.map((r) => <button type="button" className="fd-pill qt-pill-gros" key={r.cle} aria-pressed={raison === r.cle} onClick={() => { setRaison(r.cle); setErreurs({}); }}>{r.libelle}</button>)}</div>
          {erreurs.raison && <span className="fd-error" role="alert">{erreurs.raison}</span>}
        </div>
        <ZoneTexte id="perte-commentaire" libelle="Commentaire (facultatif)" valeur={commentaire} onChange={setCommentaire} />
        <Refus>{refus}</Refus>
        <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>Noter la perte</Bouton>
      </form>

      {recentes.phase === "pret" && recentes.donnees && (
        <section aria-label="Dernières pertes">
          <div className="fd-section-header"><h2>Dernières pertes</h2></div>
          {recentes.donnees.length === 0 ? <p className="fd-caption">Aucune perte notée ces sept derniers jours.</p> : (
            <div role="list">{recentes.donnees.map((p) => (
              <div className="fd-row" role="listitem" key={p.id}>
                <span className="fd-row-main">
                  <span className="fd-row-title">{p.produit} · {ecrireQuantite(p.quantite, p.unite)}</span>
                  <span className="fd-row-sub st-sub-souple">{p.raisonLibelle} · {jourHeureDe(p.le, fuseau)} · {p.par}{p.commentaire ? ` · ${p.commentaire}` : ""}</span>
                </span>
                <span className="fd-row-end">{p.cout === null ? "Sans prix" : ecrireMontant(p.cout)}</span>
              </div>
            ))}</div>
          )}
        </section>
      )}
    </div>
  );
}

// ---------- Le coût des pertes

function CoutsEcran() {
  const { base, etablissement } = useEtablissement();
  const fin0 = aujourdhuiDans(fuseauDe(etablissement));
  const [du, setDu] = useState(ajouterJours(fin0, -27)), [au, setAu] = useState(fin0);
  const [applique, setApplique] = useState({ du, au });
  const [etat, recharger] = useCharge(() => api<Couts>("GET", `${base}/anti-gaspillage/couts?du=${applique.du}&au=${applique.au}`), [base, applique]);

  const periode = (
    <form className="qt-periode" onSubmit={(e) => { e.preventDefault(); if (du && au && du <= au) setApplique({ du, au }); }} noValidate>
      <Champ id="g-du" libelle="Du" type="date" valeur={du} onChange={setDu} />
      <Champ id="g-au" libelle="Au" type="date" valeur={au} onChange={setAu} erreur={du > au ? "La fin doit venir après le début." : undefined} />
      <Bouton type="submit" classe="fd-btn--small fd-btn--inline">Afficher cette période</Bouton>
    </form>
  );
  if (etat.phase === "erreur") return <>{periode}<Echec erreur={etat.erreur} recharger={recharger} quoi="le coût des pertes" /></>;
  if (etat.phase === "chargement") return <>{periode}<Attente quoi="du coût des pertes" /></>;
  const c = etat.donnees;
  if (c.nombre === 0) return <>{periode}<Vide icone={Recycle} pastel={5} titre="Aucune perte sur cette période">Notez les pertes au fil du service : leur coût apparaît ici, par produit et par raison.</Vide></>;
  const maxProduit = Math.max(1, ...c.parProduit.map((p) => p.cout)), maxRaison = Math.max(1, ...c.parRaison.map((r) => r.cout)), maxSemaine = Math.max(1, ...c.parSemaine.map((s) => s.total));

  return (
    <div className="st-col st-col--large qt-couts">
      {periode}
      <div className="qt-chiffres">
        <div className="fd-kpi"><span>Coût des pertes</span><b>{ecrireMontant(c.total)}</b></div>
        <div className="fd-kpi"><span>Pertes notées</span><b>{c.nombre.toLocaleString("fr-FR")}</b></div>
        {c.partDesAchats && <div className="fd-kpi"><span>Part des achats reçus</span><b>{pourcent(Math.round(c.partDesAchats.pourcent * 10))}</b></div>}
      </div>
      <p className="fd-caption">Coût au prix d’achat hors taxes, du {ecrireDate(c.periode.du)} au {ecrireDate(c.periode.au)}.</p>
      {c.sansPrix.length > 0 && <Avertissement ton="warning" titre="Des produits n’ont pas de prix d’achat">Leurs pertes comptent pour zéro : {c.sansPrix.join(", ")}. Renseignez leur prix dans les Achats pour des chiffres justes.</Avertissement>}
      {c.pistes.length > 0 && (
        <section aria-label="Pistes pour perdre moins">
          <div className="fd-section-header"><h2>Pour perdre moins</h2></div>
          <ul className="qt-pistes">{c.pistes.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>
      )}
      <div className="qt-deux qt-deux--haut">
        <section aria-label="Par raison">
          <div className="fd-section-header"><h2>Par raison</h2></div>
          <div role="list">{c.parRaison.map((r) => (
            <div className="fd-row" role="listitem" key={r.raison}><span className="fd-row-main"><span className="fd-row-title">{r.libelle}</span><Trait part={r.cout / maxRaison} /></span><span className="fd-row-end">{ecrireMontant(r.cout)}</span></div>
          ))}</div>
        </section>
        <section aria-label="Par produit">
          <div className="fd-section-header"><h2>Par produit</h2></div>
          <div role="list">{c.parProduit.map((p) => (
            <div className="fd-row" role="listitem" key={p.ingredientId}>
              <span className="fd-row-main"><span className="fd-row-title">{p.produit}</span><span className="fd-row-sub">{ecrireQuantite(p.quantite, p.unite)} · {pluriel(p.pertes, "perte", "pertes")}</span><Trait part={p.cout / maxProduit} /></span>
              <span className="fd-row-end">{ecrireMontant(p.cout)}</span>
            </div>
          ))}</div>
        </section>
      </div>
      <section aria-label="Par semaine">
        <div className="fd-section-header"><h2>Par semaine</h2></div>
        <div role="list">{c.parSemaine.map((s) => (
          <div className="fd-row" role="listitem" key={s.lundi}>
            <span className="fd-row-main"><span className="fd-row-title">Semaine du {ecrireJour(s.lundi)}</span><span className="fd-row-sub">{pluriel(s.nombre, "perte", "pertes")}</span><Trait part={s.total / maxSemaine} /></span>
            <span className="fd-row-end">{ecrireMontant(s.total)}</span>
          </div>
        ))}</div>
      </section>
    </div>
  );
}

// ---------- Les produits proches de leur date limite

function ProchesEcran() {
  const { base } = useEtablissement();
  const [texte, setTexte] = useState("3"), [jours, setJours] = useState(3);
  const [erreur, setErreur] = useState<string>();
  const [etat, recharger] = useCharge(() => api<Proches>("GET", `${base}/anti-gaspillage/proches-de-la-limite?jours=${jours}`), [base, jours]);
  const appliquer = () => { const n = lireEntier(texte); if (n === null || n === "erreur" || n < 0 || n > 30) return setErreur("Indiquez de 0 à 30 jours."); setErreur(undefined); setJours(n); };

  const champ = (
    <form className="qt-periode" onSubmit={(e) => { e.preventDefault(); appliquer(); }} noValidate>
      <Champ id="pr-jours" libelle="Date limite dans les … prochains jours" valeur={texte} onChange={setTexte} erreur={erreur} inputMode="numeric" autoComplete="off" />
      <Bouton type="submit" classe="fd-btn--small fd-btn--inline">Afficher</Bouton>
    </form>
  );
  if (etat.phase === "erreur") return <>{champ}<Echec erreur={etat.erreur} recharger={recharger} quoi="les produits proches de leur date limite" /></>;
  if (etat.phase === "chargement") return <>{champ}<Attente quoi="des produits" /></>;
  const p = etat.donnees;
  return (
    <div className="st-col st-col--large qt-proches">
      {champ}
      <Avertissement>{p.avertissement}</Avertissement>
      {p.lots.length === 0 ? (
        <Vide icone={Clock} pastel={5} titre="Aucun produit proche de sa date limite">Les produits reçus dont la date limite tombe dans les {pluriel(p.jours, "jour", "jours")} qui viennent apparaissent ici. Notez les livraisons dans l’Hygiène pour alimenter cette liste.</Vide>
      ) : (
        <section aria-label="Produits proches de leur date limite">
          <div className="fd-section-header"><h2>À utiliser en priorité</h2></div>
          <div role="list">{p.lots.map((l) => (
            <div className="fd-row" role="listitem" key={l.id}>
              <span className="fd-row-main">
                <span className="fd-row-title">{l.produit}</span>
                <span className="fd-row-sub st-sub-souple">Lot {l.lot} · {l.fournisseur} · à consommer avant le {jourCourt(l.dlc)}</span>
              </span>
              <span className={`fd-tag${l.joursRestants < 0 ? " fd-tag--alert" : l.joursRestants === 0 ? " fd-tag--warning" : ""}`}>
                {l.joursRestants < 0 ? `Dépassé de ${pluriel(-l.joursRestants, "jour", "jours")}` : l.joursRestants === 0 ? "Aujourd’hui" : `Dans ${pluriel(l.joursRestants, "jour", "jours")}`}
              </span>
            </div>
          ))}</div>
        </section>
      )}
      {p.platsDuJour.length > 0 && (
        <section aria-label="Idées de plat du jour">
          <div className="fd-section-header"><h2>Idées de plat du jour</h2></div>
          <div role="list">{p.platsDuJour.map((pl) => (
            <div className="fd-row" role="listitem" key={pl.platId}><span className="fd-row-main"><span className="fd-row-title">{pl.nom}</span><span className="fd-row-sub st-sub-souple">Utilise {pl.produits.join(", ")}</span></span></div>
          ))}</div>
        </section>
      )}
    </div>
  );
}

