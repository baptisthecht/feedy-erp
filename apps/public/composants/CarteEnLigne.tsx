"use client";
/** Commander en ligne (A12) : la carte du restaurant, à emporter ou en livraison. Reprend la carte de la table (maquettes 1 et 21), avec un panier gardé sur le téléphone. */
import { ALLERGENES, type Allergene } from "@/lib/core";
import { Bike, ChevronRight, Info, PauseCircle, Plus, Receipt, ShoppingBag, SlidersHorizontal, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { lireLocal } from "@/lib/client";
import { adressePhoto, adresseDe, compter, heureFr, jourFr, majuscule, NB } from "@/lib/texte";
import { formuleConvient } from "@/lib/formules";
import type { Mode, PlatVu } from "@/lib/types";
import { type CommandeGardee, cleCommande, useBoutique } from "./Boutique";
import { Fenetre, Pied, Propulse } from "./briques";
import { Coupure, HautResto, useDire } from "./communs";
import { SectionMenus } from "./Formule";

const CLE_ALLERGIES = "feedy.allergies";
const TOUS = Object.keys(ALLERGENES) as Allergene[];
const sans = (a: Allergene) => `Sans ${ALLERGENES[a].toLowerCase()}`;

export function CarteEnLigne() {
  const { boutique, base, lien, prix, prixDe, prixFormule, ajouter, panier, articles, total, enLigne, recharger, pret, lignes, formulesResolues, retirer, retirerFormule } = useBoutique();
  const routeur = useRouter(), dire = useDire();
  const [allergies, setAllergies] = useState<Allergene[]>([]);
  const [panneau, setPanneau] = useState(false);
  const [brouillon, setBrouillon] = useState<Allergene[]>([]);
  const [categorie, setCategorie] = useState<string | null>(null);
  const [derniere, setDerniere] = useState<CommandeGardee | null>(null);
  const feuille = useRef<HTMLElement>(null);
  const resto = boutique.restaurant, ouverte = boutique.commande.ouverte;

  // Les allergies cochées sont gardées sur le téléphone, les mêmes qu'à table
  useEffect(() => {
    const lu = lireLocal<string[]>(CLE_ALLERGIES) ?? [];
    setAllergies(TOUS.filter((a) => lu.includes(a)));
    setDerniere(lireLocal<CommandeGardee>(cleCommande(lien)));
  }, [lien]);
  const garder = (a: Allergene[]) => { setAllergies(a); try { localStorage.setItem(CLE_ALLERGIES, JSON.stringify(a)); } catch { /* stockage refusé */ } };

  const convient = (p: PlatVu, a: Allergene[]) => !p.allergenes.some((x) => a.includes(x));
  const visibles = useMemo(() => boutique.plats.filter((p) => convient(p, allergies)), [boutique.plats, allergies]);
  const masques = boutique.plats.length - visibles.length;
  const menus = useMemo(() => (boutique.formules ?? []).filter((f) => formuleConvient(f, allergies)), [boutique.formules, allergies]);
  const sections = useMemo(() => {
    const s = boutique.categories.map((c) => ({ id: c.id, nom: c.nom, plats: visibles.filter((p) => p.categorieId === c.id) }));
    const connues = new Set(boutique.categories.map((c) => c.id));
    const autres = visibles.filter((p) => !p.categorieId || !connues.has(p.categorieId));
    if (autres.length) s.push({ id: "autres", nom: boutique.categories.length ? "Autres" : "La carte", plats: autres });
    return s.filter((x) => x.plats.length);
  }, [boutique.categories, visibles]);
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

  const dansPanier = useMemo(() => { const m = new Map<string, number>(); for (const l of panier) m.set(l.platId, (m.get(l.platId) ?? 0) + l.quantite); return m; }, [panier]);
  const toucherAjout = (p: PlatVu) => {
    // un plat à options s'ajoute depuis sa fiche, où l'on fait ses choix
    if (p.groupes.length) { routeur.push(`${base}/plat/${p.id}`); return; }
    ajouter({ platId: p.id, nom: p.nom, quantite: 1, options: [], note: "" });
    dire(`${p.nom} est ajouté à votre commande.`);
  };

  const plat = (p: PlatVu) => {
    const n = dansPanier.get(p.id) ?? 0;
    const bouton = !p.commandable ? <span className="fd-tag">Indisponible</span>
      : !ouverte ? null
      : n ? <Link className="fd-add is-on" href={`${base}/commande`} aria-label={`${n} dans la commande, voir la commande`}>{n}</Link>
      : <button className="fd-add" type="button" aria-label={`Ajouter ${p.nom}`} onClick={() => toucherAjout(p)}><Plus className="fd-icon" aria-hidden="true" /></button>;
    return (
      <div className={`fd-dish${p.commandable ? "" : " is-out"}`} key={p.id}>
        <div className="fd-dish-main">
          <div className="fd-dish-name"><Link className="pc-plat-lien" href={`${base}/plat/${p.id}`}>{p.nom}</Link></div>
          {p.description && <div className="fd-dish-desc">{p.description}</div>}
          {p.message && <div className="fd-note"><Info aria-hidden="true" /><span>{p.message}</span></div>}
          {!p.allergenesRenseignes && <div className="fd-dish-tags"><span className="fd-tag fd-tag--warning"><Info className="fd-icon" aria-hidden="true" />Allergènes non renseignés</span></div>}
          <span className="fd-dish-price">{prix(prixDe(p))}</span>
        </div>
        {p.photo
          ? <div className="fd-dish-media"><img className="fd-dish-photo" src={adressePhoto(p.photo)} alt={p.nom} loading="lazy" width={88} height={88} />{bouton}</div>
          : bouton && <div className="fd-dish-side">{bouton}</div>}
      </div>
    );
  };

  const resteraient = boutique.plats.filter((p) => convient(p, brouillon)).length;
  return (
    <>
      <HautResto nom={resto.nom} logo={resto.logo} sous={adresseDe(resto) || "Commande en ligne"}>
        {sections.length > 1 && (
          <div className="pc-defile" role="group" aria-label="Catégories">
            {sections.map((s) => <button className="fd-pill fd-pill--tint" type="button" key={s.id} aria-pressed={s.id === actif} onClick={() => aller(s.id)}>{s.nom}</button>)}
          </div>
        )}
      </HautResto>

      <main className="fd-sheet" ref={feuille} onScroll={suivre}>
        <div className="pc-carte-col">
        <Coupure enLigne={enLigne} reessayer={() => void recharger()} />
        {derniere && (
          <div className="fd-banner pc-resume"><Receipt className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre commande n°{NB}{derniere.numero}</b><span>Vous l’avez passée depuis ce téléphone.</span></div>
            <Link className="fd-btn fd-btn--small" href={`/suivi/${derniere.suivi}`}>La suivre</Link></div>
        )}
        {!ouverte ? (
          <div className="fd-banner fd-banner--warning" role="status"><PauseCircle className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>La commande en ligne est fermée pour le moment.</b>
            <span>{boutique.commande.message} Vous pouvez tout de même consulter la carte.</span></div></div>
        ) : <ChoixRetrait />}

        {allergies.length ? (
          <>
            <div className="fd-pills">
              {allergies.map((a) => <span className="fd-pill pc-filtre" key={a}>{sans(a)}<button type="button" aria-label={`Retirer le filtre ${sans(a)}`} onClick={() => garder(allergies.filter((x) => x !== a))}><X className="fd-icon" aria-hidden="true" /></button></span>)}
              <button className="fd-pill" type="button" onClick={() => { setBrouillon(allergies); setPanneau(true); }}><Plus className="fd-icon" aria-hidden="true" />Ajouter</button>
            </div>
            <div className="fd-banner" role="status"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main">
              <b>{visibles.length > 1 ? `${visibles.length} plats vous conviennent.` : visibles.length === 1 ? "1 plat vous convient." : "Aucun plat ne vous convient."}</b>
              <span>{masques > 1 ? `${masques} plats sont masqués.` : masques === 1 ? "1 plat est masqué." : "Aucun plat n’est masqué."} Pour une allergie sévère, signalez-la aussi dans votre commande.</span></div></div>
          </>
        ) : (
          <div className="pc-line pc-entre">
            <button className="fd-btn fd-btn--small" type="button" onClick={() => { setBrouillon(allergies); setPanneau(true); }}><SlidersHorizontal className="fd-icon" aria-hidden="true" />Allergies</button>
            <span className="fd-caption">{compter(boutique.plats.length, "plat")}</span>
          </div>
        )}

        <SectionMenus formules={menus} base={base} prix={(f) => prix(prixFormule(f))} peut={ouverte} />

        {sections.map((s) => (
          <section key={s.id} id={`cat-${s.id}`} className="pc-section" aria-labelledby={`cat-t-${s.id}`}>
            <h2 className="fd-section-title" id={`cat-t-${s.id}`}>{s.nom}</h2>
            {s.plats.map(plat)}
          </section>
        ))}
        {!boutique.plats.length && !boutique.formules?.length && <div className="fd-empty pc-vide-haut"><b className="pc-vide-titre">La carte est vide pour l’instant</b><p>Le restaurant n’a pas encore mis de plat en vente en ligne.</p></div>}
        <Propulse />
        </div>

        {/* Sur grand écran, la commande tient dans une colonne à droite de la carte ; sur téléphone, c'est la barre du bas qui y mène. */}
        {ouverte && pret && (
          <aside className="pc-panier" aria-label="Ma commande">
            <div className="fd-section-header"><h2>Ma commande</h2>{articles > 0 && <span className="fd-caption">{compter(articles, "article")}</span>}</div>
            {articles === 0 ? <p className="fd-caption pc-m0">Ajoutez un plat ou un menu : il apparaît ici, avec le total.</p> : (
              <>
                <div>
                  {lignes.map((l) => (
                    <div className={`fd-cart-line${l.dispo ? "" : " is-out"}`} key={l.cle}>
                      <span className="fd-cart-name pc-qte">{l.quantite}</span>
                      <div className="fd-cart-main">
                        <div className="fd-cart-name">{l.nom}</div>
                        {(l.options.length > 0 || l.note) && <div className="fd-cart-opt">{[l.options.map((o) => o.nom).join(", "), l.note].filter(Boolean).join(". ")}</div>}
                        {!l.dispo && <div className="fd-cart-opt">Indisponible depuis votre ajout</div>}
                      </div>
                      <div className="fd-cart-side"><span className="fd-cart-price">{l.dispo ? prix(l.prix) : ""}</span>
                        <button className="fd-round pc-panier-retirer" type="button" aria-label={`Retirer ${l.nom}`} onClick={() => { retirer(l.cle); dire(`${l.nom} est retiré de la commande.`); }}><Trash2 className="fd-icon" aria-hidden="true" /></button></div>
                    </div>
                  ))}
                  {formulesResolues.map((f) => (
                    <div className={`fd-cart-line${f.dispo ? "" : " is-out"}`} key={f.cle}>
                      <span className="fd-cart-name pc-qte">{f.quantite}</span>
                      <div className="fd-cart-main">
                        <div className="fd-cart-name">{f.nom}</div>
                        {f.plats.map((x, i) => <div className="fd-cart-opt" key={i}>{x.nom}</div>)}
                        {!f.dispo && <div className="fd-cart-opt">Indisponible depuis votre ajout</div>}
                      </div>
                      <div className="fd-cart-side"><span className="fd-cart-price">{f.dispo ? prix(f.prix) : ""}</span>
                        <button className="fd-round pc-panier-retirer" type="button" aria-label={`Retirer ${f.nom}`} onClick={() => { retirerFormule(f.cle); dire(`${f.nom} est retiré de la commande.`); }}><Trash2 className="fd-icon" aria-hidden="true" /></button></div>
                    </div>
                  ))}
                </div>
                <div className="fd-sum fd-sum--total"><span>Total</span><b>{prix(total)}</b></div>
                <Link className="fd-btn" href={`${base}/commande`}>Passer la commande</Link>
              </>
            )}
          </aside>
        )}
      </main>

      {ouverte && pret && articles > 0 && (
        <Pied><Link className="fd-cartbar pc-barre" href={`${base}/commande`}><span className="fd-cartbar-n">{articles}</span>Voir ma commande<span className="fd-cartbar-total">{prix(total)}</span></Link></Pied>
      )}

      <Fenetre ouverte={panneau} fermer={() => setPanneau(false)} titre="Allergies">
        <fieldset className="fd-options">
          <legend>Vous êtes allergique à<small>Plats masqués</small></legend>
          {TOUS.map((a) => (
            <label className="fd-option" key={a}><span className="fd-option-name">{ALLERGENES[a]}</span>
              <input className="fd-tick" type="checkbox" checked={brouillon.includes(a)} onChange={(e) => setBrouillon(e.target.checked ? TOUS.filter((x) => x === a || brouillon.includes(x)) : brouillon.filter((x) => x !== a))} /></label>
          ))}
        </fieldset>
        <p className="fd-caption">Un plat dont les allergènes ne sont pas renseignés reste affiché, avec la mention. Pour une allergie sévère, signalez-la aussi dans votre commande.</p>
        <div className="fd-dialog-actions">
          <button className="fd-btn" type="button" onClick={() => { garder(brouillon); setPanneau(false); }}>{resteraient > 1 ? `Voir les ${resteraient} plats` : resteraient === 1 ? "Voir le plat" : "Aucun plat ne convient"}</button>
          <button className="fd-btn fd-btn--secondary" type="button" onClick={() => { garder([]); setPanneau(false); }}>Tout effacer</button>
        </div>
      </Fenetre>
    </>
  );
}

/** Retrait ou livraison, et pour quand : une ligne qui dit le choix en cours, et la fenêtre pour le changer. */
export function ChoixRetrait() {
  const { boutique, mode, changerMode, pour, changerPour, premier, prix, ecrireCreneau } = useBoutique();
  const [ouverte, setOuverte] = useState(false);
  const c = boutique.commande, creneaux = boutique.creneaux[mode] ?? [];
  const jours = [...new Set(creneaux.map((x) => x.date))];
  const [jour, setJour] = useState<string | null>(null);
  const jourVu = jour && jours.includes(jour) ? jour : pour?.date ?? jours[0] ?? "";
  const nomMode = (m: Mode) => (m === "retrait" ? "Retrait sur place" : "Livraison");
  const quand = pour ? majuscule(ecrireCreneau(pour)) : premier ? `Dès que possible, ${ecrireCreneau(premier)}` : "Aucun créneau libre pour le moment";
  return (
    <>
      <button className="fd-row pc-action" type="button" aria-haspopup="dialog" onClick={() => { setJour(null); setOuverte(true); }}>
        <span className="fd-badge" data-pastel={mode === "retrait" ? 1 : 3} aria-hidden="true">{mode === "retrait" ? <ShoppingBag className="fd-icon" /> : <Bike className="fd-icon" />}</span>
        <span className="fd-row-main"><span className="fd-row-title">{nomMode(mode)}</span><span className="fd-row-sub">{quand}</span></span>
        <span className="fd-sr">Changer</span><ChevronRight className="fd-icon" aria-hidden="true" />
      </button>

      <Fenetre ouverte={ouverte} fermer={() => setOuverte(false)} titre="Retrait ou livraison">
        {c.retrait && c.livraison ? (
          <fieldset className="fd-options" aria-label="Façon de commander">
            {(["retrait", "livraison"] as Mode[]).map((m) => (
              <label className="fd-option" key={m}><span className="fd-option-name">{nomMode(m)}
                <small>{m === "retrait" ? adresseDe(boutique.restaurant) || "Au restaurant" : `Frais de ${[...new Set(c.zones.map((z) => prix(z.frais)))].join(" ou ")}, selon votre adresse`}</small></span>
                <input className="fd-radio" type="radio" name="pc-mode" checked={mode === m} onChange={() => changerMode(m)} /></label>
            ))}
          </fieldset>
        ) : <p>{c.retrait ? `Ce restaurant propose le retrait sur place${adresseDe(boutique.restaurant) ? `, ${adresseDe(boutique.restaurant)}` : ""}.` : "Ce restaurant propose la livraison."}</p>}

        {mode === "livraison" && c.zones.length > 0 && (
          <div className="fd-card pc-bloc">
            <b>Où le restaurant livre</b>
            {c.zones.map((z) => <div className="fd-sum" key={z.nom}><span>{z.nom} ({z.codesPostaux.join(", ")})</span><span>{prix(z.frais)}{z.minimum > 0 ? `, dès ${prix(z.minimum)}` : ""}</span></div>)}
          </div>
        )}

        {creneaux.length > 0 ? (
          <>
            {jours.length > 1 && (
              <div className="fd-field"><label htmlFor="pc-c-jour">Quel jour</label>
                <select className="fd-input" id="pc-c-jour" value={jourVu} onChange={(e) => { setJour(e.target.value); changerPour(null); }}>
                  {jours.map((j) => <option key={j} value={j}>{majuscule(jourFr(j))}</option>)}
                </select></div>
            )}
            <div className="fd-field"><label htmlFor="pc-c-heure">{mode === "retrait" ? "Heure du retrait" : "Heure de la livraison"}</label>
              <select className="fd-input" id="pc-c-heure" value={pour && pour.date === jourVu ? pour.heure : ""} onChange={(e) => changerPour(e.target.value ? { date: jourVu, heure: e.target.value } : null)}>
                <option value="">{premier && premier.date === jourVu ? `Dès que possible (${heureFr(premier.heure)})` : "Choisir une heure"}</option>
                {creneaux.filter((x) => x.date === jourVu).map((x) => <option key={x.heure} value={x.heure} disabled={x.complet}>{heureFr(x.heure)}{x.complet ? " (complet)" : ""}</option>)}
              </select>
              <small>{mode === "retrait" ? `La préparation prend environ ${c.delaiPreparation}${NB}minutes.` : `La préparation et le trajet prennent environ ${c.delaiPreparation + c.delaiLivraison}${NB}minutes.`}</small>
            </div>
          </>
        ) : <p>Il n’y a pas de créneau {mode === "retrait" ? "de retrait" : "de livraison"} pour le moment.</p>}
        <div className="fd-dialog-actions"><button className="fd-btn" type="button" onClick={() => setOuverte(false)}>Continuer</button></div>
      </Fenetre>
    </>
  );
}
