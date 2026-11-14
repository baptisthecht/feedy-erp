/** Achats : la liste des commandes, et ce que Feedy propose de commander d'après le stock, les seuils et les ventes. */
import { ecrireMontant } from "@feedy/core";
import { Ban, Check, Lightbulb, PackageCheck, Pencil, ShoppingCart, Store, TriangleAlert, Truck } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageDe } from "../../api";
import { ecrireMoment, Squelette } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Fenetre, Ic, minuscule, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Echec, ecrireQuantite, Filtres, Onglets, ONGLETS_ACHATS, Selection } from "./commun";
import type { CommandeResume, EtatCommande, Fournisseur, Proposition } from "./types";

/** L'état d'une commande, toujours avec un mot et une icône. */
export function EtatCommandeVu({ etat, sansCommande }: { etat: EtatCommande; sansCommande?: boolean }) {
  if (etat === "brouillon") return <span className="fd-tag"><Ic i={Pencil} />Brouillon</span>;
  if (etat === "passee") return <span className="fd-tag fd-tag--tint"><Ic i={Truck} />À recevoir</span>;
  if (etat === "recue") return <span className="fd-tag fd-tag--positive"><Ic i={Check} />{sansCommande ? "Livraison reçue" : "Reçue"}</span>;
  return <span className="fd-tag"><Ic i={Ban} />Annulée</span>;
}
const quand = (c: CommandeResume) => minuscule(c.etat === "recue" && c.recueLe ? `Reçue ${minuscule(ecrireMoment(c.recueLe))}` : c.etat === "passee" && c.passeeLe ? `Passée ${minuscule(ecrireMoment(c.passeeLe))}` : `Préparée ${minuscule(ecrireMoment(c.creeLe))}`);

export function AchatsCommandes() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(async () => {
    const [commandes, fournisseurs] = await Promise.all([api<CommandeResume[]>("GET", `${base}/achats/commandes`), api<Fournisseur[]>("GET", `${base}/achats/fournisseurs`)]);
    return { commandes, fournisseurs };
  }, [base]);
  const [filtre, setFiltre] = useState<EtatCommande | "toutes">("toutes");
  const [fenetre, setFenetre] = useState<null | "nouvelle" | "livraison">(null);
  const peutCommander = peut("achats.commander"), peutRecevoir = peut("achats.recevoir");

  if (etat.phase === "erreur") return <><Tete titre="Achats" /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  const commandes = etat.phase === "pret" ? etat.donnees.commandes : [];
  const fournisseurs = etat.phase === "pret" ? etat.donnees.fournisseurs : [];
  const aRecevoir = commandes.filter((c) => c.etat === "passee").length;
  const visibles = filtre === "toutes" ? commandes : commandes.filter((c) => c.etat === filtre);
  const sous = etat.phase === "chargement" ? "Chargement de vos commandes" : commandes.length === 0 ? "Aucune commande pour l’instant"
    : `${commandes.length} ${commandes.length > 1 ? "commandes" : "commande"}, ${aRecevoir === 0 ? "aucune livraison attendue" : `${aRecevoir} à recevoir`}`;
  const boutons = <>
    {peutRecevoir && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("livraison")}><Ic i={PackageCheck} />Recevoir sans commande</button>}
    {peutCommander && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre("nouvelle")}><Ic i={ShoppingCart} />Préparer une commande</button>}
  </>;

  return (
    <>
      <Tete titre="Achats" sous={sous}>{commandes.length > 0 && fournisseurs.length > 0 && boutons}</Tete>
      <Onglets nom="Achats" liste={ONGLETS_ACHATS} courant="/achats" />

      {etat.phase === "chargement" ? <Squelette quoi="de vos commandes" /> : fournisseurs.length === 0 && commandes.length === 0 ? (
        <Vide icone={Store} pastel={7} titre="Commencez par vos fournisseurs" actions={<Link className="fd-btn fd-btn--inline" to="/achats/fournisseurs">Ajouter un fournisseur</Link>}>
          Ajoutez un fournisseur et ce qu’il vous vend. Vous pourrez ensuite préparer une commande, la lui envoyer et réceptionner sa livraison.
        </Vide>
      ) : commandes.length === 0 ? (
        <Vide icone={ShoppingCart} pastel={7} titre="Préparez votre première commande" actions={boutons}
          apres={<p className="fd-caption st-note"><Link className="st-lien" to="/achats/a-commander">Voir ce que Feedy propose de commander</Link></p>}>
          Choisissez un fournisseur et les quantités. Feedy prépare le texte à lui envoyer, puis vous réceptionnez la livraison : le stock et les prix d’achat se mettent à jour.
        </Vide>
      ) : (
        <>
          <Filtres nom="Commandes à afficher" courant={filtre} onChange={setFiltre} liste={[["toutes", "Toutes"], ["brouillon", "Brouillons"], ["passee", "À recevoir"], ["recue", "Reçues"], ["annulee", "Annulées"]]} />
          {visibles.length === 0 ? (
            <Vide icone={ShoppingCart} pastel={5} titre="Aucune commande dans cet état" actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => setFiltre("toutes")}>Voir toutes les commandes</button>}>
              Choisissez un autre filtre pour retrouver vos commandes.
            </Vide>
          ) : (
            <div className="st-bloc" role="list" aria-label="Commandes">
              {visibles.map((c) => (
                <div role="listitem" key={c.id}>
                  <Link className="fd-row st-ing" to={`/achats/commandes/${c.id}`}>
                    <span className="fd-badge" data-pastel={c.etat === "recue" ? 1 : c.etat === "passee" ? 7 : 5} aria-hidden="true"><Ic i={c.etat === "recue" ? PackageCheck : c.etat === "passee" ? Truck : ShoppingCart} /></span>
                    <span className="fd-row-main">
                      <span className="fd-row-title st-titre-souple">{c.fournisseur}</span>
                      <span className="fd-row-sub">{c.sansCommande ? "Livraison sans commande" : "Commande"} n° {c.numero}, {quand(c)}{c.etat === "recue" && (c.factureNumero ? `, facture ${c.factureNumero}` : ", facture à saisir")}</span>
                    </span>
                    <span className="fd-row-end st-row-etat"><span>{ecrireMontant(c.etat === "recue" && c.totalRecu !== null ? c.totalRecu : c.total)}</span><EtatCommandeVu etat={c.etat} sansCommande={c.sansCommande} /></span>
                  </Link>
                </div>
              ))}
            </div>
          )}
          <p className="fd-caption st-note">Montants hors taxes.</p>
        </>
      )}

      {fenetre && <FenetreChoixFournisseur livraison={fenetre === "livraison"} fournisseurs={fournisseurs} onFermer={() => setFenetre(null)} />}
    </>
  );
}

/** Avant de préparer une commande ou de recevoir une livraison : chez quel fournisseur ? */
function FenetreChoixFournisseur({ livraison, fournisseurs, onFermer }: { livraison: boolean; fournisseurs: Fournisseur[]; onFermer: () => void }) {
  const aller = useNavigate();
  const avecCatalogue = fournisseurs.filter((f) => f.catalogue.length > 0);
  const [id, setId] = useState(avecCatalogue.length === 1 ? avecCatalogue[0]!.id : "");
  const [erreur, setErreur] = useState<string>();
  const valider = () => {
    if (!id) { setErreur("Choisissez un fournisseur."); return; }
    aller(`/achats/commandes/${livraison ? "livraison" : "nouvelle"}?fournisseur=${id}`);
  };
  if (avecCatalogue.length === 0) return (
    <Fenetre titre={livraison ? "Recevoir sans commande" : "Préparer une commande"} onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">Fermer</Bouton>}>
      <p>Aucun fournisseur n’a encore de produit à son catalogue. Ajoutez d’abord ce que vos fournisseurs vous vendent.</p>
      <Link className="st-lien st-debut" to="/achats/fournisseurs">Ouvrir les fournisseurs</Link>
    </Fenetre>
  );
  return (
    <Fenetre titre={livraison ? "Recevoir sans commande" : "Préparer une commande"} onFermer={onFermer} onValider={valider}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit">{livraison ? "Saisir la livraison" : "Choisir les produits"}</Bouton></>}>
      {livraison && <p>Pour une livraison que vous n’avez pas commandée dans Feedy : une commande passée par téléphone, un achat au marché.</p>}
      <Selection id="choix-fournisseur" libelle="Fournisseur" valeur={id} onChange={(v) => { setId(v); setErreur(undefined); }} erreur={erreur} aide={avecCatalogue.length < fournisseurs.length ? "Les fournisseurs dont le catalogue est vide ne sont pas proposés." : undefined}>
        <option value="">Choisir un fournisseur</option>
        {avecCatalogue.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
      </Selection>
    </Fenetre>
  );
}

export function AchatsACommander() {
  const { base } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [etat, recharger] = useCharge(() => api<Proposition>("GET", `${base}/achats/proposition`), [base]);
  const [occupe, setOccupe] = useState<string | null>(null);

  if (etat.phase === "erreur") return <><Tete titre="Achats" /><Onglets nom="Achats" liste={ONGLETS_ACHATS} courant="/achats/a-commander" /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  const p = etat.phase === "pret" ? etat.donnees : null;
  const produits = p ? p.fournisseurs.reduce((s, f) => s + f.lignes.length, 0) + p.sansFournisseur.length : 0;
  const preparer = async (f: Proposition["fournisseurs"][number]) => {
    setOccupe(f.fournisseurId);
    try {
      const { id } = await api<{ id: string }>("POST", `${base}/achats/commandes`, { fournisseurId: f.fournisseurId, lignes: f.lignes.map((l) => ({ ingredientId: l.ingredientId, quantite: l.quantite })) });
      dire(`La commande pour ${f.nom} est préparée. Vérifiez-la, puis passez-la.`);
      aller(`/achats/commandes/${id}`);
    } catch (e) { dire(messageDe(e), { alerte: true }); setOccupe(null); }
  };

  return (
    <>
      <Tete titre="Achats" sous={!p ? "Chargement de la proposition" : produits === 0 ? "Rien à commander pour l’instant" : `${produits} ${produits > 1 ? "ingrédients" : "ingrédient"} à recommander`} />
      <Onglets nom="Achats" liste={ONGLETS_ACHATS} courant="/achats/a-commander" />

      {!p ? <Squelette quoi="de la proposition" /> : produits === 0 ? (
        <Vide icone={Lightbulb} pastel={3} titre="Rien à commander pour l’instant" actions={<Link className="fd-btn fd-btn--small" to="/stocks">Régler les seuils dans les Stocks</Link>}>
          Feedy propose de commander un ingrédient suivi dès que son stock atteint son seuil d’alerte. Aucun n’y est aujourd’hui. Un ingrédient sans seuil n’est jamais proposé.
        </Vide>
      ) : (
        <div className="st-col st-bloc st-etroit">
          <p className="fd-caption">D’après votre stock, vos seuils et vos ventes des {p.joursObserves} derniers jours. Chaque ingrédient est proposé chez le fournisseur le moins cher, en conditionnements entiers.</p>
          {p.fournisseurs.map((f) => (
            <section className="fd-card" key={f.fournisseurId} aria-label={`Commande proposée chez ${f.nom}`}>
              <div className="fd-section-header"><h2>{f.nom}</h2><span className="fd-amount">{ecrireMontant(f.total)}</span></div>
              <div role="list">
                {f.lignes.map((l) => (
                  <div className="fd-row st-ing" role="listitem" key={l.ingredientId}>
                    <span className="fd-row-main">
                      <span className="fd-row-title st-titre-souple">{l.quantite} × {l.conditionnement} de {minuscule(l.nom)}</span>
                      <span className="fd-row-sub">Il reste {ecrireQuantite(l.stock, l.unite)}, seuil à {ecrireQuantite(l.seuil, l.unite)}, besoin d’environ {ecrireQuantite(l.besoin, l.unite)}</span>
                    </span>
                    <span className="fd-row-end">{ecrireMontant(l.total)}</span>
                  </div>
                ))}
              </div>
              {f.sousLeMinimum && <p className="st-note"><span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Sous le minimum de commande de {ecrireMontant(f.minimum)}</span></p>}
              <div className="st-line st-bloc"><Bouton classe="fd-btn--inline" occupe={occupe === f.fournisseurId} disabled={occupe !== null} onClick={() => void preparer(f)}>Préparer cette commande</Bouton></div>
            </section>
          ))}
          {p.sansFournisseur.length > 0 && (
            <section aria-label="Ingrédients sans fournisseur">
              <h2 className="fd-section-title">Sans fournisseur</h2>
              <div role="list">
                {p.sansFournisseur.map((l) => (
                  <div className="fd-row st-ing" role="listitem" key={l.ingredientId}>
                    <span className="fd-row-main">
                      <span className="fd-row-title st-titre-souple">{l.nom}</span>
                      <span className="fd-row-sub">Il reste {ecrireQuantite(l.stock, l.unite)}, seuil à {ecrireQuantite(l.seuil, l.unite)}, besoin d’environ {ecrireQuantite(l.besoin, l.unite)}</span>
                    </span>
                  </div>
                ))}
              </div>
              <p className="fd-caption st-note">Aucun fournisseur ne propose ces ingrédients. <Link className="st-lien" to="/achats/fournisseurs">Ajoutez-les au catalogue d’un fournisseur</Link> pour les commander.</p>
            </section>
          )}
          <p className="fd-caption">Montants hors taxes. Les réservations et les prévisions n’entrent pas encore dans ce calcul.</p>
        </div>
      )}
    </>
  );
}
