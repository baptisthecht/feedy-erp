"use client";
/** Écran 6 : le paiement (maquette 6). Pourboire, récapitulatif, puis le prestataire de paiement (simulé pour l'instant). */
import { pourcentage } from "@/lib/core";
import { CircleX, FlaskConical, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NB } from "@/lib/texte";
import { Refus } from "@/lib/types";
import { BandeauConnexion, Haut, Pied } from "./briques";
import { useTable } from "./Table";

type Phase = "choix" | "prestataire" | "attente";
const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export function Paiement() {
  const { carte, etat, base, prix, choix, appel, rechargerEtat, garderRecu } = useTable();
  const routeur = useRouter();
  const defaut = carte.montre.pourboireParDefaut;
  const [pourcent, setPourcent] = useState<number>(defaut !== null && carte.montre.pourboires.includes(defaut) ? defaut : 0);
  const [phase, setPhase] = useState<Phase>("choix");
  const [paiement, setPaiement] = useState<{ id: string; prestataire: string } | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  // sans choix fait sur l'écran de l'addition (page rechargée, lien direct), on y retourne
  useEffect(() => { if (!choix) routeur.replace(`${base}/addition`); }, [choix, routeur, base]);
  if (!choix) return <main className="fd-sheet" aria-busy="true" />;

  const pourboire = pourcentage(choix.montant, pourcent), total = choix.montant + pourboire;
  const sous = `${choix.libelle}${pourcent ? ` et ${pourcent}${NB}% de pourboire` : ""}`;

  const commencer = async () => {
    setRefus(null); setErreur(null); setPhase("attente");
    try {
      const r = await appel<{ paiementId: string; secret: string; prestataire: string }>("POST", "/paiements", { montant: choix.montant, pourboire, ...(choix.convive && { convive: choix.convive }) });
      setPaiement({ id: r.paiementId, prestataire: r.prestataire });
      setPhase("prestataire");
    } catch (e) {
      // le refus dit quoi faire (« Quelqu'un à votre table est en train de payer… ») : on le montre tel quel
      setErreur(e instanceof Error ? e.message : "");
      setPhase("choix");
      void rechargerEtat();
    }
  };
  /** Demande au serveur ce que le prestataire a répondu. Un paiement refusé ne change rien à l'addition. */
  const confirmer = async (id: string) => {
    for (let essai = 0; essai < 8; essai++) {
      const r = await appel<{ statut: "reussi" | "echoue" | "en-cours"; reste: number; reglee: boolean }>("POST", `/paiements/${id}/confirmer`);
      if (r.statut === "reussi") {
        garderRecu({ paiementId: id, montant: choix.montant, pourboire, libelle: choix.libelle, reste: r.reste, reglee: r.reglee, le: new Date().toISOString() });
        await rechargerEtat();
        // le choix est effacé par l'écran du reçu : l'effacer ici renverrait vers l'addition avant d'y arriver
        routeur.replace(`${base}/recu`);
        return;
      }
      if (r.statut === "echoue") { setRefus("Le paiement a été refusé."); setPaiement(null); setPhase("choix"); void rechargerEtat(); return; }
      await attendre(1500);
    }
    setErreur("Le paiement n’est pas encore confirmé. Attendez un instant, puis regardez l’addition avant de réessayer.");
    setPaiement(null); setPhase("choix"); void rechargerEtat();
  };
  const simuler = async (resultat: "reussi" | "echoue") => {
    if (!paiement) return;
    setPhase("attente");
    try {
      await appel("POST", `/paiements/${paiement.id}/simuler`, { resultat });
      await confirmer(paiement.id);
    } catch (e) {
      setErreur(e instanceof Refus || e instanceof Error ? e.message : "");
      setPaiement(null); setPhase("choix"); void rechargerEtat();
    }
  };

  return (
    <>
      <Haut retour={`${base}/addition`} retourNom="Revenir à l’addition" droite={<span className="fd-label">Paiement</span>} grand={prix(total)} sous={phase === "attente" ? "Paiement en cours" : sous} />
      <main className="fd-sheet">
        <BandeauConnexion />
        {phase === "attente" && (
          <div className="fd-empty pc-attente" role="status"><span className="fd-spinner" aria-hidden="true" /><b className="pc-vide-titre">Paiement en cours</b><p>Gardez cette page ouverte. Cela prend quelques secondes.</p></div>
        )}

        {phase === "choix" && (
          <>
            {refus && <div className="fd-banner fd-banner--alert" role="alert"><CircleX className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{refus}</b><span>Rien n’a été débité et l’addition n’a pas changé. Vous pouvez réessayer, ou régler auprès de votre serveur.</span></div></div>}
            {erreur && <div className="fd-banner fd-banner--alert" role="alert"><CircleX className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Le paiement n’a pas commencé.</b><span>{erreur}</span></div></div>}
            <div>
              <div className="fd-section-header"><h2>Un pourboire{NB}?</h2><span className="fd-caption">Facultatif</span></div>
              <div className="pc-pourboires" role="group" aria-label="Pourboire">
                {[0, ...carte.montre.pourboires].map((p) => (
                  <button className="fd-pill pc-pourboire" type="button" key={p} aria-pressed={p === pourcent} onClick={() => setPourcent(p)}><b>{p ? `${p}${NB}%` : "Aucun"}</b><span>{prix(pourcentage(choix.montant, p))}</span></button>
                ))}
              </div>
              <p className="fd-caption pc-legende">Il va entièrement à l’équipe.</p>
            </div>
            <div>
              <div className="fd-sum"><span>{choix.libelle}</span><span>{prix(choix.montant)}</span></div>
              <div className="fd-sum"><span>Pourboire</span><span>{prix(pourboire)}</span></div>
              <div className="fd-sum fd-sum--total"><span>À payer</span><b>{prix(total)}</b></div>
            </div>
            <p className="fd-caption pc-line pc-serre pc-m0"><Lock className="fd-icon" aria-hidden="true" /><span>Paiement sécurisé. Le restaurant ne voit jamais votre carte.</span></p>
          </>
        )}

        {phase === "prestataire" && paiement && (paiement.prestataire === "simule" ? (
          <>
            <div className="fd-banner fd-banner--warning"><FlaskConical className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Mode démonstration</b><span>Aucun vrai paiement n’est fait ici. Le prestataire de paiement est simulé : choisissez ce qu’il répond.</span></div></div>
            <div>
              <div className="fd-sum"><span>{choix.libelle}</span><span>{prix(choix.montant)}</span></div>
              <div className="fd-sum"><span>Pourboire</span><span>{prix(pourboire)}</span></div>
              <div className="fd-sum fd-sum--total"><span>À payer</span><b>{prix(total)}</b></div>
            </div>
            <div className="pc-demo">
              <button className="fd-btn" type="button" onClick={() => void simuler("reussi")}><FlaskConical className="fd-icon" aria-hidden="true" />Simuler un paiement réussi</button>
              <button className="fd-btn fd-btn--secondary" type="button" onClick={() => void simuler("echoue")}><FlaskConical className="fd-icon" aria-hidden="true" />Simuler un refus</button>
              <p className="fd-caption pc-m0 pc-centre">Mode démonstration. Ces deux boutons n’existent pas avec un vrai prestataire.</p>
            </div>
          </>
        ) : (
          <div className="fd-banner fd-banner--warning" role="alert"><CircleX className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Le paiement en ligne n’est pas encore disponible ici.</b><span>Rien n’a été débité. Demandez l’addition à votre serveur.</span></div></div>
        ))}
      </main>
      {phase === "choix" && <Pied><button className="fd-btn" type="button" disabled={etat.addition?.disponible === 0} onClick={() => void commencer()}>{refus ? "Réessayer" : "Payer"}<span className="pc-fin">{prix(total)}</span></button></Pied>}
    </>
  );
}
