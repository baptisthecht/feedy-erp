/** Les ingrédients (app Carte) : ce sont eux qui portent les allergènes, et c'est ici qu'on déclare une rupture. */
import { ALLERGENES, type Allergene } from "@feedy/core";
import { Carrot, PackageCheck, PackageX, Pencil, Plus, Search, Trash2, TriangleAlert, X } from "lucide-react";
import { useMemo, useState } from "react";
import { api, type Ingredient, messageDe, type Rupture } from "../api";
import { Bouton, Champ, Fenetre, Ic, simple, useCharge, useDire } from "../outils";
import { useEtablissement } from "../session";
import { MenuActions } from "./CarteListe";
import { Confirmer, FenetreNom } from "./reglages/commun";
import { Echec, Tete, Vide } from "./Tete";

const LISTE = Object.keys(ALLERGENES) as Allergene[];
const nomsAllergenes = (cles: string[]) => LISTE.filter((a) => cles.includes(a)).map((a) => ALLERGENES[a]);

export function Ingredients() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<Ingredient[]>("GET", `${base}/carte/ingredients`), [base]);
  const [recherche, setRecherche] = useState("");
  const [fenetre, setFenetre] = useState<null | "nouveau" | Ingredient>(null);
  const [autre, setAutre] = useState<null | { sorte: "renommer" | "supprimer"; ingredient: Ingredient }>(null);
  const [annonce, setAnnonce] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const peutModifier = peut("carte.modifier"), peutEpuiser = peut("carte.epuiser");

  const ingredients = etat.phase === "pret" ? etat.donnees : [];
  const filtres = useMemo(() => { const q = simple(recherche.trim()); return q ? ingredients.filter((i) => simple(i.nom).includes(q)) : ingredients; }, [ingredients, recherche]);

  const basculer = async (i: Ingredient) => {
    setEnCours(i.id);
    try {
      if (i.enRupture) {
        // la phrase vient de l'API, comme pour la rupture
        const { message } = await api<{ remis: string[]; message: string }>("DELETE", `${base}/carte/ingredients/${i.id}/rupture`);
        setAnnonce(null);
        dire(message);
      } else {
        // la phrase vient de l'API : c'est la même que celle envoyée à toute l'équipe
        const r = await api<Rupture>("POST", `${base}/carte/ingredients/${i.id}/rupture`);
        setAnnonce(r.message);
      }
      await recharger();
    } catch (e) { dire(messageDe(e), { alerte: true }); await recharger(); } finally { setEnCours(null); }
  };

  if (etat.phase === "erreur") return <><Tete titre="Ingrédients" /><Echec erreur={etat.erreur} recharger={recharger} /></>;

  const ruptures = ingredients.filter((i) => i.enRupture).length;
  const sous = etat.phase === "chargement" ? "Chargement de vos ingrédients" : ingredients.length === 0 ? "Aucun ingrédient pour l’instant"
    : `${ingredients.length} ${ingredients.length > 1 ? "ingrédients" : "ingrédient"}, ${ruptures === 0 ? "aucun en rupture" : `${ruptures} en rupture`}`;
  const boutonAjouter = peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre("nouveau")}><Ic i={Plus} />Ajouter un ingrédient</button>;

  return (
    <>
      <Tete titre="Ingrédients" sous={sous}>
        {ingredients.length > 0 && <>
          <label className="fd-sr" htmlFor="qi">Chercher un ingrédient</label>
          <div className="st-search"><Ic i={Search} /><input id="qi" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un ingrédient" /></div>
          {boutonAjouter}
        </>}
      </Tete>

      <div role="status" aria-live="polite">
        {annonce && (
          <div className="fd-banner fd-banner--warning st-banner">
            <Ic i={TriangleAlert} />
            <div className="fd-banner-main"><b>{annonce}</b><span>Toute l’équipe a été prévenue. Quand l’ingrédient revient, appuyez sur « De retour ».</span></div>
            <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label="Fermer ce message" onClick={() => setAnnonce(null)}><Ic i={X} /></button>
          </div>
        )}
      </div>

      {etat.phase === "chargement" ? (
        <div className="st-bloc" role="status" aria-label="Chargement de vos ingrédients">
          {[0, 1, 2, 3].map((n) => (
            <div className="fd-row" key={n} aria-hidden="true">
              <span className="fd-skeleton fd-skeleton--badge" />
              <span className="fd-row-main st-col" style={{ gap: "0.5em" }}><span className="fd-skeleton fd-skeleton--text" style={{ width: "30%" }} /><span className="fd-skeleton fd-skeleton--text" style={{ width: "55%" }} /></span>
            </div>
          ))}
        </div>
      ) : ingredients.length === 0 ? (
        <Vide icone={Carrot} pastel={1} titre="Ajoutez vos ingrédients" actions={boutonAjouter}>
          Chaque ingrédient porte ses allergènes : les plats qui en contiennent les affichent d’eux-mêmes. Et quand un ingrédient manque, vous le déclarez ici en un geste.
        </Vide>
      ) : filtres.length === 0 ? (
        <Vide icone={Search} pastel={5} titre={`Aucun ingrédient pour « ${recherche.trim()} »`}
          actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => setRecherche("")}>Effacer la recherche</button>}>
          Vérifiez l’orthographe, ou ajoutez cet ingrédient.
        </Vide>
      ) : (
        <div className="st-bloc" role="list" aria-label="Ingrédients">
          {filtres.map((i) => {
            const allergenes = nomsAllergenes(i.allergenes);
            return (
              <div className="fd-row st-ing" role="listitem" key={i.id}>
                <span className="fd-badge" data-pastel={i.enRupture ? 6 : 1} aria-hidden="true"><Ic i={i.enRupture ? PackageX : Carrot} /></span>
                <span className="fd-row-main">
                  <span className="fd-row-title">{i.nom}{i.enRupture && <span className="fd-tag fd-tag--alert"><Ic i={TriangleAlert} />En rupture</span>}</span>
                  <span className="fd-row-sub">{i.plats.length ? `Dans : ${i.plats.join(", ")}` : i.options.length ? "Dans aucun plat, mais en option" : "Dans aucun plat"}</span>
                  {i.options.length > 0 && <span className="fd-row-sub">En option : {i.options.join(", ")}</span>}
                  <span className="st-ing-tags">
                    {allergenes.length ? allergenes.map((a) => <span className="fd-tag" key={a}>{a}</span>) : <span className="fd-caption">Aucun allergène déclaré</span>}
                  </span>
                </span>
                <span className="st-line">
                  {peutModifier && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre(i)} aria-label={`Allergènes de ${i.nom}`}>Allergènes</button>}
                  {peutEpuiser && (
                    <Bouton classe="fd-btn--small" occupe={enCours === i.id} disabled={enCours !== null} onClick={() => void basculer(i)} aria-label={i.enRupture ? `Déclarer ${i.nom} de retour` : `Déclarer ${i.nom} en rupture`}>
                      <Ic i={i.enRupture ? PackageCheck : PackageX} />{i.enRupture ? "De retour" : "En rupture"}
                    </Bouton>
                  )}
                  {peutModifier && (
                    <MenuActions nom={i.nom}>
                      {(fermer) => (
                        <>
                          <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); setAutre({ sorte: "renommer", ingredient: i }); }}><Ic i={Pencil} />Renommer</button>
                          <div className="fd-menu-sep" role="separator" />
                          <button type="button" className="fd-menu-item is-danger" role="menuitem" onClick={() => { fermer(); setAutre({ sorte: "supprimer", ingredient: i }); }}><Ic i={Trash2} />Supprimer</button>
                        </>
                      )}
                    </MenuActions>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {fenetre && (
        <FenetreIngredient ingredient={fenetre === "nouveau" ? null : fenetre} onFermer={() => setFenetre(null)}
          fait={async (texte) => { await recharger(); dire(texte); }} />
      )}
      {autre?.sorte === "renommer" && (
        <FenetreNom titre="Renommer l’ingrédient" libelle="Nom de l’ingrédient" bouton="Renommer" depart={autre.ingredient.nom} onFermer={() => setAutre(null)}
          faire={async (nom) => { await api("PATCH", `${base}/carte/ingredients/${autre.ingredient.id}`, { nom }); await recharger(); dire(`L’ingrédient s’appelle maintenant « ${nom} ».`); }} />
      )}
      {autre?.sorte === "supprimer" && (
        <Confirmer titre={`Supprimer « ${autre.ingredient.nom} » ?`} bouton="Supprimer l’ingrédient" onFermer={() => setAutre(null)}
          faire={async () => { await api("DELETE", `${base}/carte/ingredients/${autre.ingredient.id}`); await recharger(); dire(`« ${autre.ingredient.nom} » est supprimé de vos ingrédients.`); }}>
          {autre.ingredient.plats.length || autre.ingredient.options.length
            ? `Cet ingrédient sert encore : ${[autre.ingredient.plats.length && `dans ${autre.ingredient.plats.join(", ")}`, autre.ingredient.options.length && `en option (${autre.ingredient.options.join(", ")})`].filter(Boolean).join(", et ")}. Retirez-le d’abord, sinon Feedy refusera de le supprimer.`
            : "Cet ingrédient ne sert dans aucun plat ni aucune option. Une fois supprimé, il ne se récupère pas."}
        </Confirmer>
      )}
    </>
  );
}

/** Créer un ingrédient, ou régler ses allergènes : des cases à cocher parmi les 14 allergènes à déclarer. */
function FenetreIngredient({ ingredient, fait, onFermer }: { ingredient: Ingredient | null; fait: (texte: string) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState("");
  const [coches, setCoches] = useState<string[]>(ingredient?.allergenes ?? []);
  const [erreur, setErreur] = useState<{ nom?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!ingredient && !nom.trim()) { setErreur({ nom: "Indiquez le nom de l’ingrédient." }); return; }
    setOccupe(true);
    try {
      if (ingredient) await api("PUT", `${base}/carte/ingredients/${ingredient.id}/allergenes`, { allergenes: coches });
      else await api("POST", `${base}/carte/ingredients`, { nom: nom.trim(), allergenes: coches });
      await fait(ingredient ? `Les allergènes de ${ingredient.nom} sont enregistrés. Les plats qui en contiennent sont à jour.` : `${nom.trim()} est ajouté à vos ingrédients.`);
      onFermer();
    } catch (e) {
      setErreur(ingredient ? { general: messageDe(e) } : { nom: messageDe(e) });
      setOccupe(false);
    }
  };
  return (
    <Fenetre titre={ingredient ? `Allergènes : ${ingredient.nom}` : "Ajouter un ingrédient"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{ingredient ? "Enregistrer les allergènes" : "Ajouter l’ingrédient"}</Bouton></>}>
      {ingredient
        ? <p>Cochez les allergènes que contient cet ingrédient. Tous les plats qui en contiennent les afficheront.</p>
        : <Champ id="ing-nom" libelle="Nom de l’ingrédient" valeur={nom} onChange={setNom} erreur={erreur.nom} placeholder="Ex. Parmesan" autoComplete="off" autoFocus />}
      <fieldset className="st-cases">
        <legend>{ingredient ? "Les 14 allergènes à déclarer" : "Allergènes qu’il contient"}</legend>
        {LISTE.map((a) => (
          <label className="st-case" key={a}>
            <input className="fd-tick" type="checkbox" checked={coches.includes(a)} onChange={(e) => setCoches((c) => (e.target.checked ? [...c, a] : c.filter((x) => x !== a)))} />
            <span>{ALLERGENES[a]}</span>
          </label>
        ))}
      </fieldset>
      {erreur.general && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreur.general}</span>}
    </Fenetre>
  );
}
