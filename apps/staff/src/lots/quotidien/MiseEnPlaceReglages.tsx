/** Réglages de la Mise en place : durée de conservation par défaut, et par préparation (durée, poste, exclusion de la liste). */
import { ChevronLeft, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Echec, Interrupteur, lireEntier, NBSP, pluriel, Refus, Selection } from "./commun";
import type { IngredientCarte, ReglagesMep } from "./formes";

interface Donnees { reglages: ReglagesMep; ingredients: IngredientCarte[] }
type Prep = ReglagesMep["preparations"][number];

export function MiseEnPlaceReglages() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const peutRegler = peut("mise-en-place.regler");
  const [etat, recharger] = useCharge<Donnees>(async () => {
    const reglages = await api<ReglagesMep>("GET", `${base}/mise-en-place/reglages`);
    let ingredients: IngredientCarte[] = [];
    try { ingredients = await api<IngredientCarte[]>("GET", `${base}/carte/ingredients`); } catch { /* sans la Carte, les noms manquent : on montre « Ingrédient » */ }
    return { reglages, ingredients };
  }, [base]);
  const [fenetre, setFenetre] = useState<{ ingredientId: string | null } | null>(null);

  const tete = <Tete titre="Réglages de la mise en place" sous={<Link to="/mise-en-place" className="qt-retour"><Ic i={ChevronLeft} />Mise en place</Link>} />;
  if (etat.phase === "erreur") return <>{tete}<Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages de la mise en place" /></>;
  if (etat.phase === "chargement") return <>{tete}<Attente quoi="des réglages" lignes={3} /></>;
  if (!peutRegler) return <>{tete}<Vide icone={Pencil} pastel={8} titre="Votre rôle ne permet pas de régler la mise en place">Demandez au gérant de vous donner ce droit : il se règle dans Réglages, puis Équipe et droits.</Vide></>;

  const { reglages, ingredients } = etat.donnees;
  const nom = (id: string) => ingredients.find((i) => i.id === id)?.nom ?? "Ingrédient";
  const dejaRegles = new Set(reglages.preparations.map((p) => p.ingredientId));
  const preparations = [...reglages.preparations].sort((a, b) => nom(a.ingredientId).localeCompare(nom(b.ingredientId), "fr"));

  return (
    <>
      {tete}
      <div className="st-col st-col--large qt-reglages">
        <Defaut heures={reglages.conservationDefautHeures} onFait={async () => { await recharger(); dire("La durée par défaut est enregistrée."); }} />
        <section aria-label="Réglages par préparation">
          <div className="fd-section-header"><h2>Par préparation</h2>
            <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ ingredientId: null })}><Ic i={Plus} />Ajouter un réglage</button>
          </div>
          {preparations.length === 0 ? <p className="fd-caption">Aucun réglage particulier : toutes les préparations suivent la durée par défaut.</p> : (
            <div role="list">{preparations.map((p) => (
              <div className="fd-row" role="listitem" key={p.ingredientId}>
                <span className="fd-row-main">
                  <span className="fd-row-title">{nom(p.ingredientId)}</span>
                  <span className="fd-row-sub st-sub-souple">
                    {p.exclu ? "Exclu de la liste" : [p.conservationHeures ? `Se conserve ${pluriel(p.conservationHeures, "heure", "heures")}` : "Durée par défaut", p.poste ? `Poste : ${p.poste}` : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setFenetre({ ingredientId: p.ingredientId })}><Ic i={Pencil} />Modifier</button>
              </div>
            ))}</div>
          )}
        </section>
      </div>
      {fenetre && (
        <Preparation
          existante={reglages.preparations.find((p) => p.ingredientId === fenetre.ingredientId) ?? null}
          ingredientId={fenetre.ingredientId} choix={ingredients.filter((i) => !dejaRegles.has(i.id))} nom={nom}
          onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("Le réglage est enregistré."); }} />
      )}
    </>
  );
}

function Defaut({ heures, onFait }: { heures: number; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [texte, setTexte] = useState(String(heures));
  const [erreur, setErreur] = useState<string>();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const enregistrer = async () => {
    const h = lireEntier(texte);
    if (h === null || h === "erreur" || h < 1 || h > 8760) return setErreur("La durée s’écrit en heures, de 1 à 8 760.");
    setOccupe(true); setRefus(null);
    try { await api("PUT", `${base}/mise-en-place/reglages`, { conservationDefautHeures: h }); await onFait(); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
  };
  return (
    <form className="qt-form" onSubmit={(e) => { e.preventDefault(); void enregistrer(); }} noValidate>
      <Champ id="mep-defaut" libelle="Durée de conservation par défaut, en heures" valeur={texte} onChange={(v) => { setTexte(v); setErreur(undefined); }} erreur={erreur} inputMode="numeric" autoComplete="off"
        aide={`Le temps pendant lequel une préparation se garde (48${NBSP}h : deux jours). Il sert à l’étiquette et aux restes réutilisables.`} />
      <Refus>{refus}</Refus>
      <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>Enregistrer la durée</Bouton>
    </form>
  );
}

function Preparation({ existante, ingredientId, choix, nom, onFermer, onFait }: {
  existante: Prep | null; ingredientId: string | null; choix: IngredientCarte[]; nom: (id: string) => string; onFermer: () => void; onFait: () => Promise<void>;
}) {
  const { base } = useEtablissement();
  const [ingredient, setIngredient] = useState(ingredientId ?? "");
  const [heures, setHeures] = useState(existante?.conservationHeures ? String(existante.conservationHeures) : "");
  const [poste, setPoste] = useState(existante?.poste ?? "");
  const [exclu, setExclu] = useState(existante?.exclu ?? false);
  const [erreurs, setErreurs] = useState<{ ingredient?: string; heures?: string }>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const enregistrer = async (corps?: { conservationHeures: null; poste: null; exclu: false }) => {
    const h = lireEntier(heures), e: typeof erreurs = {};
    if (!ingredient) e.ingredient = "Choisissez l’ingrédient à régler.";
    if (!corps && (h === "erreur" || (h !== null && (h < 1 || h > 8760)))) e.heures = "La durée s’écrit en heures, de 1 à 8 760.";
    setErreurs(e);
    if (e.ingredient || e.heures) return;
    setOccupe(true); setRefus(null);
    try {
      await api("PUT", `${base}/mise-en-place/preparations/${ingredient}`, corps ?? { conservationHeures: typeof h === "number" ? h : null, poste: poste.trim() || null, exclu });
      onFermer(); await onFait();
    } catch (er) { setRefus(messageDe(er)); setOccupe(false); }
  };
  return (
    <Fenetre titre={existante ? `Régler ${nom(existante.ingredientId)}` : "Ajouter un réglage"} onFermer={onFermer} onValider={() => void enregistrer()}
      actions={<>
        <Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton>
        {existante && <Bouton classe="fd-btn--secondary" occupe={occupe} onClick={() => void enregistrer({ conservationHeures: null, poste: null, exclu: false })}>Revenir au réglage par défaut</Bouton>}
        <Bouton type="submit" occupe={occupe}>Enregistrer le réglage</Bouton>
      </>}>
      {!existante && (
        <Selection id="prep-ingredient" libelle="Ingrédient" valeur={ingredient} onChange={(v) => { setIngredient(v); setErreurs({}); }} erreur={erreurs.ingredient}>
          <option value="">Choisir un ingrédient</option>
          {choix.map((i) => <option key={i.id} value={i.id}>{i.nom}</option>)}
        </Selection>
      )}
      <Champ id="prep-heures" libelle="Conservation, en heures" valeur={heures} onChange={(v) => { setHeures(v); setErreurs({}); }} erreur={erreurs.heures} inputMode="numeric" autoComplete="off" aide="Laissez vide pour la durée par défaut." />
      <Champ id="prep-poste" libelle="Poste" valeur={poste} onChange={setPoste} autoComplete="off" aide="« Garde-manger », « Chaud »… Laissez vide pour le poste du plat." />
      <Interrupteur id="prep-exclu" libelle="Ne pas mettre dans la liste" aide="Pour un produit qu’on ne prépare jamais à l’avance (l’eau, le sel)." coche={exclu} onChange={setExclu} />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
