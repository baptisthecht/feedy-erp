/** Fiches techniques : la liste des plats, avec leur coût, leur marge, le prix conseillé et ce qui manque pour que la fiche soit complète. */
import { ecrireMontant } from "@feedy/core";
import { BookOpenText, Check, Percent, Search, TrendingDown, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { api, messageDe } from "../../api";
import { Squelette } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, simple, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { Echec, ecrireTaux, Filtres, lireEntier, Onglets, ONGLETS_FICHES, Refus } from "./commun";
import type { Fiche, Marges } from "./types";

/** Vrai quand le prix de vente est sous le prix conseillé : la marge visée n'est pas atteinte. */
export const sousLaMarge = (f: Fiche) => f.complet && f.prixConseille !== null && f.prix.ttc < f.prixConseille.ttc;

/** L'état d'une fiche, toujours avec un mot et une icône. */
export function EtatFiche({ fiche }: { fiche: Fiche }) {
  if (!fiche.complet) return <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />{fiche.manquants.length > 1 ? `${fiche.manquants.length} éléments à compléter` : "Un élément à compléter"}</span>;
  if (sousLaMarge(fiche)) return <span className="fd-tag fd-tag--warning"><Ic i={TrendingDown} />Sous la marge visée</span>;
  return <span className="fd-tag fd-tag--positive"><Ic i={Check} />Complète</span>;
}

export function FichesListe() {
  const { base, peut } = useEtablissement();
  const large = useLarge();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<Fiche[]>("GET", `${base}/fiches-techniques`), [base]);
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<"toutes" | "a-completer" | "sous-la-marge">("toutes");
  const [marges, setMarges] = useState(false);
  const couts = peut("fiches-techniques.voir-couts"), peutModifier = peut("fiches-techniques.modifier");

  const fiches = etat.phase === "pret" ? etat.donnees : [];
  const filtrees = useMemo(() => {
    const q = simple(recherche.trim());
    return fiches.filter((f) => (filtre === "toutes" || (filtre === "a-completer" ? !f.complet : sousLaMarge(f))) && (!q || simple(f.nom).includes(q)));
  }, [fiches, recherche, filtre]);

  if (etat.phase === "erreur") return <><Tete titre="Fiches techniques" /><Echec erreur={etat.erreur} recharger={recharger} /></>;

  const aCompleter = fiches.filter((f) => !f.complet).length;
  const sous = etat.phase === "chargement" ? "Chargement de vos fiches" : fiches.length === 0 ? "Aucun plat sur la carte"
    : `${fiches.length} ${fiches.length > 1 ? "plats" : "plat"}, ${aCompleter === 0 ? "toutes les fiches sont complètes" : `${aCompleter} ${aCompleter > 1 ? "fiches" : "fiche"} à compléter`}`;

  return (
    <>
      <Tete titre="Fiches techniques" sous={sous}>
        {fiches.length > 0 && <>
          <label className="fd-sr" htmlFor="q-fiches">Chercher un plat</label>
          <div className="st-search"><Ic i={Search} /><input id="q-fiches" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un plat" /></div>
          {couts && peutModifier && <button type="button" className="fd-btn fd-btn--small" onClick={() => setMarges(true)}><Ic i={Percent} />Marges visées</button>}
        </>}
      </Tete>
      <Onglets nom="Fiches techniques" liste={ONGLETS_FICHES} courant="/fiches" />

      {etat.phase === "chargement" ? <Squelette quoi="de vos fiches" lignes={5} /> : fiches.length === 0 ? (
        <Vide icone={BookOpenText} pastel={3} titre="Commencez par votre carte" actions={<Link className="fd-btn fd-btn--inline" to="/carte">Ouvrir la Carte</Link>}>
          Une fiche technique complète un plat de la Carte : elle y ajoute les quantités, puis calcule son coût. Ajoutez d’abord vos plats et leurs ingrédients.
        </Vide>
      ) : (
        <>
          <Filtres nom="Fiches à afficher" courant={filtre} onChange={setFiltre}
            liste={[["toutes", "Toutes les fiches"], ["a-completer", "À compléter"], ...(couts ? [["sous-la-marge", "Sous la marge visée"] as ["sous-la-marge", string]] : [])]} />
          {!couts && <p className="fd-caption st-note">Votre rôle ne montre ni les coûts ni les marges. Vous voyez les recettes et ce qui reste à compléter.</p>}
          {filtrees.length === 0 ? (
            recherche.trim() ? (
              <Vide icone={Search} pastel={5} titre={`Aucun plat pour « ${recherche.trim()} »`} actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => setRecherche("")}>Effacer la recherche</button>}>
                Vérifiez l’orthographe, ou cherchez un autre plat.
              </Vide>
            ) : (
              <Vide icone={Check} pastel={1} titre={filtre === "a-completer" ? "Toutes vos fiches sont complètes" : "Aucun plat sous sa marge visée"} actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => setFiltre("toutes")}>Voir toutes les fiches</button>}>
                {filtre === "a-completer" ? "Chaque ingrédient a sa quantité et son prix d’achat : les coûts affichés sont justes." : "Le prix de vente de chaque plat laisse la marge que vous visez."}
              </Vide>
            )
          ) : large ? (
            <table className="fd-table st-table sk-table">
              <thead><tr><th>Plat</th><th className="is-num">Prix de vente</th>{couts && <><th className="is-num">Coût</th><th className="is-num">Marge</th><th className="is-num">Prix conseillé</th></>}<th>Fiche</th></tr></thead>
              <tbody>
                {filtrees.map((f) => (
                  <tr key={f.platId}>
                    <td className="is-wrap">
                      <Link className="is-strong" to={`/fiches/${f.platId}`}>{f.nom}</Link>
                      {!f.complet && <><br /><span className="is-soft st-sous">{f.manquants.slice(0, 2).join(", ")}{f.manquants.length > 2 && `, et ${f.manquants.length - 2} de plus`}</span></>}
                    </td>
                    <td className="is-num">{ecrireMontant(f.prix.ttc)}</td>
                    {couts && <>
                      <td className="is-num">{f.cout === null ? "" : f.complet ? ecrireMontant(f.cout) : <span className="is-soft">au moins {ecrireMontant(f.cout)}</span>}</td>
                      <td className="is-num">{f.complet && f.marge !== null ? <><span className="is-strong">{f.tauxMarge === null ? "" : ecrireTaux(f.tauxMarge)}</span> <span className="is-soft">{ecrireMontant(f.marge)}</span></> : <span className="fd-sr">Pas encore calculée</span>}</td>
                      <td className="is-num">{f.complet && f.prixConseille ? ecrireMontant(f.prixConseille.ttc) : <span className="fd-sr">Pas encore calculé</span>}</td>
                    </>}
                    <td><EtatFiche fiche={f} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div role="list" aria-label="Fiches techniques">
              {filtrees.map((f) => (
                <div role="listitem" key={f.platId}>
                  <Link className="fd-row st-ing" to={`/fiches/${f.platId}`}>
                    <span className="fd-row-main">
                      <span className="fd-row-title">{f.nom}</span>
                      <span className="fd-row-sub">
                        {!f.complet ? f.manquants.slice(0, 2).join(", ")
                          : couts && f.cout !== null && f.tauxMarge !== null ? `Coût ${ecrireMontant(f.cout)}, marge ${ecrireTaux(f.tauxMarge)}${f.prixConseille ? `, conseillé ${ecrireMontant(f.prixConseille.ttc)}` : ""}`
                          : `Vendu ${ecrireMontant(f.prix.ttc)}`}
                      </span>
                    </span>
                    <span className="fd-row-end st-row-etat"><span>{ecrireMontant(f.prix.ttc)}</span><EtatFiche fiche={f} /></span>
                  </Link>
                </div>
              ))}
            </div>
          )}
          {couts && <p className="fd-caption st-note">Prix toutes taxes comprises. Le coût et la marge sont hors taxes, au dernier prix d’achat. Le prix conseillé est le plus bas qui laisse la marge visée.</p>}
        </>
      )}

      {marges && <FenetreMarges onFermer={() => setMarges(false)} fait={async () => { await recharger(); dire("Les marges visées sont enregistrées. Les prix conseillés sont à jour."); }} />}
    </>
  );
}

/** La marge visée : celle de l'établissement, et celle de chaque catégorie quand elle est différente. */
export function FenetreMarges({ fait, onFermer }: { fait: () => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [etat] = useCharge(() => api<Marges>("GET", `${base}/fiches-techniques/marges`), [base]);
  const [saisie, setSaisie] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const lignes = etat.phase === "pret" ? [{ cle: "", categorieId: null as string | null, nom: "Tout l’établissement", marge: etat.donnees.etablissement }, ...etat.donnees.categories.map((c) => ({ cle: c.categorieId, categorieId: c.categorieId as string | null, nom: c.nom, marge: c.marge }))] : [];
  const texte = (l: { cle: string; marge: number | null }) => saisie[l.cle] ?? (l.marge === null ? "" : String(l.marge));

  const valider = async () => {
    const changes: { categorieId: string | null; marge: number | null }[] = [];
    for (const l of lignes) {
      const v = lireEntier(texte(l));
      if (v === "erreur" || (v !== null && (v < 1 || v > 99))) { setErreur(`${l.nom} : la marge visée est un pourcentage entre 1 et 99.`); return; }
      if (v !== l.marge) changes.push({ categorieId: l.categorieId, marge: v });
    }
    setOccupe(true); setErreur(null);
    try {
      for (const c of changes) await api("PUT", `${base}/fiches-techniques/marges`, c);
      if (changes.length) await fait();
      onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };

  return (
    <Fenetre titre="Marges visées" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe} disabled={etat.phase !== "pret"}>Enregistrer les marges</Bouton></>}>
      <p>La marge que vous visez, en pour cent du prix hors taxes. Elle sert à calculer le prix conseillé. Une catégorie laissée vide reprend la marge de l’établissement.</p>
      {etat.phase === "chargement" && <span className="fd-skeleton" style={{ height: "var(--fd-input-h)" }} role="status" aria-label="Chargement des marges" />}
      {etat.phase === "erreur" && <Refus>{etat.erreur.message}</Refus>}
      {lignes.map((l) => (
        <Champ key={l.cle} id={`marge-${l.cle || "tout"}`} libelle={`${l.nom}, en pour cent`} valeur={texte(l)} onChange={(v) => setSaisie((s) => ({ ...s, [l.cle]: v }))}
          inputMode="numeric" autoComplete="off" placeholder={l.categorieId ? "Comme l’établissement" : "Ex. 70"} />
      ))}
      {etat.phase === "pret" && etat.donnees.categories.length === 0 && <p className="fd-caption">Vos plats n’ont pas encore de catégorie : la marge de l’établissement vaut pour tous.</p>}
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}
