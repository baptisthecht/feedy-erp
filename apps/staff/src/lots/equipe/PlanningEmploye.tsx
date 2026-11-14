/** Le Planning vu par un employé, sur son téléphone : sa semaine, celle de l'équipe, ses disponibilités, ses échanges.
    Le serveur ne renvoie que le planning publié, et que les demandes qui le concernent. */
import { ArrowLeftRight, CalendarDays, CalendarOff, Check, Plus, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Champ, Ic, useCharge } from "../../outils";
import { useEtablissement } from "../../session";
import { alaFrancaise, aujourdhui, Avatar, Choix, EchecLot, ecrireDuree, ecrireJour, FenetreAgir, JOURS, lundiDe, majuscule, NavSemaine, Onglets, Pilules, prenom, semaineDe, Squelette, useAgir, Zone } from "./commun";
import { ecrireDisponibilite, minutesDe, phraseCreneau, phraseEchange, plage } from "./PlanningOutils";
import type { CreneauPublie, Disponibilite, Echange, Fiche, SemainePubliee } from "./types";

type Onglet = "moi" | "equipe" | "dispos" | "echanges";
interface Donnees { semaine: SemainePubliee; dispos: Disponibilite[]; echanges: Echange[]; fiches: Fiche[] }

/** Où en est une demande, en mots, du point de vue de la personne qui regarde. */
function statutEchange(x: Echange, moi: string | undefined): { texte: string; classe: string } {
  const jeDemande = x.de.ficheId === moi;
  if (x.statut === "propose") return { texte: jeDemande ? `En attente de la réponse de ${prenom(x.vers.nom)}` : "En attente de votre réponse", classe: "fd-tag--warning" };
  if (x.statut === "accepte") return { texte: `Accepté par ${jeDemande ? prenom(x.vers.nom) : "vous"}, en attente du gérant`, classe: "fd-tag--warning" };
  if (x.statut === "valide") return { texte: "Validé", classe: "fd-tag--positive" };
  if (x.statut === "refuse") return { texte: "Refusé", classe: "fd-tag--alert" };
  return { texte: "Demande retirée", classe: "" };
}

export function PlanningEmploye() {
  const { base } = useEtablissement();
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()));
  const [onglet, setOnglet] = useState<Onglet>("moi");
  const [etat, recharger] = useCharge<Donnees>(async () => {
    const [semaine, dispos, echanges, fiches] = await Promise.all([
      api<SemainePubliee>("GET", `${base}/planning/semaines/${lundi}/publie`), api<Disponibilite[]>("GET", `${base}/planning/disponibilites`),
      api<Echange[]>("GET", `${base}/planning/echanges`), api<Fiche[]>("GET", `${base}/equipe`),
    ]);
    return { semaine, dispos, echanges, fiches };
  }, [base, lundi]);
  const agir = useAgir(recharger);
  const [fenetre, setFenetre] = useState<null | { sorte: "echange"; creneau: CreneauPublie } | { sorte: "dispo" }>(null);

  if (etat.phase === "erreur") return <><Tete titre="Planning" /><EchecLot erreur={etat.erreur} recharger={recharger} /></>;
  const d = etat.phase === "pret" ? etat.donnees : null;
  const moi = d?.fiches.find((f) => f.moi)?.id;
  const miens = d?.semaine.creneaux.filter((c) => c.aMoi) ?? [];
  const aRepondre = d?.echanges.filter((x) => x.aRepondre).length ?? 0;
  const jours = semaineDe(lundi), maintenant = Date.now();
  const enCours = (c: CreneauPublie) => d?.echanges.some((x) => x.creneau?.id === c.id && (x.statut === "propose" || x.statut === "accepte"));

  return (
    <>
      <Tete titre="Planning" sous={!d ? "Chargement du planning" : miens.length ? `${ecrireDuree(miens.reduce((s, c) => s + minutesDe(c), 0))} cette semaine, en ${miens.length} ${miens.length > 1 ? "créneaux" : "créneau"}` : "Votre planning publié"} />
      <Onglets nom="Planning" actif={onglet} onChange={setOnglet}
        onglets={[["moi", "Ma semaine"], ["equipe", "Équipe"], ["dispos", "Disponibilités"], ["echanges", aRepondre ? `Échanges (${aRepondre})` : "Échanges"]]} />
      {(onglet === "moi" || onglet === "equipe") && <NavSemaine lundi={lundi} onChange={setLundi} />}

      {!d ? <Squelette quoi="du planning" /> : onglet === "moi" ? (
        miens.length === 0 ? (
          d.semaine.creneaux.length === 0
            ? <Vide icone={CalendarDays} pastel={2} titre="Le planning de cette semaine n’est pas encore publié">Vous recevrez vos horaires par e-mail dès que le gérant l’aura publié. Vous les retrouverez aussi ici.</Vide>
            : <Vide icone={CalendarDays} pastel={2} titre="Vous n’avez aucun créneau cette semaine" actions={<button type="button" className="fd-btn fd-btn--inline fd-btn--secondary" onClick={() => setOnglet("equipe")}>Voir le planning de l’équipe</button>}>Le planning est publié, et vous n’y êtes pas cette semaine.</Vide>
        ) : (
          <div className="st-bloc">
            {jours.filter((j) => miens.some((c) => c.jour === j)).map((j) => {
              const duJour = miens.filter((c) => c.jour === j);
              return (
                <section key={j} aria-label={majuscule(ecrireJour(j))}>
                  <div className="fd-day"><span>{majuscule(ecrireJour(j))}{j === aujourdhui() ? ", aujourd’hui" : ""}</span><span>{ecrireDuree(duJour.reduce((s, c) => s + minutesDe(c), 0))}</span></div>
                  {duJour.map((c) => (
                    <div className="fd-row eq-row" key={c.id}>
                      <span className="fd-row-main">
                        <span className="fd-row-title">{plage(c)}</span>
                        <span className="fd-row-sub">{c.poste}{c.pauseMinutes ? `, ${ecrireDuree(c.pauseMinutes)} de pause` : ""}{c.note ? `. ${c.note}` : ""}</span>
                      </span>
                      {enCours(c) ? <span className="fd-tag fd-tag--warning"><Ic i={ArrowLeftRight} />Échange demandé</span>
                        : Date.parse(c.debut) > maintenant && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "echange", creneau: c })}><Ic i={ArrowLeftRight} />Proposer à un collègue</button>}
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        )
      ) : onglet === "equipe" ? (
        d.semaine.creneaux.length === 0
          ? <Vide icone={CalendarDays} pastel={2} titre="Le planning de cette semaine n’est pas encore publié">Dès que le gérant l’aura publié, vous verrez ici qui travaille, et quand.</Vide>
          : (
            <div className="st-bloc">
              {jours.filter((j) => d.semaine.creneaux.some((c) => c.jour === j)).map((j) => (
                <section key={j} aria-label={majuscule(ecrireJour(j))}>
                  <div className="fd-day"><span>{majuscule(ecrireJour(j))}{j === aujourdhui() ? ", aujourd’hui" : ""}</span></div>
                  {d.semaine.creneaux.filter((c) => c.jour === j).map((c) => (
                    <div className="fd-row" key={c.id}>
                      <Avatar nom={c.nom ?? "?"} />
                      <span className="fd-row-main">
                        <span className="fd-row-title">{c.nom}{c.aMoi && <span className="fd-tag fd-tag--tint">Vous</span>}</span>
                        <span className="fd-row-sub">{c.poste}</span>
                      </span>
                      <span className="fd-row-end">{plage(c)}</span>
                    </div>
                  ))}
                </section>
              ))}
            </div>
          )
      ) : onglet === "dispos" ? (
        d.dispos.length === 0 ? (
          <Vide icone={CalendarOff} pastel={5} titre="Aucune disponibilité indiquée"
            actions={<button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ sorte: "dispo" })}><Ic i={Plus} />Ajouter une disponibilité</button>}>
            Dites quand vous ne pouvez pas travailler, ou ce que vous souhaitez. Le gérant le voit quand il bâtit le planning.
          </Vide>
        ) : (
          <div className="st-bloc">
            <div className="st-line st-entre">
              <span className="fd-caption">Le gérant voit ces indications quand il bâtit le planning.</span>
              <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "dispo" })}><Ic i={Plus} />Ajouter</button>
            </div>
            {d.dispos.map((x) => (
              <div className="fd-row eq-row" key={x.id}>
                <span className="fd-row-main">
                  <span className="fd-row-title">{ecrireDisponibilite(x)}</span>
                  <span className="fd-row-sub">{x.note ?? ""}</span>
                  <span className="eq-tags"><span className={`fd-tag${x.sorte === "indisponible" ? " fd-tag--warning" : ""}`}>{x.sorte === "indisponible" ? "Indisponible" : "Souhait"}</span></span>
                </span>
                <button type="button" className="fd-btn fd-btn--small" aria-label={`Retirer : ${ecrireDisponibilite(x)}`}
                  onClick={() => void agir(async () => { await api("DELETE", `${base}/planning/disponibilites/${x.id}`); return "La disponibilité est retirée."; })}><Ic i={X} />Retirer</button>
              </div>
            ))}
          </div>
        )
      ) : (
        d.echanges.length === 0 ? (
          <Vide icone={ArrowLeftRight} pastel={4} titre="Aucun échange en cours"
            actions={<button type="button" className="fd-btn fd-btn--inline fd-btn--secondary" onClick={() => setOnglet("moi")}>Voir ma semaine</button>}>
            Pour proposer un créneau à un collègue, ouvrez « Ma semaine » et choisissez le créneau. Rien ne change avant son accord, puis celui du gérant.
          </Vide>
        ) : (
          <div className="st-bloc">
            {[...d.echanges].reverse().map((x) => {
              const s = statutEchange(x, moi), jeDemande = x.de.ficheId === moi;
              return (
                <div className="fd-row eq-row" key={x.id}>
                  <span className="fd-row-main">
                    <span className="fd-row-title">{jeDemande ? `Votre demande à ${x.vers.nom}` : `${x.de.nom} vous propose son créneau`}</span>
                    <span className="fd-row-sub">{alaFrancaise(phraseEchange(x))}{x.message ? ` « ${x.message} »` : ""}{x.reponse ? ` Réponse du gérant : « ${x.reponse} »` : ""}</span>
                    <span className="eq-tags"><span className={`fd-tag ${s.classe}`.trim()}>{s.texte}</span></span>
                  </span>
                  <span className="eq-row-actions">
                    {x.aRepondre && <>
                      <button type="button" className="fd-btn fd-btn--small" onClick={() => void agir(async () => { await api("PUT", `${base}/planning/echanges/${x.id}/reponse`, { accepte: false }); return `Vous avez refusé. ${prenom(x.de.nom)} est prévenu, et le planning ne change pas.`; })}>Refuser</button>
                      <button type="button" className="fd-btn fd-btn--small" onClick={() => void agir(async () => { await api("PUT", `${base}/planning/echanges/${x.id}/reponse`, { accepte: true }); return "Vous avez accepté. Il reste au gérant à valider : d’ici là, le planning ne change pas."; })}><Ic i={Check} />Accepter</button>
                    </>}
                    {jeDemande && (x.statut === "propose" || x.statut === "accepte") && (
                      <button type="button" className="fd-btn fd-btn--small" onClick={() => void agir(async () => { await api("PUT", `${base}/planning/echanges/${x.id}/reponse`, { accepte: false }); return "Votre demande est retirée."; })}><Ic i={X} />Retirer ma demande</button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        )
      )}

      {fenetre?.sorte === "echange" && d && (
        <FenetreProposer creneau={fenetre.creneau} collegues={d.fiches.filter((f) => !f.moi && !f.parti)} semaine={d.semaine.creneaux} onFermer={() => setFenetre(null)}
          faire={(p) => agir(async () => {
            await api("POST", `${base}/planning/echanges`, { creneauId: fenetre.creneau.id, versFicheId: p.versFicheId, creneauRetourId: p.creneauRetourId || null, ...(p.message && { message: p.message }) });
            setOnglet("echanges");
            return "Votre demande est envoyée. Le planning ne change pas avant l’accord de votre collègue, puis celui du gérant.";
          })} />
      )}
      {fenetre?.sorte === "dispo" && (
        <FenetreDispo onFermer={() => setFenetre(null)}
          faire={(corps) => agir(async () => { await api("POST", `${base}/planning/disponibilites`, corps); return "C’est noté. Le gérant le verra en bâtissant le planning."; })} />
      )}
    </>
  );
}

// ---------- Proposer un créneau à un collègue : un remplacement, ou un échange contre un des siens

function FenetreProposer({ creneau, collegues, semaine, faire, onFermer }: { creneau: CreneauPublie; collegues: Fiche[]; semaine: CreneauPublie[]; faire: (p: { versFicheId: string; creneauRetourId: string; message: string }) => Promise<boolean>; onFermer: () => void }) {
  const [vers, setVers] = useState(collegues[0]?.id ?? "");
  const [retour, setRetour] = useState("");
  const [message, setMessage] = useState("");
  const maintenant = Date.now();
  const siens = semaine.filter((c) => c.ficheId === vers && Date.parse(c.debut) > maintenant);
  if (collegues.length === 0) return (
    <FenetreAgir titre="Proposer ce créneau" bouton="Fermer" onFermer={onFermer} faire={async () => undefined}>
      <p>Vous n’avez pas encore de collègue à qui le proposer. Parlez-en au gérant.</p>
    </FenetreAgir>
  );
  return (
    <FenetreAgir titre="Proposer ce créneau à un collègue" bouton="Envoyer la demande" onFermer={onFermer} faire={() => faire({ versFicheId: vers, creneauRetourId: retour, message: message.trim() })}>
      <p>Votre créneau : {phraseCreneau(creneau)}.</p>
      <Choix id="pe-vers" libelle="À qui le proposer" valeur={vers} onChange={(v) => { setVers(v); setRetour(""); }} options={collegues.map((f): [string, string] => [f.id, f.nom])} />
      <Choix id="pe-retour" libelle="En échange d’un de ses créneaux (facultatif)" valeur={retour} onChange={setRetour}
        options={[["", "Rien en échange : un simple remplacement"], ...siens.map((c): [string, string] => [c.id, majuscule(phraseCreneau(c))])]}
        aide={siens.length ? undefined : "Ce collègue n’a pas de créneau à venir dans la semaine affichée."} />
      <Zone id="pe-message" libelle="Un mot pour lui (facultatif)" valeur={message} onChange={setMessage} rows={2} />
      <p>Rien ne change dans le planning avant l’accord de votre collègue, puis la validation du gérant.</p>
    </FenetreAgir>
  );
}

// ---------- Dire quand on n'est pas disponible, ou ce qu'on souhaite

function FenetreDispo({ faire, onFermer }: { faire: (corps: Record<string, unknown>) => Promise<boolean>; onFermer: () => void }) {
  const [sorte, setSorte] = useState<"indisponible" | "souhait">("indisponible");
  const [rythme, setRythme] = useState<"semaine" | "date">("semaine");
  const [jour, setJour] = useState("1");
  const [date, setDate] = useState(aujourdhui());
  const [de, setDe] = useState("");
  const [a, setA] = useState("");
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <FenetreAgir titre="Ajouter une disponibilité" bouton="Enregistrer" onFermer={onFermer}
      faire={async () => {
        if (rythme === "date" && !date) { setErreur("Choisissez une date."); return false; }
        if (de && a && de >= a) { setErreur("L’heure de fin doit venir après l’heure de début."); return false; }
        return faire({ sorte, ...(rythme === "semaine" ? { jour: Number(jour) } : { date }), de: de || null, a: a || null, note: note.trim() || null });
      }}>
      <Pilules nom="Ce que vous indiquez" valeur={sorte} onChange={setSorte} options={[["indisponible", "Je ne suis pas disponible"], ["souhait", "Je souhaite travailler"]]} />
      <Pilules nom="Quand" valeur={rythme} onChange={(r) => { setRythme(r); setErreur(null); }} options={[["semaine", "Chaque semaine"], ["date", "Un jour précis"]]} />
      {rythme === "semaine"
        ? <Choix id="di-jour" libelle="Jour de la semaine" valeur={jour} onChange={setJour} options={JOURS.map((j, n): [string, string] => [String(n + 1), majuscule(j)])} />
        : <Champ id="di-date" libelle="Date" type="date" valeur={date} onChange={(v) => { setDate(v); setErreur(null); }} />}
      <div className="eq-duo">
        <Champ id="di-de" libelle="De (facultatif)" type="time" valeur={de} onChange={(v) => { setDe(v); setErreur(null); }} />
        <Champ id="di-a" libelle="À (facultatif)" type="time" valeur={a} onChange={(v) => { setA(v); setErreur(null); }} />
      </div>
      <small className="fd-caption">Sans heures, c’est toute la journée.</small>
      <Champ id="di-note" libelle="Précision (facultatif)" valeur={note} onChange={setNote} placeholder="Cours du soir" />
      {erreur && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreur}</span>}
    </FenetreAgir>
  );
}
