/** Abonnement (A54) : où en est l'abonnement, le socle compris, les neuf apps (ajouter ou retirer), les forfaits, le prix du mois, résilier, récupérer ses données. Aucun paiement n'est pris. */
import { ecrireMontant } from "@feedy/core";
import { Check, Download, Info, Rocket, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhuiDans, ajouterJours, Attente, dernierJourDuMois, Echec, ecrireDate, fuseauDe, NBSP, pluriel, Refus, telecharger } from "./commun";
import type { AppVendue, EtatAbonnement, ForfaitVu, Situation } from "./formes";

type Abonne = Extract<EtatAbonnement, { commence: true }>;
const ONGLETS = [["apps", "Apps et prix"], ["forfaits", "Forfaits"], ["fin", "Résiliation et données"]] as const;
type Onglet = (typeof ONGLETS)[number][0];
const GRACE_ESSAI = 7;

/** Une demande de confirmation : le serveur a refusé de faire quelque chose par surprise, on montre son message et on redemande. */
interface Confirmation { titre: string; message: string; bouton: string; relancer: () => Promise<void> }

const joursEntre = (de: string, a: string) => Math.round((new Date(`${a}T12:00:00Z`).getTime() - new Date(`${de}T12:00:00Z`).getTime()) / 86_400_000);

function phraseDeSituation(e: Abonne, aujourdhui: string): { titre: string; texte: string; attention: boolean } {
  const s: Situation = e.situation;
  if (s === "essai") {
    const reste = e.essaiFin ? joursEntre(aujourdhui, e.essaiFin) + 1 : 0;
    return { titre: `Essai en cours : ${pluriel(Math.max(reste, 0), "jour restant", "jours restants")}`, texte: `Tout est activé sans rien payer jusqu’au ${e.essaiFin ? ecrireDate(e.essaiFin) : "bout de l’essai"}. Choisissez ensuite un forfait ou vos apps ; sans choix, rien n’est coupé tout de suite.`, attention: false };
  }
  if (s === "essai-termine") return { titre: "Votre essai est terminé", texte: `Rien n’est coupé jusqu’au ${e.essaiFin ? ecrireDate(ajouterJours(e.essaiFin, GRACE_ESSAI)) : "délai de grâce"}. Choisissez un forfait ou vos apps avant cette date pour tout garder.`, attention: true };
  if (s === "essai-a-couper") return { titre: "Votre essai est terminé", texte: "Les apps vont être coupées, avec leurs données gardées. L’encaissement de votre salle n’est jamais coupé. Choisissez un forfait ou vos apps pour les garder.", attention: true };
  if (s === "impaye-en-delai") return { titre: "Un paiement n’a pas abouti", texte: `Rien n’est coupé avant le ${e.impayeLimite ? ecrireDate(e.impayeLimite.slice(0, 10)) : "délai prévu"}. L’encaissement de votre salle n’est jamais bloqué.`, attention: true };
  if (s === "impaye-a-couper") return { titre: "Un paiement n’a pas abouti", texte: "Le délai est passé : les apps peuvent être coupées, avec leurs données gardées. L’encaissement de votre salle n’est jamais bloqué.", attention: true };
  if (s === "resilie-en-cours") return { titre: "Abonnement résilié", texte: `Votre accès reste ouvert jusqu’au ${e.accesJusquAu ? ecrireDate(e.accesJusquAu) : "bout du mois"}. Vos données restent et vous pouvez les récupérer. Pour reprendre, choisissez un forfait.`, attention: true };
  if (s === "resilie-a-couper") return { titre: "Abonnement résilié", texte: "L’accès aux apps est terminé. Vos données restent et vous pouvez les récupérer. Pour reprendre, choisissez un forfait.", attention: true };
  return { titre: "Abonnement actif", texte: "Votre abonnement est en cours.", attention: false };
}

export function Abonnement() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<EtatAbonnement>("GET", `${base}/abonnement`), [base]);
  const [onglet, setOnglet] = useState<Onglet>("apps");

  if (etat.phase === "erreur") return <><Tete titre="Abonnement" /><Echec erreur={etat.erreur} recharger={recharger} quoi="l’abonnement" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Abonnement" sous="Chargement de l’abonnement" /><Attente quoi="de l’abonnement" lignes={4} /></>;
  const abo = etat.donnees, gere = peut("abonnement.gerer");

  const exemple = (
    <div className="fd-banner cp-bandeau"><Ic i={Info} /><div className="fd-banner-main"><b>Prix donnés à titre d’exemple</b><span>Les forfaits et les prix ne sont pas encore fixés. Aucun paiement n’est pris pour le moment : Feedy ne demande aucune carte.</span></div></div>
  );
  if (!abo.commence) return (
    <>
      <Tete titre="Abonnement" sous="Pas encore commencé" />
      {exemple}
      <Vide icone={Rocket} pastel={2} titre={`Commencez votre essai de ${abo.essaiJours} jours`}
        actions={gere ? <Commencer onFait={recharger} /> : undefined}>
        Pendant l’essai, toutes les apps sont à votre disposition sans rien payer et sans carte bancaire. Ensuite, vous choisissez un forfait ou vos apps une à une. {gere ? "" : "Demandez au gérant de commencer l’essai."}
      </Vide>
    </>
  );
  return <Ecran abo={abo} gere={gere} onchange={recharger} exemple={exemple} onglet={onglet} setOnglet={setOnglet} />;
}

export function Commencer({ onFait }: { onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const aller = async () => {
    setOccupe(true);
    try { await api("POST", `${base}/abonnement/essai`); await onFait(); dire("Votre essai commence. Tout est à votre disposition."); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  return <Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => void aller()}>Commencer l’essai</Bouton>;
}

function Ecran({ abo, gere, onchange, exemple, onglet, setOnglet }: { abo: Abonne; gere: boolean; onchange: () => Promise<void>; exemple: ReactNode; onglet: Onglet; setOnglet: (o: Onglet) => void }) {
  const { base, etablissement } = useEtablissement();
  const dire = useDire();
  const aujourdhui = aujourdhuiDans(fuseauDe(etablissement));
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const situation = phraseDeSituation(abo, aujourdhui);
  const forfait = abo.formule === "forfait" ? abo.forfaits.find((f) => f.cle === abo.forfait) : undefined;
  const nomFormule = abo.formule === "forfait" ? (forfait?.nom ?? abo.forfait ?? "Forfait") : abo.formule === "carte" ? `Le socle et ${pluriel(abo.appsChoisies.length, "app", "apps")}` : "Pas encore choisie";

  /** Fait un changement ; si le serveur refuse de couper une app par surprise, il montre son message et demande confirmation. */
  const tenter = async (faire: (couper: boolean) => Promise<unknown>, fait: string, titre: string) => {
    try { await faire(false); await onchange(); dire(fait); }
    catch (e) {
      if (e instanceof ErreurApi && e.code === "apps-a-couper") setConfirmation({ titre, message: e.message, bouton: "Confirmer et couper ces apps", relancer: async () => { await faire(true); await onchange(); dire(fait); } });
      else dire(messageDe(e), { alerte: true });
    }
  };

  return (
    <>
      <Tete titre="Abonnement" sous={situation.titre} />
      {exemple}
      <section className={`fd-banner cp-bandeau${situation.attention ? " fd-banner--warning" : ""}`} aria-label="Situation de l’abonnement">
        <Ic i={situation.attention ? TriangleAlert : Check} /><div className="fd-banner-main"><b>{situation.titre}</b><span>{situation.texte}</span></div>
      </section>
      <div className="cp-chiffres">
        <div className="fd-kpi cp-chiffre"><span>Formule</span><b>{nomFormule}</b></div>
        <div className="fd-kpi cp-chiffre"><span>Prix par mois</span><b>{ecrireMontant(abo.prixMensuel)}</b><small>{abo.etat === "essai" && abo.situation === "essai" ? "Compté après l’essai" : "Prix d’exemple"}</small></div>
        <div className="fd-kpi cp-chiffre"><span>Ce mois-ci</span><b>{ecrireMontant(abo.coutDuMois.total)}</b><small>{abo.coutDuMois.joursFactures < abo.coutDuMois.jours ? `${abo.coutDuMois.joursFactures} jours facturés sur ${abo.coutDuMois.jours}` : "Le mois entier"}</small></div>
      </div>

      <div className="fd-tabs st-onglets" role="tablist" aria-label="Abonnement">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setOnglet(k)}>{nom}</button>)}
      </div>

      {onglet === "apps" && (
        <div className="st-col st-col--large">
          <ListeDesApps abo={abo} gere={gere} onchange={onchange} />
          <PrixDuMois abo={abo} />
        </div>
      )}
      {onglet === "forfaits" && <Forfaits abo={abo} gere={gere} tenter={tenter} base={base} />}
      {onglet === "fin" && <Fin abo={abo} gere={gere} aujourdhui={aujourdhui} onchange={onchange} />}
      {confirmation && <Confirmer c={confirmation} onFermer={() => setConfirmation(null)} />}
    </>
  );
}

/** La fenêtre de confirmation : le message du serveur, tel quel, puis le choix. */
function Confirmer({ c, onFermer }: { c: Confirmation; onFermer: () => void }) {
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await c.relancer(); onFermer(); } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={c.titre} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne rien changer</Bouton><Bouton type="submit" occupe={occupe}>{c.bouton}</Bouton></>}>
      <p>{c.message}</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

// ---------- Le socle et les neuf apps

const contenu = (a: { modules: { nom: string }[] }) => `${a.modules.map((m) => m.nom).join(", ")}.`;

/**
 * Le socle (compris dans tout abonnement), puis les neuf apps, chacune avec un interrupteur pour l'ajouter ou la retirer.
 * Sert à l'écran Abonnement et aux réglages (« court » : sans le détail de ce que contient chaque app). Sans abonnement commencé, on ne fait que lire.
 */
export function ListeDesApps({ abo, gere, onchange, court = false }: { abo: EtatAbonnement; gere: boolean; onchange: () => Promise<void>; court?: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const peut = gere && abo.commence && abo.etat !== "resilie";
  const forfait = abo.commence && abo.formule === "forfait" ? abo.forfaits.find((f) => f.cle === abo.forfait) : undefined;

  const ajouter = async (a: AppVendue) => {
    setOccupe(a.cle);
    const faire = (avecCeQuIlFaut: boolean) => api("POST", `${base}/abonnement/apps/${a.cle}/activer`, { avecCeQuIlFaut });
    try { await faire(false); await onchange(); dire(`L’app ${a.nom} est ajoutée. Elle sert tout de suite.`); }
    catch (e) {
      if (e instanceof ErreurApi && e.code === "apps-manquantes") setConfirmation({ titre: `Ajouter l’app ${a.nom} avec ce qu’il lui faut ?`, message: e.message, bouton: "Ajouter avec ces éléments", relancer: async () => { await faire(true); await onchange(); dire(`L’app ${a.nom} est ajoutée, avec ce dont elle a besoin.`); } });
      else dire(messageDe(e), { alerte: true });
    } finally { setOccupe(null); }
  };
  const retirer = (a: AppVendue) => setConfirmation({
    titre: `Retirer l’app ${a.nom} ?`,
    message: `${a.nom} ne sera plus disponible pour votre équipe. Ses données restent : vous pouvez la remettre quand vous voulez.${abo.commence && abo.formule === "carte" ? " Votre prix baisse tout de suite." : ""}`,
    bouton: `Retirer ${a.nom}`,
    relancer: async () => { await api("POST", `${base}/abonnement/apps/${a.cle}/couper`); await onchange(); dire(`L’app ${a.nom} est retirée. Ses données restent.`); },
  });

  return (
    <div className="st-col">
      <section aria-label="Le socle" className="fd-card cp-socle">
        <div className="cp-forfait-tete"><b>{abo.socle.nom}</b><span className="fd-tag fd-tag--positive"><Ic i={Check} />Compris dans tout abonnement</span></div>
        <p className="fd-caption">{abo.socle.description}</p>
        {!court && <details className="cp-details"><summary>Ce que le socle contient</summary><p className="fd-caption">{contenu(abo.socle)}</p></details>}
      </section>
      <section aria-label="Les apps">
        <div className="fd-section-header"><h2>Les apps</h2></div>
        <p className="fd-caption">Ajoutez ou retirez une app quand vous voulez. Une app retirée garde ses données.</p>
        <div role="list" aria-label="Apps">
          {abo.apps.map((a) => {
            const horsForfait = !!forfait && !a.dansLeForfait && !a.active;
            return (
              <div className="fd-row cp-row" role="listitem" key={a.cle}>
                <span className="fd-row-main">
                  <span className="fd-row-title st-titre-souple">{a.nom}{a.dansLeForfait && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Dans votre forfait</span>}</span>
                  <span className="fd-row-sub st-sub-souple">{a.description}</span>
                  {!court && <details className="cp-details"><summary>Ce qu’elle contient</summary><p className="fd-caption">{contenu(a)}</p></details>}
                  <span className="fd-row-sub st-sub-souple">{ecrireMontant(a.prix)}{NBSP}par mois (prix d’exemple){horsForfait && ` · Pas dans le forfait ${forfait!.nom}. Passez à la carte ou à un forfait qui la comprend.`}</span>
                </span>
                {occupe === a.cle ? <span className="fd-spinner" aria-hidden="true" /> : (
                  <input className="fd-switch" type="checkbox" role="switch" checked={a.active} aria-label={`${a.active ? "Retirer" : "Ajouter"} l’app ${a.nom}`}
                    disabled={!peut || occupe !== null || horsForfait} onChange={() => void (a.active ? retirer(a) : ajouter(a))} />
                )}
              </div>
            );
          })}
        </div>
        {!abo.commence && <p className="fd-caption st-note">Commencez l’essai pour ajouter des apps.</p>}
        {abo.commence && abo.etat === "resilie" && <p className="fd-caption st-note">Votre abonnement est résilié. Choisissez un forfait pour le reprendre.</p>}
        {abo.commence && !gere && <p className="fd-caption st-note">Votre rôle permet de voir les apps, pas de les ajouter ni de les retirer. Demandez au gérant.</p>}
      </section>
      {confirmation && <Confirmer c={confirmation} onFermer={() => setConfirmation(null)} />}
    </div>
  );
}

/** Le prix d'un mois entier, ligne par ligne. */
function PrixDuMois({ abo }: { abo: Abonne }) {
  return (
    <section aria-label="Le prix du mois">
      <div className="fd-section-header"><h2>Le prix du mois</h2></div>
      {abo.lignes.length === 0 ? <p className="fd-caption">Rien à payer pendant l’essai. Choisissez un forfait ou vos apps : le prix s’affichera ici, ligne par ligne.</p> : (
        <div role="list" aria-label="Prix du mois, ligne par ligne">
          {abo.lignes.map((l) => <div className="fd-row cp-row" role="listitem" key={l.cle}><span className="fd-row-main"><span className="fd-row-title st-titre-souple">{l.libelle}</span></span><span className="fd-row-end">{ecrireMontant(l.montant)}</span></div>)}
          <div className="fd-row cp-row" role="listitem"><span className="fd-row-main"><span className="fd-row-title">Total par mois</span></span><b className="fd-amount">{ecrireMontant(abo.prixMensuel)}</b></div>
        </div>
      )}
      <p className="fd-caption st-note">Prix d’exemple, comptés par établissement. {abo.etat === "essai" && abo.situation === "essai" ? "Le prix ne commence qu’après l’essai." : ""}</p>
    </section>
  );
}

// ---------- Les forfaits

function Forfaits({ abo, gere, tenter, base }: { abo: Abonne; gere: boolean; tenter: (f: (couper: boolean) => Promise<unknown>, fait: string, titre: string) => Promise<void>; base: string }) {
  const [occupe, setOccupe] = useState<string | null>(null);
  const choisirForfait = async (f: ForfaitVu) => {
    setOccupe(f.cle);
    try { await tenter((couper) => api("PUT", `${base}/abonnement/forfait`, { forfait: f.cle, couper }), `Votre forfait est maintenant « ${f.nom} ».`, `Passer au forfait « ${f.nom} » ?`); } finally { setOccupe(null); }
  };
  const payerAppParApp = async () => {
    setOccupe("carte");
    try { await tenter((couper) => api("PUT", `${base}/abonnement/apps`, { apps: abo.apps.filter((a) => a.active).map((a) => a.cle), couper }), "Vous payez maintenant le socle et chaque app une à une.", "Payer app par app ?"); } finally { setOccupe(null); }
  };
  return (
    <div className="st-col st-col--large">
      <section aria-label="Forfaits">
        <div className="fd-section-header"><h2>Forfaits</h2></div>
        <p className="fd-caption">Un forfait regroupe le socle et des apps pour un prix fixe par mois. Prix donnés à titre d’exemple.</p>
        <div className="cp-forfaits">
          {abo.forfaits.map((f) => {
            const actuel = abo.formule === "forfait" && abo.forfait === f.cle;
            return (
              <article className="fd-card cp-forfait" key={f.cle} aria-label={f.nom}>
                <div className="cp-forfait-tete"><b>{f.nom}</b>{actuel && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Votre forfait</span>}</div>
                <span className="fd-amount">{ecrireMontant(f.prix)}<span className="fd-caption">{NBSP}par mois</span></span>
                <p className="fd-caption">{f.description}</p>
                <p className="fd-caption">{f.apps.length ? `${abo.socle.nom}, plus : ${f.apps.map((a) => a.nom).join(", ")}.` : `${abo.socle.nom} seulement.`}</p>
                {gere && !actuel && <Bouton classe="fd-btn--small" occupe={occupe === f.cle} disabled={occupe !== null} onClick={() => void choisirForfait(f)}>Choisir ce forfait</Bouton>}
              </article>
            );
          })}
        </div>
      </section>
      <section aria-label="Payer app par app">
        <div className="fd-section-header"><h2>Payer app par app</h2>{abo.formule === "carte" && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Votre formule</span>}</div>
        <p className="fd-caption">Vous payez le socle, plus chaque app que vous ajoutez dans l’onglet Apps et prix. Retirer une app baisse le prix tout de suite.</p>
        {gere && abo.formule !== "carte" && <Bouton classe="fd-btn--small st-bloc" occupe={occupe === "carte"} disabled={occupe !== null} onClick={() => void payerAppParApp()}>Payer app par app</Bouton>}
        {!gere && <p className="fd-caption st-note">Votre rôle permet de voir l’abonnement, pas de le changer. Demandez au gérant.</p>}
      </section>
    </div>
  );
}

// ---------- Résilier, récupérer ses données

function Fin({ abo, gere, aujourdhui, onchange }: { abo: Abonne; gere: boolean; aujourdhui: string; onchange: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [fenetre, setFenetre] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const resilie = abo.etat === "resilie";
  const acces = abo.etat === "essai" && abo.essaiFin && abo.essaiFin >= aujourdhui ? abo.essaiFin : dernierJourDuMois(aujourdhui);
  const exporter = async () => {
    setOccupe(true);
    try { dire(`Le fichier ${await telecharger(`${base}/abonnement/export`, "feedy-donnees.json")} est téléchargé.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  return (
    <div className="st-col st-col--large">
      <section aria-label="Résilier">
        <div className="fd-section-header"><h2>Résilier l’abonnement</h2></div>
        {resilie ? (
          <p>Votre abonnement est résilié. Votre accès reste ouvert jusqu’au <b>{abo.accesJusquAu ? ecrireDate(abo.accesJusquAu) : "bout du mois"}</b>. Pour reprendre, choisissez un forfait dans l’onglet Forfaits.</p>
        ) : (
          <>
            <p>Si vous résiliez, votre accès reste ouvert jusqu’au <b>{ecrireDate(acces)}</b>, puis le prix s’arrête. Vos données restent chez Feedy et vous pouvez les récupérer avant comme après. L’encaissement de votre salle n’est jamais coupé.</p>
            {gere ? <button type="button" className="fd-btn fd-btn--small st-danger st-bloc" onClick={() => setFenetre(true)}>Résilier l’abonnement</button> : <p className="fd-caption">Votre rôle ne permet pas de résilier : demandez au gérant.</p>}
          </>
        )}
      </section>
      <section aria-label="Récupérer vos données">
        <div className="fd-section-header"><h2>Récupérer toutes vos données</h2></div>
        <p>Vous recevez un seul fichier (JSON) avec tout ce que contient votre compte : carte, commandes, clients, équipe et le reste. Les mots de passe, les codes et les liens à usage unique n’y sont pas.</p>
        {gere ? <Bouton classe="fd-btn--small st-bloc" occupe={occupe} onClick={() => void exporter()}>{!occupe && <Ic i={Download} />}Récupérer mes données</Bouton> : <p className="fd-caption">Votre rôle ne permet pas de récupérer les données : demandez au gérant.</p>}
      </section>
      {fenetre && <Resilier acces={acces} onFermer={() => setFenetre(false)} onFaite={onchange} />}
    </div>
  );
}

function Resilier({ acces, onFermer, onFaite }: { acces: string; onFermer: () => void; onFaite: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try {
      const r = await api<{ accesJusquAu: string }>("POST", `${base}/abonnement/resiliation`);
      await onFaite(); dire(`Votre abonnement est résilié. Votre accès reste ouvert jusqu’au ${ecrireDate(r.accesJusquAu)}.`); onFermer();
    } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Résilier l’abonnement ?" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne pas résilier</Bouton><Bouton type="submit" occupe={occupe}>Résilier l’abonnement</Bouton></>}>
      <p>Votre accès reste ouvert jusqu’au {ecrireDate(acces)}. Après cette date, les apps sont coupées, mais vos données restent et vous pouvez les récupérer. Pour reprendre, il suffit de choisir un forfait.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
