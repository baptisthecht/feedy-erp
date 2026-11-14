"use client";
/** Ma commande en ligne : le panier, retrait ou livraison, l'adresse, les coordonnées, le récapitulatif. La commande part en une fois, puis attend son paiement. */
import { Info, Lock, PauseCircle, Plus, ShoppingBag, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { appelApi, ecrireLocal, messageDe } from "@/lib/client";
import { compter, NB } from "@/lib/texte";
import { type CommandePassee, Refus } from "@/lib/types";
import { type CommandeGardee, cleCommande, cleSuiviDe, useBoutique } from "./Boutique";
import { Pied, Propulse } from "./briques";
import { ChoixRetrait } from "./CarteEnLigne";
import { Alerte, Coupure, HautResto, useDire } from "./communs";

/** Le prestataire de la commande qui vient d'être passée, pour ouvrir le paiement sans le redemander. Gardé le temps de l'onglet. */
export const clePaiement = (suivi: string) => `feedy.paiement.${suivi}`;
const propre = (code: string) => code.replace(/\s+/g, "").toUpperCase();
type Champ = "nom" | "telephone" | "email" | "rue" | "codePostal" | "ville";
const CHAMP_DU_CODE: Record<string, Champ> = { "nom-manquant": "nom", "telephone-invalide": "telephone", "email-invalide": "email", "adresse-manquante": "rue", "hors-zone": "codePostal" };

export function CommandeEnLigne() {
  const { boutique, base, api, lien, lignes, panier, formulesPanier, formulesResolues, articles, total, retirer, retirerFormule, mode, pour, premier, prix, enLigne, recharger, pret, ecrireCreneau } = useBoutique();
  const routeur = useRouter(), dire = useDire();
  const [nom, setNom] = useState(""), [telephone, setTelephone] = useState(""), [email, setEmail] = useState("");
  const [rue, setRue] = useState(""), [codePostal, setCodePostal] = useState(""), [ville, setVille] = useState(""), [allergies, setAllergies] = useState("");
  const [erreurs, setErreurs] = useState<Partial<Record<Champ, string>>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const c = boutique.commande, livraison = mode === "livraison";

  const zone = livraison ? c.zones.find((z) => z.codesPostaux.some((x) => propre(x) === propre(codePostal))) : undefined;
  const horsZone = livraison && propre(codePostal).length >= 4 && !zone;
  const frais = zone?.frais ?? 0, minimum = livraison ? zone?.minimum ?? c.minimum : c.minimum, manque = Math.max(0, minimum - total);
  const indisponibles = [...lignes.filter((l) => !l.dispo), ...formulesResolues.filter((f) => !f.dispo)], creneau = pour ?? premier;
  const effacer = (champ: Champ) => setErreurs((e) => ({ ...e, [champ]: undefined }));

  const envoyer = async () => {
    const e: Partial<Record<Champ, string>> = {};
    if (!nom.trim()) e.nom = "Indiquez votre nom : le restaurant en a besoin pour vous remettre la commande.";
    if (!telephone.trim()) e.telephone = "Indiquez votre téléphone : le restaurant vous appelle en cas de souci.";
    if (!email.trim()) e.email = "Indiquez votre e-mail : le suivi de votre commande y est envoyé.";
    if (livraison && !rue.trim()) e.rue = "Indiquez l’adresse de livraison.";
    if (livraison && !codePostal.trim()) e.codePostal = "Indiquez le code postal.";
    else if (horsZone) e.codePostal = `Le restaurant ne livre pas au code postal ${codePostal.trim()}.${c.retrait ? " Vous pouvez choisir le retrait sur place." : ""}`;
    setErreurs(e); setRefus(null);
    const premierChamp = (["rue", "codePostal", "nom", "telephone", "email"] as Champ[]).find((x) => e[x]);
    if (premierChamp) { document.getElementById(`pc-o-${premierChamp}`)?.focus(); return; }
    // le bouton est désactivé pendant l'envoi : la commande ne part pas deux fois
    if (envoi) return;
    setEnvoi(true);
    try {
      const r = await appelApi<CommandePassee>("POST", `${api}/commandes`, {
        mode, lignes: panier.map((l) => ({ platId: l.platId, quantite: l.quantite, options: l.options, ...(l.note && { note: l.note }) })),
        ...(formulesPanier.length && { formules: formulesPanier.map((f) => ({ formuleId: f.formuleId, quantite: f.quantite, choix: f.choix.map((c) => ({ etapeId: c.etapeId, platId: c.platId, ...(c.options.length && { options: c.options }) })) })) }),
        client: { nom: nom.trim(), telephone: telephone.trim(), email: email.trim() }, pour: pour ? { date: pour.date, heure: pour.heure } : null,
        ...(livraison && { adresse: { rue: rue.trim(), codePostal: codePostal.trim(), ...(ville.trim() && { ville: ville.trim() }) } }), ...(allergies.trim() && { allergies: allergies.trim() }),
      });
      ecrireLocal(cleCommande(lien), { suivi: r.suivi, numero: r.numero } satisfies CommandeGardee);
      ecrireLocal(cleSuiviDe(r.suivi), { lien });
      try { sessionStorage.setItem(clePaiement(r.suivi), r.paiement.prestataire); } catch { /* le suivi redemandera le paiement */ }
      routeur.push(`/suivi/${r.suivi}`);
      return; // le bouton reste désactivé jusqu'au changement de page
    } catch (x) {
      const code = x instanceof Refus ? x.code : "", champ = CHAMP_DU_CODE[code];
      if (champ) { setErreurs({ [champ]: messageDe(x) }); document.getElementById(`pc-o-${champ}`)?.focus(); }
      else { setRefus(messageDe(x)); document.querySelector(".pc-app > .fd-sheet")?.scrollTo({ top: 0 }); }
      // un plat épuisé, un créneau pris, une pause : la page se remet à jour pour le montrer
      void recharger();
    }
    setEnvoi(false);
  };

  if (pret && !panier.length && !formulesPanier.length) return (
    <>
      <HautResto nom={boutique.restaurant.nom} logo={boutique.restaurant.logo} retour={base} retourNom="Revenir à la carte" titre="Ma commande" />
      <main className="fd-sheet">
        <div className="fd-empty pc-vide-haut"><span className="fd-badge" data-pastel="7" aria-hidden="true"><ShoppingBag className="fd-icon" /></span>
          <b className="pc-vide-titre">Votre commande est vide</b><p>Ajoutez des plats depuis la carte.</p><Link className="fd-btn fd-btn--inline" href={base}>Voir la carte</Link></div>
      </main>
    </>
  );

  const champ = (id: Champ, nomChamp: string, valeur: string, changer: (v: string) => void, o: { type?: string; inputMode?: "tel" | "email" | "numeric" | "text"; autoComplete: string; aide?: string; max?: number }) => (
    <div className="fd-field">
      <label htmlFor={`pc-o-${id}`}>{nomChamp}</label>
      <input className="fd-input" id={`pc-o-${id}`} type={o.type ?? "text"} inputMode={o.inputMode} autoComplete={o.autoComplete} maxLength={o.max ?? 120} value={valeur} aria-invalid={erreurs[id] ? true : undefined} aria-describedby={erreurs[id] || o.aide ? `pc-o-${id}-a` : undefined}
        onChange={(e) => { changer(e.target.value); effacer(id); }} />
      {erreurs[id] ? <span className="fd-error" id={`pc-o-${id}-a`} role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurs[id]}</span> : o.aide ? <small id={`pc-o-${id}-a`}>{o.aide}</small> : null}
    </div>
  );
  const mot = formulesPanier.length ? "article" : "plat";
  const bloque = !c.ouverte || indisponibles.length > 0 || manque > 0 || !creneau;

  return (
    <>
      <HautResto nom={boutique.restaurant.nom} logo={boutique.restaurant.logo} retour={base} retourNom="Revenir à la carte" titre="Ma commande" mention={`${compter(articles, mot)}, ${livraison ? "en livraison" : "à retirer sur place"}`} />
      <main className="fd-sheet" aria-busy={!pret}>
        <Coupure enLigne={enLigne} reessayer={() => void recharger()} />
        {refus && <Alerte titre="La commande n’est pas partie.">{refus}</Alerte>}
        {!c.ouverte && <div className="fd-banner fd-banner--warning" role="status"><PauseCircle className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>La commande en ligne est fermée pour le moment.</b><span>{c.message} Votre commande reste gardée sur ce téléphone.</span></div></div>}

        <div>
          <div className="fd-section-header"><h2>Vos plats</h2><Link href={base}>Ajouter des plats</Link></div>
          {lignes.map((l) => (
            <div className={`fd-cart-line${l.dispo ? "" : " is-out"}`} key={l.cle}>
              <span className="fd-cart-name pc-qte">{l.quantite}</span>
              <div className="fd-cart-main">
                <div className="fd-cart-name">{l.nom}</div>
                {(l.options.length > 0 || l.note) && <div className="fd-cart-opt">{[l.options.map((o) => o.nom).join(", "), l.note].filter(Boolean).join(". ")}</div>}
                {!l.dispo && <div className="fd-cart-alert"><TriangleAlert className="fd-icon" aria-hidden="true" />Indisponible depuis votre ajout</div>}
                <div className="pc-line pc-tags"><button className="fd-btn fd-btn--small" type="button" onClick={() => { retirer(l.cle); dire(`${l.nom} est retiré de la commande.`); }}><Trash2 className="fd-icon" aria-hidden="true" />Retirer<span className="fd-sr"> {l.nom}</span></button></div>
              </div>
              <div className="fd-cart-side"><span className="fd-cart-price">{l.dispo ? prix(l.prix) : ""}</span></div>
            </div>
          ))}
          {formulesResolues.map((f) => (
            <div className={`fd-cart-line${f.dispo ? "" : " is-out"}`} key={f.cle}>
              <span className="fd-cart-name pc-qte">{f.quantite}</span>
              <div className="fd-cart-main">
                <div className="fd-cart-name">{f.nom}</div>
                {f.plats.map((x, i) => <div className="fd-cart-opt" key={i}>{x.etape ? `${x.etape}${NB}: ` : ""}{x.nom}{x.options.length ? ` (${x.options.map((o) => o.nom).join(", ")})` : ""}</div>)}
                {!f.dispo && <div className="fd-cart-alert"><TriangleAlert className="fd-icon" aria-hidden="true" />Indisponible depuis votre ajout</div>}
                <div className="pc-line pc-tags"><button className="fd-btn fd-btn--small" type="button" onClick={() => { retirerFormule(f.cle); dire(`${f.nom} est retiré de la commande.`); }}><Trash2 className="fd-icon" aria-hidden="true" />Retirer<span className="fd-sr"> {f.nom}</span></button></div>
              </div>
              <div className="fd-cart-side"><span className="fd-cart-price">{f.dispo ? prix(f.prix) : ""}</span></div>
            </div>
          ))}
          <Link className="fd-btn fd-btn--small pc-gauche pc-tags" href={base}><Plus className="fd-icon" aria-hidden="true" />Ajouter des plats</Link>
        </div>

        {c.ouverte && <div><h2 className="fd-section-title">Retrait ou livraison</h2><ChoixRetrait /></div>}

        <form className="pc-form" id="pc-commande" noValidate onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
          {livraison && (
            <fieldset className="fd-options pc-form">
              <legend>Adresse de livraison</legend>
              {champ("rue", "Numéro et rue", rue, setRue, { autoComplete: "address-line1" })}
              {champ("codePostal", "Code postal", codePostal, setCodePostal, { inputMode: "numeric", autoComplete: "postal-code", max: 10 })}
              {zone && <p className="fd-caption pc-line pc-serre pc-m0" role="status"><Info className="fd-icon" aria-hidden="true" /><span>Zone «{NB}{zone.nom}{NB}»{NB}: {prix(zone.frais)} de frais de livraison{zone.minimum > 0 ? `, ${prix(zone.minimum)} de commande au minimum` : ""}.</span></p>}
              {horsZone && !erreurs.codePostal && <span className="fd-error" role="status"><TriangleAlert className="fd-icon" aria-hidden="true" />Le restaurant ne livre pas à ce code postal. Il livre{NB}: {c.zones.flatMap((z) => z.codesPostaux).join(", ")}.</span>}
              {champ("ville", "Ville", ville, setVille, { autoComplete: "address-level2" })}
            </fieldset>
          )}

          <fieldset className="fd-options pc-form">
            <legend>Vos coordonnées</legend>
            {champ("nom", "Votre nom", nom, setNom, { autoComplete: "name", max: 80, aide: livraison ? undefined : "C’est le nom à donner en venant chercher la commande." })}
            {champ("telephone", "Votre téléphone", telephone, setTelephone, { type: "tel", inputMode: "tel", autoComplete: "tel", max: 20, aide: "Le restaurant vous appelle seulement en cas de souci avec la commande." })}
            {champ("email", "Votre e-mail", email, setEmail, { type: "email", inputMode: "email", autoComplete: "email", aide: "Le suivi de la commande y est envoyé, à chaque étape. Rien d’autre." })}
          </fieldset>
          <div className="fd-field"><label htmlFor="pc-o-allergies">Une allergie à signaler <small>(facultatif)</small></label>
            <textarea className="fd-input" id="pc-o-allergies" value={allergies} maxLength={300} onChange={(e) => setAllergies(e.target.value)} placeholder="Ex. allergie sévère aux arachides" /></div>
        </form>

        <div>
          <h2 className="fd-section-title">Récapitulatif</h2>
          <div className="fd-sum"><span>{compter(articles, mot)}</span><span>{prix(total)}</span></div>
          {livraison && <div className="fd-sum"><span>Frais de livraison</span><span>{zone ? prix(frais) : "Selon votre code postal"}</span></div>}
          <div className="fd-sum"><span>{livraison ? "Livraison" : "Retrait sur place"}</span><span>{creneau ? (pour ? ecrireCreneau(pour) : `Dès que possible, ${ecrireCreneau(creneau)}`) : "Aucun créneau libre"}</span></div>
          <div className="fd-sum fd-sum--total"><span>À payer</span><b>{prix(total + frais)}</b></div>
        </div>
        {manque > 0 && <div className="fd-banner fd-banner--warning" role="status"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Le minimum de commande est de {prix(minimum)}.</b><span>Il manque {prix(manque)}{NB}: ajoutez un plat.</span></div></div>}
        {indisponibles.length > 0 && <div className="fd-banner fd-banner--warning" role="status"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{indisponibles.length > 1 ? "Des plats ne sont plus disponibles." : "Un plat n’est plus disponible."}</b><span>Retirez-{indisponibles.length > 1 ? "les" : "le"} de votre commande pour continuer.</span></div></div>}
        {c.ouverte && !creneau && <div className="fd-banner fd-banner--warning" role="status"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Aucun créneau n’est libre pour le moment.</b><span>Essayez {livraison && c.retrait ? "le retrait sur place, ou revenez" : "de revenir"} un peu plus tard.</span></div></div>}
        <p className="fd-caption pc-line pc-serre pc-m0"><Lock className="fd-icon" aria-hidden="true" /><span>Vous payez à l’étape suivante. La commande part en cuisine une fois payée.</span></p>
        <Propulse />
      </main>
      <Pied><button className="fd-btn" type="submit" form="pc-commande" disabled={bloque || envoi || !pret} aria-busy={envoi}>{envoi && <span className="fd-spinner" aria-hidden="true" />}Passer au paiement<span className="pc-fin">{prix(total + frais)}</span></button></Pied>
    </>
  );
}
