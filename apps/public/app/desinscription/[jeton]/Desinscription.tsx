"use client";
/** Se désinscrire des messages d'un restaurant (A34) : un seul geste, sans compte. Prend effet tout de suite. */
import { BellOff, CircleCheck } from "lucide-react";
import { useState } from "react";
import { Propulse } from "@/composants/briques";
import { Alerte, Ecran, HautResto } from "@/composants/communs";
import { appelApi, messageDe } from "@/lib/client";
import type { DesinscriptionPage } from "@/lib/fidelisation";
import "../../fidelisation.css";

export function Desinscription({ jeton, page }: { jeton: string; page: DesinscriptionPage }) {
  const [fait, setFait] = useState(page.dejaFait);
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const canal = page.canal === "sms" ? "SMS" : "e-mails";
  const desinscrire = async () => {
    if (envoi) return;
    setEnvoi(true); setRefus(null);
    try { await appelApi("POST", `/desinscription/${encodeURIComponent(jeton)}`); setFait(true); }
    catch (e) { setRefus(messageDe(e)); }
    setEnvoi(false);
  };
  return (
    <Ecran>
      <HautResto nom={page.restaurant} titre={fait ? "Vous êtes désinscrit" : "Se désinscrire"} />
      <main className="fd-sheet">
        {refus && <Alerte titre="Votre désinscription n’a pas été enregistrée">{refus}</Alerte>}
        {fait ? (
          <div className="fd-empty" role="status"><span className="fd-badge" data-pastel={3} aria-hidden="true"><CircleCheck className="fd-icon" /></span>
            <h2 className="fd-card-title pc-vide-titre">Plus de {canal} de {page.restaurant}</h2>
            <p>C’est pris en compte. Les messages déjà partis peuvent encore arriver. Vous pouvez fermer cette page.</p></div>
        ) : (
          <>
            <p className="pc-texte">Vous ne recevrez plus de {canal} de promotion de {page.restaurant}.</p>
            <button className="fd-btn" type="button" aria-busy={envoi} disabled={envoi} onClick={() => void desinscrire()}>
              {envoi ? <span className="fd-spinner" aria-hidden="true" /> : <BellOff className="fd-icon" aria-hidden="true" />}Ne plus recevoir de {canal}</button>
          </>
        )}
        <Propulse />
      </main>
    </Ecran>
  );
}
