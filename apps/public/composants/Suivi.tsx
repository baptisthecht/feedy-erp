"use client";
/** Écran 4 : commande envoyée et suivi (maquette 4). */
import { Bell, Check, ChevronRight, CircleCheck, Clock, Plus, Receipt, Utensils } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { compter, NB } from "@/lib/texte";
import type { Etape } from "@/lib/types";
import { BandeauConnexion, Fenetre, Haut, Pied } from "./briques";
import { detail, MOT_ETAPE } from "./Commande";
import { useTable } from "./Table";

const RANG: Record<Etape, number> = { "en-attente": 0, recue: 1, "en-preparation": 2, prete: 3, servie: 4 };
const HAUT: Record<Etape, [string, string]> = {
  "en-attente": ["Commande envoyée", "Un serveur va la valider."],
  recue: ["C’est parti", "Votre commande est en cuisine."],
  "en-preparation": ["Votre commande", "La cuisine s’en occupe."],
  prete: ["Votre commande", "Elle est prête, elle arrive."],
  servie: ["Bon appétit", "Tout est à votre table."],
};

export function Suivi() {
  const { carte, etat, base, prix, appel, dire } = useTable();
  const [appelEnCours, setAppelEnCours] = useState<string | null>(null);
  const [souci, setSouci] = useState(false);
  const [texte, setTexte] = useState("");
  const [repondu, setRepondu] = useState(false);

  const lignes = etat.commande, etape = etat.etape ?? null;
  const plats = lignes.reduce((a, l) => a + l.quantite, 0);
  const parPlat = carte.montre.suiviParPlat && lignes.some((l) => l.etape);
  const servis = lignes.filter((l) => l.etape === "servie").reduce((a, l) => a + l.quantite, 0);
  const aTable = etape === "servie" || servis > 0;

  const appeler = async (sorte: "serveur" | "retour", message: string | undefined, merci: string) => {
    setAppelEnCours(sorte);
    try { await appel("POST", "/appels", { sorte, ...(message && { message }) }); dire(merci); if (sorte === "retour") setRepondu(true); setSouci(false); setTexte(""); }
    catch (e) { dire(e instanceof Error ? e.message : ""); }
    setAppelEnCours(null);
  };

  if (!etape || !lignes.length) return (
    <>
      <Haut retour={base} retourNom="Revenir à la carte" droite={<span className="fd-label">Table {carte.table}</span>} titre="Votre commande" sous="Rien n’est encore parti en cuisine." />
      <main className="fd-sheet">
        <BandeauConnexion />
        <div className="fd-empty pc-vide-haut">
          <span className="fd-badge" data-pastel="7" aria-hidden="true"><Utensils className="fd-icon" /></span>
          <b className="pc-vide-titre">Aucune commande en cours</b>
          <p>{etat.panier.length ? "Des plats attendent dans votre commande. Envoyez-les en cuisine quand la table est prête." : "Choisissez vos plats sur la carte, puis envoyez-les en cuisine."}</p>
          <Link className="fd-btn fd-btn--inline" href={etat.panier.length ? `${base}/commande` : base}>{etat.panier.length ? "Voir ma commande" : "Voir la carte"}</Link>
        </div>
      </main>
    </>
  );

  const [titre, sousTitre] = HAUT[etape];
  const rang = RANG[etape];
  const pas = (n: number, nom: string, enCours?: string) => {
    const etatPas = rang > n || etape === "servie" ? "is-done" : rang === n ? "is-now" : "";
    return (
      <li className={`fd-step ${etatPas}`} aria-current={etatPas === "is-now" ? "step" : undefined}>
        <span className="fd-step-dot" aria-hidden="true">{etatPas === "is-done" && <Check className="fd-icon" />}</span>
        <span className="fd-step-main">{nom}<span className="fd-sr">{etatPas === "is-done" ? " (fait)" : etatPas === "is-now" ? " (en cours)" : " (à venir)"}</span>{etatPas === "is-now" && enCours && <small>{enCours}</small>}</span>
      </li>
    );
  };
  const action = (icone: ReactNode, pastel: number, nom: string, det: string) => (
    <><span className="fd-badge" data-pastel={pastel} aria-hidden="true">{icone}</span><span className="fd-row-main"><span className="fd-row-title">{nom}</span><span className="fd-row-sub">{det}</span></span><ChevronRight className="fd-icon" aria-hidden="true" /></>
  );
  const payable = carte.peut.payer && !!etat.addition && etat.addition.reste > 0;

  return (
    <>
      <Haut retour={base} retourNom="Revenir à la carte" droite={<span className="fd-label">Table {carte.table}</span>} titre={titre}
        sous={parPlat && etape !== "servie" && etape !== "en-attente" && servis > 0 ? `${servis} ${servis > 1 ? "plats" : "plat"} sur ${plats} ${servis > 1 ? "sont" : "est"} à votre table.` : sousTitre} />
      <main className="fd-sheet">
        <BandeauConnexion />
        {etape === "en-attente" && <div className="fd-banner fd-banner--warning" role="status"><Clock className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{compter(plats, "plat")} en attente.</b><span>Un serveur valide votre commande avant qu’elle parte en cuisine.</span></div></div>}
        {etape === "recue" && <div className="fd-banner fd-banner--positive" role="status"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{plats > 1 ? `${plats} plats envoyés en cuisine.` : "1 plat envoyé en cuisine."}</b><span>Cet écran se met à jour tout seul.</span></div></div>}

        {parPlat && servis > 0 && (
          <div className="fd-arc fd-arc--lg pc-arc" style={{ "--p": (servis / plats).toFixed(2) } as React.CSSProperties} role="img" aria-label={`${servis} sur ${plats} servis`}>
            <svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22.5" pathLength="360" /><circle cx="24" cy="24" r="22.5" pathLength="360" /></svg>
            <span className="pc-arc-texte" aria-hidden="true"><span className="fd-hero pc-arc-n">{servis} sur {plats}</span><span className="fd-caption">servis</span></span>
          </div>
        )}

        <ol className="fd-steps" aria-label="Étapes de la commande">
          {etape === "en-attente" ? pas(0, "En attente de validation", "Un serveur va la valider") : pas(1, "Commande reçue", "La cuisine l’a reçue")}
          {pas(2, "En préparation", "La cuisine s’en occupe")}
          {pas(3, "Prête", "Elle arrive à votre table")}
          {pas(4, "Servie à votre table")}
        </ol>

        {parPlat && (
          <div><h2 className="fd-section-title">Plat par plat</h2>
            {lignes.map((l) => {
              const e = MOT_ETAPE[l.etape ?? "recue"];
              return (
                <div className="fd-cart-line" key={l.id}><span className="fd-cart-name pc-qte">{l.quantite}</span>
                  <div className="fd-cart-main"><div className="fd-cart-name">{l.nom}</div>{detail(l) && <div className="fd-cart-opt">{detail(l)}</div>}</div>
                  <div className="fd-cart-side"><span className={`fd-tag${e.sorte ? ` fd-tag--${e.sorte}` : ""}`}>{e.icone === "check" ? <Check className="fd-icon" aria-hidden="true" /> : e.icone === "bell" ? <Bell className="fd-icon" aria-hidden="true" /> : <Clock className="fd-icon" aria-hidden="true" />}{e.mot}</span></div></div>
              );
            })}
          </div>
        )}

        {aTable && (
          <div className="fd-card pc-question">
            <h2 className="fd-card-title">Tout se passe bien{NB}?</h2>
            {repondu ? <p className="fd-caption pc-legende" role="status">Merci. Votre réponse est transmise à l’équipe.</p> : (
              <div className="pc-line">
                <button className="fd-btn fd-btn--small" type="button" disabled={appelEnCours === "retour"} onClick={() => void appeler("retour", "Tout se passe bien.", "Merci. L’équipe est prévenue.")}><Check className="fd-icon" aria-hidden="true" />Oui, tout va bien</button>
                <button className="fd-btn fd-btn--small" type="button" onClick={() => setSouci(true)}>Signaler un souci</button>
              </div>
            )}
          </div>
        )}

        <div><h2 className="fd-section-title">Et maintenant</h2>
          {carte.peut.commander && <Link className="fd-row" href={base}>{action(<Plus className="fd-icon" />, 1, "Commander autre chose", "Un verre, un dessert, un café")}</Link>}
          <button className="fd-row pc-action" type="button" disabled={appelEnCours === "serveur"} onClick={() => void appeler("serveur", undefined, "Votre serveur est prévenu.")}>{action(<Bell className="fd-icon" />, 3, "Appeler le serveur", "Il vient à votre table")}</button>
          {payable && <Link className="fd-row" href={`${base}/addition`}>{action(<Receipt className="fd-icon" />, 5, "Voir l’addition", "Payer et partager depuis votre téléphone")}</Link>}
        </div>
      </main>

      {payable && etape === "servie" && (
        <Pied><Link className="fd-btn" href={`${base}/addition`}>Voir l’addition<span className="pc-fin">{prix(etat.addition!.reste)}</span></Link></Pied>
      )}

      <Fenetre ouverte={souci} fermer={() => setSouci(false)} titre={`Que se passe-t-il${NB}?`}>
        <form onSubmit={(e) => { e.preventDefault(); void appeler("retour", texte.trim() || "Un souci à la table.", "Votre message est transmis. Un serveur vient vous voir."); }}>
          <div className="fd-field"><label htmlFor="pc-souci">Votre message pour l’équipe <small>(facultatif)</small></label>
            <textarea className="fd-input" id="pc-souci" value={texte} maxLength={300} onChange={(e) => setTexte(e.target.value)} placeholder="Ex. il manque un plat" /></div>
          <div className="fd-dialog-actions">
            <button className="fd-btn" type="submit" disabled={appelEnCours === "retour"}>Prévenir un serveur</button>
            <button className="fd-btn fd-btn--secondary" type="button" onClick={() => setSouci(false)}>Annuler</button>
          </div>
        </form>
      </Fenetre>
    </>
  );
}
