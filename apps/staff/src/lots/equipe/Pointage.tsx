/** Le Pointage (A28). Pour chacun : pointer pour soi, ses heures, demander une correction.
    Pour qui valide les heures : qui est présent, les feuilles d'heures, les écarts, les corrections, la validation, le mois. */
import { Check, CircleCheck, Clock, Coffee, Hourglass, Pencil, Plus, Settings, Tablet, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, ErreurApi } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { alaFrancaise, aujourdhui, EchecLot, ecrireDuree, ecrireJour, heureDe, lundiDe, majuscule, NavSemaine, Onglets, refusDe, Squelette, useAgir } from "./commun";
import { FenetreReglages, Feuilles, Mois, Presents } from "./PointageGestion";
import { ACTIONS, detailPointage, EtatDemande, FenetreHeures, heuresDemandees, plage } from "./PointageHeures";
import type { ActionPointage, Correction, Feuilles as FeuillesVues, FicheComplete, PointageVu, Present, ReglagesPointage, ReponsePointage } from "./types";
import "./pointage.css";

type Onglet = "pointer" | "heures" | "presents" | "feuilles" | "mois";
export function Pointage() {
  const { base, peut } = useEtablissement();
  const valide = peut("pointage.valider");
  // Les réglages se lisent par tous : ils disent si l'app est activée, et si l'on peut pointer sur son téléphone.
  const [etat, recharger] = useCharge(() => api<ReglagesPointage>("GET", `${base}/pointage/reglages`), [base]);
  const [onglet, setOnglet] = useState<Onglet>(valide ? "presents" : "pointer");
  const [reglages, setReglages] = useState(false);

  if (etat.phase === "erreur") return <><Tete titre="Pointage" /><EchecLot erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre="Pointage" sous="Chargement du pointage" /><Squelette quoi="du pointage" /></>;
  const r = etat.donnees;
  const onglets: [Onglet, string][] = valide
    ? [["presents", "Présents"], ["feuilles", "Feuilles d’heures"], ["mois", "Mois"], ["pointer", "Pointer"], ["heures", "Mes heures"]]
    : [["pointer", "Pointer"], ["heures", "Mes heures"]];
  return (
    <>
      <Tete titre="Pointage" sous={majuscule(ecrireJour(aujourdhui()))}>
        <Link className="fd-btn fd-btn--small" to="/pointage/tablette"><Ic i={Tablet} />Écran de la tablette</Link>
        {valide && <button type="button" className="fd-btn fd-btn--small" onClick={() => setReglages(true)}><Ic i={Settings} />Réglages</button>}
      </Tete>
      <Onglets nom="Pointage" onglets={onglets} actif={onglet} onChange={setOnglet} />
      {onglet === "pointer" && <Pointer reglages={r} />}
      {onglet === "heures" && <MesHeures />}
      {onglet === "presents" && valide && <Presents />}
      {onglet === "feuilles" && valide && <Feuilles />}
      {onglet === "mois" && valide && <Mois />}
      {r.enregistrement.detail && valide && <p className="fd-caption eq-pt-mention">{alaFrancaise(r.enregistrement.detail)} {alaFrancaise(r.avertissement)}</p>}
      {reglages && <FenetreReglages reglages={r} onFermer={() => setReglages(false)} apres={recharger} />}
    </>
  );
}

// ---------- Pointer pour soi, sur son téléphone

/** La position du téléphone. Rien si la personne la refuse ou si le téléphone ne la donne pas : le serveur dira alors quoi faire. */
const position = (): Promise<{ lat: number; lon: number } | undefined> => new Promise((resoudre) => {
  if (!("geolocation" in navigator)) { resoudre(undefined); return; }
  navigator.geolocation.getCurrentPosition((p) => resoudre({ lat: p.coords.latitude, lon: p.coords.longitude }), () => resoudre(undefined), { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 });
});

function Pointer({ reglages }: { reglages: ReglagesPointage }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [moi, presents] = await Promise.all([api<FicheComplete>("GET", `${base}/equipe/moi`), api<Present[]>("GET", `${base}/pointage/presents`)]);
    return { moi, mien: presents.find((p) => p.ficheId === moi.id) ?? null };
  }, [base]);
  const [occupe, setOccupe] = useState<ActionPointage | null>(null);
  const [retour, setRetour] = useState<{ ok: boolean; message: string; code?: string } | null>(null);

  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  if (etat.phase === "chargement") return <Squelette quoi="de votre pointage" lignes={2} />;
  const { mien } = etat.donnees;

  const pointer = async (action: ActionPointage) => {
    setOccupe(action); setRetour(null);
    try {
      // On ne demande la position que si le restaurant autorise le téléphone : sinon le serveur refuse de toute façon, et le dit.
      const ou = reglages.telephone ? await position() : undefined;
      const r = await api<ReponsePointage>("POST", `${base}/pointage/moi`, { action, ...(ou && { position: ou }) });
      await recharger();
      setRetour({ ok: true, message: alaFrancaise(r.message) });
      dire(alaFrancaise(r.message));
    } catch (e) { setRetour({ ok: false, message: refusDe(e), code: e instanceof ErreurApi ? e.code : undefined }); }
    finally { setOccupe(null); }
  };
  const possibles: ActionPointage[] = !mien ? ["arrivee"] : mien.etat === "en-pause" ? ["reprise", "depart"] : ["pause", "depart"];
  const versTablette = retour && !retour.ok && (retour.code === "telephone-interdit" || retour.code === "pas-sur-place" || retour.code === "position-manquante");

  return (
    <div className="st-col st-bloc st-etroit">
      <div className="fd-card eq-pt-moi">
        <span className="fd-badge" data-pastel={mien ? (mien.etat === "en-pause" ? 3 : 1) : 5} aria-hidden="true"><Ic i={mien ? (mien.etat === "en-pause" ? Coffee : CircleCheck) : Clock} /></span>
        <div className="eq-pt-moi-texte">
          <b className="fd-card-title">{!mien ? "Vous n’avez pas pointé" : mien.etat === "en-pause" ? "Vous êtes en pause" : "Vous êtes pointé présent"}</b>
          <span className="fd-caption">{mien ? `Arrivée à ${heureDe(mien.arrivee)}.` : "Pointez votre arrivée en prenant votre poste."}</span>
        </div>
      </div>
      {!reglages.telephone && !retour && (
        <div className="fd-banner">
          <Ic i={Tablet} />
          <div className="fd-banner-main"><b>Ici, on pointe sur la tablette du restaurant</b><span>Le pointage sur téléphone n’est pas autorisé dans cet établissement. Saisissez votre code personnel sur la tablette.</span></div>
        </div>
      )}
      {retour && (
        <div className={`fd-banner ${retour.ok ? "fd-banner--positive" : "fd-banner--warning"}`} role={retour.ok ? "status" : "alert"}>
          <Ic i={retour.ok ? CircleCheck : TriangleAlert} />
          <div className="fd-banner-main"><b>{retour.ok ? "C’est noté" : "Le pointage n’a pas été pris"}</b><span>{retour.message}</span></div>
        </div>
      )}
      <div className="eq-pt-actions" role="group" aria-label="Pointer pour moi">
        {possibles.map((action, n) => (
          <Bouton key={action} classe={n === 0 ? "" : "fd-btn--secondary"} occupe={occupe === action} disabled={occupe !== null && occupe !== action} onClick={() => void pointer(action)}>
            {occupe !== action && <Ic i={ACTIONS[action].icone} />}Pointer {action === "arrivee" ? "mon arrivée" : action === "depart" ? "mon départ" : action === "pause" ? "ma pause" : "ma reprise"}
          </Bouton>
        ))}
      </div>
      {reglages.telephone && <p className="fd-caption st-note">Votre téléphone vous demandera votre position : on ne pointe que sur place. Elle n’est pas gardée.</p>}
      <p className="st-note">
        <Link className="st-lien" to="/pointage/tablette">{versTablette ? "Pointer sur la tablette, avec mon code" : "Ouvrir l’écran de pointage de la tablette"}</Link>
      </p>
    </div>
  );
}

// ---------- Mes heures : ma feuille de la semaine, mes demandes de correction

function MesHeures() {
  const { base } = useEtablissement();
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()));
  const [etat, recharger] = useCharge(async () => {
    const moi = await api<FicheComplete>("GET", `${base}/equipe/moi`);
    const [feuilles, corrections] = await Promise.all([api<FeuillesVues>("GET", `${base}/pointage/semaines/${lundi}?ficheId=${moi.id}`), api<Correction[]>("GET", `${base}/pointage/corrections`)]);
    return { feuille: feuilles.feuilles.find((f) => f.ficheId === moi.id) ?? null, demandes: corrections.filter((c) => c.ficheId === moi.id).reverse() };
  }, [base, lundi]);
  const agir = useAgir(recharger);
  const [fenetre, setFenetre] = useState<null | { pointage?: PointageVu }>(null);

  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  const feuille = etat.phase === "pret" ? etat.donnees.feuille : null, demandes = etat.phase === "pret" ? etat.donnees.demandes : [];
  const pointages = feuille?.pointages ?? [];
  const jours = [...new Set(pointages.map((p) => p.jour))];

  return (
    <div className="st-col st-etroit">
      <div className="st-line st-entre">
        <NavSemaine lundi={lundi} onChange={setLundi} />
        <button type="button" className="fd-btn fd-btn--small eq-semaine" onClick={() => setFenetre({})}><Ic i={Plus} />Signaler un oubli</button>
      </div>
      {etat.phase === "chargement" ? <Squelette quoi="de vos heures" lignes={3} /> : pointages.length === 0 ? (
        <Vide icone={Clock} pastel={3} titre="Aucune heure pointée cette semaine"
          actions={<button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({})}><Ic i={Plus} />Signaler un oubli</button>}>
          Vos heures apparaissent ici dès que vous pointez. Si vous avez travaillé sans pointer, signalez-le : votre responsable validera.
        </Vide>
      ) : feuille && (
        <>
          <div className="eq-kpis">
            <div className="fd-kpi"><span>Heures comptées</span><b>{ecrireDuree(feuille.minutes)}</b></div>
            {feuille.minutesPrevues > 0 && <div className="fd-kpi"><span>Prévues au planning</span><b>{ecrireDuree(feuille.minutesPrevues)}</b></div>}
            {feuille.supplementaires > 0 && <div className="fd-kpi"><span>Heures supplémentaires</span><b>{ecrireDuree(feuille.supplementaires)}</b></div>}
          </div>
          <div className="st-line">
            {feuille.valide ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Semaine validée</span> : <span className="fd-tag"><Ic i={Hourglass} />Pas encore validée</span>}
            {feuille.enCours && <span className="fd-tag fd-tag--tint"><Ic i={Clock} />Un pointage en cours</span>}
          </div>
          <div>
            {jours.map((jour) => (
              <div key={jour}>
                <div className="fd-day"><span>{majuscule(ecrireJour(jour))}</span><span>{ecrireDuree(pointages.filter((p) => p.jour === jour && !p.enCours).reduce((s, p) => s + p.minutesComptees, 0))}</span></div>
                {pointages.filter((p) => p.jour === jour).map((p) => (
                  <div className="fd-row eq-row" key={p.id}>
                    <span className="fd-row-main">
                      <span className="fd-row-title">{plage(p)}{p.enCours && <span className="fd-tag fd-tag--tint">En cours</span>}</span>
                      <span className="fd-row-sub">{majuscule(detailPointage(p))}</span>
                    </span>
                    {!p.enCours && <span className="fd-row-end">{ecrireDuree(p.minutesComptees)}</span>}
                    {!p.valide && <button type="button" className="fd-btn fd-btn--small" aria-label={`Demander une correction pour ${ecrireJour(p.jour)}, ${plage(p)}`} onClick={() => setFenetre({ pointage: p })}><Ic i={Pencil} />Corriger</button>}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </>
      )}

      {demandes.length > 0 && (
        <section className="eq-titre-section">
          <h2 className="fd-section-title">Mes demandes de correction</h2>
          {demandes.map((c) => (
            <div className="fd-row eq-row" key={c.id}>
              <span className="fd-row-main">
                <span className="fd-row-title">{majuscule(heuresDemandees(c))}</span>
                <span className="fd-row-sub">« {c.motif} »{c.reponse ? ` Réponse : « ${c.reponse} »` : ""}</span>
              </span>
              <EtatDemande statut={c.statut} />
            </div>
          ))}
        </section>
      )}

      {fenetre && (
        <FenetreHeures titre={fenetre.pointage ? "Demander une correction" : "Signaler un oubli"} bouton="Envoyer la demande" pointage={fenetre.pointage} departOblige
          aideMotif="Par exemple : « J’ai oublié de pointer en partant. »" onFermer={() => setFenetre(null)}
          envoyer={async (h) => {
            await api("POST", `${base}/pointage/corrections`, { pointageId: fenetre.pointage?.id ?? null, arrivee: h.arrivee, depart: h.depart, ...(h.pauseMinutes !== null && { pauseMinutes: h.pauseMinutes }), motif: h.motif });
            await agir(async () => "Votre demande est envoyée. Vos heures changeront quand votre responsable l’aura acceptée.");
          }}>
          <p>Indiquez les heures que vous avez réellement faites. Rien ne change avant la réponse de votre responsable.</p>
        </FenetreHeures>
      )}
    </div>
  );
}
