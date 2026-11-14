/** Écran 14 : la fiche d'un plat, pour le créer ou le modifier (app Carte). Une seule page, on enregistre une fois. */
import { ALLERGENES, type Allergene, ecrireMontant, lireMontant } from "@feedy/core";
import { CircleX, Info, MessageSquareText, Plus, Trash2, TriangleAlert, X } from "lucide-react";
import { type FormEvent, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { api, type Categorie, ErreurApi, type Ingredient, messageDe, type Plat, type PlatSaisi } from "../api";
import { Bouton, Champ, enumerer, ErreurChamp, Fenetre, Ic, minuscule, useCharge, useDire } from "../outils";
import { useEtablissement } from "../session";
import { Echec, Tete, Vide } from "./Tete";

/** Les postes de la cuisine, comme dans la maquette. La clé est ce que l'API garde. */
const POSTES: [string, string][] = [["chaud", "Chaud"], ["froid", "Froid"], ["bar", "Bar"], ["patisserie", "Pâtisserie"]];

interface Saisie {
  nom: string; description: string; categorieId: string; poste: string;
  surPlace: string; emporter: string; livraison: string;
  enVente: boolean; epuise: boolean;
  ingredients: { id: string; indispensable: boolean }[];
}
type Erreurs = Partial<Record<"nom" | "surPlace" | "emporter" | "livraison", string>>;

/** « 1950 » devient « 19,50 », sans le signe de la monnaie : c'est ce que la personne tape. */
const pourSaisie = (centimes: number) => ecrireMontant(centimes, "").trim();
function lirePrix(texte: string, nom: string): { valeur: number | null; erreur?: string } {
  if (!texte.trim()) return { valeur: null };
  try {
    const v = lireMontant(texte);
    if (v < 0) throw new Error();
    return { valeur: v };
  } catch { return { valeur: null, erreur: `Écrivez le prix ${nom} en chiffres, par exemple 19,50.` }; }
}

const depuis = (p: Plat | undefined, nomPropose: string): Saisie => p ? {
  nom: p.nom, description: p.description, categorieId: p.categorieId ?? "", poste: p.poste ?? "",
  surPlace: pourSaisie(p.prix.surPlace),
  // l'API renvoie le prix sur place quand il n'y a pas de prix à part : un prix identique s'affiche donc vide
  emporter: p.prix.emporter === p.prix.surPlace ? "" : pourSaisie(p.prix.emporter),
  livraison: p.prix.livraison === p.prix.surPlace ? "" : pourSaisie(p.prix.livraison),
  enVente: p.etat !== "masque", epuise: p.etat === "epuise",
  ingredients: p.ingredients.map((i) => ({ id: i.id, indispensable: i.indispensable })),
} : { nom: nomPropose, description: "", categorieId: "", poste: "", surPlace: "", emporter: "", livraison: "", enVente: true, epuise: false, ingredients: [] };

export function PlatFiche() {
  const { platId } = useParams();
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(async () => {
    const [plats, categories, ingredients] = await Promise.all([
      api<Plat[]>("GET", `${base}/carte`), api<Categorie[]>("GET", `${base}/carte/categories`), api<Ingredient[]>("GET", `${base}/carte/ingredients`),
    ]);
    return { plats, categories, ingredients };
  }, [base, platId]);

  if (etat.phase === "erreur") return <><Tete titre="Carte" /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return (
    <>
      <Tete titre={platId ? "Fiche du plat" : "Nouveau plat"} sous={<><Link to="/carte">Carte</Link>, plats</>} />
      <div className="st-col st-bloc" role="status" aria-label="Chargement de la fiche">
        {[0, 1, 2, 3].map((n) => <span className="fd-skeleton" key={n} style={{ height: "var(--fd-input-h)" }} aria-hidden="true" />)}
      </div>
    </>
  );
  const plat = platId ? etat.donnees.plats.find((p) => p.id === platId) : undefined;
  if (platId && !plat) return (
    <>
      <Tete titre="Plat introuvable" sous={<><Link to="/carte">Carte</Link>, plats</>} />
      <Vide icone={CircleX} pastel={6} titre="Ce plat n’est plus sur la carte" actions={<Link className="fd-btn fd-btn--inline" to="/carte">Revenir à la carte</Link>}>
        Il a peut-être été mis à la Corbeille.
      </Vide>
    </>
  );
  return <Formulaire key={`${platId ?? "nouveau"}`} plat={plat} {...etat.donnees} recharger={recharger} />;
}

function Formulaire({ plat, plats, categories, ingredients, recharger }: { plat?: Plat; plats: Plat[]; categories: Categorie[]; ingredients: Ingredient[]; recharger: () => Promise<void> }) {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [params] = useSearchParams();
  const [s, setS] = useState<Saisie>(() => depuis(plat, params.get("nom") ?? ""));
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [fenetre, setFenetre] = useState<null | "categorie" | "ingredient" | "reactiver">(null);
  const regler = <K extends keyof Saisie>(cle: K, valeur: Saisie[K]) => {
    setS((x) => ({ ...x, [cle]: valeur }));
    // l'erreur d'un champ s'efface dès qu'on le corrige
    if (cle in erreurs) setErreurs(({ [cle as keyof Erreurs]: _corrigee, ...reste }) => reste);
  };
  const peutModifier = peut("carte.modifier"), peutEpuiser = peut("carte.epuiser");

  const parId = useMemo(() => new Map(ingredients.map((i) => [i.id, i])), [ingredients]);
  // Un ingrédient en rupture peut être remplacé (réactivation) : ce sont alors les allergènes du remplaçant qui comptent.
  const remplacant = (id: string) => { const nom = plat?.ingredients.find((i) => i.id === id)?.remplacePar; return nom ? ingredients.find((i) => i.nom === nom) : undefined; };
  const choisis = s.ingredients.flatMap((x) => { const ing = parId.get(x.id); return ing ? [{ ...x, ing, source: remplacant(x.id) ?? ing }] : []; })
    .sort((a, b) => a.ing.nom.localeCompare(b.ing.nom, "fr"));
  const restants = ingredients.filter((i) => !s.ingredients.some((x) => x.id === i.id));
  // Les allergènes sont calculés d'après les ingrédients choisis, avant même d'enregistrer.
  const allergenes = (Object.keys(ALLERGENES) as Allergene[]).filter((a) => choisis.some((c) => c.source.allergenes.includes(a)));
  const porteurs = choisis.filter((c) => c.source.allergenes.length).map((c) => minuscule(c.source.nom));

  const enregistrer = async (e?: FormEvent) => {
    e?.preventDefault();
    const err: Erreurs = {};
    if (!s.nom.trim()) err.nom = "Donnez un nom au plat.";
    const p1 = lirePrix(s.surPlace, "sur place"), p2 = lirePrix(s.emporter, "à emporter"), p3 = lirePrix(s.livraison, "en livraison");
    if (!s.surPlace.trim()) err.surPlace = "Indiquez le prix sur place, par exemple 19,50.";
    else if (p1.erreur) err.surPlace = p1.erreur;
    if (p2.erreur) err.emporter = p2.erreur;
    if (p3.erreur) err.livraison = p3.erreur;
    setErreurs(err);
    const manques = Object.keys(err).length;
    if (manques) {
      setRefus(err.surPlace && !s.surPlace.trim() && manques === 1 ? "Il manque le prix sur place. Le reste de votre saisie est gardé." : "Corrigez les champs signalés ci-dessous. Le reste de votre saisie est gardé.");
      document.getElementById(err.nom ? "nom" : err.surPlace ? "prix-sur-place" : err.emporter ? "prix-emporter" : "prix-livraison")?.focus();
      return;
    }
    setRefus(null);
    setOccupe(true);
    const corps: PlatSaisi = {
      nom: s.nom.trim(), description: s.description.trim(), categorieId: s.categorieId || null, poste: s.poste || null,
      prixSurPlace: p1.valeur!, prixEmporter: p2.valeur, prixLivraison: p3.valeur, enVente: s.enVente, ingredients: s.ingredients,
    };
    try {
      let id = plat?.id;
      if (id) await api("PATCH", `${base}/carte/plats/${id}`, corps);
      else id = (await api<{ id: string }>("POST", `${base}/carte/plats`, corps)).id;
      // « Épuisé aujourd'hui » a sa propre action dans l'API : on ne l'appelle que si l'interrupteur a bougé
      if (s.epuise !== (plat?.etat === "epuise")) await api("PUT", `${base}/carte/plats/${id}/epuise`, { epuise: s.epuise });
      // les prix reprennent leur écriture habituelle (« 19.5 » devient « 19,50 »)
      setS((x) => ({ ...x, surPlace: pourSaisie(p1.valeur!), emporter: p2.valeur === null ? "" : pourSaisie(p2.valeur), livraison: p3.valeur === null ? "" : pourSaisie(p3.valeur) }));
      dire("Le plat est enregistré. Il est à jour sur la carte de vos clients.");
      if (plat) await recharger(); else aller(`/carte/${id}`, { replace: true });
    } catch (e2) {
      const champ = e2 instanceof ErreurApi && e2.code === "nom-manquant" ? "nom" : e2 instanceof ErreurApi && (e2.code === "prix-manquant" || e2.code === "prix-invalide") ? "surPlace" : null;
      if (champ) setErreurs({ [champ]: messageDe(e2) });
      setRefus(messageDe(e2));
    } finally {
      setOccupe(false);
    }
  };

  const mettreALaCorbeille = async () => {
    if (!plat) return;
    setOccupe(true);
    try {
      await api("DELETE", `${base}/carte/plats/${plat.id}`);
      dire(`« ${plat.nom} » est dans la Corbeille.`, { action: { libelle: "Annuler", faire: () => { void api("POST", `${base}/carte/corbeille/${plat.id}/restaurer`).then(() => aller(`/carte/${plat.id}`)).catch((e) => dire(messageDe(e), { alerte: true })); } } });
      aller("/carte");
    } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };

  const retirerMessage = async () => {
    if (!plat) return;
    try {
      for (const i of plat.ingredients.filter((x) => x.enRupture)) await api("DELETE", `${base}/carte/plats/${plat.id}/reactivation/${i.id}`);
      await recharger();
      dire("Le message est retiré. Le plat est de nouveau indisponible.");
    } catch (e) { dire(messageDe(e), { alerte: true }); }
  };

  const manquants = plat?.ruptures ?? [];
  const autres = manquants.length ? plats.filter((p) => p.id !== plat?.id && p.ruptures.some((r) => manquants.some((m) => m.ingredientId === r.ingredientId))).map((p) => p.nom) : [];
  const epuisePossible = !plat || plat.etat === "en-vente" || plat.etat === "epuise";

  return (
    <>
    <form onSubmit={enregistrer} noValidate>
      <Tete titre={plat ? plat.nom : "Nouveau plat"} sous={<><Link to="/carte">Carte</Link>, plats</>}>
        <Link className="fd-btn fd-btn--small" to="/carte">Annuler</Link>
        <Bouton type="submit" classe="fd-btn--inline" occupe={occupe} disabled={!peutModifier}>Enregistrer</Bouton>
      </Tete>

      {refus && (
        <div className="fd-banner fd-banner--alert st-banner" role="alert">
          <Ic i={CircleX} />
          <div className="fd-banner-main"><b>Le plat n’est pas enregistré.</b><span>{refus}</span></div>
        </div>
      )}
      {plat?.etat === "desactive" && (
        <div className="fd-banner fd-banner--alert st-banner">
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main">
            <b>Ce plat est indisponible : {minuscule(enumerer(manquants.map((m) => m.nom)))} {manquants.length > 1 ? "sont" : "est"} en rupture.</b>
            <span>
              {autres.length === 1 && `Un autre plat est concerné : ${minuscule(autres[0]!)}. `}
              {autres.length > 1 && `${autres.length} autres plats sont concernés : ${autres.map(minuscule).join(", ")}. `}
              Toute l’équipe a été prévenue. Le plat reviendra dès que l’ingrédient sera de retour.
            </span>
          </div>
          {peutEpuiser && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("reactiver")}>Réactiver avec un message</button>}
        </div>
      )}
      {plat?.message && (
        <div className="fd-banner st-banner">
          <Ic i={MessageSquareText} />
          <div className="fd-banner-main">
            <b>Ce plat est en vente avec un message pour vos clients.</b>
            <span>« {plat.message} » Le message disparaîtra au retour de l’ingrédient.{plat.allergenesIncertains && " Aucun ingrédient de remplacement n’est indiqué : la carte prévient que les allergènes peuvent avoir changé."}</span>
          </div>
          {peutEpuiser && <button type="button" className="fd-btn fd-btn--small" onClick={() => void retirerMessage()}>Retirer le message</button>}
        </div>
      )}

      <div className="st-cols">
        <div className="st-col st-col--large">
          <div className="fd-form">
            <Champ id="nom" libelle="Nom du plat" classe="is-wide" valeur={s.nom} onChange={(v) => regler("nom", v)} erreur={erreurs.nom} autoComplete="off" />
            <div className="fd-field is-wide">
              <label htmlFor="description">Description</label>
              <textarea className="fd-input" id="description" value={s.description} onChange={(e) => regler("description", e.target.value)} />
            </div>
            <div className="fd-field">
              <label htmlFor="categorie">Catégorie</label>
              <select className="fd-input" id="categorie" value={s.categorieId} onChange={(e) => regler("categorieId", e.target.value)}>
                <option value="">Sans catégorie</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
              {peutModifier && <button type="button" className="st-lien st-debut" onClick={() => setFenetre("categorie")}>Créer une catégorie</button>}
            </div>
            <div className="fd-field">
              <label htmlFor="poste">Poste en cuisine</label>
              <select className="fd-input" id="poste" value={s.poste} onChange={(e) => regler("poste", e.target.value)}>
                <option value="">Aucun poste</option>
                {POSTES.map(([cle, nom]) => <option key={cle} value={cle}>{nom}</option>)}
                {s.poste && !POSTES.some(([cle]) => cle === s.poste) && <option value={s.poste}>{s.poste}</option>}
              </select>
            </div>
          </div>

          <div>
            <h2 className="fd-section-title st-bloc-titre">Prix</h2>
            <div className="fd-form st-prix">
              <Champ id="prix-sur-place" libelle="Sur place" valeur={s.surPlace} onChange={(v) => regler("surPlace", v)} erreur={erreurs.surPlace} inputMode="decimal" autoComplete="off" placeholder="Ex. 19,50" />
              <Champ id="prix-emporter" libelle="À emporter" valeur={s.emporter} onChange={(v) => regler("emporter", v)} erreur={erreurs.emporter} inputMode="decimal" autoComplete="off" placeholder="Comme sur place" />
              <Champ id="prix-livraison" libelle="En livraison" valeur={s.livraison} onChange={(v) => regler("livraison", v)} erreur={erreurs.livraison} inputMode="decimal" autoComplete="off" placeholder="Comme sur place" />
            </div>
            <p className="fd-caption st-note">Prix toutes taxes comprises, en euros. Un prix laissé vide reprend le prix sur place.</p>
          </div>

          <div>
            <div className="fd-section-header">
              <h2>Ingrédients</h2>
              {peutModifier && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("ingredient")}><Ic i={Plus} />Ajouter un ingrédient</button>}
            </div>
            {choisis.length === 0 ? (
              <p className="fd-caption st-note">Aucun ingrédient pour l’instant. Ajoutez ceux du plat : ses allergènes en dépendent, et une rupture le rendra indisponible d’elle-même.</p>
            ) : (
              <div role="list" aria-label="Ingrédients du plat">
                {choisis.map((c) => (
                  <div className="fd-row st-ingredient" role="listitem" key={c.id}>
                    <span className="fd-row-main">
                      <span className="fd-row-title">{c.ing.nom}{c.ing.enRupture && <span className="fd-tag fd-tag--alert"><Ic i={TriangleAlert} />En rupture</span>}{c.source !== c.ing && <span className="fd-tag">Remplacé par {minuscule(c.source.nom)}</span>}</span>
                    </span>
                    <span className="fd-pills" role="group" aria-label={`${c.ing.nom} : indispensable ou facultatif`}>
                      {([[true, "Indispensable"], [false, "Facultatif"]] as const).map(([valeur, mot]) => (
                        <button type="button" className="fd-pill st-cible" key={mot} aria-pressed={c.indispensable === valeur}
                          onClick={() => regler("ingredients", s.ingredients.map((x) => (x.id === c.id ? { ...x, indispensable: valeur } : x)))}>{mot}</button>
                      ))}
                    </span>
                    <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer ${c.ing.nom} du plat`} data-tip="Retirer"
                      onClick={() => regler("ingredients", s.ingredients.filter((x) => x.id !== c.id))}><Ic i={X} /></button>
                  </div>
                ))}
              </div>
            )}
            <p className="fd-caption st-note">Quand un ingrédient indispensable est en rupture, le plat devient indisponible, puis revient tout seul. Un ingrédient facultatif ne bloque pas le plat.</p>
          </div>

          <div>
            <h2 className="fd-section-title st-bloc-titre">Allergènes</h2>
            <div className="st-line st-line--serre">
              {choisis.length === 0 ? <span className="fd-tag fd-tag--alert"><Ic i={TriangleAlert} />Allergènes à remplir</span>
                : allergenes.length === 0 ? <span className="fd-tag">Aucun allergène déclaré</span>
                : allergenes.map((a) => <span className="fd-tag" key={a}>{ALLERGENES[a]}</span>)}
            </div>
            <p className="fd-caption st-note">
              {choisis.length === 0 ? "Les allergènes se calculent d’après les ingrédients. Ajoutez ceux du plat pour les afficher sur la carte."
                : porteurs.length ? `Calculés d’après les ingrédients : ${porteurs.join(", ")}. Pour les changer, modifiez l’ingrédient.`
                : "Calculés d’après les ingrédients. Pour les changer, modifiez l’ingrédient."}
              {" "}<Link to="/ingredients">Ouvrir les ingrédients</Link>
            </p>
          </div>
        </div>

        <div className="st-col">
          <div className="fd-card">
            <label className="fd-setting">
              <span className="st-setting-texte"><b>En vente</b><span className="fd-caption">{s.enVente ? "Le plat est sur la carte." : "Le plat est masqué de la carte."}</span></span>
              <input className="fd-switch" type="checkbox" role="switch" checked={s.enVente} onChange={(e) => regler("enVente", e.target.checked)} />
            </label>
            <label className="fd-setting">
              <span className="st-setting-texte"><b>Épuisé aujourd’hui</b><span className="fd-caption">{epuisePossible ? "Le plat reviendra demain, tout seul." : "À régler quand le plat est en vente."}</span></span>
              <input className="fd-switch" type="checkbox" role="switch" checked={s.epuise} disabled={!epuisePossible || !peutEpuiser} onChange={(e) => regler("epuise", e.target.checked)} />
            </label>
          </div>
          {plat && peutModifier && (
            <div className="fd-banner">
              <Ic i={Info} />
              <div className="fd-banner-main st-col">
                <span>Ce plat n’est plus à votre carte ? Mettez-le à la Corbeille : vous pourrez l’en ressortir.</span>
                <button type="button" className="fd-btn fd-btn--small st-danger st-debut" disabled={occupe} onClick={() => void mettreALaCorbeille()}><Ic i={Trash2} />Mettre à la Corbeille</button>
              </div>
            </div>
          )}
        </div>
      </div>

    </form>

      {/* Les fenêtres sont hors du formulaire de la fiche : chacune a le sien. */}
      {fenetre === "categorie" && (
        <FenetreNom titre="Créer une catégorie" libelle="Nom de la catégorie" exemple="Ex. Entrées" bouton="Créer la catégorie" onFermer={() => setFenetre(null)}
          creer={async (nom) => {
            const { id } = await api<{ id: string }>("POST", `${base}/carte/categories`, { nom });
            await recharger();
            regler("categorieId", id);
          }} />
      )}
      {fenetre === "ingredient" && (
        <FenetreIngredient restants={restants} onFermer={() => setFenetre(null)}
          ajouter={(id) => regler("ingredients", [...s.ingredients, { id, indispensable: true }])}
          creer={async (nom) => {
            const { id } = await api<{ id: string }>("POST", `${base}/carte/ingredients`, { nom });
            await recharger();
            setS((x) => ({ ...x, ingredients: [...x.ingredients, { id, indispensable: true }] }));
          }} />
      )}
      {fenetre === "reactiver" && plat && (
        <FenetreReactiver plat={plat} ingredients={ingredients} onFermer={() => setFenetre(null)}
          fait={async (vu) => {
            await recharger();
            dire(vu.etat === "desactive" ? "Le message est enregistré. Le plat reste indisponible : un autre ingrédient manque encore." : "Le plat est de nouveau en vente. Votre message s’affiche sur la carte de vos clients.");
          }} />
      )}
    </>
  );
}

/** Une fenêtre qui demande un nom (une catégorie). Le refus de l'API s'affiche sous le champ. */
function FenetreNom({ titre, libelle, exemple, bouton, creer, onFermer }: { titre: string; libelle: string; exemple: string; bouton: string; creer: (nom: string) => Promise<void>; onFermer: () => void }) {
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!nom.trim()) { setErreur("Indiquez un nom."); return; }
    setOccupe(true);
    try { await creer(nom.trim()); onFermer(); } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={titre} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{bouton}</Bouton></>}>
      <Champ id="fenetre-nom" libelle={libelle} valeur={nom} onChange={setNom} erreur={erreur} placeholder={exemple} autoComplete="off" autoFocus />
    </Fenetre>
  );
}

/** Ajouter un ingrédient au plat : en choisir un qui existe, ou en créer un nouveau par son nom. */
function FenetreIngredient({ restants, ajouter, creer, onFermer }: { restants: Ingredient[]; ajouter: (id: string) => void; creer: (nom: string) => Promise<void>; onFermer: () => void }) {
  const [choix, setChoix] = useState(restants[0]?.id ?? "nouveau");
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (choix !== "nouveau") { ajouter(choix); onFermer(); return; }
    if (!nom.trim()) { setErreur("Indiquez le nom de l’ingrédient."); return; }
    setOccupe(true);
    try { await creer(nom.trim()); onFermer(); } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter un ingrédient" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter au plat</Bouton></>}>
      <div className="fd-field">
        <label htmlFor="ing-choix">Ingrédient</label>
        <select className="fd-input" id="ing-choix" value={choix} onChange={(e) => setChoix(e.target.value)} autoFocus>
          {restants.map((i) => <option key={i.id} value={i.id}>{i.nom}{i.enRupture ? " (en rupture)" : ""}</option>)}
          <option value="nouveau">Créer un ingrédient</option>
        </select>
      </div>
      {choix === "nouveau" && (
        <Champ id="ing-nom" libelle="Nom du nouvel ingrédient" valeur={nom} onChange={setNom} erreur={erreur} placeholder="Ex. Parmesan" autoComplete="off"
          aide="Vous indiquerez ses allergènes dans l’écran Ingrédients." />
      )}
    </Fenetre>
  );
}

/** « Réactiver avec un message » : le plat revient en vente malgré la rupture, avec un mot pour les clients. */
function FenetreReactiver({ plat, ingredients, fait, onFermer }: { plat: Plat; ingredients: Ingredient[]; fait: (vu: Plat) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [manquant, setManquant] = useState(plat.ruptures[0]?.ingredientId ?? "");
  const [remplacant, setRemplacant] = useState("");
  const [message, setMessage] = useState("");
  const [erreurs, setErreurs] = useState<{ message?: string; remplacant?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const nomManquant = plat.ruptures.find((r) => r.ingredientId === manquant)?.nom ?? "";
  const possibles = ingredients.filter((i) => !i.enRupture && i.id !== manquant);
  const valider = async () => {
    const texte = message.trim();
    if (!texte) { setErreurs({ message: "Écrivez le message que vos clients liront." }); return; }
    if (texte.length > 200) { setErreurs({ message: "Le message est trop long. Gardez-le sous 200 caractères." }); return; }
    setOccupe(true);
    try {
      const vu = await api<Plat>("PUT", `${base}/carte/plats/${plat.id}/reactivation`, { ingredientId: manquant, message: texte, remplacantId: remplacant || null });
      await fait(vu);
      onFermer();
    } catch (e) {
      const code = e instanceof ErreurApi ? e.code : "";
      setErreurs(code.startsWith("message") ? { message: messageDe(e) } : code.startsWith("remplacant") ? { remplacant: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };
  return (
    <Fenetre titre={`Réactiver « ${plat.nom} »`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Réactiver le plat</Bouton></>}>
      <p>{nomManquant} est en rupture. Dites à vos clients ce qui change : le message s’affiche sur la carte jusqu’au retour de l’ingrédient.</p>
      {plat.ruptures.length > 1 && (
        <div className="fd-field">
          <label htmlFor="re-manquant">Ingrédient qui manque</label>
          <select className="fd-input" id="re-manquant" value={manquant} onChange={(e) => { setManquant(e.target.value); if (e.target.value === remplacant) setRemplacant(""); }}>
            {plat.ruptures.map((r) => <option key={r.ingredientId} value={r.ingredientId}>{r.nom}</option>)}
          </select>
          <small>Plusieurs ingrédients manquent : le plat reviendra en vente quand chacun aura son message.</small>
        </div>
      )}
      <div className="fd-field">
        <label htmlFor="re-remplacant">Remplacé par</label>
        <select className="fd-input" id="re-remplacant" value={remplacant} onChange={(e) => setRemplacant(e.target.value)} aria-invalid={erreurs.remplacant ? true : undefined} aria-describedby="re-remplacant-a">
          <option value="">Aucun ingrédient</option>
          {possibles.map((i) => <option key={i.id} value={i.id}>{i.nom}</option>)}
        </select>
        <ErreurChamp id="re-remplacant-e">{erreurs.remplacant}</ErreurChamp>
        <small id="re-remplacant-a">{remplacant ? "Les allergènes du plat sont recalculés avec cet ingrédient." : "Sans ingrédient de remplacement, la carte prévient que les allergènes peuvent avoir changé."}</small>
      </div>
      <div className="fd-field">
        <label htmlFor="re-message">Message pour vos clients</label>
        <textarea className="fd-input" id="re-message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={200} aria-invalid={erreurs.message ? true : undefined} aria-describedby="re-message-e"
          placeholder="Ex. Le cheddar est remplacé par de l’emmental aujourd’hui." />
        <ErreurChamp id="re-message-e">{erreurs.message}</ErreurChamp>
      </div>
      {erreurs.general && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreurs.general}</span>}
    </Fenetre>
  );
}
