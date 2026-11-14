"use client";
/** Écran 1 : la carte (maquettes 1, 1 bis et 21). L'arrivée après le scan du code de la table. */
import { ALLERGENES, type Allergene } from "@/lib/core";
import { ChevronLeft, Info, Languages, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { adressePhoto, compter, NB, nomLangue, simplifier } from "@/lib/texte";
import { formuleConvient } from "@/lib/formules";
import type { PlatVu } from "@/lib/types";
import { BandeauConnexion, Enseigne, Fenetre, Pied, Propulse } from "./briques";
import { SectionMenus } from "./Formule";
import { useTable } from "./Table";

const CLE_ALLERGIES = "feedy.allergies";
const TOUS = Object.keys(ALLERGENES) as Allergene[];
const sans = (a: Allergene) => `Sans ${ALLERGENES[a].toLowerCase()}`;

export function Carte() {
  const { carte, etat, base, prix, ajouter, langue, changerLangue } = useTable();
  const routeur = useRouter();
  const [recherche, setRecherche] = useState<string | null>(null);
  const [allergies, setAllergies] = useState<Allergene[]>([]);
  const [panneau, setPanneau] = useState(false);
  const [brouillon, setBrouillon] = useState<Allergene[]>([]);
  const [categorie, setCategorie] = useState<string | null>(null);
  const [enAjout, setEnAjout] = useState<string | null>(null);
  const [choixLangue, setChoixLangue] = useState<string | null>(null);
  // on ne propose de changer de langue que si la carte existe dans une autre langue
  const langues = [carte.restaurant.langue, ...(carte.langues ?? []).filter((l) => l !== carte.restaurant.langue)];
  const langueActive = langue && langues.includes(langue) ? langue : carte.restaurant.langue;
  const feuille = useRef<HTMLElement>(null), champ = useRef<HTMLInputElement>(null);

  // Les allergies cochées sont gardées sur le téléphone : on ne les redemande pas à chaque visite
  useEffect(() => {
    try { const lu = JSON.parse(localStorage.getItem(CLE_ALLERGIES) ?? "[]") as string[]; setAllergies(TOUS.filter((a) => lu.includes(a))); } catch { /* rien de gardé */ }
  }, []);
  const garder = (a: Allergene[]) => { setAllergies(a); try { localStorage.setItem(CLE_ALLERGIES, JSON.stringify(a)); } catch { /* stockage refusé */ } };

  const convient = (p: PlatVu, a: Allergene[]) => !p.allergenes.some((x) => a.includes(x));
  const q = simplifier(recherche?.trim() ?? "");
  const visibles = useMemo(() => carte.plats.filter((p) => convient(p, allergies) && (!q || simplifier(`${p.nom} ${p.description}`).includes(q))), [carte.plats, allergies, q]);
  // les menus : filtrés par la recherche et par les allergies, comme les plats
  const menus = useMemo(() => (carte.formules ?? []).filter((f) => formuleConvient(f, allergies) && (!q || simplifier(`${f.nom} ${f.description}`).includes(q))), [carte.formules, allergies, q]);
  const masques = carte.plats.length - carte.plats.filter((p) => convient(p, allergies)).length;
  const sections = useMemo(() => {
    const s = carte.categories.map((c) => ({ id: c.id, nom: c.nom, plats: visibles.filter((p) => p.categorieId === c.id) }));
    const connues = new Set(carte.categories.map((c) => c.id));
    const autres = visibles.filter((p) => !p.categorieId || !connues.has(p.categorieId));
    if (autres.length) s.push({ id: "autres", nom: carte.categories.length ? "Autres" : "La carte", plats: autres });
    return s.filter((x) => x.plats.length);
  }, [carte.categories, visibles]);
  const actif = categorie && sections.some((s) => s.id === categorie) ? categorie : sections[0]?.id ?? null;

  // La pilule de la catégorie suit le défilement
  const suivre = () => {
    const f = feuille.current;
    if (!f) return;
    const haut = f.getBoundingClientRect().top + 24;
    let courant = sections[0]?.id ?? null;
    for (const s of sections) { const el = document.getElementById(`cat-${s.id}`); if (el && el.getBoundingClientRect().top <= haut) courant = s.id; }
    if (f.scrollTop + f.clientHeight >= f.scrollHeight - 2 && sections.length) courant = sections[sections.length - 1]!.id;
    setCategorie(courant);
  };
  const aller = (id: string) => {
    setCategorie(id);
    document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  useEffect(() => { if (recherche !== null) champ.current?.focus(); }, [recherche !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Combien de fois un plat est déjà dans le panier de la table
  const dansPanier = useMemo(() => { const m = new Map<string, number>(); for (const l of etat.panier) if (!l.formule) m.set(l.nom, (m.get(l.nom) ?? 0) + l.quantite); return m; }, [etat.panier]);
  const articles = etat.panier.reduce((a, l) => a + l.quantite, 0), totalPanier = etat.panier.reduce((a, l) => a + l.prix, 0);

  const toucherAjout = async (p: PlatVu) => {
    // un plat à options s'ajoute depuis sa fiche, où l'on fait ses choix
    if (p.groupes.length) { routeur.push(`${base}/plat/${p.id}`); return; }
    setEnAjout(p.id);
    await ajouter({ platId: p.id });
    setEnAjout(null);
  };

  const plat = (p: PlatVu) => {
    const n = dansPanier.get(p.nom) ?? 0;
    const bouton = !p.commandable ? <span className="fd-tag">Indisponible</span>
      : !carte.peut.commander ? null
      : n ? <Link className="fd-add is-on" href={`${base}/commande`} aria-label={`${n} dans la commande, voir la commande`}>{n}</Link>
      : <button className="fd-add" type="button" aria-label={`Ajouter ${p.nom}`} aria-busy={enAjout === p.id} disabled={enAjout === p.id} onClick={() => void toucherAjout(p)}><Plus className="fd-icon" aria-hidden="true" /></button>;
    return (
      <div className={`fd-dish${p.commandable ? "" : " is-out"}`} key={p.id}>
        <div className="fd-dish-main">
          <div className="fd-dish-name"><Link className="pc-plat-lien" href={`${base}/plat/${p.id}`}>{p.nom}</Link></div>
          {p.description && <div className="fd-dish-desc">{p.description}</div>}
          {p.message && <div className="fd-note"><Info aria-hidden="true" /><span>{p.message}</span></div>}
          {!p.allergenesRenseignes && <div className="fd-dish-tags"><span className="fd-tag fd-tag--warning"><Info className="fd-icon" aria-hidden="true" />Allergènes non renseignés</span></div>}
          <span className="fd-dish-price">{prix(p.prix.surPlace)}</span>
        </div>
        {p.photo
          ? <div className="fd-dish-media"><img className="fd-dish-photo" src={adressePhoto(p.photo)} alt={p.nom} loading="lazy" width={88} height={88} />{bouton}</div>
          : bouton && <div className="fd-dish-side">{bouton}</div>}
      </div>
    );
  };

  const resteraient = carte.plats.filter((p) => convient(p, brouillon)).length;
  return (
    <>
      {recherche === null ? (
        <header className="fd-screen-top">
          <div className="pc-line pc-entre">
            <div className="pc-line pc-serre"><Enseigne />
              <div className="pc-min0"><h1 className="fd-card-title pc-resto-nom">{carte.restaurant.nom}</h1><div className="fd-label">Table {carte.table}</div></div></div>
            <div className="pc-ronds"><button className="fd-round" type="button" aria-label="Chercher un plat" onClick={() => setRecherche("")}><Search className="fd-icon" aria-hidden="true" /></button>
              {langues.length > 1 && <button className="fd-round" type="button" aria-label="Changer de langue" onClick={() => setChoixLangue(langueActive)}><Languages className="fd-icon" aria-hidden="true" /></button>}</div>
          </div>
          {sections.length > 1 && (
            <div className="pc-defile" role="group" aria-label="Catégories">
              {sections.map((s) => <button className="fd-pill fd-pill--tint" type="button" key={s.id} aria-pressed={s.id === actif} onClick={() => aller(s.id)}>{s.nom}</button>)}
            </div>
          )}
        </header>
      ) : (
        <header className="fd-screen-top">
          <div className="pc-line pc-serre" role="search">
            <button className="fd-round pc-retour" type="button" aria-label="Fermer la recherche" onClick={() => setRecherche(null)}><ChevronLeft className="fd-icon" aria-hidden="true" /></button>
            <label className="fd-sr" htmlFor="pc-q">Chercher un plat</label>
            <div className="pc-recherche"><Search className="fd-icon" aria-hidden="true" />
              <input id="pc-q" ref={champ} type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} enterKeyHint="search" autoComplete="off" placeholder="Un plat, un ingrédient" /></div>
          </div>
        </header>
      )}

      <main className="fd-sheet" ref={feuille} onScroll={suivre}>
        <BandeauConnexion />
        {q ? (
          (visibles.length > 0 || menus.length > 0) && <span className="fd-caption" role="status">{menus.length ? compter(visibles.length + menus.length, "résultat") : compter(visibles.length, "plat")} pour «{NB}{recherche?.trim()}{NB}»</span>
        ) : allergies.length ? (
          <>
            <div className="fd-pills">
              {allergies.map((a) => <span className="fd-pill pc-filtre" key={a}>{sans(a)}<button type="button" aria-label={`Retirer le filtre ${sans(a)}`} onClick={() => garder(allergies.filter((x) => x !== a))}><X className="fd-icon" aria-hidden="true" /></button></span>)}
              <button className="fd-pill" type="button" onClick={() => { setBrouillon(allergies); setPanneau(true); }}><Plus className="fd-icon" aria-hidden="true" />Ajouter</button>
            </div>
            <div className="fd-banner" role="status"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main">
              <b>{visibles.length > 1 ? `${visibles.length} plats vous conviennent.` : visibles.length === 1 ? "1 plat vous convient." : "Aucun plat ne vous convient."}</b>
              <span>{masques > 1 ? `${masques} plats sont masqués.` : masques === 1 ? "1 plat est masqué." : "Aucun plat n’est masqué."} Pour une allergie sévère, prévenez aussi votre serveur.</span></div></div>
          </>
        ) : (
          <div className="pc-line pc-entre">
            <button className="fd-btn fd-btn--small" type="button" onClick={() => { setBrouillon(allergies); setPanneau(true); }}><SlidersHorizontal className="fd-icon" aria-hidden="true" />Allergies</button>
            <span className="fd-caption">{compter(carte.plats.length, "plat")}</span>
          </div>
        )}

        {!carte.peut.commander && !q && <p className="fd-caption pc-m0">Pour commander, faites signe à votre serveur.</p>}

        <SectionMenus formules={menus} base={base} prix={(f) => prix(f.prix.surPlace)} peut={carte.peut.commander} />

        {sections.map((s) => (
          <section key={s.id} id={`cat-${s.id}`} className="pc-section" aria-labelledby={`cat-t-${s.id}`}>
            <h2 className="fd-section-title" id={`cat-t-${s.id}`}>{s.nom}</h2>
            {s.plats.map(plat)}
          </section>
        ))}

        {!visibles.length && !menus.length && (q ? (
          <div className="fd-empty pc-vide-haut">
            <span className="fd-badge" data-pastel="5" aria-hidden="true"><Search className="fd-icon" /></span>
            <b className="pc-vide-titre">Aucun plat pour «{NB}{recherche?.trim()}{NB}»</b>
            <p>Vérifiez l’orthographe, ou parcourez la carte par catégorie.</p>
            <button className="fd-btn fd-btn--inline fd-btn--secondary" type="button" onClick={() => setRecherche(null)}>Voir toute la carte</button>
          </div>
        ) : !carte.plats.length && !carte.formules?.length ? (
          <div className="fd-empty pc-vide-haut">
            <b className="pc-vide-titre">La carte est vide pour l’instant</b>
            <p>Demandez la carte à votre serveur.</p>
          </div>
        ) : null)}
        <Propulse />
      </main>

      {carte.peut.commander && articles > 0 ? (
        <Pied><Link className="fd-cartbar pc-barre" href={`${base}/commande`}><span className="fd-cartbar-n">{articles}</span>Voir ma commande<span className="fd-cartbar-total">{prix(totalPanier)}</span></Link></Pied>
      ) : etat.commande.length > 0 ? (
        <Pied><Link className="fd-cartbar pc-barre" href={`${base}/suivi`}><span className="fd-cartbar-n">{etat.commande.reduce((a, l) => a + l.quantite, 0)}</span>Suivre ma commande<span className="fd-cartbar-total">{etat.addition ? prix(etat.addition.total) : ""}</span></Link></Pied>
      ) : null}

      <Fenetre ouverte={panneau} fermer={() => setPanneau(false)} titre="Allergies">
        <fieldset className="fd-options">
          <legend>Vous êtes allergique à<small>Plats masqués</small></legend>
          {TOUS.map((a) => (
            <label className="fd-option" key={a}><span className="fd-option-name">{ALLERGENES[a]}</span>
              <input className="fd-tick" type="checkbox" checked={brouillon.includes(a)} onChange={(e) => setBrouillon(e.target.checked ? TOUS.filter((x) => x === a || brouillon.includes(x)) : brouillon.filter((x) => x !== a))} /></label>
          ))}
        </fieldset>
        <p className="fd-caption">Un plat dont les allergènes ne sont pas renseignés reste affiché, avec la mention. Pour une allergie sévère, prévenez aussi votre serveur.</p>
        <div className="fd-dialog-actions">
          <button className="fd-btn" type="button" onClick={() => { garder(brouillon); setPanneau(false); }}>{resteraient > 1 ? `Voir les ${resteraient} plats` : resteraient === 1 ? "Voir le plat" : "Aucun plat ne convient"}</button>
          <button className="fd-btn fd-btn--secondary" type="button" onClick={() => { garder([]); setPanneau(false); }}>Tout effacer</button>
        </div>
      </Fenetre>

      <Fenetre ouverte={choixLangue !== null} fermer={() => setChoixLangue(null)} titre="Langue de la carte">
        <fieldset className="fd-options" aria-label="Langue">
          {langues.map((l) => (
            <label className="fd-option" key={l}><span className="fd-option-name" lang={l}>{nomLangue(l)}</span>
              <input className="fd-radio" type="radio" name="pc-langue" checked={choixLangue === l} onChange={() => setChoixLangue(l)} /></label>
          ))}
        </fieldset>
        <p className="fd-caption">Les noms des plats restent dans la langue du restaurant quand ils n’ont pas été traduits.</p>
        <div className="fd-dialog-actions">
          <button className="fd-btn" type="button" onClick={() => { const l = choixLangue; setChoixLangue(null); if (l && l !== langueActive) void changerLangue(l === carte.restaurant.langue ? "" : l); }}>Choisir</button>
        </div>
      </Fenetre>
    </>
  );
}
