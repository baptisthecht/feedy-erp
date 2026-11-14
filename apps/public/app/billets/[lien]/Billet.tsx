"use client";
/** Le billet d'une soirée (A18) : son code à montrer à l'entrée, la soirée, la règle d'annulation. Tant que le paiement n'est pas confirmé, la page le dit et permet de le vérifier. */
import { CalendarDays, CircleCheck, CircleX, Clock, FlaskConical, Info, RefreshCw, Ticket, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Propulse } from "@/composants/briques";
import { Alerte, Ecran, HautResto } from "@/composants/communs";
import { ecrireMontant } from "@/lib/core";
import { appelApi, messageDe } from "@/lib/client";
import { type BilletVu, pluriel, quand } from "@/lib/fidelisation";
import { NB } from "@/lib/texte";
import "../../fidelisation.css";

const ETATS: Record<BilletVu["etat"], { mot: string; pastel: number }> = {
  "a-payer": { mot: "En attente de paiement", pastel: 5 }, paye: { mot: "Payé", pastel: 3 }, arrive: { mot: "Déjà utilisé", pastel: 8 }, annule: { mot: "Annulé", pastel: 2 }, expire: { mot: "Expiré", pastel: 2 },
};

export function Billet({ lien, billet: b }: { lien: string; billet: BilletVu }) {
  const routeur = useRouter(), api = `/billets-soiree/${encodeURIComponent(lien)}`;
  const [message, setMessage] = useState<{ sorte: "ok" | "alerte" | "info"; texte: string } | null>(null);
  const [encours, setEncours] = useState<"" | "verifier" | "annuler">("");
  const [sur, setSur] = useState(false);
  const [simule, setSimule] = useState(false);
  useEffect(() => { try { setSimule(sessionStorage.getItem(`feedy-billet-${lien}`) === "simule"); } catch { /* rien de gardé */ } }, [lien]);

  const verifier = async () => {
    setEncours("verifier"); setMessage(null);
    try {
      const r = await appelApi<{ statut: "reussi" | "echoue" | "en-cours"; complet?: boolean; message?: string }>("POST", `${api}/confirmer`);
      if (r.statut === "reussi") setMessage(r.complet ? { sorte: "alerte", texte: r.message ?? "Les places ont été vendues entre-temps. Le restaurant vous rembourse." } : { sorte: "ok", texte: "Votre paiement est confirmé. Votre place est réservée." });
      else if (r.statut === "echoue") setMessage({ sorte: "alerte", texte: "Le paiement a été refusé : vos places ne sont pas gardées. Rien n’a été débité. Vous pouvez recommencer depuis la page de la soirée." });
      else setMessage({ sorte: "info", texte: "Le paiement n’est pas encore confirmé. Attendez un instant, puis vérifiez de nouveau." });
      routeur.refresh();
    } catch (e) { setMessage({ sorte: "alerte", texte: messageDe(e) }); }
    setEncours("");
  };
  const simuler = async (resultat: "reussi" | "echoue") => {
    try { await appelApi("POST", `${api}/simuler`, { resultat }); } catch (e) { setMessage({ sorte: "alerte", texte: messageDe(e) }); return; }
    await verifier();
  };
  const annuler = async () => {
    setEncours("annuler"); setMessage(null);
    try {
      const r = await appelApi<{ rembourse: number; regleAnnoncee: string }>("POST", `${api}/annuler`);
      setSur(false);
      setMessage({ sorte: "ok", texte: r.rembourse > 0 ? `Votre billet est annulé. Vous êtes remboursé de ${ecrireMontant(r.rembourse)}.` : `Votre billet est annulé. ${r.regleAnnoncee}` });
      routeur.refresh();
    } catch (e) { setSur(false); setMessage({ sorte: "alerte", texte: messageDe(e) }); }
    setEncours("");
  };

  const e = ETATS[b.etat], actif = b.etat === "paye" || b.etat === "a-payer", annulee = b.soiree.etat === "annulee";
  const total = b.montant;
  return (
    <Ecran>
      <HautResto nom={b.restaurant} titre={b.soiree.titre} mention={<span className="pc-line pc-serre"><CalendarDays className="fd-icon" aria-hidden="true" />{quand(b.soiree.debut)}</span>} />
      <main className="fd-sheet">
        {message && (message.sorte === "alerte" ? <Alerte titre={message.texte} />
          : <div className={`fd-banner fd-banner--${message.sorte === "ok" ? "positive" : "warning"}`} role="status">{message.sorte === "ok" ? <CircleCheck className="fd-icon" aria-hidden="true" /> : <Clock className="fd-icon" aria-hidden="true" />}<div className="fd-banner-main"><b>{message.texte}</b></div></div>)}
        {annulee && b.etat !== "annule" && <Alerte titre="Cette soirée est annulée">Le restaurant vous contactera pour le remboursement. Pour une question, appelez-le.</Alerte>}

        {b.code ? (
          <div className={`pc-code${b.etat === "arrive" ? " is-off" : ""}`}>
            <span className="fd-label">Votre code</span><b aria-label={`Code ${b.code.split("").join(" ")}`}>{b.code}</b>
            <span className="fd-caption">{b.etat === "arrive" ? "Ce code a déjà servi à l’entrée." : "Montrez-le à votre arrivée. Il ne sert qu’une fois."}</span>
          </div>
        ) : b.etat === "a-payer" ? (
          <div className="fd-empty" role="status"><span className="fd-badge" data-pastel={5} aria-hidden="true"><Clock className="fd-icon" /></span>
            <h2 className="fd-card-title pc-vide-titre">Votre paiement n’est pas encore confirmé</h2>
            <p>Vos places sont gardées quelques minutes. Le code de votre billet apparaît ici dès que le paiement est confirmé.</p>
            {simule && <div className="fd-banner fd-banner--warning"><FlaskConical className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Mode démonstration</b><span>Aucun vrai paiement n’est fait. Choisissez ce que répond le prestataire de paiement.</span>
              <div className="pc-line"><button className="fd-btn fd-btn--small" type="button" disabled={!!encours} onClick={() => void simuler("reussi")}>Paiement accepté</button><button className="fd-btn fd-btn--small" type="button" disabled={!!encours} onClick={() => void simuler("echoue")}>Paiement refusé</button></div></div></div>}
            <button className="fd-btn" type="button" aria-busy={encours === "verifier"} disabled={!!encours} onClick={() => void verifier()}>
              {encours === "verifier" ? <span className="fd-spinner" aria-hidden="true" /> : <RefreshCw className="fd-icon" aria-hidden="true" />}Vérifier mon paiement</button>
          </div>
        ) : (
          <div className="fd-empty" role="status"><span className="fd-badge" data-pastel={2} aria-hidden="true"><CircleX className="fd-icon" /></span>
            <h2 className="fd-card-title pc-vide-titre">{b.etat === "expire" ? "Ce billet a expiré" : "Ce billet est annulé"}</h2>
            <p>{b.etat === "expire" ? "Le paiement n’est pas arrivé à temps et les places ont été rendues. Vous pouvez réserver de nouveau si la soirée a encore de la place." : b.rembourse > 0 ? `Vous êtes remboursé de ${ecrireMontant(b.rembourse)}.` : "Aucun remboursement n’est prévu pour ce billet."}</p>
          </div>
        )}

        <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={e.pastel} aria-hidden="true"><Ticket className="fd-icon" /></span>
          <div className="fd-row-main"><div className="fd-row-sub">Billet au nom de {b.nom}</div><div className="fd-row-title">{e.mot}</div></div></div>
        <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={3} aria-hidden="true"><Users className="fd-icon" /></span>
          <div className="fd-row-main"><div className="fd-row-sub">{pluriel(b.places, "place")}</div>
            <div className="fd-row-title">{b.choix.length ? b.choix.map((c) => `${c.nom}${NB}×${NB}${c.quantite}`).join(", ") : "Sans option"}</div></div></div>
        <div className="fd-sum fd-sum--total"><span>{b.etat === "a-payer" ? "À payer" : "Total"}</span><b>{ecrireMontant(total)}</b></div>
        <div><h2 className="fd-section-title">Au menu</h2><p className="pc-texte">{b.soiree.menu}</p></div>
        <p className="fd-caption pc-line pc-serre pc-m0"><Info className="fd-icon" aria-hidden="true" /><span>{b.regleAnnoncee}</span></p>

        {actif && !annulee && (sur ? (
          <div className="fd-banner fd-banner--warning" role="alertdialog" aria-label="Confirmer l’annulation"><Info className="fd-icon" aria-hidden="true" />
            <div className="fd-banner-main"><b>Annuler ce billet ?</b><span>{b.regleAnnoncee} Les places sont rendues dans tous les cas.</span>
              <div className="pc-banner-action pc-line">
                <button className="fd-btn fd-btn--small" type="button" aria-busy={encours === "annuler"} disabled={!!encours} onClick={() => void annuler()}>Oui, annuler mon billet</button>
                <button className="fd-btn fd-btn--small fd-btn--secondary" type="button" disabled={!!encours} onClick={() => setSur(false)}>Garder mon billet</button></div></div></div>
        ) : <button className="fd-btn fd-btn--secondary" type="button" disabled={!!encours} onClick={() => setSur(true)}>Annuler mon billet</button>)}
        <Propulse />
      </main>
    </Ecran>
  );
}
