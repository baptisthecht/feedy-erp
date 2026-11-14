/** La Caisse (A05) : la session de caisse (ouvrir avec un fond, fermer en comptant le tiroir), les espèces hors vente, le rapport X et les sessions passées. */
import { ecrireMontant } from "@feedy/core";
import { ArrowDownToLine, ArrowUpFromLine, BadgeEuro, DoorOpen, FileText, LockKeyhole, Receipt, Unlock } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Bandeau, ecartEnMots, Echec, ecrireInstant, enSaisie, fuseauDe, lire, nomSigne, pluriel, Refus, SansDroit } from "./commun";
import type { RapportX, ReglagesVus, SessionEnCours, SessionFermee, SessionVue } from "./formes";

type Fenetres = null | "ouvrir" | "fermer" | "apport" | "retrait" | "tiroir" | "x";
interface Charge { enCours: SessionEnCours | null; sessions: SessionVue[] | null; reglages: ReglagesVus | null }

export function Caisse() {
  const { base, etablissement, peut } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const dire = useDire();
  const [fenetre, setFenetre] = useState<Fenetres>(null);
  const [etat, recharger] = useCharge<Charge>(async () => {
    const [enCours, sessions, reglages] = await Promise.all([
      peut("caisse.encaisser") ? api<SessionEnCours>("GET", `${base}/caisse/sessions/en-cours`).catch((e: unknown) => { if (e instanceof ErreurApi && e.code === "aucune-session") return null; throw e; }) : null,
      peut("caisse.voir") ? api<{ sessions: SessionVue[] }>("GET", `${base}/caisse/sessions`).then((r) => r.sessions) : null,
      peut("caisse.voir") ? api<ReglagesVus>("GET", `${base}/caisse/reglages`) : null,
    ]);
    return { enCours, sessions, reglages };
  }, [base]);

  const tete = <Tete titre="Caisse" sous="Sessions, espèces et rapport du jour" />;
  if (!peut("caisse.encaisser") && !peut("caisse.voir") && !peut("caisse.sessions")) return <>{tete}<SansDroit quoi="la caisse" /></>;
  if (etat.phase === "erreur") return <>{tete}<Echec erreur={etat.erreur} recharger={recharger} quoi="la caisse" /></>;
  if (etat.phase === "chargement") return <>{tete}<Attente quoi="de la caisse" lignes={4} /></>;
  const { enCours, sessions, reglages } = etat.donnees;
  const conformite = enCours?.conformite ?? reglages?.conformite ?? null;
  const fermer = () => setFenetre(null);
  const fait = async (texte: string, alerte = false) => { fermer(); await recharger(); dire(texte, alerte ? { alerte } : {}); };
  const passees = (sessions ?? []).filter((s) => s.fermeeLe).slice(0, 10);

  return (
    <>
      {tete}
      <div className="st-col st-col--large cs-page">
        <Bandeau conformite={conformite} />

        {enCours ? (
          <section className="fd-card cs-session" aria-label="Session en cours">
            <div className="fd-section-header"><h2>{enCours.poste ? `Session du poste « ${enCours.poste} »` : "Votre session"}</h2><span className="fd-tag fd-tag--positive"><Ic i={Unlock} />Ouverte</span></div>
            <div className="cs-chiffres">
              <div className="fd-kpi cs-chiffre"><span>Dans le tiroir en ce moment</span><b>{ecrireMontant(enCours.especesAttendues)}</b></div>
              <div className="fd-kpi cs-chiffre"><span>Fond de caisse</span><b>{ecrireMontant(enCours.fond)}</b></div>
              <div className="fd-kpi cs-chiffre"><span>Tickets émis</span><b>{enCours.tickets}</b></div>
            </div>
            <p className="fd-caption">Ouverte {ecrireInstant(enCours.ouverteLe, fuseau)}.</p>
            <div className="st-line cs-actions">
              <Link className="fd-btn fd-btn--inline" to="/caisse/vente"><Ic i={BadgeEuro} />Encaisser une vente</Link>
              {peut("caisse.mouvements") && <>
                <Bouton classe="fd-btn--secondary fd-btn--inline" onClick={() => setFenetre("apport")}><Ic i={ArrowDownToLine} />Apporter des espèces</Bouton>
                <Bouton classe="fd-btn--secondary fd-btn--inline" onClick={() => setFenetre("retrait")}><Ic i={ArrowUpFromLine} />Retirer des espèces</Bouton>
                <Bouton classe="fd-btn--secondary fd-btn--inline" onClick={() => setFenetre("tiroir")}><Ic i={DoorOpen} />Ouvrir le tiroir</Bouton>
              </>}
              {peut("caisse.sessions") && <Bouton classe="fd-btn--secondary fd-btn--inline" onClick={() => setFenetre("fermer")}><Ic i={LockKeyhole} />Fermer la session</Bouton>}
            </div>
          </section>
        ) : peut("caisse.encaisser") ? (
          <Vide icone={Receipt} pastel={3} titre="Aucune session de caisse ouverte"
            actions={peut("caisse.sessions") ? <Bouton classe="fd-btn--inline" onClick={() => setFenetre("ouvrir")}>Ouvrir la session</Bouton> : undefined}>
            {peut("caisse.sessions")
              ? "Pour encaisser, ouvrez une session en indiquant le fond de caisse : les espèces qui sont déjà dans le tiroir."
              : "Pour encaisser, une session doit être ouverte. Demandez au gérant de l’ouvrir, ou de vous donner le droit de le faire."}
          </Vide>
        ) : null}

        {peut("caisse.voir") && (
          <section aria-label="Rapport X">
            <div className="fd-section-header"><h2>Rapport X</h2></div>
            <div className="fd-row cs-ligne">
              <span className="fd-row-main"><span className="fd-row-title st-titre-souple">Où en est la journée</span><span className="fd-row-sub st-sub-souple">Les ventes, les moyens de paiement et la TVA depuis la dernière clôture. Il ne clôture rien.</span></span>
              <Bouton classe="fd-btn--small" onClick={() => setFenetre("x")}><Ic i={FileText} />Voir le rapport</Bouton>
            </div>
          </section>
        )}

        {sessions && (
          <section aria-label="Sessions passées">
            <div className="fd-section-header"><h2>Sessions passées</h2>{passees.length > 0 && <span className="fd-caption">{pluriel(passees.length, "session", "sessions")}</span>}</div>
            {passees.length === 0 ? <p className="fd-caption">Aucune session fermée pour le moment. Une session fermée garde son écart de caisse ici.</p> : (
              <div role="list">{passees.map((s) => (
                <div className="fd-row cs-ligne" role="listitem" key={s.id}>
                  <span className="fd-row-main">
                    <span className="fd-row-title st-titre-souple">{s.poste ? `Poste « ${s.poste} »` : "Session"}, {ecrireInstant(s.ouverteLe, fuseau)}</span>
                    <span className="fd-row-sub st-sub-souple">Attendu {ecrireMontant(s.attendu ?? 0)}, compté {ecrireMontant(s.compteEspeces ?? 0)}{s.note ? `. ${s.note}` : ""}</span>
                  </span>
                  {s.ecart === 0 ? <span className="fd-tag fd-tag--positive">Tiroir juste</span> : <span className="fd-tag fd-tag--warning">{ecartEnMots(s.ecart ?? 0)}</span>}
                </div>
              ))}</div>
            )}
          </section>
        )}
      </div>

      {fenetre === "ouvrir" && <OuvrirSession base={base} fondParDefaut={reglages?.fondDeCaisse ?? 0} onFermer={fermer} onFait={() => fait("La session est ouverte. Vous pouvez encaisser.")} />}
      {fenetre === "fermer" && enCours && <FermerSession base={base} session={enCours} onFermer={fermer} onFait={(r) => fait(`Session fermée. ${r.message}`, r.ecart !== 0)} />}
      {(fenetre === "apport" || fenetre === "retrait") && <Mouvement base={base} sorte={fenetre} onFermer={fermer} onFait={(m) => fait(fenetre === "apport" ? `Apport de ${ecrireMontant(m)} noté dans le tiroir.` : `Retrait de ${ecrireMontant(m)} noté. Il figure au journal.`)} />}
      {fenetre === "tiroir" && <Tiroir base={base} onFermer={fermer} onFait={() => fait("Le geste est noté au journal. Rien n’a été encaissé.")} />}
      {fenetre === "x" && <RapportXFenetre base={base} onFermer={fermer} />}
    </>
  );
}

// ---------- Les fenêtres

/** Un montant saisi en euros : refuse ce qui n'est pas un montant avec une phrase qui dit quoi faire. */
function useMontant(initial = "") {
  const [texte, setTexte] = useState(initial);
  const valeur = lire(texte);
  return { texte, setTexte, valeur, erreur: valeur === null ? "Indiquez un montant comme 150,00." : undefined };
}

function OuvrirSession({ base, fondParDefaut, onFermer, onFait }: { base: string; fondParDefaut: number; onFermer: () => void; onFait: () => Promise<void> }) {
  const fond = useMontant(enSaisie(fondParDefaut));
  const [poste, setPoste] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    if (fond.valeur === null) return;
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/caisse/sessions`, { fond: fond.valeur, ...(poste.trim() && { poste: poste.trim() }) }); await onFait(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ouvrir la session" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ouvrir la session</Bouton></>}>
      <Champ id="ouv-fond" libelle="Fond de caisse (€)" valeur={fond.texte} onChange={fond.setTexte} erreur={fond.erreur} inputMode="decimal" autoComplete="off" autoFocus aide="Les espèces déjà dans le tiroir, comptées avant le premier client." />
      <Champ id="ouv-poste" libelle="Poste (facultatif)" valeur={poste} onChange={setPoste} autoComplete="off" aide="Un nom comme « Comptoir » si plusieurs caisses travaillent en même temps." />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function FermerSession({ base, session, onFermer, onFait }: { base: string; session: SessionEnCours; onFermer: () => void; onFait: (r: SessionFermee) => Promise<void> }) {
  const compte = useMontant("");
  const [note, setNote] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [vu, setVu] = useState(false);
  const saisi = compte.texte.trim() !== "" && compte.valeur !== null;
  const ecart = saisi ? compte.valeur! - session.especesAttendues : null;
  const valider = async () => {
    if (!saisi) { setVu(true); return; }
    setOccupe(true); setRefus(null);
    try { await onFait(await api<SessionFermee>("POST", `${base}/caisse/sessions/${session.id}/fermer`, { compte: compte.valeur, ...(note.trim() && { note: note.trim() }) })); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Fermer la session" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Continuer à encaisser</Bouton><Bouton type="submit" occupe={occupe}>Fermer la session</Bouton></>}>
      <p>Comptez les espèces du tiroir, fond de caisse compris. Une session fermée ne se rouvre pas.</p>
      <Champ id="fer-compte" libelle="Espèces comptées (€)" valeur={compte.texte} onChange={compte.setTexte} erreur={compte.erreur ?? (vu && !saisi ? "Indiquez le montant compté dans le tiroir." : undefined)} inputMode="decimal" autoComplete="off" autoFocus />
      {ecart !== null && (
        <div className={`fd-banner${ecart === 0 ? "" : " fd-banner--warning"}`} role="status">
          <div className="fd-banner-main"><b>{ecartEnMots(ecart)}</b><span>Le tiroir devrait contenir {ecrireMontant(session.especesAttendues)}{ecart !== 0 ? `. Écart : ${nomSigne(ecart)}. Vous pouvez recompter, ou l’expliquer ci-dessous.` : "."}</span></div>
        </div>
      )}
      <Champ id="fer-note" libelle="Note (facultatif)" valeur={note} onChange={setNote} autoComplete="off" aide="Le gérant la verra avec l’écart." />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function Mouvement({ base, sorte, onFermer, onFait }: { base: string; sorte: "apport" | "retrait"; onFermer: () => void; onFait: (montant: number) => Promise<void> }) {
  const montant = useMontant("");
  const [raison, setRaison] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [vu, setVu] = useState(false);
  const valide = (montant.valeur ?? 0) > 0 && raison.trim() !== "";
  const valider = async () => {
    if (!valide) { setVu(true); return; }
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/caisse/mouvements`, { sorte, montant: montant.valeur, raison: raison.trim() }); await onFait(montant.valeur!); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={sorte === "apport" ? "Apporter des espèces" : "Retirer des espèces"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{sorte === "apport" ? "Noter l’apport" : "Noter le retrait"}</Bouton></>}>
      <p>{sorte === "apport" ? "Des espèces ajoutées au tiroir hors vente, par exemple de la monnaie." : "Des espèces sorties du tiroir hors vente, par exemple un dépôt en banque."}</p>
      <Champ id="mvt-montant" libelle="Montant (€)" valeur={montant.texte} onChange={montant.setTexte} erreur={montant.erreur ?? (vu && !((montant.valeur ?? 0) > 0) ? "Indiquez le montant, supérieur à zéro." : undefined)} inputMode="decimal" autoComplete="off" autoFocus />
      <Champ id="mvt-raison" libelle="Raison" valeur={raison} onChange={setRaison} erreur={vu && !raison.trim() ? "Indiquez la raison : le gérant la verra." : undefined} autoComplete="off" />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function Tiroir({ base, onFermer, onFait }: { base: string; onFermer: () => void; onFait: () => Promise<void> }) {
  const [raison, setRaison] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/caisse/tiroir/ouvrir`, raison.trim() ? { raison: raison.trim() } : {}); await onFait(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ouvrir le tiroir sans vente" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ouvrir le tiroir</Bouton></>}>
      <p>Rien n’est encaissé, mais le geste est noté au journal.</p>
      <Champ id="tir-raison" libelle="Raison (facultatif)" valeur={raison} onChange={setRaison} autoComplete="off" autoFocus />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function RapportXFenetre({ base, onFermer }: { base: string; onFermer: () => void }) {
  const [etat] = useCharge(() => api<RapportX>("GET", `${base}/caisse/rapports/x`), [base]);
  return (
    <Fenetre titre="Rapport X" onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">Fermer</Bouton>}>
      {etat.phase === "chargement" && <p role="status">Le rapport se prépare.</p>}
      {etat.phase === "erreur" && <Refus>{etat.erreur.message}</Refus>}
      {etat.phase === "pret" && <>
        {etat.donnees.rapport.tickets === 0 && <p>Aucun ticket depuis la dernière clôture.</p>}
        <pre className="st-ticket cs-ticket" tabIndex={0} aria-label="Rapport X">{etat.donnees.texte}</pre>
      </>}
    </Fenetre>
  );
}
