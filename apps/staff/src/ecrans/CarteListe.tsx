/** Écran 13 : la liste des plats (app Carte). Un tableau sur écran large, des lignes au doigt en dessous. */
import { ecrireMontant } from "@feedy/core";
import { ArrowDown, ArrowUp, Check, ChevronLeft, ChevronRight, Clock, Copy, Ellipsis, EyeOff, List, Pencil, Plus, RotateCcw, Search, Trash2, TriangleAlert, Upload, Utensils, UtensilsCrossed } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { adressePhoto, api, type Categorie, messageDe, type Plat } from "../api";
import { enumerer, Ic, minuscule, simple, useCharge, useDire, useLarge } from "../outils";
import { useEtablissement } from "../session";
import { Confirmer, FenetreNom } from "./reglages/commun";
import { Echec, Tete, Vide } from "./Tete";

const PAR_PAGE = 12;

/** L'état d'un plat, toujours avec un mot et une icône. Un plat désactivé dit quel ingrédient manque. */
export function EtatPlat({ plat }: { plat: Plat }) {
  if (plat.etat === "desactive") return <span className="fd-tag fd-tag--alert"><Ic i={TriangleAlert} />Indisponible : {minuscule(enumerer(plat.ruptures.map((r) => r.nom)))} en rupture</span>;
  if (plat.etat === "epuise") return <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Épuisé aujourd’hui</span>;
  if (plat.etat === "hors-horaire") return <span className="fd-tag"><Ic i={Clock} />Hors horaire</span>;
  if (plat.etat === "masque") return <span className="fd-tag"><Ic i={EyeOff} />Masqué</span>;
  return <span className="fd-tag fd-tag--positive"><Ic i={Check} />En vente</span>;
}

function Vignette({ plat, doigt }: { plat: Plat; doigt?: boolean }) {
  const classe = `fd-thumb${doigt ? " st-thumb-doigt" : ""}`;
  return plat.photo ? <img className={classe} src={adressePhoto(plat.photo)} alt="" /> : <span className={classe} aria-hidden="true"><Ic i={Utensils} /></span>;
}

export function CarteListe() {
  const { base, peut } = useEtablissement();
  const large = useLarge();
  const dire = useDire();
  const aller = useNavigate();
  const [etat, recharger] = useCharge(async () => {
    const [plats, categories] = await Promise.all([api<Plat[]>("GET", `${base}/carte`), api<Categorie[]>("GET", `${base}/carte/categories`)]);
    return { plats, categories };
  }, [base]);
  const [recherche, setRecherche] = useState("");
  const [onglet, setOnglet] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [fenetre, setFenetre] = useState<null | "renommer" | "supprimer">(null);
  useEffect(() => setPage(0), [recherche, onglet]);

  const plats = etat.phase === "pret" ? etat.donnees.plats : [];
  const categories = etat.phase === "pret" ? etat.donnees.categories : [];
  const nomCategorie = useMemo(() => new Map(categories.map((c) => [c.id, c.nom])), [categories]);
  const filtres = useMemo(() => {
    const q = simple(recherche.trim());
    return plats.filter((p) => (onglet === null || p.categorieId === onglet) && (!q || simple(`${p.nom} ${p.description}`).includes(q)));
  }, [plats, recherche, onglet]);
  const pages = Math.max(1, Math.ceil(filtres.length / PAR_PAGE));
  const pageSure = Math.min(page, pages - 1);
  const visibles = filtres.slice(pageSure * PAR_PAGE, (pageSure + 1) * PAR_PAGE);
  const peutModifier = peut("carte.modifier"), peutEpuiser = peut("carte.epuiser"), peutImporter = peut("import.lancer");
  const categorie = categories.find((c) => c.id === onglet);

  const agir = async (fn: () => Promise<void>) => {
    try { await fn(); await recharger(); } catch (e) { dire(messageDe(e), { alerte: true }); }
  };
  const epuiser = (p: Plat, epuise: boolean) => agir(async () => {
    await api("PUT", `${base}/carte/plats/${p.id}/epuise`, { epuise });
    dire(epuise ? `« ${p.nom} » est épuisé pour aujourd’hui. Il reviendra demain.` : `« ${p.nom} » est de nouveau en vente.`);
  });
  const corbeille = (p: Plat) => agir(async () => {
    await api("DELETE", `${base}/carte/plats/${p.id}`);
    dire(`« ${p.nom} » est dans la Corbeille.`, { action: { libelle: "Annuler", faire: () => void agir(() => api("POST", `${base}/carte/corbeille/${p.id}/restaurer`)) } });
  });

  const dupliquer = (p: Plat) => agir(async () => {
    const { id } = await api<{ id: string }>("POST", `${base}/carte/plats/${p.id}/dupliquer`);
    dire(`« ${p.nom} » est copié. La copie n’est pas encore en vente.`, { action: { libelle: "Ouvrir la copie", faire: () => aller(`/carte/${id}`) } });
  });
  /** Monte ou descend un plat d'un cran parmi ceux qu'on voit : il échange sa place avec son voisin, et tout l'ordre est renvoyé. */
  const deplacer = (p: Plat, sens: -1 | 1) => agir(async () => {
    const voisin = filtres[filtres.indexOf(p) + sens];
    if (!voisin) return;
    const ids = plats.map((x) => (x.id === p.id ? voisin.id : x.id === voisin.id ? p.id : x.id));
    await api("PUT", `${base}/carte/ordre`, { quoi: "plats", ids });
  });
  const corbeilleLien = peutModifier && <p className="fd-caption st-note"><Link className="st-lien" to="/carte/corbeille">Ouvrir la Corbeille</Link></p>;

  if (etat.phase === "erreur") return <><Tete titre="Carte" /><Echec erreur={etat.erreur} recharger={recharger} /></>;

  const enVente = plats.filter((p) => p.etat === "en-vente").length;
  const sous = etat.phase === "chargement" ? "Chargement de vos plats" : plats.length === 0 ? "Votre carte est vide"
    : `${plats.length} ${plats.length > 1 ? "plats" : "plat"}, ${enVente} en vente`;
  const ajouter = (nom?: string) => aller(nom ? `/carte/nouveau?nom=${encodeURIComponent(nom)}` : "/carte/nouveau");

  if (etat.phase === "pret" && plats.length === 0) return (
    <>
      <Tete titre="Carte" sous={sous} />
      <Vide icone={List} pastel={2} titre="Commencez par votre carte"
        actions={<>
          {peutImporter && <Link className="fd-btn fd-btn--inline" to="/carte/import"><Ic i={Upload} />Importer ma carte</Link>}
          {peutModifier && <button type="button" className={`fd-btn fd-btn--inline${peutImporter ? " fd-btn--secondary" : ""}`} onClick={() => ajouter()}><Ic i={Plus} />Ajouter un plat à la main</button>}
        </>}
        apres={<>{peutImporter && <p className="fd-caption st-note">Collez le texte de votre carte, ou déposez un fichier .csv ou .txt.</p>}{corbeilleLien}</>}>
        Tout le reste en dépend : la carte de vos clients, la prise de commande, la cuisine. {peutImporter ? "Le plus rapide est de l’importer." : "Ajoutez votre premier plat : un nom et un prix suffisent."}
      </Vide>
    </>
  );

  const actions = (p: Plat) => (
    <MenuActions nom={p.nom}>
      {(fermer) => (
        <>
          <Link className="fd-menu-item" role="menuitem" to={`/carte/${p.id}`}><Ic i={Pencil} />Modifier le plat</Link>
          <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutModifier} onClick={() => { fermer(); void dupliquer(p); }}><Ic i={Copy} />Faire une copie</button>
          {p.etat === "epuise"
            ? <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutEpuiser} onClick={() => { fermer(); void epuiser(p, false); }}><Ic i={RotateCcw} />Remettre en vente aujourd’hui</button>
            : <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutEpuiser || p.etat !== "en-vente"} onClick={() => { fermer(); void epuiser(p, true); }}><Ic i={UtensilsCrossed} />Marquer épuisé aujourd’hui</button>}
          <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutModifier || filtres.indexOf(p) <= 0} onClick={() => { fermer(); void deplacer(p, -1); }}><Ic i={ArrowUp} />Monter</button>
          <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutModifier || filtres.indexOf(p) === filtres.length - 1} onClick={() => { fermer(); void deplacer(p, 1); }}><Ic i={ArrowDown} />Descendre</button>
          <div className="fd-menu-sep" role="separator" />
          <button type="button" className="fd-menu-item is-danger" role="menuitem" disabled={!peutModifier} onClick={() => { fermer(); void corbeille(p); }}><Ic i={Trash2} />Mettre à la Corbeille</button>
        </>
      )}
    </MenuActions>
  );

  return (
    <>
      <Tete titre="Carte" sous={sous}>
        <label className="fd-sr" htmlFor="q">Chercher un plat</label>
        <div className="st-search"><Ic i={Search} /><input id="q" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un plat" /></div>
        {peutImporter && <Link className="fd-btn fd-btn--small" to="/carte/import"><Ic i={Upload} />Importer</Link>}
        {peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => ajouter()}><Ic i={Plus} />Ajouter un plat</button>}
      </Tete>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Catégories">
        <button type="button" className="fd-tabs-item" role="tab" aria-selected={onglet === null} onClick={() => setOnglet(null)}>Tous les plats</button>
        {categories.map((c) => (
          <button type="button" className="fd-tabs-item" role="tab" key={c.id} aria-selected={onglet === c.id} onClick={() => setOnglet(c.id)}>{c.nom}</button>
        ))}
      </div>
      {categorie && peutModifier && (
        <div className="st-line st-bloc">
          <span className="fd-caption">Catégorie « {categorie.nom} » :</span>
          <button type="button" className="st-lien" onClick={() => setFenetre("renommer")}>Renommer</button>
          <button type="button" className="st-lien" onClick={() => setFenetre("supprimer")}>Supprimer</button>
        </div>
      )}

      {etat.phase === "chargement" ? (
        <div role="status" aria-label="Chargement de vos plats">
          {[0, 1, 2, 3, 4].map((n) => (
            <div className="fd-row" key={n} aria-hidden="true">
              <span className="fd-skeleton fd-skeleton--badge" />
              <span className="fd-row-main st-col" style={{ gap: "0.5em" }}><span className="fd-skeleton fd-skeleton--text" style={{ width: "40%" }} /><span className="fd-skeleton fd-skeleton--text" style={{ width: "62%" }} /></span>
              <span className="fd-skeleton fd-skeleton--text" style={{ width: "8%" }} />
            </div>
          ))}
        </div>
      ) : filtres.length === 0 ? (
        recherche.trim() ? (
          <Vide icone={Search} pastel={5} titre={`Aucun plat pour « ${recherche.trim()} »`}
            actions={<>
              <button type="button" className="fd-btn fd-btn--small" onClick={() => setRecherche("")}>Effacer la recherche</button>
              {peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => ajouter(recherche.trim())}><Ic i={Plus} />Ajouter « {recherche.trim()} »</button>}
            </>}>
            Vérifiez l’orthographe, ou ajoutez ce plat à votre carte.
          </Vide>
        ) : (
          <Vide icone={List} pastel={2} titre="Aucun plat dans cette catégorie"
            actions={peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => ajouter()}><Ic i={Plus} />Ajouter un plat</button>}>
            Pour ranger un plat ici, ouvrez sa fiche et choisissez cette catégorie.
          </Vide>
        )
      ) : large ? (
        <table className="fd-table st-table">
          <thead><tr><th><span className="fd-sr">Photo</span></th><th>Plat</th><th>Catégorie</th><th className="is-num">Prix sur place</th><th>État</th><th><span className="fd-sr">Actions</span></th></tr></thead>
          <tbody>
            {visibles.map((p) => (
              <tr key={p.id}>
                <td className="st-cell-vignette"><Vignette plat={p} /></td>
                <td>
                  <Link className="is-strong" to={`/carte/${p.id}`}>{p.nom}</Link>
                  {!p.allergenesRenseignes && <> <span className="fd-tag fd-tag--alert"><Ic i={TriangleAlert} />Allergènes à remplir</span></>}
                  {p.description && <><br /><span className="is-soft st-sous">{p.description}</span></>}
                </td>
                <td className="is-soft">{p.categorieId ? nomCategorie.get(p.categorieId) ?? "" : "Sans catégorie"}</td>
                <td className="is-num is-strong">{ecrireMontant(p.prix.surPlace)}</td>
                <td><EtatPlat plat={p} /></td>
                <td className="is-num">{actions(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div role="list" aria-label="Plats">
          {visibles.map((p) => (
            <div role="listitem" key={p.id}>
              <Link className="fd-row" to={`/carte/${p.id}`}>
                <Vignette plat={p} doigt />
                <span className="fd-row-main">
                  <span className="fd-row-title">{p.nom}</span>
                  <span className="fd-row-sub">{p.categorieId ? nomCategorie.get(p.categorieId) ?? "" : "Sans catégorie"}{!p.allergenesRenseignes && ", allergènes à remplir"}</span>
                </span>
                <span className="fd-row-end st-row-etat"><span>{ecrireMontant(p.prix.surPlace)}</span><EtatPlat plat={p} /></span>
              </Link>
            </div>
          ))}
        </div>
      )}

      {etat.phase === "pret" && filtres.length > PAR_PAGE && (
        <div className="fd-pager st-pager">
          <span className="fd-pager-info">{pageSure * PAR_PAGE + 1} à {Math.min(filtres.length, (pageSure + 1) * PAR_PAGE)} sur {filtres.length} plats</span>
          <button type="button" className="fd-pager-btn st-cible" aria-label="Page précédente" disabled={pageSure === 0} onClick={() => setPage(pageSure - 1)}><Ic i={ChevronLeft} /></button>
          {Array.from({ length: pages }, (_, n) => (
            <button type="button" className="fd-pager-btn st-cible" key={n} aria-current={n === pageSure ? "page" : undefined} aria-label={`Page ${n + 1}`} onClick={() => setPage(n)}>{n + 1}</button>
          ))}
          <button type="button" className="fd-pager-btn st-cible" aria-label="Page suivante" disabled={pageSure >= pages - 1} onClick={() => setPage(pageSure + 1)}><Ic i={ChevronRight} /></button>
        </div>
      )}
      {etat.phase === "pret" && corbeilleLien}

      {fenetre === "renommer" && categorie && (
        <FenetreNom titre="Renommer la catégorie" libelle="Nom de la catégorie" bouton="Renommer" depart={categorie.nom} onFermer={() => setFenetre(null)}
          faire={async (nom) => { await api("PATCH", `${base}/carte/categories/${categorie.id}`, { nom }); await recharger(); dire(`La catégorie s’appelle maintenant « ${nom} ».`); }} />
      )}
      {fenetre === "supprimer" && categorie && (
        <Confirmer titre={`Supprimer la catégorie « ${categorie.nom} » ?`} bouton="Supprimer la catégorie" onFermer={() => setFenetre(null)}
          faire={async () => { await api("DELETE", `${base}/carte/categories/${categorie.id}`); setOnglet(null); await recharger(); dire(`La catégorie « ${categorie.nom} » est supprimée. Ses plats sont gardés, sans catégorie.`); }}>
          Ses plats ne sont pas supprimés : ils restent sur votre carte, sans catégorie. La catégorie, elle, ne se récupère pas.
        </Confirmer>
      )}
    </>
  );
}

/** Le bouton « … » d'une ligne et son menu (fd-menu). Échap ou un clic ailleurs le referme. */
export function MenuActions({ nom, children }: { nom: string; children: (fermer: () => void) => React.ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  const ancre = useRef<HTMLSpanElement>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    ancre.current?.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)")?.focus();
    const dehors = (e: MouseEvent) => { if (!ancre.current?.contains(e.target as Node)) setOuvert(false); };
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOuvert(false); bouton.current?.focus(); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [...(ancre.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", touche);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", touche); };
  }, [ouvert]);
  return (
    <span className="fd-menu-anchor st-fin" ref={ancre}>
      <button type="button" ref={bouton} className="fd-btn fd-btn--small st-btn-nu" aria-label={`Actions sur ${nom}`} aria-haspopup="menu" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}><Ic i={Ellipsis} /></button>
      {ouvert && <div className="fd-menu" role="menu" aria-label={`Actions sur ${nom}`}>{children(() => setOuvert(false))}</div>}
    </span>
  );
}
