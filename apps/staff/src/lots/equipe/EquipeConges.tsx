/** Congés et absences : l'employé demande pour lui-même, le gérant décide. Le gérant peut aussi saisir une absence pour quelqu'un. */
import { CalendarOff, Check, Clock, Plus, X } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Champ, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhui, Choix, EchecLot, ecrireDate, FenetreAgir, prenom, Squelette, useAgir, Zone } from "./commun";
import type { Conge, Fiche, SorteConge } from "./types";

const SORTES: [SorteConge, string][] = [["conge", "Congé"], ["maladie", "Arrêt maladie"], ["absence", "Absence"], ["recuperation", "Récupération"]];
const nomSorte = (s: SorteConge) => SORTES.find(([cle]) => cle === s)?.[1] ?? "Congé";
const dates = (c: Pick<Conge, "du" | "au">) => (c.du === c.au ? `le ${ecrireDate(c.du)}` : `du ${ecrireDate(c.du)} au ${ecrireDate(c.au)}`);

function Statut({ conge }: { conge: Conge }) {
  if (conge.statut === "accepte") return <span className="fd-tag fd-tag--positive"><Ic i={Check} />Accepté</span>;
  if (conge.statut === "refuse") return <span className="fd-tag fd-tag--alert"><Ic i={X} />Refusé</span>;
  if (conge.statut === "annule") return <span className="fd-tag">Annulé</span>;
  return <span className="fd-tag fd-tag--warning"><Ic i={Clock} />En attente de réponse</span>;
}

export function Conges({ fiches, gere }: { fiches: Fiche[]; gere: boolean }) {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<Conge[]>("GET", `${base}/equipe/conges`), [base]);
  const agir = useAgir(recharger);
  const [fenetre, setFenetre] = useState<null | { sorte: "demander" } | { sorte: "decider"; conge: Conge; accepte: boolean }>(null);
  const moi = fiches.find((f) => f.moi);

  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  if (etat.phase === "chargement") return <Squelette quoi="des congés" />;
  const actifs = etat.donnees.filter((c) => c.statut !== "annule");
  const aDecider = gere ? actifs.filter((c) => c.statut === "demande" && c.ficheId !== moi?.id) : [];
  const autres = actifs.filter((c) => !aDecider.includes(c)).sort((a, b) => b.du.localeCompare(a.du));
  const retirer = (c: Conge) => agir(async () => {
    await api("DELETE", `${base}/equipe/conges/${c.id}`);
    return c.ficheId === moi?.id ? "Votre demande est retirée." : `L’absence de ${prenom(c.nom)} est annulée.`;
  });

  const ligne = (c: Conge, decision: boolean) => (
    <div className="fd-row eq-row" role="listitem" key={c.id}>
      <span className="fd-row-main">
        <span className="fd-row-title">{gere ? `${c.nom}, ` : ""}{gere ? nomSorte(c.sorte).toLowerCase() : nomSorte(c.sorte)} {dates(c)}</span>
        {c.motif && <span className="fd-row-sub">« {c.motif} »</span>}
        {c.reponse && <span className="fd-row-sub">Réponse : « {c.reponse} »</span>}
        {!decision && <span className="eq-tags"><Statut conge={c} /></span>}
      </span>
      <span className="eq-row-actions">
        {decision ? (
          <>
            <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "decider", conge: c, accepte: false })}><Ic i={X} />Refuser</button>
            <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "decider", conge: c, accepte: true })}><Ic i={Check} />Accepter</button>
          </>
        ) : (gere && c.statut !== "refuse") || c.statut === "demande" ? (
          <button type="button" className="st-lien" onClick={() => void retirer(c)}>{c.statut === "demande" && c.ficheId === moi?.id ? "Retirer ma demande" : "Annuler"}</button>
        ) : null}
      </span>
    </div>
  );

  return (
    <div className="st-col st-bloc st-etroit">
      <div className="st-line st-entre">
        <span className="fd-caption">{gere ? "Les demandes de l’équipe arrivent ici. La personne est prévenue de votre réponse." : "Votre demande part au gérant. Vous êtes prévenu de sa réponse."}</span>
        <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "demander" })}><Ic i={Plus} />{gere ? "Saisir une absence" : "Demander un congé"}</button>
      </div>
      {aDecider.length > 0 && (
        <section>
          <div className="fd-day"><span>À décider</span><span>{aDecider.length}</span></div>
          <div role="list">{aDecider.map((c) => ligne(c, true))}</div>
        </section>
      )}
      {autres.length > 0 ? (
        <section>
          <div className="fd-day"><span>{gere ? "Congés et absences" : "Mes demandes"}</span></div>
          <div role="list">{autres.map((c) => ligne(c, false))}</div>
        </section>
      ) : aDecider.length === 0 && (
        <Vide icone={CalendarOff} pastel={7} titre={gere ? "Aucun congé pour l’instant" : "Vous n’avez rien demandé"}>
          {gere ? "Quand quelqu’un demande un congé, sa demande arrive ici. Vous pouvez aussi saisir vous-même une absence." : "Pour poser un congé ou signaler une absence, faites une demande : le gérant vous répondra."}
        </Vide>
      )}

      {fenetre?.sorte === "demander" && <FenetreDemande fiches={fiches} gere={gere} moi={moi?.id} onFermer={() => setFenetre(null)} recharger={recharger} />}
      {fenetre?.sorte === "decider" && <FenetreDecision conge={fenetre.conge} accepte={fenetre.accepte} onFermer={() => setFenetre(null)} recharger={recharger} />}
    </div>
  );
}

function FenetreDemande({ fiches, gere, moi, onFermer, recharger }: { fiches: Fiche[]; gere: boolean; moi: string | undefined; onFermer: () => void; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [ficheId, setFicheId] = useState(moi ?? fiches[0]?.id ?? "");
  const [sorte, setSorte] = useState<SorteConge>("conge");
  const [du, setDu] = useState(aujourdhui());
  const [au, setAu] = useState(aujourdhui());
  const [motif, setMotif] = useState("");
  const pourAutrui = gere && ficheId !== moi;
  const personne = fiches.find((f) => f.id === ficheId);
  return (
    <FenetreAgir titre={gere ? "Saisir une absence" : "Demander un congé"} bouton={pourAutrui ? "Enregistrer l’absence" : "Envoyer la demande"} onFermer={onFermer}
      faire={async () => {
        await api("POST", `${base}/equipe/conges`, { sorte, du, au, motif: motif.trim() || undefined, ...(pourAutrui && { ficheId }) });
        await recharger();
        dire(pourAutrui ? `L’absence de ${prenom(personne?.nom ?? "")} est enregistrée.` : "Votre demande est envoyée. Vous serez prévenu de la réponse.");
      }}>
      {gere && <Choix id="cg-qui" libelle="Pour qui" valeur={ficheId} onChange={setFicheId} options={fiches.map((f) => [f.id, f.moi ? `${f.nom} (vous)` : f.nom])}
        aide={pourAutrui ? "Une absence que vous saisissez pour quelqu’un est acceptée tout de suite." : undefined} />}
      <Choix id="cg-sorte" libelle="De quoi s’agit-il" valeur={sorte} onChange={(v) => setSorte(v as SorteConge)} options={SORTES} />
      <div className="eq-duo">
        <Champ id="cg-du" libelle="Du" type="date" valeur={du} onChange={(v) => { setDu(v); if (v > au) setAu(v); }} />
        <Champ id="cg-au" libelle="Au (compris)" type="date" valeur={au} min={du} onChange={setAu} />
      </div>
      <Zone id="cg-motif" libelle="Un mot d’explication (facultatif)" valeur={motif} onChange={setMotif} rows={2} />
    </FenetreAgir>
  );
}

function FenetreDecision({ conge, accepte, onFermer, recharger }: { conge: Conge; accepte: boolean; onFermer: () => void; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [reponse, setReponse] = useState("");
  return (
    <FenetreAgir titre={accepte ? `Accepter la demande de ${prenom(conge.nom)} ?` : `Refuser la demande de ${prenom(conge.nom)} ?`} bouton={accepte ? "Accepter la demande" : "Refuser la demande"} onFermer={onFermer}
      faire={async () => {
        await api("PUT", `${base}/equipe/conges/${conge.id}/decision`, { accepte, reponse: reponse.trim() || undefined });
        await recharger();
        dire(`${prenom(conge.nom)} est prévenu : sa demande est ${accepte ? "acceptée" : "refusée"}.`);
      }}>
      <p>{nomSorte(conge.sorte)} {dates(conge)}.{conge.motif ? ` « ${conge.motif} »` : ""} {accepte ? "Si un créneau du planning tombe sur ces jours, le Planning vous le signalera." : "Le planning ne change pas."}</p>
      <Zone id="cg-reponse" libelle={`Un mot pour ${prenom(conge.nom)} (facultatif)`} valeur={reponse} onChange={setReponse} rows={2} />
    </FenetreAgir>
  );
}
