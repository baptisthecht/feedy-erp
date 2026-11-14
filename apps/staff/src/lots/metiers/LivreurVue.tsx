/** La vue du livreur sur son téléphone : ses courses en cours, dans l'ordre, au doigt. Écran plein, sans menu. */
import { ecrireMontant } from "@feedy/core";
import { Bike, Check, MapPin, Navigation, Phone, RefreshCw, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Echec, heureDe, NBSP, Refus } from "./commun";
import type { CourseLivreur, MesCourses } from "./formes";

export function LivreurVue() {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<MesCourses>("GET", `${base}/livraison/mes-courses`), [base]);
  // les courses changent côté restaurant : on relit toutes les 30 secondes
  useEffect(() => { const t = setInterval(() => void recharger(), 30_000); return () => clearInterval(t); }, [recharger]);
  const [remise, setRemise] = useState<CourseLivreur | null>(null);
  const [echec, setEchec] = useState<CourseLivreur | null>(null);
  const dire = useDire();
  const [occupe, setOccupe] = useState<string | null>(null);

  const partir = async (c: CourseLivreur, tournee: boolean) => {
    setOccupe(c.id);
    try {
      await api("POST", tournee ? `${base}/livraison/tournees/${c.tourneeId}/partir` : `${base}/livraison/courses/${c.id}/partir`);
      await recharger(); dire(tournee ? "Vous partez avec toute la tournée." : `Vous partez avec la commande n° ${c.numero}.`);
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };

  return (
    <main className="fd-sheet st-plein-feuille">
      <Tete titre="Mes courses" sous={etat.phase === "pret" ? etat.donnees.livreur.nom : undefined}>
        <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => void recharger()}><Ic i={RefreshCw} />Actualiser</Bouton>
      </Tete>
      {etat.phase === "chargement" && <Attente quoi="de vos courses" lignes={2} />}
      {etat.phase === "erreur" && (etat.erreur.code === "pas-livreur"
        ? <Vide icone={Bike} pastel={3} titre="Vous n’êtes pas dans la liste des livreurs">{etat.erreur.message}</Vide>
        : <Echec erreur={etat.erreur} recharger={recharger} quoi="vos courses" app="livraison" />)}
      {etat.phase === "pret" && etat.donnees.courses.length === 0 && (
        <Vide icone={Bike} pastel={4} titre="Aucune course pour le moment">Quand le restaurant vous confie une commande, elle apparaît ici. Cette page se met à jour toute seule.</Vide>
      )}
      {etat.phase === "pret" && (
        <div className="mt-livreur" role="list" aria-label="Mes courses">
          {etat.donnees.courses.map((c) => {
            const enTournee = c.tourneeId && etat.donnees.courses.filter((x) => x.tourneeId === c.tourneeId && x.etape === "attribuee").length > 1;
            return (
              <article className="fd-card mt-course" role="listitem" key={c.id}>
                <div className="mt-course-tete">
                  <b>Commande n°{NBSP}{c.numero}{c.tourneeId ? ` · arrêt ${c.rang + 1}` : ""}</b>
                  <span className={`fd-tag ${c.etape === "partie" ? "fd-tag--tint" : ""}`.trim()}>{c.etape === "partie" ? "En route" : "À prendre"}</span>
                </div>
                <div className="mt-course-adresse"><Ic i={MapPin} /> {c.adresse ?? "Pas d’adresse"}</div>
                <span className="fd-caption">{c.client.nom ?? "Client"}{c.arriveeEstimee ? ` · arrivée vers ${heureDe(c.arriveeEstimee)}` : ""}</span>
                <div className="mt-course-liens">
                  {c.carte && <a className="fd-btn fd-btn--secondary" href={c.carte} target="_blank" rel="noreferrer"><Ic i={Navigation} />Itinéraire</a>}
                  {c.client.appel && <a className="fd-btn fd-btn--secondary" href={c.client.appel}><Ic i={Phone} />Appeler</a>}
                </div>
                {c.allergies && <div className="fd-banner fd-banner--warning" role="note"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Allergies</b><span>{c.allergies}</span></div></div>}
                <ul className="mt-course-lignes">
                  {c.lignes.map((l, i) => <li key={i}>{l.quantite}{NBSP}× {l.nom}{l.options.length ? ` (${l.options.join(", ")})` : ""}{l.note ? ` : ${l.note}` : ""}</li>)}
                </ul>
                {c.paye ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Déjà payée, rien à encaisser</span>
                  : <span className="fd-tag fd-tag--warning">À encaisser : {ecrireMontant(c.aEncaisser.total)}{c.aEncaisser.frais > 0 ? ` dont ${ecrireMontant(c.aEncaisser.frais)} de livraison` : ""}</span>}
                <div className="mt-course-gestes">
                  {c.etape === "attribuee" && (
                    <>
                      {!c.prete && <span className="fd-caption">La cuisine n’a pas fini cette commande. Vous pourrez partir dès qu’elle sera prête.</span>}
                      <Bouton occupe={occupe === c.id} disabled={!c.prete} onClick={() => void partir(c, false)}>Partir avec cette commande</Bouton>
                      {enTournee && <Bouton classe="fd-btn--secondary" occupe={occupe === c.id} disabled={!c.prete} onClick={() => void partir(c, true)}>Partir avec toute la tournée</Bouton>}
                    </>
                  )}
                  {c.etape === "partie" && <Bouton onClick={() => setRemise(c)}>Remettre la commande</Bouton>}
                  <Bouton classe="fd-btn--secondary" onClick={() => setEchec(c)}>Je n’ai pas pu livrer</Bouton>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <p className="st-bloc"><Link className="fd-btn fd-btn--secondary fd-btn--small" to="/">Retour à Feedy</Link></p>
      {remise && <Remise course={remise} onFermer={() => setRemise(null)} onFait={recharger} />}
      {echec && <Echoue course={echec} onFermer={() => setEchec(null)} onFait={recharger} />}
    </main>
  );
}

function Remise({ course, onFermer, onFait }: { course: CourseLivreur; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [moyen, setMoyen] = useState<"" | "especes" | "carte">("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const du = course.aEncaisser.total;
  const valider = async () => {
    if (du > 0 && !moyen) { setErreur(`Il reste ${ecrireMontant(du)} à encaisser. Choisissez espèces ou carte.`); return; }
    setOccupe(true);
    try {
      await api("POST", `${base}/livraison/courses/${course.id}/livrer`, { ...(code.trim() ? { code: code.trim() } : {}), ...(note.trim() ? { note: note.trim() } : {}), ...(du > 0 && moyen ? { moyen } : {}) });
      await onFait(); dire(`La commande n° ${course.numero} est remise.`); onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Remettre la commande n° ${course.numero}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Remettre</Bouton></>}>
      <Champ id="rem-code" libelle="Code donné par le client" valeur={code} onChange={(v) => { setCode(v); setErreur(undefined); }} inputMode="numeric" autoComplete="off" aide="Le client le lit sur sa page de suivi." />
      <Champ id="rem-note" libelle="Ou une note si le client est absent" valeur={note} onChange={(v) => { setNote(v); setErreur(undefined); }} placeholder="Remise à la voisine, au 2e étage" autoComplete="off" />
      {du > 0 && (
        <fieldset className="mt-fiche">
          <legend className="fd-label">À encaisser : {ecrireMontant(du)}</legend>
          <div className="mt-cases">
            <label className="mt-case"><input type="radio" name="rem-moyen" checked={moyen === "especes"} onChange={() => { setMoyen("especes"); setErreur(undefined); }} />Espèces</label>
            <label className="mt-case"><input type="radio" name="rem-moyen" checked={moyen === "carte"} onChange={() => { setMoyen("carte"); setErreur(undefined); }} />Carte bancaire</label>
          </div>
        </fieldset>
      )}
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

function Echoue({ course, onFermer, onFait }: { course: CourseLivreur; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true);
    try { await api("POST", `${base}/livraison/courses/${course.id}/echec`, { raison: raison.trim() }); await onFait(); dire("Le restaurant est prévenu. Il décidera de la suite."); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Commande n° ${course.numero} non livrée`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Signaler</Bouton></>}>
      <Champ id="ech-raison" libelle="Que s’est-il passé ?" valeur={raison} onChange={(v) => { setRaison(v); setErreur(undefined); }} placeholder="Client absent, adresse introuvable…" autoComplete="off" autoFocus />
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}
