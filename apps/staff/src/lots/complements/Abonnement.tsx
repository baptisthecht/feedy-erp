/** Abonnement (A54) : où en est l'abonnement, le forfait ou les apps à la carte, activer ou couper une app, résilier, récupérer ses données. Aucun paiement n'est pris. */
import { ecrireMontant } from "@feedy/core";
import { Check, Download, Info, Power, PowerOff, Rocket, TriangleAlert } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhuiDans, ajouterJours, Attente, dernierJourDuMois, Echec, ecrireDate, fuseauDe, NBSP, pluriel, Refus, telecharger } from "./commun";
import type { EtatAbonnement, OffresVues, Situation } from "./formes";

type Abonne = Extract<EtatAbonnement, { commence: true }>;
const ONGLETS = [["formule", "Formule"], ["apps", "Apps"], ["fin", "Résiliation et données"]] as const;
type Onglet = (typeof ONGLETS)[number][0];
const GRACE_ESSAI = 7;

/** Une demande de confirmation : le serveur a refusé de faire quelque chose par surprise, on montre son message et on redemande. */
interface Confirmation { titre: string; message: string; bouton: string; relancer: () => Promise<void> }

const joursEntre = (de: string, a: string) => Math.round((new Date(`${a}T12:00:00Z`).getTime() - new Date(`${de}T12:00:00Z`).getTime()) / 86_400_000);

function phraseDeSituation(e: Abonne, aujourdhui: string): { titre: string; texte: string; attention: boolean } {
  const s: Situation = e.situation;
  if (s === "essai") {
    const reste = e.essaiFin ? joursEntre(aujourdhui, e.essaiFin) + 1 : 0;
    return { titre: `Essai en cours : ${pluriel(Math.max(reste, 0), "jour restant", "jours restants")}`, texte: `Tout est activé sans rien payer jusqu’au ${e.essaiFin ? ecrireDate(e.essaiFin) : "bout de l’essai"}. Choisissez ensuite un forfait ou des apps ; sans choix, rien n’est coupé tout de suite.`, attention: false };
  }
  if (s === "essai-termine") return { titre: "Votre essai est terminé", texte: `Rien n’est coupé jusqu’au ${e.essaiFin ? ecrireDate(ajouterJours(e.essaiFin, GRACE_ESSAI)) : "délai de grâce"}. Choisissez un forfait ou des apps avant cette date pour tout garder.`, attention: true };
  if (s === "essai-a-couper") return { titre: "Votre essai est terminé", texte: "Les apps payantes vont être coupées, avec leurs données gardées. L’encaissement de votre salle n’est jamais coupé. Choisissez un forfait ou des apps pour les garder.", attention: true };
  if (s === "impaye-en-delai") return { titre: "Un paiement n’a pas abouti", texte: `Rien n’est coupé avant le ${e.impayeLimite ? ecrireDate(e.impayeLimite.slice(0, 10)) : "délai prévu"}. L’encaissement de votre salle n’est jamais bloqué.`, attention: true };
  if (s === "impaye-a-couper") return { titre: "Un paiement n’a pas abouti", texte: "Le délai est passé : les apps payantes peuvent être coupées, avec leurs données gardées. L’encaissement de votre salle n’est jamais bloqué.", attention: true };
  if (s === "resilie-en-cours") return { titre: "Abonnement résilié", texte: `Votre accès reste ouvert jusqu’au ${e.accesJusquAu ? ecrireDate(e.accesJusquAu) : "bout du mois"}. Vos données restent et vous pouvez les récupérer. Pour reprendre, choisissez un forfait.`, attention: true };
  if (s === "resilie-a-couper") return { titre: "Abonnement résilié", texte: "L’accès aux apps payantes est terminé. Vos données restent et vous pouvez les récupérer. Pour reprendre, choisissez un forfait.", attention: true };
  return { titre: "Abonnement actif", texte: "Votre abonnement est en cours.", attention: false };
}

export function Abonnement() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(async () => {
    const [abo, offres] = await Promise.all([api<EtatAbonnement>("GET", `${base}/abonnement`), api<OffresVues>("GET", `${base}/abonnement/offres`)]);
    return { abo, offres };
  }, [base]);
  const [onglet, setOnglet] = useState<Onglet>("formule");

  if (etat.phase === "erreur") return <><Tete titre="Abonnement" /><Echec erreur={etat.erreur} recharger={recharger} quoi="l’abonnement" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Abonnement" sous="Chargement de l’abonnement" /><Attente quoi="de l’abonnement" lignes={4} /></>;
  const { abo, offres } = etat.donnees, gere = peut("abonnement.gerer");

  const exemple = (
    <div className="fd-banner cp-bandeau"><Ic i={Info} /><div className="fd-banner-main"><b>Prix donnés à titre d’exemple</b><span>Les forfaits et les prix ne sont pas encore fixés. Aucun paiement n’est pris pour le moment : Feedy ne demande aucune carte.</span></div></div>
  );
  if (!abo.commence) return (
    <>
      <Tete titre="Abonnement" sous="Pas encore commencé" />
      {exemple}
      <Vide icone={Rocket} pastel={2} titre={`Commencez votre essai de ${offres.essaiJours} jours`}
        actions={gere ? <Commencer onFait={recharger} /> : undefined}>
        Pendant l’essai, toutes les apps sont à votre disposition sans rien payer et sans carte bancaire. Ensuite, vous choisissez un forfait ou des apps une à une. {gere ? "" : "Demandez au gérant de commencer l’essai."}
      </Vide>
    </>
  );
  return <Ecran abo={abo} offres={offres} gere={gere} onchange={recharger} exemple={exemple} onglet={onglet} setOnglet={setOnglet} />;
}

function Commencer({ onFait }: { onFait: () => Promise<void> }) {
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

function Ecran({ abo, offres, gere, onchange, exemple, onglet, setOnglet }: { abo: Abonne; offres: OffresVues; gere: boolean; onchange: () => Promise<void>; exemple: ReactNode; onglet: Onglet; setOnglet: (o: Onglet) => void }) {
  const { base, etablissement } = useEtablissement();
  const dire = useDire();
  const aujourdhui = aujourdhuiDans(fuseauDe(etablissement));
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const situation = phraseDeSituation(abo, aujourdhui);
  const forfait = abo.formule === "forfait" ? offres.forfaits.find((f) => f.cle === abo.forfait) : undefined;
  const nomFormule = abo.formule === "forfait" ? (forfait?.nom ?? abo.forfait ?? "Forfait") : abo.formule === "carte" ? `Apps à la carte (${pluriel(abo.apps.length, "app", "apps")})` : "Pas encore choisie";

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

      {onglet === "formule" && <Formule abo={abo} offres={offres} gere={gere} tenter={tenter} base={base} />}
      {onglet === "apps" && <Apps abo={abo} offres={offres} gere={gere} onchange={onchange} setConfirmation={setConfirmation} />}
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

// ---------- Choisir un forfait ou des apps à la carte

function Formule({ abo, offres, gere, tenter }: { abo: Abonne; offres: OffresVues; gere: boolean; tenter: (f: (couper: boolean) => Promise<unknown>, fait: string, titre: string) => Promise<void>; base: string }) {
  const { base } = useEtablissement();
  const payantes = useMemo(() => new Set(offres.apps.map((a) => a.cle)), [offres]);
  const [sel, setSel] = useState<Set<string>>(() => new Set(abo.formule === "carte" ? abo.apps : abo.appsActives.filter((c) => payantes.has(c))));
  const [occupe, setOccupe] = useState<string | null>(null);

  // les apps dont les apps choisies ont besoin s'ajoutent avec elles : on les compte aussi
  const avecBesoins = useMemo(() => {
    const tout = new Set<string>(), pile = [...sel];
    while (pile.length) { const c = pile.pop()!; if (tout.has(c)) continue; tout.add(c); for (const d of offres.apps.find((a) => a.cle === c)?.besoinDe ?? []) if (payantes.has(d)) pile.push(d); }
    return tout;
  }, [sel, offres, payantes]);
  const total = offres.apps.filter((a) => avecBesoins.has(a.cle)).reduce((t, a) => t + a.prix, 0);
  const ajoutees = offres.apps.filter((a) => avecBesoins.has(a.cle) && !sel.has(a.cle));

  const choisirForfait = async (cle: string, nom: string) => {
    setOccupe(cle);
    try { await tenter((couper) => api("PUT", `${base}/abonnement/forfait`, { forfait: cle, couper }), `Votre forfait est maintenant « ${nom} ».`, `Passer au forfait « ${nom} » ?`); } finally { setOccupe(null); }
  };
  const choisirApps = async () => {
    setOccupe("carte");
    try { await tenter((couper) => api("PUT", `${base}/abonnement/apps`, { apps: [...sel], couper }), "Vos apps sont choisies.", "Passer aux apps à la carte ?"); } finally { setOccupe(null); }
  };

  return (
    <div className="st-col st-col--large">
      <section aria-label="Forfaits">
        <div className="fd-section-header"><h2>Forfaits</h2></div>
        <p className="fd-caption">Un forfait regroupe des apps pour un prix fixe par mois. Prix donnés à titre d’exemple.</p>
        <div className="cp-forfaits">
          {offres.forfaits.map((f) => {
            const actuel = abo.formule === "forfait" && abo.forfait === f.cle;
            return (
              <article className="fd-card cp-forfait" key={f.cle} aria-label={f.nom}>
                <div className="cp-forfait-tete"><b>{f.nom}</b>{actuel && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Votre forfait</span>}</div>
                <span className="fd-amount">{ecrireMontant(f.prix)}<span className="fd-caption">{NBSP}par mois</span></span>
                <p className="fd-caption">{f.description}</p>
                <details className="cp-details"><summary>{pluriel(f.apps.length, "app comprise", "apps comprises")}</summary><p className="fd-caption">{f.apps.map((a) => a.nom).join(", ")}.</p></details>
                {gere && !actuel && <Bouton classe="fd-btn--small" occupe={occupe === f.cle} disabled={occupe !== null} onClick={() => void choisirForfait(f.cle, f.nom)}>Choisir ce forfait</Bouton>}
              </article>
            );
          })}
        </div>
      </section>

      <section aria-label="Apps à la carte">
        <div className="fd-section-header"><h2>Apps à la carte</h2>{abo.formule === "carte" && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Votre formule</span>}</div>
        <p className="fd-caption">Choisissez les apps une à une : vous payez chaque app choisie. Une app qui en demande une autre la fait venir avec elle.</p>
        <div role="group" aria-label="Apps à la carte">
          {offres.apps.map((a) => (
            <label className="fd-row cp-row cp-case" key={a.cle}>
              <input className="fd-tick" type="checkbox" checked={avecBesoins.has(a.cle)} disabled={!gere || (avecBesoins.has(a.cle) && !sel.has(a.cle))} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(a.cle); else n.delete(a.cle); return n; })} />
              <span className="fd-row-main"><span className="fd-row-title">{a.nom}</span>{avecBesoins.has(a.cle) && !sel.has(a.cle) && <span className="fd-row-sub">Nécessaire à une app choisie</span>}</span>
              <span className="fd-row-end">{ecrireMontant(a.prix)}{NBSP}par mois</span>
            </label>
          ))}
        </div>
        <div className="cp-total">
          <span><b className="fd-amount">{ecrireMontant(total)}</b> <span className="fd-caption">par mois pour {pluriel(avecBesoins.size, "app", "apps")}{ajoutees.length ? `, dont ${ajoutees.map((a) => a.nom).join(", ")} ajoutée${ajoutees.length > 1 ? "s" : ""} avec elles` : ""}. Prix d’exemple.</span></span>
          {gere && <Bouton occupe={occupe === "carte"} disabled={occupe !== null || sel.size === 0} onClick={() => void choisirApps()}>{abo.formule === "carte" ? "Enregistrer mes apps" : "Passer aux apps à la carte"}</Bouton>}
        </div>
        {abo.formule === "carte" && abo.lignes.length > 0 && (
          <details className="cp-details"><summary>Détail de ce que vous payez</summary>
            <div role="list">{abo.lignes.map((l) => <div className="fd-row cp-row" role="listitem" key={l.cle}><span className="fd-row-main"><span className="fd-row-title">{l.libelle}</span>{l.role === "necessaire" && <span className="fd-row-sub">Nécessaire à une autre app</span>}</span><span className="fd-row-end">{ecrireMontant(l.montant)}</span></div>)}</div>
          </details>
        )}
        {!gere && <p className="fd-caption st-note">Votre rôle permet de voir l’abonnement, pas de le changer. Demandez au gérant.</p>}
      </section>
    </div>
  );
}

// ---------- Activer ou couper une app

function Apps({ abo, offres, gere, onchange, setConfirmation }: { abo: Abonne; offres: OffresVues; gere: boolean; onchange: () => Promise<void>; setConfirmation: (c: Confirmation) => void }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState<string | null>(null);
  const actives = new Set(abo.appsActives);

  const activer = async (cle: string, nom: string) => {
    setOccupe(cle);
    const faire = (avecCeQuIlFaut: boolean) => api("POST", `${base}/abonnement/apps/${cle}/activer`, { avecCeQuIlFaut });
    try { await faire(false); await onchange(); dire(`${nom} est activée. Elle sert tout de suite.`); }
    catch (e) {
      if (e instanceof ErreurApi && e.code === "apps-manquantes") setConfirmation({ titre: `Activer ${nom} avec ce qu’il lui faut ?`, message: e.message, bouton: "Activer avec ces apps", relancer: async () => { await faire(true); await onchange(); dire(`${nom} est activée, avec ce dont elle a besoin.`); } });
      else dire(messageDe(e), { alerte: true });
    } finally { setOccupe(null); }
  };
  const couper = (cle: string, nom: string) => setConfirmation({
    titre: `Couper ${nom} ?`, message: `${nom} ne sera plus disponible pour votre équipe. Ses données restent : vous pouvez la réactiver quand vous voulez. ${abo.formule === "carte" ? "Votre prix baisse tout de suite." : ""}`.trim(), bouton: `Couper ${nom}`,
    relancer: async () => { await api("POST", `${base}/abonnement/apps/${cle}/couper`); await onchange(); dire(`${nom} est coupée. Ses données restent.`); },
  });

  return (
    <div className="st-col">
      <p className="fd-caption">Activez ou coupez une app quand vous voulez. Une app coupée garde ses données. Une app dont une autre a besoin ne se coupe pas avant elle.</p>
      <div role="list" aria-label="Apps">
        {offres.apps.map((a) => {
          const active = actives.has(a.cle);
          return (
            <div className="fd-row cp-row" role="listitem" key={a.cle}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{a.nom} {active ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Activée</span> : <span className="fd-tag"><Ic i={PowerOff} />Coupée</span>}</span>
                <span className="fd-row-sub st-sub-souple">{ecrireMontant(a.prix)}{NBSP}par mois, à la carte (prix d’exemple)</span>
              </span>
              {gere && (active
                ? <button type="button" className="fd-btn fd-btn--small" aria-label={`Couper ${a.nom}`} onClick={() => couper(a.cle, a.nom)}><Ic i={PowerOff} />Couper</button>
                : <Bouton classe="fd-btn--small" aria-label={`Activer ${a.nom}`} occupe={occupe === a.cle} disabled={occupe !== null} onClick={() => void activer(a.cle, a.nom)}>{occupe !== a.cle && <Ic i={Power} />}Activer</Bouton>)}
            </div>
          );
        })}
      </div>
      {!gere && <p className="fd-caption">Votre rôle permet de voir les apps, pas de les activer ni de les couper.</p>}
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
          <p>Votre abonnement est résilié. Votre accès reste ouvert jusqu’au <b>{abo.accesJusquAu ? ecrireDate(abo.accesJusquAu) : "bout du mois"}</b>. Pour reprendre, choisissez un forfait dans l’onglet Formule.</p>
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
      <p>Votre accès reste ouvert jusqu’au {ecrireDate(acces)}. Après cette date, les apps payantes sont coupées, mais vos données restent et vous pouvez les récupérer. Pour reprendre, il suffit de choisir un forfait.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
