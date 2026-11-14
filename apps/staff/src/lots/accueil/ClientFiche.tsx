/** La fiche d'un client (A33) : coordonnées, ce qu'il faut savoir, notes, accords, visites. Fusion, export et effacement en fenêtre. */
import { ecrireMontant } from "@feedy/core";
import { CalendarDays, CircleX, Download, Hourglass, Mail, Merge, Pencil, Phone, Search, Trash2, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { MenuActions } from "../../ecrans/CarteListe";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { FenetreFiche } from "./Clients";
import { EchecAccueil, Refus } from "./commun";
import { type Accord, type ClientFiche as Fiche, type ClientLigne, couverts, dateEcrite, initiales, pastelDe, pluriel, type Visite } from "./formes";

const SOURCES: Record<string, string> = { equipe: "noté par l’équipe", "reservation-en-ligne": "donné à la réservation en ligne", "file-d-attente": "donné à l’inscription dans la file" };
const ETATS: Record<string, [string, "" | "positive" | "alert" | "warning"]> = {
  "reservation:confirmee": ["À venir", ""], "reservation:arrivee": ["Venu", "positive"], "reservation:absente": ["Absent", "alert"], "reservation:annulee": ["Annulée", ""], "reservation:en-attente": ["Liste d’attente", "warning"],
  "file-d-attente:installee": ["Installé", "positive"], "file-d-attente:annulee": ["Parti avant son tour", ""], "file-d-attente:expiree": ["Délai dépassé", "warning"], "file-d-attente:en-attente": ["Dans la file", ""], "file-d-attente:prevenue": ["Prévenu", ""],
};
type Ouverte = null | "modifier" | "fusionner" | "effacer";

export function ClientFiche() {
  const { ficheId } = useParams();
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [etat, recharger] = useCharge(() => api<Fiche>("GET", `${base}/clients/${ficheId}`).catch((e) => { if (e instanceof ErreurApi && (e.statut === 404 || e.statut === 400)) return null; throw e; }), [base, ficheId]);
  const [ouverte, setOuverte] = useState<Ouverte>(null);
  const [note, setNote] = useState("");
  const [occupe, setOccupe] = useState<string | null>(null);
  const fil = <Link to="/clients">Clients</Link>;

  if (etat.phase === "erreur") return <><Tete titre="Clients" /><EchecAccueil erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return (
    <>
      <Tete titre="Fiche du client" sous={fil} />
      <div className="st-col st-bloc" role="status" aria-label="Chargement de la fiche">{[0, 1, 2, 3].map((n) => <span className="fd-skeleton ac-h-champ" key={n} aria-hidden="true" />)}</div>
    </>
  );
  const f = etat.donnees;
  if (!f) return (
    <>
      <Tete titre="Fiche introuvable" sous={fil} />
      <Vide icone={CircleX} pastel={6} titre="Cette fiche n’existe plus" actions={<Link className="fd-btn fd-btn--inline" to="/clients">Revenir aux clients</Link>}>Elle a peut-être été fusionnée avec une autre, ou effacée à la demande du client.</Vide>
    </>
  );
  const peutModifier = peut("clients.modifier"), peutDonnees = peut("clients.donnees");

  const agir = async (cle: string, fn: () => Promise<void>) => {
    setOccupe(cle);
    try { await fn(); await recharger(); } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  const ajouterNote = () => agir("note", async () => { await api("POST", `${base}/clients/${f.id}/notes`, { texte: note.trim() }); setNote(""); dire("La note est ajoutée."); });
  const consentir = (canal: "email" | "sms", accord: boolean) => agir(canal, async () => {
    await api("PUT", `${base}/clients/${f.id}/consentements/${canal}`, { accord });
    dire(accord ? `L’accord est noté : ${f.nom} peut recevoir des ${canal === "email" ? "e-mails" : "SMS"}.` : `Le refus est noté : ${f.nom} ne recevra plus de ${canal === "email" ? "e-mails" : "SMS"}.`);
  });
  /** Remet au client tout ce que le restaurant garde sur lui : un fichier à lui transmettre. */
  const exporter = () => agir("export", async () => {
    const donnees = await api<unknown>("GET", `${base}/clients/${f.id}/export`);
    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(new Blob([JSON.stringify(donnees, null, 2)], { type: "application/json" }));
    lien.download = `donnees-${f.nom.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "client"}.json`;
    lien.click();
    setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
    dire("Le fichier de ses données est téléchargé. Vous pouvez le lui transmettre.");
  });

  const accord = (canal: "email" | "sms", titre: string, a: Accord | null, coordonnee: string | null) => (
    <label className="fd-setting ac-accord">
      <span className="st-setting-texte"><b>{titre}</b>
        <span className="fd-caption">{!coordonnee ? `Pas ${canal === "email" ? "d’e-mail" : "de téléphone"} sur la fiche.` : a ? `${a.accord ? "Accord" : "Refus"} du ${dateEcrite(a.le)}, ${SOURCES[a.source] ?? a.source}.` : "Aucun accord : rien ne lui est envoyé par ce moyen."}</span></span>
      <input className="fd-switch" type="checkbox" role="switch" checked={!!a?.accord} disabled={!peutModifier || occupe === canal} onChange={(e) => void consentir(canal, e.target.checked)} />
    </label>
  );
  const visite = (v: Visite) => {
    const [mot, sorte] = ETATS[`${v.sorte}:${v.etat}`] ?? [v.etat, ""];
    return (
      <div className="fd-row ac-ligne" role="listitem" key={`${v.sorte}-${v.id}`}>
        <span className="fd-badge" data-pastel={v.sorte === "reservation" ? 5 : 3} aria-hidden="true"><Ic i={v.sorte === "reservation" ? CalendarDays : Hourglass} /></span>
        <span className="fd-row-main">
          <span className="fd-row-title ac-souple">{v.sorte === "reservation" ? "Réservation" : "File d’attente"}, {couverts(v.couverts)}<span className={`fd-tag${sorte ? ` fd-tag--${sorte}` : ""}`}>{mot}</span></span>
          <span className="fd-row-sub">Le {dateEcrite(v.le)}{v.origine === "en-ligne" ? ", réservée en ligne" : v.origine === "client" ? ", inscrit par le code" : ""}</span>
        </span>
        {v.depense !== null && <span className="fd-row-end">{ecrireMontant(v.depense)}</span>}
      </div>
    );
  };

  return (
    <>
      <Tete titre={f.nom || "Sans nom"} sous={fil}>
        {peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setOuverte("modifier")}><Ic i={Pencil} />Modifier</button>}
        {(peutModifier || peutDonnees) && (
          <MenuActions nom={`la fiche de ${f.nom}`}>
            {(fermer) => (
              <>
                <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutModifier} onClick={() => { fermer(); setOuverte("fusionner"); }}><Ic i={Merge} />Fusionner avec une autre fiche</button>
                <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutDonnees} onClick={() => { fermer(); void exporter(); }}><Ic i={Download} />Exporter ses données</button>
                <div className="fd-menu-sep" role="separator" />
                <button type="button" className="fd-menu-item is-danger" role="menuitem" disabled={!peutDonnees} onClick={() => { fermer(); setOuverte("effacer"); }}><Ic i={Trash2} />Effacer ses données</button>
              </>
            )}
          </MenuActions>
        )}
      </Tete>

      <div className="st-cols">
        <div className="st-col st-col--large">
          <section className="st-col" aria-label="Coordonnées">
            <div className="st-line ac-identite">
              <span className="fd-avatar ac-avatar" data-pastel={pastelDe(f.nom)} aria-hidden="true">{initiales(f.nom)}</span>
              <div className="st-col ac-serre">
                <span className="ac-coordonnee"><Ic i={Phone} />{f.telephone ?? "Pas de téléphone"}</span>
                <span className="ac-coordonnee"><Ic i={Mail} />{f.email ?? "Pas d’e-mail"}</span>
              </div>
            </div>
            {f.etiquettes.length > 0 && <div className="st-line st-line--serre" aria-label="Étiquettes">{f.etiquettes.map((e) => <span className="fd-tag" key={e}>{e}</span>)}</div>}
            {f.allergies && <div className="fd-banner fd-banner--alert"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Allergie : {f.allergies}</b><span>Elle est rappelée à la réservation et à l’arrivée du client.</span></div></div>}
            {f.signale && <div className="fd-banner fd-banner--warning"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Client signalé : {f.absences} absences</b><span>Il n’est pas venu à plusieurs réservations. Pensez à confirmer avec lui par téléphone.</span></div></div>}
            <div><div className="fd-label">Préférences</div><p className="ac-texte">{f.preferences ?? "Aucune préférence notée."}</p></div>
          </section>

          <section aria-label="Notes de l’équipe">
            <h2 className="fd-section-title st-bloc-titre">Notes de l’équipe</h2>
            {peutModifier && (
              <form className="st-col ac-serre" onSubmit={(e) => { e.preventDefault(); if (note.trim()) void ajouterNote(); }}>
                <label className="fd-sr" htmlFor="ac-note">Nouvelle note</label>
                <textarea className="fd-input" id="ac-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ce que l’équipe doit savoir la prochaine fois" />
                <Bouton type="submit" classe="fd-btn--small st-debut" occupe={occupe === "note"} disabled={!note.trim()}>Ajouter la note</Bouton>
              </form>
            )}
            {f.notes.length === 0 ? <p className="fd-caption st-note">Aucune note pour le moment.</p> : (
              <div role="list" className="st-bloc">
                {f.notes.map((n) => (
                  <div className="fd-row ac-ligne" role="listitem" key={n.id}>
                    <span className="fd-row-main"><span className="ac-texte">{n.texte}</span><span className="fd-row-sub">Le {dateEcrite(n.le)}</span></span>
                    {peutModifier && <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer la note du ${dateEcrite(n.le)}`} disabled={occupe === n.id}
                      onClick={() => void agir(n.id, async () => { await api("DELETE", `${base}/clients/${f.id}/notes/${n.id}`); dire("La note est retirée."); })}><Ic i={X} /></button>}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section aria-label="Visites">
            <div className="fd-section-header"><h2>Visites</h2><span className="fd-caption">Fiche créée le {dateEcrite(f.creeLe)}</span></div>
            {f.historique.length === 0 ? <p className="fd-caption st-note">Ce client n’a encore ni réservé, ni attendu une table.</p> : <div role="list">{f.historique.map(visite)}</div>}
          </section>
        </div>

        <aside className="st-col" aria-label="Chiffres et accords">
          <div className="fd-card st-col ac-serre">
            <h2 className="fd-card-title">En bref</h2>
            <div className="fd-sum"><span>Visites</span><b>{f.visites}</b></div>
            <div className="fd-sum"><span>Absences</span><b>{f.absences}</b></div>
            <div className="fd-sum"><span>Dépenses</span><b>{ecrireMontant(f.depenses)}</b></div>
          </div>
          <div className="fd-card">
            <h2 className="fd-card-title">Accords</h2>
            <p className="fd-caption ac-nu">Rien n’est envoyé à un client sans son accord, moyen par moyen.</p>
            {accord("email", "E-mails", f.consentements.email, f.email)}
            {accord("sms", "SMS", f.consentements.sms, f.telephone)}
            {f.consentements.historique.length > 0 && (
              <details className="ac-details">
                <summary className="st-lien">Historique des accords ({f.consentements.historique.length})</summary>
                <ul className="ac-liste">{f.consentements.historique.map((a, n) => <li key={n}>{a.canal === "email" ? "E-mails" : "SMS"} : {a.accord ? "accord" : "refus"} du {dateEcrite(a.le)}, {SOURCES[a.source] ?? a.source}</li>)}</ul>
              </details>
            )}
          </div>
        </aside>
      </div>

      {ouverte === "modifier" && <FenetreFiche fiche={f} onFermer={() => setOuverte(null)} onFaite={async () => { setOuverte(null); await recharger(); dire("La fiche est enregistrée."); }} />}
      {ouverte === "fusionner" && <FenetreFusion fiche={f} onFermer={() => setOuverte(null)} onFaite={async (autre) => { setOuverte(null); await recharger(); dire(`Les deux fiches n’en font plus qu’une : celle de ${f.nom || autre.nom}.`); }} />}
      {ouverte === "effacer" && <FenetreEffacer fiche={f} onFermer={() => setOuverte(null)} onFaite={() => { dire(`Les données de ${f.nom} sont effacées.`); aller("/clients"); }} />}
    </>
  );
}

/** Fusionner deux fiches en double : celle qu'on regarde reste, l'autre disparaît. */
function FenetreFusion({ fiche, onFermer, onFaite }: { fiche: Fiche; onFermer: () => void; onFaite: (autre: ClientLigne) => void }) {
  const { base } = useEtablissement();
  const [saisie, setSaisie] = useState("");
  const [trouves, setTrouves] = useState<ClientLigne[] | null>(null);
  const [choix, setChoix] = useState<ClientLigne | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    const q = saisie.trim();
    if (q.length < 2) { setTrouves(null); return; }
    let vivant = true;
    const m = setTimeout(() => {
      api<ClientLigne[]>("GET", `${base}/clients?recherche=${encodeURIComponent(q)}`).then((cs) => { if (vivant) setTrouves(cs.filter((c) => c.id !== fiche.id).slice(0, 6)); }, (e) => { if (vivant) { setTrouves([]); setRefus(messageDe(e)); } });
    }, 250);
    return () => { vivant = false; clearTimeout(m); };
  }, [base, saisie, fiche.id]);
  const valider = async () => {
    if (!choix) { setRefus("Cherchez puis choisissez la fiche en double."); return; }
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/clients/${fiche.id}/fusion`, { doublonId: choix.id }); onFaite(choix); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Fusionner deux fiches" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe} disabled={!choix}>Fusionner les deux fiches</Bouton></>}>
      <p>La fiche de {fiche.nom || "ce client"} est gardée. Elle reçoit les coordonnées, les accords, les notes et les visites de l’autre fiche, qui disparaît. Une fusion ne s’annule pas.</p>
      <label className="fd-field-label" htmlFor="ac-fusion-q">L’autre fiche de la même personne</label>
      <div className="st-search ac-search-large"><Ic i={Search} /><input id="ac-fusion-q" type="search" value={saisie} onChange={(e) => { setSaisie(e.target.value); setChoix(null); setRefus(null); }} placeholder="Nom, téléphone ou e-mail" autoComplete="off" autoFocus /></div>
      {trouves !== null && (trouves.length === 0 ? <p>Aucune autre fiche ne correspond.</p> : (
        <div role="group" aria-label="Fiches trouvées">
          {trouves.map((c) => (
            <button type="button" className={`fd-row${choix?.id === c.id ? " is-selected" : ""}`} key={c.id} aria-pressed={choix?.id === c.id} onClick={() => { setChoix(c); setRefus(null); }}>
              <span className="fd-avatar" data-pastel={pastelDe(c.nom)} aria-hidden="true">{initiales(c.nom)}</span>
              <span className="fd-row-main"><span className="fd-row-title">{c.nom || "Sans nom"}</span><span className="fd-row-sub">{[c.telephone, c.email].filter(Boolean).join(", ") || "Sans coordonnées"}, {pluriel(c.visites, "visite", "visites")}</span></span>
            </button>
          ))}
        </div>
      ))}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

/** Effacer les données d'un client, à sa demande. La fenêtre dit ce qui disparaît et ce qui reste. */
function FenetreEffacer({ fiche, onFermer, onFaite }: { fiche: Fiche; onFermer: () => void; onFaite: () => void }) {
  const { base } = useEtablissement();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("DELETE", `${base}/clients/${fiche.id}`); onFaite(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Effacer les données de ${fiche.nom || "ce client"} ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne rien effacer</Bouton><Bouton type="submit" occupe={occupe}>Effacer ses données</Bouton></>}>
      <p>À faire quand le client vous le demande. Cela ne s’annule pas.</p>
      <div><div className="fd-label">Ce qui est effacé</div>
        <ul className="ac-liste"><li>Son nom, son téléphone et son e-mail</li><li>Ses allergies, ses préférences et ses étiquettes</li><li>Les notes de l’équipe et ses accords</li><li>Son nom et ses demandes sur ses anciennes réservations</li></ul></div>
      <div><div className="fd-label">Ce qui est gardé</div>
        <ul className="ac-liste"><li>Ses visites passées, sans nom : la date, le nombre de couverts et le montant, pour vos chiffres</li></ul></div>
      <p>S’il a une réservation à venir, annulez-la d’abord. Pour lui remettre une copie avant d’effacer, choisissez « Exporter ses données ».</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
