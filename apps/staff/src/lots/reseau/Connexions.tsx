/** Connexions (A52) : les services reliés à l'établissement, les clés d'accès des développeurs, les messages automatiques (webhooks). */
import { Cable, KeyRound, Plus, Trash2, TriangleAlert, Unplug, Webhook } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ecrireInstant, fuseauDe } from "../complements/commun";
import { Attente, BoutonCopier, EchecReseau, pluriel, Refus } from "./commun";
import type { AbonnementVu, CleAcces, CleCreee, ConnexionsVues, ConnexionVue, EnvoiVu, ServiceCatalogue } from "./formes";
import "./reseau.css";

const ONGLETS = [["services", "Services"], ["cles", "Clés d’accès"], ["messages", "Messages automatiques"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Connexions() {
  const [params, setParams] = useSearchParams();
  const onglet: Onglet = ONGLETS.find(([k]) => k === params.get("onglet"))?.[0] ?? "services";
  return (
    <>
      <Tete titre="Connexions" sous="Les services reliés à votre restaurant et les accès pour les développeurs" />
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Connexions">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setParams({ onglet: k }, { replace: true })}>{nom}</button>)}
      </div>
      {onglet === "services" && <Services />}
      {onglet === "cles" && <Cles />}
      {onglet === "messages" && <Messages />}
    </>
  );
}

const instant = (iso: string | null, fuseau: string | undefined) => (iso ? ecrireInstant(iso, fuseau) : "jamais");

// ---------- Les services

function Services() {
  const { base, etablissement, peut } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const [etat, recharger] = useCharge(async () => {
    const [liste, catalogue] = await Promise.all([api<ConnexionsVues>("GET", `${base}/connexions`), api<ServiceCatalogue[]>("GET", `${base}/connexions/catalogue`)]);
    return { liste, catalogue };
  }, [base]);
  const [coupure, setCoupure] = useState<ConnexionVue | null>(null);
  const [retablir, setRetablir] = useState<ConnexionVue | null>(null);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="les connexions" />;
  if (etat.phase === "chargement") return <Attente quoi="des connexions" />;
  const { liste, catalogue } = etat.donnees, gere = peut("connexions.gerer");
  const reliees = new Set(liste.connexions.map((c) => c.service));
  const absentes = catalogue.filter((c) => !reliees.has(c.service));
  const ETAT: Record<ConnexionVue["etat"], { mot: string; sorte: string }> = { active: { mot: "Fonctionne", sorte: " fd-tag--positive" }, panne: { mot: "En panne", sorte: " fd-tag--warning" }, coupee: { mot: "Coupée", sorte: "" } };
  return (
    <div className="st-col st-col--large">
      <p className="fd-caption st-bloc">{liste.connexions.length === 0 ? "Aucun service n’est relié pour l’instant." : `${pluriel(liste.resume.fonctionnent, "connexion fonctionne", "connexions fonctionnent")}, ${liste.resume.enPanne} en panne, ${liste.resume.coupees} coupée${liste.resume.coupees > 1 ? "s" : ""}. Une connexion en panne n’arrête rien d’autre dans Feedy.`}</p>
      {liste.connexions.length === 0 ? (
        <Vide icone={Cable} pastel={2} titre="Aucune connexion">Une connexion apparaît ici quand vous reliez un service, par exemple une plateforme de livraison depuis l’écran Plateformes.</Vide>
      ) : (
        <div role="list" aria-label="Services reliés">
          {liste.connexions.map((c) => (
            <div className="fd-row rs-row" role="listitem" key={c.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{c.libelle} <span className={`fd-tag${ETAT[c.etat].sorte}`}>{ETAT[c.etat].mot}</span>{c.simulee && <span className="fd-tag">Simulée</span>}</span>
                <span className="fd-row-sub st-sub-souple">Lit : {c.lit.join(", ") || "rien"}. Écrit : {c.ecrit.join(", ") || "rien"}.</span>
                <span className="fd-row-sub st-sub-souple">Accord donné le {instant(c.accordLe, fuseau)}. Dernière synchronisation : {instant(c.derniereSynchro, fuseau)}.{c.coupeeLe ? ` Coupée le ${instant(c.coupeeLe, fuseau)}.` : ""}</span>
                {c.simulee && <span className="fd-row-sub st-sub-souple">Service simulé : aucun vrai service n’est relié, c’est pour essayer.</span>}
                {c.derniereErreur && <span className="fd-row-sub st-sub-souple">Dernière erreur : {c.derniereErreur}</span>}
              </span>
              {gere && (c.etat === "coupee"
                ? <button type="button" className="fd-btn fd-btn--small" onClick={() => setRetablir(c)}>Rétablir</button>
                : <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setCoupure(c)}><Ic i={Unplug} />Couper</button>)}
            </div>
          ))}
        </div>
      )}
      {!gere && <p className="fd-caption">Votre rôle permet de voir les connexions, pas de les couper ni de les rétablir.</p>}
      {absentes.length > 0 && (
        <section aria-label="Services qu’on pourrait relier">
          <div className="fd-section-header"><h2>Services qu’on pourrait relier</h2></div>
          <div role="list">{absentes.map((s) => (
            <div className="fd-row rs-row" role="listitem" key={s.service}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{s.libelle} {s.branche ? <span className="fd-tag fd-tag--tint">Disponible{s.simulee ? ", simulé" : ""}</span> : <span className="fd-tag">Pas encore branché</span>}</span>
                {s.raison && <span className="fd-row-sub st-sub-souple">{s.raison}</span>}
              </span>
            </div>
          ))}</div>
        </section>
      )}
      {coupure && <Couper c={coupure} onFermer={() => setCoupure(null)} onFait={recharger} />}
      {retablir && <Retablir c={retablir} onFermer={() => setRetablir(null)} onFait={recharger} />}
    </div>
  );
}

function Couper({ c, onFermer, onFait }: { c: ConnexionVue; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/connexions/${c.id}/coupure`); await onFait(); dire(`${c.libelle} est coupée.`); onFermer(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Couper ${c.libelle} ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder la connexion</Bouton><Bouton type="submit" occupe={occupe}>Couper la connexion</Bouton></>}>
      <p>Feedy cesse de lui parler et d’en recevoir. Votre accord est retiré : pour la rétablir, vous donnerez votre accord de nouveau.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function Retablir({ c, onFermer, onFait }: { c: ConnexionVue; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [accord, setAccord] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!accord) { setRefus("Cette connexion lit et écrit des données de votre restaurant : cochez la case pour confirmer votre accord."); return; }
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/connexions/${c.id}/retablissement`, { accord: true }); await onFait(); dire(`${c.libelle} est rétablie.`); onFermer(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Rétablir ${c.libelle} ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Laisser coupée</Bouton><Bouton type="submit" occupe={occupe}>Rétablir la connexion</Bouton></>}>
      <p>Elle lira : {c.lit.join(", ") || "rien"}. Elle écrira : {c.ecrit.join(", ") || "rien"}.</p>
      <label className="rs-case"><input className="fd-tick" type="checkbox" checked={accord} onChange={(e) => { setAccord(e.target.checked); setRefus(null); }} />Je donne mon accord pour que cette connexion lise et écrive ces données.</label>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Une valeur montrée une seule fois : clé d'accès, secret de signature

function UneSeuleFois({ titre, valeur, libelleCopie, texte, onFermer }: { titre: string; valeur: string; libelleCopie: string; texte: string; onFermer: () => void }) {
  return (
    <Fenetre titre={titre} onFermer={onFermer} onValider={onFermer}
      actions={<Bouton type="submit">J’ai copié, fermer</Bouton>}>
      <div className="fd-banner fd-banner--warning"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Elle ne sera plus jamais affichée.</b><span>{texte}</span></div></div>
      <code className="rs-secret" aria-label={titre}>{valeur}</code>
      <div className="rs-actions"><BoutonCopier texte={valeur} libelle={libelleCopie} /></div>
    </Fenetre>
  );
}

// ---------- Les clés d'accès

function Cles() {
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const fuseau = fuseauDe(etablissement);
  const [etat, recharger] = useCharge(() => api<CleAcces[]>("GET", `${base}/connexions/jetons`), [base]);
  const [creation, setCreation] = useState(false);
  const [montree, setMontree] = useState<CleCreee | null>(null);
  const [aRevoquer, setARevoquer] = useState<CleAcces | null>(null);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="les clés d’accès" />;
  if (etat.phase === "chargement") return <Attente quoi="des clés d’accès" />;
  const gere = peut("connexions.gerer"), actives = etat.donnees.filter((c) => !c.revoqueLe), revoquees = etat.donnees.filter((c) => c.revoqueLe);
  return (
    <div className="st-col st-col--large">
      <p className="st-bloc">Une clé d’accès laisse un logiciel ou un développeur parler à votre restaurant sans votre mot de passe. Elle est <b>montrée une seule fois, à sa création</b> : Feedy n’en garde que l’empreinte et ne peut pas la redonner. Si vous la perdez, révoquez-la et créez-en une autre.</p>
      <p className="fd-caption">Une clé s’envoie dans l’en-tête « Authorization: Bearer … ». Pour l’instant, elle ne permet que de vérifier son propre accès (adresse /api/developpeurs/moi) : les autres adresses de l’interface de programmation ne sont pas encore écrites.</p>
      {gere && <div className="rs-actions"><Bouton classe="fd-btn--small" onClick={() => setCreation(true)}><Ic i={Plus} />Créer une clé d’accès</Bouton></div>}
      {actives.length === 0 ? (
        <Vide icone={KeyRound} pastel={4} titre="Aucune clé d’accès">Créez une clé quand un développeur ou un logiciel en a besoin. Vous pourrez la révoquer à tout moment.</Vide>
      ) : (
        <div role="list" aria-label="Clés d’accès actives">
          {actives.map((c) => (
            <div className="fd-row rs-row" role="listitem" key={c.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{c.nom} <span className="fd-tag">{c.portee === "lecture" ? "Lecture seule" : "Lecture et écriture"}</span></span>
                <span className="fd-row-sub st-sub-souple"><span className="rs-code">{c.debut}…</span> Créée le {instant(c.creeLe, fuseau)}. Dernière utilisation : {instant(c.derniereUtilisation, fuseau)}.</span>
              </span>
              {gere && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" aria-label={`Révoquer la clé ${c.nom}`} onClick={() => setARevoquer(c)}><Ic i={Trash2} />Révoquer</button>}
            </div>
          ))}
        </div>
      )}
      {!gere && <p className="fd-caption">Votre rôle permet de voir les clés, pas d’en créer ni d’en révoquer.</p>}
      {revoquees.length > 0 && (
        <section aria-label="Clés révoquées">
          <div className="fd-section-header"><h2>Clés révoquées</h2></div>
          <div role="list">{revoquees.map((c) => (
            <div className="fd-row rs-row" role="listitem" key={c.id}>
              <span className="fd-row-main"><span className="fd-row-title st-titre-souple">{c.nom} <span className="fd-tag">Révoquée</span></span><span className="fd-row-sub st-sub-souple"><span className="rs-code">{c.debut}…</span> Révoquée le {instant(c.revoqueLe, fuseau)}.</span></span>
            </div>
          ))}</div>
        </section>
      )}
      {creation && <CreerCle onFermer={() => setCreation(false)} onCreee={async (c) => { setCreation(false); setMontree(c); await recharger(); }} />}
      {montree && <UneSeuleFois titre="Votre clé d’accès" valeur={montree.jeton} libelleCopie="Copier la clé" texte="Copiez-la maintenant et gardez-la dans un endroit sûr, comme un gestionnaire de mots de passe. Si vous fermez cette fenêtre sans l’avoir copiée, il faudra en créer une autre." onFermer={() => setMontree(null)} />}
      {aRevoquer && <Revoquer c={aRevoquer} onFermer={() => setARevoquer(null)} onFait={async () => { await recharger(); dire(`La clé « ${aRevoquer.nom} » est révoquée.`); }} />}
    </div>
  );
}

function CreerCle({ onFermer, onCreee }: { onFermer: () => void; onCreee: (c: CleCreee) => Promise<void> }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState("");
  const [portee, setPortee] = useState<"lecture" | "ecriture">("lecture");
  const [erreur, setErreur] = useState<{ nom?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!nom.trim()) { setErreur({ nom: "Donnez un nom à cette clé, pour savoir à quoi elle sert." }); return; }
    setOccupe(true); setErreur({});
    try { await onCreee(await api<CleCreee>("POST", `${base}/connexions/jetons`, { nom: nom.trim(), portee })); }
    catch (e) { setErreur({ autre: messageDe(e) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Créer une clé d’accès" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Créer la clé</Bouton></>}>
      <Champ id="cle-nom" libelle="Nom de la clé" valeur={nom} onChange={(v) => { setNom(v); setErreur({}); }} erreur={erreur.nom} aide="Par exemple : le tableau de bord du comptable." autoFocus autoComplete="off" />
      <fieldset className="rs-fiche">
        <legend>Ce que la clé permet</legend>
        <label className="rs-case"><input className="fd-radio" type="radio" name="cle-portee" checked={portee === "lecture"} onChange={() => setPortee("lecture")} />Lire seulement</label>
        <label className="rs-case"><input className="fd-radio" type="radio" name="cle-portee" checked={portee === "ecriture"} onChange={() => setPortee("ecriture")} />Lire et écrire</label>
      </fieldset>
      <p className="fd-caption">La clé vous sera montrée une seule fois, juste après.</p>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

function Revoquer({ c, onFermer, onFait }: { c: CleAcces; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("DELETE", `${base}/connexions/jetons/${c.id}`); await onFait(); onFermer(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Révoquer la clé « ${c.nom} » ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder la clé</Bouton><Bouton type="submit" occupe={occupe}>Révoquer la clé</Bouton></>}>
      <p>Tout logiciel qui utilise cette clé sera refusé tout de suite. Cela ne se défait pas : il faudrait créer une autre clé.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Les messages automatiques

function Messages() {
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const fuseau = fuseauDe(etablissement);
  const [etat, recharger] = useCharge(() => api<AbonnementVu[]>("GET", `${base}/connexions/abonnements`), [base]);
  const [creation, setCreation] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [envois, setEnvois] = useState<AbonnementVu | null>(null);
  const [asupprimer, setASupprimer] = useState<AbonnementVu | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="les messages automatiques" />;
  if (etat.phase === "chargement") return <Attente quoi="des messages automatiques" />;
  const gere = peut("connexions.gerer");
  const reprendre = async (a: AbonnementVu) => {
    setOccupe(a.id);
    try { await api("POST", `${base}/connexions/abonnements/${a.id}/reprise`); await recharger(); dire("Les envois reprennent vers cette adresse."); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <div className="st-col st-col--large">
      <p className="st-bloc">Un message automatique prévient une adresse de votre choix dès qu’il se passe quelque chose dans votre restaurant (une commande reçue, un mois clôturé…). Chaque message est signé avec un secret, <b>montré une seule fois à la création</b>.</p>
      <p className="fd-caption">Chaque envoi est tenté cinq fois au plus, de plus en plus espacées. Au bout de dix échecs d’affilée, l’adresse est arrêtée ; les messages manqués ne sont pas rejoués. L’adresse doit être publique et commencer par https://.</p>
      {gere && <div className="rs-actions"><Bouton classe="fd-btn--small" onClick={() => setCreation(true)}><Ic i={Plus} />Ajouter une adresse</Bouton></div>}
      {etat.donnees.length === 0 ? (
        <Vide icone={Webhook} pastel={3} titre="Aucune adresse enregistrée">Ajoutez l’adresse d’un logiciel qui doit être prévenu, et choisissez les événements qui l’intéressent.</Vide>
      ) : (
        <div role="list" aria-label="Adresses enregistrées">
          {etat.donnees.map((a) => (
            <div className="fd-row rs-row" role="listitem" key={a.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple"><span className="rs-code">{a.url}</span> {a.actif ? <span className="fd-tag fd-tag--positive">Actif</span> : <span className="fd-tag fd-tag--warning">Arrêté</span>}</span>
                <span className="fd-row-sub st-sub-souple">{pluriel(a.types.length, "type d’événement", "types d’événements")} : {a.types.join(", ")}</span>
                <span className="fd-row-sub st-sub-souple">Dernier succès : {instant(a.dernierSucces, fuseau)}.{a.echecsConsecutifs > 0 ? ` ${pluriel(a.echecsConsecutifs, "échec", "échecs")} d’affilée.` : ""}{a.arreteLe ? ` Arrêté le ${instant(a.arreteLe, fuseau)}.` : ""}</span>
                {a.derniereErreur && <span className="fd-row-sub st-sub-souple">Dernière erreur : {a.derniereErreur}</span>}
              </span>
              {gere && (
                <span className="rs-actions">
                  <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setEnvois(a)}>Voir les envois</button>
                  {!a.actif && <Bouton classe="fd-btn--small" occupe={occupe === a.id} onClick={() => void reprendre(a)}>Reprendre les envois</Bouton>}
                  <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" aria-label={`Supprimer l’adresse ${a.url}`} onClick={() => setASupprimer(a)}><Ic i={Trash2} />Supprimer</button>
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      {!gere && <p className="fd-caption">Votre rôle permet de voir ces adresses, pas de les gérer.</p>}
      {creation && <AjouterAdresse onFermer={() => setCreation(false)} onCreee={async (s) => { setCreation(false); setSecret(s); await recharger(); }} />}
      {secret && <UneSeuleFois titre="Le secret de signature" valeur={secret} libelleCopie="Copier le secret" texte="Il sert à vérifier que chaque message vient bien de Feedy : signature HMAC-SHA256 de « horodatage.corps », dans l’en-tête feedy-signature. Copiez-le maintenant." onFermer={() => setSecret(null)} />}
      {envois && <Envois a={envois} onFermer={() => setEnvois(null)} />}
      {asupprimer && <Supprimer a={asupprimer} onFermer={() => setASupprimer(null)} onFait={async () => { await recharger(); dire("L’adresse est supprimée."); }} />}
    </div>
  );
}

function AjouterAdresse({ onFermer, onCreee }: { onFermer: () => void; onCreee: (secret: string) => Promise<void> }) {
  const { base } = useEtablissement();
  const [url, setUrl] = useState("https://");
  const [types, setTypes] = useState<Set<string>>(new Set());
  const [erreur, setErreur] = useState<{ url?: string; types?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const [dispo, recharger] = useCharge(() => api<string[]>("GET", `${base}/connexions/evenements`), [base]);
  const parApp = new Map<string, string[]>();
  if (dispo.phase === "pret") for (const t of dispo.donnees) parApp.set(t.split(".")[0]!, [...(parApp.get(t.split(".")[0]!) ?? []), t]);
  const valider = async () => {
    const e: typeof erreur = {};
    if (!/^https:\/\/\S+\.\S+/.test(url.trim())) e.url = "Écrivez l’adresse en entier, en https, par exemple https://exemple.fr/feedy.";
    if (types.size === 0) e.types = "Choisissez au moins un type d’événement à recevoir.";
    setErreur(e);
    if (e.url || e.types) return;
    setOccupe(true);
    try { const r = await api<{ id: string; secret: string }>("POST", `${base}/connexions/abonnements`, { url: url.trim(), types: [...types] }); await onCreee(r.secret); }
    catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter une adresse" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer l’adresse</Bouton></>}>
      <Champ id="adr-url" libelle="Adresse qui recevra les messages" valeur={url} onChange={(v) => { setUrl(v); setErreur({}); }} erreur={erreur.url} type="url" inputMode="url" autoFocus autoComplete="off" />
      <fieldset className="rs-fiche">
        <legend>Événements à recevoir</legend>
        {dispo.phase === "chargement" ? <p className="fd-caption" role="status">Chargement des événements…</p>
          : dispo.phase === "erreur" ? <><Refus>{dispo.erreur.message}</Refus><Bouton classe="fd-btn--small fd-btn--secondary" onClick={() => void recharger()}>Réessayer</Bouton></>
          : (
            <div className="rs-liste-types">{[...parApp].map(([app, liste]) => (
              <div key={app}>
                <p className="fd-caption">{app}</p>
                <div className="rs-cases">{liste.map((t) => (
                  <label className="rs-case" key={t}><input className="fd-tick" type="checkbox" checked={types.has(t)} onChange={(x) => { setTypes((s) => { const n = new Set(s); if (x.target.checked) n.add(t); else n.delete(t); return n; }); setErreur({}); }} /><span className="rs-code">{t}</span></label>
                ))}</div>
              </div>
            ))}</div>
          )}
        {erreur.types && <Refus>{erreur.types}</Refus>}
      </fieldset>
      <p className="fd-caption">Le secret de signature vous sera montré une seule fois, juste après.</p>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

function Envois({ a, onFermer }: { a: AbonnementVu; onFermer: () => void }) {
  const { base, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const [etat, recharger] = useCharge(() => api<EnvoiVu[]>("GET", `${base}/connexions/abonnements/${a.id}/envois`), [base, a.id]);
  const MOTS = { envoye: { mot: "Envoyé", sorte: " fd-tag--positive" }, attente: { mot: "En attente", sorte: "" }, abandonne: { mot: "Abandonné", sorte: " fd-tag--warning" } } as const;
  return (
    <Fenetre titre="Derniers envois" onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">Fermer</Bouton>}>
      <p className="fd-caption rs-code">{a.url}</p>
      {etat.phase === "chargement" ? <p className="fd-caption" role="status">Chargement des envois…</p>
        : etat.phase === "erreur" ? <><Refus>{etat.erreur.message}</Refus><Bouton classe="fd-btn--small fd-btn--secondary" onClick={() => void recharger()}>Réessayer</Bouton></>
        : etat.donnees.length === 0 ? <p>Rien n’a encore été envoyé à cette adresse. Un message part dès qu’un des événements choisis se produit.</p>
        : (
          <div className="rs-liste-types" role="list">{etat.donnees.map((e) => (
            <div className="fd-row rs-row" role="listitem" key={e.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple"><span className="rs-code">{e.type}</span> <span className={`fd-tag${MOTS[e.statut].sorte}`}>{MOTS[e.statut].mot}</span></span>
                <span className="fd-row-sub st-sub-souple">{pluriel(e.tentatives, "tentative", "tentatives")}. {e.envoyeLe ? `Envoyé le ${instant(e.envoyeLe, fuseau)}.` : `Créé le ${instant(e.creeLe, fuseau)}.`}</span>
                {e.derniereErreur && <span className="fd-row-sub st-sub-souple">{e.derniereErreur}</span>}
              </span>
            </div>
          ))}</div>
        )}
    </Fenetre>
  );
}

function Supprimer({ a, onFermer, onFait }: { a: AbonnementVu; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("DELETE", `${base}/connexions/abonnements/${a.id}`); await onFait(); onFermer(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Supprimer cette adresse ?" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder l’adresse</Bouton><Bouton type="submit" occupe={occupe}>Supprimer l’adresse</Bouton></>}>
      <p><span className="rs-code">{a.url}</span> ne recevra plus rien, et son historique d’envois est effacé. Cela ne se défait pas.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
