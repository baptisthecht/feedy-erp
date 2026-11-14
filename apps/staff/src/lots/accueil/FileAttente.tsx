/** File d'attente (A16), pensée pour la tablette de l'accueil : qui attend, qui est prévenu, quelles tables sont libres. */
import { BellRing, Check, Hourglass, Info, Plus, Settings, Table2, UserRound, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api, messageDe } from "../../api";
import { MenuActions } from "../../ecrans/CarteListe";
import { Confirmer } from "../../ecrans/reglages/commun";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useDire } from "../../outils";
import { Compteur, HorsConnexion, Squelette, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { useEtablissement, useSession } from "../../session";
import { Adresse, Case, EchecAccueil, Refus, Signaux } from "./commun";
import { couverts, type FileVue, type Inscription, pluriel } from "./formes";

type Ouverte = null | { sorte: "inscrire" } | { sorte: "reglages" } | { sorte: "table" | "retirer"; i: Inscription };
const attenteEcrite = (i: Inscription) => i.attenteEstimee === null ? "attente impossible à estimer pour le moment" : i.attenteEstimee === 0 ? "une table est libre" : `environ ${i.attenteEstimee} min d’attente`;

export function FileAttente() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [ouverte, setOuverte] = useState<Ouverte>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [maintenant, setMaintenant] = useState(() => Date.now());
  const { etat, recharger, horsLigne } = useVivant(() => api<FileVue>("GET", `${base}/file-d-attente`), [base]);
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, (m) => { if (m.type.startsWith("file-d-attente.") || m.type.startsWith("plan-de-salle.") || m.type === "reconnecte") bientot(); });
  // les minutes passent : les attentes et les délais changent sans qu'aucun message n'arrive
  useEffect(() => { const m = setInterval(() => { setMaintenant(Date.now()); void recharger(); }, 30000); return () => clearInterval(m); }, [recharger]);
  const peutGerer = peut("file-d-attente.gerer");

  if (etat.phase === "erreur") return <><Tete titre="File d’attente" /><EchecAccueil erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre="File d’attente" sous="Chargement de la file" /><div className="st-bloc"><Squelette lignes={4} nom="Chargement de la file" /></div></>;
  const f = etat.donnees;

  const agir = async (i: Inscription, fn: () => Promise<void>) => {
    setEnCours(i.id);
    try { await fn(); } catch (e) { dire(messageDe(e), { alerte: true }); } finally { await recharger(); setEnCours(null); }
  };
  const prevenir = (i: Inscription) => agir(i, async () => {
    const apres = await api<Inscription>("POST", `${base}/file-d-attente/${i.id}/prevenir`, {});
    dire(`${i.nom} est prévenu : table ${apres.table?.nom ?? ""}.${i.telephone ? "" : " Sans téléphone, appelez-le à voix haute."}`);
  });
  const installer = (i: Inscription) => agir(i, async () => {
    await api("POST", `${base}/file-d-attente/${i.id}/installer`);
    dire(`${i.nom} est à table${i.table ? `, table ${i.table.nom}` : ""}.`);
  });
  const reste = (i: Inscription) => { const m = i.expireLe ? Math.ceil((new Date(i.expireLe).getTime() - maintenant) / 60000) : 0; return m > 0 ? `encore ${m} min pour se présenter` : "délai dépassé, la table passe au suivant"; };

  const menu = (i: Inscription) => (
    <MenuActions nom={`${i.nom}`}>
      {(fermer) => (
        <>
          {i.etat === "en-attente" && <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); setOuverte({ sorte: "table", i }); }}><Ic i={Table2} />Prévenir pour une table précise</button>}
          {i.etat === "en-attente" && <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); void installer(i); }}><Ic i={Check} />Installer tout de suite</button>}
          {i.client && peut("clients.voir") && <Link className="fd-menu-item" role="menuitem" to={`/clients/${i.client.id}`}><Ic i={UserRound} />Ouvrir la fiche du client</Link>}
          <div className="fd-menu-sep" role="separator" />
          <button type="button" className="fd-menu-item is-danger" role="menuitem" disabled={!peutGerer} onClick={() => { fermer(); setOuverte({ sorte: "retirer", i }); }}><Ic i={X} />Retirer de la file</button>
        </>
      )}
    </MenuActions>
  );
  const ligne = (i: Inscription) => (
    <div className="fd-row ac-ligne" role="listitem" key={i.id}>
      {i.etat === "prevenue"
        ? <span className="fd-badge" data-pastel="1" aria-hidden="true"><Ic i={BellRing} /></span>
        : <span className="fd-badge fd-num ac-place" data-pastel="5" role="img" aria-label={`Place ${i.position}`}>{i.position}</span>}
      <span className="fd-row-main">
        <span className="fd-row-title ac-souple">{i.nom}{i.etat === "prevenue" && <span className="fd-tag fd-tag--positive"><Ic i={BellRing} />Table {i.table?.nom} prête</span>}</span>
        <span className="fd-row-sub ac-souple">
          {couverts(i.couverts)}, {i.etat === "prevenue" ? reste(i) : `attend depuis ${i.depuis} min, ${attenteEcrite(i)}`}
          {i.telephone ? `, ${i.telephone}` : ", sans téléphone"}{i.origine === "client" ? ", inscrit par le code" : ""}
        </span>
        <Signaux client={i.client} />
      </span>
      <span className="st-line ac-actions">
        {i.etat === "prevenue"
          ? <Bouton classe="fd-btn--small" occupe={enCours === i.id} disabled={!peutGerer} onClick={() => void installer(i)}><Ic i={Check} />Installer</Bouton>
          : <Bouton classe="fd-btn--small" occupe={enCours === i.id} disabled={!peutGerer} onClick={() => void prevenir(i)}><Ic i={BellRing} />Prévenir</Bouton>}
        {menu(i)}
      </span>
    </div>
  );

  const total = f.attente.length + f.prevenus.length;
  const sous = total === 0 ? "Personne n’attend" : [f.attente.length ? pluriel(f.attente.length, "groupe attend", "groupes attendent") : "", f.prevenus.length ? pluriel(f.prevenus.length, "prévenu", "prévenus") : ""].filter(Boolean).join(", ");
  return (
    <>
      <Tete titre="File d’attente" sous={sous}>
        <TempsReel coupe={coupe && !horsLigne} />
        {peutGerer && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setOuverte({ sorte: "inscrire" })}><Ic i={Plus} />Inscrire un groupe</button>}
      </Tete>
      {horsLigne && <HorsConnexion>La file affichée n’est peut-être plus à jour. Elle se rechargera au retour du réseau.</HorsConnexion>}
      {!peutGerer && <div className="fd-banner st-banner"><Ic i={Info} /><div className="fd-banner-main"><b>Vous pouvez lire la file, pas la modifier.</b><span>Pour inscrire ou installer un groupe, demandez ce droit au gérant.</span></div></div>}

      <div className="st-cols">
        <div className="st-col ac-file">
          {total === 0 ? (
            <Vide icone={Hourglass} pastel={5} titre="Personne dans la file"
              actions={peutGerer && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setOuverte({ sorte: "inscrire" })}><Ic i={Plus} />Inscrire un groupe</button>}>
              Quand un groupe arrive sans réservation, inscrivez-le ici. Vos clients peuvent aussi s’inscrire eux-mêmes en scannant le code de l’entrée.
            </Vide>
          ) : <>
            {f.prevenus.length > 0 && (
              <section aria-label="Clients prévenus">
                <div className="fd-day ac-day-haut"><span>Prévenus, leur table est tenue</span><span>{pluriel(f.prevenus.length, "groupe", "groupes")}</span></div>
                <div role="list">{f.prevenus.map(ligne)}</div>
              </section>
            )}
            <section aria-label="Clients en attente">
              <div className="fd-day ac-day-haut"><span>En attente, dans l’ordre d’arrivée</span><span>{pluriel(f.attente.length, "groupe", "groupes")}</span></div>
              {f.attente.length ? <div role="list">{f.attente.map(ligne)}</div> : <p className="fd-caption st-note">Tous les groupes sont prévenus.</p>}
            </section>
          </>}
        </div>

        <aside className="st-col" aria-label="Salle et réglages">
          <div className="fd-card st-col ac-serre">
            <h2 className="fd-card-title">Tables libres</h2>
            {f.tablesLibres.length
              ? <div className="st-line st-line--serre">{f.tablesLibres.map((t) => <span className="fd-tag ac-tag-table" key={t.id}>Table {t.nom}, {t.places} places</span>)}</div>
              : <p className="fd-caption ac-nu">Aucune table n’est libre. Le premier groupe sera prévenu dès qu’une table de sa taille se libère.</p>}
          </div>
          <div className="fd-card st-col ac-serre">
            <h2 className="fd-card-title">Aujourd’hui</h2>
            <div className="fd-sum"><span>Groupes installés</span><b>{f.aujourdhui.installes}</b></div>
            <div className="fd-sum"><span>Partis avant leur tour</span><b>{f.aujourdhui.annules}</b></div>
            <div className="fd-sum"><span>Délais dépassés</span><b>{f.aujourdhui.expires}</b></div>
          </div>
          <div className="fd-card st-col ac-serre">
            <h2 className="fd-card-title">Code à afficher à l’entrée</h2>
            <p className="fd-caption ac-nu">Mettez cette adresse dans un code QR, à l’entrée. Vos clients s’inscrivent et suivent leur place depuis leur téléphone.</p>
            <Adresse chemin="/file-d-attente/adresse" bouton="Copier l’adresse" />
          </div>
          {peut("etablissements.modifier") && <button type="button" className="st-lien ac-lien-icone st-debut" onClick={() => setOuverte({ sorte: "reglages" })}><Ic i={Settings} />Réglages de la file</button>}
        </aside>
      </div>

      {ouverte?.sorte === "inscrire" && <FenetreInscrire onFermer={() => setOuverte(null)} onFaite={async (i) => {
        setOuverte(null); await recharger();
        dire(i.etat === "prevenue" ? `${i.nom} : une table est libre, table ${i.table?.nom ?? ""}.` : `${i.nom} est dans la file, à la place ${i.position}${i.attenteEstimee ? `. Attente estimée : ${i.attenteEstimee} min` : ""}.`);
      }} />}
      {ouverte?.sorte === "table" && <FenetreTableLibre i={ouverte.i} libres={f.tablesLibres} onFermer={() => setOuverte(null)} onFaite={async (i) => { setOuverte(null); await recharger(); dire(`${i.nom} est prévenu : table ${i.table?.nom ?? ""}.`); }} />}
      {ouverte?.sorte === "retirer" && (
        <Confirmer titre={`Retirer ${ouverte.i.nom} de la file ?`} bouton="Retirer de la file" onFermer={() => setOuverte(null)}
          faire={async () => { const i = ouverte.i; await api("DELETE", `${base}/file-d-attente/${i.id}`); await recharger(); dire(`${i.nom} n’est plus dans la file.`); }}>
          {couverts(ouverte.i.couverts)}. Sa place est perdue : s’il revient, il faudra l’inscrire à nouveau, en fin de file.{ouverte.i.etat === "prevenue" ? " La table qui lui était tenue est proposée au groupe suivant." : ""}
        </Confirmer>
      )}
      {ouverte?.sorte === "reglages" && <FenetreReglages onFermer={() => setOuverte(null)} />}
    </>
  );
}

/** Inscrire un groupe qui arrive : un nom et un nombre de couverts suffisent. */
function FenetreInscrire({ onFermer, onFaite }: { onFermer: () => void; onFaite: (i: Inscription) => void }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState("");
  const [nombre, setNombre] = useState(2);
  const [telephone, setTelephone] = useState("");
  const [accordSms, setAccordSms] = useState(false);
  const [erreurNom, setErreurNom] = useState<string>();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!nom.trim()) { setErreurNom("Indiquez un nom, pour pouvoir appeler le groupe."); document.getElementById("ac-f-nom")?.focus(); return; }
    setOccupe(true); setRefus(null);
    try { onFaite(await api<Inscription>("POST", `${base}/file-d-attente`, { nom: nom.trim(), couverts: nombre, telephone: telephone.trim() || null, ...(telephone.trim() && { accordSms }) })); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Inscrire un groupe" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Inscrire dans la file</Bouton></>}>
      <Champ id="ac-f-nom" libelle="Nom" valeur={nom} onChange={(v) => { setNom(v); setErreurNom(undefined); }} erreur={erreurNom} autoComplete="off" autoFocus />
      <div className="fd-setting"><span className="st-setting-texte"><b>Combien de couverts ?</b></span>
        <Compteur valeur={nombre} max={60} onChange={setNombre} moins="Un couvert de moins" plus="Un couvert de plus" /></div>
      <Champ id="ac-f-tel" libelle="Téléphone" type="tel" inputMode="tel" valeur={telephone} onChange={setTelephone} autoComplete="off" aide="Facultatif. Sans téléphone, le groupe sera appelé à voix haute." />
      <Case coche={accordSms && !!telephone.trim()} disabled={!telephone.trim()} onChange={setAccordSms}>Le client accepte d’être prévenu par SMS quand sa table est prête</Case>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

/** Prévenir un groupe pour une table que l'équipe choisit. */
function FenetreTableLibre({ i, libres, onFermer, onFaite }: { i: Inscription; libres: FileVue["tablesLibres"]; onFermer: () => void; onFaite: (i: Inscription) => void }) {
  const { base } = useEtablissement();
  const [choix, setChoix] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!choix) { setRefus("Choisissez une table."); return; }
    setOccupe(true); setRefus(null);
    try { onFaite(await api<Inscription>("POST", `${base}/file-d-attente/${i.id}/prevenir`, { tableId: choix })); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Prévenir ${i.nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe} disabled={!libres.length}>Prévenir pour cette table</Bouton></>}>
      <p>{couverts(i.couverts)}. La table choisie lui est tenue le temps du délai. {i.telephone ? "Un SMS part s’il a donné son accord." : "Sans téléphone, appelez-le à voix haute."}</p>
      {libres.length === 0 ? <p>Aucune table n’est libre pour le moment.</p>
        : <div className="fd-pills" role="group" aria-label="Table libre">{libres.map((t) => (
            <button type="button" className="fd-pill st-cible" key={t.id} aria-pressed={choix === t.id} onClick={() => { setChoix(t.id); setRefus(null); }}>Table {t.nom}, {t.places} places</button>
          ))}</div>}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

/** Les deux réglages de la file : le délai pour se présenter et la taille maximale d'un groupe (« reglages.fileAttente »). */
function FenetreReglages({ onFermer }: { onFermer: () => void }) {
  const { etablissement, base } = useEtablissement();
  const { rafraichir } = useSession();
  const dire = useDire();
  const r = (etablissement.reglages.fileAttente ?? {}) as { delaiMinutes?: unknown; groupeMax?: unknown };
  const [delai, setDelai] = useState(String(typeof r.delaiMinutes === "number" ? r.delaiMinutes : 10));
  const [groupe, setGroupe] = useState(String(typeof r.groupeMax === "number" ? r.groupeMax : 8));
  const [erreurs, setErreurs] = useState<{ delai?: string; groupe?: string }>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const d = Number(delai.trim()), g = Number(groupe.trim()), err: typeof erreurs = {};
    if (!/^\d+$/.test(delai.trim()) || d < 1 || d > 120) err.delai = "Indiquez un nombre de minutes entre 1 et 120.";
    if (!/^\d+$/.test(groupe.trim()) || g < 1 || g > 500) err.groupe = "Indiquez un nombre de personnes entre 1 et 500.";
    setErreurs(err);
    if (err.delai || err.groupe) return;
    setOccupe(true); setRefus(null);
    try { await api("PATCH", base, { reglages: { fileAttente: { delaiMinutes: d, groupeMax: g } } }); await rafraichir(); dire("Les réglages de la file sont enregistrés."); onFermer(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Réglages de la file" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer</Bouton></>}>
      <Champ id="ac-fr-delai" libelle="Délai pour se présenter, en minutes" inputMode="numeric" valeur={delai} onChange={(v) => { setDelai(v); setErreurs((x) => ({ ...x, delai: undefined })); }} erreur={erreurs.delai} aide="Passé ce délai, la table d’un client prévenu est proposée au suivant." autoComplete="off" />
      <Champ id="ac-fr-groupe" libelle="Taille maximale d’un groupe" inputMode="numeric" valeur={groupe} onChange={(v) => { setGroupe(v); setErreurs((x) => ({ ...x, groupe: undefined })); }} erreur={erreurs.groupe} aide="Au-delà, le groupe est invité à s’adresser à l’accueil." autoComplete="off" />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
