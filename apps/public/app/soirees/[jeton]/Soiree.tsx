"use client";
/** La page d'une soirée à billets (A18) : ce qu'on y mange, le prix, les places qui restent, la règle d'annulation, puis la demande de places. Le paiement se termine sur la page du billet. */
import { CalendarDays, Info, Ticket, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Pied, Propulse } from "@/composants/briques";
import { Alerte, Compteur, Ecran, HautResto } from "@/composants/communs";
import { ecrireMontant } from "@/lib/core";
import { appelApi, messageDe } from "@/lib/client";
import { type BilletPris, pluriel, quand, type SoireePage } from "@/lib/fidelisation";
import { NB } from "@/lib/texte";
import { Refus } from "@/lib/types";
import "../../fidelisation.css";

export function Soiree({ jeton, page }: { jeton: string; page: SoireePage }) {
  const routeur = useRouter(), id = useId();
  const max = Math.max(1, Math.min(page.placesMaxParBillet, page.placesRestantes));
  const [places, setPlaces] = useState(1);
  const [choix, setChoix] = useState<Record<string, number>>({});
  const [nom, setNom] = useState(""), [email, setEmail] = useState(""), [telephone, setTelephone] = useState("");
  const [accordEmail, setAccordEmail] = useState(false), [accordSms, setAccordSms] = useState(false);
  const [erreurs, setErreurs] = useState<{ nom?: string; email?: string }>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const supplements = page.options.reduce((a, o) => a + o.supplement * Math.min(choix[o.nom] ?? 0, places), 0);
  const total = page.prix * places + supplements;

  const reserver = async () => {
    const e: typeof erreurs = {};
    if (!nom.trim()) e.nom = "Indiquez votre nom.";
    if (!email.trim()) e.email = "Indiquez votre adresse e-mail : le billet vous y sera envoyé.";
    setErreurs(e); setRefus(null);
    if (e.nom || e.email) { document.getElementById(e.nom ? `${id}-nom` : `${id}-email`)?.focus(); return; }
    // le bouton est désactivé pendant l'envoi : les places ne sont pas demandées deux fois
    if (envoi) return;
    setEnvoi(true);
    try {
      const b = await appelApi<BilletPris>("POST", `/soirees-public/${encodeURIComponent(jeton)}/billets`, {
        nom: nom.trim(), email: email.trim(), ...(telephone.trim() && { telephone: telephone.trim() }), places,
        choix: page.options.filter((o) => (choix[o.nom] ?? 0) > 0).map((o) => ({ nom: o.nom, quantite: Math.min(choix[o.nom]!, places) })),
        accords: { email: accordEmail, sms: accordSms && !!telephone.trim() },
      });
      try { if (b.prestataire) sessionStorage.setItem(`feedy-billet-${b.jeton}`, b.prestataire); } catch { /* la page du billet le redemandera */ }
      routeur.push(`/billets/${encodeURIComponent(b.jeton)}`);
      return;
    } catch (err) {
      setRefus(messageDe(err));
      if (err instanceof Refus && (err.code === "complet" || err.statut === 409)) routeur.refresh();
      document.querySelector(".pc-app > .fd-sheet")?.scrollTo({ top: 0 });
    }
    setEnvoi(false);
  };

  const ouverte = page.venteOuverte;
  return (
    <Ecran teinte={page.restaurant.teinte}>
      <HautResto nom={page.restaurant.nom} logo={page.restaurant.logo} titre={page.titre} mention={<span className="pc-line pc-serre"><CalendarDays className="fd-icon" aria-hidden="true" />{quand(page.debut)}</span>} />
      <main className="fd-sheet">
        {refus && <Alerte titre="Vos places ne sont pas réservées">{refus}</Alerte>}
        {!ouverte && <div className="fd-banner fd-banner--warning" role="status"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>La vente est fermée</b><span>{page.raisonFermeture ?? "Cette soirée n’est plus en vente."} Pour une place, appelez le restaurant.</span></div></div>}
        {page.description && <p className="pc-texte">{page.description}</p>}
        <div>
          <h2 className="fd-section-title">Au menu</h2>
          <p className="pc-texte">{page.menu}</p>
        </div>
        <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={4} aria-hidden="true"><Ticket className="fd-icon" /></span>
          <div className="fd-row-main"><div className="fd-row-sub">Prix par personne</div><div className="fd-row-title">{ecrireMontant(page.prix)}</div></div></div>
        <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={3} aria-hidden="true"><Users className="fd-icon" /></span>
          <div className="fd-row-main"><div className="fd-row-sub">Places</div><div className="fd-row-title">{page.complet ? "Complet" : `${pluriel(page.placesRestantes, "place restante", "places restantes")}`}</div></div></div>
        <p className="fd-caption pc-line pc-serre pc-m0"><Info className="fd-icon" aria-hidden="true" /><span>{page.regleAnnoncee}</span></p>

        {ouverte && (
          <form className="pc-form" onSubmit={(ev) => { ev.preventDefault(); void reserver(); }} noValidate>
            <h2 className="fd-section-title">Réserver</h2>
            <div className="pc-opt"><div><b>Nombre de places</b></div><Compteur valeur={places} max={max} changer={setPlaces} nom="Nombre de places" un="Retirer une place" plus="Ajouter une place" /></div>
            {page.options.length > 0 && (
              <fieldset className="fd-options pc-liste-opt"><legend className="fd-field-label">Options</legend>
                {page.options.map((o) => (
                  <div className="pc-opt" key={o.nom}>
                    <div><b>{o.nom}</b><small>{o.supplement > 0 ? `+${NB}${ecrireMontant(o.supplement)} par personne` : "Sans supplément"}. Pour combien de personnes ?</small></div>
                    <Compteur valeur={Math.min(choix[o.nom] ?? 0, places)} min={0} max={places} changer={(n) => setChoix({ ...choix, [o.nom]: n })} nom={`${o.nom}, nombre de personnes`} un={`Retirer ${o.nom}`} plus={`Ajouter ${o.nom}`} />
                  </div>
                ))}
              </fieldset>
            )}
            <div className="fd-field"><label htmlFor={`${id}-nom`}>Votre nom</label>
              <input className="fd-input" id={`${id}-nom`} autoComplete="name" value={nom} onChange={(e) => setNom(e.target.value)} aria-invalid={!!erreurs.nom} aria-describedby={erreurs.nom ? `${id}-nom-e` : undefined} />
              {erreurs.nom && <small id={`${id}-nom-e`} role="alert">{erreurs.nom}</small>}</div>
            <div className="fd-field"><label htmlFor={`${id}-email`}>Votre adresse e-mail</label>
              <input className="fd-input" id={`${id}-email`} type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!erreurs.email} aria-describedby={`${id}-email-e`} />
              <small id={`${id}-email-e`} role={erreurs.email ? "alert" : undefined}>{erreurs.email ?? "Votre billet et son code vous y sont envoyés."}</small></div>
            <div className="fd-field"><label htmlFor={`${id}-tel`}>Votre téléphone (facultatif)</label>
              <input className="fd-input" id={`${id}-tel`} type="tel" autoComplete="tel" inputMode="tel" value={telephone} onChange={(e) => setTelephone(e.target.value)} /></div>
            <label className="fd-option pc-accord"><input className="fd-tick" type="checkbox" checked={accordEmail} onChange={(e) => setAccordEmail(e.target.checked)} />
              <span className="fd-option-name">Recevoir les nouvelles du restaurant par e-mail<small>Facultatif. Vous pouvez vous désinscrire à tout moment.</small></span></label>
            {telephone.trim() && <label className="fd-option pc-accord"><input className="fd-tick" type="checkbox" checked={accordSms} onChange={(e) => setAccordSms(e.target.checked)} />
              <span className="fd-option-name">Recevoir les nouvelles du restaurant par SMS<small>Facultatif. Vous pouvez vous désinscrire à tout moment.</small></span></label>}
            <div className="fd-sum fd-sum--total"><span>{pluriel(places, "place")}</span><b>{ecrireMontant(total)}</b></div>
          </form>
        )}
        <Propulse />
      </main>
      {ouverte && <Pied><button className="fd-btn" type="button" aria-busy={envoi} disabled={envoi} onClick={() => void reserver()}>
        {envoi ? <span className="fd-spinner" aria-hidden="true" /> : <Ticket className="fd-icon" aria-hidden="true" />}{total > 0 ? `Réserver pour ${ecrireMontant(total)}` : "Réserver"}</button></Pied>}
    </Ecran>
  );
}
