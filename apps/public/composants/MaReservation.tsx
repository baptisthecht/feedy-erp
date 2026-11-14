"use client";
/** Ma réservation (A11-F9) : la voir, la modifier, l'annuler, par son lien et sans compte. Le lien change après une modification. */
import { CalendarDays, CalendarX, CircleCheck, Clock, Hourglass, Info, MapPin, MessageSquare, Phone, TriangleAlert, Users } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { appelApi, ecrireLocal, lireLocal, messageDe, useMonte } from "@/lib/client";
import { adresseDe, compter, heureFr, jourFr, majuscule, montant, NB } from "@/lib/texte";
import { type AnnulationVue, type CreneauVu, Refus, type ReservationPrise, type ReservationVue } from "@/lib/types";
import { Fenetre, Pied, Propulse } from "./briques";
import { useAccueil } from "./Accueil";
import { ChoixCreneau, heuresProches, useCreneaux } from "./ChoixCreneau";
import { Alerte, HautResto, LienAGarder, useDire } from "./communs";
import { BlocGarantie, cleReservation, FenetreComplet, type ReservationGardee } from "./Reserver";

const ETATS: Record<string, { mot: string; sorte: "positive" | "warning" | ""; titre: string }> = {
  confirmee: { mot: "Confirmée", sorte: "positive", titre: "Votre réservation" },
  "en-attente": { mot: "Sur la liste d’attente", sorte: "warning", titre: "Sur la liste d’attente" },
  arrivee: { mot: "Vous êtes arrivé", sorte: "positive", titre: "Votre réservation" },
  absente: { mot: "Notée absente", sorte: "", titre: "Votre réservation" },
  annulee: { mot: "Annulée", sorte: "", titre: "Réservation annulée" },
};

export function MaReservation({ lienInitial, initiale }: { lienInitial: string; initiale: ReservationVue }) {
  const { api, base, page, jeton } = useAccueil();
  const dire = useDire(), monte = useMonte(), monnaie = page.restaurant.monnaie;
  const [lien, setLien] = useState(lienInitial);
  const [r, setR] = useState(initiale);
  const [mode, setMode] = useState<"voir" | "modifier">("voir");
  /** Le lien vient de changer : il faut garder la nouvelle adresse. */
  const [lienChange, setLienChange] = useState(false);
  const [annuler, setAnnuler] = useState(false);
  const [annulation, setAnnulation] = useState<AnnulationVue | null>(null);
  const [encours, setEncours] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [perime, setPerime] = useState<string | null>(null);
  const feuille = useRef<HTMLElement>(null);
  useEffect(() => { feuille.current?.scrollTo({ top: 0 }); }, [mode]);

  const garder = (v: ReservationVue, l: string | null) => {
    const g = lireLocal<ReservationGardee>(cleReservation(jeton));
    // on ne remplace que la réservation que ce téléphone gardait déjà, ou rien
    if (l) { if (!g || g.lien === lien) ecrireLocal(cleReservation(jeton), { lien: l, date: v.date, heure: v.heure } satisfies ReservationGardee); }
    else if (g?.lien === lien) ecrireLocal(cleReservation(jeton), null);
  };
  /** Un refus qui dit que le lien ne vaut plus rien : la page ne peut plus rien faire. */
  const traiter = (e: unknown) => {
    if (e instanceof Refus && e.code === "lien-invalide") setPerime(e.message);
    else setRefus(messageDe(e));
  };

  const confirmerAnnulation = async () => {
    setEncours(true); setRefus(null);
    try {
      const a = await appelApi<AnnulationVue>("DELETE", `${api}/reservations/${lien}`);
      garder(r, null); setAnnulation(a); setR({ ...r, etat: "annulee", modifiable: false });
    } catch (e) { traiter(e); }
    setAnnuler(false); setEncours(false);
  };

  if (perime) return (
    <>
      <HautResto nom={page.restaurant.nom} logo={page.restaurant.logo} titre="Ce lien n’est plus valable" />
      <main className="fd-sheet"><div className="fd-empty pc-vide-haut"><span className="fd-badge" data-pastel="5" aria-hidden="true"><CalendarX className="fd-icon" /></span>
        <p>{perime}</p>{page.reservations && <Link className="fd-btn fd-btn--inline" href={base}>Réserver une table</Link>}</div><Propulse /></main>
    </>
  );

  if (mode === "modifier") return (
    <Modifier r={r} lien={lien} fermer={() => setMode("voir")} perime={setPerime}
      fait={(p) => {
        garder(p, p.lien);
        setLien(p.lien); setR(p); setLienChange(true); setMode("voir");
        // le lien ne sert qu'une fois : l'adresse de la page devient celle du nouveau lien
        window.history.replaceState(null, "", `${base}/reservation/${p.lien}`);
        dire(p.etat === "en-attente" ? "Vous êtes inscrit sur la liste d’attente." : "Votre réservation est modifiée.");
      }} />
  );

  const e = ETATS[r.etat] ?? ETATS.confirmee!;
  const ligne = (icone: ReactNode, pastel: number, titre: string, detail: ReactNode) => (
    <div className="fd-row pc-info"><span className="fd-badge fd-badge--sm" data-pastel={pastel} aria-hidden="true">{icone}</span>
      <div className="fd-row-main"><div className="fd-row-sub">{titre}</div><div className="fd-row-title">{detail}</div></div></div>
  );
  const adresse = adresseDe(r.restaurant);
  return (
    <>
      <HautResto nom={r.restaurant.nom} logo={r.restaurant.logo} titre={e.titre} mention={`${majuscule(jourFr(r.date))} à ${heureFr(r.heure)}, pour ${compter(r.couverts, "personne")}`} />
      <main className="fd-sheet" ref={feuille}>
        {refus && <Alerte titre="Rien n’a changé.">{refus}</Alerte>}
        {annulation ? (
          <div className="fd-banner" role="status"><CalendarX className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre réservation est annulée.</b>
            <span>{annulation.garantie
              ? annulation.garantie.etat === "rendue"
                ? `Vous annulez à temps : rien n’est dû au titre de ${annulation.garantie.sorte === "acompte" ? "l’acompte" : "l’empreinte de carte"} de ${montant(annulation.garantie.montant, monnaie)}.`
                : `Vous annulez après le délai prévu : selon les conditions acceptées, ${annulation.garantie.sorte === "acompte" ? `l’acompte de ${montant(annulation.garantie.montant, monnaie)} reste dû au restaurant` : `${montant(annulation.garantie.montant, monnaie)} peuvent vous être demandés par le restaurant`}.`
              : "La table est rendue au restaurant. Vous pouvez réserver à nouveau quand vous le souhaitez."}</span></div></div>
        ) : r.etat === "en-attente" ? (
          <div className="fd-banner fd-banner--warning" role="status"><Hourglass className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre table n’est pas encore réservée.</b>
            <span>Si une table se libère à cette heure, votre réservation est confirmée. Vous pouvez aussi choisir une autre heure.</span></div></div>
        ) : r.etat === "confirmee" ? (
          <div className="fd-banner fd-banner--positive" role="status"><CircleCheck className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Votre table est réservée.</b><span>Au nom de {r.nom}.</span></div></div>
        ) : null}

        {lienChange && monte && r.modifiable && (
          <div className="fd-card pc-bloc">
            <h2 className="fd-card-title">Le lien de votre réservation a changé</h2>
            <p className="pc-m0">L’ancien lien ne marche plus. Si vous avez accepté les e-mails, le nouveau vous est envoyé. Sinon, gardez celui-ci{NB}: c’est le seul moyen de modifier ou d’annuler.</p>
            <LienAGarder adresse={`${location.origin}${base}/reservation/${lien}`} nom="Le nouveau lien" />
          </div>
        )}

        <div>
          <div className="fd-section-header"><h2>Le détail</h2><span className={`fd-tag${e.sorte ? ` fd-tag--${e.sorte}` : ""}`}>{r.etat === "confirmee" || r.etat === "arrivee" ? <CircleCheck className="fd-icon" aria-hidden="true" /> : r.etat === "en-attente" ? <Clock className="fd-icon" aria-hidden="true" /> : <CalendarX className="fd-icon" aria-hidden="true" />}{e.mot}</span></div>
          {ligne(<CalendarDays className="fd-icon" />, 5, "Jour et heure", `${majuscule(jourFr(r.date))} à ${heureFr(r.heure)}`)}
          {ligne(<Users className="fd-icon" />, 1, "Personnes", `${compter(r.couverts, "personne")}, au nom de ${r.nom}`)}
          {r.demandes && ligne(<MessageSquare className="fd-icon" />, 7, "Vos demandes", r.demandes)}
          {adresse && ligne(<MapPin className="fd-icon" />, 3, r.restaurant.nom, adresse)}
          {r.restaurant.telephone && ligne(<Phone className="fd-icon" />, 4, "Téléphone du restaurant", <a href={`tel:${r.restaurant.telephone.replace(/[^+\d]/g, "")}`}>{r.restaurant.telephone}</a>)}
        </div>

        {r.garantie && !annulation && r.etat !== "annulee" && <BlocGarantie sorte={r.garantie.sorte} montantEcrit={montant(r.garantie.montant, monnaie)} politique={r.garantie.politique} />}

        {r.modifiable ? (
          <div className="pc-bloc">
            <button className="fd-btn" type="button" onClick={() => { setRefus(null); setMode("modifier"); }}>Modifier la réservation</button>
            <button className="fd-btn fd-btn--secondary" type="button" onClick={() => setAnnuler(true)}>Annuler la réservation</button>
          </div>
        ) : r.etat === "annulee" ? (
          page.reservations && <Link className="fd-btn" href={base}>Réserver à nouveau</Link>
        ) : (
          <p className="fd-caption pc-line pc-serre pc-m0"><Info className="fd-icon" aria-hidden="true" /><span>Cette réservation ne se modifie plus en ligne.{r.restaurant.telephone ? ` Pour un changement, appelez le restaurant au ${r.restaurant.telephone}.` : " Pour un changement, appelez le restaurant."}</span></p>
        )}
        <Propulse />
      </main>

      <Fenetre ouverte={annuler} fermer={() => setAnnuler(false)} titre={`Annuler votre réservation${NB}?`}>
        <p>{majuscule(jourFr(r.date))} à {heureFr(r.heure)}, pour {compter(r.couverts, "personne")}. La table est rendue au restaurant, et ce lien ne servira plus.</p>
        {r.garantie && r.etat === "confirmee" && <div className="fd-banner fd-banner--warning"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Ce que devient la garantie</b><span>{r.garantie.politique}</span></div></div>}
        <div className="fd-dialog-actions">
          <button className="fd-btn" type="button" disabled={encours} aria-busy={encours} onClick={() => void confirmerAnnulation()}>{encours && <span className="fd-spinner" aria-hidden="true" />}Annuler la réservation</button>
          <button className="fd-btn fd-btn--secondary" type="button" onClick={() => setAnnuler(false)}>Garder ma réservation</button>
        </div>
      </Fenetre>
    </>
  );
}

/** Changer le nombre de personnes, le jour, l'heure ou les demandes. Tant que rien n'est enregistré, la réservation ne change pas. */
function Modifier({ r, lien, fermer, fait, perime }: { r: ReservationVue; lien: string; fermer: () => void; fait: (p: ReservationPrise) => void; perime: (message: string) => void }) {
  const { api, page } = useAccueil();
  const regles = page.reservations ?? { groupeMax: Math.max(8, r.couverts), horizonJours: 60 };
  const [couverts, setCouverts] = useState(r.couverts);
  const [date, setDate] = useState(r.date);
  const [heure, setHeure] = useState<string | null>(r.heure);
  const [demandes, setDemandes] = useState(r.demandes ?? "");
  const [complet, setComplet] = useState<{ heure: string; autres: string[] } | null>(null);
  const [encours, setEncours] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const creneaux = useCreneaux(api, date, couverts);
  const liste = creneaux.donnees?.creneaux ?? [];
  const deplacee = couverts !== r.couverts || date !== r.date || heure !== r.heure, change = deplacee || demandes.trim() !== (r.demandes ?? "");
  // l'heure de la réservation reste choisie tant qu'on ne touche ni au jour ni au nombre de personnes
  const memeJour = date === r.date && couverts === r.couverts;

  const enregistrer = async (o: { heure?: string; listeAttente?: boolean } = {}) => {
    const h = o.heure ?? heure;
    if (!h || encours) return;
    setEncours(true); setRefus(null); setComplet(null);
    try {
      fait(await appelApi<ReservationPrise>("PATCH", `${api}/reservations/${lien}`, { couverts, date, heure: h, demandes: demandes.trim() || null, ...(o.listeAttente && { listeAttente: true }) }));
    } catch (e) {
      if (e instanceof Refus && e.code === "lien-invalide") perime(e.message);
      else if (e instanceof Refus && e.code === "creneau-complet") { setComplet({ heure: h, autres: Array.isArray(e.detail?.autres) ? (e.detail.autres as string[]) : [] }); creneaux.relire(); }
      else setRefus(messageDe(e));
    }
    setEncours(false);
  };
  const choisir = (c: CreneauVu) => {
    setRefus(null);
    // sa propre heure paraît complète quand sa table est la dernière : elle reste à lui
    if (!c.libre && !(memeJour && c.heure === r.heure)) { setComplet({ heure: c.heure, autres: heuresProches(liste, c.heure) }); return; }
    setHeure(c.heure);
  };

  return (
    <>
      <HautResto nom={r.restaurant.nom} logo={r.restaurant.logo} retour={fermer} retourNom="Revenir à ma réservation sans rien changer" titre="Modifier la réservation" mention={`Pour l’instant${NB}: ${jourFr(r.date)} à ${heureFr(r.heure)}, pour ${compter(r.couverts, "personne")}`} />
      <main className="fd-sheet">
        {refus && <Alerte titre="Votre réservation n’a pas changé.">{refus}</Alerte>}
        <ChoixCreneau aujourdhui={page.aujourdhui} groupeMax={Math.max(regles.groupeMax, r.couverts)} horizonJours={regles.horizonJours} telephone={r.restaurant.telephone} sansHoraires={page.restaurant.ouverture === null}
          couverts={couverts} date={date} heure={heure} creneaux={creneaux}
          surCouverts={(n) => { setCouverts(n); setHeure(n === r.couverts && date === r.date ? r.heure : null); }}
          surDate={(d) => { setDate(d); setHeure(d === r.date && couverts === r.couverts ? r.heure : null); }} surHeure={choisir} />
        <div className="fd-field">
          <label htmlFor="pc-m-demandes">Vos demandes particulières <small>(facultatif)</small></label>
          <textarea className="fd-input" id="pc-m-demandes" value={demandes} maxLength={500} onChange={(e) => setDemandes(e.target.value)} placeholder="Ex. chaise haute, allergie, anniversaire, terrasse" />
        </div>
        <p className="fd-caption pc-line pc-serre pc-m0"><Info className="fd-icon" aria-hidden="true" /><span>Après l’enregistrement, le lien de votre réservation change. Le nouveau s’affiche aussitôt.</span></p>
      </main>
      <Pied ligne>
        <button className="fd-btn fd-btn--secondary" type="button" onClick={fermer}>Ne rien changer</button>
        <button className="fd-btn" type="button" disabled={!heure || !change || encours} aria-busy={encours} onClick={() => void enregistrer()}>{encours && <span className="fd-spinner" aria-hidden="true" />}Enregistrer</button>
      </Pied>
      <FenetreComplet complet={complet} fermer={() => setComplet(null)} retenir={(h, attente) => { if (attente) void enregistrer({ heure: h, listeAttente: true }); else { setHeure(h); setComplet(null); } }} />
    </>
  );
}
