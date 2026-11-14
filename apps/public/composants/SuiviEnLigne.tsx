"use client";
/**
 * Suivre sa commande en ligne (A12-F5) : payer, puis les étapes jusqu'au retrait ou à la livraison. Mise à jour par le flux de la commande.
 * Le paiement passe par le prestataire (simulé pour l'instant : les deux boutons « Mode démonstration », comme pour le paiement à table).
 */
import { Bike, Check, CircleCheck, CircleX, Clock, FlaskConical, Lock, MapPin, Phone, RotateCcw, ShoppingBag, TimerOff } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { appelApi, ecrireLocal, estCoupure, lireLocal, messageDe, useMonte, useSuivi } from "@/lib/client";
import { adresseDe, dateLocale, heure, jourFr, montant, NB, plusJours } from "@/lib/texte";
import { type EtapeEnLigne, type PaiementDemande, Refus, type SuiviVu } from "@/lib/types";
import { type CommandeGardee, cleCommande, clePanier, cleSuiviDe } from "./Boutique";
import { Propulse } from "./briques";
import { clePaiement } from "./CommandeEnLigne";
import { Alerte, Coupure, Ecran, HautResto } from "./communs";

const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const FINIES: EtapeEnLigne[] = ["partie", "retiree", "refusee", "expiree"];

function titres(s: SuiviVu): [string, string] {
  const livraison = s.mode === "livraison";
  switch (s.etape) {
    case "a-payer": return ["Paiement", "Votre commande part en cuisine une fois payée."];
    case "expiree": return ["Commande abandonnée", "Elle n’a pas été payée à temps."];
    case "en-attente": return ["Commande reçue", "Le restaurant doit encore l’accepter."];
    case "acceptee": return ["Commande acceptée", "La cuisine s’y met à l’heure qu’il faut."];
    case "en-preparation": return ["En préparation", "La cuisine s’occupe de votre commande."];
    case "prete": return ["Votre commande est prête", livraison ? "Elle va partir en livraison." : "Vous pouvez venir la chercher."];
    case "partie": return ["En route", "Votre commande est partie en livraison."];
    case "retiree": return ["Bon appétit", "Votre commande vous a été remise."];
    case "refusee": return ["Commande refusée", "Le restaurant n’a pas pu la prendre."];
  }
}
const NOMS: Record<string, (livraison: boolean) => [string, string]> = {
  "en-attente": () => ["Commande reçue", "Le restaurant doit encore l’accepter"],
  acceptee: () => ["Acceptée par le restaurant", "La cuisine s’y met à l’heure qu’il faut"],
  "en-preparation": () => ["En préparation", "La cuisine s’en occupe"],
  prete: (l) => ["Prête", l ? "Elle va partir en livraison" : "Vous pouvez venir la chercher"],
  partie: () => ["Partie en livraison", "Elle arrive chez vous"],
  retiree: () => ["Retirée", ""],
};

export function SuiviEnLigne({ jeton, initial }: { jeton: string; initial: SuiviVu }) {
  const [s, setS] = useState(initial);
  const [coupe, setCoupe] = useState(false);
  const [lienResto, setLienResto] = useState<string | null>(null);
  const [paiement, setPaiement] = useState<{ prestataire: string } | null>(null);
  const [phase, setPhase] = useState<"" | "attente">("");
  const [refusPaiement, setRefusPaiement] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const monte = useMonte(), api = `/suivi/${encodeURIComponent(jeton)}`, prix = (c: number) => montant(c, s.restaurant.monnaie);

  const relire = useCallback(async () => {
    try { const n = await appelApi<SuiviVu>("GET", api); setS(n); setCoupe(false); return n; }
    catch (e) { if (estCoupure(e)) setCoupe(true); return null; }
  }, [api]);
  // le flux dit seulement « votre commande a changé » : on la relit. Une commande terminée ne change plus.
  const enLigne = useSuivi(`${api}/flux`, () => void relire(), { actif: !FINIES.includes(s.etape) });

  // Ce que le téléphone garde : le restaurant de cette commande, et le paiement déjà demandé en la passant
  useEffect(() => {
    setLienResto(lireLocal<{ lien: string }>(cleSuiviDe(jeton))?.lien ?? null);
    try { const p = sessionStorage.getItem(clePaiement(jeton)); if (p) setPaiement({ prestataire: p }); } catch { /* rien de gardé */ }
  }, [jeton]);
  // Une fois la commande payée, son panier est vidé ; une fois terminée, la carte ne la propose plus à suivre
  useEffect(() => {
    if (!lienResto) return;
    if (s.paiement !== "a-payer") { const g = lireLocal<{ lignes?: unknown[]; formules?: unknown[] }>(clePanier(lienResto)); if (g?.lignes?.length || g?.formules?.length) ecrireLocal(clePanier(lienResto), { ...g, lignes: [], formules: [] }); }
    if (FINIES.includes(s.etape) && lireLocal<CommandeGardee>(cleCommande(lienResto))?.suivi === jeton) ecrireLocal(cleCommande(lienResto), null);
  }, [lienResto, s.paiement, s.etape, jeton]);

  const oublierPaiement = () => { setPaiement(null); try { sessionStorage.removeItem(clePaiement(jeton)); } catch { /* rien */ } };
  /** Demande un paiement au prestataire : la première fois après un rechargement de la page, ou pour réessayer après un refus. */
  const payer = async () => {
    setRefusPaiement(null); setErreur(null); setPhase("attente");
    try { const p = await appelApi<PaiementDemande>("POST", `${api}/paiement`); setPaiement({ prestataire: p.prestataire }); }
    catch (e) { setErreur(messageDe(e)); if (e instanceof Refus && e.code !== "connexion") await relire(); }
    setPhase("");
  };
  /** Demande au serveur ce que le prestataire a répondu. Un paiement refusé ne change rien à la commande. */
  const confirmer = async () => {
    for (let essai = 0; essai < 8; essai++) {
      const r = await appelApi<{ statut: "reussi" | "echoue" | "en-cours" | "rembourse"; etape: EtapeEnLigne }>("POST", `${api}/paiement/confirmer`);
      if (r.statut === "reussi" || r.statut === "rembourse") { oublierPaiement(); await relire(); return; }
      if (r.statut === "echoue") { oublierPaiement(); setRefusPaiement("Le paiement a été refusé."); await relire(); return; }
      await attendre(1500);
    }
    setErreur("Le paiement n’est pas encore confirmé. Attendez un instant : cette page se met à jour toute seule.");
  };
  const simuler = async (resultat: "reussi" | "echoue") => {
    setPhase("attente"); setErreur(null);
    try { await appelApi("POST", `${api}/paiement/simuler`, { resultat }); await confirmer(); }
    catch (e) { setErreur(messageDe(e)); oublierPaiement(); await relire(); }
    setPhase("");
  };

  const livraison = s.mode === "livraison", [titre, sousTitre] = titres(s);
  const prevue = s.prevueLe ? new Date(s.prevueLe) : null;
  // l'heure prévue s'écrit à l'heure du téléphone, une fois la page montée
  const quand = monte && prevue ? `${dateLocale(prevue) === dateLocale(new Date()) ? "aujourd’hui" : dateLocale(prevue) === plusJours(dateLocale(new Date()), 1) ? "demain" : jourFr(dateLocale(prevue))} à ${heure(prevue)}` : null;
  const ordre: EtapeEnLigne[] = ["en-attente", ...s.etapes], rang = ordre.indexOf(s.etape), finie = s.etape === "partie" || s.etape === "retiree";
  const ligne = (icone: ReactNode, pastel: number, nomLigne: string, detail: ReactNode) => (
    <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={pastel} aria-hidden="true">{icone}</span>
      <div className="fd-row-main"><div className="fd-row-sub">{nomLigne}</div><div className="fd-row-title">{detail}</div></div></div>
  );
  const recommander = lienResto ? <Link className="fd-btn fd-btn--inline" href={`/c/${lienResto}`}>Revenir à la carte</Link> : null;
  const detail = (
    <div>
      <h2 className="fd-section-title">Votre commande</h2>
      {s.lignes.map((l, i) => (
        <div className="fd-cart-line" key={i}><span className="fd-cart-name pc-qte">{l.quantite}</span>
          <div className="fd-cart-main"><div className="fd-cart-name">{l.nom}</div>{(l.options.length > 0 || l.note) && <div className="fd-cart-opt">{[l.options.join(", "), l.note].filter(Boolean).join(". ")}</div>}</div>
          <div className="fd-cart-side"><span className="fd-cart-price">{prix(l.prix)}</span></div></div>
      ))}
      <div className="fd-sum"><span>Plats</span><span>{prix(s.total)}</span></div>
      {livraison && <div className="fd-sum"><span>Frais de livraison</span><span>{prix(s.frais)}</span></div>}
      <div className="fd-sum fd-sum--total"><span>{s.paiement === "paye" ? "Payé" : s.paiement === "rembourse" ? "Remboursé" : "À payer"}</span><b>{prix(s.aPayer)}</b></div>
    </div>
  );
  const lieu = (
    <div>
      {quand && !finie && ligne(<Clock className="fd-icon" />, 5, livraison ? "Livraison prévue" : "Retrait prévu", quand.charAt(0).toUpperCase() + quand.slice(1))}
      {livraison ? s.adresseLivraison && ligne(<Bike className="fd-icon" />, 3, "Adresse de livraison", s.adresseLivraison)
        : adresseDe(s.restaurant) && ligne(<MapPin className="fd-icon" />, 3, `À retirer chez ${s.restaurant.nom}`, adresseDe(s.restaurant))}
      {s.restaurant.telephone && ligne(<Phone className="fd-icon" />, 4, "Une question sur la commande", <a href={`tel:${s.restaurant.telephone.replace(/[^+\d]/g, "")}`}>{s.restaurant.telephone}</a>)}
    </div>
  );

  return (
    <Ecran teinte={s.restaurant.teinte}>
      <HautResto nom={s.restaurant.nom} logo={s.restaurant.logo} sous={`Commande n°${NB}${s.numero}`} titre={s.etape === "a-payer" ? undefined : titre} grand={s.etape === "a-payer" ? prix(s.aPayer) : undefined} mention={s.etape === "a-payer" && phase === "attente" ? "Paiement en cours" : sousTitre} />
      <main className="fd-sheet">
        <Coupure enLigne={enLigne && !coupe} reessayer={() => void relire()} />

        {s.etape === "a-payer" ? (
          phase === "attente" ? (
            <div className="fd-empty pc-attente" role="status"><span className="fd-spinner" aria-hidden="true" /><b className="pc-vide-titre">Paiement en cours</b><p>Gardez cette page ouverte. Cela prend quelques secondes.</p></div>
          ) : (
            <>
              {refusPaiement && <div className="fd-banner fd-banner--alert" role="alert"><CircleX className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{refusPaiement}</b><span>Rien n’a été débité et votre commande garde son créneau quelques minutes. Vous pouvez réessayer.</span></div></div>}
              {erreur && <Alerte titre="Le paiement n’a pas abouti.">{erreur}</Alerte>}
              {!paiement ? (
                <>
                  {!refusPaiement && <div className="fd-banner"><Clock className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre commande attend son paiement.</b><span>Son créneau est gardé un quart d’heure. Passé ce délai, elle est abandonnée.</span></div></div>}
                  {detail}
                  <button className="fd-btn" type="button" onClick={() => void payer()}>{refusPaiement ? <RotateCcw className="fd-icon" aria-hidden="true" /> : null}{refusPaiement ? "Réessayer le paiement" : "Payer"}<span className="pc-fin">{prix(s.aPayer)}</span></button>
                  <p className="fd-caption pc-line pc-serre pc-m0"><Lock className="fd-icon" aria-hidden="true" /><span>Paiement sécurisé. Le restaurant ne voit jamais votre carte.</span></p>
                </>
              ) : paiement.prestataire === "simule" ? (
                <>
                  <div className="fd-banner fd-banner--warning"><FlaskConical className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Mode démonstration</b><span>Aucun vrai paiement n’est fait ici. Le prestataire de paiement est simulé : choisissez ce qu’il répond.</span></div></div>
                  {detail}
                  <div className="pc-demo">
                    <button className="fd-btn" type="button" onClick={() => void simuler("reussi")}><FlaskConical className="fd-icon" aria-hidden="true" />Simuler un paiement réussi</button>
                    <button className="fd-btn fd-btn--secondary" type="button" onClick={() => void simuler("echoue")}><FlaskConical className="fd-icon" aria-hidden="true" />Simuler un refus</button>
                    <p className="fd-caption pc-m0 pc-centre">Mode démonstration. Ces deux boutons n’existent pas avec un vrai prestataire.</p>
                  </div>
                </>
              ) : (
                <div className="fd-banner fd-banner--warning" role="alert"><CircleX className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Le paiement en ligne n’est pas encore disponible ici.</b><span>Rien n’a été débité.{s.restaurant.telephone ? ` Pour commander, appelez le restaurant au ${s.restaurant.telephone}.` : " Pour commander, appelez le restaurant."}</span></div></div>
              )}
              {lieu}
            </>
          )
        ) : s.etape === "expiree" ? (
          <div className="fd-empty pc-vide-haut" role="status"><span className="fd-badge" data-pastel="3" aria-hidden="true"><TimerOff className="fd-icon" /></span>
            <b className="pc-vide-titre">Cette commande n’a pas été payée à temps</b><p>Son créneau est rendu et rien n’a été débité. Pour commander, recommencez depuis la carte.</p>{recommander}</div>
        ) : s.etape === "refusee" ? (
          <>
            <div className="fd-banner fd-banner--alert" role="alert"><CircleX className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Le restaurant n’a pas pu prendre votre commande.</b>
              <span>{s.raisonRefus ? `Sa raison${NB}: ${s.raisonRefus}. ` : ""}{s.paiement === "rembourse" ? `Vous êtes remboursé de ${prix(s.aPayer)}, sans rien avoir à faire.` : "Rien ne vous est débité."}</span></div></div>
            {detail}
            {recommander && <div className="pc-centre">{recommander}</div>}
          </>
        ) : (
          <>
            {s.etape === "prete" && <div className="fd-banner fd-banner--positive" role="status"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{livraison ? "Votre commande est prête." : `${s.prenom ? `${s.prenom}, votre` : "Votre"} commande est prête.`}</b>
              <span>{livraison ? "Elle va partir en livraison." : `Venez la chercher en donnant votre nom ou le numéro ${s.numero}.`}</span></div></div>}
            {s.etape === "en-attente" && <div className="fd-banner fd-banner--warning" role="status"><Clock className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre commande est payée.</b><span>Le restaurant doit encore l’accepter. S’il la refuse, vous êtes remboursé sans rien avoir à faire.</span></div></div>}
            {finie && <div className="fd-banner fd-banner--positive" role="status">{livraison ? <Bike className="fd-icon" aria-hidden="true" /> : <ShoppingBag className="fd-icon" aria-hidden="true" />}<div className="fd-banner-main"><b>{livraison ? "Votre commande est partie." : "Votre commande vous a été remise."}</b><span>{livraison ? "Elle arrive à l’adresse indiquée." : "Merci, et à bientôt."}</span></div></div>}

            <ol className="fd-steps" aria-label="Étapes de la commande">
              {ordre.filter((e) => e !== "en-attente" || s.etape === "en-attente").map((e) => {
                const n = ordre.indexOf(e), etat = finie || rang > n ? "is-done" : rang === n ? "is-now" : "", [nomEtape, enCours] = NOMS[e]?.(livraison) ?? [e, ""];
                return (
                  <li className={`fd-step ${etat}`} key={e} aria-current={etat === "is-now" ? "step" : undefined}>
                    <span className="fd-step-dot" aria-hidden="true">{etat === "is-done" && <Check className="fd-icon" />}</span>
                    <span className="fd-step-main">{nomEtape}<span className="fd-sr">{etat === "is-done" ? " (fait)" : etat === "is-now" ? " (en cours)" : " (à venir)"}</span>{etat === "is-now" && enCours && <small>{enCours}</small>}</span>
                  </li>
                );
              })}
            </ol>
            {lieu}
            {detail}
            {!finie && <p className="fd-caption pc-m0">Cette page se met à jour toute seule. Un e-mail vous prévient aussi à chaque étape.</p>}
            {finie && recommander && <div className="pc-centre">{recommander}</div>}
          </>
        )}
        <Propulse />
      </main>
    </Ecran>
  );
}
