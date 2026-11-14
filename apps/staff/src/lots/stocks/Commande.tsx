/** Achats : une commande, de bout en bout. Le brouillon, la commande passée et son texte à envoyer, la réception de la livraison, la facture. */
import { ecrireMontant } from "@feedy/core";
import { Ban, Check, CircleX, ClipboardCopy, Mail, PackageCheck, Receipt, Send, ShoppingCart, TrendingUp, TriangleAlert } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Confirmer, ecrireMoment, Squelette } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, minuscule, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { EtatCommandeVu } from "./AchatsCommandes";
import { Echec, ERREUR_MONTANT, ecrireJour, ecrireQuantite, lireEntier, lireMontantSaisi, montantSaisi, Refus, Selection } from "./commun";
import type { Commande, Fournisseur, LigneCommande, Offre, Unite } from "./types";

const FIL = <><Link to="/achats">Achats, commandes</Link></>;
const ERREUR_NOMBRE = "Écrivez un nombre entier de conditionnements.";

// ---------- Préparer une commande, ou saisir une livraison sans commande

/** Une ligne à remplir : un produit du catalogue (ou une ligne déjà sur la commande) et le nombre de conditionnements. */
interface LigneSaisie { ingredientId: string; ingredient: string; conditionnement: string; facteur: number; prix: number; reference: string | null; unite: Unite | null; quantite: string }
const depuisOffre = (o: Offre): LigneSaisie => ({ ingredientId: o.ingredientId, ingredient: o.ingredient, conditionnement: o.conditionnement, facteur: o.facteur, prix: o.prix, reference: o.reference, unite: o.unite, quantite: "" });

/** Une nouvelle commande (« nouvelle ») ou une livraison non commandée (« livraison »), chez le fournisseur donné dans l'adresse. */
export function CommandeNouvelle({ livraison = false }: { livraison?: boolean }) {
  const { base } = useEtablissement();
  const [params] = useSearchParams();
  const fournisseurId = params.get("fournisseur");
  const [etat, recharger] = useCharge(async () => (await api<Fournisseur[]>("GET", `${base}/achats/fournisseurs`)).find((f) => f.id === fournisseurId) ?? null, [base, fournisseurId]);
  const titre = livraison ? "Livraison sans commande" : "Nouvelle commande";

  if (etat.phase === "erreur") return <><Tete titre={titre} sous={FIL} /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre={titre} sous={FIL} /><Squelette quoi="du catalogue" /></>;
  if (!etat.donnees) return (
    <>
      <Tete titre={titre} sous={FIL} />
      <Vide icone={ShoppingCart} pastel={6} titre="Choisissez d’abord un fournisseur" actions={<Link className="fd-btn fd-btn--inline" to="/achats/fournisseurs">Ouvrir les fournisseurs</Link>}>
        Une commande se prépare depuis la fiche d’un fournisseur, ou depuis la liste des commandes.
      </Vide>
    </>
  );
  return <Editeur key={`${fournisseurId}-${livraison}`} mode={livraison ? "livraison" : "nouvelle"} fournisseur={etat.donnees} recharger={recharger} />;
}

function Editeur({ mode, fournisseur, commande, recharger }: { mode: "nouvelle" | "livraison" | "brouillon"; fournisseur: Pick<Fournisseur, "id" | "nom" | "minimum"> & { catalogue: Offre[] }; commande?: Commande; recharger: () => Promise<void> }) {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  // d'abord les lignes de la commande, puis le reste du catalogue, à zéro
  const [lignes, setLignes] = useState<LigneSaisie[]>(() => [
    ...(commande?.lignes ?? []).map((l) => ({ ingredientId: l.ingredientId, ingredient: l.ingredient, conditionnement: l.conditionnement, facteur: l.facteur, prix: l.prix, reference: l.reference, unite: fournisseur.catalogue.find((o) => o.ingredientId === l.ingredientId)?.unite ?? null, quantite: String(l.quantite) })),
    ...fournisseur.catalogue.filter((o) => !commande?.lignes.some((l) => l.ingredientId === o.ingredientId)).map(depuisOffre),
  ]);
  const [note, setNote] = useState(commande?.note ?? "");
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState<null | "enregistrer" | "passer">(null);
  const [annuler, setAnnuler] = useState(false);
  const livraison = mode === "livraison";
  const peutAgir = livraison ? peut("achats.recevoir") : peut("achats.commander");

  const nombre = (l: LigneSaisie) => { const v = lireEntier(l.quantite); return v === "erreur" || v === null ? 0 : v; };
  const total = lignes.reduce((s, l) => s + nombre(l) * l.prix, 0);
  const choisies = lignes.filter((l) => nombre(l) > 0);

  /** Vérifie la saisie et rend les lignes à envoyer, ou null s'il faut corriger. */
  const verifier = () => {
    const err: Record<string, string> = {};
    for (const l of lignes) if (lireEntier(l.quantite) === "erreur") err[l.ingredientId] = ERREUR_NOMBRE;
    setErreurs(err);
    if (Object.keys(err).length) { setRefus("Corrigez les quantités signalées ci-dessous."); return null; }
    if (choisies.length === 0) { setRefus(livraison ? "Indiquez la quantité reçue d’au moins un produit." : "Indiquez la quantité d’au moins un produit."); return null; }
    setRefus(null);
    return choisies;
  };
  const corps = (ls: LigneSaisie[]) => ls.map((l) => ({ ingredientId: l.ingredientId, quantite: nombre(l), conditionnement: l.conditionnement, facteur: l.facteur, prix: l.prix, reference: l.reference }));

  const enregistrer = async (e?: FormEvent, puisPasser = false) => {
    e?.preventDefault();
    const ls = verifier();
    if (!ls) return;
    setOccupe(puisPasser ? "passer" : "enregistrer");
    try {
      if (livraison) {
        const recue = await api<Commande>("POST", `${base}/achats/livraisons`, { fournisseurId: fournisseur.id, lignes: ls.map((l) => ({ ingredientId: l.ingredientId, recue: nombre(l), conditionnement: l.conditionnement, facteur: l.facteur, prix: l.prix, reference: l.reference })) });
        dire("La livraison est entrée en stock. Les prix d’achat sont à jour.");
        aller(`/achats/commandes/${recue.id}`, { replace: true, state: { retours: recue.retours ?? [] } });
        return;
      }
      let id = commande?.id;
      if (id) await api("PATCH", `${base}/achats/commandes/${id}`, { lignes: corps(ls), note });
      else id = (await api<{ id: string }>("POST", `${base}/achats/commandes`, { fournisseurId: fournisseur.id, lignes: corps(ls), note })).id;
      if (puisPasser) {
        await api("POST", `${base}/achats/commandes/${id}/passer`);
        dire("La commande est passée. Il reste à envoyer son texte au fournisseur.");
      } else dire("Le brouillon est enregistré. Vous pouvez encore le changer.");
      if (commande) await recharger(); else aller(`/achats/commandes/${id}`, { replace: true });
    } catch (x) { setRefus(messageDe(x)); } finally { setOccupe(null); }
  };

  const titre = mode === "brouillon" ? `Commande n° ${commande!.numero}` : livraison ? "Livraison sans commande" : "Nouvelle commande";
  return (
    <>
      <form onSubmit={enregistrer} noValidate>
        <Tete titre={titre} sous={<><Link to="/achats">Achats, commandes</Link>, {fournisseur.nom}</>}>
          {mode === "brouillon" && <EtatCommandeVu etat="brouillon" />}
          <Link className="fd-btn fd-btn--small" to="/achats">{mode === "brouillon" ? "Revenir aux commandes" : "Annuler"}</Link>
          {peutAgir && (livraison
            ? <Bouton type="submit" classe="fd-btn--inline" occupe={occupe === "enregistrer"} disabled={occupe !== null}><Ic i={PackageCheck} />Valider la réception</Bouton>
            : <>
              <Bouton type="submit" classe="fd-btn--small" occupe={occupe === "enregistrer"} disabled={occupe !== null}>Enregistrer le brouillon</Bouton>
              <Bouton classe="fd-btn--inline" occupe={occupe === "passer"} disabled={occupe !== null} onClick={() => void enregistrer(undefined, true)}><Ic i={Send} />Passer la commande</Bouton>
            </>)}
        </Tete>

        {refus && (
          <div className="fd-banner fd-banner--alert st-banner" role="alert">
            <Ic i={CircleX} />
            <div className="fd-banner-main"><b>{livraison ? "La livraison n’est pas enregistrée." : "La commande n’est pas enregistrée."}</b><span>{refus}</span></div>
          </div>
        )}

        <div className="st-cols">
          <div className="st-col">
            <div>
              <h2 className="fd-section-title st-bloc-titre">{livraison ? "Ce qui est arrivé" : "Produits à commander"}</h2>
              <div role="list" aria-label={`Catalogue de ${fournisseur.nom}`}>
                {lignes.map((l) => (
                  <div className="fd-row sk-ligne" role="listitem" key={l.ingredientId}>
                    <span className="fd-row-main">
                      <span className="fd-row-title st-titre-souple">{l.ingredient}</span>
                      <span className="fd-row-sub st-sub-souple">{l.conditionnement}{l.unite && ` (${ecrireQuantite(l.facteur, l.unite)})`} à {ecrireMontant(l.prix)}{l.reference && `, réf. ${l.reference}`}</span>
                    </span>
                    <span className="sk-ligne-nombre">
                      <Champ id={`cmd-${l.ingredientId}`} libelle={`${livraison ? "Reçu" : "Nombre"} : ${l.conditionnement} de ${minuscule(l.ingredient)}`} classe="sk-champ-nu" valeur={l.quantite} erreur={erreurs[l.ingredientId]} disabled={!peutAgir}
                        onChange={(v) => setLignes((ls) => ls.map((x) => (x.ingredientId === l.ingredientId ? { ...x, quantite: v } : x)))} inputMode="numeric" autoComplete="off" placeholder="0" />
                    </span>
                    <span className="fd-row-end sk-montant">{nombre(l) > 0 ? ecrireMontant(nombre(l) * l.prix) : ""}</span>
                  </div>
                ))}
              </div>
              <p className="fd-caption st-note">Indiquez un nombre de conditionnements. {livraison ? "Les prix sont ceux du catalogue : s’ils ont changé, modifiez-les d’abord dans le catalogue du fournisseur." : "Pour commander un produit qui n’est pas dans la liste, ajoutez-le d’abord au catalogue du fournisseur."}</p>
            </div>
            {!livraison && (
              <div className="fd-field">
                <label htmlFor="cmd-note">Message pour le fournisseur (facultatif)</label>
                <textarea className="fd-input" id="cmd-note" value={note} onChange={(e) => setNote(e.target.value)} disabled={!peutAgir} placeholder="Ex. Livraison avant 10 h, par la cour." />
              </div>
            )}
          </div>

          <div className="st-col">
            <div className="fd-card">
              <h2 className="fd-card-title st-bloc-titre">{livraison ? "Livraison" : "Commande"}</h2>
              <div className="fd-sum"><span>Produits</span><span>{choisies.length}</span></div>
              <div className="fd-sum fd-sum--total"><span>Total hors taxes</span><b>{ecrireMontant(total)}</b></div>
              {!livraison && fournisseur.minimum > 0 && (total < fournisseur.minimum
                ? <p className="st-note"><span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Sous le minimum de {ecrireMontant(fournisseur.minimum)}</span></p>
                : <p className="fd-caption st-note">Minimum de commande : {ecrireMontant(fournisseur.minimum)}.</p>)}
              {livraison && <p className="fd-caption st-note">À la validation, ces produits entrent en stock et leur prix devient le dernier prix d’achat.</p>}
            </div>
            {mode === "brouillon" && peutAgir && <button type="button" className="fd-btn fd-btn--small st-danger st-debut" onClick={() => setAnnuler(true)}><Ic i={Ban} />Annuler la commande</button>}
          </div>
        </div>
      </form>
      {annuler && commande && <FenetreAnnuler commande={commande} recharger={recharger} onFermer={() => setAnnuler(false)} />}
    </>
  );
}

function FenetreAnnuler({ commande, recharger, onFermer }: { commande: Commande; recharger: () => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const dire = useDire();
  return (
    <Confirmer titre={`Annuler la commande n° ${commande.numero} ?`} bouton="Annuler la commande" onFermer={onFermer}
      faire={async () => { await api("POST", `${base}/achats/commandes/${commande.id}/annuler`); await recharger(); dire(`La commande n° ${commande.numero} est annulée.`); }}>
      {commande.etat === "passee" ? `Si vous l’avez déjà envoyée à ${commande.fournisseur.nom}, prévenez-le : Feedy ne le fait pas pour vous. ` : ""}Une commande annulée reste dans la liste, mais ne se reprend pas.
    </Confirmer>
  );
}

// ---------- Une commande existante

export function CommandeFiche() {
  const { commandeId } = useParams();
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(async () => {
    const commande = await api<Commande>("GET", `${base}/achats/commandes/${commandeId}`).catch((e) => { if (e instanceof ErreurApi && (e.statut === 404 || e.statut === 400)) return null; throw e; });
    // le catalogue sert à compléter un brouillon et à ajouter ce qui arrive sans avoir été commandé
    const fournisseurs = commande ? await api<Fournisseur[]>("GET", `${base}/achats/fournisseurs`) : [];
    return { commande, catalogue: fournisseurs.find((f) => f.id === commande?.fournisseur.id)?.catalogue ?? [] };
  }, [base, commandeId]);

  if (etat.phase === "erreur") return <><Tete titre="Commande" sous={FIL} /><Echec erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre="Commande" sous={FIL} /><Squelette quoi="de la commande" /></>;
  const { commande, catalogue } = etat.donnees;
  if (!commande) return (
    <>
      <Tete titre="Commande introuvable" sous={FIL} />
      <Vide icone={ShoppingCart} pastel={6} titre="Cette commande n’existe pas" actions={<Link className="fd-btn fd-btn--inline" to="/achats">Revenir aux commandes</Link>}>
        Vérifiez l’adresse, ou retrouvez la commande dans la liste.
      </Vide>
    </>
  );
  if (commande.etat === "brouillon") return <Editeur key={commande.id} mode="brouillon" fournisseur={{ ...commande.fournisseur, catalogue }} commande={commande} recharger={recharger} />;
  return <Suivi key={`${commande.id}-${commande.etat}`} commande={commande} catalogue={catalogue} recharger={recharger} />;
}

/** Une commande passée, reçue ou annulée : son texte à envoyer, sa réception, ses écarts, sa facture. */
function Suivi({ commande: c, catalogue, recharger }: { commande: Commande; catalogue: Offre[]; recharger: () => Promise<void> }) {
  const { peut } = useEtablissement();
  const dire = useDire();
  const etatNav = useLocation().state as { retours?: string[] } | null;
  const [retours, setRetours] = useState<string[]>(etatNav?.retours ?? []);
  const [mode, setMode] = useState<"vue" | "reception">("vue");
  const [fenetre, setFenetre] = useState<null | "annuler" | "facture">(null);
  const peutCommander = peut("achats.commander"), peutRecevoir = peut("achats.recevoir");

  const copier = async () => {
    try { await navigator.clipboard.writeText(`${c.message.objet}\n\n${c.message.texte}`); dire("Le texte de la commande est copié. Collez-le dans votre e-mail."); }
    catch { dire("Le texte n’a pas pu être copié. Sélectionnez-le à la main, puis copiez-le.", { alerte: true }); }
  };
  const quand = c.etat === "recue" && c.recueLe ? `reçue ${minuscule(ecrireMoment(c.recueLe))}` : c.etat === "passee" && c.passeeLe ? `passée ${minuscule(ecrireMoment(c.passeeLe))}` : `préparée ${minuscule(ecrireMoment(c.creeLe))}`;

  if (mode === "reception") return <Reception commande={c} catalogue={catalogue} onAnnuler={() => setMode("vue")} fait={async (r) => { setRetours(r); await recharger(); }} />;

  return (
    <>
      <Tete titre={`${c.sansCommande ? "Livraison" : "Commande"} n° ${c.numero}`} sous={<><Link to="/achats">Achats, commandes</Link>, {c.fournisseur.nom}, {quand}</>}>
        <EtatCommandeVu etat={c.etat} sansCommande={c.sansCommande} />
        {c.etat === "passee" && peutCommander && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("annuler")}>Annuler la commande</button>}
        {c.etat === "passee" && peutRecevoir && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setMode("reception")}><Ic i={PackageCheck} />Réceptionner la livraison</button>}
      </Tete>

      {c.etat === "annulee" && <div className="fd-banner st-banner"><Ic i={Ban} /><div className="fd-banner-main"><b>Cette commande est annulée.</b><span>Rien n’est entré en stock. Pour recommander, préparez une nouvelle commande.</span></div></div>}
      {c.etat === "recue" && c.ecarts.length === 0 && <div className="fd-banner fd-banner--positive st-banner"><Ic i={Check} /><div className="fd-banner-main"><b>La livraison est entrée en stock.</b><span>{c.sansCommande ? "Les prix d’achat sont à jour." : "Elle correspond à la commande. Les prix d’achat sont à jour."}</span></div></div>}
      {c.ecarts.length > 0 && (
        <div className="fd-banner fd-banner--warning st-banner" role="status">
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main">
            <b>{c.ecarts.length > 1 ? `${c.ecarts.length} écarts à vérifier avec ${c.fournisseur.nom}.` : `Un écart à vérifier avec ${c.fournisseur.nom}.`}</b>
            <ul className="sk-liste">{c.ecarts.map((e, n) => <li key={n}>{e.message}</li>)}</ul>
          </div>
        </div>
      )}
      {c.hausses.length > 0 && (
        <div className="fd-banner fd-banner--warning st-banner" role="status">
          <Ic i={TrendingUp} />
          <div className="fd-banner-main">
            <b>{c.hausses.length > 1 ? "Des prix ont augmenté à cette livraison." : "Un prix a augmenté à cette livraison."}</b>
            <ul className="sk-liste">{c.hausses.map((h, n) => <li key={n}>{h.message}</li>)}</ul>
            <span>Le coût des plats concernés est à jour dans les Fiches techniques.</span>
          </div>
        </div>
      )}
      {retours.map((r) => <div className="fd-banner st-banner" role="status" key={r}><Ic i={PackageCheck} /><div className="fd-banner-main"><b>{r}</b></div></div>)}

      <div className="st-cols">
        <div className="st-col st-col--large">
          {c.etat === "passee" && (
            <div>
              <div className="fd-section-header">
                <h2>Texte à envoyer à {c.fournisseur.nom}</h2>
                <button type="button" className="fd-btn fd-btn--small" onClick={() => void copier()}><Ic i={ClipboardCopy} />Copier le texte</button>
              </div>
              <div className="fd-card st-bloc">
                <p className="sk-objet"><span className="fd-caption">Objet</span> <b>{c.message.objet}</b></p>
                <pre className="sk-texte">{c.message.texte}</pre>
              </div>
              <p className="fd-caption st-note">Feedy n’envoie pas la commande : copiez ce texte dans votre e-mail, ou lisez-le au téléphone.
                {c.fournisseur.email && <> <a className="st-lien" href={`mailto:${c.fournisseur.email}?subject=${encodeURIComponent(c.message.objet)}&body=${encodeURIComponent(c.message.texte)}`}><Ic i={Mail} /> Ouvrir un e-mail pour {c.fournisseur.email}</a></>}
              </p>
            </div>
          )}
          <div>
            <h2 className="fd-section-title st-bloc-titre">{c.etat === "recue" ? "Ce qui est arrivé" : "Produits commandés"}</h2>
            <div role="list" aria-label="Lignes de la commande">
              {c.lignes.map((l) => <LigneLue key={l.id} ligne={l} recue={c.etat === "recue"} sansCommande={c.sansCommande} />)}
            </div>
          </div>
        </div>

        <div className="st-col">
          <div className="fd-card">
            <h2 className="fd-card-title st-bloc-titre">Montants hors taxes</h2>
            {!c.sansCommande && <div className={`fd-sum${c.etat === "recue" ? "" : " fd-sum--total"}`}><span>Commandé</span>{c.etat === "recue" ? <span>{ecrireMontant(c.total)}</span> : <b>{ecrireMontant(c.total)}</b>}</div>}
            {c.totalRecu !== null && <div className="fd-sum fd-sum--total"><span>Reçu</span><b>{ecrireMontant(c.totalRecu)}</b></div>}
            {c.etat === "passee" && c.sousLeMinimum && <p className="st-note"><span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Sous le minimum de {ecrireMontant(c.fournisseur.minimum)}</span></p>}
            {c.fournisseur.telephone && c.etat === "passee" && <p className="fd-caption st-note">Téléphone de {c.fournisseur.nom} : {c.fournisseur.telephone}</p>}
            {c.note && <p className="fd-caption st-note">Votre message : {c.note}</p>}
          </div>
          {c.etat === "recue" && (
            <div className="fd-card">
              <h2 className="fd-card-title st-bloc-titre">Facture du fournisseur</h2>
              {c.facture ? (
                <>
                  <div className="fd-sum"><span>Numéro</span><span>{c.facture.numero}</span></div>
                  <div className="fd-sum"><span>Date</span><span>{ecrireJour(c.facture.date)}</span></div>
                  <div className="fd-sum fd-sum--total"><span>Montant hors taxes</span><b>{ecrireMontant(c.facture.montant)}</b></div>
                </>
              ) : <p className="fd-caption st-note">La facture n’est pas encore saisie. Quand elle arrive, notez son numéro et son montant : Feedy la compare à ce qui a été reçu.</p>}
              {peutRecevoir && <button type="button" className="fd-btn fd-btn--small st-bloc" onClick={() => setFenetre("facture")}><Ic i={Receipt} />{c.facture ? "Corriger la facture" : "Saisir la facture"}</button>}
            </div>
          )}
        </div>
      </div>

      {fenetre === "annuler" && <FenetreAnnuler commande={c} recharger={recharger} onFermer={() => setFenetre(null)} />}
      {fenetre === "facture" && <FenetreFacture commande={c} recharger={recharger} onFermer={() => setFenetre(null)} />}
    </>
  );
}

function LigneLue({ ligne: l, recue, sansCommande }: { ligne: LigneCommande; recue: boolean; sansCommande: boolean }) {
  const prixRecu = l.prixRecu ?? l.prix;
  return (
    <div className="fd-row st-ing" role="listitem">
      <span className="fd-row-main">
        <span className="fd-row-title st-titre-souple">{l.ingredient}
          {recue && !sansCommande && l.recue !== null && l.recue !== l.quantite && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />{l.quantite === 0 ? "Non commandé" : l.recue === 0 ? "Non livré" : "Quantité différente"}</span>}
          {recue && l.recue !== null && l.recue > 0 && l.prixPrecedent !== null && prixRecu > l.prixPrecedent && <span className="fd-tag fd-tag--warning"><Ic i={TrendingUp} />Prix en hausse</span>}
        </span>
        <span className="fd-row-sub st-sub-souple">
          {recue
            ? `${sansCommande || l.quantite === 0 ? "" : `${l.quantite} × ${l.conditionnement} commandé, `}${l.recue ?? 0} × ${l.conditionnement} reçu à ${ecrireMontant(prixRecu)}${prixRecu !== l.prix && !sansCommande && l.quantite > 0 ? ` (${ecrireMontant(l.prix)} attendu)` : ""}`
            : `${l.quantite} × ${l.conditionnement} à ${ecrireMontant(l.prix)}${l.reference ? `, réf. ${l.reference}` : ""}`}
        </span>
      </span>
      <span className="fd-row-end">{ecrireMontant(recue ? (l.recue ?? 0) * prixRecu : l.quantite * l.prix)}</span>
    </div>
  );
}

/** La réception : pour chaque ligne, ce qui est arrivé et à quel prix. Ce qui manque devient un écart. */
function Reception({ commande: c, catalogue, fait, onAnnuler }: { commande: Commande; catalogue: Offre[]; fait: (retours: string[]) => Promise<void>; onAnnuler: () => void }) {
  const { base } = useEtablissement();
  const dire = useDire();
  // par défaut, tout est arrivé comme commandé : on ne corrige que ce qui diffère
  const [recues, setRecues] = useState<Record<string, { recue: string; prix: string }>>(() => Object.fromEntries(c.lignes.map((l) => [l.id, { recue: String(l.quantite), prix: montantSaisi(l.prix) }])));
  const [ajouts, setAjouts] = useState<{ offre: Offre; recue: string }[]>([]);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const possibles = catalogue.filter((o) => !c.lignes.some((l) => l.ingredientId === o.ingredientId) && !ajouts.some((a) => a.offre.ingredientId === o.ingredientId));

  const valider = async (e: FormEvent) => {
    e.preventDefault();
    const err: Record<string, string> = {};
    const lignes = c.lignes.map((l) => {
      const s = recues[l.id]!, n = lireEntier(s.recue), p = lireMontantSaisi(s.prix);
      if (n === "erreur" || n === null) err[`r-${l.id}`] = n === null ? "Indiquez ce qui est arrivé (0 si rien n’est arrivé)." : ERREUR_NOMBRE;
      if (p === "erreur" || p === null) err[`p-${l.id}`] = ERREUR_MONTANT;
      return { ligneId: l.id, recue: n as number, ...(p !== l.prix && { prix: p as number }) };
    });
    const plus = ajouts.map((a) => {
      const n = lireEntier(a.recue);
      if (n === "erreur" || n === null || n < 1) err[`a-${a.offre.ingredientId}`] = ERREUR_NOMBRE;
      return { ingredientId: a.offre.ingredientId, recue: n as number };
    });
    setErreurs(err);
    if (Object.keys(err).length) { setRefus("Corrigez les champs signalés ci-dessous."); return; }
    setRefus(null); setOccupe(true);
    try {
      const r = await api<Commande>("POST", `${base}/achats/commandes/${c.id}/reception`, { lignes, ...(plus.length && { ajouts: plus }) });
      dire(r.ecarts.length ? "La livraison est entrée en stock. Des écarts sont à vérifier." : "La livraison est entrée en stock. Les prix d’achat sont à jour.");
      await fait(r.retours ?? []);
    } catch (x) { setRefus(messageDe(x)); setOccupe(false); }
  };
  const regler = (id: string, champ: "recue" | "prix", v: string) => setRecues((r) => ({ ...r, [id]: { ...r[id]!, [champ]: v } }));

  return (
    <form onSubmit={valider} noValidate>
      <Tete titre={`Réception de la commande n° ${c.numero}`} sous={<><Link to="/achats">Achats, commandes</Link>, {c.fournisseur.nom}</>}>
        <button type="button" className="fd-btn fd-btn--small" onClick={onAnnuler}>Annuler</button>
        <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}><Ic i={PackageCheck} />Valider la réception</Bouton>
      </Tete>
      {refus && (
        <div className="fd-banner fd-banner--alert st-banner" role="alert">
          <Ic i={CircleX} />
          <div className="fd-banner-main"><b>La réception n’est pas enregistrée.</b><span>{refus}</span></div>
        </div>
      )}
      <p className="fd-caption st-bloc st-etroit">Tout est rempli comme commandé. Corrigez ce qui diffère du bon de livraison : la quantité arrivée, ou le prix payé. Une commande se reçoit en une fois : ce qui manque est noté comme un écart.</p>

      <div className="st-etroit" role="list" aria-label="Lignes à réceptionner">
        {c.lignes.map((l) => (
          <div className="fd-row sk-ligne" role="listitem" key={l.id}>
            <span className="fd-row-main">
              <span className="fd-row-title st-titre-souple">{l.ingredient}</span>
              <span className="fd-row-sub st-sub-souple">{l.quantite} × {l.conditionnement} commandé à {ecrireMontant(l.prix)}</span>
            </span>
            <span className="sk-ligne-nombre"><Champ id={`rec-${l.id}`} libelle="Reçu" valeur={recues[l.id]!.recue} onChange={(v) => regler(l.id, "recue", v)} erreur={erreurs[`r-${l.id}`]} inputMode="numeric" autoComplete="off" /></span>
            <span className="sk-ligne-prix"><Champ id={`prix-${l.id}`} libelle="Prix payé, en euros" valeur={recues[l.id]!.prix} onChange={(v) => regler(l.id, "prix", v)} erreur={erreurs[`p-${l.id}`]} inputMode="decimal" autoComplete="off" /></span>
          </div>
        ))}
        {ajouts.map((a) => (
          <div className="fd-row sk-ligne" role="listitem" key={a.offre.ingredientId}>
            <span className="fd-row-main">
              <span className="fd-row-title st-titre-souple">{a.offre.ingredient}<span className="fd-tag">Non commandé</span></span>
              <span className="fd-row-sub st-sub-souple">{a.offre.conditionnement} à {ecrireMontant(a.offre.prix)}, au prix du catalogue</span>
            </span>
            <span className="sk-ligne-nombre"><Champ id={`aj-${a.offre.ingredientId}`} libelle="Reçu" valeur={a.recue} erreur={erreurs[`a-${a.offre.ingredientId}`]} inputMode="numeric" autoComplete="off"
              onChange={(v) => setAjouts((x) => x.map((y) => (y.offre.ingredientId === a.offre.ingredientId ? { ...y, recue: v } : y)))} /></span>
            <span className="sk-ligne-prix"><button type="button" className="fd-btn fd-btn--small" aria-label={`Retirer ${a.offre.ingredient} de la réception`} onClick={() => setAjouts((x) => x.filter((y) => y !== a))}>Retirer</button></span>
          </div>
        ))}
      </div>
      {possibles.length > 0 && (
        <div className="st-bloc sk-etroit">
          <Selection id="rec-ajout" libelle="Ajouter un produit arrivé sans avoir été commandé" valeur="" onChange={(id) => { const o = possibles.find((x) => x.ingredientId === id); if (o) setAjouts((x) => [...x, { offre: o, recue: "1" }]); }}>
            <option value="">Choisir un produit du catalogue</option>
            {possibles.map((o) => <option key={o.ingredientId} value={o.ingredientId}>{o.ingredient} ({o.conditionnement})</option>)}
          </Selection>
        </div>
      )}
      <p className="fd-caption st-note st-etroit">À la validation, ce qui est arrivé entre en stock, le prix payé devient le dernier prix d’achat, et les ingrédients en rupture reviennent en vente.</p>
    </form>
  );
}

/** La facture d'une livraison reçue : son numéro, sa date et son montant, comparé à ce qui a été reçu. */
function FenetreFacture({ commande: c, recharger, onFermer }: { commande: Commande; recharger: () => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [numero, setNumero] = useState(c.facture?.numero ?? "");
  const [date, setDate] = useState(c.facture?.date ?? new Date().toLocaleDateString("sv-SE"));
  const [montant, setMontant] = useState(montantSaisi(c.facture?.montant ?? c.totalRecu));
  const [erreurs, setErreurs] = useState<{ numero?: string; date?: string; montant?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const m = lireMontantSaisi(montant);
    const err: typeof erreurs = {};
    if (!numero.trim()) err.numero = "Indiquez le numéro de la facture.";
    if (!date) err.date = "Indiquez la date de la facture.";
    if (m === null) err.montant = "Indiquez le montant hors taxes de la facture."; else if (m === "erreur") err.montant = ERREUR_MONTANT;
    setErreurs(err);
    if (Object.keys(err).length) return;
    setOccupe(true);
    try {
      const r = await api<Commande>("PUT", `${base}/achats/commandes/${c.id}/facture`, { numero: numero.trim(), date, montant: m });
      await recharger();
      dire(r.ecarts.some((e) => e.sorte === "facture") ? "La facture est enregistrée. Son montant diffère de ce qui a été reçu." : "La facture est enregistrée. Elle correspond à la livraison.");
      onFermer();
    } catch (e) {
      const champ = e instanceof ErreurApi && typeof e.detail?.champ === "string" ? e.detail.champ : null;
      setErreurs(champ === "numero" || champ === "date" || champ === "montant" ? { [champ]: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };
  return (
    <Fenetre titre={`Facture de ${c.fournisseur.nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer la facture</Bouton></>}>
      <Champ id="fa-numero" libelle="Numéro de la facture" valeur={numero} onChange={setNumero} erreur={erreurs.numero} autoComplete="off" autoFocus />
      <Champ id="fa-date" libelle="Date de la facture" valeur={date} onChange={setDate} erreur={erreurs.date} type="date" />
      <Champ id="fa-montant" libelle="Montant hors taxes, en euros" valeur={montant} onChange={setMontant} erreur={erreurs.montant} inputMode="decimal" autoComplete="off"
        aide={c.totalRecu !== null ? `La livraison reçue vaut ${ecrireMontant(c.totalRecu)}.` : undefined} />
      <Refus>{erreurs.general}</Refus>
    </Fenetre>
  );
}
