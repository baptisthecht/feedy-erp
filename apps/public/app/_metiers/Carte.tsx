"use client";
/**
 * La carte d'un client sans compte (borne, chambre) : des catégories, des plats avec leur photo, et la fiche d'un plat pour choisir ses options.
 * « Liste » reprend la carte de la table ; « tuiles » est la carte de la borne, en grand, pour le doigt.
 */
import { ALLERGENES, type Allergene } from "@/lib/core";
import { Info, Minus, Plus, TriangleAlert, Utensils } from "lucide-react";
import { useMemo, useState } from "react";
import { Fenetre } from "@/composants/briques";
import { adressePhoto, enumerer, montant, NB } from "@/lib/texte";
import type { GroupeVu, PlatVu } from "@/lib/types";
import type { Ajout } from "./panier";
import "../metiers.css";

const ORDRE = Object.keys(ALLERGENES) as Allergene[];

export interface CarteProps {
  plats: PlatVu[]; categories: { id: string; nom: string }[]; monnaie: string;
  prix: (p: PlatVu) => number;
  /** Combien de fois chaque plat est déjà dans le panier. */
  quantites: Map<string, number>;
  ajouter: (a: Ajout) => void;
  /** Faux quand on ne peut pas commander (pas de séjour en cours) : la carte se lit, sans bouton d'ajout. */
  peut: boolean;
  tuiles?: boolean;
  /** La remarque pour la cuisine : pas sur une borne, où il n'y a pas de clavier. */
  remarque?: boolean;
}

/** La photo d'un plat. Une carte de client montre toujours une photo ; sans elle, un fond neutre avec une icône. */
export function Photo({ plat, classe }: { plat: { nom: string; photo: string | null }; classe: string }) {
  return plat.photo
    ? <img className={classe} src={adressePhoto(plat.photo)} alt={plat.nom} loading="lazy" />
    : <span className={`${classe} mt-sans-photo`} role="img" aria-label={plat.nom}><Utensils className="fd-icon" aria-hidden="true" /></span>;
}

const consigne = (g: GroupeVu) => (g.choixMin >= 1 && g.choixMax === 1 ? "Choisissez-en un" : g.choixMin >= 1 ? `Choisissez-en ${g.choixMin} au moins` : g.choixMax > 1 ? `Jusqu’à ${g.choixMax}` : "Facultatif");

export function CarteClients({ plats, categories, monnaie, prix, quantites, ajouter, peut, tuiles, remarque }: CarteProps) {
  const [ouvert, setOuvert] = useState<PlatVu | null>(null);
  const [categorie, setCategorie] = useState<string | null>(null);
  const sections = useMemo(() => {
    const connues = new Set(categories.map((c) => c.id));
    const s = categories.map((c) => ({ id: c.id, nom: c.nom, plats: plats.filter((p) => p.categorieId === c.id) }));
    const autres = plats.filter((p) => !p.categorieId || !connues.has(p.categorieId));
    if (autres.length) s.push({ id: "autres", nom: categories.length ? "Autres" : "La carte", plats: autres });
    return s.filter((x) => x.plats.length);
  }, [categories, plats]);
  const actif = categorie && sections.some((s) => s.id === categorie) ? categorie : sections[0]?.id ?? null;
  const montrees = tuiles ? sections.filter((s) => s.id === actif) : sections;
  const aller = (id: string) => {
    setCategorie(id);
    if (!tuiles) document.getElementById(`mt-cat-${id}`)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  };
  const toucher = (p: PlatVu) => {
    // un plat à options s'ajoute depuis sa fiche, où l'on fait ses choix
    if (p.groupes.length) { setOuvert(p); return; }
    ajouter({ platId: p.id, nom: p.nom, quantite: 1, options: [], note: "" });
  };

  if (!sections.length) return <div className="fd-empty"><b className="pc-vide-titre">La carte est vide pour l’instant</b><p>Rien n’est proposé à la commande. Demandez au personnel.</p></div>;

  return (
    <>
      {sections.length > 1 && (
        <div className={`pc-defile mt-categories${tuiles ? " is-grand" : ""}`} role="group" aria-label="Catégories">
          {sections.map((s) => <button className="fd-pill" type="button" key={s.id} aria-pressed={s.id === actif} onClick={() => aller(s.id)}>{s.nom}</button>)}
        </div>
      )}
      {montrees.map((s) => (
        <section key={s.id} id={`mt-cat-${s.id}`} className="pc-section" aria-label={s.nom}>
          {!tuiles && <h2 className="fd-section-title">{s.nom}</h2>}
          {tuiles ? (
            <div className="mt-tuiles">
              {s.plats.map((p) => {
                const n = quantites.get(p.id) ?? 0;
                return (
                  <button className={`mt-tuile${p.commandable ? "" : " is-out"}`} type="button" key={p.id} onClick={() => setOuvert(p)} disabled={!p.commandable && !peut}>
                    <Photo plat={p} classe="mt-tuile-photo" />
                    {n > 0 && <span className="fd-cartbar-n mt-tuile-n" aria-label={`${n} dans la commande`}>{n}</span>}
                    <span className="mt-tuile-nom">{p.nom}</span>
                    {p.description && <span className="mt-tuile-desc">{p.description}</span>}
                    <span className="mt-tuile-bas">{p.commandable ? <b className="fd-dish-price">{montant(prix(p), monnaie)}</b> : <span className="fd-tag">Indisponible</span>}</span>
                  </button>
                );
              })}
            </div>
          ) : s.plats.map((p) => {
            const n = quantites.get(p.id) ?? 0;
            const bouton = !p.commandable ? <span className="fd-tag">Indisponible</span>
              : !peut ? null
              : <button className={`fd-add${n ? " is-on" : ""}`} type="button" aria-label={n ? `Ajouter un autre ${p.nom} (${n} dans la commande)` : `Ajouter ${p.nom}`} onClick={() => toucher(p)}>{n || <Plus className="fd-icon" aria-hidden="true" />}</button>;
            return (
              <div className={`fd-dish${p.commandable ? "" : " is-out"}`} key={p.id}>
                <div className="fd-dish-main">
                  <div className="fd-dish-name"><button className="mt-lien-plat pc-plat-lien" type="button" onClick={() => setOuvert(p)}>{p.nom}</button></div>
                  {p.description && <div className="fd-dish-desc">{p.description}</div>}
                  {p.message && <div className="fd-note"><Info aria-hidden="true" /><span>{p.message}</span></div>}
                  {!p.allergenesRenseignes && <div className="fd-dish-tags"><span className="fd-tag fd-tag--warning"><Info className="fd-icon" aria-hidden="true" />Allergènes non renseignés</span></div>}
                  <span className="fd-dish-price">{montant(prix(p), monnaie)}</span>
                </div>
                <div className="fd-dish-media"><Photo plat={p} classe="fd-dish-photo" />{bouton}</div>
              </div>
            );
          })}
        </section>
      ))}
      <FicheDialog plat={ouvert} fermer={() => setOuvert(null)} monnaie={monnaie} prix={prix} peut={peut} remarque={!!remarque} ajouter={(a) => { ajouter(a); setOuvert(null); }} />
    </>
  );
}

/** La fiche d'un plat dans une fenêtre : sa photo, ses allergènes, ses choix, sa quantité. */
function FicheDialog({ plat, fermer, monnaie, prix, peut, remarque, ajouter }: { plat: PlatVu | null; fermer: () => void; monnaie: string; prix: (p: PlatVu) => number; peut: boolean; remarque: boolean; ajouter: (a: Ajout) => void }) {
  return (
    <Fenetre ouverte={!!plat} fermer={fermer} titre={plat?.nom ?? "Plat"}>
      {plat && <Contenu key={plat.id} plat={plat} fermer={fermer} monnaie={monnaie} prix={prix} peut={peut} remarque={remarque} ajouter={ajouter} />}
    </Fenetre>
  );
}

function Contenu({ plat, fermer, monnaie, prix, peut, remarque, ajouter }: { plat: PlatVu; fermer: () => void; monnaie: string; prix: (p: PlatVu) => number; peut: boolean; remarque: boolean; ajouter: (a: Ajout) => void }) {
  // les choix obligatoires à une seule réponse sont cochés d'avance : qui ne veut rien changer ajoute en un geste
  const [choisis, setChoisis] = useState<Record<string, string[]>>(() => Object.fromEntries(plat.groupes.map((g) => [g.id, g.choixMin >= 1 && g.choixMax === 1 && g.options[0] ? [g.options[0].id] : []])));
  const [note, setNote] = useState("");
  const [quantite, setQuantite] = useState(1);
  const options = plat.groupes.flatMap((g) => g.options.filter((o) => choisis[g.id]?.includes(o.id)));
  const unitaire = prix(plat) + options.reduce((a, o) => a + o.supplement, 0);
  const manquants = plat.groupes.filter((g) => (choisis[g.id]?.length ?? 0) < g.choixMin);
  const allergenes = ORDRE.filter((a) => plat.allergenes.includes(a) || options.some((o) => o.allergenes.includes(a)));
  const commander = peut && plat.commandable;
  const basculer = (g: GroupeVu, id: string, coche: boolean) => setChoisis((c) => {
    const avant = c[g.id] ?? [];
    return { ...c, [g.id]: !coche ? avant.filter((x) => x !== id) : g.choixMax === 1 ? [id] : [...avant, id] };
  });
  return (
    <div className="mt-fiche">
      <Photo plat={plat} classe="mt-fiche-photo" />
      <div className="pc-entete-plat"><p className="fd-card-title">{plat.nom}</p><span className="fd-amount pc-titre-prix">{montant(prix(plat), monnaie)}</span></div>
      {plat.description && <p className="pc-desc">{plat.description}</p>}
      {!plat.commandable && <div className="fd-banner fd-banner--warning" role="status"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Ce plat est indisponible pour l’instant.</b><span>Il reste d’autres plats sur la carte.</span></div></div>}
      {plat.message && <div className="fd-banner"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Aujourd’hui</b><span>{plat.message}</span></div></div>}
      {!plat.allergenesRenseignes ? (
        <div className="fd-banner fd-banner--warning"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Allergènes non renseignés.</b><span>Le restaurant n’a pas encore indiqué les allergènes de ce plat. Demandez au personnel avant de commander.</span></div></div>
      ) : (
        <div className="fd-banner"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main">
          <b>{allergenes.length ? `Contient${NB}: ${enumerer(allergenes.map((a) => ALLERGENES[a].toLowerCase()))}.` : "Aucun des 14 allergènes à déclarer."}</b>
          <span>Pour une allergie sévère, prévenez le personnel.</span></div></div>
      )}
      {plat.allergenesIncertains && <div className="fd-banner fd-banner--warning"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Les allergènes ont pu changer aujourd’hui.</b><span>Un ingrédient manque et la recette est adaptée. Si vous êtes allergique, demandez au personnel.</span></div></div>}
      {plat.groupes.map((g) => {
        const pris = choisis[g.id] ?? [], radio = g.choixMin >= 1 && g.choixMax === 1;
        return (
          <fieldset className="fd-options" key={g.id} disabled={!commander}>
            <legend>{g.nom}<small>{consigne(g)}</small></legend>
            {g.options.map((o) => {
              const coche = pris.includes(o.id);
              return (
                <label className="fd-option" key={o.id}>
                  <span className="fd-option-name">{o.nom}{o.allergenes.length > 0 && <small>Contient{NB}: {enumerer(o.allergenes.map((a) => ALLERGENES[a].toLowerCase()))}</small>}</span>
                  {o.supplement > 0 && <span className="fd-option-price">+{NB}{montant(o.supplement, monnaie)}</span>}
                  {commander && (radio
                    ? <input className="fd-radio" type="radio" name={`g-${g.id}`} checked={coche} onChange={() => basculer(g, o.id, true)} />
                    : <input className="fd-tick" type="checkbox" checked={coche} disabled={!coche && g.choixMax > 1 && pris.length >= g.choixMax} onChange={(e) => basculer(g, o.id, e.target.checked)} />)}
                </label>
              );
            })}
          </fieldset>
        );
      })}
      {commander && remarque && (
        <div className="fd-field"><label htmlFor="mt-note">Une remarque pour la cuisine <small>(facultatif)</small></label>
          <textarea className="fd-input" id="mt-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Ex. sans oignon" /></div>
      )}
      {commander ? (
        <>
          {manquants.length > 0 && <p className="fd-caption pc-m0" role="status">Il reste à choisir{NB}: {enumerer(manquants.map((g) => g.nom.toLowerCase()))}.</p>}
          <div className="mt-fiche-bas">
            <div className="fd-stepper mt-stepper" role="group" aria-label="Quantité">
              <button type="button" aria-label="Retirer un" disabled={quantite <= 1} onClick={() => setQuantite((n) => Math.max(1, n - 1))}><Minus className="fd-icon" aria-hidden="true" /></button>
              <output aria-live="polite">{quantite}</output>
              <button type="button" aria-label="Ajouter un" disabled={quantite >= 99} onClick={() => setQuantite((n) => Math.min(99, n + 1))}><Plus className="fd-icon" aria-hidden="true" /></button>
            </div>
            <button className="fd-btn" type="button" disabled={manquants.length > 0} onClick={() => ajouter({ platId: plat.id, nom: plat.nom, quantite, options: options.map((o) => o.id), note: note.trim() })}>Ajouter<span className="pc-fin">{montant(unitaire * quantite, monnaie)}</span></button>
          </div>
        </>
      ) : <button className="fd-btn fd-btn--secondary" type="button" onClick={fermer}>Fermer</button>}
    </div>
  );
}

/** Les lignes d'un panier à relire : quantité, choix, prix, et un geste pour en retirer. */
export function Lignes({ lignes, monnaie, quantite }: { lignes: import("@/lib/metiers").LigneResolue[]; monnaie: string; quantite: (cle: string, n: number) => void }) {
  return (
    <div>
      {lignes.map((l) => (
        <div className="fd-cart-line mt-ligne" key={l.cle}>
          <div className="fd-cart-main">
            <div className="fd-cart-name">{l.nom}</div>
            {(l.options.length > 0 || l.note) && <div className="fd-cart-opt">{[l.options.join(", "), l.note].filter(Boolean).join(". ")}</div>}
            {!l.dispo && <span className="fd-tag fd-tag--alert">N’est plus disponible</span>}
          </div>
          <div className="fd-stepper mt-stepper" role="group" aria-label={`Quantité de ${l.nom}`}>
            <button type="button" aria-label={l.quantite <= 1 ? `Retirer ${l.nom}` : "Retirer un"} onClick={() => quantite(l.cle, l.quantite - 1)}><Minus className="fd-icon" aria-hidden="true" /></button>
            <output aria-live="polite">{l.quantite}</output>
            <button type="button" aria-label="Ajouter un" disabled={l.quantite >= 99 || !l.dispo} onClick={() => quantite(l.cle, l.quantite + 1)}><Plus className="fd-icon" aria-hidden="true" /></button>
          </div>
          <div className="fd-cart-side"><span className="fd-cart-price">{montant(l.prix, monnaie)}</span></div>
        </div>
      ))}
    </div>
  );
}
