/** Écran 14 : la fiche d'un plat, pour le créer ou le modifier (app Carte). Une seule page, on enregistre une fois. */
import { ALLERGENES, type Allergene, ecrireMontant, lireMontant } from "@feedy/core";
import { Check, CircleX, Info, MessageSquareText, Plus, Trash2, TriangleAlert, Upload, Utensils, X } from "lucide-react";
import { type FormEvent, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { adressePhoto, api, type Categorie, deposerPhoto, ErreurApi, type GroupeSaisi, type Ingredient, messageDe, type Plat, type PlatSaisi } from "../api";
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
  photo: string;
  groupes: GroupeSaisi[];
  /** Quand le plat est proposé. « toujours » : sans limite ; sinon certains jours, entre deux heures. */
  toujours: boolean; jours: number[]; de: string; a: string;
}
type Erreurs = Partial<Record<"nom" | "surPlace" | "emporter" | "livraison" | "horaire", string>>;
const JOURS: [number, string, string][] = [[1, "Lun", "Lundi"], [2, "Mar", "Mardi"], [3, "Mer", "Mercredi"], [4, "Jeu", "Jeudi"], [5, "Ven", "Vendredi"], [6, "Sam", "Samedi"], [7, "Dim", "Dimanche"]];
const LANGUES: [string, string][] = [["en", "English"], ["nl", "Nederlands"]];

/** « Un choix, obligatoire », « Facultatif », « Jusqu’à 2 choix, facultatif ». */
const regleGroupe = (g: { choixMin: number; choixMax: number }) => g.choixMin > 0
  ? (g.choixMax <= 1 ? "Un choix, obligatoire" : g.choixMin === g.choixMax ? `${g.choixMax} choix, obligatoires` : `De ${g.choixMin} à ${g.choixMax} choix, obligatoire`)
  : (g.choixMax <= 1 ? "Facultatif" : `Jusqu’à ${g.choixMax} choix, facultatif`);
const optionsEcrites = (g: GroupeSaisi) => g.options.map((o, n) => `${n === 0 ? o.nom : minuscule(o.nom)}${o.supplement ? ` (+ ${ecrireMontant(o.supplement)})` : ""}`).join(", ");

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
  // les prix à emporter et en livraison tels qu'ils ont été saisis : vides s'ils reprennent le prix sur place
  emporter: p.prixSaisis.emporter === null ? "" : pourSaisie(p.prixSaisis.emporter),
  livraison: p.prixSaisis.livraison === null ? "" : pourSaisie(p.prixSaisis.livraison),
  enVente: p.enVente, epuise: p.epuise,
  ingredients: p.ingredients.map((i) => ({ id: i.id, indispensable: i.indispensable })),
  photo: p.photo ?? "",
  groupes: p.groupes.map((g) => ({ nom: g.nom, choixMin: g.choixMin, choixMax: g.choixMax, options: g.options.map((o) => ({ nom: o.nom, supplement: o.supplement, ingredientId: o.ingredientId })) })),
  toujours: !p.disponibilite, jours: p.disponibilite?.jours ?? [], de: p.disponibilite?.de ?? "", a: p.disponibilite?.a ?? "",
} : { nom: nomPropose, description: "", categorieId: "", poste: "", surPlace: "", emporter: "", livraison: "", enVente: true, epuise: false, ingredients: [], photo: "", groupes: [], toujours: true, jours: [], de: "", a: "" };

export function PlatFiche() {
  const { platId } = useParams();
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(async () => {
    // un plat introuvable (404) n'est pas une panne : la page le dit et renvoie à la carte
    const lePlat = platId ? api<Plat>("GET", `${base}/carte/plats/${platId}`).catch((e) => { if (e instanceof ErreurApi && e.statut === 404) return null; throw e; }) : Promise.resolve(undefined);
    const [plat, categories, ingredients] = await Promise.all([lePlat, api<Categorie[]>("GET", `${base}/carte/categories`), api<Ingredient[]>("GET", `${base}/carte/ingredients`)]);
    return { plat, categories, ingredients };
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
  const plat = etat.donnees.plat ?? undefined;
  if (platId && !plat) return (
    <>
      <Tete titre="Plat introuvable" sous={<><Link to="/carte">Carte</Link>, plats</>} />
      <Vide icone={CircleX} pastel={6} titre="Ce plat n’est plus sur la carte" actions={<Link className="fd-btn fd-btn--inline" to="/carte">Revenir à la carte</Link>}>
        Il a peut-être été mis à la Corbeille. <Link to="/carte/corbeille">Ouvrir la Corbeille</Link>
      </Vide>
    </>
  );
  return <Formulaire key={`${platId ?? "nouveau"}`} plat={plat} categories={etat.donnees.categories} ingredients={etat.donnees.ingredients} recharger={recharger} />;
}

function Formulaire({ plat, categories, ingredients, recharger }: { plat?: Plat; categories: Categorie[]; ingredients: Ingredient[]; recharger: () => Promise<void> }) {
  const { etablissement, base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [params] = useSearchParams();
  const [s, setS] = useState<Saisie>(() => depuis(plat, params.get("nom") ?? ""));
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [fenetre, setFenetre] = useState<null | "categorie" | "ingredient" | "reactiver" | "traduire" | { groupe: number | null }>(null);
  const [photo, setPhoto] = useState<{ occupe: boolean; erreur?: string }>({ occupe: false });
  const choixPhoto = useRef<HTMLInputElement>(null);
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
    if (!s.toujours && s.de && s.a && s.de >= s.a) err.horaire = "L’heure de fin doit venir après l’heure de début.";
    setErreurs(err);
    const manques = Object.keys(err).length;
    if (manques) {
      setRefus(err.surPlace && !s.surPlace.trim() && manques === 1 ? "Il manque le prix sur place. Le reste de votre saisie est gardé." : "Corrigez les champs signalés ci-dessous. Le reste de votre saisie est gardé.");
      document.getElementById(err.nom ? "nom" : err.surPlace ? "prix-sur-place" : err.emporter ? "prix-emporter" : err.livraison ? "prix-livraison" : "dispo-de")?.focus();
      return;
    }
    setRefus(null);
    setOccupe(true);
    const corps: PlatSaisi = {
      nom: s.nom.trim(), description: s.description.trim(), categorieId: s.categorieId || null, poste: s.poste || null,
      prixSurPlace: p1.valeur!, prixEmporter: p2.valeur, prixLivraison: p3.valeur, enVente: s.enVente, ingredients: s.ingredients,
      photo: s.photo || null,
      disponibilite: s.toujours || (!s.jours.length && !s.de && !s.a) ? null : { ...(s.jours.length && { jours: [...s.jours].sort() }), ...(s.de && { de: s.de }), ...(s.a && { a: s.a }) },
      groupes: s.groupes,
    };
    try {
      let id = plat?.id;
      if (id) await api("PATCH", `${base}/carte/plats/${id}`, corps);
      else id = (await api<{ id: string }>("POST", `${base}/carte/plats`, corps)).id;
      // « Épuisé aujourd'hui » a sa propre action dans l'API : on ne l'appelle que si l'interrupteur a bougé
      if (s.epuise !== (plat?.epuise ?? false)) await api("PUT", `${base}/carte/plats/${id}/epuise`, { epuise: s.epuise });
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
      for (const r of plat.reactivations) await api("DELETE", `${base}/carte/plats/${plat.id}/reactivation/${r.ingredientId}`);
      await recharger();
      dire("Le message est retiré. Le plat est de nouveau indisponible.");
    } catch (e) { dire(messageDe(e), { alerte: true }); }
  };

  const manquants = plat?.ruptures ?? [];
  // les autres plats qui contiennent un des ingrédients manquants (chaque ingrédient connaît ses plats)
  const autres = [...new Set(manquants.flatMap((m) => parId.get(m.ingredientId)?.plats ?? []))].filter((nom) => nom !== plat?.nom);

  const reglerGroupes = (groupes: GroupeSaisi[]) => regler("groupes", groupes);
  const deposer = async (fichier: File | undefined) => {
    if (!fichier) return;
    if (fichier.size > 5 * 1024 * 1024) { setPhoto({ occupe: false, erreur: "Cette photo dépasse 5 Mo. Choisissez-en une plus légère." }); return; }
    setPhoto({ occupe: true });
    try { const { adresse } = await deposerPhoto(etablissement.id, fichier); regler("photo", adresse); setPhoto({ occupe: false }); }
    catch (e) { setPhoto({ occupe: false, erreur: messageDe(e) }); }
  };
  const traduites = LANGUES.filter(([cle]) => plat?.traductions[cle]?.nom);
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
              <h2>Choix proposés au client</h2>
              {peutModifier && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ groupe: null })}><Ic i={Plus} />Ajouter un groupe</button>}
            </div>
            {s.groupes.length === 0 ? (
              <p className="fd-caption st-note">Aucun choix pour l’instant. Un groupe propose par exemple l’accompagnement, la cuisson ou des suppléments.</p>
            ) : (
              <div role="list" aria-label="Choix proposés au client">
                {s.groupes.map((g, n) => (
                  <div className="fd-row st-ing" role="listitem" key={n}>
                    <span className="fd-row-main"><span className="fd-row-title st-titre-souple">{g.nom} <span className="fd-tag">{regleGroupe(g)}</span></span><span className="fd-row-sub st-sub-souple">{optionsEcrites(g)}</span></span>
                    {peutModifier && <button type="button" className="fd-btn fd-btn--small" aria-label={`Modifier le groupe ${g.nom}`} onClick={() => setFenetre({ groupe: n })}>Modifier</button>}
                  </div>
                ))}
              </div>
            )}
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

        <div className="st-col st-col--large">
          <div>
            <div className="fd-label st-bloc-titre">Photo</div>
            {s.photo ? <img className="st-photo" src={adressePhoto(s.photo)} alt={s.nom ? `Photo : ${s.nom}` : "Photo du plat"} />
              : <div className="st-photo st-photo--vide" aria-hidden="true"><Ic i={Utensils} /></div>}
            {peutModifier && (
              <div className="st-line st-bloc">
                <input ref={choixPhoto} className="fd-sr" type="file" accept="image/jpeg,image/png,image/webp" tabIndex={-1} aria-hidden="true" onChange={(e) => { void deposer(e.target.files?.[0]); e.target.value = ""; }} />
                <Bouton classe="fd-btn--small" occupe={photo.occupe} onClick={() => choixPhoto.current?.click()}><Ic i={Upload} />{s.photo ? "Changer la photo" : "Ajouter une photo"}</Bouton>
                {s.photo && <button type="button" className="fd-btn fd-btn--small" onClick={() => { regler("photo", ""); setPhoto({ occupe: false }); }}>Retirer</button>}
              </div>
            )}
            {photo.erreur && <span className="fd-error st-note" role="alert"><Ic i={TriangleAlert} />{photo.erreur}</span>}
            <p className="fd-caption st-note">JPEG, PNG ou WebP, 5 Mo au plus. {s.photo !== (plat?.photo ?? "") ? "Le changement vaudra quand vous aurez enregistré le plat." : s.photo ? "" : "Sans photo, la carte montre le plat sans image."}</p>
          </div>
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
          <fieldset className="st-groupe st-col">
            <legend className="fd-label st-bloc-titre">Quand le plat est proposé</legend>
            <div className="fd-pills" role="group" aria-label="Quand le plat est proposé">
              <button type="button" className="fd-pill st-cible" aria-pressed={s.toujours} onClick={() => regler("toujours", true)}>Toujours</button>
              <button type="button" className="fd-pill st-cible" aria-pressed={!s.toujours} onClick={() => regler("toujours", false)}>À certains moments</button>
            </div>
            {!s.toujours && (
              <>
                <div className="fd-pills st-jours" role="group" aria-label="Jours où le plat est proposé">
                  {JOURS.map(([n, court, long]) => (
                    <button type="button" className="fd-pill st-cible" key={n} aria-pressed={s.jours.includes(n)} aria-label={long}
                      onClick={() => setS((x) => ({ ...x, jours: x.jours.includes(n) ? x.jours.filter((j) => j !== n) : [...x.jours, n] }))}>{court}</button>
                  ))}
                </div>
                <div className="fd-form st-heures">
                  <div className="fd-field"><label htmlFor="dispo-de">À partir de</label><input className="fd-input fd-num" id="dispo-de" type="time" value={s.de} onChange={(e) => { regler("de", e.target.value); setErreurs(({ horaire: _h, ...r }) => r); }} aria-invalid={erreurs.horaire ? true : undefined} aria-describedby="dispo-e" /></div>
                  <div className="fd-field"><label htmlFor="dispo-a">Jusqu’à</label><input className="fd-input fd-num" id="dispo-a" type="time" value={s.a} onChange={(e) => { regler("a", e.target.value); setErreurs(({ horaire: _h, ...r }) => r); }} aria-invalid={erreurs.horaire ? true : undefined} aria-describedby="dispo-e" /></div>
                </div>
                <ErreurChamp id="dispo-e">{erreurs.horaire}</ErreurChamp>
                <p className="fd-caption st-note">Sans jour choisi, le plat est proposé tous les jours. Sans heure, toute la journée. En dehors, il est « Hors horaire » et vos clients ne le voient pas.</p>
              </>
            )}
          </fieldset>
          <div>
            <div className="fd-label st-bloc-titre">Traductions</div>
            <div className="st-line st-line--serre">
              <span className="fd-tag fd-tag--positive"><Ic i={Check} />Français</span>
              {LANGUES.map(([cle, nom]) => plat?.traductions[cle]?.nom
                ? <span className="fd-tag fd-tag--positive" key={cle}><Ic i={Check} />{nom}</span>
                : <span className="fd-tag fd-tag--warning" key={cle}><Ic i={TriangleAlert} />{nom} : à faire</span>)}
            </div>
            {plat ? peutModifier && <button type="button" className="fd-btn fd-btn--small st-bloc" onClick={() => setFenetre("traduire")}>{traduites.length ? "Modifier les traductions" : "Traduire le plat"}</button>
              : <p className="fd-caption st-note">Enregistrez d’abord le plat : vous pourrez ensuite le traduire.</p>}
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
      {typeof fenetre === "object" && fenetre !== null && (
        <FenetreGroupe groupe={fenetre.groupe === null ? null : s.groupes[fenetre.groupe]!} ingredients={ingredients} onFermer={() => setFenetre(null)}
          valider={(g) => reglerGroupes(fenetre.groupe === null ? [...s.groupes, g] : s.groupes.map((x, n) => (n === fenetre.groupe ? g : x)))}
          supprimer={fenetre.groupe === null ? undefined : () => reglerGroupes(s.groupes.filter((_, n) => n !== fenetre.groupe))} />
      )}
      {fenetre === "traduire" && plat && (
        <FenetreTraduire plat={plat} onFermer={() => setFenetre(null)} fait={async (texte) => { await recharger(); dire(texte); }} />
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

interface OptionSaisie { nom: string; supplement: string; ingredientId: string }
/** Un groupe de choix : son nom, s'il est obligatoire, combien de choix il permet, et ses options. Il n'est enregistré qu'avec le plat. */
function FenetreGroupe({ groupe, ingredients, valider, supprimer, onFermer }: { groupe: GroupeSaisi | null; ingredients: Ingredient[]; valider: (g: GroupeSaisi) => void; supprimer?: () => void; onFermer: () => void }) {
  const [nom, setNom] = useState(groupe?.nom ?? "");
  const [obligatoire, setObligatoire] = useState((groupe?.choixMin ?? 0) > 0);
  const [max, setMax] = useState(String(groupe?.choixMax ?? 1));
  const [options, setOptions] = useState<OptionSaisie[]>(() => groupe?.options.map((o) => ({ nom: o.nom, supplement: o.supplement ? pourSaisie(o.supplement) : "", ingredientId: o.ingredientId ?? "" })) ?? [{ nom: "", supplement: "", ingredientId: "" }, { nom: "", supplement: "", ingredientId: "" }]);
  const [erreurs, setErreurs] = useState<{ nom?: string; max?: string; options?: string }>({});
  const regler = (n: number, champ: Partial<OptionSaisie>) => { setOptions((os) => os.map((o, i) => (i === n ? { ...o, ...champ } : o))); setErreurs({}); };
  const accepter = () => {
    const err: typeof erreurs = {};
    const remplies = options.filter((o) => o.nom.trim());
    const nMax = Number(max.trim());
    if (!nom.trim()) err.nom = "Donnez un nom au groupe, par exemple « Accompagnement ».";
    if (!/^\d+$/.test(max.trim()) || nMax < 1) err.max = "Indiquez combien de choix le client peut faire : 1 ou plus.";
    else if (nMax > remplies.length && remplies.length > 0) err.max = `Ce groupe n’a que ${remplies.length} option${remplies.length > 1 ? "s" : ""} : le client ne peut pas en choisir ${nMax}.`;
    const supplements = remplies.map((o) => lirePrix(o.supplement, "du supplément"));
    if (!remplies.length) err.options = "Ajoutez au moins une option, avec son nom.";
    else if (supplements.some((x) => x.erreur)) err.options = "Écrivez chaque supplément en chiffres, par exemple 2,00. Laissez vide s’il n’y en a pas.";
    setErreurs(err);
    if (Object.keys(err).length) { document.getElementById(err.nom ? "gr-nom" : err.max ? "gr-max" : "gr-option-0")?.focus(); return; }
    // un groupe obligatoire garde le nombre de choix exigés qu'il avait, sans dépasser le nombre permis
    const min = obligatoire ? Math.min(Math.max(1, groupe?.choixMin ?? 1), nMax) : 0;
    valider({ nom: nom.trim(), choixMin: min, choixMax: nMax, options: remplies.map((o, n) => ({ nom: o.nom.trim(), supplement: supplements[n]!.valeur ?? 0, ingredientId: o.ingredientId || null })) });
    onFermer();
  };
  return (
    <Fenetre titre={groupe ? `Modifier « ${groupe.nom} »` : "Ajouter un groupe de choix"} onFermer={onFermer} onValider={accepter}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit">{groupe ? "Garder ces choix" : "Ajouter le groupe"}</Bouton></>}>
      <Champ id="gr-nom" libelle="Nom du groupe" valeur={nom} onChange={(v) => { setNom(v); setErreurs({}); }} erreur={erreurs.nom} placeholder="Ex. Accompagnement" autoComplete="off" autoFocus={!groupe} />
      <div>
        <div className="fd-label st-bloc-titre" id="gr-regle">Le client doit-il choisir ?</div>
        <div className="fd-pills" role="group" aria-labelledby="gr-regle">
          <button type="button" className="fd-pill st-cible" aria-pressed={obligatoire} onClick={() => setObligatoire(true)}>Obligatoire</button>
          <button type="button" className="fd-pill st-cible" aria-pressed={!obligatoire} onClick={() => setObligatoire(false)}>Facultatif</button>
        </div>
      </div>
      <Champ id="gr-max" libelle="Nombre de choix possibles" valeur={max} onChange={(v) => { setMax(v); setErreurs({}); }} erreur={erreurs.max} inputMode="numeric" autoComplete="off" aide="1 : le client choisit une seule option. 2 ou plus : il peut en cocher plusieurs." />
      <fieldset className="st-groupe st-col">
        <legend className="fd-label st-bloc-titre">Options</legend>
        {options.map((o, n) => (
          <div className="st-option" key={n}>
            <div className="fd-field"><label htmlFor={`gr-option-${n}`}>Option {n + 1}</label><input className="fd-input" id={`gr-option-${n}`} value={o.nom} onChange={(e) => regler(n, { nom: e.target.value })} placeholder="Ex. Frites maison" autoComplete="off" /></div>
            <div className="fd-field"><label htmlFor={`gr-sup-${n}`}>Supplément</label><input className="fd-input fd-num" id={`gr-sup-${n}`} value={o.supplement} onChange={(e) => regler(n, { supplement: e.target.value })} inputMode="decimal" placeholder="Aucun" autoComplete="off" /></div>
            <div className="fd-field st-option-large"><label htmlFor={`gr-ing-${n}`}>Ingrédient lié</label>
              <select className="fd-input" id={`gr-ing-${n}`} value={o.ingredientId} onChange={(e) => regler(n, { ingredientId: e.target.value })}>
                <option value="">Aucun ingrédient</option>
                {ingredients.map((i) => <option key={i.id} value={i.id}>{i.nom}</option>)}
              </select>
            </div>
            {options.length > 1 && <button type="button" className="fd-btn fd-btn--small st-debut" onClick={() => setOptions((os) => os.filter((_, i) => i !== n))} aria-label={`Retirer l’option ${n + 1}${o.nom ? ` : ${o.nom}` : ""}`}><Ic i={X} />Retirer cette option</button>}
          </div>
        ))}
        <ErreurChamp id="gr-options-e">{erreurs.options}</ErreurChamp>
        <button type="button" className="fd-btn fd-btn--small st-debut" onClick={() => setOptions((os) => [...os, { nom: "", supplement: "", ingredientId: "" }])}><Ic i={Plus} />Ajouter une option</button>
        <p className="fd-caption st-note">Une option liée à un ingrédient porte ses allergènes, et se retire d’elle-même quand il est en rupture.</p>
      </fieldset>
      {supprimer && <button type="button" className="fd-btn fd-btn--small st-danger st-debut" onClick={() => { supprimer(); onFermer(); }}><Ic i={Trash2} />Supprimer ce groupe</button>}
    </Fenetre>
  );
}

/** Traduire le nom et la description du plat. Un nom vide retire la traduction. */
function FenetreTraduire({ plat, fait, onFermer }: { plat: Plat; fait: (texte: string) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [langue, setLangue] = useState(LANGUES.find(([cle]) => !plat.traductions[cle]?.nom)?.[0] ?? LANGUES[0]![0]);
  const [textes, setTextes] = useState<Record<string, { nom: string; description: string }>>(() => Object.fromEntries(LANGUES.map(([cle]) => [cle, { nom: plat.traductions[cle]?.nom ?? "", description: plat.traductions[cle]?.description ?? "" }])));
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const t = textes[langue]!;
  const regler = (champ: Partial<typeof t>) => setTextes((x) => ({ ...x, [langue]: { ...t, ...champ } }));
  const valider = async () => {
    setOccupe(true); setErreur(null);
    try {
      // seules les langues modifiées sont envoyées
      const changees = LANGUES.filter(([cle]) => textes[cle]!.nom.trim() !== (plat.traductions[cle]?.nom ?? "") || textes[cle]!.description.trim() !== (plat.traductions[cle]?.description ?? ""));
      for (const [cle] of changees) await api("PUT", `${base}/carte/traductions/plat/${plat.id}/${cle}`, { nom: textes[cle]!.nom.trim(), description: textes[cle]!.description.trim() });
      await fait(changees.length ? "Les traductions sont enregistrées. Vos clients les voient dans leur langue." : "Aucune traduction n’a changé.");
      onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Traduire « ${plat.nom} »`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer les traductions</Bouton></>}>
      <div className="fd-pills" role="group" aria-label="Langue">
        {LANGUES.map(([cle, nom]) => <button type="button" className="fd-pill st-cible" key={cle} aria-pressed={langue === cle} onClick={() => setLangue(cle)}>{nom}</button>)}
      </div>
      <Champ id="tr-nom" libelle="Nom du plat" valeur={t.nom} onChange={(v) => regler({ nom: v })} placeholder={plat.nom} autoComplete="off" lang={langue} aide="Laissez le nom vide pour retirer cette traduction." />
      <div className="fd-field">
        <label htmlFor="tr-description">Description</label>
        <textarea className="fd-input" id="tr-description" value={t.description} onChange={(e) => regler({ description: e.target.value })} placeholder={plat.description} lang={langue} />
      </div>
      {erreur && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreur}</span>}
    </Fenetre>
  );
}
