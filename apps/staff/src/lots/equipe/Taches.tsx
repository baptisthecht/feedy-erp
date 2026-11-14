/** Tâches et consignes (A31) : les listes du jour à cocher, les tâches de chacun, le cahier de transmission à lire d'abord.
    Pour qui gère les tâches : créer une liste ou une tâche, voir les retards et l'historique. Pensé pour la tablette et le téléphone. */
import { BookOpen, Check, ClipboardList, Clock, ListChecks, Moon, Pencil, Plus, SprayCan, Sunrise, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { api } from "../../api";
import { MenuActions } from "../../ecrans/CarteListe";
import { Confirmer } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ajouterJours, aujourdhui, Choix, EchecLot, ecrireHeure, ecrireJour, FenetreAgir, heureDe, JOURS, lundiDe, majuscule, NavSemaine, Onglets, prenom, refusDe, Squelette, useAgir, Zone } from "./commun";
import type { Fiche, Jour, LigneFaite, Liste, ModeleListe, Recurrence, Retard, SorteListe, Tache, Transmission } from "./types";
import "./taches.css";

type Onglet = "jour" | "cahier" | "retards" | "historique";
const SORTES: Record<SorteListe, { nom: string; icone: LucideIcon; pastel: number }> = {
  ouverture: { nom: "Ouverture", icone: Sunrise, pastel: 3 }, fermeture: { nom: "Fermeture", icone: Moon, pastel: 8 },
  nettoyage: { nom: "Nettoyage", icone: SprayCan, pastel: 5 }, autre: { nom: "Autre", icone: ListChecks, pastel: 1 },
};
const RECURRENCES: [Recurrence, string][] = [["une-fois", "Une seule fois"], ["jour", "Chaque jour"], ["semaine", "Chaque semaine"], ["mois", "Chaque mois"]];
const SERVICES: Record<string, string> = { midi: "Service du midi", soir: "Service du soir" };
const pluriel = (n: number, un: string, plusieurs: string) => `${n} ${n > 1 ? plusieurs : un}`;

type FenetreOuverte =
  | null | { quoi: "liste" } | { quoi: "liste-modifier"; liste: Liste } | { quoi: "liste-supprimer"; liste: Liste }
  | { quoi: "tache"; tache?: Tache; listeId?: string } | { quoi: "tache-retirer"; tache: Tache };

export function Taches() {
  const { base, peut } = useEtablissement();
  const gere = peut("taches.gerer");
  const dire = useDire();
  const [onglet, setOnglet] = useState<Onglet>("jour");
  const [fenetre, setFenetre] = useState<FenetreOuverte>(null);
  const [etat, recharger] = useCharge(() => api<Jour>("GET", `${base}/taches`), [base]);
  const [forces, setForces] = useState<Record<string, boolean>>({});
  const agir = useAgir(recharger);

  if (etat.phase === "erreur") return <><Tete titre="Tâches et consignes" /><EchecLot erreur={etat.erreur} recharger={recharger} /></>;
  const jour = etat.phase === "pret" ? etat.donnees : null;

  /** Coche ou décoche : la case change tout de suite, puis le serveur confirme. S'il refuse, son message s'affiche et la case revient. */
  const basculer = async (t: Tache, faite: boolean) => {
    setForces((f) => ({ ...f, [t.id]: faite }));
    try {
      if (faite) await api("PUT", `${base}/taches/taches/${t.id}/faite`, {}); else await api("DELETE", `${base}/taches/taches/${t.id}/faite`);
    } catch (e) { dire(refusDe(e), { alerte: true }); }
    await recharger();
    setForces((f) => Object.fromEntries(Object.entries(f).filter(([id]) => id !== t.id)));
  };
  const lire = (id?: string) => agir(async () => { await api("POST", `${base}/taches/transmissions/lues`, id ? { id } : {}); });

  const onglets: [Onglet, string][] = [["jour", "Aujourd’hui"], ["cahier", "Cahier"], ...(gere ? [["retards", "En retard"], ["historique", "Historique"]] as [Onglet, string][] : [])];
  const reste = jour ? [...jour.listes.flatMap((l) => l.taches), ...jour.taches].filter((t) => t.etat !== "faite").length : 0;
  const sous = !jour ? "Chargement des tâches" : `${majuscule(ecrireJour(jour.jour))}, ${reste === 0 ? "tout est fait" : pluriel(reste, "tâche à faire", "tâches à faire")}`;

  const ligne = (t: Tache) => {
    const faite = forces[t.id] ?? t.etat === "faite";
    const pour = t.nom ? `Pour ${prenom(t.nom)}` : t.poste ? `Poste : ${t.poste}` : null;
    return (
      <div className={`fd-row eq-tache${faite ? " is-faite" : ""}`} role="listitem" key={t.id}>
        <label className="eq-tache-case">
          <input type="checkbox" className="fd-tick" checked={faite} disabled={t.id in forces} onChange={(e) => void basculer(t, e.target.checked)} />
          <span className="fd-row-main">
            <span className="fd-row-title eq-souple">{t.titre}</span>
            {(t.detail || pour) && <span className="fd-row-sub eq-souple">{[pour, t.detail].filter(Boolean).join(". ")}</span>}
            {t.etat === "faite" && t.faitePar && t.faiteLe && <span className="fd-row-sub eq-souple">{prenom(t.faitePar)}, {heureDe(t.faiteLe)}{t.commentaire ? ` : ${t.commentaire}` : ""}</span>}
          </span>
        </label>
        {!faite && t.etat === "en-retard" && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />En retard</span>}
        {!faite && t.etat !== "en-retard" && t.heureLimite && !t.listeId && <span className="fd-tag"><Ic i={Clock} />Avant {ecrireHeure(t.heureLimite)}</span>}
        {gere && (
          <MenuActions nom={t.titre}>
            {(fermer) => (<>
              <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); setFenetre({ quoi: "tache", tache: t }); }}><Ic i={Pencil} />Modifier la tâche</button>
              <button type="button" className="fd-menu-item is-danger" role="menuitem" onClick={() => { fermer(); setFenetre({ quoi: "tache-retirer", tache: t }); }}><Ic i={Trash2} />Retirer la tâche</button>
            </>)}
          </MenuActions>
        )}
      </div>
    );
  };
  const bloc = (titre: string, taches: Tache[]) => taches.length > 0 && (
    <section className="eq-liste" aria-label={titre}>
      <h2 className="fd-section-title">{titre}</h2>
      <div role="list">{taches.map(ligne)}</div>
    </section>
  );

  return (
    <>
      <Tete titre="Tâches et consignes" sous={sous}>
        {gere && jour && <>
          <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ quoi: "tache" })}><Ic i={Plus} />Ajouter une tâche</button>
          <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ quoi: "liste" })}><Ic i={Plus} />Créer une liste</button>
        </>}
      </Tete>
      <Onglets nom="Tâches et consignes" onglets={onglets} actif={onglet} onChange={setOnglet} />

      {onglet === "jour" && (!jour ? <Squelette quoi="des tâches" lignes={5} /> : (
        <div className="eq-colonne">
          {jour.aLireDAbord && (
            <section className="fd-banner fd-banner--warning st-bloc eq-alire" aria-label="À lire avant de commencer">
              <Ic i={BookOpen} />
              <div className="fd-banner-main">
                <b>À lire avant de commencer</b>
                <span>L’équipe précédente a laissé {pluriel(jour.transmissions.length, "message", "messages")} dans le cahier.</span>
                {jour.transmissions.map((t) => <Message key={t.id} t={t} onLire={() => void lire(t.id)} />)}
                {jour.transmissions.length > 1 && <Bouton classe="fd-btn--inline eq-alire-tout" onClick={() => void lire()}><Ic i={Check} />J’ai tout lu</Bouton>}
              </div>
            </section>
          )}
          {jour.listes.length === 0 && jour.taches.length === 0 ? (
            gere ? (
              <Vide icone={ClipboardList} pastel={1} titre="Créez votre première liste"
                actions={<><button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ quoi: "liste" })}><Ic i={Plus} />Créer une liste</button>
                  <button type="button" className="fd-btn fd-btn--inline fd-btn--secondary" onClick={() => setFenetre({ quoi: "tache" })}>Ajouter une tâche</button></>}>
                Partez d’un modèle (ouverture, fermeture, nettoyage) et changez-le à votre guise. L’équipe coche au fil du service, et vous voyez qui a fait quoi, à quelle heure.
              </Vide>
            ) : (
              <Vide icone={ClipboardList} pastel={1} titre="Rien à faire pour l’instant">
                Aucune liste ni aucune tâche n’est prévue aujourd’hui. Si vous avez quelque chose à transmettre, écrivez-le dans le cahier.
              </Vide>
            )
          ) : <>
            {jour.listes.map((l) => {
              const s = SORTES[l.sorte] ?? SORTES.autre;
              return (
                <section className="eq-liste" key={l.id} aria-label={l.nom}>
                  <div className="eq-liste-tete">
                    <span className="fd-badge" data-pastel={s.pastel} aria-hidden="true"><Ic i={s.icone} /></span>
                    <div className="fd-row-main">
                      <h2 className="fd-card-title">{l.nom}</h2>
                      <span className="fd-caption fd-num">{l.faites} sur {l.total}{l.heureLimite ? `, à finir avant ${ecrireHeure(l.heureLimite)}` : ""}</span>
                    </div>
                    {l.finie ? <span className="fd-tag fd-tag--positive eq-souple"><Ic i={Check} />Terminée{l.finieLe ? ` à ${heureDe(l.finieLe)}` : ""}{l.par.length ? ` par ${l.par.map(prenom).join(", ")}` : ""}</span>
                      : l.enRetard && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />En retard</span>}
                    {gere && (
                      <MenuActions nom={`la liste ${l.nom}`}>
                        {(fermer) => (<>
                          <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); setFenetre({ quoi: "tache", listeId: l.id }); }}><Ic i={Plus} />Ajouter une tâche à la liste</button>
                          <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); setFenetre({ quoi: "liste-modifier", liste: l }); }}><Ic i={Pencil} />Renommer, changer l’heure limite</button>
                          <div className="fd-menu-sep" role="separator" />
                          <button type="button" className="fd-menu-item is-danger" role="menuitem" onClick={() => { fermer(); setFenetre({ quoi: "liste-supprimer", liste: l }); }}><Ic i={Trash2} />Supprimer la liste</button>
                        </>)}
                      </MenuActions>
                    )}
                  </div>
                  <div role="list">{l.taches.map(ligne)}</div>
                </section>
              );
            })}
            {bloc("Mes tâches", jour.taches.filter((t) => t.pourMoi))}
            {bloc(jour.listes.length || jour.taches.some((t) => t.pourMoi) ? "Autres tâches" : "Tâches du jour", jour.taches.filter((t) => !t.pourMoi))}
          </>}
        </div>
      ))}
      {onglet === "cahier" && <Cahier apresLecture={recharger} />}
      {onglet === "retards" && <Retards />}
      {onglet === "historique" && <Historique />}

      {fenetre?.quoi === "liste" && <FenetreListe onFermer={() => setFenetre(null)} fait={async (nom) => { await recharger(); dire(`La liste « ${nom} » est créée.`); }} />}
      {fenetre?.quoi === "liste-modifier" && <FenetreListeModifier liste={fenetre.liste} onFermer={() => setFenetre(null)} fait={async () => { await recharger(); dire("La liste est modifiée."); }} />}
      {fenetre?.quoi === "liste-supprimer" && (
        <Confirmer titre={`Supprimer la liste « ${fenetre.liste.nom} » ?`} bouton="Supprimer la liste" onFermer={() => setFenetre(null)}
          faire={async () => { await api("DELETE", `${base}/taches/listes/${fenetre.liste.id}`); await recharger(); dire(`La liste « ${fenetre.liste.nom} » est supprimée.`); }}>
          La liste et ses tâches ne seront plus proposées à l’équipe. Ce qui a déjà été coché reste dans l’historique.
        </Confirmer>
      )}
      {fenetre?.quoi === "tache" && <FenetreTache tache={fenetre.tache} listeId={fenetre.listeId} listes={jour?.listes ?? []} onFermer={() => setFenetre(null)}
        fait={async (m) => { await recharger(); dire(m); }} />}
      {fenetre?.quoi === "tache-retirer" && (
        <Confirmer titre={`Retirer « ${fenetre.tache.titre} » ?`} bouton="Retirer la tâche" onFermer={() => setFenetre(null)}
          faire={async () => { await api("DELETE", `${base}/taches/taches/${fenetre.tache.id}`); await recharger(); dire("La tâche est retirée."); }}>
          {fenetre.tache.recurrence === "une-fois" ? "Elle ne sera plus proposée." : "Elle ne reviendra plus."} Les fois où elle a été cochée restent dans l’historique.
        </Confirmer>
      )}
    </>
  );
}

/** Un message du cahier : qui, quand, pour quel service, et le texte. */
function Message({ t, onLire }: { t: Transmission; onLire?: () => void }) {
  return (
    <article className="eq-message">
      <div className="st-line st-line--serre">
        <b>{t.deMoi ? "Vous" : t.par}</b>
        <span className="fd-caption">{heureDe(t.le)}{t.service ? `, ${SERVICES[t.service]?.toLowerCase()}` : ""}</span>
        {!t.lue && <span className="fd-tag fd-tag--warning">À lire</span>}
      </div>
      <p className="eq-texte">{t.texte}</p>
      {!t.lue && onLire && <button type="button" className="fd-btn fd-btn--small eq-message-lu" onClick={onLire}><Ic i={Check} />J’ai lu</button>}
    </article>
  );
}

// ---------- Le cahier de transmission : écrire d'abord, puis lire les derniers jours

function Cahier({ apresLecture }: { apresLecture: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<Transmission[]>("GET", `${base}/taches/transmissions`), [base]);
  const [texte, setTexte] = useState("");
  const [service, setService] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const agir = useAgir(async () => { await recharger(); await apresLecture(); });

  const ecrire = async () => {
    if (!texte.trim()) { setErreur("Écrivez ce que l’équipe suivante doit savoir."); return; }
    setOccupe(true);
    try {
      await api("POST", `${base}/taches/transmissions`, { texte, service: service || null });
      setTexte(""); setService(""); await recharger();
      dire("Votre message est dans le cahier. L’équipe suivante le lira en arrivant.");
    } catch (e) { setErreur(refusDe(e)); } finally { setOccupe(false); }
  };
  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  const messages = etat.phase === "pret" ? etat.donnees : [];
  const jours = [...new Set(messages.map((m) => m.jour))];
  const nonLus = messages.filter((m) => !m.lue).length;
  return (
    <div className="eq-colonne">
      <form className="fd-card st-bloc st-col" onSubmit={(e) => { e.preventDefault(); void ecrire(); }} noValidate>
        <Zone id="cahier-texte" libelle="Pour l’équipe suivante" valeur={texte} onChange={(v) => { setTexte(v); setErreur(undefined); }} erreur={erreur} maxLength={2000}
          placeholder="Le frigo 2 fait du bruit, le fournisseur passe demain à 8 h…" aide="Tout le monde le lira en prenant son poste." />
        <div className="st-line st-entre">
          <Choix id="cahier-service" libelle="Service" valeur={service} onChange={setService} options={[["", "Sans préciser"], ["midi", "Midi"], ["soir", "Soir"]]} classe="eq-cahier-service" />
          <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>Écrire dans le cahier</Bouton>
        </div>
      </form>
      {etat.phase === "chargement" ? <Squelette quoi="du cahier" /> : messages.length === 0 ? (
        <Vide icone={BookOpen} pastel={3} titre="Le cahier est vide">Écrivez ci-dessus ce que l’équipe suivante doit savoir : une panne, une livraison, un client à rappeler.</Vide>
      ) : <>
        {nonLus > 1 && <div className="st-line st-bloc"><span className="fd-caption">{nonLus} messages à lire.</span><button type="button" className="st-lien" onClick={() => void agir(async () => { await api("POST", `${base}/taches/transmissions/lues`, {}); })}>J’ai tout lu</button></div>}
        {jours.map((j) => (
          <section key={j} aria-label={ecrireJour(j)}>
            <div className="fd-day"><span>{j === aujourdhui() ? "Aujourd’hui" : majuscule(ecrireJour(j))}</span></div>
            <div className="st-col eq-serre">{messages.filter((m) => m.jour === j).map((m) => <Message key={m.id} t={m} onLire={() => void agir(async () => { await api("POST", `${base}/taches/transmissions/lues`, { id: m.id }); })} />)}</div>
          </section>
        ))}
      </>}
    </div>
  );
}

// ---------- Pour qui gère : les retards, l'historique

function Retards() {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<Retard[]>("GET", `${base}/taches/retards`), [base]);
  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  if (etat.phase === "chargement") return <Squelette quoi="des retards" />;
  if (etat.donnees.length === 0) return <Vide icone={Check} pastel={1} titre="Aucune tâche en retard">Tout ce qui était prévu hier et aujourd’hui a été fait à temps.</Vide>;
  return (
    <div className="eq-colonne st-bloc" role="list" aria-label="Tâches en retard">
      {etat.donnees.map((r) => (
        <div className="fd-row eq-row" role="listitem" key={`${r.tacheId}-${r.jour}`}>
          <span className="fd-row-main">
            <span className="fd-row-title">{r.titre}</span>
            <span className="fd-row-sub">{[r.liste, r.jour === aujourdhui() ? "Aujourd’hui" : majuscule(ecrireJour(r.jour)), r.heureLimite && `à faire avant ${ecrireHeure(r.heureLimite)}`, r.nom ? `pour ${prenom(r.nom)}` : r.poste && `poste : ${r.poste}`].filter(Boolean).join(", ")}</span>
          </span>
          <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />En retard</span>
        </div>
      ))}
    </div>
  );
}

function Historique() {
  const { base } = useEtablissement();
  const [lundi, setLundi] = useState(lundiDe(aujourdhui()));
  const [etat, recharger] = useCharge(() => api<LigneFaite[]>("GET", `${base}/taches/historique?du=${lundi}&au=${ajouterJours(lundi, 6)}`), [base, lundi]);
  if (etat.phase === "erreur") return <EchecLot erreur={etat.erreur} recharger={recharger} />;
  const lignes = etat.phase === "pret" ? [...etat.donnees].reverse() : [];
  const jours = [...new Set(lignes.map((l) => l.jour))];
  return (
    <div className="eq-colonne">
      <NavSemaine lundi={lundi} onChange={setLundi} />
      {etat.phase === "chargement" ? <Squelette quoi="de l’historique" /> : lignes.length === 0 ? (
        <Vide icone={ClipboardList} pastel={1} titre="Rien n’a été coché cette semaine">Dès qu’une tâche est cochée, elle apparaît ici avec le nom de la personne et l’heure.</Vide>
      ) : jours.map((j) => (
        <section key={j} aria-label={ecrireJour(j)}>
          <div className="fd-day"><span>{majuscule(ecrireJour(j))}</span><span>{pluriel(lignes.filter((l) => l.jour === j && !l.annuleLe).length, "tâche faite", "tâches faites")}</span></div>
          <div role="list">
            {lignes.filter((l) => l.jour === j).map((l, n) => (
              <div className="fd-row eq-row" role="listitem" key={`${l.tacheId}-${l.le}-${n}`}>
                <span className="fd-row-main">
                  <span className="fd-row-title">{l.titre}</span>
                  <span className="fd-row-sub">{[l.liste, l.commentaire].filter(Boolean).join(", ")}</span>
                </span>
                {l.annuleLe && <span className="fd-tag">Décochée ensuite</span>}
                <span className="fd-row-end">{prenom(l.par)}, {heureDe(l.le)}</span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

// ---------- Fenêtres

function FenetreListe({ onFermer, fait }: { onFermer: () => void; fait: (nom: string) => Promise<void> }) {
  const { base } = useEtablissement();
  const [modeles] = useCharge(() => api<ModeleListe[]>("GET", `${base}/taches/modeles`), [base]);
  const [depuis, setDepuis] = useState("ouverture");
  const [nom, setNom] = useState("");
  const [sorte, setSorte] = useState<string>("autre");
  const [limite, setLimite] = useState("");
  const [taches, setTaches] = useState("");
  const [erreur, setErreur] = useState<string>();
  const liste = modeles.phase === "pret" ? modeles.donnees : [];
  const modele = liste.find((m) => m.cle === depuis);
  const creer = async () => {
    if (modele) { await api("POST", `${base}/taches/listes`, { modele: modele.cle }); await fait(modele.nom); return; }
    if (!nom.trim()) { setErreur("Donnez un nom à la liste : « Ouverture », par exemple."); return false; }
    await api("POST", `${base}/taches/listes`, { nom, sorte, heureLimite: limite || null, taches: taches.split("\n").map((t) => t.trim()).filter(Boolean) });
    await fait(nom.trim());
  };
  return (
    <FenetreAgir titre="Créer une liste" bouton="Créer la liste" faire={creer} onFermer={onFermer}>
      <Choix id="liste-depuis" libelle="Partir de" valeur={depuis} onChange={setDepuis} options={[...liste.map((m): [string, string] => [m.cle, `Modèle : ${m.nom}`]), ["", "Une liste vide"]]} />
      {depuis !== "" ? (modele ? (
        <div className="fd-card">
          <span className="fd-caption">{pluriel(modele.taches.length, "tâche", "tâches")}{modele.heureLimite ? `, à finir avant ${ecrireHeure(modele.heureLimite)}` : ""}. {modele.sorte === "nettoyage" ? "Revient chaque lundi." : "Revient chaque jour."} Vous pourrez tout changer ensuite.</span>
          <ul className="eq-modele">{modele.taches.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      ) : <span className="fd-skeleton" aria-hidden="true" />) : <>
        <Champ id="liste-nom" libelle="Nom de la liste" valeur={nom} onChange={(v) => { setNom(v); setErreur(undefined); }} erreur={erreur} placeholder="Mise en place du bar" autoComplete="off" />
        <div className="eq-duo">
          <Choix id="liste-sorte" libelle="Sorte" valeur={sorte} onChange={setSorte} options={(Object.keys(SORTES) as SorteListe[]).map((s): [string, string] => [s, SORTES[s].nom])} />
          <Champ id="liste-limite" libelle="À finir avant" type="time" valeur={limite} onChange={setLimite} />
        </div>
        <Zone id="liste-taches" libelle="Tâches" valeur={taches} onChange={setTaches} rows={5} aide={sorte === "nettoyage" ? "Une tâche par ligne. Elles reviendront chaque lundi." : "Une tâche par ligne. Elles reviendront chaque jour."} />
      </>}
    </FenetreAgir>
  );
}

function FenetreListeModifier({ liste, onFermer, fait }: { liste: Liste; onFermer: () => void; fait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState(liste.nom);
  const [limite, setLimite] = useState(liste.heureLimite ?? "");
  const [erreur, setErreur] = useState<string>();
  return (
    <FenetreAgir titre="Modifier la liste" bouton="Enregistrer" onFermer={onFermer} faire={async () => {
      if (!nom.trim()) { setErreur("Donnez un nom à la liste."); return false; }
      await api("PATCH", `${base}/taches/listes/${liste.id}`, { nom, heureLimite: limite || null }); await fait();
    }}>
      <Champ id="liste-nom" libelle="Nom de la liste" valeur={nom} onChange={(v) => { setNom(v); setErreur(undefined); }} erreur={erreur} autoComplete="off" />
      <Champ id="liste-limite" libelle="À finir avant" type="time" valeur={limite} onChange={setLimite} aide="Laissez vide si la liste n’a pas d’heure limite. Passé cette heure, ce qui reste est en retard." />
    </FenetreAgir>
  );
}

/** Créer ou modifier une tâche : pour une personne, un poste ou toute l'équipe ; une fois ou qui revient. */
function FenetreTache({ tache, listeId, listes, onFermer, fait }: { tache?: Tache; listeId?: string; listes: Liste[]; onFermer: () => void; fait: (message: string) => Promise<void> }) {
  const { base } = useEtablissement();
  // les personnes de l'équipe ; si l'Équipe ne répond pas, la tâche peut encore aller à un poste ou à tous
  const [equipe] = useCharge(() => api<Fiche[]>("GET", `${base}/equipe`).catch(() => [] as Fiche[]), [base]);
  const fiches = equipe.phase === "pret" ? equipe.donnees.filter((f) => !f.parti) : [];
  const [titre, setTitre] = useState(tache?.titre ?? "");
  const [detail, setDetail] = useState(tache?.detail ?? "");
  const [liste, setListe] = useState(tache?.listeId ?? listeId ?? "");
  const [pour, setPour] = useState<string>(tache?.ficheId ? "personne" : tache?.poste ? "poste" : "tous");
  const [ficheId, setFicheId] = useState(tache?.ficheId ?? "");
  const [poste, setPoste] = useState(tache?.poste ?? "");
  const [recurrence, setRecurrence] = useState<string>(tache?.recurrence ?? (listeId ? "jour" : "une-fois"));
  const [date, setDate] = useState(aujourdhui());
  const [jourSem, setJourSem] = useState("1");
  const [jourMois, setJourMois] = useState("1");
  const [limite, setLimite] = useState(tache?.heureLimite ?? "");
  const [erreurs, setErreurs] = useState<{ titre?: string; pour?: string }>({});
  const postes = [...new Set(fiches.map((f) => f.poste).filter((p): p is string => !!p))];

  const enregistrer = async () => {
    const e: typeof erreurs = {};
    if (!titre.trim()) e.titre = "Dites ce qu’il faut faire : « Relever les températures des frigos », par exemple.";
    if (pour === "personne" && !ficheId) e.pour = "Choisissez la personne.";
    if (pour === "poste" && !poste.trim()) e.pour = "Indiquez le poste : Salle, Cuisine, Bar…";
    setErreurs(e);
    if (e.titre || e.pour) return false;
    const quand = { recurrence, ...(recurrence === "une-fois" && { date }), ...(recurrence === "semaine" && { jourSemaine: Number(jourSem) }), ...(recurrence === "mois" && { jourMois: Math.min(31, Math.max(1, Number(jourMois) || 1)) }) };
    const corps = { titre, detail, ficheId: pour === "personne" ? ficheId : null, poste: pour === "poste" ? poste : null };
    if (tache) {
      // le serveur ne renvoie ni le jour ni la date d'une tâche qui revient : on ne les change que si la personne a touché à « Revient »
      await api("PATCH", `${base}/taches/taches/${tache.id}`, { ...corps, ...(recurrence !== tache.recurrence && quand), ...(limite !== (tache.heureLimite ?? "") && { heureLimite: limite || null }) });
      await fait("La tâche est modifiée.");
    } else {
      await api("POST", `${base}/taches/taches`, { ...corps, ...quand, listeId: liste || null, heureLimite: limite || null });
      await fait(`« ${titre.trim()} » est ajoutée.`);
    }
  };
  return (
    <FenetreAgir titre={tache ? "Modifier la tâche" : "Ajouter une tâche"} bouton={tache ? "Enregistrer" : "Ajouter la tâche"} faire={enregistrer} onFermer={onFermer}>
      <Champ id="tache-titre" libelle="Ce qu’il faut faire" valeur={titre} onChange={(v) => { setTitre(v); setErreurs({}); }} erreur={erreurs.titre} placeholder="Relever les températures des frigos" autoComplete="off" />
      <Champ id="tache-detail" libelle="Précision" valeur={detail} onChange={setDetail} placeholder="Facultatif" autoComplete="off" />
      {!tache && listes.length > 0 && <Choix id="tache-liste" libelle="Dans une liste" valeur={liste} onChange={setListe} options={[["", "Aucune liste"], ...listes.map((l): [string, string] => [l.id, l.nom])]} />}
      <Choix id="tache-pour" libelle="Pour qui" valeur={pour} onChange={(v) => { setPour(v); setErreurs({}); }} options={[["tous", "Toute l’équipe"], ["personne", "Une personne"], ["poste", "Un poste"]]} />
      {pour === "personne" && <Choix id="tache-personne" libelle="Personne" valeur={ficheId} onChange={(v) => { setFicheId(v); setErreurs({}); }} options={[["", "Choisir"], ...fiches.map((f): [string, string] => [f.id, f.nom])]} aide={erreurs.pour} />}
      {pour === "poste" && <>
        <Champ id="tache-poste" libelle="Poste" valeur={poste} onChange={(v) => { setPoste(v); setErreurs({}); }} erreur={erreurs.pour} placeholder="Salle, Cuisine, Bar…" list="tache-postes" autoComplete="off" />
        <datalist id="tache-postes">{postes.map((p) => <option key={p} value={p} />)}</datalist>
      </>}
      <Choix id="tache-recurrence" libelle="Revient" valeur={recurrence} onChange={setRecurrence} options={RECURRENCES} />
      {recurrence === "une-fois" && (!tache || tache.recurrence !== "une-fois") && <Champ id="tache-date" libelle="À faire le" type="date" valeur={date} onChange={setDate} />}
      {recurrence === "semaine" && (!tache || tache.recurrence !== "semaine") && <Choix id="tache-jour" libelle="Quel jour" valeur={jourSem} onChange={setJourSem} options={JOURS.map((j, n): [string, string] => [String(n + 1), majuscule(j)])} />}
      {recurrence === "mois" && (!tache || tache.recurrence !== "mois") && <Champ id="tache-jour-mois" libelle="Quel jour du mois" type="number" min={1} max={31} inputMode="numeric" valeur={jourMois} onChange={setJourMois} aide="Dans un mois plus court, la tâche tombe le dernier jour." />}
      <Champ id="tache-limite" libelle="À faire avant" type="time" valeur={limite} onChange={setLimite} aide="Facultatif. Passé cette heure, la tâche est en retard." />
    </FenetreAgir>
  );
}
