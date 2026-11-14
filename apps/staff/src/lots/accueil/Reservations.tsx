/** Réservations (A11) : le carnet du jour. Une liste par heure ; prendre, modifier, placer, marquer se font en fenêtre. */
import { ecrireMontant } from "@feedy/core";
import { Ban, CalendarCheck, CalendarDays, Check, ChevronLeft, ChevronRight, Globe, Hourglass, Info, Pencil, Plus, RotateCcw, Settings, Table2, UserRound, UserX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { MenuActions } from "../../ecrans/CarteListe";
import { Confirmer } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { Compteur, HorsConnexion, Squelette, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { useEtablissement } from "../../session";
import { Adresse, Case, EchecAccueil, Refus, Signaux, Zone } from "./commun";
import { type Carnet, couverts, type Creneaux, dateDuJour, decaler, heureEcrite, jourEcrit, jourTitre, ouRien, type Reservation, type TableSimple } from "./formes";

type Onglet = "prevues" | "attente" | "autres";
type Ouverte = null | { sorte: "prendre" } | { sorte: "adresse" } | { sorte: "modifier" | "table" | "annuler" | "arrivee"; r: Reservation };

/** L'état d'une réservation : un mot et une icône, la couleur ne fait qu'aider. */
function EtatReservation({ r }: { r: Reservation }) {
  if (r.etat === "arrivee") return <span className="fd-tag fd-tag--positive"><Ic i={Check} />Arrivée</span>;
  if (r.etat === "absente") return <span className="fd-tag fd-tag--alert"><Ic i={UserX} />Absente</span>;
  if (r.etat === "annulee") return <span className="fd-tag"><Ic i={Ban} />Annulée</span>;
  if (r.etat === "en-attente") return <span className="fd-tag fd-tag--warning"><Ic i={Hourglass} />Liste d’attente</span>;
  return null;
}
const PASTILLE: Record<Reservation["etat"], [typeof Check, number]> = { confirmee: [CalendarCheck, 5], arrivee: [Check, 1], absente: [UserX, 6], annulee: [Ban, 8], "en-attente": [Hourglass, 3] };
const GARANTIE = { "a-demander": "à demander", reglee: "réglé", rendue: "rendu", gardee: "gardé" } as const;

export function Reservations() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  // null : le jour d'aujourd'hui, tel que le restaurant le compte
  const [date, setDate] = useState<string | null>(null);
  const [onglet, setOnglet] = useState<Onglet>("prevues");
  const [ouverte, setOuverte] = useState<Ouverte>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const { etat, recharger, horsLigne } = useVivant(() => api<Carnet>("GET", `${base}/reservations${date ? `?date=${date}` : ""}`), [base, date]);
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, (m) => { if (m.type.startsWith("reservations.") || m.type.startsWith("clients.") || m.type === "reconnecte") bientot(); });
  useEffect(() => setOnglet("prevues"), [date]);
  const peutGerer = peut("reservations.gerer");

  const carnet = etat.phase === "pret" ? etat.donnees : null;
  const jour = carnet?.date ?? date ?? dateDuJour();
  const prevues = useMemo(() => carnet?.reservations.filter((r) => r.etat === "confirmee" || r.etat === "arrivee") ?? [], [carnet]);
  const autres = useMemo(() => carnet?.reservations.filter((r) => r.etat === "absente" || r.etat === "annulee") ?? [], [carnet]);
  const attente = carnet?.attente ?? [];
  const liste = onglet === "prevues" ? prevues : onglet === "attente" ? attente : autres;
  /** Les réservations rangées par heure, avec les couverts de chaque heure. */
  const parHeure = useMemo(() => {
    const groupes: { heure: string; rs: Reservation[] }[] = [];
    for (const r of liste) { const g = groupes[groupes.length - 1]; if (g && g.heure === r.heure) g.rs.push(r); else groupes.push({ heure: r.heure, rs: [r] }); }
    return groupes;
  }, [liste]);

  if (etat.phase === "erreur") return <><Tete titre="Réservations" /><EchecAccueil erreur={etat.erreur} recharger={recharger} /></>;

  const marquer = async (r: Reservation, vers: "arrivee" | "absente" | "confirmee") => {
    setEnCours(r.id);
    try {
      const apres = await api<Reservation>("PUT", `${base}/reservations/${r.id}/etat`, { etat: vers });
      await recharger();
      if (vers === "arrivee") {
        // la fiche du client s'affiche à son arrivée, quand elle a quelque chose à dire
        if (apres.client && (apres.client.allergies || apres.client.preferences || apres.client.etiquettes.length)) setOuverte({ sorte: "arrivee", r: apres });
        else dire(`${r.nom} est à table${apres.table ? `, table ${apres.table.nom}` : ""}.`, { action: { libelle: "Annuler", faire: () => void marquer(apres, "confirmee") } });
      } else if (vers === "absente") dire(`${r.nom} est marquée absente. L’absence est notée sur sa fiche.`, { action: { libelle: "Annuler", faire: () => void marquer(apres, "confirmee") } });
      else dire(`La réservation de ${r.nom} est de nouveau attendue.`);
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setEnCours(null); }
  };
  const faite = async (r: Reservation & { confirmationEnvoyee?: boolean }, nouvelle: boolean) => {
    setOuverte(null);
    if (r.date !== jour) setDate(r.date); else await recharger();
    const quand = `${jourEcrit(r.date)} à ${heureEcrite(r.heure)}`;
    if (r.etat === "en-attente") { setOnglet("attente"); dire(`${r.nom} est sur la liste d’attente du ${quand}. Sa table sera donnée dès qu’une place se libère.`); }
    else dire(`${nouvelle ? "La réservation est prise" : "La réservation est modifiée"} : ${r.nom}, ${quand}${r.table ? `, table ${r.table.nom}` : ""}.${r.confirmationEnvoyee ? " La confirmation est partie par e-mail." : ""}`);
  };

  const ligne = (r: Reservation) => {
    const [icone, pastel] = PASTILLE[r.etat];
    const modifiable = r.etat === "confirmee" || r.etat === "en-attente";
    return (
      <div className="fd-row ac-ligne" role="listitem" key={r.id}>
        <span className="fd-badge" data-pastel={pastel} aria-hidden="true"><Ic i={icone} /></span>
        <span className="fd-row-main">
          <span className="fd-row-title ac-souple">{r.nom}<EtatReservation r={r} />{r.etat === "confirmee" && !r.table && <span className="fd-tag fd-tag--warning"><Ic i={Table2} />Sans table</span>}</span>
          <span className="fd-row-sub ac-souple">
            {onglet !== "prevues" && `${heureEcrite(r.heure)}, `}{couverts(r.couverts)}{r.table ? `, table ${r.table.nom}` : ""}{r.telephone ? `, ${r.telephone}` : ""}{r.origine === "en-ligne" ? ", réservée en ligne" : ""}
            {r.garantie ? `, ${r.garantie.sorte === "acompte" ? "acompte" : "empreinte de carte"} de ${ecrireMontant(r.garantie.montant)} (${GARANTIE[r.garantie.etat]})` : ""}
          </span>
          {r.demandes && <span className="fd-row-sub ac-souple ac-demande">Demande : {r.demandes}</span>}
          <Signaux client={r.client} />
        </span>
        <span className="st-line ac-actions">
          {r.etat === "confirmee" && <Bouton classe="fd-btn--small" occupe={enCours === r.id} disabled={!peutGerer} onClick={() => void marquer(r, "arrivee")}><Ic i={Check} />Arrivée</Bouton>}
          {r.etat === "en-attente" && <Bouton classe="fd-btn--small" disabled={!peutGerer} onClick={() => setOuverte({ sorte: "table", r })}><Ic i={Table2} />Donner une table</Bouton>}
          {(r.etat === "arrivee" || r.etat === "absente") && <Bouton classe="fd-btn--small" occupe={enCours === r.id} disabled={!peutGerer} onClick={() => void marquer(r, "confirmee")}><Ic i={RotateCcw} />Remettre à venir</Bouton>}
          {(modifiable || r.client) && (
            <MenuActions nom={`la réservation de ${r.nom}`}>
              {(fermer) => (
                <>
                  {modifiable && <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); setOuverte({ sorte: "modifier", r }); }}><Ic i={Pencil} />Modifier la réservation</button>}
                  {r.etat === "confirmee" && <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); setOuverte({ sorte: "table", r }); }}><Ic i={Table2} />{r.table ? "Changer de table" : "Donner une table"}</button>}
                  {r.etat === "confirmee" && <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); void marquer(r, "absente"); }}><Ic i={UserX} />Marquer absente</button>}
                  {r.client && peut("clients.voir") && <Link className="fd-menu-item" role="menuitem" to={`/clients/${r.client.id}`}><Ic i={UserRound} />Ouvrir la fiche du client</Link>}
                  {modifiable && <><div className="fd-menu-sep" role="separator" /><button type="button" className="fd-menu-item is-danger" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); setOuverte({ sorte: "annuler", r }); }}><Ic i={Ban} />Annuler la réservation</button></>}
                </>
              )}
            </MenuActions>
          )}
        </span>
      </div>
    );
  };

  return (
    <>
      <Tete titre="Réservations" sous={jourTitre(jour)}>
        {carnet && <div className="fd-kpis"><div className="fd-kpi"><span>Couverts attendus</span><b>{carnet.couverts}</b></div></div>}
        {peutGerer && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setOuverte({ sorte: "prendre" })}><Ic i={Plus} />Prendre une réservation</button>}
      </Tete>

      <div className="st-line ac-barre">
        <div className="st-line st-line--serre ac-jours">
          <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label="Jour précédent" onClick={() => setDate(decaler(jour, -1))}><Ic i={ChevronLeft} /></button>
          <label className="fd-sr" htmlFor="ac-date">Jour du carnet</label>
          <input className="fd-input ac-date" id="ac-date" type="date" value={jour} onChange={(e) => { if (e.target.value) setDate(e.target.value); }} />
          <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label="Jour suivant" onClick={() => setDate(decaler(jour, 1))}><Ic i={ChevronRight} /></button>
          {jour !== dateDuJour() && <button type="button" className="fd-btn fd-btn--small" onClick={() => setDate(null)}>Aujourd’hui</button>}
        </div>
        <div className="st-line ac-liens">
          <TempsReel coupe={coupe && !horsLigne} />
          <button type="button" className="st-lien ac-lien-icone" onClick={() => setOuverte({ sorte: "adresse" })}><Ic i={Globe} />Page de réservation en ligne</button>
          <Link className="st-lien ac-lien-icone" to="/reservations/reglages"><Ic i={Settings} />Réglages</Link>
        </div>
      </div>
      {horsLigne && <HorsConnexion>Le carnet affiché n’est peut-être plus à jour. Il se rechargera au retour du réseau.</HorsConnexion>}
      {carnet && !peutGerer && <div className="fd-banner st-banner"><Ic i={Info} /><div className="fd-banner-main"><b>Vous pouvez lire le carnet, pas le modifier.</b><span>Pour prendre ou changer une réservation, demandez ce droit au gérant.</span></div></div>}

      <div className="fd-tabs st-onglets" role="tablist" aria-label="Réservations du jour">
        <button type="button" className="fd-tabs-item" role="tab" aria-selected={onglet === "prevues"} onClick={() => setOnglet("prevues")}>Attendues{carnet ? ` (${prevues.length})` : ""}</button>
        <button type="button" className="fd-tabs-item" role="tab" aria-selected={onglet === "attente"} onClick={() => setOnglet("attente")}>Liste d’attente{carnet ? ` (${attente.length})` : ""}</button>
        <button type="button" className="fd-tabs-item" role="tab" aria-selected={onglet === "autres"} onClick={() => setOnglet("autres")}>Absentes et annulées{carnet ? ` (${autres.length})` : ""}</button>
      </div>

      {!carnet ? <div className="st-bloc"><Squelette lignes={5} nom="Chargement du carnet" /></div>
        : liste.length === 0 ? (
          onglet === "prevues" ? (
            <Vide icone={CalendarDays} pastel={5} titre={jour === dateDuJour() ? "Aucune réservation pour aujourd’hui" : `Aucune réservation ${jourEcrit(jour)}`}
              actions={peutGerer && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setOuverte({ sorte: "prendre" })}><Ic i={Plus} />Prendre une réservation</button>}>
              Vous pouvez en ajouter une vous-même, quand un client appelle. Celles prises en ligne arrivent ici toutes seules.
            </Vide>
          ) : onglet === "attente" ? (
            <Vide icone={Hourglass} pastel={3} titre="Personne sur la liste d’attente">Quand une heure est complète, vous pouvez y inscrire un client. Il passe en « attendue » dès qu’une table se libère.</Vide>
          ) : (
            <Vide icone={Check} pastel={1} titre="Aucune absence, aucune annulation">Les réservations annulées ou marquées absentes ce jour-là s’affichent ici.</Vide>
          )
        ) : onglet === "prevues" ? parHeure.map((g) => (
          <section key={g.heure} aria-label={`Réservations de ${heureEcrite(g.heure)}`}>
            <div className="fd-day"><span>{heureEcrite(g.heure)}</span><span>{couverts(g.rs.reduce((s, r) => s + r.couverts, 0))}</span></div>
            <div role="list">{g.rs.map(ligne)}</div>
          </section>
        )) : <div role="list" className="st-bloc">{liste.map(ligne)}</div>}

      {ouverte?.sorte === "prendre" && <FenetreReservation jour={jour} onFermer={() => setOuverte(null)} onFaite={(r) => void faite(r, true)} />}
      {ouverte?.sorte === "modifier" && <FenetreReservation jour={jour} reservation={ouverte.r} onFermer={() => setOuverte(null)} onFaite={(r) => void faite(r, false)} />}
      {ouverte?.sorte === "table" && <FenetreTable r={ouverte.r} onFermer={() => setOuverte(null)}
        onFaite={async (r) => { setOuverte(null); await recharger(); dire(`${r.nom} : table ${r.table?.nom ?? ""}, ${heureEcrite(r.heure)}.`); }} />}
      {ouverte?.sorte === "annuler" && (
        <Confirmer titre={`Annuler la réservation de ${ouverte.r.nom} ?`} bouton="Annuler la réservation" onFermer={() => setOuverte(null)}
          faire={async () => { const r = ouverte.r; await api("PUT", `${base}/reservations/${r.id}/etat`, { etat: "annulee" }); await recharger(); dire(`La réservation de ${r.nom} est annulée.`); }}>
          {couverts(ouverte.r.couverts)}, {jourEcrit(ouverte.r.date)} à {heureEcrite(ouverte.r.heure)}. Sa table est rendue{ouverte.r.etat === "confirmee" ? " et proposée à la liste d’attente" : ""}. Le client est prévenu par e-mail s’il a donné son accord. Une réservation annulée ne se rétablit pas : il faudra en prendre une nouvelle.
        </Confirmer>
      )}
      {ouverte?.sorte === "arrivee" && <FenetreArrivee r={ouverte.r} onFermer={() => setOuverte(null)} />}
      {ouverte?.sorte === "adresse" && (
        <Fenetre titre="Page de réservation en ligne" onFermer={() => setOuverte(null)} onValider={() => setOuverte(null)} actions={<Bouton type="submit" classe="fd-btn--secondary">Fermer</Bouton>}>
          <p>Vos clients réservent à cette adresse, sans créer de compte. Posez-la sur votre site, votre fiche Google ou vos réseaux.</p>
          <Adresse chemin="/reservations/adresse" bouton="Copier l’adresse" />
        </Fenetre>
      )}
    </>
  );
}

/** À l'arrivée d'un client connu : ce que sa fiche dit, avant de l'installer. */
function FenetreArrivee({ r, onFermer }: { r: Reservation; onFermer: () => void }) {
  const { peut } = useEtablissement();
  const c = r.client!;
  return (
    <Fenetre titre={`${r.nom} est à table`} onFermer={onFermer} onValider={onFermer}
      actions={<>{peut("clients.voir") && <Link className="fd-btn fd-btn--secondary" to={`/clients/${c.id}`}>Ouvrir sa fiche</Link>}<Bouton type="submit">C’est noté</Bouton></>}>
      <p>{couverts(r.couverts)}{r.table ? `, table ${r.table.nom}` : ""}. {c.visites > 1 ? `C’est sa ${c.visites}e visite.` : "C’est sa première visite."}</p>
      {c.allergies && <div className="fd-banner fd-banner--alert"><Ic i={Info} /><div className="fd-banner-main"><b>Allergie : {c.allergies}</b><span>Prévenez la cuisine à la prise de commande.</span></div></div>}
      {c.preferences && <div className="fd-banner"><Ic i={Info} /><div className="fd-banner-main"><b>Préférences</b><span>{c.preferences}</span></div></div>}
      {c.etiquettes.length > 0 && <div className="st-line st-line--serre">{c.etiquettes.map((e) => <span className="fd-tag" key={e}>{e}</span>)}</div>}
      {r.demandes && <p>Demande : {r.demandes}</p>}
    </Fenetre>
  );
}

/** Les tables du plan, pour en choisir une. */
function useTables(): TableSimple[] | null | undefined {
  const { base } = useEtablissement();
  const [tables, setTables] = useState<TableSimple[] | null>();
  useEffect(() => {
    let vivant = true;
    api<{ tables: TableSimple[] }>("GET", `${base}/plan`).then((p) => { if (vivant) setTables([...p.tables].sort((a, b) => a.places - b.places || a.nom.localeCompare(b.nom, "fr", { numeric: true }))); }, () => { if (vivant) setTables(null); });
    return () => { vivant = false; };
  }, [base]);
  return tables;
}

/** Attribuer une table à une réservation. Une table trop petite demande une confirmation. */
function FenetreTable({ r, onFermer, onFaite }: { r: Reservation; onFermer: () => void; onFaite: (r: Reservation) => void }) {
  const { base } = useEtablissement();
  const tables = useTables();
  const [choix, setChoix] = useState<string | null>(r.table?.id ?? null);
  const [refus, setRefus] = useState<string | null>(null);
  const [forcer, setForcer] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const placer = async () => {
    if (!choix) { setRefus("Choisissez une table."); return; }
    setOccupe(true); setRefus(null);
    try { onFaite(await api<Reservation>("PUT", `${base}/reservations/${r.id}/table`, { tableId: choix, forcer: forcer || undefined })); }
    catch (e) { setRefus(messageDe(e)); setForcer(e instanceof ErreurApi && e.code === "table-trop-petite"); setOccupe(false); }
  };
  return (
    <Fenetre titre={r.table ? "Changer de table" : "Donner une table"} onFermer={onFermer} onValider={() => void placer()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe} disabled={!tables?.length}>{forcer ? "Placer quand même" : "Placer à cette table"}</Bouton></>}>
      <p>{r.nom}, {couverts(r.couverts)}, {jourEcrit(r.date)} à {heureEcrite(r.heure)}.{r.etat === "en-attente" ? " La réservation sort de la liste d’attente et le client est prévenu s’il a donné son accord." : ""}</p>
      {tables === undefined ? <span className="fd-skeleton ac-h-champ" role="status" aria-label="Chargement des tables" />
        : tables === null ? <Refus>Les tables n’ont pas pu être lues. Fermez cette fenêtre, puis réessayez.</Refus>
        : tables.length === 0 ? <p>Aucune table sur le plan de salle. Ajoutez-en dans « Plan de salle ».</p>
        : <div className="fd-pills" role="group" aria-label="Table">{tables.map((t) => (
            <button type="button" className="fd-pill st-cible" key={t.id} aria-pressed={choix === t.id} onClick={() => { setChoix(t.id); setForcer(false); setRefus(null); }}>Table {t.nom}, {t.places} places</button>
          ))}</div>}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

/** Prendre une réservation par téléphone, ou la modifier. Les créneaux suivent la date et le nombre de couverts. */
function FenetreReservation({ jour, reservation, onFermer, onFaite }: { jour: string; reservation?: Reservation; onFermer: () => void; onFaite: (r: Reservation & { confirmationEnvoyee?: boolean }) => void }) {
  const { base } = useEtablissement();
  const r0 = reservation;
  const [date, setDate] = useState(r0?.date ?? (jour < dateDuJour() ? dateDuJour() : jour));
  const [nombre, setNombre] = useState(r0?.couverts ?? 2);
  const [heure, setHeure] = useState<string | null>(r0?.heure ?? null);
  const [nom, setNom] = useState(r0?.nom ?? "");
  const [telephone, setTelephone] = useState(r0?.telephone ?? "");
  const [email, setEmail] = useState(r0?.email ?? "");
  const [demandes, setDemandes] = useState(r0?.demandes ?? "");
  const [accordEmail, setAccordEmail] = useState(false);
  const [accordSms, setAccordSms] = useState(false);
  const [attente, setAttente] = useState(r0?.etat === "en-attente");
  const [tableId, setTableId] = useState("");
  const [forcer, setForcer] = useState(false);
  const [erreurNom, setErreurNom] = useState<string>();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const tables = useTables();
  const [cr, rechargerCreneaux] = useCharge(() => api<Creneaux>("GET", `${base}/reservations/creneaux?date=${date}&couverts=${nombre}`), [base, date, nombre]);

  // l'heure d'origine d'une réservation qu'on modifie reste possible : c'est sa propre table qui l'occupe
  const origine = !!r0 && r0.date === date && r0.couverts === nombre && r0.etat === "confirmee";
  const creneaux = useMemo(() => {
    const liste = cr.phase === "pret" ? cr.donnees.creneaux.map((c) => ({ ...c, libre: c.libre || (origine && c.heure === r0!.heure) })) : [];
    if (cr.phase === "pret" && r0 && r0.date === date && !liste.some((c) => c.heure === r0.heure)) liste.push({ heure: r0.heure, libre: origine });
    return liste.sort((a, b) => a.heure.localeCompare(b.heure));
  }, [cr, origine, r0, date]);
  const choisi = creneaux.find((c) => c.heure === heure);
  const complet = !!choisi && !choisi.libre;
  const proches = useMemo(() => {
    if (!heure) return [];
    const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
    return creneaux.filter((c) => c.libre).sort((a, b) => Math.abs(m(a.heure) - m(heure)) - Math.abs(m(b.heure) - m(heure))).slice(0, 3).map((c) => c.heure).sort();
  }, [creneaux, heure]);
  // l'heure choisie n'existe plus à cette date : on la laisse tomber
  useEffect(() => { if (cr.phase === "pret" && heure && !creneaux.some((c) => c.heure === heure)) setHeure(null); }, [cr.phase, creneaux, heure]);

  const valider = async () => {
    if (!nom.trim()) { setErreurNom("Indiquez le nom de la réservation."); document.getElementById("ac-r-nom")?.focus(); return; }
    if (!heure) { setRefus("Choisissez une heure."); return; }
    if (complet && !attente) { setRefus("Cette heure est complète. Choisissez une autre heure, ou cochez la liste d’attente."); return; }
    setOccupe(true); setRefus(null);
    try {
      if (r0) onFaite(await api<Reservation>("PATCH", `${base}/reservations/${r0.id}`, { nom: nom.trim(), couverts: nombre, date, heure, demandes: ouRien(demandes), listeAttente: attente }));
      else onFaite(await api<Reservation & { confirmationEnvoyee: boolean }>("POST", `${base}/reservations`, {
        nom: nom.trim(), couverts: nombre, date, heure, telephone: ouRien(telephone), email: ouRien(email), demandes: ouRien(demandes),
        accords: { ...(email.trim() && { email: accordEmail }), ...(telephone.trim() && { sms: accordSms }) },
        listeAttente: attente || undefined, tableId: (!complet && tableId) || null, forcer: forcer || undefined,
      }));
    } catch (e) {
      setRefus(messageDe(e)); setOccupe(false);
      setForcer(e instanceof ErreurApi && e.code === "table-trop-petite");
      if (e instanceof ErreurApi && e.code === "creneau-complet") void rechargerCreneaux();
    }
  };

  return (
    <Fenetre titre={r0 ? "Modifier la réservation" : "Prendre une réservation"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>{r0 ? "Ne rien changer" : "Annuler"}</Bouton>
        <Bouton type="submit" occupe={occupe}>{complet && attente ? "Inscrire sur la liste d’attente" : forcer ? "Réserver quand même" : r0 ? "Enregistrer" : "Réserver"}</Bouton></>}>
      <div className="ac-duo">
        <Champ id="ac-r-date" libelle="Date" type="date" valeur={date} min={dateDuJour()} onChange={(v) => { if (v) { setDate(v); setRefus(null); } }} />
        <div className="fd-field"><span className="fd-field-label" id="ac-r-couverts">Couverts</span>
          <Compteur valeur={nombre} max={60} onChange={(v) => { setNombre(v); setRefus(null); setForcer(false); }} moins="Un couvert de moins" plus="Un couvert de plus" /></div>
      </div>

      <div className="fd-field">
        <span className="fd-field-label" id="ac-r-heures">Heure</span>
        {cr.phase === "chargement" ? <span className="fd-skeleton ac-h-champ" role="status" aria-label="Chargement des heures" />
          : cr.phase === "erreur" ? <Refus>{cr.erreur.message}</Refus>
          : creneaux.length === 0 ? <div className="fd-banner fd-banner--warning"><Ic i={Info} /><div className="fd-banner-main"><b>Aucune heure à réserver ce jour-là.</b><span>{cr.donnees.message ?? "Choisissez une autre date."}</span></div></div>
          : <div className="fd-pills ac-heures" role="group" aria-labelledby="ac-r-heures">{creneaux.map((c) => (
              <button type="button" className={`fd-pill st-cible${c.libre ? "" : " ac-complet"}`} key={c.heure} aria-pressed={heure === c.heure} onClick={() => { setHeure(c.heure); setRefus(null); if (c.libre) setAttente(false); }}>
                {heureEcrite(c.heure)}{!c.libre && <span className="ac-complet-mot">complet</span>}
              </button>
            ))}</div>}
        {cr.phase === "pret" && creneaux.length > 0 && <small>Un repas de {couverts(nombre)} dure {cr.donnees.duree} minutes. Les heures « complet » n’ont plus de table de cette taille.</small>}
      </div>
      {complet && (
        <div className="fd-banner fd-banner--warning">
          <Ic i={Info} />
          <div className="fd-banner-main st-col ac-serre">
            <b>Il n’y a plus de table à {heureEcrite(heure!)} pour {couverts(nombre)}.</b>
            {proches.length > 0 ? <>
              <span>Heures encore libres les plus proches :</span>
              <div className="fd-pills">{proches.map((h) => <button type="button" className="fd-pill st-cible ac-sur-fond" key={h} onClick={() => { setHeure(h); setAttente(false); setRefus(null); }}>{heureEcrite(h)}</button>)}</div>
            </> : <span>Aucune autre heure n’est libre ce jour-là.</span>}
            <Case coche={attente} onChange={setAttente}>Inscrire sur la liste d’attente à {heureEcrite(heure!)}</Case>
          </div>
        </div>
      )}

      <Champ id="ac-r-nom" libelle="Nom de la réservation" valeur={nom} onChange={(v) => { setNom(v); setErreurNom(undefined); }} erreur={erreurNom} autoComplete="off" />
      {r0 ? (r0.telephone || r0.email) && <p>Coordonnées : {[r0.telephone, r0.email].filter(Boolean).join(", ")}. Elles se corrigent sur la fiche du client.</p> : (
        <>
          <div className="ac-duo">
            <Champ id="ac-r-tel" libelle="Téléphone" type="tel" inputMode="tel" valeur={telephone} onChange={setTelephone} autoComplete="off" />
            <Champ id="ac-r-email" libelle="E-mail" type="email" inputMode="email" valeur={email} onChange={setEmail} autoComplete="off" />
          </div>
          {(email.trim() || telephone.trim()) && (
            <fieldset className="st-groupe">
              <legend className="fd-field-label">Le client accepte de recevoir la confirmation et le rappel</legend>
              {email.trim() && <Case coche={accordEmail} onChange={setAccordEmail}>Par e-mail</Case>}
              {telephone.trim() && <Case coche={accordSms} onChange={setAccordSms}>Par SMS</Case>}
              <small className="fd-caption">Sans accord, rien ne lui est envoyé.</small>
            </fieldset>
          )}
        </>
      )}
      <Zone id="ac-r-demandes" libelle="Demandes particulières" valeur={demandes} onChange={setDemandes} rows={2} placeholder="Chaise haute, allergie, anniversaire, terrasse" />
      {!r0 && !complet && !!tables?.length && (
        <div className="fd-field">
          <label htmlFor="ac-r-table">Table</label>
          <select className="fd-input" id="ac-r-table" value={tableId} onChange={(e) => { setTableId(e.target.value); setForcer(false); setRefus(null); }}>
            <option value="">Choisie par Feedy : la plus petite table libre</option>
            {tables.map((t) => <option key={t.id} value={t.id}>Table {t.nom}, {t.places} places</option>)}
          </select>
        </div>
      )}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

