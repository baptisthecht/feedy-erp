/** Ce que les écrans de la Caisse partagent : les mots, les montants saisis, l'état « non certifié », les pages sans droit ou sans l'app. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { CloudOff, Lock, Power, ShieldAlert, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { api, type ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { NBSP } from "../complements/commun";
import type { Conformite } from "./formes";

export { Attente, ecrireInstant, fuseauDe, NBSP, pluriel, Refus, telecharger } from "../complements/commun";

const AVERTISSEMENT = "Cette caisse n’est pas certifiée (boîte noire belge, NF525 en France). Ses tickets n’ont pas de valeur fiscale : n’en faites pas votre caisse légale tant que la certification n’est pas faite.";

/** Le bandeau que le serveur impose : tant que la caisse n'est pas certifiée, il reste visible sur chaque écran. */
export function Bandeau({ conformite }: { conformite?: Conformite | null }) {
  if (conformite?.certifie) return null;
  return (
    <div className="fd-banner fd-banner--warning cs-bandeau" role="note">
      <Ic i={ShieldAlert} />
      <div className="fd-banner-main"><b>Caisse non certifiée</b><span>{conformite?.avertissement ?? AVERTISSEMENT}</span></div>
    </div>
  );
}

// ---------- Les mots

const LIBELLES: Record<string, string> = { carte: "Carte bancaire", especes: "Espèces", "titres-restaurant": "Titres-restaurant" };
export const nomMoyen = (m: string) => LIBELLES[m] ?? m;
export const NOMS_SORTE = { vente: "Vente", annulation: "Annulation", remboursement: "Remboursement" } as const;
export const nomSigne = (c: number) => (c > 0 ? `+${NBSP}` : "") + ecrireMontant(c);
export const ecartEnMots = (e: number) => (e === 0 ? "Tiroir juste" : e > 0 ? `${ecrireMontant(e)} de trop` : `${ecrireMontant(-e)} manquants`);

/** « 12,50 » saisi, 1250 rendu ; null quand ce n'est pas un montant (ou négatif). Un champ vide vaut zéro. */
export function lire(texte: string): number | null {
  if (!texte.trim()) return 0;
  try { const c = lireMontant(texte); return c >= 0 ? c : null; } catch { return null; }
}
/** « 22,00 » pour un champ de saisie. */
export const enSaisie = (c: number) => (c / 100).toFixed(2).replace(".", ",");

// ---------- Les états d'une page

/** Le chargement a échoué : sans le droit, on le dit ; si la Caisse n'est pas activée, on propose de l'activer ; sinon, de réessayer. */
export function Echec({ erreur, recharger, quoi }: { erreur: ErreurApi; recharger: () => Promise<void>; quoi: string }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

  if (erreur.statut === 403) return (
    <Vide icone={Lock} pastel={8} titre={`Votre rôle ne permet pas de voir ${quoi}`}>
      Si vous en avez besoin, demandez au gérant de vous donner ce droit : il se règle dans Réglages, puis Équipe et droits.
    </Vide>
  );
  if (erreur.code === "app-coupee") {
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try { await api("POST", `${base}/apps/caisse`, { avecCeQuIlFaut: true }); await recharger(); dire("La Caisse est activée."); }
      catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={Power} pastel={2} titre="La Caisse n’est pas encore activée"
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => void activer()}>Activer la Caisse</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        La Caisse encaisse les ventes au comptoir et à table, tient les sessions, les tickets et les clôtures de journée. Elle s’appuie sur l’Addition et le pack de votre pays : activez-la pour commencer.
      </Vide>
    );
  }
  return (
    <Vide icone={CloudOff} pastel={6} titre="La page ne s’est pas chargée"
      actions={<Bouton classe="fd-btn--inline" onClick={() => void recharger()}>Réessayer</Bouton>}>
      {erreur.message}
    </Vide>
  );
}

/** Le droit manque pour tout l'écran. */
export function SansDroit({ quoi }: { quoi: string }) {
  return (
    <Vide icone={Lock} pastel={8} titre={`Votre rôle ne permet pas de voir ${quoi}`}>
      Si vous en avez besoin, demandez au gérant de vous donner ce droit : il se règle dans Réglages, puis Équipe et droits.
    </Vide>
  );
}
