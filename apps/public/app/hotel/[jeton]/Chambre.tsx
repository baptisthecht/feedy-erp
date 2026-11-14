"use client";
/**
 * Commander depuis sa chambre d'hôtel (A48) : la carte, la commande (en chambre ou au restaurant, repas du séjour compris ou non),
 * puis « porter sur ma chambre » : le numéro de la chambre et le nom du séjour sont vérifiés par le serveur.
 */
import { BedDouble, Check, CircleCheck, Clock, Lock, Receipt, Utensils } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alerte, Coupure, Ecran, HautResto } from "@/composants/communs";
import { Pied, Propulse } from "@/composants/briques";
import { appelApi, ecrireLocal, lireLocal, messageDe, useSuivi } from "@/lib/client";
import { type ChambreCommandee, type ChambreEtat, type ChambrePage, type ChambrePortee, type LieuChambre, lignesEnvoyees, montant, REPAS, type Repas, resoudreLignes } from "@/lib/metiers";
import { enumerer, NB } from "@/lib/texte";
import { type PlatVu, Refus } from "@/lib/types";
import { CarteClients, Lignes } from "../../_metiers/Carte";
import { usePanier } from "../../_metiers/panier";
import "../../metiers.css";

type Vue = "carte" | "commande" | "suivi";
interface Gardee { commandeId: string; numero: number; lieu: LieuChambre; compris: boolean; aPayer: number }
const NOM_REPAS = Object.fromEntries(REPAS.map((r) => [r.cle, r.libelle.toLowerCase()])) as Record<Repas, string>;

export function Chambre({ jeton, page }: { jeton: string; page: ChambrePage }) {
  const { restaurant: resto, sejour } = page;
  const api = `/hotel/${encodeURIComponent(jeton)}`, cleGardee = `feedy.hotel.commande.${jeton}`;
  const panier = usePanier(`feedy.hotel.${jeton}`);
  const [vue, setVue] = useState<Vue>("carte");
  const [lieu, setLieu] = useState<LieuChambre>("chambre");
  const [repas, setRepas] = useState<Repas | null>(null);
  const [gardee, setGardee] = useState<Gardee | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  // l'écran reprend la commande en cours si la page est rechargée
  useEffect(() => { const g = lireLocal<Gardee>(cleGardee); if (g) { setGardee(g); setVue("suivi"); } }, [cleGardee]);

  const prix = useCallback((p: PlatVu) => (lieu === "chambre" ? p.prix.livraison : p.prix.surPlace), [lieu]);
  const calcul = useMemo(() => resoudreLignes(panier.lignes, page.plats, prix), [panier.lignes, page.plats, prix]);
  const quantites = useMemo(() => { const m = new Map<string, number>(); for (const l of panier.lignes) m.set(l.platId, (m.get(l.platId) ?? 0) + l.quantite); return m; }, [panier.lignes]);
  const monnaie = resto.monnaie;
  const prenable = sejour?.repasCompris.filter((r) => !sejour.repasDejaPris.includes(r)) ?? [];

  const commander = async () => {
    setErreur(null); setEnCours(true);
    try {
      const r = await appelApi<ChambreCommandee>("POST", `${api}/commandes`, { lieu, ...(repas && { repas }), lignes: lignesEnvoyees(panier.lignes) });
      const g: Gardee = { commandeId: r.commandeId, numero: r.numero, lieu: r.lieu, compris: r.compris, aPayer: r.aPayer };
      ecrireLocal(cleGardee, g); setGardee(g); panier.vider(); setVue("suivi");
    } catch (e) { setErreur(messageDe(e)); }
    setEnCours(false);
  };
  const autre = () => { ecrireLocal(cleGardee, null); setGardee(null); setErreur(null); setVue("carte"); };

  const haut = (titre?: string, retour?: () => void) => (
    <HautResto nom={resto.nom} logo={resto.logo} sous={<><BedDouble className="fd-icon" aria-hidden="true" /> Chambre {page.chambre}</>} titre={titre} retour={retour} retourNom="Revenir à la carte" />
  );

  if (vue === "suivi" && gardee) return <Suivi api={api} gardee={gardee} resto={resto} chambre={page.chambre} autre={autre} oublier={() => { ecrireLocal(cleGardee, null); setGardee(null); setVue("carte"); }} actualiser={(g) => { ecrireLocal(cleGardee, g); setGardee(g); }} />;

  if (vue === "commande") {
    const compris = !!repas && prenable.includes(repas);
    return (
      <Ecran teinte={resto.teinte}>
        {haut("Votre commande", () => setVue("carte"))}
        <main className="fd-sheet">
          {erreur && <Alerte titre="La commande n’est pas partie.">{erreur}</Alerte>}
          {calcul.lignes.length ? <Lignes lignes={calcul.lignes} monnaie={monnaie} quantite={panier.quantite} /> : <div className="fd-empty"><b className="pc-vide-titre">Votre commande est vide</b><p>Revenez à la carte pour ajouter un plat.</p></div>}
          {!calcul.toutesDispo && <Alerte titre="Un plat n’est plus disponible.">Retirez-le de votre commande, ou revenez à la carte.</Alerte>}
          <ChoixLieu lieu={lieu} changer={setLieu} />
          {sejour && sejour.repasCompris.length > 0 && (
            <div className="fd-field">
              <span className="fd-field-label" id="mt-repas">Est-ce un repas de votre séjour{NB}?</span>
              <div className="fd-pills" role="group" aria-labelledby="mt-repas">
                <button className="fd-pill" type="button" aria-pressed={repas === null} onClick={() => setRepas(null)}>Non, en supplément</button>
                {sejour.repasCompris.map((r) => <button className="fd-pill" type="button" key={r} aria-pressed={repas === r} disabled={sejour.repasDejaPris.includes(r)} onClick={() => setRepas(r)}>{REPAS.find((x) => x.cle === r)!.libelle}{sejour.repasDejaPris.includes(r) ? " (déjà pris)" : ""}</button>)}
              </div>
              <small>{enumerer(sejour.repasCompris.map((r) => NOM_REPAS[r]))} {sejour.repasCompris.length > 1 ? "sont compris" : "est compris"} dans votre séjour, une fois par jour.</small>
            </div>
          )}
          <div>
            {compris ? <div className="fd-banner fd-banner--positive"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Ce repas est compris dans votre séjour.</b><span>Rien à payer, à moins qu’il ait déjà été pris aujourd’hui : le restaurant vous le dira.</span></div></div>
              : <div className="fd-sum fd-sum--total"><span>Total</span><b>{montant(calcul.total, monnaie)}</b></div>}
          </div>
        </main>
        <Pied><button className="fd-btn" type="button" aria-busy={enCours} disabled={!calcul.lignes.length || !calcul.toutesDispo || enCours} onClick={() => void commander()}>{enCours && <span className="fd-spinner" aria-hidden="true" />}Commander<span className="pc-fin">{compris ? "Compris" : montant(calcul.total, monnaie)}</span></button></Pied>
      </Ecran>
    );
  }

  return (
    <Ecran teinte={resto.teinte}>
      {haut()}
      <main className="fd-sheet">
        {resto.ouverture && !resto.ouverture.ouvert && <div className="fd-banner fd-banner--warning" role="status"><Clock className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>La cuisine est fermée pour l’instant.</b><span>{resto.ouverture.raison ?? "Vous pouvez préparer votre commande : elle sera servie à l’ouverture."}</span></div></div>}
        {sejour ? (
          <div className="fd-banner"><Receipt className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{sejour.formuleLibelle}</b>
            <span>{sejour.repasCompris.length ? `Votre séjour comprend le ${enumerer(sejour.repasCompris.map((r) => NOM_REPAS[r]))}.${sejour.repasDejaPris.length ? ` Déjà pris aujourd’hui : ${enumerer(sejour.repasDejaPris.filter((r): r is Repas => !!r).map((r) => NOM_REPAS[r]))}.` : ""}` : "Tout ce que vous commandez est en supplément, à porter sur votre chambre."}</span></div></div>
        ) : (
          <div className="fd-banner fd-banner--warning" role="status"><Lock className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Cette chambre n’a pas de séjour en cours.</b><span>Vous pouvez lire la carte, mais pas commander. Demandez à la réception.</span></div></div>
        )}
        {page.peutCommander && <ChoixLieu lieu={lieu} changer={setLieu} />}
        <CarteClients plats={page.plats} categories={page.categories} monnaie={monnaie} prix={prix} quantites={quantites} ajouter={panier.ajouter} peut={page.peutCommander} remarque />
        <Propulse />
      </main>
      {page.peutCommander && calcul.articles > 0 && (
        <Pied><button className="fd-cartbar" type="button" onClick={() => setVue("commande")}><span className="fd-cartbar-n">{calcul.articles}</span>Voir ma commande<span className="fd-cartbar-total">{montant(calcul.total, monnaie)}</span></button></Pied>
      )}
    </Ecran>
  );
}

/** Dans la chambre ou au restaurant : le prix et la façon de servir en dépendent. */
function ChoixLieu({ lieu, changer }: { lieu: LieuChambre; changer: (l: LieuChambre) => void }) {
  return (
    <div className="fd-field">
      <span className="fd-field-label" id="mt-lieu">Où voulez-vous être servi{NB}?</span>
      <div className="fd-pills" role="group" aria-labelledby="mt-lieu">
        <button className="fd-pill" type="button" aria-pressed={lieu === "chambre"} onClick={() => changer("chambre")}><BedDouble className="fd-icon" aria-hidden="true" />Dans ma chambre</button>
        <button className="fd-pill" type="button" aria-pressed={lieu === "restaurant"} onClick={() => changer("restaurant")}><Utensils className="fd-icon" aria-hidden="true" />Au restaurant</button>
      </div>
    </div>
  );
}

/** Où en est la commande, et porter ce qu'il reste à payer sur la chambre. */
function Suivi({ api, gardee, resto, chambre, autre, oublier, actualiser }: { api: string; gardee: Gardee; resto: ChambrePage["restaurant"]; chambre: string; autre: () => void; oublier: () => void; actualiser: (g: Gardee) => void }) {
  const [etat, setEtat] = useState<ChambreEtat | null>(null);
  const [coupe, setCoupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [numero, setNumero] = useState(""), [nom, setNom] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [portee, setPortee] = useState<ChambrePortee | null>(null);
  const relire = useCallback(async () => {
    try { setEtat(await appelApi<ChambreEtat>("GET", `${api}/commandes/${gardee.commandeId}`)); setCoupe(false); }
    catch (e) { if (e instanceof Refus && e.statut === 404) { oublier(); return; } setCoupe(true); setErreur(messageDe(e)); }
  }, [api, gardee.commandeId, oublier]);
  useEffect(() => { void relire(); }, [relire]);
  const enLigne = useSuivi(null, () => void relire(), { toutesLes: 10000 });
  const porter = async (e: React.FormEvent) => {
    e.preventDefault(); setErreur(null); setEnCours(true);
    try {
      const r = await appelApi<ChambrePortee>("POST", `${api}/commandes/${gardee.commandeId}/porter`, { chambre: numero.trim(), nom: nom.trim() });
      setPortee(r); actualiser({ ...gardee, aPayer: 0 }); await relire();
    } catch (x) { setErreur(messageDe(x)); }
    setEnCours(false);
  };
  const aPayer = etat ? etat.reste : gardee.aPayer;
  const reglee = etat ? etat.reglee || etat.reste <= 0 : gardee.aPayer <= 0;
  return (
    <Ecran teinte={resto.teinte}>
      <HautResto nom={resto.nom} logo={resto.logo} sous={<><BedDouble className="fd-icon" aria-hidden="true" /> Chambre {chambre}</>} titre={etat?.servie ? "Votre commande est servie" : "Votre commande est envoyée"} mention={`Commande n°${NB}${gardee.numero}`} />
      <main className="fd-sheet">
        <Coupure enLigne={enLigne && !coupe} reessayer={() => void relire()} />
        {etat?.servie ? <div className="fd-banner fd-banner--positive" role="status"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Bon appétit.</b><span>Votre commande a été servie.</span></div></div>
          : <div className="fd-banner" role="status"><Clock className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>La cuisine prépare votre commande.</b><span>{gardee.lieu === "chambre" ? "Elle sera apportée dans votre chambre." : "Elle vous attend au restaurant."} Cette page se met à jour toute seule.</span></div></div>}
        {erreur && !portee && <Alerte titre={coupe ? "Cette page n’est pas à jour." : "L’addition n’est pas portée sur la chambre."}>{erreur}</Alerte>}
        {etat && (
          <div>
            <h2 className="fd-section-title">Votre commande</h2>
            {etat.lignes.map((l, i) => <div className="fd-cart-line" key={i}><span className="fd-cart-name pc-qte">{l.quantite}</span><div className="fd-cart-main"><div className="fd-cart-name">{l.nom}</div>{l.offert && <span className="fd-tag fd-tag--positive">Compris dans le séjour</span>}</div></div>)}
            {etat.compris ? <div className="fd-sum fd-sum--total"><span>Repas compris</span><b>{montant(0, resto.monnaie)}</b></div>
              : <div className="fd-sum fd-sum--total"><span>{reglee ? "Réglé" : "À payer"}</span><b>{montant(reglee ? etat.total : aPayer, resto.monnaie)}</b></div>}
          </div>
        )}
        {portee ? (
          <div className="fd-banner fd-banner--positive" role="status"><Check className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{montant(portee.montant, resto.monnaie)} sont portés sur la chambre {portee.chambre}.</b><span>Vous le réglerez avec la note de votre séjour, à la réception.</span></div></div>
        ) : !reglee && aPayer > 0 && (
          <form className="pc-form" onSubmit={(e) => void porter(e)}>
            <h2 className="fd-section-title">Porter sur ma chambre</h2>
            <p className="pc-desc pc-m0">Pour régler {montant(aPayer, resto.monnaie)} avec la note de votre séjour, confirmez le numéro de votre chambre et le nom de la réservation.</p>
            <div className="fd-field"><label htmlFor="mt-chambre">Numéro de la chambre</label><input className="fd-input" id="mt-chambre" value={numero} onChange={(e) => setNumero(e.target.value)} autoComplete="off" inputMode="text" required /></div>
            <div className="fd-field"><label htmlFor="mt-nom">Nom de la réservation</label><input className="fd-input" id="mt-nom" value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="family-name" required /></div>
            <button className="fd-btn" type="submit" aria-busy={enCours} disabled={enCours || !numero.trim() || !nom.trim()}>{enCours && <span className="fd-spinner" aria-hidden="true" />}Porter sur ma chambre<span className="pc-fin">{montant(aPayer, resto.monnaie)}</span></button>
            <p className="fd-caption pc-m0">Après plusieurs essais ratés, la réception doit porter l’addition.</p>
          </form>
        )}
        <button className="fd-btn fd-btn--secondary" type="button" onClick={autre}>Commander autre chose</button>
        <Propulse />
      </main>
    </Ecran>
  );
}
