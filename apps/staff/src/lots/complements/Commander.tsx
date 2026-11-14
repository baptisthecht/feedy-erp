/** Commander une formule en salle : choisir la formule, un plat à chaque étape, l'ajouter à la commande ; annuler une formule déjà ajoutée. Écran plein, comme la commande. */
import { ecrireMontant } from "@feedy/core";
import { Ban, ChevronLeft, Plus, UtensilsCrossed, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { api, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, ErreurChamp, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { Squelette } from "../../salle/commun";
import { useEtablissement } from "../../session";
import { Echec, NBSP, Refus } from "./commun";
import type { CommandeLue, FormuleVue, LigneCommande } from "./formes";
import { EtatDeFormule } from "./Formules";

/** Les lignes d'une formule commandée : elles partent ensemble, et s'annulent ensemble. */
interface Commandee { id: string; nom: string; lignes: LigneCommande[]; annulee: boolean; envoyee: boolean; total: number; raison: string | null }
function commandees(lignes: LigneCommande[]): Commandee[] {
  const m = new Map<string, LigneCommande[]>();
  for (const l of lignes) if (l.formuleCommandeeId) m.set(l.formuleCommandeeId, [...(m.get(l.formuleCommandeeId) ?? []), l]);
  return [...m.entries()].map(([id, ls]) => {
    const annulee = ls.every((l) => l.etat === "annulee");
    const vivantes = ls.filter((l) => l.etat !== "annulee");
    return { id, nom: ls[0]?.formuleNom ?? "Formule", lignes: ls, annulee, envoyee: vivantes.some((l) => l.etat !== "a-envoyer" && l.etat !== "a-valider"),
      total: vivantes.reduce((a, l) => a + l.prixUnitaire * l.quantite, 0), raison: annulee ? (ls[0]?.raison ?? null) : null };
  });
}

export function CommanderFormule() {
  const { commandeId = "" } = useParams();
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [formules, commande] = await Promise.all([api<FormuleVue[]>("GET", `${base}/carte/formules`), api<CommandeLue>("GET", `${base}/commandes/${commandeId}`)]);
    return { formules, commande };
  }, [base, commandeId]);
  const [choisie, setChoisie] = useState<string | null>(null);
  const [choix, setChoix] = useState<Record<string, string[]>>({});
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [annuler, setAnnuler] = useState<Commandee | null>(null);

  const retour = <Link className="fd-round" to={`/commandes/${commandeId}`} aria-label="Revenir à la commande"><Ic i={ChevronLeft} /></Link>;
  const entete = (sous?: string) => <header className="fd-screen-top st-top"><div className="st-top-ligne">{retour}<h1 className="st-titre-nu">{sous ?? "Ajouter une formule"}</h1></div></header>;
  if (etat.phase === "erreur") return <><main className="fd-sheet st-plein-feuille"><div className="st-line"><Link className="fd-btn fd-btn--small" to="/service"><Ic i={ChevronLeft} />Revenir au service</Link></div><Echec erreur={etat.erreur} recharger={recharger} quoi="les formules" /></main></>;
  if (etat.phase === "chargement") return <>{entete()}<main className="fd-sheet st-plein-feuille"><Squelette lignes={4} nom="Chargement des formules" /></main></>;

  const { formules, commande } = etat.donnees;
  const table = commande.table ? `Table ${commande.table}` : `Commande n°${NBSP}${commande.numero}`;
  const visibles = formules.filter((f) => f.etat !== "masque");
  const f = visibles.find((x) => x.id === choisie) ?? null;
  const deja = commandees(commande.lignes);

  if (commande.fermeeLe) return (
    <>{entete()}<main className="fd-sheet st-plein-feuille"><Vide icone={UtensilsCrossed} pastel={1} titre={`La ${table.toLowerCase()} est libérée`} actions={<Link className="fd-btn fd-btn--inline" to="/service">Revenir au service</Link>}>On n’ajoute plus rien à cette commande.</Vide></main></>
  );

  const choisirFormule = (id: string) => { setChoisie(id); setChoix({}); setRefus(null); };
  const basculer = (etapeId: string, platId: string, max: number) => {
    setRefus(null);
    setChoix((c) => {
      const actuels = c[etapeId] ?? [];
      if (actuels.includes(platId)) return { ...c, [etapeId]: actuels.filter((x) => x !== platId) };
      return { ...c, [etapeId]: max === 1 ? [platId] : actuels.length < max ? [...actuels, platId] : actuels };
    });
  };
  const complet = !!f && f.etapes.every((e) => (choix[e.id]?.length ?? 0) === e.choix);
  const supplements = f ? f.etapes.reduce((t, e) => t + (choix[e.id] ?? []).reduce((a, id) => a + (e.plats.find((p) => p.platId === id)?.supplement ?? 0), 0), 0) : 0;

  const ajouter = async () => {
    if (!f) return;
    setOccupe(true); setRefus(null);
    try {
      await api("POST", `${base}/commandes/${commandeId}/formules`, { formuleId: f.id, choix: f.etapes.flatMap((e) => (choix[e.id] ?? []).map((platId) => ({ etapeId: e.id, platId }))) });
      await recharger();
      dire(`${f.nom} est ajoutée à la commande. Envoyez-la en cuisine depuis la commande.`);
      setChoix({}); setChoisie(null);
    } catch (e) { setRefus(messageDe(e)); await recharger(); } finally { setOccupe(false); }
  };
  const retirerNonEnvoyee = async (x: Commandee) => {
    try { await api("DELETE", `${base}/commandes/${commandeId}/formules/${x.id}`); await recharger(); dire(`${x.nom} est retirée de la commande.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); }
  };

  return (
    <>
      {entete()}
      <main className="fd-sheet st-plein-feuille st-col st-col--large">
        <p className="fd-caption">{table}. Choisissez une formule, puis un plat à chaque étape.</p>
        {commande.regleeLe && <div className="fd-banner fd-banner--warning"><Ban className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>L’addition est réglée.</b><span>Rouvrez-la avant d’ajouter une formule.</span></div></div>}

        <section aria-label="Formules" className="cp-choix">
          <div className="fd-section-header"><h2>Formule</h2></div>
          {visibles.length === 0 ? (
            <Vide icone={UtensilsCrossed} pastel={3} titre="Aucune formule à commander" actions={<Link className="fd-btn fd-btn--inline" to="/formules">Voir les formules</Link>}>Créez une formule ou remettez-en une en vente, puis revenez à la commande.</Vide>
          ) : (
            <div role="radiogroup" aria-label="Formule à commander" className="cp-formules">
              {visibles.map((x) => (
                <label className={`fd-card cp-formule${!x.commandable ? " is-off" : ""}`} key={x.id}>
                  <input className="fd-radio" type="radio" name="formule" checked={choisie === x.id} disabled={!x.commandable} onChange={() => choisirFormule(x.id)} />
                  <span className="cp-formule-texte">
                    <b>{x.nom}</b>
                    <span className="fd-caption">{x.etapes.map((e) => e.nom).join(", ")}</span>
                    {!x.commandable && <><EtatDeFormule f={x} />{x.raison && <span className="fd-caption">{x.raison}</span>}</>}
                  </span>
                  <span className="fd-amount">{ecrireMontant(x.prix.surPlace)}</span>
                </label>
              ))}
            </div>
          )}
        </section>

        {f && (
          <section aria-label={`Choix pour ${f.nom}`} className="st-col st-col--large">
            {f.etapes.map((e) => {
              const faits = choix[e.id] ?? [];
              return (
                <fieldset className="cp-etape-choix" key={e.id}>
                  <legend className="fd-section-title">{e.nom} <span className="fd-caption">{e.choix === 1 ? "choisissez un plat" : `choisissez ${e.choix} plats`}{faits.length ? ` (${faits.length} sur ${e.choix})` : ""}</span></legend>
                  <div className="fd-options" role="group">
                    {e.plats.map((p) => (
                      <label className="fd-option" key={p.platId}>
                        <input className={e.choix === 1 ? "fd-radio" : "fd-tick"} type={e.choix === 1 ? "radio" : "checkbox"} name={`etape-${e.id}`} checked={faits.includes(p.platId)}
                          disabled={e.choix > 1 && !faits.includes(p.platId) && faits.length >= e.choix} onChange={() => basculer(e.id, p.platId, e.choix)} />
                        <span className="fd-option-name">{p.nom}</span>
                        {p.supplement > 0 && <span className="fd-option-price">+{NBSP}{ecrireMontant(p.supplement)}</span>}
                      </label>
                    ))}
                  </div>
                  {e.indisponibles.length > 0 && (
                    <p className="fd-caption cp-indispo"><Ic i={Ban} />Plus disponible{e.indisponibles.length > 1 ? "s" : ""} : {e.indisponibles.map((p) => p.nom).join(", ")}.</p>
                  )}
                </fieldset>
              );
            })}
            <div className="cp-ajout-bas">
              <span className="fd-amount">{ecrireMontant(f.prix.surPlace + supplements)}{supplements > 0 && <span className="fd-caption"> dont {ecrireMontant(supplements)} de suppléments</span>}</span>
              <Bouton occupe={occupe} disabled={!complet || !!commande.regleeLe} onClick={() => void ajouter()}>{!occupe && <Ic i={Plus} />}Ajouter à la commande</Bouton>
            </div>
            {!complet && <p className="fd-caption">Choisissez un plat pour chaque étape pour pouvoir ajouter la formule.</p>}
            <Refus>{refus}</Refus>
          </section>
        )}

        <section aria-label="Formules de la commande">
          <div className="fd-section-header"><h2>Dans la commande</h2></div>
          {deja.length === 0 ? <p className="fd-caption">Aucune formule dans cette commande pour le moment.</p> : (
            <div role="list">
              {deja.map((x) => (
                <div className="fd-row cp-row" role="listitem" key={x.id}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{x.nom}{x.annulee && <span className="fd-tag fd-tag--alert">Annulée</span>}{!x.annulee && <span className="fd-tag">{x.envoyee ? "Envoyée en cuisine" : "À envoyer"}</span>}</span>
                    <span className="fd-row-sub st-sub-souple">{x.lignes.filter((l) => l.etat !== "annulee" || x.annulee).map((l) => `${l.formuleEtape ?? ""}${l.formuleEtape ? " : " : ""}${l.nom}`).join(" ; ")}</span>
                    {x.raison && <span className="fd-row-sub st-sub-souple">Raison : {x.raison}</span>}
                  </span>
                  {!x.annulee && <span className="fd-row-end">{ecrireMontant(x.total)}</span>}
                  {!x.annulee && !commande.regleeLe && (
                    <button type="button" className="fd-btn fd-btn--small st-cible" aria-label={`Annuler ${x.nom}`} onClick={() => (x.envoyee ? setAnnuler(x) : void retirerNonEnvoyee(x))}><Ic i={X} />Annuler</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
      {annuler && <AnnulerFormule x={annuler} onFermer={() => setAnnuler(null)} onFaite={recharger} commandeId={commandeId} />}
    </>
  );
}

/** Une formule déjà envoyée ne se retire qu'avec une raison : la cuisine et le gérant la verront. */
function AnnulerFormule({ x, commandeId, onFermer, onFaite }: { x: Commandee; commandeId: string; onFermer: () => void; onFaite: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const montant = useMemo(() => ecrireMontant(x.total), [x.total]);
  const valider = async () => {
    if (!raison.trim()) { setErreur("Indiquez pourquoi cette formule est annulée : la cuisine et le gérant le verront."); return; }
    setOccupe(true);
    try {
      await api("DELETE", `${base}/commandes/${commandeId}/formules/${x.id}`, { raison: raison.trim() });
      await onFaite(); dire(`${x.nom} est annulée.`); onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Annuler ${x.nom} ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne pas annuler</Bouton><Bouton type="submit" occupe={occupe}>Annuler la formule</Bouton></>}>
      <p>Cette formule est déjà partie en cuisine. L’annuler retire tous ses plats de l’addition ({montant}) et prévient la cuisine.</p>
      <div className="fd-field">
        <label htmlFor="annul-raison">Raison de l’annulation</label>
        <textarea className="fd-input" id="annul-raison" value={raison} onChange={(e) => { setRaison(e.target.value); setErreur(undefined); }} aria-invalid={erreur ? true : undefined} aria-describedby="annul-raison-e" placeholder="Le client a changé d’avis" autoFocus />
        <ErreurChamp id="annul-raison-e">{erreur}</ErreurChamp>
      </div>
    </Fenetre>
  );
}
