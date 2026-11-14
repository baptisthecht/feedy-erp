"use client";
/** Réserver une table (A11) : les personnes, le jour, l'heure ; puis le nom et de quoi être joint ; puis la confirmation. Sans compte. */
import { CalendarCheck, CircleCheck, Clock, Hourglass, Info, Mail, ShieldCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { appelApi, ecrireLocal, lireLocal, messageDe, useMonte } from "@/lib/client";
import { adresseDe, compter, heureFr, jourFr, jourProche, majuscule, montant, NB } from "@/lib/texte";
import { type CreneauVu, type GarantieDemandee, Refus, type ReservationPrise } from "@/lib/types";
import { Fenetre, Pied, Propulse } from "./briques";
import { MentionOuverture, useAccueil } from "./Accueil";
import { ChoixCreneau, heuresProches, useCreneaux } from "./ChoixCreneau";
import { Alerte, HautResto, LienAGarder } from "./communs";

/** La dernière réservation prise depuis ce téléphone : son lien, pour la retrouver en rouvrant la page. */
export const cleReservation = (jeton: string) => `feedy.reservation.${jeton}`;
export interface ReservationGardee { lien: string; date: string; heure: string }

const DEMANDES = ["Chaise haute", "Allergie", "Anniversaire", "Terrasse"];
type Etape = "choix" | "coordonnees" | "faite";
/** Les refus qui demandent de choisir une autre heure ou un autre jour. */
const A_RECHOISIR = ["ferme", "horaires-manquants", "trop-proche", "trop-loin", "creneau-passe", "trop-tard-dans-le-service", "groupe-trop-grand"];

export function Reserver() {
  const { api, base, page, jeton } = useAccueil();
  const regles = page.reservations!, resto = page.restaurant, monte = useMonte();
  const [etape, setEtape] = useState<Etape>("choix");
  const [couverts, setCouverts] = useState(Math.min(2, regles.groupeMax));
  const [date, setDate] = useState(page.aujourdhui);
  const [heure, setHeure] = useState<string | null>(null);
  const [attente, setAttente] = useState(false);
  const creneaux = useCreneaux(api, date, couverts);
  /** Une heure complète : on propose les heures proches et la liste d'attente. */
  const [complet, setComplet] = useState<{ heure: string; autres: string[] } | null>(null);
  const [nom, setNom] = useState(""), [email, setEmail] = useState(""), [telephone, setTelephone] = useState("");
  const [choisies, setChoisies] = useState<string[]>([]), [precisions, setPrecisions] = useState("");
  const [accordEmail, setAccordEmail] = useState(false), [accordSms, setAccordSms] = useState(false), [politique, setPolitique] = useState(false);
  const [garantieDite, setGarantieDite] = useState<GarantieDemandee | null>(null);
  const [erreurs, setErreurs] = useState<{ nom?: string; email?: string; telephone?: string; contact?: string; politique?: string }>({});
  const [refus, setRefus] = useState<{ message: string; rechoisir: boolean } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [prise, setPrise] = useState<ReservationPrise | null>(null);
  const [gardee, setGardee] = useState<ReservationGardee | null>(null);
  const feuille = useRef<HTMLElement>(null);

  useEffect(() => { const g = lireLocal<ReservationGardee>(cleReservation(jeton)); if (g?.lien && g.date >= page.aujourdhui) setGardee(g); }, [jeton, page.aujourdhui]);
  // à chaque étape, on repart du haut, et le titre prend le focus : un lecteur d'écran annonce où l'on est
  useEffect(() => { feuille.current?.scrollTo({ top: 0 }); if (etape !== "choix") document.querySelector<HTMLElement>(".fd-screen-top h1")?.focus(); }, [etape]);

  const garantie = creneaux.donnees?.garantie ?? garantieDite;
  const quand = heure ? `${majuscule(jourProche(date, page.aujourdhui))} à ${heureFr(heure)}, pour ${compter(couverts, "personne")}` : "";

  const choisirHeure = (c: CreneauVu) => {
    setRefus(null);
    if (!c.libre) { setComplet({ heure: c.heure, autres: heuresProches(creneaux.donnees?.creneaux ?? [], c.heure) }); return; }
    setHeure(c.heure); setAttente(false); setEtape("coordonnees");
  };
  const retenir = (h: string, listeAttente: boolean) => { setComplet(null); setHeure(h); setAttente(listeAttente); setRefus(null); setEtape("coordonnees"); };
  const rechoisir = () => { setRefus(null); setHeure(null); setEtape("choix"); creneaux.relire(); };

  const demandes = [...choisies, precisions.trim()].filter(Boolean).join(". ");
  const reserver = async () => {
    const e: typeof erreurs = {};
    if (!nom.trim()) e.nom = "Indiquez le nom de la réservation.";
    if (!email.trim() && !telephone.trim()) e.contact = "Indiquez un e-mail ou un téléphone, pour que le restaurant puisse vous joindre.";
    if (garantie && !politique) e.politique = "Acceptez ces conditions pour réserver.";
    setErreurs(e); setRefus(null);
    if (Object.keys(e).length) { document.getElementById(e.nom ? "pc-r-nom" : e.contact ? "pc-r-email" : "pc-r-politique")?.focus(); return; }
    if (!heure || envoi) return;
    setEnvoi(true);
    try {
      const p = await appelApi<ReservationPrise>("POST", `${api}/reservations`, {
        nom: nom.trim(), couverts, date, heure, email: email.trim() || null, telephone: telephone.trim() || null, demandes: demandes || null,
        accords: { email: accordEmail && !!email.trim(), sms: accordSms && !!telephone.trim() }, listeAttente: attente, ...(garantie && { politiqueAcceptee: politique }),
      });
      ecrireLocal(cleReservation(jeton), { lien: p.lien, date: p.date, heure: p.heure } satisfies ReservationGardee);
      setPrise(p); setEtape("faite");
    } catch (x) {
      const code = x instanceof Refus ? x.code : "", message = messageDe(x);
      if (code === "creneau-complet") {
        // quelqu'un vient de prendre la dernière table : le serveur dit quelles heures restent
        const autres = x instanceof Refus && Array.isArray(x.detail?.autres) ? (x.detail.autres as string[]) : [];
        setComplet({ heure, autres }); creneaux.relire();
      } else if (code === "politique-a-accepter") {
        const g = x instanceof Refus ? (x.detail?.garantie as GarantieDemandee | undefined) : undefined;
        if (g) setGarantieDite(g);
        setPolitique(false); setErreurs({ politique: "Une garantie est demandée pour cette réservation. Lisez ses conditions, puis acceptez-les pour réserver." });
      } else if (code === "nom-manquant") setErreurs({ nom: message });
      else if (code === "coordonnees-manquantes") setErreurs({ contact: message });
      else if (code === "email-invalide") setErreurs({ email: message });
      else if (code === "telephone-invalide") setErreurs({ telephone: message });
      else setRefus({ message, rechoisir: A_RECHOISIR.includes(code) });
    }
    setEnvoi(false);
  };

  // ---------- La confirmation
  if (etape === "faite" && prise) {
    const enAttente = prise.etat === "en-attente", adresse = monte ? `${location.origin}${base}/reservation/${prise.lien}` : "";
    return (
      <>
        <HautResto nom={resto.nom} logo={resto.logo} titre={enAttente ? "Vous êtes sur la liste d’attente" : "C’est réservé"} mention={`${majuscule(jourFr(prise.date))} à ${heureFr(prise.heure)}, pour ${compter(prise.couverts, "personne")}`} />
        <main className="fd-sheet" ref={feuille}>
          {enAttente ? (
            <div className="fd-banner fd-banner--warning" role="status"><Hourglass className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre table n’est pas encore réservée.</b>
              <span>Il n’y a plus de table à cette heure. Si une table se libère, votre réservation est confirmée{prise.confirmationEnvoyee ? " et nous vous écrivons aussitôt" : ""}.</span></div></div>
          ) : (
            <div className="fd-banner fd-banner--positive" role="status"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre table est réservée.</b>
              <span>Au nom de {prise.nom}, chez {resto.nom}.</span></div></div>
          )}

          {prise.confirmationEnvoyee ? (
            <div className="fd-banner" role="status"><Mail className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Un e-mail part à {email.trim()}.</b>
              <span>Il contient le lien pour modifier ou annuler votre réservation.</span></div></div>
          ) : (
            <div className="fd-card pc-bloc">
              <h2 className="fd-card-title">Gardez ce lien</h2>
              <p className="pc-m0">Vous n’avez pas demandé d’e-mail{NB}: aucun message ne vous est envoyé. Ce lien est le seul moyen de modifier ou d’annuler votre réservation.</p>
              {adresse && <LienAGarder adresse={adresse} nom="Le lien de votre réservation" />}
              <p className="fd-caption pc-m0">Ce téléphone le garde aussi{NB}: en rouvrant cette page, vous retrouverez votre réservation.</p>
            </div>
          )}

          {prise.garantie && <BlocGarantie sorte={prise.garantie.sorte} montantEcrit={montant(prise.garantie.montant, resto.monnaie)} politique={prise.garantie.politique} />}

          <div>
            <h2 className="fd-section-title">Votre réservation</h2>
            <div className="fd-sum"><span>Jour</span><span>{majuscule(jourFr(prise.date))}</span></div>
            <div className="fd-sum"><span>Heure</span><span>{heureFr(prise.heure)}</span></div>
            <div className="fd-sum"><span>Personnes</span><span>{prise.couverts}</span></div>
            {prise.demandes && <div className="fd-sum"><span>Demandes</span><span>{prise.demandes}</span></div>}
            {adresseDe(resto) && <p className="fd-caption pc-legende">{resto.nom}, {adresseDe(resto)}{resto.telephone ? `. Téléphone${NB}: ${resto.telephone}` : ""}.</p>}
          </div>
          <Propulse />
        </main>
        <Pied><Link className="fd-btn fd-btn--secondary" href={`${base}/reservation/${prise.lien}`}>Voir ou modifier ma réservation</Link></Pied>
      </>
    );
  }

  // ---------- Le nom et de quoi être joint
  if (etape === "coordonnees" && heure) {
    return (
      <>
        <HautResto nom={resto.nom} logo={resto.logo} retour={rechoisir} retourNom="Revenir au choix de l’heure" titre={attente ? "S’inscrire sur la liste d’attente" : "Vos coordonnées"} mention={quand} />
        <main className="fd-sheet" ref={feuille}>
          {refus && <Alerte titre="La réservation n’est pas faite." action={refus.rechoisir ? <button className="fd-btn fd-btn--small" type="button" onClick={rechoisir}>Choisir une autre heure</button> : undefined}>{refus.message}</Alerte>}
          {attente && (
            <div className="fd-banner fd-banner--warning"><Hourglass className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{heureFr(heure)} est complet.</b>
              <span>Vous vous inscrivez sur la liste d’attente. Si une table se libère, votre réservation est confirmée.</span></div></div>
          )}
          <form className="pc-form" id="pc-reserver" noValidate onSubmit={(e) => { e.preventDefault(); void reserver(); }}>
            <div className="fd-field">
              <label htmlFor="pc-r-nom">Votre nom</label>
              <input className="fd-input" id="pc-r-nom" value={nom} maxLength={120} autoComplete="name" enterKeyHint="next" aria-invalid={erreurs.nom ? true : undefined} aria-describedby={erreurs.nom ? "pc-r-nom-e" : undefined}
                onChange={(e) => { setNom(e.target.value); setErreurs((x) => ({ ...x, nom: undefined })); }} />
              {erreurs.nom && <span className="fd-error" id="pc-r-nom-e" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurs.nom}</span>}
            </div>
            <div className="fd-field">
              <label htmlFor="pc-r-email">Votre e-mail</label>
              <input className="fd-input" id="pc-r-email" type="email" inputMode="email" autoComplete="email" enterKeyHint="next" value={email} aria-invalid={erreurs.email || erreurs.contact ? true : undefined} aria-describedby="pc-r-contact"
                onChange={(e) => { setEmail(e.target.value); if (!e.target.value.trim()) setAccordEmail(false); setErreurs((x) => ({ ...x, email: undefined, contact: undefined })); }} />
              {erreurs.email && <span className="fd-error" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurs.email}</span>}
            </div>
            <div className="fd-field">
              <label htmlFor="pc-r-tel">Votre téléphone</label>
              <input className="fd-input" id="pc-r-tel" type="tel" inputMode="tel" autoComplete="tel" enterKeyHint="next" value={telephone} aria-invalid={erreurs.telephone || erreurs.contact ? true : undefined} aria-describedby="pc-r-contact"
                onChange={(e) => { setTelephone(e.target.value); if (!e.target.value.trim()) setAccordSms(false); setErreurs((x) => ({ ...x, telephone: undefined, contact: undefined })); }} />
              {erreurs.telephone && <span className="fd-error" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurs.telephone}</span>}
              {erreurs.contact ? <span className="fd-error" id="pc-r-contact" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurs.contact}</span>
                : <small id="pc-r-contact">Un e-mail ou un téléphone suffit. Il sert au restaurant pour vous joindre au sujet de cette réservation.</small>}
            </div>

            <fieldset className="fd-options">
              <legend>Ce que vous acceptez de recevoir<small>Facultatif</small></legend>
              <label className="fd-option pc-accord"><span className="fd-option-name">La confirmation et le rappel par e-mail
                <small>{email.trim() ? "Avec le lien pour modifier ou annuler. Sans cet accord, aucun e-mail ne part : le lien s’affiche seulement à l’écran." : "Indiquez d’abord votre e-mail."}</small></span>
                <input className="fd-tick" type="checkbox" checked={accordEmail} disabled={!email.trim()} onChange={(e) => setAccordEmail(e.target.checked)} /></label>
              <label className="fd-option pc-accord"><span className="fd-option-name">Le rappel par SMS
                <small>{telephone.trim() ? "Un message avant votre venue, si le restaurant en envoie. Rien d’autre." : "Indiquez d’abord votre téléphone."}</small></span>
                <input className="fd-tick" type="checkbox" checked={accordSms} disabled={!telephone.trim()} onChange={(e) => setAccordSms(e.target.checked)} /></label>
            </fieldset>

            <div className="pc-bloc">
              <div className="fd-section-header"><h2>Une demande particulière{NB}?</h2><span className="fd-caption">Facultatif</span></div>
              <div className="fd-pills" role="group" aria-label="Demandes courantes">
                {DEMANDES.map((d) => <button className="fd-pill" type="button" key={d} aria-pressed={choisies.includes(d)} onClick={() => setChoisies((c) => (c.includes(d) ? c.filter((x) => x !== d) : [...c, d]))}>{d}</button>)}
              </div>
              <div className="fd-field">
                <label htmlFor="pc-r-demandes">Précisions pour le restaurant</label>
                <textarea className="fd-input" id="pc-r-demandes" value={precisions} maxLength={400} onChange={(e) => setPrecisions(e.target.value)} placeholder={choisies.includes("Allergie") ? "Ex. allergie aux fruits à coque" : "Ex. une table au calme"} />
              </div>
            </div>

            {garantie && (
              <div className="pc-bloc">
                <BlocGarantie sorte={garantie.sorte} montantEcrit={montant(garantie.montant, resto.monnaie)} politique={garantie.politique} />
                <label className="fd-option pc-accord"><span className="fd-option-name">J’ai lu et j’accepte ces conditions d’annulation
                  {erreurs.politique && <span className="fd-error" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurs.politique}</span>}</span>
                  <input className="fd-tick" id="pc-r-politique" type="checkbox" checked={politique} aria-invalid={erreurs.politique ? true : undefined} onChange={(e) => { setPolitique(e.target.checked); setErreurs((x) => ({ ...x, politique: undefined })); }} /></label>
              </div>
            )}
          </form>
          <Propulse />
        </main>
        <Pied><button className="fd-btn" type="submit" form="pc-reserver" disabled={envoi} aria-busy={envoi}>{envoi && <span className="fd-spinner" aria-hidden="true" />}{attente ? "M’inscrire sur la liste d’attente" : "Réserver"}</button></Pied>
        <FenetreComplet complet={complet} fermer={() => setComplet(null)} retenir={retenir} />
      </>
    );
  }

  // ---------- Les personnes, le jour, l'heure
  return (
    <>
      <HautResto nom={resto.nom} logo={resto.logo} sous="Réserver une table" mention={<MentionOuverture restaurant={resto} />} />
      <main className="fd-sheet" ref={feuille}>
        {gardee && (
          <div className="fd-banner pc-resume"><CalendarCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Vous avez une réservation.</b><span>{majuscule(jourFr(gardee.date))} à {heureFr(gardee.heure)}.</span></div>
            <Link className="fd-btn fd-btn--small" href={`${base}/reservation/${gardee.lien}`}>La voir</Link></div>
        )}
        {refus && <Alerte titre="La réservation n’est pas faite.">{refus.message}</Alerte>}
        <ChoixCreneau aujourdhui={page.aujourdhui} groupeMax={regles.groupeMax} horizonJours={regles.horizonJours} telephone={resto.telephone} sansHoraires={resto.ouverture === null}
          couverts={couverts} date={date} heure={null} creneaux={creneaux} surCouverts={setCouverts} surDate={setDate} surHeure={choisirHeure} />
        {creneaux.donnees?.garantie && (
          <div className="fd-banner"><ShieldCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>{creneaux.donnees.garantie.sorte === "acompte" ? `Un acompte de ${montant(creneaux.donnees.garantie.montant, resto.monnaie)} est demandé.` : "Une empreinte de carte est demandée."}</b>
            <span>Ses conditions d’annulation vous sont montrées avant de réserver.</span></div></div>
        )}
        <p className="fd-caption pc-line pc-serre pc-m0"><Clock className="fd-icon" aria-hidden="true" /><span>Choisissez une heure, puis indiquez votre nom. Aucun compte à créer.</span></p>
        <Propulse />
      </main>
      <FenetreComplet complet={complet} fermer={() => setComplet(null)} retenir={retenir} />
    </>
  );
}

/** La garantie demandée, dite sans détour : aucun paiement n'est pris en ligne pour l'instant. */
export function BlocGarantie({ sorte, montantEcrit, politique }: { sorte: "acompte" | "empreinte"; montantEcrit: string; politique: string }) {
  return (
    <div className="fd-card pc-bloc">
      <h2 className="fd-card-title">{sorte === "acompte" ? `Acompte de ${montantEcrit}` : `Empreinte de carte, ${montantEcrit} au plus`}</h2>
      <p className="pc-m0">{politique}</p>
      <p className="fd-caption pc-line pc-serre pc-m0"><Info className="fd-icon" aria-hidden="true" /><span>Aucun paiement n’est pris sur cette page, et aucune carte ne vous est demandée ici. Le restaurant vous dira comment régler cette garantie.</span></p>
    </div>
  );
}

/** L'heure demandée est complète : les heures libres les plus proches, ou la liste d'attente. */
export function FenetreComplet({ complet, fermer, retenir, sansAttente }: { complet: { heure: string; autres: string[] } | null; fermer: () => void; retenir: (heure: string, listeAttente: boolean) => void; sansAttente?: boolean }) {
  return (
    <Fenetre ouverte={complet !== null} fermer={fermer} titre={complet ? `${heureFr(complet.heure)} est complet` : ""}>
      {complet && (
        <>
          {complet.autres.length > 0 ? (
            <>
              <p>Ces heures sont encore libres le même jour{NB}:</p>
              <div className="pc-heures" role="group" aria-label="Autres heures libres">
                {complet.autres.map((h) => <button className="fd-pill pc-heure" type="button" key={h} onClick={() => retenir(h, false)}><b>{heureFr(h)}</b></button>)}
              </div>
            </>
          ) : <p>Il ne reste aucune autre heure libre ce jour-là. Vous pouvez choisir un autre jour.</p>}
          {!sansAttente && <p>Vous pouvez aussi vous inscrire sur la liste d’attente{NB}: si une table se libère à {heureFr(complet.heure)}, votre réservation est confirmée.</p>}
          <div className="fd-dialog-actions">
            {!sansAttente && <button className="fd-btn fd-btn--secondary" type="button" onClick={() => retenir(complet.heure, true)}>M’inscrire sur la liste d’attente</button>}
            <button className="fd-btn fd-btn--secondary" type="button" onClick={fermer}>{complet.autres.length ? "Choisir une autre heure" : "Choisir un autre jour"}</button>
          </div>
        </>
      )}
    </Fenetre>
  );
}
