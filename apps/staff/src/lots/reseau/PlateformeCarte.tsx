/** La carte d'une plateforme (A06) : quels plats elle propose et à quel prix. Le prix des autres plateformes et de la salle ne bouge pas. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { ArrowLeft, Plus, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api, messageDe, type Plat } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, EchecReseau, NBSP, Refus, saisieMontant } from "./commun";
import type { PlateformeVue, PlatDePlateforme } from "./formes";
import "./reseau.css";

const RAISONS: Record<string, string> = { epuise: "Épuisé aujourd’hui", "hors-horaire": "Hors de ses horaires", masque: "Masqué dans la Carte", desactive: "Désactivé dans la Carte" };

export function PlateformeCarte() {
  const { plateformeId = "" } = useParams();
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [plateformes, carte, plats] = await Promise.all([api<PlateformeVue[]>("GET", `${base}/plateformes`), api<PlatDePlateforme[]>("GET", `${base}/plateformes/${plateformeId}/carte`), api<Plat[]>("GET", `${base}/carte`).catch(() => [] as Plat[])]);
    return { plateforme: plateformes.find((p) => p.id === plateformeId) ?? null, carte, plats };
  }, [base, plateformeId]);
  const [ajout, setAjout] = useState("");
  const [occupe, setOccupe] = useState<string | null>(null);
  const [saisies, setSaisies] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const retour = <Link className="fd-btn fd-btn--small fd-btn--secondary st-debut" to="/plateformes?onglet=plateformes"><Ic i={ArrowLeft} />Toutes les plateformes</Link>;

  if (etat.phase === "erreur") return <><Tete titre="Carte d’une plateforme" />{retour}<EchecReseau erreur={etat.erreur} recharger={recharger} quoi="la carte de cette plateforme" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Carte d’une plateforme" /><Attente quoi="de la carte" /></>;
  const { plateforme, carte, plats } = etat.donnees, gere = peut("plateformes.gerer");
  if (!plateforme) return <><Tete titre="Carte d’une plateforme" />{retour}<Vide icone={UtensilsCrossed} pastel={6} titre="Cette plateforme n’existe pas ici">Elle a peut-être été retirée. Revenez à la liste des plateformes.</Vide></>;
  const libres = plats.filter((p) => !carte.some((c) => c.platId === p.id));

  const regler = async (platId: string, corps: { prix?: number; propose?: boolean }, fait: string) => {
    setOccupe(platId); setRefus(null);
    try { await api("PUT", `${base}/plateformes/${plateformeId}/plats/${platId}`, corps); await recharger(); setSaisies((s) => { const n = { ...s }; delete n[platId]; return n; }); dire(fait); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe(null); }
  };
  const enregistrerPrix = (c: PlatDePlateforme) => {
    let prix: number;
    try { prix = lireMontant(saisies[c.platId] ?? ""); if (prix < 0) throw new Error(); } catch { setRefus(`Le prix de « ${c.nom} » n’est pas lisible. Écrivez un montant en euros, par exemple 14,50.`); return; }
    void regler(c.platId, { prix }, `Le prix de « ${c.nom} » sur ${plateforme.libelle} est enregistré.`);
  };
  return (
    <>
      <Tete titre={`Carte de ${plateforme.libelle}`} sous="Les plats proposés sur cette plateforme et leurs prix" />
      {retour}
      <div className="st-col st-col--large st-bloc">
        {plateforme.simulee && <p className="fd-caption">Plateforme simulée : aucune vraie plateforme ne reçoit cette carte.</p>}
        <p className="fd-caption">Un plat épuisé ou en rupture d’ingrédient est retiré de la plateforme tout seul, et remis dès qu’il revient. Ici, vous choisissez ce qu’elle propose et à quel prix.</p>
        <Refus>{refus}</Refus>
        {gere && libres.length > 0 && (
          <div className="rs-ligne-plat">
            <div className="fd-field"><label htmlFor="pc-ajout">Proposer un plat de la Carte</label>
              <select className="fd-input" id="pc-ajout" value={ajout} onChange={(e) => setAjout(e.target.value)}><option value="">Choisir un plat</option>{libres.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select>
            </div>
            <span /><span />
            <Bouton classe="fd-btn--small" disabled={!ajout} occupe={occupe === ajout} onClick={() => void regler(ajout, { propose: true }, "Le plat est proposé sur la plateforme, à son prix de livraison.").then(() => setAjout(""))}><Ic i={Plus} />Proposer</Bouton>
          </div>
        )}
        {carte.length === 0 ? (
          <Vide icone={UtensilsCrossed} pastel={3} titre="Aucun plat proposé">{gere ? "Choisissez un plat de votre Carte ci-dessus pour le proposer sur cette plateforme." : "Cette plateforme ne propose encore aucun plat."}</Vide>
        ) : (
          <div role="list" aria-label="Plats de la plateforme">
            {carte.map((c) => {
              const saisie = saisies[c.platId], modifie = saisie !== undefined && saisie !== saisieMontant(c.prix);
              return (
                <div className="fd-row rs-row" role="listitem" key={c.platId}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{c.nom} {!c.propose ? <span className="fd-tag">Retiré de la plateforme</span> : c.enVente ? <span className="fd-tag fd-tag--positive">En vente</span> : <span className="fd-tag fd-tag--warning">Indisponible</span>}</span>
                    <span className="fd-row-sub st-sub-souple">Prix en livraison dans la Carte : {ecrireMontant(c.prixLivraisonCarte)}.{c.propose && !c.enVente && c.raison ? ` ${RAISONS[c.raison] ?? c.raison}.` : ""}</span>
                  </span>
                  {gere ? (
                    <span className="rs-actions">
                      <span className="fd-field">
                        <label className="fd-caption" htmlFor={`prix-${c.platId}`}>Prix{NBSP}(€)</label>
                        <input className="fd-input" id={`prix-${c.platId}`} inputMode="decimal" autoComplete="off" value={saisie ?? saisieMontant(c.prix)} onChange={(e) => setSaisies((s) => ({ ...s, [c.platId]: e.target.value }))} />
                      </span>
                      {modifie && <Bouton classe="fd-btn--small" occupe={occupe === c.platId} onClick={() => enregistrerPrix(c)}>Enregistrer le prix</Bouton>}
                      <Bouton classe="fd-btn--small fd-btn--secondary" occupe={occupe === c.platId && !modifie} onClick={() => void regler(c.platId, { propose: !c.propose }, c.propose ? `« ${c.nom} » est retiré de la plateforme.` : `« ${c.nom} » est de nouveau proposé.`)}>{c.propose ? "Retirer de la plateforme" : "Proposer de nouveau"}</Bouton>
                    </span>
                  ) : <span className="fd-row-end">{ecrireMontant(c.prix)}</span>}
                </div>
              );
            })}
          </div>
        )}
        {!gere && <p className="fd-caption">Votre rôle permet de voir cette carte, pas de la changer.</p>}
      </div>
    </>
  );
}
