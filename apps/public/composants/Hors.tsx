"use client";
/** Les écrans sans table : lien inconnu, service en panne. Pas de marque de restaurant ici, puisqu'on ne la connaît pas. */
import { QrCode, RefreshCw, Unplug } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function LienInconnu() {
  return (
    <div className="pc-app pc-attend" data-density="comfort">
      <main className="fd-sheet pc-seul">
        <div className="fd-empty">
          <span className="fd-badge" data-pastel="5" aria-hidden="true"><QrCode className="fd-icon" /></span>
          <h1 className="fd-card-title pc-vide-titre">Ce lien ne mène à aucune table</h1>
          <p>Scannez à nouveau le code posé sur votre table. S’il ne marche pas, demandez la carte à votre serveur.</p>
        </div>
      </main>
    </div>
  );
}

export function Panne({ message }: { message?: string }) {
  const routeur = useRouter();
  const [encours, setEncours] = useState(false);
  return (
    <div className="pc-app pc-attend" data-density="comfort">
      <main className="fd-sheet pc-seul">
        <div className="fd-empty" role="alert">
          <span className="fd-badge" data-pastel="2" aria-hidden="true"><Unplug className="fd-icon" /></span>
          <h1 className="fd-card-title pc-vide-titre">{message ? "La carte n’est pas disponible" : "La carte ne s’affiche pas"}</h1>
          <p>{message ?? "Le service ne répond pas pour l’instant. Vérifiez votre réseau, puis réessayez. Votre serveur peut aussi vous apporter la carte."}</p>
          <button className="fd-btn fd-btn--inline" type="button" aria-busy={encours} onClick={() => { setEncours(true); routeur.refresh(); setTimeout(() => setEncours(false), 2500); }}>
            {encours ? <span className="fd-spinner" aria-hidden="true" /> : <RefreshCw className="fd-icon" aria-hidden="true" />}Réessayer
          </button>
        </div>
      </main>
    </div>
  );
}
