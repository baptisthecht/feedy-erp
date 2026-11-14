"use client";
/** Le suivi d'une livraison (A07) : où elle en est, qui livre, l'heure estimée, et le code à donner au livreur. La page se tient à jour toute seule. */
import { Bike, Check, CircleCheck, Clock, KeyRound, MapPin, Phone, TriangleAlert, Wallet } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Propulse } from "@/composants/briques";
import { Alerte, Coupure, Ecran, HautResto } from "@/composants/communs";
import { appelApi, messageDe, useMonte, useSuivi } from "@/lib/client";
import { type LivraisonVue, montant } from "@/lib/metiers";
import { heure, NB } from "@/lib/texte";
import "../../metiers.css";

const TITRES = { attribuee: "Un livreur va prendre votre commande", partie: "Votre commande est en route", livree: "Votre commande est livrée", echec: "La livraison n’a pas pu se faire" } as const;

export function SuiviLivraison({ jeton, initial }: { jeton: string; initial: LivraisonVue }) {
  const [v, setV] = useState(initial);
  const [coupe, setCoupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const monte = useMonte();
  const relire = useCallback(async () => {
    try { setV(await appelApi<LivraisonVue>("GET", `/livraison/${encodeURIComponent(jeton)}`)); setCoupe(false); setErreur(null); }
    catch (e) { setCoupe(true); setErreur(messageDe(e)); }
  }, [jeton]);
  const termine = v.etape === "livree" || v.etape === "echec";
  const enLigne = useSuivi(null, () => void relire(), { toutesLes: 10000, actif: !termine });
  useEffect(() => { if (termine) void relire(); }, [termine, relire]);

  const rang = v.etapes.findIndex((e) => e.cle === v.etape);
  const arrivee = monte && v.arriveeEstimee ? heure(new Date(v.arriveeEstimee)) : null;
  const tel = v.restaurant.telephone;
  const ligne = (icone: React.ReactNode, pastel: number, nom: string, detail: React.ReactNode) => (
    <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={pastel} aria-hidden="true">{icone}</span>
      <div className="fd-row-main"><div className="fd-row-sub">{nom}</div><div className="fd-row-title">{detail}</div></div></div>
  );
  return (
    <Ecran teinte={v.restaurant.teinte}>
      <HautResto nom={v.restaurant.nom} logo={v.restaurant.logo} sous={`Commande n°${NB}${v.numero}`} titre={TITRES[v.etape]} mention={v.etape === "partie" && arrivee ? <><Clock className="fd-icon" aria-hidden="true" /> Arrivée estimée vers {arrivee}</> : undefined} />
      <main className="fd-sheet">
        <Coupure enLigne={enLigne && !coupe} reessayer={() => void relire()} />
        {erreur && !coupe && <Alerte titre="Cette page n’est pas à jour.">{erreur}</Alerte>}
        {v.etape === "echec" ? (
          <Alerte titre="La livraison n’a pas pu se faire." action={tel ? <a className="fd-btn fd-btn--small" href={`tel:${tel.replace(/[^+\d]/g, "")}`}><Phone className="fd-icon" aria-hidden="true" />Appeler le restaurant</a> : undefined}>{`${v.message} ${tel ? "" : "Appelez le restaurant."}`.trim()}</Alerte>
        ) : v.etape === "livree" ? (
          <div className="fd-banner fd-banner--positive" role="status"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre commande est livrée.</b><span>{v.livreeLe && monte ? `Remise à ${heure(new Date(v.livreeLe))}. ` : ""}Bon appétit.</span></div></div>
        ) : (
          <div className="fd-banner" role="status"><Bike className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{v.message}</b>{v.livreur && <span>{v.livreur} s’occupe de votre livraison. Cette page se met à jour toute seule.</span>}</div></div>
        )}

        {v.etape !== "echec" && (
          <ol className="fd-steps" aria-label="Étapes de la livraison">
            {v.etapes.map((e, i) => {
              const etat = termine || rang > i ? "is-done" : rang === i ? "is-now" : "";
              return (
                <li className={`fd-step ${etat}`} key={e.cle} aria-current={etat === "is-now" ? "step" : undefined}>
                  <span className="fd-step-dot" aria-hidden="true">{etat === "is-done" && <Check className="fd-icon" />}</span>
                  <span className="fd-step-main">{e.libelle}<span className="fd-sr">{etat === "is-done" ? " (fait)" : etat === "is-now" ? " (en cours)" : " (à venir)"}</span></span>
                </li>
              );
            })}
          </ol>
        )}

        {v.codeRemise && (
          <div className="fd-card mt-code" role="group" aria-label="Code de remise">
            <p className="fd-label pc-m0"><KeyRound className="fd-icon" aria-hidden="true" /> Votre code de remise</p>
            <p className="fd-hero mt-code-chiffres">{v.codeRemise}</p>
            <p className="fd-caption pc-m0">Donnez ce code au livreur quand il vous remet la commande. Ne le donnez à personne d’autre.</p>
          </div>
        )}
        <div>
          {v.adresse && ligne(<MapPin className="fd-icon" />, 3, "Adresse de livraison", v.adresse)}
          {!termine && v.aPayer > 0 && ligne(<Wallet className="fd-icon" />, 5, "À régler au livreur", montant(v.aPayer, "EUR"))}
          {tel && ligne(<Phone className="fd-icon" />, 4, "Une question sur la commande", <a href={`tel:${tel.replace(/[^+\d]/g, "")}`}>{tel}</a>)}
          {v.etape === "attribuee" && ligne(<TriangleAlert className="fd-icon" />, 1, "Le livreur n’est pas encore parti", "L’heure d’arrivée s’affichera à son départ.")}
        </div>
        <Propulse />
      </main>
    </Ecran>
  );
}
