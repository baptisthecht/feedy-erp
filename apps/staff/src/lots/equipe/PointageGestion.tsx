/** Le Pointage pour qui valide les heures : qui est présent, les feuilles d'heures de la semaine (écarts, corrections, validation),
    le récapitulatif du mois, et les réglages. Tout passe par le serveur : rien n'est calculé ici. */
import { ecrireMontant } from "@feedy/core";
import { CalendarX, Check, ChevronLeft, ChevronRight, CircleCheck, Clock, Coffee, History, Hourglass, LocateFixed, Lock, LockOpen, LogOut, type LucideIcon, Pencil, Plus, TrendingUp, TriangleAlert, UserX, Users } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhui, Avatar, Choix, EchecLot, ecrireDuree, ecrireJour, ecrireMois, ecrireMoment, FenetreAgir, heureDe, Interrupteur, lundiDe, majuscule, NavSemaine, prenom, refusDe, Squelette, useAgir, Zone, alaFrancaise } from "./commun";
import { ACTIONS, detailPointage, FenetreHeures, heuresDemandees, plage, sourceEcrite } from "./PointageHeures";
import type { ActionPointage, Correction, Ecart, Feuille, Feuilles as FeuillesVues, Fiche, LigneHistorique, MoisValide, PointageVu, Present, ReglagesPointage, ReponsePointage, TraceHeures } from "./types";

// ---------- Présents : qui est là, et pointer pour quelqu'un

export function Presents() {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(async () => {
    const [presents, fiches] = await Promise.all([api<Present[]>("GET", `${base}/pointage/presents`), api<Fiche[]>("GET", `${base}/equipe`)]);
    return { presents, fiches: fiches.filter((f) => !f.parti) };
  }, [base]);
  const agir = useAgir(recharger);
  const [qui, setQui] = useState("");

  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  if (etat.phase === "chargement") return <Squelette quoi="des personnes présentes" />;
  const { presents, fiches } = etat.donnees;
  const absents = fiches.filter((f) => !presents.some((p) => p.ficheId === f.id));
  const choisi = absents.find((f) => f.id === qui) ?? absents[0];
  const pointerPour = (ficheId: string, action: ActionPointage) => agir(async () => alaFrancaise((await api<ReponsePointage>("POST", `${base}/pointage/fiches/${ficheId}`, { action })).message));

  return (
    <div className="st-col st-etroit">
      {presents.length === 0 ? (
        <Vide icone={Users} pastel={5} titre="Personne n’est pointé pour le moment">
          Dès qu’une personne pointe son arrivée, sur la tablette ou sur son téléphone, elle apparaît ici.
        </Vide>
      ) : (
        <div className="st-bloc" role="list" aria-label="Personnes présentes">
          <div className="fd-day"><span>{presents.length > 1 ? `${presents.length} personnes présentes` : "Une personne présente"}</span></div>
          {presents.map((p) => (
            <div className="fd-row eq-row" role="listitem" key={p.pointageId}>
              <Avatar nom={p.nom} />
              <span className="fd-row-main">
                <span className="fd-row-title">{p.nom}</span>
                <span className="fd-row-sub">Arrivée à {heureDe(p.arrivee)}</span>
              </span>
              {p.etat === "en-pause" ? <span className="fd-tag fd-tag--warning"><Ic i={Coffee} />En pause</span> : <span className="fd-tag fd-tag--positive"><Ic i={Check} />Présent</span>}
              <span className="eq-row-actions">
                {p.etat === "en-pause"
                  ? <button type="button" className="fd-btn fd-btn--small" aria-label={`Pointer la reprise de ${p.nom}`} onClick={() => void pointerPour(p.ficheId, "reprise")}><Ic i={ACTIONS.reprise.icone} />Reprise</button>
                  : <button type="button" className="fd-btn fd-btn--small" aria-label={`Pointer la pause de ${p.nom}`} onClick={() => void pointerPour(p.ficheId, "pause")}><Ic i={ACTIONS.pause.icone} />Pause</button>}
                <button type="button" className="fd-btn fd-btn--small" aria-label={`Pointer le départ de ${p.nom}`} onClick={() => void pointerPour(p.ficheId, "depart")}><Ic i={LogOut} />Départ</button>
              </span>
            </div>
          ))}
        </div>
      )}
      {choisi && (
        <section className="fd-card">
          <h2 className="fd-card-title">Pointer l’arrivée de quelqu’un</h2>
          <p className="fd-caption st-note">Pour une personne qui n’a pas accès au logiciel, ou qui a oublié son code. Votre nom est gardé avec ce pointage.</p>
          <div className="eq-pt-pour">
            <Choix id="pt-pour" libelle="Personne" valeur={choisi.id} onChange={setQui} options={absents.map((f) => [f.id, f.nom])} />
            <button type="button" className="fd-btn fd-btn--inline" onClick={() => void pointerPour(choisi.id, "arrivee")}><Ic i={ACTIONS.arrivee.icone} />Pointer l’arrivée de {prenom(choisi.nom)}</button>
          </div>
        </section>
      )}
    </div>
  );
}

// ---------- Feuilles d'heures de la semaine

const ECARTS: Record<Ecart["sorte"], { mot: string; classe: string; icone: LucideIcon }> = {
  retard: { mot: "Retard", classe: "fd-tag--warning", icone: Clock },
  "depart-anticipe": { mot: "Départ avant l’heure", classe: "fd-tag--warning", icone: LogOut },
  absence: { mot: "Absence", classe: "fd-tag--alert", icone: UserX },
  "non-prevu": { mot: "Hors planning", classe: "", icone: CalendarX },
  depassement: { mot: "Dépassement", classe: "", icone: TrendingUp },
};

type FenetreFeuilles =
  | null | { quoi: "valider" } | { quoi: "rouvrir" } | { quoi: "ajouter" }
  | { quoi: "corriger"; pointage: PointageVu; nom: string } | { quoi: "historique"; pointage: PointageVu; nom: string }
  | { quoi: "decider"; demande: Correction; accepte: boolean };

export function Feuilles() {
  const { base } = useEtablissement();
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()));
  const [etat, recharger] = useCharge(async () => {
    const [feuilles, ecarts, corrections, fiches] = await Promise.all([
      api<FeuillesVues>("GET", `${base}/pointage/semaines/${lundi}`), api<{ ecarts: Ecart[] }>("GET", `${base}/pointage/semaines/${lundi}/ecarts`),
      api<Correction[]>("GET", `${base}/pointage/corrections`), api<Fiche[]>("GET", `${base}/equipe`),
    ]);
    return { feuilles: feuilles.feuilles, ecarts: ecarts.ecarts, demandes: corrections.filter((c) => c.statut === "demandee"), fiches: fiches.filter((f) => !f.parti) };
  }, [base, lundi]);
  const agir = useAgir(recharger);
  const [fenetre, setFenetre] = useState<FenetreFeuilles>(null);
  const [reponse, setReponse] = useState("");
  const [motif, setMotif] = useState("");
  const [sansMotif, setSansMotif] = useState(false);

  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  const pret = etat.phase === "pret" ? etat.donnees : null;
  const feuilles = pret?.feuilles ?? [], ecarts = pret?.ecarts ?? [], demandes = pret?.demandes ?? [];
  const validee = feuilles.length > 0 && feuilles.every((f) => f.valide);
  const fermer = () => { setFenetre(null); setReponse(""); setMotif(""); setSansMotif(false); };

  return (
    <div className="st-col">
      <div className="st-line st-entre">
        <NavSemaine lundi={lundi} onChange={setLundi} />
        <div className="st-line eq-semaine">
          <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ quoi: "ajouter" })}><Ic i={Plus} />Ajouter un pointage oublié</button>
          {validee
            ? <><span className="fd-tag fd-tag--positive"><Ic i={Check} />Semaine validée</span><button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ quoi: "rouvrir" })}><Ic i={LockOpen} />Rouvrir la semaine</button></>
            : feuilles.length > 0 && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ quoi: "valider" })}><Ic i={Lock} />Valider la semaine</button>}
        </div>
      </div>

      {!pret ? <Squelette quoi="des feuilles d’heures" /> : (
        <>
          {demandes.length > 0 && (
            <section className="fd-banner fd-banner--warning eq-pt-demandes" aria-label="Demandes de correction à décider">
              <Ic i={Hourglass} />
              <div className="fd-banner-main">
                <b>{demandes.length > 1 ? `${demandes.length} demandes de correction attendent votre réponse` : "Une demande de correction attend votre réponse"}</b>
                {demandes.map((c) => (
                  <div className="eq-pt-demande" key={c.id}>
                    <p className="eq-texte"><strong>{c.nom}</strong> : {heuresDemandees(c)}. « {c.motif} »</p>
                    <div className="eq-row-actions">
                      <button type="button" className="fd-btn fd-btn--small" aria-label={`Accepter la demande de ${c.nom}`} onClick={() => setFenetre({ quoi: "decider", demande: c, accepte: true })}><Ic i={Check} />Accepter</button>
                      <button type="button" className="fd-btn fd-btn--small" aria-label={`Refuser la demande de ${c.nom}`} onClick={() => setFenetre({ quoi: "decider", demande: c, accepte: false })}>Refuser</button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {feuilles.length === 0 ? (
            <Vide icone={Clock} pastel={3} titre="Aucune heure pointée cette semaine"
              actions={<button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ quoi: "ajouter" })}><Ic i={Plus} />Ajouter un pointage oublié</button>}>
              Les feuilles d’heures se remplissent quand l’équipe pointe. Si quelqu’un a travaillé sans pointer, ajoutez ses heures ici.
            </Vide>
          ) : (
            <div className="eq-pt-feuilles">
              {feuilles.map((f) => <FeuilleDe key={f.ficheId} feuille={f} ecarts={ecarts.filter((e) => e.ficheId === f.ficheId)} ouvrir={setFenetre} />)}
            </div>
          )}

          {ecarts.some((e) => e.sorte === "absence") && (
            <section className="eq-titre-section">
              <h2 className="fd-section-title">Créneaux sans pointage</h2>
              {ecarts.filter((e) => e.sorte === "absence").map((e, n) => (
                <div className="fd-row eq-row" key={n}>
                  <span className="fd-row-main"><span className="fd-row-title">{alaFrancaise(e.message)}</span><span className="fd-row-sub">{ecrireDuree(e.minutes)} étaient prévues. Si la personne a travaillé, ajoutez son pointage.</span></span>
                  <span className={`fd-tag ${ECARTS.absence.classe}`}><Ic i={UserX} />Absence</span>
                </div>
              ))}
            </section>
          )}
        </>
      )}

      {fenetre?.quoi === "valider" && (
        <FenetreAgir titre="Valider les heures de la semaine ?" bouton="Valider la semaine" onFermer={fermer}
          faire={async () => {
            const r = await api<{ valides: number }>("POST", `${base}/pointage/semaines/${lundi}/validation`, {});
            await agir(async () => r.valides > 1 ? `${r.valides} pointages sont validés. Ces heures sont prêtes pour la paie.` : "Les heures de la semaine sont validées. Elles sont prêtes pour la paie.");
          }}>
          <p>Une fois validées, les heures ne bougent plus : elles ne peuvent plus être corrigées, et elles comptent dans le récapitulatif du mois.</p>
          <p>{ecarts.length > 0 ? `${ecarts.length > 1 ? `${ecarts.length} écarts` : "Un écart"} avec le planning ${ecarts.length > 1 ? "sont signalés" : "est signalé"} cette semaine. Vérifiez-${ecarts.length > 1 ? "les" : "le"} avant de valider. ` : ""}Si vous vous êtes trompé, vous pourrez rouvrir la semaine en disant pourquoi.</p>
        </FenetreAgir>
      )}
      {fenetre?.quoi === "rouvrir" && (
        <FenetreAgir titre="Rouvrir cette semaine ?" bouton="Rouvrir la semaine" onFermer={fermer}
          faire={async () => {
            if (!motif.trim()) { setSansMotif(true); return false; }
            await api("DELETE", `${base}/pointage/semaines/${lundi}/validation`, { motif: motif.trim() });
            await agir(async () => "La semaine est rouverte. Corrigez ce qu’il faut, puis validez-la de nouveau.");
          }}>
          <p>Les heures redeviennent modifiables. La réouverture est notée, avec votre nom et la raison.</p>
          <Zone id="pt-rouvrir" libelle="Raison" valeur={motif} onChange={(v) => { setMotif(v); setSansMotif(false); }} rows={2} erreur={sansMotif ? "Dites pourquoi vous rouvrez cette semaine : la raison est gardée." : undefined} />
        </FenetreAgir>
      )}
      {fenetre?.quoi === "ajouter" && pret && (
        <FenetreHeures titre="Ajouter un pointage oublié" bouton="Ajouter ces heures" personnes={pret.fiches.map((f) => [f.id, f.nom])} aideMotif="Par exemple : « A oublié de pointer, présent tout le service. »" onFermer={fermer}
          envoyer={async (h) => {
            await api("POST", `${base}/pointage/pointages`, { ficheId: h.ficheId, arrivee: h.arrivee, depart: h.depart, ...(h.pauseMinutes !== null && { pauseMinutes: h.pauseMinutes }), motif: h.motif });
            await agir(async () => "Les heures sont ajoutées. La modification est gardée dans l’historique.");
          }} />
      )}
      {fenetre?.quoi === "corriger" && (
        <FenetreHeures titre={`Corriger le pointage de ${prenom(fenetre.nom)}`} bouton="Enregistrer la correction" pointage={fenetre.pointage} aideMotif="La raison, votre nom et les heures d’avant sont gardés dans l’historique." onFermer={fermer}
          envoyer={async (h) => {
            await api("PATCH", `${base}/pointage/pointages/${fenetre.pointage.id}`, { arrivee: h.arrivee, depart: h.depart, ...(h.pauseMinutes !== null && { pauseMinutes: h.pauseMinutes }), motif: h.motif });
            await agir(async () => "Le pointage est corrigé. L’avant et l’après sont gardés dans l’historique.");
          }} />
      )}
      {fenetre?.quoi === "decider" && (
        <FenetreAgir titre={fenetre.accepte ? `Accepter la demande de ${prenom(fenetre.demande.nom)} ?` : `Refuser la demande de ${prenom(fenetre.demande.nom)} ?`} bouton={fenetre.accepte ? "Accepter et corriger les heures" : "Refuser la demande"} onFermer={fermer}
          faire={async () => {
            await api("PUT", `${base}/pointage/corrections/${fenetre.demande.id}/decision`, { accepte: fenetre.accepte, ...(reponse.trim() && { reponse: reponse.trim() }) });
            await agir(async () => fenetre.accepte ? `Les heures de ${prenom(fenetre.demande.nom)} sont corrigées. Un message le lui dit.` : `La demande est refusée. Un message prévient ${prenom(fenetre.demande.nom)}.`);
          }}>
          <p>{majuscule(heuresDemandees(fenetre.demande))}. « {fenetre.demande.motif} »</p>
          <p>{fenetre.accepte ? "Ses heures seront remplacées par celles-ci, et la modification gardée dans l’historique." : "Ses heures ne changent pas."}</p>
          <Zone id="pt-reponse" libelle="Un mot pour la personne (facultatif)" valeur={reponse} onChange={setReponse} rows={2} />
        </FenetreAgir>
      )}
      {fenetre?.quoi === "historique" && <FenetreHistorique pointage={fenetre.pointage} nom={fenetre.nom} onFermer={fermer} />}
    </div>
  );
}

/** La feuille d'une personne : une ligne qui se déplie sur ses pointages. Les écarts s'affichent sur le pointage qu'ils concernent. */
function FeuilleDe({ feuille: f, ecarts, ouvrir }: { feuille: Feuille; ecarts: Ecart[]; ouvrir: (f: FenetreFeuilles) => void }) {
  const signales = ecarts.filter((e) => e.sorte !== "absence").length;
  return (
    <details className="eq-pt-feuille">
      <summary>
        <Avatar nom={f.nom} />
        <span className="fd-row-main">
          <span className="fd-row-title">{f.nom}</span>
          <span className="fd-row-sub eq-souple">{ecrireDuree(f.minutes)} comptées{f.minutesPrevues > 0 ? `, ${ecrireDuree(f.minutesPrevues)} prévues` : ""}, {f.pointages.length > 1 ? `${f.pointages.length} pointages` : "un pointage"}</span>
        </span>
        <span className="eq-tags eq-pt-etats">
          {f.supplementaires > 0 && <span className="fd-tag fd-tag--warning"><Ic i={TrendingUp} />{ecrireDuree(f.supplementaires)} supplémentaires</span>}
          {signales > 0 && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />{signales > 1 ? `${signales} écarts` : "Un écart"}</span>}
          {f.enCours && <span className="fd-tag fd-tag--tint"><Ic i={Clock} />En cours</span>}
          {f.valide ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Validée</span> : <span className="fd-tag"><Ic i={Hourglass} />À valider</span>}
        </span>
      </summary>
      <div className="eq-pt-feuille-corps">
        {f.pointages.map((p) => (
          <div className="fd-row eq-row" key={p.id}>
            <span className="fd-row-main">
              <span className="fd-row-title">{majuscule(ecrireJour(p.jour))}, {plage(p).replace(/^D/, "d")}{p.enCours && <span className="fd-tag fd-tag--tint">En cours</span>}</span>
              <span className="fd-row-sub">{majuscule(detailPointage(p))}</span>
              {ecarts.some((e) => e.pointageId === p.id) && (
                <span className="eq-tags">{ecarts.filter((e) => e.pointageId === p.id).map((e, n) => <span className={`fd-tag ${ECARTS[e.sorte].classe}`} key={n}><Ic i={ECARTS[e.sorte].icone} />{ECARTS[e.sorte].mot} : {ecrireDuree(e.minutes)}</span>)}</span>
              )}
            </span>
            {!p.enCours && <span className="fd-row-end">{ecrireDuree(p.minutesComptees)}</span>}
            <span className="eq-row-actions">
              {!p.valide && <button type="button" className="fd-btn fd-btn--small" aria-label={`Corriger le pointage de ${f.nom}, ${ecrireJour(p.jour)}`} onClick={() => ouvrir({ quoi: "corriger", pointage: p, nom: f.nom })}><Ic i={Pencil} />Corriger</button>}
              <button type="button" className="fd-btn fd-btn--small st-btn-nu" data-tip="Voir l’historique" aria-label={`Voir l’historique du pointage de ${f.nom}, ${ecrireJour(p.jour)}`} onClick={() => ouvrir({ quoi: "historique", pointage: p, nom: f.nom })}><Ic i={History} /></button>
            </span>
          </div>
        ))}
      </div>
    </details>
  );
}

const trace = (t: TraceHeures): string => !t.arrivee ? "Aucun pointage"
  : `${heureDe(t.arrivee)} à ${t.depart ? heureDe(t.depart) : "pas de départ"}${t.pauseMinutes !== null && t.pauseMinutes !== undefined ? `, pause de ${ecrireDuree(t.pauseMinutes)}` : ""}`;

function FenetreHistorique({ pointage, nom, onFermer }: { pointage: PointageVu; nom: string; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [etat] = useCharge(() => api<LigneHistorique[]>("GET", `${base}/pointage/pointages/${pointage.id}/historique`), [base, pointage.id]);
  return (
    <Fenetre titre={`Historique du pointage de ${prenom(nom)}`} onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">Fermer</Bouton>}>
      <p>{majuscule(ecrireJour(pointage.jour))}, {plage(pointage).replace(/^D/, "d")}. Pointé {sourceEcrite(pointage.source)}.</p>
      {etat.phase === "chargement" ? <span className="fd-skeleton" style={{ height: "var(--fd-row-h)" }} role="status" aria-label="Chargement de l’historique" />
        : etat.phase === "erreur" ? <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refusDe(etat.erreur)}</span>
        : etat.donnees.length === 0 ? <p>Ce pointage n’a jamais été modifié.</p>
        : (
          <ol className="fd-steps eq-pt-historique">
            {etat.donnees.map((h, n) => (
              <li className="fd-step is-done" key={n}>
                <span className="fd-step-dot" aria-hidden="true"><Ic i={Pencil} /></span>
                <span className="fd-step-main">
                  <b>{h.par ?? "Quelqu’un"}</b>, {ecrireMoment(h.le).replace(/^./, (c) => c.toLowerCase())}
                  <small>Avant : {trace(h.avant)}</small>
                  <small>Après : {trace(h.apres)}</small>
                  <small>Raison : « {h.motif} »</small>
                </span>
              </li>
            ))}
          </ol>
        )}
    </Fenetre>
  );
}

// ---------- Le mois : les heures validées, prêtes pour la paie

const moisDe = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const decalerMois = (mois: string, n: number): string => { const [a, m] = mois.split("-").map(Number); return moisDe(new Date(a ?? 1970, (m ?? 1) - 1 + n, 1)); };

export function Mois() {
  const { base } = useEtablissement();
  const large = useLarge();
  const [mois, setMois] = useState(() => moisDe(new Date()));
  const [etat, recharger] = useCharge(() => api<MoisValide>("GET", `${base}/pointage/mois/${mois}`), [base, mois]);

  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  const personnes = etat.phase === "pret" ? etat.donnees.personnes : [], nonValides = etat.phase === "pret" ? etat.donnees.nonValides : 0;
  const avecContrat = personnes.some((p) => p.contrat !== undefined || p.tauxHoraire !== undefined);
  const total = personnes.reduce((s, p) => s + p.minutes, 0);
  return (
    <div className="st-col">
      <div className="st-line eq-semaine">
        <button type="button" className="fd-pager-btn st-cible" aria-label="Mois précédent" onClick={() => setMois(decalerMois(mois, -1))}><Ic i={ChevronLeft} /></button>
        <b className="eq-semaine-nom" aria-live="polite">{majuscule(ecrireMois(mois))}</b>
        <button type="button" className="fd-pager-btn st-cible" aria-label="Mois suivant" disabled={mois >= moisDe(new Date())} onClick={() => setMois(decalerMois(mois, 1))}><Ic i={ChevronRight} /></button>
      </div>
      {etat.phase === "chargement" ? <Squelette quoi="du mois" /> : (
        <>
          {nonValides > 0 && (
            <div className="fd-banner fd-banner--warning">
              <Ic i={TriangleAlert} />
              <div className="fd-banner-main"><b>{nonValides > 1 ? `${nonValides} pointages de ce mois ne sont pas encore validés` : "Un pointage de ce mois n’est pas encore validé"}</b><span>Ils ne sont pas comptés ci-dessous. Validez les semaines concernées dans « Feuilles d’heures ».</span></div>
            </div>
          )}
          {personnes.length === 0 ? (
            <Vide icone={CircleCheck} pastel={1} titre={`Aucune heure validée en ${ecrireMois(mois)}`}>
              Le récapitulatif réunit les heures des semaines que vous avez validées. Validez une semaine dans « Feuilles d’heures » pour la voir ici.
            </Vide>
          ) : large ? (
            <table className="fd-table st-table">
              <thead><tr><th>Personne</th>{avecContrat && <><th>Contrat</th><th className="is-num">Taux horaire</th></>}<th className="is-num">Jours travaillés</th><th className="is-num">Heures validées</th><th className="is-num">Dont supplémentaires</th></tr></thead>
              <tbody>
                {personnes.map((p) => (
                  <tr key={p.ficheId}>
                    <td className="is-strong">{p.nom}</td>
                    {avecContrat && <><td className="is-soft">{p.contrat || "Non renseigné"}</td><td className="is-num">{p.tauxHoraire !== null && p.tauxHoraire !== undefined ? ecrireMontant(p.tauxHoraire) : "Non renseigné"}</td></>}
                    <td className="is-num">{p.jours}</td>
                    <td className="is-num is-strong">{ecrireDuree(p.minutes)}</td>
                    <td className="is-num">{p.supplementaires > 0 ? ecrireDuree(p.supplementaires) : "Aucune"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div role="list" aria-label="Heures validées par personne">
              {personnes.map((p) => (
                <div className="fd-row eq-row" role="listitem" key={p.ficheId}>
                  <Avatar nom={p.nom} />
                  <span className="fd-row-main">
                    <span className="fd-row-title">{p.nom}</span>
                    <span className="fd-row-sub">{p.jours > 1 ? `${p.jours} jours travaillés` : "Un jour travaillé"}{p.supplementaires > 0 ? `, dont ${ecrireDuree(p.supplementaires)} supplémentaires` : ""}
                      {avecContrat && `, ${p.contrat || "contrat non renseigné"}, ${p.tauxHoraire !== null && p.tauxHoraire !== undefined ? `${ecrireMontant(p.tauxHoraire)} de l’heure` : "taux non renseigné"}`}</span>
                  </span>
                  <span className="fd-row-end">{ecrireDuree(p.minutes)}</span>
                </div>
              ))}
            </div>
          )}
          {personnes.length > 0 && <p className="fd-caption st-note">{ecrireDuree(total)} validées en tout. Les heures supplémentaires sont comptées par semaine, et rattachées au mois où la semaine se termine.</p>}
        </>
      )}
    </div>
  );
}

// ---------- Réglages : tolérance de retard, arrondi, pointage sur téléphone

const ARRONDIS: [string, string][] = [["0", "Pas d’arrondi"], ["5", "Aux 5 minutes"], ["10", "Aux 10 minutes"], ["15", "Au quart d’heure"], ["30", "À la demi-heure"]];

export function FenetreReglages({ reglages, onFermer, apres }: { reglages: ReglagesPointage; onFermer: () => void; apres: () => Promise<void> }) {
  const { base } = useEtablissement();
  const agir = useAgir(apres);
  const [tolerance, setTolerance] = useState(String(reglages.toleranceRetard));
  const [arrondi, setArrondi] = useState(String(reglages.arrondi));
  const [telephone, setTelephone] = useState(reglages.telephone);
  const [lat, setLat] = useState(reglages.lieu ? String(reglages.lieu.lat) : "");
  const [lon, setLon] = useState(reglages.lieu ? String(reglages.lieu.lon) : "");
  const [rayon, setRayon] = useState(String(reglages.lieu?.rayon ?? 100));
  const [cherche, setCherche] = useState(false);
  const [erreurs, setErreurs] = useState<{ tolerance?: string; lieu?: string }>({});

  const ici = () => {
    if (!("geolocation" in navigator)) { setErreurs((e) => ({ ...e, lieu: "Cet appareil ne donne pas sa position. Saisissez-la à la main." })); return; }
    setCherche(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLat(p.coords.latitude.toFixed(6)); setLon(p.coords.longitude.toFixed(6)); setErreurs((e) => ({ ...e, lieu: undefined })); setCherche(false); },
      () => { setErreurs((e) => ({ ...e, lieu: "La position n’a pas pu être lue. Autorisez la localisation dans votre navigateur, ou saisissez-la à la main." })); setCherche(false); },
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };
  const nombre = (s: string) => Number(s.trim().replace(",", "."));
  const faire = async () => {
    const e: typeof erreurs = {};
    if (!/^\d{1,2}$/.test(tolerance.trim())) e.tolerance = "Écrivez un nombre de minutes, de 0 à 60.";
    const aUnLieu = lat.trim() !== "" || lon.trim() !== "";
    if (aUnLieu && (!Number.isFinite(nombre(lat)) || !Number.isFinite(nombre(lon)) || lat.trim() === "" || lon.trim() === "" || !Number.isFinite(nombre(rayon)))) e.lieu = "Indiquez la latitude, la longitude et le rayon en chiffres.";
    if (telephone && !aUnLieu) e.lieu = "Pour autoriser le téléphone, indiquez d’abord où se trouve le restaurant : on ne pointe que sur place.";
    setErreurs(e);
    if (Object.keys(e).length) return false;
    await api("PUT", `${base}/pointage/reglages`, { toleranceRetard: Number(tolerance.trim()), arrondi: Number(arrondi), telephone, lieu: aUnLieu ? { lat: nombre(lat), lon: nombre(lon), rayon: nombre(rayon) } : null });
    await agir(async () => "Les réglages du pointage sont enregistrés.");
  };

  return (
    <FenetreAgir titre="Réglages du pointage" bouton="Enregistrer les réglages" faire={faire} onFermer={onFermer}>
      <Champ id="pt-tolerance" libelle="Tolérance de retard, en minutes" inputMode="numeric" valeur={tolerance} onChange={setTolerance} erreur={erreurs.tolerance} aide="Un retard de cette durée ou moins ne compte pas : la personne est comptée depuis l’heure prévue." />
      <Choix id="pt-arrondi" libelle="Arrondi des heures comptées" valeur={arrondi} onChange={setArrondi} options={ARRONDIS} />
      <Interrupteur id="pt-telephone" libelle="Pointer sur son téléphone" detail="Chacun peut pointer pour soi, seulement sur place." actif={telephone} onChange={setTelephone} />
      <fieldset className="st-groupe st-col eq-serre">
        <legend className="fd-label">Où se trouve le restaurant</legend>
        <div className="eq-duo">
          <Champ id="pt-lat" libelle="Latitude" inputMode="decimal" valeur={lat} onChange={setLat} placeholder="50,8467" />
          <Champ id="pt-lon" libelle="Longitude" inputMode="decimal" valeur={lon} onChange={setLon} placeholder="4,3525" />
        </div>
        <Champ id="pt-rayon" libelle="Rayon autorisé, en mètres" inputMode="numeric" valeur={rayon} onChange={setRayon} aide="De 20 à 2 000 mètres autour du restaurant." />
        <Bouton classe="fd-btn--small st-debut" occupe={cherche} onClick={ici}>{!cherche && <Ic i={LocateFixed} />}Utiliser ma position actuelle</Bouton>
        {erreurs.lieu && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreurs.lieu}</span>}
      </fieldset>
    </FenetreAgir>
  );
}
