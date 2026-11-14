/** Annonces (A32) : ce qu'il faut lire en prenant son poste, les importantes d'abord, avec les ruptures de la Carte qui s'y ajoutent toutes seules.
    Pour qui publie : écrire une annonce (à tous, à la salle, à la cuisine ; tout de suite ou programmée), et voir qui l'a lue. */
import { CalendarClock, Check, CircleCheck, Clock, Megaphone, Pencil, Plus, RotateCcw, Trash2, TriangleAlert, Users, Utensils, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { MenuActions } from "../../ecrans/CarteListe";
import { Confirmer } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { alaFrancaise, aujourdhui, Choix, EchecLot, ecrireMoment, FenetreAgir, heureChamp, instantDe, Interrupteur, jourDe, Onglets, Pilules, refusDe, Squelette, useAgir, Zone } from "./commun";
import type { Annonce, AnnonceGeree, Cible, Lecteurs, PriseDePoste } from "./types";
import "./taches.css";
import "./annonces.css";

const CIBLES: [Cible, string][] = [["tous", "Toute l’équipe"], ["salle", "La salle"], ["cuisine", "La cuisine"]];
const nomCible = (c: Cible) => CIBLES.find(([cle]) => cle === c)?.[1] ?? "Toute l’équipe";
const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

/** Les étiquettes d'une annonce : importante, sa sorte (les ruptures viennent de la Carte), à qui elle s'adresse. Toujours un mot, souvent une icône. */
function Etiquettes({ a }: { a: Annonce }) {
  return (
    <span className="eq-tags">
      {a.importante && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Importante</span>}
      {a.sorte === "rupture" && <span className="fd-tag fd-tag--alert"><Ic i={UtensilsCrossed} />Rupture</span>}
      {a.sorte === "retour" && <span className="fd-tag fd-tag--positive"><Ic i={RotateCcw} />De retour</span>}
      {a.sorte === "remplacement" && <span className="fd-tag">Remplacement</span>}
      {a.sorte === "plat-du-jour" && <span className="fd-tag fd-tag--tint"><Ic i={Utensils} />Plat du jour</span>}
      {a.cible !== "tous" && <span className="fd-tag">{a.cible === "salle" ? "Salle" : "Cuisine"}</span>}
    </span>
  );
}

type FenetreOuverte = null | { quoi: "publier"; annonce?: AnnonceGeree } | { quoi: "lecteurs"; annonce: AnnonceGeree } | { quoi: "retirer"; annonce: AnnonceGeree };

export function Annonces() {
  const { base, peut } = useEtablissement();
  const publie = peut("annonces.publier");
  const dire = useDire();
  const [onglet, setOnglet] = useState<"lire" | "publiees">("lire");
  const [fenetre, setFenetre] = useState<FenetreOuverte>(null);
  /** Change à chaque publication, pour recharger l'onglet « Publiées ». */
  const [tour, setTour] = useState(0);
  const [etat, recharger] = useCharge(() => api<PriseDePoste>("GET", `${base}/annonces`), [base]);
  const agir = useAgir(recharger);
  const rafraichir = async () => { setTour((t) => t + 1); await recharger(); };

  if (etat.phase === "erreur") return <><Tete titre="Annonces" /><EchecLot erreur={etat.erreur} recharger={recharger} /></>;
  const prise = etat.phase === "pret" ? etat.donnees : null;
  const nonLues = prise?.annonces.filter((a) => !a.lue) ?? [], lues = prise?.annonces.filter((a) => a.lue) ?? [];
  const sous = !prise ? "Chargement des annonces" : nonLues.length === 0 ? "Vous avez tout lu" : pluriel(nonLues.length, "annonce à lire", "annonces à lire");
  const lire = (a: Annonce) => agir(async () => { await api("PUT", `${base}/annonces/${a.id}/lue`); });

  const carte = (a: Annonce) => (
    <article className={`eq-annonce${a.importante && !a.lue ? " is-importante" : ""}`} key={a.id}>
      <Etiquettes a={a} />
      <h2 className="fd-card-title">{a.titre}</h2>
      {a.texte && <p className="eq-texte">{a.texte}</p>}
      <span className="eq-annonce-pied">{ecrireMoment(a.debut)}{a.origine === "carte" ? ", ajoutée par la Carte" : ""}</span>
      {!a.lue && <Bouton classe="fd-btn--inline" onClick={() => void lire(a)}><Ic i={Check} />J’ai lu</Bouton>}
    </article>
  );

  return (
    <>
      <Tete titre="Annonces" sous={sous}>
        {publie && prise && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ quoi: "publier" })}><Ic i={Plus} />Publier une annonce</button>}
      </Tete>
      {publie && <Onglets nom="Annonces" onglets={[["lire", "À lire"], ["publiees", "Publiées"]]} actif={onglet} onChange={setOnglet} />}

      {onglet === "lire" && (!prise ? <Squelette quoi="des annonces" /> : (
        <div className="eq-colonne">
          {!prise.peutCommencer && (
            <div className="fd-banner fd-banner--warning st-bloc" role="status">
              <Ic i={TriangleAlert} />
              <div className="fd-banner-main"><b>Lisez les annonces importantes avant de commencer</b><span>Il vous en reste {prise.aLire.length}. Touchez « J’ai lu » sous chacune.</span></div>
            </div>
          )}
          {prise.annonces.length === 0 ? (
            <Vide icone={Megaphone} pastel={4} titre="Rien de nouveau"
              actions={publie && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ quoi: "publier" })}><Ic i={Plus} />Publier une annonce</button>}>
              Aucune annonce en ce moment. {publie ? "Publiez une consigne ou le plat du jour : l’équipe la verra en prenant son poste. Les ruptures de la Carte s’ajoutent toutes seules." : "Les consignes, le plat du jour et les ruptures s’afficheront ici."}
            </Vide>
          ) : <>
            {nonLues.length === 0
              ? <div className="fd-banner fd-banner--positive st-bloc" role="status"><Ic i={CircleCheck} /><div className="fd-banner-main"><b>Vous avez tout lu</b><span>Les annonces en cours restent ci-dessous.</span></div></div>
              : <div className="eq-annonces">{nonLues.map(carte)}</div>}
            {lues.length > 0 && (
              <details className="eq-lues" open={nonLues.length === 0}>
                <summary>Déjà lues ({lues.length})</summary>
                <div className="eq-annonces">{lues.map(carte)}</div>
              </details>
            )}
          </>}
        </div>
      ))}
      {onglet === "publiees" && publie && <Publiees tour={tour} prise={prise} ouvrir={setFenetre} />}

      {fenetre?.quoi === "publier" && <FenetreAnnonce annonce={fenetre.annonce} onFermer={() => setFenetre(null)} fait={async (m) => { await rafraichir(); dire(m); }} />}
      {fenetre?.quoi === "lecteurs" && <FenetreLecteurs annonce={fenetre.annonce} onFermer={() => setFenetre(null)} />}
      {fenetre?.quoi === "retirer" && (
        <Confirmer titre={`Retirer « ${fenetre.annonce.titre} » ?`} bouton="Retirer l’annonce" onFermer={() => setFenetre(null)}
          faire={async () => { await api("DELETE", `${base}/annonces/${fenetre.annonce.id}`); await rafraichir(); dire("L’annonce est retirée. L’équipe ne la voit plus."); }}>
          L’équipe ne la verra plus. Elle ne se récupère pas : pour la remettre, il faudra la publier de nouveau.
        </Confirmer>
      )}
    </>
  );
}

// ---------- Pour qui publie : toutes les annonces, qui a lu, et le réglage de lecture obligatoire

function Publiees({ tour, prise, ouvrir }: { tour: number; prise: PriseDePoste | null; ouvrir: (f: FenetreOuverte) => void }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<AnnonceGeree[]>("GET", `${base}/annonces/toutes`), [base, tour]);
  // Le serveur ne dit pas directement si la lecture est obligatoire : on le déduit quand une annonce importante attend, sinon on le sait après l'avoir réglé.
  const [regle, setRegle] = useState<boolean | null>(null);
  const obligatoires = regle ?? (prise && prise.aLire.length > 0 ? !prise.peutCommencer : null);
  const regler = async (v: boolean) => {
    try {
      await api("PUT", `${base}/annonces/reglages`, { obligatoires: v }); setRegle(v);
      dire(v ? "Les annonces importantes devront être lues avant de commencer." : "Les annonces importantes ne bloquent plus la prise de poste.");
    } catch (e) { dire(refusDe(e), { alerte: true }); }
  };
  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  if (etat.phase === "chargement") return <Squelette quoi="des annonces publiées" />;
  const annonces = etat.donnees;
  const etatEcrit = (a: AnnonceGeree) => a.etat === "en-cours" ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />En cours</span>
    : a.etat === "programmee" ? <span className="fd-tag"><Ic i={CalendarClock} />Programmée</span> : <span className="fd-tag"><Ic i={Clock} />Terminée</span>;
  return (
    <div className="eq-colonne">
      {annonces.length === 0 ? (
        <Vide icone={Megaphone} pastel={4} titre="Aucune annonce publiée"
          actions={<button type="button" className="fd-btn fd-btn--inline" onClick={() => ouvrir({ quoi: "publier" })}><Ic i={Plus} />Publier une annonce</button>}>
          Publiez une consigne ou le plat du jour. Vous verrez ici qui l’a lue, et qui non.
        </Vide>
      ) : (
        <div className="st-bloc" role="list" aria-label="Annonces publiées">
          {annonces.map((a) => (
            <div className="fd-row eq-row" role="listitem" key={a.id}>
              <span className="fd-row-main">
                <span className="fd-row-title">{a.titre}</span>
                <span className="fd-row-sub">
                  {a.etat === "programmee" ? `Paraîtra ${ecrireMoment(a.debut).toLowerCase()}` : ecrireMoment(a.debut)}{a.fin ? `, jusqu’à ${ecrireMoment(a.fin).toLowerCase()}` : ""}. Pour {nomCible(a.cible).toLowerCase()}. {a.lectures === 0 ? "Personne ne l’a encore lue" : pluriel(a.lectures, "lecture", "lectures")}.
                </span>
                <span className="eq-tags">{etatEcrit(a)}<Etiquettes a={a} /></span>
              </span>
              <span className="eq-row-actions">
                <button type="button" className="fd-btn fd-btn--small" onClick={() => ouvrir({ quoi: "lecteurs", annonce: a })}><Ic i={Users} />Voir qui a lu</button>
                <MenuActions nom={a.titre}>
                  {(fermer) => (<>
                    {a.origine !== "carte" && <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); ouvrir({ quoi: "publier", annonce: a }); }}><Ic i={Pencil} />Modifier l’annonce</button>}
                    <button type="button" className="fd-menu-item is-danger" role="menuitem" onClick={() => { fermer(); ouvrir({ quoi: "retirer", annonce: a }); }}><Ic i={Trash2} />Retirer l’annonce</button>
                  </>)}
                </MenuActions>
              </span>
            </div>
          ))}
        </div>
      )}
      <h2 className="fd-section-title eq-titre-section">Lecture des annonces importantes</h2>
      <div className="fd-card st-bloc">
        {obligatoires === null ? (
          <div className="st-col eq-serre">
            <span>Une annonce importante peut devoir être lue avant de commencer son service. C’est le cas au départ.</span>
            <div className="st-line">
              <button type="button" className="fd-btn fd-btn--small" onClick={() => void regler(true)}>Exiger la lecture</button>
              <button type="button" className="fd-btn fd-btn--small" onClick={() => void regler(false)}>Ne pas l’exiger</button>
            </div>
          </div>
        ) : (
          <Interrupteur id="annonces-obligatoires" libelle="Les annonces importantes doivent être lues avant de commencer" detail="Chaque personne voit un rappel tant qu’elle n’a pas touché « J’ai lu »."
            actif={obligatoires} onChange={(v) => void regler(v)} />
        )}
      </div>
    </div>
  );
}

function FenetreLecteurs({ annonce, onFermer }: { annonce: AnnonceGeree; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [etat] = useCharge(() => api<Lecteurs>("GET", `${base}/annonces/${annonce.id}/lecteurs`), [base, annonce.id]);
  return (
    <Fenetre titre={`Qui a lu « ${annonce.titre} »`} onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">Fermer</Bouton>}>
      {etat.phase === "chargement" && <div role="status" aria-label="Chargement des lecteurs"><span className="fd-skeleton" aria-hidden="true" /></div>}
      {etat.phase === "erreur" && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{alaFrancaise(etat.erreur.message)}</span>}
      {etat.phase === "pret" && <>
        <h3 className="eq-sous-titre">N’ont pas encore lu ({etat.donnees.pasLu.length})</h3>
        {etat.donnees.pasLu.length === 0 ? <p>Toutes les personnes concernées l’ont lue.</p>
          : <ul className="eq-lecteurs">{etat.donnees.pasLu.map((g) => <li key={g.membreId}><b>{g.nom}</b></li>)}</ul>}
        <h3 className="eq-sous-titre">Ont lu ({etat.donnees.ontLu.length})</h3>
        {etat.donnees.ontLu.length === 0 ? <p>Personne pour l’instant.</p>
          : <ul className="eq-lecteurs">{etat.donnees.ontLu.map((g) => <li key={g.membreId}><b>{g.nom}</b><span>{ecrireMoment(g.luLe)}</span></li>)}</ul>}
      </>}
    </Fenetre>
  );
}

/** Publier ou modifier une annonce : à qui, importante ou non, tout de suite ou programmée, avec ou sans fin. */
function FenetreAnnonce({ annonce, onFermer, fait }: { annonce?: AnnonceGeree; onFermer: () => void; fait: (message: string) => Promise<void> }) {
  const { base } = useEtablissement();
  const programmee = annonce?.etat === "programmee";
  const [titre, setTitre] = useState(annonce?.titre ?? "");
  const [texte, setTexte] = useState(annonce?.texte ?? "");
  const [cible, setCible] = useState<string>(annonce?.cible ?? "tous");
  const [sorte, setSorte] = useState<string>(annonce?.sorte === "plat-du-jour" ? "plat-du-jour" : "consigne");
  const [importante, setImportante] = useState(annonce?.importante ?? false);
  const [quand, setQuand] = useState<"maintenant" | "plus-tard">(programmee ? "plus-tard" : "maintenant");
  const [debutJour, setDebutJour] = useState(programmee && annonce ? jourDe(new Date(annonce.debut)) : aujourdhui());
  const [debutHeure, setDebutHeure] = useState(programmee && annonce ? heureChamp(annonce.debut) : "");
  const [finJour, setFinJour] = useState(annonce?.fin ? jourDe(new Date(annonce.fin)) : "");
  const [finHeure, setFinHeure] = useState(annonce?.fin ? heureChamp(annonce.fin) : "");
  const [erreurs, setErreurs] = useState<{ titre?: string; debut?: string; fin?: string }>({});
  /** Une annonce déjà parue ne se reprogramme pas : on ne change que son contenu et sa fin. */
  const parue = !!annonce && !programmee;

  const publier = async () => {
    const e: typeof erreurs = {};
    if (!titre.trim()) e.titre = "Donnez un titre à l’annonce.";
    if (quand === "plus-tard" && !parue && (!debutJour || !debutHeure)) e.debut = "Indiquez le jour et l’heure où l’annonce doit paraître.";
    if (finHeure && !finJour) e.fin = "Indiquez aussi le jour de fin.";
    setErreurs(e);
    if (e.titre || e.debut || e.fin) return false;
    const debut = quand === "plus-tard" && !parue ? instantDe(debutJour, debutHeure) : null;
    const fin = finJour ? instantDe(finJour, finHeure || "23:59") : null;
    const corps = { titre, texte, cible, sorte, importante, fin };
    if (annonce) {
      await api("PATCH", `${base}/annonces/${annonce.id}`, { ...corps, ...(debut && { debut }) });
      await fait("L’annonce est modifiée.");
    } else {
      await api("POST", `${base}/annonces`, { ...corps, debut });
      await fait(debut ? "L’annonce est programmée. Elle paraîtra au moment choisi." : importante ? "L’annonce est publiée. Chacun devra la lire en prenant son poste." : "L’annonce est publiée. L’équipe la verra en prenant son poste.");
    }
  };
  const vider = () => setErreurs({});
  return (
    <FenetreAgir titre={annonce ? "Modifier l’annonce" : "Publier une annonce"} bouton={annonce ? "Enregistrer" : quand === "plus-tard" ? "Programmer l’annonce" : "Publier l’annonce"} faire={publier} onFermer={onFermer}>
      <Champ id="annonce-titre" libelle="Titre" valeur={titre} onChange={(v) => { setTitre(v); vider(); }} erreur={erreurs.titre} placeholder="Groupe de 20 couverts ce soir" autoComplete="off" />
      <Zone id="annonce-texte" libelle="Texte" valeur={texte} onChange={setTexte} rows={3} placeholder="Facultatif" />
      <div className="eq-duo">
        <Choix id="annonce-cible" libelle="Pour qui" valeur={cible} onChange={setCible} options={CIBLES} />
        <Choix id="annonce-sorte" libelle="Sorte" valeur={sorte} onChange={setSorte} options={[["consigne", "Consigne"], ["plat-du-jour", "Plat du jour"]]} />
      </div>
      <div className="fd-card">
        <Interrupteur id="annonce-importante" libelle="Annonce importante" detail="Elle passe devant les autres, et chacun doit toucher « J’ai lu » avant de commencer." actif={importante} onChange={setImportante} />
      </div>
      {!parue && <>
        <span className="fd-field-label" id="annonce-quand">Quand</span>
        <Pilules nom="Quand publier" options={[["maintenant", "Publier maintenant"], ["plus-tard", "Programmer"]]} valeur={quand} onChange={(v) => { setQuand(v); vider(); }} />
        {quand === "plus-tard" && (
          <div className="eq-duo">
            <Champ id="annonce-debut-jour" libelle="Paraît le" type="date" valeur={debutJour} onChange={(v) => { setDebutJour(v); vider(); }} erreur={erreurs.debut} />
            <Champ id="annonce-debut-heure" libelle="À" type="time" valeur={debutHeure} onChange={(v) => { setDebutHeure(v); vider(); }} />
          </div>
        )}
      </>}
      <div className="eq-duo">
        <Champ id="annonce-fin-jour" libelle="Se termine le" type="date" valeur={finJour} onChange={(v) => { setFinJour(v); vider(); }} erreur={erreurs.fin} aide="Facultatif. Sans date, l’annonce reste jusqu’à ce que vous la retiriez." />
        <Champ id="annonce-fin-heure" libelle="À" type="time" valeur={finHeure} onChange={(v) => { setFinHeure(v); vider(); }} />
      </div>
    </FenetreAgir>
  );
}
