/** Fiches techniques : les réglages de chaque ingrédient (unité, rendement, prix d'achat, unité d'achat). Le coût des plats en dépend. */
import { Carrot, Search, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Squelette } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, simple, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ChampQuantite, Echec, ERREUR_MONTANT, ecrirePrix, ecrireQuantite, lireEntier, lireMontantSaisi, lireQuantite, MESURE_PRIX, montantSaisi, NOM_UNITE, Onglets, ONGLETS_FICHES, Refus, saisieDepuis, Selection } from "./commun";
import type { IngredientRegle, Unite } from "./types";

/** « Compté en grammes, rendement 80 %, 12,00 € le kilo, acheté par caisse de 6 kg ». */
export function resumeReglage(i: IngredientRegle, couts: boolean): string {
  if (!i.unite) return "Choisissez son unité pour l’utiliser dans une fiche, le stock ou une commande.";
  return [
    `Compté en ${NOM_UNITE[i.unite]}`,
    i.rendement < 100 && `rendement ${i.rendement} %`,
    couts && (i.prix ? ecrirePrix(i.prix, i.unite) : "prix d’achat à indiquer"),
    i.achat && `acheté par ${i.achat.nom} (${ecrireQuantite(i.achat.facteur, i.unite)})`,
  ].filter(Boolean).join(", ");
}

export function FichesIngredients() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<IngredientRegle[]>("GET", `${base}/fiches-techniques/ingredients`), [base]);
  const [recherche, setRecherche] = useState("");
  const [fenetre, setFenetre] = useState<IngredientRegle | null>(null);
  const peutModifier = peut("fiches-techniques.modifier"), couts = peut("fiches-techniques.voir-couts");

  const ingredients = etat.phase === "pret" ? etat.donnees : [];
  const filtres = useMemo(() => { const q = simple(recherche.trim()); return q ? ingredients.filter((i) => simple(i.nom).includes(q)) : ingredients; }, [ingredients, recherche]);

  if (etat.phase === "erreur") return <><Tete titre="Fiches techniques" /><Echec erreur={etat.erreur} recharger={recharger} /></>;

  const aRegler = ingredients.filter((i) => !i.unite || (couts && !i.prix)).length;
  const sous = etat.phase === "chargement" ? "Chargement de vos ingrédients" : ingredients.length === 0 ? "Aucun ingrédient pour l’instant"
    : `${ingredients.length} ${ingredients.length > 1 ? "ingrédients" : "ingrédient"}, ${aRegler === 0 ? "tous réglés" : `${aRegler} à régler`}`;

  return (
    <>
      <Tete titre="Fiches techniques" sous={sous}>
        {ingredients.length > 0 && <>
          <label className="fd-sr" htmlFor="q-fi">Chercher un ingrédient</label>
          <div className="st-search"><Ic i={Search} /><input id="q-fi" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un ingrédient" /></div>
        </>}
      </Tete>
      <Onglets nom="Fiches techniques" liste={ONGLETS_FICHES} courant="/fiches/ingredients" />

      {etat.phase === "chargement" ? <Squelette quoi="de vos ingrédients" /> : ingredients.length === 0 ? (
        <Vide icone={Carrot} pastel={1} titre="Ajoutez d’abord vos ingrédients" actions={<Link className="fd-btn fd-btn--inline" to="/ingredients">Ouvrir les ingrédients</Link>}>
          Les ingrédients se créent dans la Carte. Revenez ensuite ici pour indiquer leur unité et leur prix d’achat.
        </Vide>
      ) : filtres.length === 0 ? (
        <Vide icone={Search} pastel={5} titre={`Aucun ingrédient pour « ${recherche.trim()} »`}
          actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => setRecherche("")}>Effacer la recherche</button>}>
          Vérifiez l’orthographe. Un nouvel ingrédient se crée dans la Carte.
        </Vide>
      ) : (
        <div className="st-bloc" role="list" aria-label="Ingrédients">
          {filtres.map((i) => (
            <div className="fd-row st-ing" role="listitem" key={i.id}>
              <span className="fd-badge" data-pastel={i.unite ? 1 : 3} aria-hidden="true"><Ic i={Carrot} /></span>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{i.nom}
                  {!i.unite && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Unité à choisir</span>}
                  {i.unite && couts && !i.prix && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Prix à indiquer</span>}
                </span>
                <span className="fd-row-sub">{resumeReglage(i, couts)}</span>
              </span>
              {peutModifier && <button type="button" className="fd-btn fd-btn--small" aria-label={`Régler ${i.nom}`} onClick={() => setFenetre(i)}>Régler</button>}
            </div>
          ))}
        </div>
      )}
      {etat.phase === "pret" && ingredients.length > 0 && <p className="fd-caption st-note">Le prix d’achat se met aussi à jour tout seul à chaque livraison reçue dans les Achats.</p>}

      {fenetre && <FenetreReglage ingredient={fenetre} onFermer={() => setFenetre(null)} fait={async (texte) => { await recharger(); dire(texte); }} />}
    </>
  );
}

type Erreurs = Partial<Record<"unite" | "rendement" | "prix" | "pour" | "achat" | "facteur" | "general", string>>;

/** Régler un ingrédient : son unité, ce qu'il reste après préparation, son prix d'achat et l'unité dans laquelle on l'achète. */
export function FenetreReglage({ ingredient: i, fait, onFermer }: { ingredient: IngredientRegle; fait: (texte: string) => Promise<void>; onFermer: () => void }) {
  const { base, peut } = useEtablissement();
  const couts = peut("fiches-techniques.voir-couts");
  const [unite, setUnite] = useState<Unite | "">(i.unite ?? "");
  const [rendement, setRendement] = useState(String(i.rendement));
  const [prix, setPrix] = useState(montantSaisi(i.prix?.centimes ?? null));
  const [pour, setPour] = useState(() => saisieDepuis(i.prix?.pour ?? (i.unite ? MESURE_PRIX[i.unite].base : null), i.unite));
  const [achat, setAchat] = useState(i.achat?.nom ?? "");
  const [facteur, setFacteur] = useState(() => saisieDepuis(i.achat?.facteur ?? null, i.unite));
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [occupe, setOccupe] = useState(false);

  /** Changer d'unité remet les mesures à celles de la nouvelle unité : « pour 1 kg », « pour 1 l », « pour 1 pièce ». */
  const choisirUnite = (u: Unite | "") => {
    setUnite(u);
    if (u) { setPour(saisieDepuis(MESURE_PRIX[u].base, u)); setFacteur((f) => ({ ...saisieDepuis(null, u), texte: f.texte })); }
  };

  const valider = async () => {
    const err: Erreurs = {};
    if (!unite) err.unite = "Choisissez l’unité : grammes, millilitres ou pièces.";
    const r = lireEntier(rendement);
    if (r === null || r === "erreur" || r < 1 || r > 100) err.rendement = "Le rendement est un pourcentage entre 1 et 100.";
    const p = lireMontantSaisi(prix), q = lireQuantite(pour);
    if (couts) {
      if (p === "erreur") err.prix = ERREUR_MONTANT;
      if (p !== null && (q === null || q === "erreur" || q < 1)) err.pour = "Indiquez la quantité que ce prix paie, par exemple 1 kg.";
    }
    const f = lireQuantite(facteur);
    if (achat.trim() && (f === null || f === "erreur" || f < 1)) err.facteur = "Indiquez ce que contient l’unité d’achat, par exemple 6.";
    if (!achat.trim() && f !== null) err.achat = "Donnez un nom à l’unité d’achat, par exemple « caisse de 6 ».";
    setErreurs(err);
    if (Object.keys(err).length) return;
    setOccupe(true);
    try {
      await api("PUT", `${base}/fiches-techniques/ingredients/${i.id}`, {
        ...(unite !== i.unite && { unite }), rendement: r,
        // sans le droit de voir les coûts, le prix n'est pas arrivé : on n'y touche pas
        ...(couts && { prix: p === null ? null : { centimes: p, pour: q } }),
        achat: achat.trim() ? { nom: achat.trim(), facteur: f } : null,
      });
      await fait(`${i.nom} est réglé. Le coût des plats qui en contiennent est à jour.`);
      onFermer();
    } catch (e) {
      const champ = e instanceof ErreurApi && typeof e.detail?.champ === "string" ? e.detail.champ : null;
      setErreurs(champ === "unite" || champ === "rendement" || champ === "prix" || champ === "achat" ? { [champ]: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };

  return (
    <Fenetre titre={`Régler : ${i.nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer les réglages</Bouton></>}>
      <Selection id="reg-unite" libelle="Unité des recettes et du stock" valeur={unite} onChange={(v) => choisirUnite(v as Unite | "")} erreur={erreurs.unite}
        aide={i.unite ? "L’unité ne se change plus dès que l’ingrédient sert dans une recette, un catalogue ou le stock." : undefined}>
        <option value="">Choisir une unité</option>
        <option value="g">Grammes (au poids)</option>
        <option value="ml">Millilitres (au volume)</option>
        <option value="piece">Pièces (à l’unité)</option>
      </Selection>
      <Champ id="reg-rendement" libelle="Rendement, en pour cent" valeur={rendement} onChange={setRendement} erreur={erreurs.rendement} inputMode="numeric" autoComplete="off"
        aide="Ce qu’il reste après préparation : 80 pour une carotte épluchée, 100 s’il n’y a pas de perte." />
      {couts && unite && (
        <div className="sk-duo">
          <Champ id="reg-prix" libelle="Prix d’achat hors taxes, en euros" valeur={prix} onChange={setPrix} erreur={erreurs.prix} inputMode="decimal" autoComplete="off" placeholder="Ex. 12,00" />
          <ChampQuantite id="reg-pour" libelle="Pour" unite={unite} valeur={pour} onChange={setPour} erreur={erreurs.pour} />
        </div>
      )}
      {unite && (
        <div className="sk-duo">
          <Champ id="reg-achat" libelle="Unité d’achat" valeur={achat} onChange={setAchat} erreur={erreurs.achat} autoComplete="off" placeholder="Ex. caisse de 6" />
          <ChampQuantite id="reg-facteur" libelle="Elle contient" unite={unite} valeur={facteur} onChange={setFacteur} erreur={erreurs.facteur} />
        </div>
      )}
      {unite && <p className="fd-caption">L’unité d’achat est facultative : c’est celle dans laquelle vous commandez d’habitude.</p>}
      <Refus>{erreurs.general}</Refus>
    </Fenetre>
  );
}
