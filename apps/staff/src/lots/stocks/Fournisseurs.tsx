/** Achats : les fournisseurs, leur catalogue, et la comparaison des prix d'un même ingrédient. */
import { ecrireMontant } from "@feedy/core";
import { Check, Pencil, Plus, RotateCcw, Scale, ShoppingCart, Store, Trash2, X } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { MenuActions } from "../../ecrans/CarteListe";
import { Squelette } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, enumerer, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ChampQuantite, coutDe, Echec, ERREUR_MONTANT, ecrireQuantite, JOURS, lireMontantSaisi, lireQuantite, MESURE_PRIX, montantSaisi, Onglets, ONGLETS_ACHATS, Refus, saisieDepuis, Selection } from "./commun";
import type { Comparaison, Fournisseur, IngredientRegle, Offre } from "./types";

const jours = (liste: number[]) => enumerer(JOURS.filter(([n]) => liste.includes(n)).map(([, , nom]) => nom));
/** « 2,00 € le kilo » : le prix d'une offre ramené au kilo, au litre ou à la pièce. */
const prixRamene = (o: { prix: number; facteur: number; unite: Offre["unite"] }) => `${ecrireMontant(coutDe(MESURE_PRIX[o.unite].base, { centimes: o.prix, pour: o.facteur }))} ${MESURE_PRIX[o.unite].nom}`;

export function FournisseursListe() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [etat, recharger] = useCharge(() => api<Fournisseur[]>("GET", `${base}/achats/fournisseurs`), [base]);
  const [nouveau, setNouveau] = useState(false);
  const [corbeille, setCorbeille] = useState<Fournisseur[] | null>(null);
  const peutGerer = peut("achats.fournisseurs");

  if (etat.phase === "erreur") return <><Tete titre="Achats" /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  const fournisseurs = etat.phase === "pret" ? etat.donnees : [];
  const ajouter = peutGerer && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setNouveau(true)}><Ic i={Plus} />Ajouter un fournisseur</button>;
  const ouvrirCorbeille = async () => {
    try { setCorbeille(await api<Fournisseur[]>("GET", `${base}/achats/fournisseurs?corbeille=1`)); } catch (e) { dire(messageDe(e), { alerte: true }); }
  };
  const restaurer = async (f: Fournisseur) => {
    try { await api("POST", `${base}/achats/fournisseurs/${f.id}/restaurer`); await Promise.all([recharger(), ouvrirCorbeille()]); dire(`${f.nom} est de retour parmi vos fournisseurs.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); }
  };

  return (
    <>
      <Tete titre="Achats" sous={etat.phase === "chargement" ? "Chargement de vos fournisseurs" : fournisseurs.length === 0 ? "Aucun fournisseur pour l’instant" : `${fournisseurs.length} ${fournisseurs.length > 1 ? "fournisseurs" : "fournisseur"}`}>
        {fournisseurs.length > 0 && ajouter}
      </Tete>
      <Onglets nom="Achats" liste={ONGLETS_ACHATS} courant="/achats/fournisseurs" />

      {etat.phase === "chargement" ? <Squelette quoi="de vos fournisseurs" /> : fournisseurs.length === 0 ? (
        <Vide icone={Store} pastel={7} titre="Ajoutez votre premier fournisseur" actions={ajouter}>
          Un nom suffit pour commencer. Ajoutez ensuite ce qu’il vous vend, avec son conditionnement et son prix : Feedy pourra préparer vos commandes et comparer les prix.
        </Vide>
      ) : (
        <div className="st-bloc" role="list" aria-label="Fournisseurs">
          {fournisseurs.map((f) => (
            <div role="listitem" key={f.id}>
              <Link className="fd-row" to={`/achats/fournisseurs/${f.id}`}>
                <span className="fd-badge" data-pastel="7" aria-hidden="true"><Ic i={Store} /></span>
                <span className="fd-row-main">
                  <span className="fd-row-title">{f.nom}</span>
                  <span className="fd-row-sub">
                    {[f.catalogue.length === 0 ? "Catalogue vide" : `${f.catalogue.length} ${f.catalogue.length > 1 ? "produits" : "produit"} au catalogue`,
                      f.joursLivraison.length > 0 && `livre le ${jours(f.joursLivraison)}`, f.minimum > 0 && `minimum de ${ecrireMontant(f.minimum)}`].filter(Boolean).join(", ")}
                  </span>
                </span>
              </Link>
            </div>
          ))}
        </div>
      )}

      {etat.phase === "pret" && peutGerer && (
        corbeille === null
          ? <p className="fd-caption st-note"><button type="button" className="st-lien" onClick={() => void ouvrirCorbeille()}>Voir les fournisseurs à la Corbeille</button></p>
          : (
            <>
              <h2 className="fd-section-title st-bloc">Corbeille</h2>
              {corbeille.length === 0 ? <p className="fd-caption st-note">Aucun fournisseur à la Corbeille.</p> : (
                <div role="list" aria-label="Fournisseurs à la Corbeille">
                  {corbeille.map((f) => (
                    <div className="fd-row" role="listitem" key={f.id}>
                      <span className="fd-row-main"><span className="fd-row-title">{f.nom}</span><span className="fd-row-sub">Ses commandes passées sont gardées.</span></span>
                      <button type="button" className="fd-btn fd-btn--small" aria-label={`Restaurer ${f.nom}`} onClick={() => void restaurer(f)}><Ic i={RotateCcw} />Restaurer</button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )
      )}

      {nouveau && <FenetreFournisseur fournisseur={null} onFermer={() => setNouveau(false)} fait={async (id, nom) => { dire(`${nom} est ajouté. Ajoutez maintenant ce qu’il vous vend.`); aller(`/achats/fournisseurs/${id}`); }} />}
    </>
  );
}

/** Créer ou modifier un fournisseur : son nom, comment le joindre, ses jours et son minimum de commande. */
function FenetreFournisseur({ fournisseur: f, fait, onFermer }: { fournisseur: Fournisseur | null; fait: (id: string, nom: string) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState(f?.nom ?? "");
  const [email, setEmail] = useState(f?.email ?? "");
  const [telephone, setTelephone] = useState(f?.telephone ?? "");
  const [minimum, setMinimum] = useState(f && f.minimum > 0 ? montantSaisi(f.minimum) : "");
  const [joursCommande, setJoursCommande] = useState<number[]>(f?.joursCommande ?? []);
  const [joursLivraison, setJoursLivraison] = useState<number[]>(f?.joursLivraison ?? []);
  const [note, setNote] = useState(f?.note ?? "");
  const [erreurs, setErreurs] = useState<{ nom?: string; email?: string; minimum?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);

  const valider = async () => {
    const m = lireMontantSaisi(minimum);
    const err: typeof erreurs = {};
    if (!nom.trim()) err.nom = "Donnez un nom au fournisseur.";
    if (m === "erreur") err.minimum = ERREUR_MONTANT;
    setErreurs(err);
    if (Object.keys(err).length) return;
    setOccupe(true);
    const corps = { nom: nom.trim(), email: email.trim() || null, telephone: telephone.trim() || null, minimum: m ?? 0, joursCommande, joursLivraison, note: note.trim() };
    try {
      const id = f ? (await api("PATCH", `${base}/achats/fournisseurs/${f.id}`, corps), f.id) : (await api<{ id: string }>("POST", `${base}/achats/fournisseurs`, corps)).id;
      await fait(id, corps.nom);
      onFermer();
    } catch (e) {
      const champ = e instanceof ErreurApi && typeof e.detail?.champ === "string" ? e.detail.champ : null;
      setErreurs(champ === "nom" || champ === "email" || champ === "minimum" ? { [champ]: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };
  const choixJours = (libelle: string, id: string, valeur: number[], regler: (v: number[]) => void) => (
    <div className="fd-field">
      <span className="fd-field-label" id={id}>{libelle}</span>
      <div className="fd-pills st-jours" role="group" aria-labelledby={id}>
        {JOURS.map(([n, court, long]) => (
          <button type="button" className="fd-pill st-cible" key={n} aria-pressed={valeur.includes(n)} aria-label={long} onClick={() => regler(valeur.includes(n) ? valeur.filter((x) => x !== n) : [...valeur, n])}>{court}</button>
        ))}
      </div>
    </div>
  );

  return (
    <Fenetre titre={f ? `Modifier ${f.nom}` : "Ajouter un fournisseur"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{f ? "Enregistrer le fournisseur" : "Ajouter le fournisseur"}</Bouton></>}>
      <Champ id="fo-nom" libelle="Nom du fournisseur" valeur={nom} onChange={setNom} erreur={erreurs.nom} autoComplete="off" placeholder="Ex. Boucherie Dupont" autoFocus={!f} />
      <div className="sk-duo">
        <Champ id="fo-email" libelle="E-mail des commandes" valeur={email} onChange={setEmail} erreur={erreurs.email} type="email" autoComplete="off" />
        <Champ id="fo-tel" libelle="Téléphone" valeur={telephone} onChange={setTelephone} type="tel" autoComplete="off" />
      </div>
      {choixJours("Jours où vous commandez", "fo-jc", joursCommande, setJoursCommande)}
      {choixJours("Jours où il livre", "fo-jl", joursLivraison, setJoursLivraison)}
      <Champ id="fo-min" libelle="Minimum de commande hors taxes, en euros" valeur={minimum} onChange={setMinimum} erreur={erreurs.minimum} inputMode="decimal" autoComplete="off" placeholder="Aucun minimum" />
      <div className="fd-field">
        <label htmlFor="fo-note">Note (facultatif)</label>
        <textarea className="fd-input" id="fo-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex. Commander avant 16 h pour le lendemain" />
      </div>
      <Refus>{erreurs.general}</Refus>
    </Fenetre>
  );
}

export function FournisseurFiche() {
  const { fournisseurId } = useParams();
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [etat, recharger] = useCharge(async () => {
    const [fournisseurs, ingredients] = await Promise.all([api<Fournisseur[]>("GET", `${base}/achats/fournisseurs`), api<IngredientRegle[]>("GET", `${base}/fiches-techniques/ingredients`)]);
    return { fournisseur: fournisseurs.find((f) => f.id === fournisseurId) ?? null, ingredients };
  }, [base, fournisseurId]);
  const [fenetre, setFenetre] = useState<null | "modifier" | "offre" | { offre: Offre } | { comparer: Offre }>(null);
  const peutGerer = peut("achats.fournisseurs"), peutCommander = peut("achats.commander"), peutRecevoir = peut("achats.recevoir");
  const fil = <><Link to="/achats/fournisseurs">Achats, fournisseurs</Link></>;

  if (etat.phase === "erreur") return <><Tete titre="Fournisseur" sous={fil} /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre="Fournisseur" sous={fil} /><Squelette quoi="du fournisseur" /></>;
  const f = etat.donnees.fournisseur;
  if (!f) return (
    <>
      <Tete titre="Fournisseur introuvable" sous={fil} />
      <Vide icone={Store} pastel={6} titre="Ce fournisseur n’est plus dans votre liste" actions={<Link className="fd-btn fd-btn--inline" to="/achats/fournisseurs">Revenir aux fournisseurs</Link>}>
        Il a peut-être été mis à la Corbeille. Vous pouvez l’en faire revenir depuis la liste des fournisseurs.
      </Vide>
    </>
  );

  const corbeille = async () => {
    try {
      await api("DELETE", `${base}/achats/fournisseurs/${f.id}`);
      dire(`${f.nom} est dans la Corbeille.`, { action: { libelle: "Annuler", faire: () => { void api("POST", `${base}/achats/fournisseurs/${f.id}/restaurer`).then(() => aller(`/achats/fournisseurs/${f.id}`)).catch((e) => dire(messageDe(e), { alerte: true })); } } });
      aller("/achats/fournisseurs");
    } catch (e) { dire(messageDe(e), { alerte: true }); }
  };
  const retirer = async (o: Offre) => {
    try { await api("DELETE", `${base}/achats/fournisseurs/${f.id}/catalogue/${o.ingredientId}`); await recharger(); dire(`${o.ingredient} est retiré du catalogue de ${f.nom}.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); }
  };
  const contact = [f.email, f.telephone].filter(Boolean).join(", ");

  return (
    <>
      <Tete titre={f.nom} sous={fil}>
        {peutGerer && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("modifier")}><Ic i={Pencil} />Modifier</button>}
        {peutRecevoir && f.catalogue.length > 0 && <Link className="fd-btn fd-btn--small" to={`/achats/commandes/livraison?fournisseur=${f.id}`}>Recevoir sans commande</Link>}
        {peutCommander && f.catalogue.length > 0 && <Link className="fd-btn fd-btn--inline" to={`/achats/commandes/nouvelle?fournisseur=${f.id}`}><Ic i={ShoppingCart} />Préparer une commande</Link>}
      </Tete>

      <div className="st-cols">
        <div className="st-col">
          <div className="fd-section-header">
            <h2>Catalogue</h2>
            {peutGerer && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("offre")}><Ic i={Plus} />Ajouter un produit</button>}
          </div>
          {f.catalogue.length === 0 ? (
            <p className="fd-caption st-note">Le catalogue est vide. Ajoutez ce que {f.nom} vous vend : le conditionnement, ce qu’il contient et son prix hors taxes.</p>
          ) : (
            <div role="list" aria-label={`Catalogue de ${f.nom}`}>
              {f.catalogue.map((o) => (
                <div className="fd-row st-ing" role="listitem" key={o.ingredientId}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{o.ingredient}</span>
                    <span className="fd-row-sub">{o.conditionnement} ({ecrireQuantite(o.facteur, o.unite)}){o.reference && `, réf. ${o.reference}`}</span>
                  </span>
                  <span className="fd-row-end st-row-etat"><span>{ecrireMontant(o.prix)}</span><span className="fd-caption">{prixRamene(o)}</span></span>
                  <MenuActions nom={o.ingredient}>
                    {(fermer) => (
                      <>
                        <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); setFenetre({ offre: o }); }}><Ic i={Pencil} />Modifier le prix</button>
                        <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); setFenetre({ comparer: o }); }}><Ic i={Scale} />Comparer les prix</button>
                        <div className="fd-menu-sep" role="separator" />
                        <button type="button" className="fd-menu-item is-danger" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); void retirer(o); }}><Ic i={X} />Retirer du catalogue</button>
                      </>
                    )}
                  </MenuActions>
                </div>
              ))}
            </div>
          )}
          <p className="fd-caption st-note">Prix hors taxes, par conditionnement. Ils se mettent à jour quand vous notez un autre prix à la réception d’une livraison.</p>
        </div>

        <div className="st-col">
          <div className="fd-card">
            <h2 className="fd-card-title st-bloc-titre">Pour commander</h2>
            <div className="fd-sum"><span>Contact</span><span className="sk-droite">{contact || "À indiquer"}</span></div>
            <div className="fd-sum"><span>Vous commandez</span><span className="sk-droite">{f.joursCommande.length ? `le ${jours(f.joursCommande)}` : "Quand vous voulez"}</span></div>
            <div className="fd-sum"><span>Il livre</span><span className="sk-droite">{f.joursLivraison.length ? `le ${jours(f.joursLivraison)}` : "Jours à indiquer"}</span></div>
            <div className="fd-sum"><span>Minimum de commande</span><span>{f.minimum > 0 ? ecrireMontant(f.minimum) : "Aucun"}</span></div>
            {f.note && <p className="fd-caption st-note">{f.note}</p>}
          </div>
          {peutGerer && <button type="button" className="fd-btn fd-btn--small st-danger st-debut" onClick={() => void corbeille()}><Ic i={Trash2} />Mettre à la Corbeille</button>}
        </div>
      </div>

      {fenetre === "modifier" && <FenetreFournisseur fournisseur={f} onFermer={() => setFenetre(null)} fait={async (_id, nom) => { await recharger(); dire(`${nom} est enregistré.`); }} />}
      {(fenetre === "offre" || (fenetre && typeof fenetre === "object" && "offre" in fenetre)) && (
        <FenetreOffre fournisseur={f} offre={fenetre === "offre" ? null : fenetre.offre} ingredients={etat.donnees.ingredients} onFermer={() => setFenetre(null)}
          fait={async (texte) => { await recharger(); dire(texte); }} />
      )}
      {fenetre && typeof fenetre === "object" && "comparer" in fenetre && <FenetreComparer ingredientId={fenetre.comparer.ingredientId} nom={fenetre.comparer.ingredient} onFermer={() => setFenetre(null)} />}
    </>
  );
}

/** Un produit du catalogue : l'ingrédient, son conditionnement, ce qu'il contient et son prix. */
function FenetreOffre({ fournisseur, offre, ingredients, fait, onFermer }: { fournisseur: Fournisseur; offre: Offre | null; ingredients: IngredientRegle[]; fait: (texte: string) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const possibles = ingredients.filter((i) => i.unite && (offre ? i.id === offre.ingredientId : !fournisseur.catalogue.some((o) => o.ingredientId === i.id)));
  const [ingredientId, setIngredientId] = useState(offre?.ingredientId ?? "");
  const ingredient = ingredients.find((i) => i.id === ingredientId);
  const unite = offre?.unite ?? ingredient?.unite ?? null;
  const [conditionnement, setConditionnement] = useState(offre?.conditionnement ?? "");
  const [facteur, setFacteur] = useState(() => saisieDepuis(offre?.facteur ?? null, offre?.unite ?? null));
  const [prix, setPrix] = useState(montantSaisi(offre?.prix ?? null));
  const [reference, setReference] = useState(offre?.reference ?? "");
  const [erreurs, setErreurs] = useState<{ ingredient?: string; conditionnement?: string; facteur?: string; prix?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);

  const choisir = (id: string) => {
    setIngredientId(id);
    const i = ingredients.find((x) => x.id === id);
    // on reprend l'unité d'achat habituelle de l'ingrédient, si elle est réglée
    if (i?.achat && !conditionnement.trim()) { setConditionnement(i.achat.nom); setFacteur(saisieDepuis(i.achat.facteur, i.unite)); }
    else setFacteur((f) => ({ ...saisieDepuis(null, i?.unite ?? null), texte: f.texte }));
  };
  const valider = async () => {
    const f = lireQuantite(facteur), p = lireMontantSaisi(prix);
    const err: typeof erreurs = {};
    if (!ingredientId) err.ingredient = "Choisissez l’ingrédient que ce fournisseur vous vend.";
    if (!conditionnement.trim()) err.conditionnement = "Nommez le conditionnement, par exemple « caisse de 6 ».";
    if (f === null || f === "erreur" || f < 1) err.facteur = "Indiquez ce que contient le conditionnement, par exemple 5 kg.";
    if (p === null) err.prix = "Indiquez le prix du conditionnement, hors taxes."; else if (p === "erreur") err.prix = ERREUR_MONTANT;
    setErreurs(err);
    if (Object.keys(err).length) return;
    setOccupe(true);
    try {
      await api("PUT", `${base}/achats/fournisseurs/${fournisseur.id}/catalogue/${ingredientId}`, { conditionnement: conditionnement.trim(), facteur: f, prix: p, reference: reference.trim() || null });
      await fait(offre ? `Le prix de ${offre.ingredient} chez ${fournisseur.nom} est enregistré.` : `${ingredient?.nom ?? "Le produit"} est ajouté au catalogue de ${fournisseur.nom}.`);
      onFermer();
    } catch (e) {
      const champ = e instanceof ErreurApi && typeof e.detail?.champ === "string" ? e.detail.champ : null;
      setErreurs(champ === "conditionnement" || champ === "prix" ? { [champ]: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };

  if (!offre && possibles.length === 0) return (
    <Fenetre titre="Ajouter un produit" onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">Fermer</Bouton>}>
      <p>{ingredients.some((i) => i.unite) ? `Tous vos ingrédients réglés sont déjà au catalogue de ${fournisseur.nom}.` : "Aucun de vos ingrédients n’a encore d’unité."} Pour en ajouter un autre, donnez-lui d’abord une unité (grammes, millilitres ou pièces).</p>
      <Link className="st-lien st-debut" to="/fiches/ingredients">Régler les ingrédients</Link>
    </Fenetre>
  );

  return (
    <Fenetre titre={offre ? `${offre.ingredient} chez ${fournisseur.nom}` : "Ajouter un produit au catalogue"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{offre ? "Enregistrer le prix" : "Ajouter au catalogue"}</Bouton></>}>
      {!offre && (
        <Selection id="of-ingredient" libelle="Ingrédient" valeur={ingredientId} onChange={choisir} erreur={erreurs.ingredient} aide="Seuls les ingrédients qui ont une unité sont proposés.">
          <option value="">Choisir un ingrédient</option>
          {possibles.map((i) => <option key={i.id} value={i.id}>{i.nom}</option>)}
        </Selection>
      )}
      <Champ id="of-cond" libelle="Conditionnement" valeur={conditionnement} onChange={setConditionnement} erreur={erreurs.conditionnement} autoComplete="off" placeholder="Ex. caisse de 6, sac, bouteille" />
      {unite && <ChampQuantite id="of-facteur" libelle="Il contient" unite={unite} valeur={facteur} onChange={setFacteur} erreur={erreurs.facteur} />}
      <Champ id="of-prix" libelle="Prix du conditionnement hors taxes, en euros" valeur={prix} onChange={setPrix} erreur={erreurs.prix} inputMode="decimal" autoComplete="off" placeholder="Ex. 24,00" />
      <Champ id="of-ref" libelle="Référence chez le fournisseur (facultatif)" valeur={reference} onChange={setReference} autoComplete="off" />
      <Refus>{erreurs.general}</Refus>
    </Fenetre>
  );
}

/** Le prix d'un même ingrédient chez chaque fournisseur, du moins cher au plus cher, ramené à la même mesure. */
export function FenetreComparer({ ingredientId, nom, onFermer }: { ingredientId: string; nom: string; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [etat] = useCharge(() => api<Comparaison>("GET", `${base}/achats/prix/${ingredientId}`), [base, ingredientId]);
  const mesure = (c: Comparaison) => (c.mesure === "pièce" ? "la pièce" : `le ${c.mesure}`);
  return (
    <Fenetre titre={`Prix : ${nom}`} onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">Fermer</Bouton>}>
      {etat.phase === "chargement" && <span className="fd-skeleton" style={{ height: "var(--fd-row-h)" }} role="status" aria-label="Chargement des prix" />}
      {etat.phase === "erreur" && <Refus>{etat.erreur.message}</Refus>}
      {etat.phase === "pret" && (
        <>
          <p>{etat.donnees.dernierPrix ? `Dernier prix d’achat : ${ecrireMontant(coutDe(MESURE_PRIX[etat.donnees.unite].base, etat.donnees.dernierPrix))} ${mesure(etat.donnees)}, hors taxes.` : "Aucun prix d’achat n’est encore connu pour cet ingrédient."}</p>
          {etat.donnees.offres.length === 0 ? (
            <p>Aucun fournisseur ne le propose. Ajoutez-le au catalogue d’un fournisseur pour comparer les prix.</p>
          ) : (
            <div role="list" aria-label={`Prix de ${nom} par fournisseur`}>
              {etat.donnees.offres.map((o) => (
                <div className="fd-row st-ing" role="listitem" key={o.fournisseurId}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{o.fournisseur}{o.moinsCher && etat.donnees.offres.length > 1 && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Le moins cher</span>}</span>
                    <span className="fd-row-sub">{o.conditionnement} à {ecrireMontant(o.prix)}</span>
                  </span>
                  <span className="fd-row-end">{ecrireMontant(o.prixRamene)} {mesure(etat.donnees)}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Fenetre>
  );
}
