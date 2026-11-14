"use client";
/** Écran 7 : le reçu (maquette 7). Ce qui a été payé, le pourboire à part, ce qu'il reste à la table. */
import { Check, CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { heure, NB } from "@/lib/texte";
import { BandeauConnexion, Haut, Pied, Propulse } from "./briques";
import { useTable } from "./Table";

export function Recu() {
  const { carte, etat, base, prix, recu, appel, dire, choisir } = useTable();
  // ce qui vient d'être payé ne doit pas pouvoir être repayé en revenant en arrière
  useEffect(() => { choisir(null); }, [choisir]);
  const [email, setEmail] = useState("");
  const [envoi, setEnvoi] = useState<"" | "encours" | "parti">("");
  const [erreur, setErreur] = useState<string | null>(null);
  const routeur = useRouter();
  useEffect(() => { if (!recu) routeur.replace(`${base}/addition`); }, [recu, routeur, base]);
  if (!recu) return <main className="fd-sheet" aria-busy="true" />;

  // l'addition continue de vivre : si un autre convive paie pendant qu'on lit le reçu, le reste se met à jour
  const reste = etat.addition?.reste ?? recu.reste, reglee = etat.addition?.reglee ?? recu.reglee;
  const envoyer = async () => {
    setErreur(null); setEnvoi("encours");
    try { await appel("POST", `/paiements/${recu.paiementId}/recu`, { email: email.trim() }); setEnvoi("parti"); dire("Le reçu est parti à cette adresse."); }
    catch (e) { setErreur(e instanceof Error ? e.message : ""); setEnvoi(""); }
  };
  const le = new Date(recu.le);
  const date = `${new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(le)} à ${heure(le)}`;
  return (
    <>
      <Haut droite={<span className="fd-label">Table {carte.table}</span>} titre="Merci" sous="Votre paiement est passé." />
      <main className="fd-sheet">
        <BandeauConnexion />
        <div className="fd-banner fd-banner--positive" role="status"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main">
          <b>{prix(recu.montant + recu.pourboire)} payés.</b>
          <span>{reglee ? "L’addition de la table est réglée." : `Il reste ${prix(reste)} à régler pour la table.`}</span></div></div>
        <div>
          <div className="fd-sum"><span>{recu.libelle}</span><span>{prix(recu.montant)}</span></div>
          <div className="fd-sum"><span>Pourboire</span><span>{prix(recu.pourboire)}</span></div>
          <div className="fd-sum fd-sum--total"><span>Payé</span><b>{prix(recu.montant + recu.pourboire)}</b></div>
          <p className="fd-caption pc-legende">{date.charAt(0).toUpperCase() + date.slice(1)}. {carte.restaurant.nom}, table {carte.table}{etat.numero ? `, commande n°${NB}${etat.numero}` : ""}.</p>
        </div>
        {reglee ? (
          <div className="fd-empty"><span className="fd-badge" data-pastel="1" aria-hidden="true"><Check className="fd-icon" /></span>
            <b className="pc-vide-titre">L’addition est réglée</b><p>Vous pouvez partir quand vous voulez. À bientôt.</p></div>
        ) : (
          <div className="fd-card"><div className="fd-sum"><span>Total de la table</span><span>{prix(etat.addition?.total ?? 0)}</span></div>
            <div className="fd-sum"><span>Déjà payé</span><span>{prix(etat.addition?.paye ?? 0)}</span></div>
            <div className="fd-sum fd-sum--total"><span>Reste à la table</span><b>{prix(reste)}</b></div></div>
        )}
        <form className="pc-recu" onSubmit={(e) => { e.preventDefault(); void envoyer(); }} noValidate>
          <h2 className="fd-section-title">Garder une trace</h2>
          <div className="fd-field">
            <label htmlFor="pc-email">Votre adresse e-mail</label>
            <input className="fd-input" id="pc-email" type="email" inputMode="email" autoComplete="email" value={email} aria-invalid={erreur ? true : undefined} aria-describedby={erreur ? "pc-email-e" : "pc-email-a"}
              onChange={(e) => { setEmail(e.target.value); setErreur(null); if (envoi === "parti") setEnvoi(""); }} />
            {erreur ? <span className="fd-error" id="pc-email-e" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreur}</span> : <small id="pc-email-a">{envoi === "parti" ? "Le reçu est parti à cette adresse." : "Elle sert seulement à vous envoyer ce reçu."}</small>}
          </div>
          <button className="fd-btn fd-btn--secondary" type="submit" disabled={!email.trim() || envoi !== ""} aria-busy={envoi === "encours"}>{envoi === "encours" && <span className="fd-spinner" aria-hidden="true" />}Recevoir le reçu par e-mail</button>
        </form>
        <Propulse />
      </main>
      <Pied>{reglee ? <Link className="fd-btn fd-btn--secondary" href={base}>Revenir à la carte</Link> : <Link className="fd-btn fd-btn--secondary" href={`${base}/addition`}>Revenir à l’addition</Link>}</Pied>
    </>
  );
}
