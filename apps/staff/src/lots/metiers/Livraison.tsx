/** Livraison (A07), côté gérant : les livraisons à faire, les tournées, les livreurs et les réglages. */
import { ecrireMontant } from "@feedy/core";
import { Bike, Check, MapPin, Route as RouteIcon, TriangleAlert, Truck, UserPlus } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Echec, heureDe, NBSP, Onglets, PasDroit, pluriel, Refus } from "./commun";
import type { ALivrer, FicheVue, LivreurVu, ReglagesLivraison, TourneeVue } from "./formes";

const ONGLETS = [["livrer", "À livrer"], ["tournees", "Tournées"], ["livreurs", "Livreurs"], ["reglages", "Réglages"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Livraison() {
  const { peut } = useEtablissement();
  const [onglet, setOnglet] = useState<Onglet>("livrer");
  return (
    <>
      <Tete titre="Livraison" sous="Vos livreurs, vos tournées et les commandes à porter" />
      <Onglets liste={ONGLETS} valeur={onglet} onChange={setOnglet} nom="Livraison" />
      {onglet === "livrer" && <ALivrerEcran gere={peut("livraison.gerer")} />}
      {onglet === "tournees" && <Tournees gere={peut("livraison.gerer")} />}
      {onglet === "livreurs" && <Livreurs gere={peut("livraison.gerer")} />}
      {onglet === "reglages" && <Reglages gere={peut("livraison.gerer")} />}
    </>
  );
}

const etapeMot: Record<string, string> = { attribuee: "Confiée", partie: "En route" };

// ---------- À livrer

function ALivrerEcran({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ALivrer[]>("GET", `${base}/livraison/a-livrer`), [base]);
  const [confier, setConfier] = useState<ALivrer | null>(null);
  const [tournee, setTournee] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les livraisons" app="livraison" />;
  if (etat.phase === "chargement") return <Attente quoi="des livraisons" />;
  const liste = etat.donnees;
  const sansCourse = liste.filter((l) => !l.course);

  const partir = async (l: ALivrer) => {
    setOccupe(l.commandeId);
    try { await api("POST", `${base}/livraison/courses/${l.course!.id}/partir`); await recharger(); dire(`La commande n° ${l.numero} est partie.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  if (liste.length === 0) return (
    <Vide icone={Truck} pastel={4} titre="Aucune livraison à faire">
      Les commandes en livraison arrivent ici dès qu’elles sont payées en ligne, ou prises par vous. Vous pourrez alors les confier à un livreur présent au planning.
    </Vide>
  );
  return (
    <>
      {gere && sansCourse.length > 1 && <div className="mt-actions st-bloc"><Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setTournee(true)}><Ic i={RouteIcon} />Composer une tournée</Bouton></div>}
      <div role="list" aria-label="Livraisons à faire" className="st-bloc">
        {liste.map((l) => (
          <div className="fd-row mt-row" role="listitem" key={l.commandeId}>
            <span className="fd-row-main">
              <span className="fd-row-title st-titre-souple">Commande n°{NBSP}{l.numero}{l.client.nom ? ` · ${l.client.nom}` : ""}</span>
              <span className="fd-caption"><Ic i={MapPin} /> {l.adresse ?? "Pas d’adresse"}{l.prevueLe ? ` · pour ${heureDe(l.prevueLe)}` : ""}</span>
              <span className="st-line st-line--serre">
                {l.prete ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Prête</span> : <span className="fd-tag fd-tag--warning">En préparation</span>}
                {l.course ? <span className="fd-tag">{etapeMot[l.course.etape] ?? l.course.etape} · {l.course.livreur}{l.course.arriveeEstimee ? ` · arrivée vers ${heureDe(l.course.arriveeEstimee)}` : ""}</span> : <span className="fd-tag fd-tag--tint">Pas de livreur</span>}
                {l.aEncaisser.total > 0 && <span className="fd-tag">À encaisser : {ecrireMontant(l.aEncaisser.total)}</span>}
              </span>
              {l.dernierEchec && !l.course && <span className="fd-caption"><Ic i={TriangleAlert} /> La dernière tentative a échoué : {l.dernierEchec}</span>}
            </span>
            {gere && (
              <span className="fd-row-end mt-ligne-fin">
                {!l.course && <Bouton classe="fd-btn--small" onClick={() => setConfier(l)}><Ic i={UserPlus} />Confier</Bouton>}
                {l.course?.etape === "attribuee" && <Bouton classe="fd-btn--small fd-btn--secondary" occupe={occupe === l.commandeId} onClick={() => void partir(l)}>Faire partir</Bouton>}
              </span>
            )}
          </div>
        ))}
      </div>
      {!gere && <PasDroit>Votre rôle permet de voir les livraisons, pas de les confier.</PasDroit>}
      {confier && <Confier commande={confier} onFermer={() => setConfier(null)} onFait={recharger} />}
      {tournee && <ComposerTournee commandes={sansCourse} onFermer={() => setTournee(false)} onFait={recharger} />}
    </>
  );
}

function useLivreurs() {
  const { base } = useEtablissement();
  return useCharge(() => api<LivreurVu[]>("GET", `${base}/livraison/livreurs`), [base]);
}

function Confier({ commande, onFermer, onFait }: { commande: ALivrer; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [livreurs] = useLivreurs();
  const [tournees] = useCharge(() => api<TourneeVue[]>("GET", `${base}/livraison/tournees`), [base]);
  const [livreurId, setLivreurId] = useState("");
  const [tourneeId, setTourneeId] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const actifs = livreurs.phase === "pret" ? livreurs.donnees.filter((l) => l.actif) : [];
  const enPreparation = tournees.phase === "pret" ? tournees.donnees.filter((t) => t.etat === "preparation" && actifs.find((l) => l.id === livreurId)?.nom === t.livreur) : [];
  const valider = async () => {
    if (!livreurId) { setErreur("Choisissez le livreur à qui confier cette commande."); return; }
    setOccupe(true);
    try {
      await api("POST", `${base}/livraison/commandes/${commande.commandeId}/attribuer`, { livreurId, ...(tourneeId ? { tourneeId } : {}) });
      await onFait(); dire(`La commande n° ${commande.numero} est confiée.`); onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Confier la commande n° ${commande.numero}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Confier</Bouton></>}>
      {livreurs.phase === "chargement" && <p className="fd-caption" role="status">Chargement des livreurs</p>}
      {livreurs.phase === "erreur" && <Refus>{livreurs.erreur.message}</Refus>}
      {livreurs.phase === "pret" && actifs.length === 0 && <p className="fd-caption">Vous n’avez pas encore de livreur. Ajoutez-en un dans l’onglet Livreurs.</p>}
      {actifs.length > 0 && (
        <div className="fd-form">
          <div className="fd-field is-wide">
            <label htmlFor="liv-livreur">Livreur</label>
            <select className="fd-input" id="liv-livreur" value={livreurId} onChange={(e) => { setLivreurId(e.target.value); setTourneeId(""); setErreur(undefined); }}>
              <option value="">Choisir un livreur</option>
              {actifs.map((l) => <option key={l.id} value={l.id}>{l.nom} · {l.presentMaintenant ? "présent au planning" : "absent du planning"}</option>)}
            </select>
          </div>
          {enPreparation.length > 0 && (
            <div className="fd-field is-wide">
              <label htmlFor="liv-tournee">Tournée</label>
              <select className="fd-input" id="liv-tournee" value={tourneeId} onChange={(e) => setTourneeId(e.target.value)}>
                <option value="">Seule, hors tournée</option>
                {enPreparation.map((t) => <option key={t.id} value={t.id}>Tournée de {pluriel(t.courses.length, "commande", "commandes")}</option>)}
              </select>
            </div>
          )}
        </div>
      )}
      <small className="fd-caption">Un livreur n’est choisi que s’il est au planning, créneau publié.</small>
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

function ComposerTournee({ commandes, onFermer, onFait }: { commandes: ALivrer[]; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [livreurs] = useLivreurs();
  const [reglages] = useCharge(() => api<ReglagesLivraison>("GET", `${base}/livraison/reglages`), [base]);
  const [ordre, setOrdre] = useState<string[]>([]);
  const [livreurId, setLivreurId] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const actifs = livreurs.phase === "pret" ? livreurs.donnees.filter((l) => l.actif) : [];
  const bascule = (id: string) => { setOrdre((o) => o.includes(id) ? o.filter((x) => x !== id) : [...o, id]); setErreur(undefined); };
  const valider = async () => {
    if (!livreurId) { setErreur("Choisissez le livreur de la tournée."); return; }
    if (ordre.length === 0) { setErreur("Cochez au moins une commande. Elles seront livrées dans l’ordre où vous les cochez."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/livraison/tournees`, { livreurId, commandeIds: ordre }); await onFait(); dire("La tournée est composée."); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Composer une tournée" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Composer la tournée</Bouton></>}>
      <div className="fd-field">
        <label htmlFor="tour-livreur">Livreur</label>
        <select className="fd-input" id="tour-livreur" value={livreurId} onChange={(e) => { setLivreurId(e.target.value); setErreur(undefined); }}>
          <option value="">Choisir un livreur</option>
          {actifs.map((l) => <option key={l.id} value={l.id}>{l.nom} · {l.presentMaintenant ? "présent" : "absent du planning"}</option>)}
        </select>
      </div>
      <fieldset className="mt-fiche">
        <legend className="fd-label">Commandes, dans l’ordre de livraison{reglages.phase === "pret" ? ` (${reglages.donnees.parTournee} au plus)` : ""}</legend>
        <div className="mt-cases">
          {commandes.map((c) => (
            <label className="mt-case" key={c.commandeId}>
              <input type="checkbox" checked={ordre.includes(c.commandeId)} onChange={() => bascule(c.commandeId)} />
              {ordre.includes(c.commandeId) ? `${ordre.indexOf(c.commandeId) + 1}. ` : ""}n°{NBSP}{c.numero}{c.adresse ? ` · ${c.adresse}` : ""}
            </label>
          ))}
        </div>
      </fieldset>
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

// ---------- Tournées

function Tournees({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<TourneeVue[]>("GET", `${base}/livraison/tournees`), [base]);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les tournées" app="livraison" />;
  if (etat.phase === "chargement") return <Attente quoi="des tournées" lignes={3} />;
  if (etat.donnees.length === 0) return (
    <Vide icone={RouteIcon} pastel={5} titre="Aucune tournée en cours">Une tournée regroupe plusieurs commandes pour un même livreur. Composez-la depuis l’onglet À livrer.</Vide>
  );
  const partir = async (t: TourneeVue) => {
    setOccupe(t.id);
    try { await api("POST", `${base}/livraison/tournees/${t.id}/partir`); await recharger(); dire(`La tournée de ${t.livreur} est partie.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <div role="list" aria-label="Tournées" className="st-bloc">
      {etat.donnees.map((t) => (
        <div className="fd-row mt-row" role="listitem" key={t.id}>
          <span className="fd-row-main">
            <span className="fd-row-title st-titre-souple">Tournée de {t.livreur}</span>
            <span className="fd-caption">{t.etat === "preparation" ? "En préparation" : "En route"} · {t.courses.map((c) => `n°${NBSP}${c.numero}`).join(", ")}</span>
          </span>
          {gere && t.etat === "preparation" && <span className="fd-row-end"><Bouton classe="fd-btn--small" occupe={occupe === t.id} onClick={() => void partir(t)}>Faire partir la tournée</Bouton></span>}
        </div>
      ))}
    </div>
  );
}

// ---------- Livreurs

function Livreurs({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useLivreurs();
  const [ajout, setAjout] = useState(false);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les livreurs" app="livraison" />;
  if (etat.phase === "chargement") return <Attente quoi="des livreurs" lignes={3} />;
  const actifs = etat.donnees.filter((l) => l.actif);
  const retirer = async (l: LivreurVu) => {
    setOccupe(l.id);
    try { await api("DELETE", `${base}/livraison/livreurs/${l.id}`); await recharger(); dire(`${l.nom} n’est plus livreur.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <>
      {gere && <div className="mt-actions st-bloc"><Bouton classe="fd-btn--small" onClick={() => setAjout(true)}><Ic i={UserPlus} />Ajouter un livreur</Bouton></div>}
      {actifs.length === 0 ? (
        <Vide icone={Bike} pastel={3} titre="Aucun livreur">Un livreur est un membre de votre équipe. Ajoutez-le ici, puis publiez son créneau dans le planning : on ne confie une commande qu’à un livreur présent.</Vide>
      ) : (
        <div role="list" aria-label="Livreurs" className="st-bloc">
          {actifs.map((l) => (
            <div className="fd-row mt-row" role="listitem" key={l.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{l.nom}</span>
                <span className="fd-caption">{[l.vehicule, l.telephone, l.coursesEnCours ? pluriel(l.coursesEnCours, "course en cours", "courses en cours") : null].filter(Boolean).join(" · ") || "Pas de véhicule indiqué"}</span>
              </span>
              <span className="fd-row-end mt-ligne-fin">
                {l.presentMaintenant ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Présent au planning</span> : <span className="fd-tag">Absent du planning</span>}
                {gere && <Bouton classe="fd-btn--secondary fd-btn--small" occupe={occupe === l.id} onClick={() => void retirer(l)}>Retirer</Bouton>}
              </span>
            </div>
          ))}
        </div>
      )}
      {!gere && <PasDroit>Votre rôle permet de voir les livreurs, pas d’en ajouter.</PasDroit>}
      {ajout && <AjouterLivreur dejaLa={actifs.map((l) => l.ficheId)} onFermer={() => setAjout(false)} onFait={recharger} />}
    </>
  );
}

function AjouterLivreur({ dejaLa, onFermer, onFait }: { dejaLa: string[]; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [fiches] = useCharge(() => api<FicheVue[]>("GET", `${base}/equipe`), [base]);
  const [ficheId, setFicheId] = useState("");
  const [vehicule, setVehicule] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const choix = fiches.phase === "pret" ? fiches.donnees.filter((f) => !f.accesCoupeLe && !f.departLe && !dejaLa.includes(f.id)) : [];
  const valider = async () => {
    if (!ficheId) { setErreur("Choisissez la personne à ajouter comme livreur."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/livraison/livreurs`, { ficheId, ...(vehicule.trim() ? { vehicule: vehicule.trim() } : {}) }); await onFait(); dire("Le livreur est ajouté."); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter un livreur" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter</Bouton></>}>
      {fiches.phase === "erreur" && <Refus>{fiches.erreur.message}</Refus>}
      <div className="fd-field">
        <label htmlFor="liv-fiche">Membre de l’équipe</label>
        <select className="fd-input" id="liv-fiche" value={ficheId} onChange={(e) => { setFicheId(e.target.value); setErreur(undefined); }}>
          <option value="">Choisir une personne</option>
          {choix.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
        </select>
      </div>
      <Champ id="liv-vehicule" libelle="Véhicule" valeur={vehicule} onChange={setVehicule} placeholder="Scooter, vélo…" autoComplete="off" aide="Facultatif." />
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

// ---------- Réglages

function Reglages({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ReglagesLivraison>("GET", `${base}/livraison/reglages`), [base]);
  const [s, setS] = useState<{ parTournee: string; delaiParCourse: string } | null>(null);
  const [erreur, setErreur] = useState<{ parTournee?: string; delaiParCourse?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages de la livraison" app="livraison" />;
  if (etat.phase === "chargement") return <Attente quoi="des réglages" lignes={2} />;
  const v = s ?? { parTournee: String(etat.donnees.parTournee), delaiParCourse: String(etat.donnees.delaiParCourse) };
  const entier = (t: string, min: number, max: number) => /^\d+$/.test(t.trim()) && Number(t) >= min && Number(t) <= max;
  const valider = async () => {
    const e: typeof erreur = {};
    if (!entier(v.parTournee, 1, 20)) e.parTournee = "Une tournée porte de 1 à 20 commandes.";
    if (!entier(v.delaiParCourse, 1, 120)) e.delaiParCourse = "Le délai par course va de 1 à 120 minutes.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try { await api("PUT", `${base}/livraison/reglages`, { parTournee: Number(v.parTournee), delaiParCourse: Number(v.delaiParCourse) }); await recharger(); setS(null); dire("Les réglages de la livraison sont enregistrés."); }
    catch (x) { setErreur({ autre: messageDe(x) }); } finally { setOccupe(false); }
  };
  return (
    <form onSubmit={(ev) => { ev.preventDefault(); void valider(); }} noValidate className="st-bloc">
      <fieldset className="mt-fiche st-col" disabled={!gere || occupe}>
        <div className="fd-form">
          <Champ id="lr-tournee" libelle="Commandes par tournée, au plus" type="number" min={1} max={20} inputMode="numeric" valeur={v.parTournee} onChange={(t) => { setS({ ...v, parTournee: t }); setErreur({}); }} erreur={erreur.parTournee} />
          <Champ id="lr-delai" libelle="Délai par course, en minutes" type="number" min={1} max={120} inputMode="numeric" valeur={v.delaiParCourse} onChange={(t) => { setS({ ...v, delaiParCourse: t }); setErreur({}); }} erreur={erreur.delaiParCourse}
            aide="Sert à estimer l’heure d’arrivée annoncée au client. Feedy ne calcule pas l’itinéraire." />
        </div>
        <Refus>{erreur.autre}</Refus>
      </fieldset>
      {gere ? <Bouton type="submit" classe="st-bloc" occupe={occupe}>Enregistrer les réglages</Bouton> : <PasDroit>Votre rôle permet de lire ces réglages, pas de les changer.</PasDroit>}
    </form>
  );
}
