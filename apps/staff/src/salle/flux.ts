/** Le temps réel : un abonnement au flux de l'établissement (Server-Sent Events).
    Le flux demande l'en-tête Authorization, qu'EventSource ne sait pas envoyer : on le lit avec fetch et un ReadableStream.
    Si la connexion tombe, on la rouvre seul, de plus en plus lentement, et l'écran le dit. */
import { useEffect, useRef, useState } from "react";
import { memoire } from "../api";
import type { MessageFlux } from "./formes";

const ATTENTES = [1000, 2000, 5000, 10000];

export function useFlux(base: string, surMessage: (m: MessageFlux) => void): { coupe: boolean } {
  const [coupe, setCoupe] = useState(false);
  const fn = useRef(surMessage);
  fn.current = surMessage;

  useEffect(() => {
    const arret = new AbortController();
    let essai = 0, minuteur: ReturnType<typeof setTimeout> | undefined, dejaConnecte = false;

    const ecouter = async () => {
      try {
        const enTetes: Record<string, string> = { Accept: "text/event-stream" };
        const jeton = memoire.jeton(), compte = memoire.compte();
        if (jeton) enTetes.Authorization = `Bearer ${jeton}`;
        if (compte) enTetes["X-Feedy-Compte"] = compte;
        const reponse = await fetch(`/api${base}/flux`, { headers: enTetes, signal: arret.signal, cache: "no-store" });
        if (reponse.status === 401 || reponse.status === 403 || reponse.status === 404) { setCoupe(true); return; } // la session ou l'accès manque : inutile d'insister
        if (!reponse.ok || !reponse.body) throw new Error("flux refusé");
        const lecteur = reponse.body.getReader(), decodeur = new TextDecoder();
        let reste = "";
        for (;;) {
          const { done, value } = await lecteur.read();
          if (done) break;
          reste += decodeur.decode(value, { stream: true }).replace(/\r\n/g, "\n");
          let fin: number;
          while ((fin = reste.indexOf("\n\n")) >= 0) {
            const bloc = reste.slice(0, fin);
            reste = reste.slice(fin + 2);
            const donnees = bloc.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
            if (!donnees) continue;
            let message: MessageFlux;
            try { message = JSON.parse(donnees) as MessageFlux; } catch { continue; }
            if (message.type === "connecte") {
              essai = 0;
              setCoupe(false);
              // après une coupure, on a pu manquer des messages : l'écran recharge tout
              if (dejaConnecte) fn.current({ type: "reconnecte", donnees: {} });
              dejaConnecte = true;
            } else fn.current(message);
          }
        }
        throw new Error("flux fermé");
      } catch {
        if (arret.signal.aborted) return;
        setCoupe(true);
        minuteur = setTimeout(() => { minuteur = undefined; void ecouter(); }, ATTENTES[Math.min(essai++, ATTENTES.length - 1)]);
      }
    };
    void ecouter();
    // au retour du réseau, on n'attend pas la fin du délai
    const retour = () => { if (minuteur) { clearTimeout(minuteur); minuteur = undefined; essai = 0; void ecouter(); } };
    addEventListener("online", retour);
    return () => { arret.abort(); if (minuteur) clearTimeout(minuteur); removeEventListener("online", retour); };
  }, [base]);

  return { coupe };
}
