/** Écran 17 : l'équipe et ses droits. Qui a accès au restaurant, avec quel rôle, et ce que chaque rôle peut faire. */
import { Check, ChevronRight, Clock, Info, Lock, Plus, TriangleAlert, UserMinus, UserRoundCog, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { api, type DroitsApp, ErreurApi, type Membre, messageDe, type Role } from "../../api";
import { Bouton, Champ, enumerer, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { MenuActions } from "../CarteListe";
import { Echec, Vide } from "../Tete";
import { Cadre, Confirmer, ecrireMoment, FenetreNom, Squelette } from "./commun";

/** Ce qui se passe quand un droit est coupé, pour les droits où cela ne va pas de soi. */
const PRECISIONS: Record<string, string> = {
  "prise-de-commande.annuler-envoye": "Sinon, il faut un responsable",
  "prise-de-commande.tables-des-autres": "Sinon, seulement les siennes",
  "addition.remise": "Avec une raison, visible par le gérant",
  "addition.rouvrir": "Sinon, il faut un responsable",
  "service.voir-encaisse": "Le grand chiffre en haut de l’écran de service",
  "carte.epuiser": "Pendant le service",
};
const prenom = (nom: string) => nom.split(/\s+/)[0] ?? nom;
const personnes = (n: number) => n === 0 ? "Personne" : n === 1 ? "1 personne" : `${n} personnes`;

interface Donnees { roles: Role[]; droits: DroitsApp[]; membres: Membre[] }

export function Equipe() {
  const { etat } = useSession();
  const dire = useDire();
  const large = useLarge();
  const peutGerer = useEtablissement().peut("utilisateurs.gerer");
  const [charge, recharger] = useCharge<Donnees>(async () => {
    if (!peutGerer) return { roles: [], droits: [], membres: [] };
    const [roles, droits, membres] = await Promise.all([api<Role[]>("GET", "/roles"), api<DroitsApp[]>("GET", "/droits"), api<Membre[]>("GET", "/membres")]);
    return { roles, droits, membres };
  }, [peutGerer]);
  const [vue, setVue] = useState<"equipe" | "roles">("equipe");
  const [fenetre, setFenetre] = useState<null | { sorte: "inviter" } | { sorte: "role"; membre: Membre } | { sorte: "retirer"; membre: Membre } | { sorte: "creer-role" }>(null);
  const [roleId, setRoleId] = useState<string | null>(null);
  /** Les droits modifiés et pas encore enregistrés, rôle par rôle. */
  const [brouillons, setBrouillons] = useState<Record<string, string[]>>({});
  const [occupe, setOccupe] = useState(false);
  const moi = etat.phase === "prete" ? etat.contexte.membreId : null;
  const etablissements = etat.phase === "prete" ? etat.etablissements : [];

  const donnees = charge.phase === "pret" ? charge.donnees : null;
  const parRole = useMemo(() => {
    const m = new Map<string, Membre[]>();
    for (const x of donnees?.membres ?? []) m.set(x.roleId, [...(m.get(x.roleId) ?? []), x]);
    return m;
  }, [donnees]);

  if (!peutGerer) return (
    <Cadre onglet="equipe" titre="Équipe et droits">
      <Vide icone={Lock} pastel={8} titre="L’équipe et les droits sont réservés au gérant">Votre rôle ne permet pas d’inviter des personnes ni de régler les droits. Pour un changement, demandez-le au gérant.</Vide>
    </Cadre>
  );
  if (charge.phase === "erreur") return <Cadre onglet="equipe" titre="Équipe et droits"><Echec erreur={charge.erreur} recharger={recharger} /></Cadre>;
  if (!donnees) return <Cadre onglet="equipe" titre="Équipe et droits"><Squelette quoi="de votre équipe" /></Cadre>;

  const { roles, droits, membres } = donnees;
  const role = roles.find((r) => r.id === roleId) ?? roles.find((r) => r.cle === "serveur") ?? roles[0];
  const modifies = Object.keys(brouillons).filter((id) => { const r = roles.find((x) => x.id === id); return r && [...r.droits].sort().join() !== [...brouillons[id]!].sort().join(); });

  const enregistrerDroits = async () => {
    setOccupe(true);
    try {
      for (const id of modifies) await api("PUT", `/roles/${id}/droits`, { droits: brouillons[id] });
      await recharger();
      setBrouillons({});
      dire(modifies.length > 1 ? "Les droits de ces rôles sont enregistrés." : "Les droits de ce rôle sont enregistrés. Ils valent dès maintenant.");
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };

  const invitation = <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ sorte: "inviter" })}><Ic i={Plus} />Inviter quelqu’un</button>;
  const compte = <span className="fd-caption">{personnes(membres.length).replace("Personne", "Aucune personne")}, {roles.length} {roles.length > 1 ? "rôles" : "rôle"}</span>;
  const etatConnexion = (m: Membre) => m.invitationEnAttente ? <span className="fd-tag fd-tag--warning"><Ic i={Clock} />Invitation envoyée</span>
    : <span className="is-soft fd-caption">{m.derniereConnexion ? ecrireMoment(m.derniereConnexion) : "Jamais connecté"}</span>;
  const code = (m: Membre) => m.codeDefini ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Défini</span> : <span className="is-soft">Pas encore</span>;
  const actions = (m: Membre) => (
    <MenuActions nom={m.nom}>
      {(fermer) => (
        <>
          <button type="button" className="fd-menu-item" role="menuitem" onClick={() => { fermer(); setFenetre({ sorte: "role", membre: m }); }}><Ic i={UserRoundCog} />Changer son rôle</button>
          <div className="fd-menu-sep" role="separator" />
          <button type="button" className="fd-menu-item is-danger" role="menuitem" disabled={m.id === moi} onClick={() => { fermer(); setFenetre({ sorte: "retirer", membre: m }); }}><Ic i={UserMinus} />Retirer de l’équipe</button>
        </>
      )}
    </MenuActions>
  );

  const fenetres = (
    <>
      {fenetre?.sorte === "inviter" && (
        <FenetreInviter roles={roles} etablissements={etablissements.map((e) => ({ id: e.id, nom: e.nom }))} onFermer={() => setFenetre(null)}
          fait={async (email) => { await recharger(); dire(`L’invitation est partie à ${email}.`); }} />
      )}
      {fenetre?.sorte === "role" && (
        <FenetreRole membre={fenetre.membre} roles={roles} onFermer={() => setFenetre(null)}
          fait={async (nom) => { await recharger(); dire(`${prenom(fenetre.membre.nom)} a maintenant le rôle « ${nom} ».`); }} />
      )}
      {fenetre?.sorte === "retirer" && (
        <Confirmer titre={`Retirer ${fenetre.membre.nom} de l’équipe ?`} bouton="Retirer de l’équipe" onFermer={() => setFenetre(null)}
          faire={async () => { await api("DELETE", `/membres/${fenetre.membre.id}`); await recharger(); dire(`${prenom(fenetre.membre.nom)} n’a plus accès à votre restaurant.`); }}>
          {prenom(fenetre.membre.nom)} ne pourra plus se connecter à votre restaurant. Ce qu’il ou elle a fait reste dans l’historique.
        </Confirmer>
      )}
      {fenetre?.sorte === "creer-role" && (
        <FenetreNom titre="Créer un rôle" libelle="Nom du rôle" exemple="Ex. Chef de rang" bouton="Créer le rôle" onFermer={() => setFenetre(null)}
          faire={async (nom) => {
            const { id } = await api<{ id: string }>("POST", "/roles", { nom });
            await recharger();
            setRoleId(id);
            dire(`Le rôle « ${nom} » est créé. Il n’a encore aucun droit : réglez-les ci-dessous.`);
          }} />
      )}
    </>
  );

  if (vue === "equipe") return (
    <Cadre onglet="equipe" titre="Équipe et droits" actions={invitation}>
      <div className="st-line st-entre st-bloc">{compte}<button type="button" className="st-lien" onClick={() => setVue("roles")}>Voir les rôles</button></div>
      {membres.length === 0 ? (
        <Vide icone={Users} pastel={5} titre="Personne dans votre équipe pour l’instant" actions={invitation}>Invitez vos serveurs et votre cuisine : chacun reçoit un e-mail pour créer son mot de passe.</Vide>
      ) : large ? (
        <table className="fd-table st-table">
          <thead><tr><th><span className="fd-sr">Initiale</span></th><th>Personne</th><th>Rôle</th><th>Code personnel</th><th>Dernière connexion</th><th><span className="fd-sr">Actions</span></th></tr></thead>
          <tbody>
            {membres.map((m, n) => (
              <tr key={m.id}>
                <td className="st-cell-vignette"><span className="fd-avatar" data-pastel={(n % 8) + 1} aria-hidden="true">{m.nom.charAt(0).toUpperCase()}</span></td>
                <td><span className="is-strong">{m.nom}</span>{m.id === moi && <> <span className="fd-tag">Vous</span></>}<br /><span className="is-soft st-sous">{m.email}</span></td>
                <td><span className="fd-tag">{m.role}</span></td>
                <td>{code(m)}</td>
                <td>{etatConnexion(m)}</td>
                <td className="is-num">{actions(m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div role="list" aria-label="Équipe">
          {membres.map((m, n) => (
            <div className="fd-row st-ing" role="listitem" key={m.id}>
              <span className="fd-avatar" data-pastel={(n % 8) + 1} aria-hidden="true">{m.nom.charAt(0).toUpperCase()}</span>
              <span className="fd-row-main">
                <span className="fd-row-title">{m.nom}{m.id === moi && <span className="fd-tag">Vous</span>}</span>
                <span className="fd-row-sub">{m.email}</span>
                <span className="st-ing-tags"><span className="fd-tag">{m.role}</span>{etatConnexion(m)}<span className="fd-caption">Code personnel : {m.codeDefini ? "défini" : "pas encore"}</span></span>
              </span>
              {actions(m)}
            </div>
          ))}
        </div>
      )}
      {fenetres}
    </Cadre>
  );

  // ---------- Les rôles et leurs droits
  const gerant = role?.cle === "gerant";
  const coches = role ? brouillons[role.id] ?? role.droits : [];
  const porteurs = role ? parRole.get(role.id) ?? [] : [];
  const basculer = (cle: string, oui: boolean) => { if (role) setBrouillons((b) => ({ ...b, [role.id]: oui ? [...coches, cle] : coches.filter((d) => d !== cle) })); };
  return (
    <Cadre onglet="equipe" titre="Équipe et droits" actions={<Bouton classe="fd-btn--inline" occupe={occupe} disabled={modifies.length === 0} onClick={() => void enregistrerDroits()}>Enregistrer</Bouton>}>
      <div className="st-line st-entre st-bloc">{compte}<button type="button" className="st-lien" onClick={() => setVue("equipe")}>Revenir à l’équipe</button></div>
      <div className="st-cols st-cols--roles">
        <div>
          <h2 className="fd-section-title st-bloc-titre">Les rôles</h2>
          <div role="list" aria-label="Rôles">
            {roles.map((r) => {
              const n = (parRole.get(r.id) ?? []).length;
              return (
                <div role="listitem" key={r.id}>
                  <button type="button" className={`fd-row${r.id === role?.id ? " is-selected" : ""}`} aria-current={r.id === role?.id ? "true" : undefined} onClick={() => setRoleId(r.id)}>
                    <span className="fd-row-main"><span className="fd-row-title">{r.nom}</span>
                      <span className="fd-row-sub">{personnes(n)}{r.cle === "gerant" ? ", tous les droits" : (brouillons[r.id] ?? r.droits).length === 0 ? ", aucun droit" : ""}{modifies.includes(r.id) ? ", à enregistrer" : ""}</span></span>
                    <Ic i={ChevronRight} />
                  </button>
                </div>
              );
            })}
          </div>
          <button type="button" className="fd-btn fd-btn--small st-bloc" onClick={() => setFenetre({ sorte: "creer-role" })}><Ic i={Plus} />Créer un rôle</button>
        </div>
        {role && (
          <div className="st-col st-col--large">
            <div>
              <h2 className="fd-section-title">Ce que peut faire : {role.nom}</h2>
              <p className="st-entree-sous">{porteurs.length === 0 ? "Personne n’a ce rôle pour l’instant." : `Ces droits valent pour ${enumerer(porteurs.map((m) => prenom(m.nom)))}.`}</p>
            </div>
            {gerant && (
              <div className="fd-banner"><Ic i={Info} /><div className="fd-banner-main"><b>Le gérant a toujours tous les droits.</b><span>Pour limiter quelqu’un, donnez-lui un autre rôle.</span></div></div>
            )}
            {droits.length === 0 ? <p className="fd-caption">Aucun droit à régler pour l’instant.</p> : (
              <div>
                {droits.map((a) => (
                  <fieldset className="st-groupe" key={a.app} disabled={gerant}>
                    <legend className="fd-day">{a.app}</legend>
                    {a.droits.map((d) => (
                      <label className="fd-setting" key={d.cle}>
                        <span className="st-setting-texte"><b>{d.libelle}</b>{PRECISIONS[d.cle] && <span className="fd-caption">{PRECISIONS[d.cle]}</span>}</span>
                        <input className="fd-switch" type="checkbox" role="switch" checked={gerant || coches.includes(d.cle)} onChange={(e) => basculer(d.cle, e.target.checked)} />
                      </label>
                    ))}
                  </fieldset>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {fenetres}
    </Cadre>
  );
}

/** « Inviter quelqu'un » : un nom, un e-mail, un rôle. L'e-mail d'invitation part tout seul. */
function FenetreInviter({ roles, etablissements, fait, onFermer }: { roles: Role[]; etablissements: { id: string; nom: string }[]; fait: (email: string) => Promise<void>; onFermer: () => void }) {
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState((roles.find((r) => r.cle === "serveur") ?? roles[0])?.id ?? "");
  const [ou, setOu] = useState<string[]>(etablissements.map((e) => e.id));
  const [erreurs, setErreurs] = useState<{ nom?: string; email?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const err: typeof erreurs = {};
    if (!nom.trim()) err.nom = "Indiquez le nom de la personne.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) err.email = "Indiquez une adresse e-mail valide, par exemple prenom@exemple.fr.";
    if (!ou.length) err.general = "Choisissez au moins un établissement.";
    setErreurs(err);
    if (Object.keys(err).length) return;
    setOccupe(true);
    try {
      await api("POST", "/membres", { nom: nom.trim(), email: email.trim(), roleId, etablissements: ou });
      await fait(email.trim());
      onFermer();
    } catch (e) {
      const c = e instanceof ErreurApi ? e.code : "";
      setErreurs(c === "nom-manquant" ? { nom: messageDe(e) } : c === "email-invalide" || c === "deja-membre" ? { email: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };
  return (
    <Fenetre titre="Inviter quelqu’un" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Envoyer l’invitation</Bouton></>}>
      <p>La personne reçoit un e-mail pour créer son mot de passe. Le lien reste valable sept jours.</p>
      <Champ id="in-nom" libelle="Prénom et nom" valeur={nom} onChange={setNom} erreur={erreurs.nom} autoComplete="off" autoFocus />
      <Champ id="in-email" libelle="Adresse e-mail" type="email" inputMode="email" valeur={email} onChange={setEmail} erreur={erreurs.email} autoComplete="off" />
      <div className="fd-field">
        <label htmlFor="in-role">Rôle</label>
        <select className="fd-input" id="in-role" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}
        </select>
      </div>
      {etablissements.length > 1 && (
        <fieldset className="st-cases">
          <legend>Établissements où la personne travaille</legend>
          {etablissements.map((e) => (
            <label className="st-case" key={e.id}>
              <input className="fd-tick" type="checkbox" checked={ou.includes(e.id)} onChange={(x) => setOu((o) => (x.target.checked ? [...o, e.id] : o.filter((i) => i !== e.id)))} />
              <span>{e.nom}</span>
            </label>
          ))}
        </fieldset>
      )}
      {erreurs.general && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreurs.general}</span>}
    </Fenetre>
  );
}

/** Changer le rôle d'une personne. Il reste toujours au moins un gérant : l'API le refuse sinon, et le dit. */
function FenetreRole({ membre, roles, fait, onFermer }: { membre: Membre; roles: Role[]; fait: (nomRole: string) => Promise<void>; onFermer: () => void }) {
  const [roleId, setRoleId] = useState(membre.roleId);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (roleId === membre.roleId) { onFermer(); return; }
    setOccupe(true); setErreur(null);
    try {
      await api("PUT", `/membres/${membre.id}/role`, { roleId });
      await fait(roles.find((r) => r.id === roleId)?.nom ?? "");
      onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Rôle de ${membre.nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Changer le rôle</Bouton></>}>
      <p>Le rôle décide de ce que la personne peut faire. Le changement vaut dès maintenant.</p>
      <div className="fd-field">
        <label htmlFor="mr-role">Rôle</label>
        <select className="fd-input" id="mr-role" value={roleId} onChange={(e) => setRoleId(e.target.value)} aria-describedby="mr-role-e" autoFocus>
          {roles.map((r) => <option key={r.id} value={r.id}>{r.nom}</option>)}
        </select>
        {erreur && <span className="fd-error" id="mr-role-e" role="alert"><Ic i={TriangleAlert} />{erreur}</span>}
      </div>
    </Fenetre>
  );
}
