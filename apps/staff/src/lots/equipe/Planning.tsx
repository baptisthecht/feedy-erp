/** Le Planning (app A27). Pour qui le prépare : la semaine, ses créneaux, ses alertes, son coût, la publication, les échanges à valider.
    Pour un employé : sa semaine, celle de l'équipe, ses disponibilités et ses échanges (PlanningEmploye.tsx). */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { CalendarDays, CalendarOff, Check, ChevronDown, ChevronUp, Copy, PencilLine, Plus, Send, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, ErreurApi } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, enumerer, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { ajouterJours, alaFrancaise, aujourdhui, Avatar, Choix, EchecLot, ecrireDuree, ecrireJour, FenetreAgir, JOURS_COURTS, lundiDe, majuscule, NavSemaine, Pilules, prenom, refusDe, semaineDe, Squelette, useAgir, Zone, instantDe } from "./commun";
import { PlanningEmploye } from "./PlanningEmploye";
import { ecrireDisponibilite, minutesDe, phraseEchange, plage } from "./PlanningOutils";
import type { CoutPlanning, Creneau, Disponibilite, Echange, Fiche, ModeleSemaine, Publication, ReglagesPlanning, SemainePlanning } from "./types";
import "./planning.css";

export function Planning() {
  const { peut } = useEtablissement();
  return peut("planning.gerer") ? <PlanningGerant /> : <PlanningEmploye />;
}

interface Saisie { id: string | null; publie: boolean; ficheId: string; poste: string; jour: string; de: string; a: string; pause: string; note: string }
type Fenetres = null | { sorte: "creneau"; saisie: Saisie } | { sorte: "publier" } | { sorte: "modeles" } | { sorte: "dispos" } | { sorte: "echange"; echange: Echange; accepte: boolean };
interface Donnees { semaine: SemainePlanning; reglages: ReglagesPlanning; fiches: Fiche[]; echanges: Echange[] }
const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

function PlanningGerant() {
  const { base } = useEtablissement();
  const large = useLarge();
  const dire = useDire();
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()));
  const [etat, recharger] = useCharge<Donnees>(async () => {
    const [semaine, reglages, fiches, echanges] = await Promise.all([
      api<SemainePlanning>("GET", `${base}/planning/semaines/${lundi}`), api<ReglagesPlanning>("GET", `${base}/planning/reglages`),
      api<Fiche[]>("GET", `${base}/equipe`), api<Echange[]>("GET", `${base}/planning/echanges`),
    ]);
    return { semaine, reglages, fiches, echanges };
  }, [base, lundi]);
  const [vue, setVue] = useState<"personne" | "poste">("personne");
  const [fenetre, setFenetre] = useState<Fenetres>(null);
  const [alertesOuvertes, setAlertesOuvertes] = useState(false);
  const [version, setVersion] = useState(0);
  const maj = async () => { await recharger(); setVersion((v) => v + 1); };
  const agir = useAgir(maj);

  const donnees = etat.phase === "pret" ? etat.donnees : null;
  const creneaux = donnees?.semaine.creneaux ?? [];
  const jours = useMemo(() => semaineDe(lundi), [lundi]);
  const actifs = useMemo(() => (donnees?.fiches ?? []).filter((f) => !f.parti), [donnees]);
  const postes = useMemo(() => [...new Set([...(donnees?.reglages.postes ?? []), ...creneaux.map((c) => c.poste)])], [donnees, creneaux]);
  /** Les créneaux qu'une alerte désigne : par leur identifiant, ou par la personne et le jour. */
  const signales = useMemo(() => {
    const s = new Set<string>();
    for (const a of donnees?.semaine.alertes ?? []) {
      if (a.creneauId) s.add(a.creneauId);
      else if (a.ficheId && a.sorte !== "trop-d-heures-semaine") for (const c of creneaux) if (c.ficheId === a.ficheId && c.jour === a.jour) s.add(c.id);
    }
    return s;
  }, [donnees, creneaux]);

  if (etat.phase === "erreur") return <><Tete titre="Planning" /><EchecLot erreur={etat.erreur} recharger={recharger} /></>;

  const nouveau = (jour: string, ficheId = "", poste?: string) => {
    const f = actifs.find((x) => x.id === ficheId);
    const lePoste = poste ?? (f?.poste && postes.includes(f.poste) ? f.poste : postes[0] ?? "");
    setFenetre({ sorte: "creneau", saisie: { id: null, publie: false, ficheId, poste: lePoste, jour, de: "11:00", a: "15:00", pause: "0", note: "" } });
  };
  const ouvrir = (c: Creneau) => setFenetre({ sorte: "creneau", saisie: { id: c.id, publie: c.publie, ficheId: c.ficheId ?? "", poste: c.poste, jour: c.jour, de: c.de, a: c.a, pause: String(c.pauseMinutes), note: c.note ?? "" } });
  const premierJour = jours.includes(aujourdhui()) ? aujourdhui() : lundi;

  const semaine = donnees?.semaine;
  const sous = !semaine ? "Chargement du planning" : semaine.creneaux.length === 0 ? "Aucun créneau cette semaine"
    : semaine.brouillons ? `${pluriel(semaine.brouillons, "brouillon", "brouillons")} à publier : l’équipe ne ${semaine.brouillons > 1 ? "les" : "le"} voit pas encore` : "Semaine publiée : l’équipe voit tous les créneaux";

  /** Un créneau dans la grille ou dans la liste : ses heures, puis le poste ou la personne. */
  const pastille = (c: Creneau, quoi: "poste" | "personne") => (
    <button type="button" className={`eq-creneau${c.publie ? "" : " is-brouillon"}`} key={c.id} onClick={() => ouvrir(c)}
      aria-label={`Modifier le créneau de ${c.nom ?? "personne (poste à couvrir)"}, ${ecrireJour(c.jour)}, ${plage(c)}, ${c.poste}${c.publie ? "" : ", brouillon"}${signales.has(c.id) ? ", à regarder" : ""}`}>
      <b>{plage(c)}{signales.has(c.id) && <span className="eq-creneau-alerte"><Ic i={TriangleAlert} /></span>}</b>
      <span>{quoi === "poste" ? c.poste : c.nom ? prenom(c.nom) : "À couvrir"}</span>
      {!c.publie && <span className="eq-creneau-etat"><Ic i={PencilLine} />Brouillon</span>}
    </button>
  );

  const lignes: { cle: string; nom: string; sous: string; ficheId?: string; poste?: string; de: (c: Creneau) => boolean }[] = vue === "personne"
    ? [
      ...actifs.map((f) => ({ cle: f.id, nom: f.nom, sous: f.poste ?? "", ficheId: f.id, de: (c: Creneau) => c.ficheId === f.id })),
      // une personne partie depuis, mais encore au planning de cette semaine
      ...[...new Map(creneaux.filter((c) => c.ficheId && !actifs.some((f) => f.id === c.ficheId)).map((c) => [c.ficheId!, c.nom ?? "Ancien employé"])).entries()]
        .map(([id, nom]) => ({ cle: id, nom, sous: "A quitté l’équipe", ficheId: id, de: (c: Creneau) => c.ficheId === id })),
      { cle: "", nom: "À couvrir", sous: "Postes sans personne", de: (c: Creneau) => !c.ficheId },
    ]
    : postes.map((p) => ({ cle: p, nom: p, sous: "", poste: p, de: (c: Creneau) => c.poste === p }));

  const aValider = donnees?.echanges.filter((x) => x.aValider) ?? [];

  return (
    <>
      <Tete titre="Planning" sous={sous}>
        {donnees && <>
          <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "dispos" })}><Ic i={CalendarOff} />Disponibilités</button>
          <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "modeles" })}><Ic i={Copy} />Modèles</button>
          <button type="button" className="fd-btn fd-btn--inline" disabled={!semaine?.brouillons} onClick={() => setFenetre({ sorte: "publier" })}><Ic i={Send} />Publier la semaine</button>
        </>}
      </Tete>
      <div className="st-line st-entre">
        <NavSemaine lundi={lundi} onChange={setLundi} />
        {donnees && large && <div className="eq-semaine"><Pilules nom="Ranger la semaine" options={[["personne", "Par personne"], ["poste", "Par poste"]]} valeur={vue} onChange={setVue} /></div>}
      </div>

      {!donnees ? <Squelette quoi="du planning" lignes={5} /> : (
        <>
          {semaine && semaine.alertes.length > 0 && (
            <div className="fd-banner fd-banner--warning st-banner">
              <Ic i={TriangleAlert} />
              <div className="fd-banner-main">
                <b>{pluriel(semaine.alertes.length, "point", "points")} à regarder</b>
                <span>Ces alertes vous préviennent. Elles n’empêchent ni d’enregistrer, ni de publier.</span>
                {alertesOuvertes && <>
                  <ul className="eq-alertes" id="eq-alertes">{semaine.alertes.map((a, n) => <li key={n}>{alaFrancaise(a.message)}</li>)}</ul>
                  <span className="fd-caption">{alaFrancaise(semaine.avertissement)}</span>
                </>}
              </div>
              <button type="button" className="fd-btn fd-btn--small" aria-expanded={alertesOuvertes} aria-controls="eq-alertes" onClick={() => setAlertesOuvertes((o) => !o)}>
                <Ic i={alertesOuvertes ? ChevronUp : ChevronDown} />{alertesOuvertes ? "Masquer" : "Voir le détail"}
              </button>
            </div>
          )}

          {creneaux.length === 0 ? (
            <Vide icone={CalendarDays} pastel={2} titre="Aucun créneau cette semaine"
              actions={<>
                <button type="button" className="fd-btn fd-btn--inline" onClick={() => nouveau(premierJour)}><Ic i={Plus} />Ajouter un créneau</button>
                <button type="button" className="fd-btn fd-btn--inline fd-btn--secondary" onClick={() => setFenetre({ sorte: "modeles" })}><Ic i={Copy} />Appliquer un modèle</button>
              </>}>
              Ajoutez les créneaux un par un, ou reprenez une semaine gardée comme modèle. Tant que vous n’avez pas publié, l’équipe ne voit rien.
            </Vide>
          ) : large ? (
            <div className="eq-grille" role="table" aria-label={`Planning, ${vue === "personne" ? "par personne" : "par poste"}`}>
              <div className="eq-grille-ligne" role="row">
                <span className="eq-grille-tete" role="columnheader"><span className="fd-sr">{vue === "personne" ? "Personne" : "Poste"}</span></span>
                {jours.map((j, n) => (
                  <span className={`eq-grille-tete${j === aujourdhui() ? " is-jour" : ""}`} role="columnheader" key={j}>
                    {majuscule(JOURS_COURTS[n] ?? "")} {Number(j.slice(8))}{j === aujourdhui() && <span className="fd-sr"> (aujourd’hui)</span>}
                  </span>
                ))}
              </div>
              {lignes.map((l) => {
                const siens = creneaux.filter(l.de), minutes = siens.reduce((s, c) => s + minutesDe(c), 0);
                return (
                  <div className="eq-grille-ligne" role="row" key={l.cle}>
                    <span className="eq-grille-nom" role="rowheader">
                      {l.ficheId && <Avatar nom={l.nom} />}
                      <span className="eq-grille-qui"><b>{l.nom}</b><span className="fd-caption">{[l.sous, siens.length ? ecrireDuree(minutes) : ""].filter(Boolean).join(", ")}</span></span>
                    </span>
                    {jours.map((j) => (
                      <span className="eq-case" role="cell" key={j}>
                        {siens.filter((c) => c.jour === j).map((c) => pastille(c, vue === "personne" ? "poste" : "personne"))}
                        <button type="button" className="eq-ajout" aria-label={`Ajouter un créneau, ${l.nom}, ${ecrireJour(j)}`} onClick={() => nouveau(j, l.ficheId ?? "", l.poste)}><Ic i={Plus} /></button>
                      </span>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="st-bloc">
              {jours.map((j) => {
                const duJour = creneaux.filter((c) => c.jour === j);
                return (
                  <section key={j} aria-label={majuscule(ecrireJour(j))}>
                    <div className="fd-day"><span>{majuscule(ecrireJour(j))}{j === aujourdhui() ? ", aujourd’hui" : ""}</span><span>{duJour.length ? ecrireDuree(duJour.reduce((s, c) => s + minutesDe(c), 0)) : ""}</span></div>
                    {duJour.map((c) => (
                      <button type="button" className="fd-row eq-row" key={c.id} onClick={() => ouvrir(c)}>
                        <span className="fd-row-main">
                          <span className="fd-row-title">{c.nom ?? "À couvrir"}{signales.has(c.id) && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />À regarder</span>}</span>
                          <span className="fd-row-sub">{plage(c)}, {c.poste}</span>
                        </span>
                        {!c.publie && <span className="fd-tag"><Ic i={PencilLine} />Brouillon</span>}
                      </button>
                    ))}
                    <button type="button" className="fd-btn fd-btn--small eq-ajout-jour" onClick={() => nouveau(j)}><Ic i={Plus} />Ajouter un créneau<span className="fd-sr"> {ecrireJour(j)}</span></button>
                  </section>
                );
              })}
            </div>
          )}

          {aValider.length > 0 && (
            <section className="eq-titre-section" aria-labelledby="eq-echanges">
              <h2 className="fd-section-title" id="eq-echanges">Échanges à valider</h2>
              <p className="fd-caption st-note">Les deux collègues sont d’accord. Le planning ne change qu’après votre validation.</p>
              {aValider.map((x) => (
                <div className="fd-row eq-row" key={x.id}>
                  <span className="fd-row-main">
                    <span className="fd-row-title">{x.de.nom} et {x.vers.nom}</span>
                    <span className="fd-row-sub">{alaFrancaise(phraseEchange(x))}{x.message ? ` « ${x.message} »` : ""}</span>
                  </span>
                  <span className="eq-row-actions">
                    <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "echange", echange: x, accepte: false })}>Refuser</button>
                    <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "echange", echange: x, accepte: true })}><Ic i={Check} />Valider</button>
                  </span>
                </div>
              ))}
            </section>
          )}

          {creneaux.length > 0 && <CoutSemaine lundi={lundi} version={version} partVisee={donnees.reglages.partVisee} />}
        </>
      )}

      {fenetre?.sorte === "creneau" && donnees && (
        <FenetreCreneau depart={fenetre.saisie} fiches={actifs} postes={postes} onFermer={() => setFenetre(null)}
          enregistrer={async (s) => {
            const corps = { ficheId: s.ficheId || null, poste: s.poste, debut: instantDe(s.jour, s.de), fin: instantDe(s.a > s.de ? s.jour : ajouterJours(s.jour, 1), s.a), pauseMinutes: Number(s.pause) || 0, note: s.note.trim() || null };
            if (s.id) await api("PATCH", `${base}/planning/creneaux/${s.id}`, corps); else await api("POST", `${base}/planning/creneaux`, corps);
            await maj();
            dire(s.id ? (s.publie ? "Le créneau est modifié. La personne concernée est prévenue." : "Le créneau est modifié.") : "Le créneau est ajouté, en brouillon. Publiez la semaine pour que l’équipe le voie.");
          }}
          retirer={async (s) => {
            await api("DELETE", `${base}/planning/creneaux/${s.id}`);
            await maj();
            dire(s.publie && s.ficheId ? "Le créneau est retiré. La personne concernée est prévenue." : "Le créneau est retiré.");
          }} />
      )}
      {fenetre?.sorte === "publier" && semaine && (
        <FenetreAgir titre="Publier cette semaine ?" bouton="Publier la semaine" onFermer={() => setFenetre(null)}
          faire={async () => {
            const r = await api<Publication>("POST", `${base}/planning/semaines/${lundi}/publier`);
            await maj();
            dire(`La semaine est publiée : ${pluriel(r.publies, "créneau", "créneaux")}. ${r.prevenus.length ? `${enumerer(r.prevenus)} ${r.prevenus.length > 1 ? "ont reçu leurs horaires" : "a reçu ses horaires"}.` : "Personne n’a d’adresse où recevoir ses horaires."}`);
          }}>
          <p>{semaine.brouillons > 1 ? `Les ${semaine.brouillons} brouillons deviennent visibles` : "Le brouillon devient visible"} pour toute l’équipe.</p>
          <p>Chaque personne concernée reçoit ses horaires de la semaine par e-mail. Ensuite, elle sera prévenue de chaque changement.</p>
          {semaine.alertes.length > 0 && <p>{semaine.alertes.length > 1 ? `Il reste ${semaine.alertes.length} points à regarder` : "Il reste un point à regarder"} : cela n’empêche pas de publier.</p>}
        </FenetreAgir>
      )}
      {fenetre?.sorte === "modeles" && <FenetreModeles lundi={lundi} vide={creneaux.length === 0} onFermer={() => setFenetre(null)} apres={maj} />}
      {fenetre?.sorte === "dispos" && <FenetreDispos onFermer={() => setFenetre(null)} />}
      {fenetre?.sorte === "echange" && (
        <FenetreEchange echange={fenetre.echange} accepte={fenetre.accepte} onFermer={() => setFenetre(null)}
          faire={(reponse) => agir(async () => {
            await api("PUT", `${base}/planning/echanges/${fenetre.echange.id}/validation`, { accepte: fenetre.accepte, ...(reponse && { reponse }) });
            return fenetre.accepte ? "L’échange est validé. Le planning est à jour, et les deux personnes sont prévenues." : "L’échange est refusé. Le planning ne change pas, et les deux personnes sont prévenues.";
          })} />
      )}
    </>
  );
}

// ---------- La fenêtre d'un créneau : l'ajouter, le modifier, le retirer

function FenetreCreneau({ depart, fiches, postes, enregistrer, retirer, onFermer }: { depart: Saisie; fiches: Fiche[]; postes: string[]; enregistrer: (s: Saisie) => Promise<void>; retirer: (s: Saisie) => Promise<void>; onFermer: () => void }) {
  const [s, setS] = useState(depart);
  const [erreurs, setErreurs] = useState<{ poste?: string; heures?: string }>({});
  const [retrait, setRetrait] = useState<{ occupe: boolean; refus?: string }>({ occupe: false });
  const change = (p: Partial<Saisie>) => { setS((x) => ({ ...x, ...p })); setErreurs({}); };
  const lesPostes = s.poste && !postes.includes(s.poste) ? [...postes, s.poste] : postes;
  const lendemain = !!s.de && !!s.a && s.a <= s.de;
  return (
    <FenetreAgir titre={s.id ? "Modifier le créneau" : "Ajouter un créneau"} bouton={s.id ? "Enregistrer le créneau" : "Ajouter le créneau"} onFermer={onFermer}
      faire={async () => {
        const e: typeof erreurs = {};
        if (!s.poste.trim()) e.poste = "Indiquez le poste du créneau.";
        if (!s.de || !s.a) e.heures = "Indiquez l’heure de début et l’heure de fin.";
        if (e.poste || e.heures) { setErreurs(e); return false; }
        await enregistrer(s);
      }}>
      <Choix id="cr-qui" libelle="Personne" valeur={s.ficheId} onChange={(ficheId) => change({ ficheId })}
        options={[["", "Personne pour l’instant : poste à couvrir"], ...fiches.map((f): [string, string] => [f.id, f.nom])]} />
      {lesPostes.length > 0
        ? <Choix id="cr-poste" libelle="Poste" valeur={s.poste} onChange={(poste) => change({ poste })} options={lesPostes.map((p): [string, string] => [p, p])} />
        : <Champ id="cr-poste" libelle="Poste" valeur={s.poste} onChange={(poste) => change({ poste })} erreur={erreurs.poste} placeholder="Salle" />}
      <Champ id="cr-jour" libelle="Jour" type="date" valeur={s.jour} onChange={(jour) => change({ jour })} />
      <div className="eq-duo">
        <Champ id="cr-de" libelle="Début" type="time" valeur={s.de} onChange={(de) => change({ de })} erreur={erreurs.heures} />
        <Champ id="cr-a" libelle="Fin" type="time" valeur={s.a} onChange={(a) => change({ a })} aide={lendemain ? "Le créneau finit le lendemain." : undefined} />
      </div>
      <Champ id="cr-pause" libelle="Pause, en minutes" valeur={s.pause} onChange={(pause) => change({ pause: pause.replace(/\D/g, "") })} inputMode="numeric" aide="La pause est retirée des heures comptées." />
      <Champ id="cr-note" libelle="Note (facultatif)" valeur={s.note} onChange={(note) => change({ note })} placeholder="Mise en place de la terrasse" />
      {s.publie && <p>Ce créneau est publié : la personne concernée sera prévenue du changement.</p>}
      {s.id && (
        <Bouton classe="fd-btn--small st-danger st-debut" occupe={retrait.occupe}
          onClick={async () => { setRetrait({ occupe: true }); try { await retirer(s); onFermer(); } catch (e) { setRetrait({ occupe: false, refus: refusDe(e) }); } }}>
          <Ic i={Trash2} />Retirer ce créneau
        </Bouton>
      )}
      {retrait.refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{retrait.refus}</span>}
    </FenetreAgir>
  );
}

// ---------- Les modèles de semaine : appliquer, garder, supprimer

function FenetreModeles({ lundi, vide, onFermer, apres }: { lundi: string; vide: boolean; onFermer: () => void; apres: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ModeleSemaine[]>("GET", `${base}/planning/modeles`), [base]);
  const [nom, setNom] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState<string | null>(null);
  const faire = async (cle: string, fn: () => Promise<void>) => {
    setOccupe(cle); setErreur(undefined);
    try { await fn(); } catch (e) { setErreur(refusDe(e)); } finally { setOccupe(null); }
  };
  const garder = () => faire("garder", async () => {
    if (!nom.trim()) { setErreur("Donnez un nom à ce modèle : « Semaine d’été », par exemple."); return; }
    await api("POST", `${base}/planning/modeles`, { nom: nom.trim(), lundi });
    dire(`La semaine est gardée comme modèle : « ${nom.trim()} ».`);
    setNom(""); await recharger();
  });
  return (
    <Fenetre titre="Modèles de semaine" onFermer={onFermer} onValider={() => void garder()} actions={<Bouton classe="fd-btn--secondary" onClick={onFermer}>Fermer</Bouton>}>
      {etat.phase === "chargement" ? <Squelette quoi="des modèles" lignes={2} />
        : etat.phase === "erreur" ? <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{alaFrancaise(etat.erreur.message)}</span>
        : etat.donnees.length === 0 ? <p>Vous n’avez pas encore de modèle. Bâtissez une semaine, puis gardez-la ici pour la reprendre plus tard.</p>
        : (
          <div>
            <p>Un modèle pose ses créneaux sur la semaine affichée, en brouillon{vide ? "" : " : ils s’ajoutent à ceux qui s’y trouvent déjà"}.</p>
            {etat.donnees.map((m) => (
              <div className="fd-row eq-row" key={m.id}>
                <span className="fd-row-main"><span className="fd-row-title">{m.nom}</span><span className="fd-row-sub">{pluriel(m.creneaux.length, "créneau", "créneaux")}</span></span>
                <span className="eq-row-actions">
                  <Bouton classe="fd-btn--small" occupe={occupe === `s${m.id}`} aria-label={`Supprimer le modèle ${m.nom}`}
                    onClick={() => void faire(`s${m.id}`, async () => { await api("DELETE", `${base}/planning/modeles/${m.id}`); await recharger(); dire(`Le modèle « ${m.nom} » est supprimé.`); })}><Ic i={Trash2} /></Bouton>
                  <Bouton classe="fd-btn--small" occupe={occupe === `a${m.id}`}
                    onClick={() => void faire(`a${m.id}`, async () => {
                      const r = await api<{ crees: number }>("POST", `${base}/planning/semaines/${lundi}/modele`, { modeleId: m.id });
                      await apres(); dire(`${pluriel(r.crees, "créneau ajouté", "créneaux ajoutés")} en brouillon. Relisez la semaine, puis publiez-la.`); onFermer();
                    })}>Appliquer</Bouton>
                </span>
              </div>
            ))}
          </div>
        )}
      {!vide && (
        <>
          <Champ id="mo-nom" libelle="Garder la semaine affichée comme modèle" valeur={nom} onChange={(v) => { setNom(v); setErreur(undefined); }} placeholder="Semaine d’été" autoComplete="off" />
          <Bouton classe="fd-btn--small st-debut" type="submit" occupe={occupe === "garder"}><Ic i={Copy} />Garder comme modèle</Bouton>
        </>
      )}
      {erreur && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreur}</span>}
    </Fenetre>
  );
}

// ---------- Les disponibilités et les souhaits de l'équipe, à consulter en bâtissant la semaine

function FenetreDispos({ onFermer }: { onFermer: () => void }) {
  const { base } = useEtablissement();
  const [etat] = useCharge(() => api<Disponibilite[]>("GET", `${base}/planning/disponibilites`), [base]);
  return (
    <Fenetre titre="Disponibilités de l’équipe" onFermer={onFermer} onValider={onFermer} actions={<Bouton classe="fd-btn--secondary" onClick={onFermer}>Fermer</Bouton>}>
      {etat.phase === "chargement" ? <Squelette quoi="des disponibilités" lignes={3} />
        : etat.phase === "erreur" ? <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{alaFrancaise(etat.erreur.message)}</span>
        : etat.donnees.length === 0 ? <p>Personne n’a encore indiqué d’indisponibilité ni de souhait. Chaque employé peut le faire depuis son planning.</p>
        : (
          <div>
            <p>Une indisponibilité déclenche une alerte si vous placez la personne ce jour-là. Un souhait est une simple indication.</p>
            {etat.donnees.map((d) => (
              <div className="fd-row eq-row" key={d.id}>
                <span className="fd-row-main">
                  <span className="fd-row-title">{d.nom}<span className={`fd-tag${d.sorte === "indisponible" ? " fd-tag--warning" : ""}`}>{d.sorte === "indisponible" ? "Indisponible" : "Souhait"}</span></span>
                  <span className="fd-row-sub">{ecrireDisponibilite(d)}{d.note ? `. ${d.note}` : ""}</span>
                </span>
              </div>
            ))}
          </div>
        )}
    </Fenetre>
  );
}

// ---------- Valider ou refuser un échange, avec un mot facultatif

function FenetreEchange({ echange, accepte, faire, onFermer }: { echange: Echange; accepte: boolean; faire: (reponse: string) => Promise<boolean>; onFermer: () => void }) {
  const [reponse, setReponse] = useState("");
  return (
    <FenetreAgir titre={accepte ? "Valider cet échange ?" : "Refuser cet échange ?"} bouton={accepte ? "Valider l’échange" : "Refuser l’échange"} onFermer={onFermer} faire={() => faire(reponse.trim())}>
      <p>{echange.de.nom} et {echange.vers.nom}. {alaFrancaise(phraseEchange(echange))}</p>
      <p>{accepte ? "Les créneaux changent de mains tout de suite, et les deux personnes sont prévenues." : "Le planning ne change pas. Les deux personnes sont prévenues."}</p>
      <Zone id="ec-reponse" libelle="Un mot pour eux (facultatif)" valeur={reponse} onChange={setReponse} rows={2} />
    </FenetreAgir>
  );
}

// ---------- Le coût de la semaine, comparé à la part visée du chiffre d'affaires. Montre des salaires : réservé à qui gère l'équipe.

function CoutSemaine({ lundi, version, partVisee }: { lundi: string; version: number; partVisee: number | null }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [chiffre, setChiffre] = useState<number | null>(null);
  const [prevu, setPrevu] = useState("");
  const [visee, setVisee] = useState(partVisee === null ? "" : String(partVisee).replace(".", ","));
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const [tour, setTour] = useState(0);
  const [etat] = useCharge(async () => {
    try { return await api<CoutPlanning>("GET", `${base}/planning/semaines/${lundi}/cout${chiffre ? `?chiffrePrevu=${chiffre}` : ""}`); }
    catch (e) { if (e instanceof ErreurApi && e.statut === 403) return null; throw e; }
  }, [base, lundi, chiffre, version, tour]);
  // on garde le dernier coût connu pendant qu'il se recalcule : le bloc ne clignote pas à chaque créneau
  const [cout, setCout] = useState<CoutPlanning | null | undefined>(undefined);
  useEffect(() => { if (etat.phase === "pret") setCout(etat.donnees); }, [etat]);
  useEffect(() => setCout(undefined), [lundi]);

  if (cout === null) return null;
  const comparer = async () => {
    setErreur(undefined);
    let c: number | null = null;
    if (prevu.trim()) { try { c = lireMontant(prevu); if (c <= 0) throw new Error(); } catch { setErreur("Écrivez le chiffre d’affaires prévu en chiffres, par exemple 12 000."); return; } }
    const v = visee.trim() ? Number(visee.trim().replace(",", ".")) : null;
    if (v !== null && !(v > 0 && v <= 100)) { setErreur("La part visée est un pourcentage, entre 1 et 100."); return; }
    setOccupe(true);
    try {
      if (v !== partVisee) { await api("PUT", `${base}/planning/reglages`, { partVisee: v }); dire(v === null ? "La part visée est retirée." : `La part visée est réglée à ${String(v).replace(".", ",")} %.`); }
      setChiffre(c); setTour((t) => t + 1);
    } catch (e) { setErreur(refusDe(e)); } finally { setOccupe(false); }
  };
  const pc = (n: number) => `${String(n).replace(".", ",")} %`;
  return (
    <section className="eq-titre-section" aria-labelledby="eq-cout">
      <h2 className="fd-section-title" id="eq-cout">Coût de la semaine</h2>
      {cout === undefined ? (etat.phase === "erreur" ? <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{alaFrancaise(etat.erreur.message)}</span> : <span className="fd-skeleton eq-cout-attente" role="status" aria-label="Calcul du coût" />) : (
        <div className="fd-card st-bloc eq-cout">
          <div className="eq-kpis">
            <span className="fd-kpi"><span>Coût prévu, au taux de chaque contrat</span><b>{ecrireMontant(cout.total)}</b></span>
            <span className="fd-kpi"><span>Heures planifiées</span><b>{ecrireDuree(cout.minutes)}</b></span>
            {cout.comparaison && <span className="fd-kpi"><span>Part du chiffre prévu</span><b>{pc(cout.comparaison.part)}</b></span>}
          </div>
          {cout.comparaison && cout.comparaison.partVisee !== null && (cout.comparaison.depasse
            ? <span className="fd-status fd-status--warning"><Ic i={TriangleAlert} />C’est plus que votre part visée de {pc(cout.comparaison.partVisee)}.</span>
            : <span className="fd-status fd-status--positive"><Ic i={Check} />C’est dans votre part visée de {pc(cout.comparaison.partVisee)}.</span>)}
          {cout.sansTaux.length > 0 && <span className="fd-caption">Le taux horaire de {enumerer(cout.sansTaux)} n’est pas renseigné : {cout.sansTaux.length > 1 ? "leurs heures ne sont pas comptées" : "ses heures ne sont pas comptées"} dans le coût. Complétez {cout.sansTaux.length > 1 ? "leurs fiches" : "sa fiche"} dans l’Équipe.</span>}
          <form className="eq-cout-form" onSubmit={(e) => { e.preventDefault(); void comparer(); }} noValidate>
            <Champ id="co-prevu" libelle="Chiffre d’affaires prévu cette semaine, en euros" valeur={prevu} onChange={setPrevu} inputMode="decimal" placeholder="12 000" autoComplete="off" />
            <Champ id="co-visee" libelle="Part visée pour le personnel, en %" valeur={visee} onChange={setVisee} inputMode="decimal" placeholder="30" autoComplete="off" />
            <Bouton classe="fd-btn--small" type="submit" occupe={occupe}>Comparer</Bouton>
          </form>
          {erreur && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreur}</span>}
        </div>
      )}
    </section>
  );
}
