"use client";
/** Le devis d'un événement privé (A35) : on le lit, on l'accepte en donnant son nom, ou on le refuse. Feedy ne prend aucun paiement ici : l'acompte se règle avec le restaurant. */
import { CalendarDays, CircleCheck, CircleX, Clock, Info, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Propulse } from "@/composants/briques";
import { Alerte, Ecran, HautResto } from "@/composants/communs";
import { ecrireMontant } from "@/lib/core";
import { appelApi, messageDe } from "@/lib/client";
import { type DevisVu, heureDe, jourDe, jourLong, pluriel } from "@/lib/fidelisation";
import { NB } from "@/lib/texte";
import "../../fidelisation.css";

const SORTES = { groupe: "Repas de groupe", privatisation: "Privatisation", traiteur: "Traiteur" };
const taux = (t: number) => `${String(t / 10).replace(".", ",")}${NB}%`;

export function Devis({ lien, devis: d }: { lien: string; devis: DevisVu }) {
  const routeur = useRouter(), id = useId(), api = `/devis-public/${encodeURIComponent(lien)}`;
  const [nom, setNom] = useState(""), [erreurNom, setErreurNom] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [encours, setEncours] = useState<"" | "accepter" | "refuser">("");
  const [sur, setSur] = useState(false);
  const [fait, setFait] = useState<{ sorte: "accepte"; acompte: number } | { sorte: "refuse" } | null>(null);

  const reponse = !fait && d.etat === "envoye" && !d.expire;
  const accepter = async () => {
    if (!nom.trim()) { setErreurNom("Écrivez votre nom pour accepter le devis."); document.getElementById(`${id}-nom`)?.focus(); return; }
    if (encours) return;
    setEncours("accepter"); setRefus(null); setErreurNom(null);
    try { const r = await appelApi<{ acompte: number }>("POST", `${api}/accepter`, { nom: nom.trim() }); setFait({ sorte: "accepte", acompte: r.acompte }); routeur.refresh(); }
    catch (e) { setRefus(messageDe(e)); routeur.refresh(); }
    setEncours("");
  };
  const refuser = async () => {
    if (encours) return;
    setEncours("refuser"); setRefus(null);
    try { await appelApi("POST", `${api}/refuser`); setFait({ sorte: "refuse" }); routeur.refresh(); }
    catch (e) { setRefus(messageDe(e)); setSur(false); routeur.refresh(); }
    setEncours("");
  };

  const ev = d.evenement;
  return (
    <Ecran teinte={d.restaurant.teinte}>
      <HautResto nom={d.restaurant.nom} logo={d.restaurant.logo} titre="Votre devis" mention={SORTES[ev.sorte]} />
      <main className="fd-sheet">
        {refus && <Alerte titre="Votre réponse n’a pas été enregistrée">{refus}</Alerte>}
        {fait?.sorte === "accepte" || d.etat === "accepte" ? (
          <div className="fd-banner fd-banner--positive" role="status"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Devis accepté{d.accepteLe ? ` le ${jourLong(d.accepteLe)}` : ""}</b>
            <span>{(fait?.sorte === "accepte" ? fait.acompte : d.acompte) > 0 ? `Un acompte de ${ecrireMontant(fait?.sorte === "accepte" ? fait.acompte : d.acompte)} est attendu pour confirmer la date : le restaurant vous indique comment le régler.` : "Le restaurant confirme la date avec vous."}</span></div></div>
        ) : fait?.sorte === "refuse" || d.etat === "refuse" ? (
          <div className="fd-banner fd-banner--warning" role="status"><CircleX className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Devis refusé</b><span>Le restaurant a été prévenu. Il peut vous proposer un autre devis : vous pouvez aussi l’appeler.</span></div></div>
        ) : d.expire ? (
          <div className="fd-banner fd-banner--warning" role="status"><Clock className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Ce devis n’est plus valable</b><span>Il était valable jusqu’au {d.valableJusquAu ? jourLong(d.valableJusquAu) : "—"}. Demandez-en un nouveau au restaurant.</span></div></div>
        ) : d.etat !== "envoye" ? (
          <div className="fd-banner fd-banner--warning" role="status"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Ce devis ne peut plus recevoir de réponse</b><span>Appelez le restaurant pour la suite.</span></div></div>
        ) : null}

        <div>
          <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={4} aria-hidden="true"><CalendarDays className="fd-icon" /></span>
            <div className="fd-row-main"><div className="fd-row-sub">Date</div><div className="fd-row-title">{jourDe(ev.date)}{ev.heure ? `, ${heureDe(ev.heure)}` : ""}</div></div></div>
          <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={3} aria-hidden="true"><Users className="fd-icon" /></span>
            <div className="fd-row-main"><div className="fd-row-sub">Convives</div><div className="fd-row-title">{pluriel(ev.convives, "personne")}</div></div></div>
        </div>

        <div>
          <h2 className="fd-section-title">Détail</h2>
          {d.lignes.map((l, i) => (
            <div className="fd-cart-line" key={i}><span className="fd-cart-name pc-qte">{l.quantite}</span>
              <div className="fd-cart-main"><div className="fd-cart-name">{l.libelle}</div><div className="fd-cart-opt">{ecrireMontant(l.prixUnitaire)} l’unité, TVA {taux(l.taux)}</div></div>
              <div className="fd-cart-side"><span className="fd-cart-price">{ecrireMontant(l.prixUnitaire * l.quantite)}</span></div></div>
          ))}
          <div className="fd-sum"><span>Total hors taxes</span><span>{ecrireMontant(d.totalHt)}</span></div>
          {d.tva.map((t) => <div className="fd-sum" key={t.taux}><span>TVA {taux(t.taux)}</span><span>{ecrireMontant(t.tva)}</span></div>)}
          <div className="fd-sum fd-sum--total"><span>Total toutes taxes comprises</span><b>{ecrireMontant(d.totalTtc)}</b></div>
          {d.acompte > 0 && <div className="fd-sum"><span>Acompte pour confirmer</span><span>{ecrireMontant(d.acompte)}</span></div>}
        </div>

        {d.conditions && <div><h2 className="fd-section-title">Conditions</h2><p className="pc-texte">{d.conditions}</p></div>}
        {d.valableJusquAu && d.etat === "envoye" && !d.expire && <p className="fd-caption pc-line pc-serre pc-m0"><Clock className="fd-icon" aria-hidden="true" /><span>Valable jusqu’au {jourLong(d.valableJusquAu)}.</span></p>}

        {reponse && (
          <form className="pc-form" onSubmit={(e) => { e.preventDefault(); void accepter(); }} noValidate>
            <h2 className="fd-section-title">Votre réponse</h2>
            <div className="fd-field"><label htmlFor={`${id}-nom`}>Votre nom, pour accepter</label>
              <input className="fd-input" id={`${id}-nom`} autoComplete="name" value={nom} onChange={(e) => setNom(e.target.value)} aria-invalid={!!erreurNom} aria-describedby={erreurNom ? `${id}-e` : undefined} />
              {erreurNom && <small id={`${id}-e`} role="alert">{erreurNom}</small>}</div>
            <div className="pc-fidelite-actions">
              <button className="fd-btn" type="submit" aria-busy={encours === "accepter"} disabled={!!encours}>
                {encours === "accepter" ? <span className="fd-spinner" aria-hidden="true" /> : <CircleCheck className="fd-icon" aria-hidden="true" />}Accepter le devis</button>
              {sur ? (
                <div className="fd-banner fd-banner--warning" role="alertdialog" aria-label="Confirmer le refus"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Refuser ce devis ?</b><span>Le restaurant est prévenu.</span>
                  <div className="pc-banner-action pc-line">
                    <button className="fd-btn fd-btn--small" type="button" aria-busy={encours === "refuser"} disabled={!!encours} onClick={() => void refuser()}>Oui, refuser</button>
                    <button className="fd-btn fd-btn--small fd-btn--secondary" type="button" disabled={!!encours} onClick={() => setSur(false)}>Garder le devis</button></div></div></div>
              ) : <button className="fd-btn fd-btn--secondary" type="button" disabled={!!encours} onClick={() => setSur(true)}>Refuser le devis</button>}
            </div>
          </form>
        )}
        <Propulse />
      </main>
    </Ecran>
  );
}
