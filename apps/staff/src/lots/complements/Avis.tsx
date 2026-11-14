/** Avis (A14) : la note moyenne et sa répartition, les avis avec leur visite, la réponse à un avis, ce que deviennent les demandes, et les réglages. */
import { MessageSquareText, Minus, Star, TrendingDown, TrendingUp } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, ErreurChamp, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhuiDans, ajouterJours, Attente, Echec, ecrireDate, ecrireInstant, ecrireMois, fuseauDe, NBSP, note, pluriel, Refus } from "./commun";
import type { AvisVu, ReglagesAvis, ResumeAvis, TableauAvis } from "./formes";

const PERIODES = [["30", "30 jours", 29], ["90", "90 jours", 89], ["365", "12 mois", 364]] as const;
const ONGLETS = [["avis", "Avis"], ["demandes", "Demandes"], ["reglages", "Réglages"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Avis() {
  const { base, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const [periode, setPeriode] = useState<(typeof PERIODES)[number][0]>("30");
  const [onglet, setOnglet] = useState<Onglet>("avis");
  const [etat, recharger] = useCharge(() => {
    const au = aujourdhuiDans(fuseau), jours = PERIODES.find((p) => p[0] === periode)![2];
    return api<TableauAvis>("GET", `${base}/avis?du=${ajouterJours(au, -jours)}&au=${au}`);
  }, [base, periode]);

  if (etat.phase === "erreur") return <><Tete titre="Avis" /><Echec erreur={etat.erreur} recharger={recharger} quoi="les avis" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Avis" sous="Chargement des avis" /><Attente quoi="des avis" /></>;
  const t = etat.donnees;

  return (
    <>
      <Tete titre="Avis" sous={`Du ${ecrireDate(t.periode.du)} au ${ecrireDate(t.periode.au)}`} />
      <div className="fd-pills cp-periode" role="group" aria-label="Période">
        {PERIODES.map(([k, nom]) => <button type="button" className="fd-pill st-cible" key={k} aria-pressed={periode === k} onClick={() => setPeriode(k)}>{nom}</button>)}
      </div>

      <Resume t={t} />

      <div className="fd-tabs st-onglets" role="tablist" aria-label="Avis">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setOnglet(k)}>{nom}</button>)}
      </div>
      {onglet === "avis" && <ListeAvis t={t} fuseau={fuseau} onRepondu={recharger} />}
      {onglet === "demandes" && <Demandes t={t} />}
      {onglet === "reglages" && <Reglages />}
    </>
  );
}

// ---------- La note et la répartition

function Resume({ t }: { t: TableauAvis }) {
  const r: ResumeAvis = t.resume;
  if (r.nombre === 0) return null;
  const e = t.evolution;
  const max = Math.max(1, ...(["1", "2", "3", "4", "5"] as const).map((k) => r.repartition[k]));
  return (
    <section className="cp-resume" aria-label="Note moyenne">
      <div className="cp-note">
        <span className="fd-label">Note moyenne</span>
        <b className="fd-hero"><Ic i={Star} />{r.moyenne !== null ? note(r.moyenne) : "–"}<span className="cp-sur">{NBSP}sur{NBSP}5</span></b>
        <span className="fd-caption">{pluriel(r.nombre, "avis", "avis")} sur la période</span>
        {e.ecart !== null && (
          <span className="cp-ecart">
            <Ic i={e.ecart > 0 ? TrendingUp : e.ecart < 0 ? TrendingDown : Minus} />
            {e.ecart === 0 ? "Comme" : `${e.ecart > 0 ? "+" : "−"}${NBSP}${Math.abs(e.ecart).toLocaleString("fr-FR", { maximumFractionDigits: 2 })}${NBSP}${Math.abs(e.ecart) > 1 ? "points" : "point"} par rapport à`} la période d’avant{t.precedent.moyenne !== null ? ` (${note(t.precedent.moyenne)})` : ""}
          </span>
        )}
        {e.ecartNombre !== 0 && <span className="fd-caption">{e.ecartNombre > 0 ? `${pluriel(e.ecartNombre, "avis de plus", "avis de plus")}` : `${pluriel(-e.ecartNombre, "avis de moins", "avis de moins")}`} que sur la période d’avant.</span>}
      </div>
      <figure className="cp-repartition">
        <figcaption className="fd-label">Répartition des notes</figcaption>
        {([5, 4, 3, 2, 1] as const).map((n) => {
          const v = r.repartition[String(n) as "1"], part = v / max;
          return (
            <div className="cp-ligne" key={n}>
              <span className="cp-ligne-nom">{n}{NBSP}sur{NBSP}5</span>
              <svg className="cp-trait" role="img" aria-label={`${pluriel(v, "avis", "avis")} à ${n} sur 5`} focusable="false">
                <rect className="cp-trait-fond" width="100%" height="100%" />
                {v > 0 && <rect className="cp-barre" width={`${Math.max(1.5, part * 100)}%`} height="100%" />}
              </svg>
              <span className="cp-ligne-valeur">{v}</span>
            </div>
          );
        })}
      </figure>
      {t.parMois.length > 1 && (
        <p className="fd-caption cp-mois-notes">Note de chaque mois : {t.parMois.map((m) => `${ecrireMois(m.mois)} ${note(m.moyenne)} (${m.nombre})`).join(" ; ")}.</p>
      )}
      {t.sujets.length > 0 && (
        <div className="cp-sujets">
          <span className="fd-label">Mots qui reviennent dans les commentaires</span>
          <div className="st-line st-line--serre">{t.sujets.map((s) => <span className="fd-tag" key={s.mot}>{s.mot}{NBSP}: {s.nombre}</span>)}</div>
        </div>
      )}
    </section>
  );
}

// ---------- Les avis

function Etoiles({ n }: { n: number }) {
  return <span className="fd-tag cp-etoiles"><Ic i={Star} />{n}{NBSP}sur{NBSP}5</span>;
}

function ListeAvis({ t, fuseau, onRepondu }: { t: TableauAvis; fuseau: string | undefined; onRepondu: () => Promise<void> }) {
  const { peut } = useEtablissement();
  const [reponse, setReponse] = useState<AvisVu | null>(null);
  if (t.avis.length === 0) return (
    <Vide icone={MessageSquareText} pastel={4} titre="Aucun avis sur cette période">
      Les demandes partent après la visite, selon le délai réglé. Les avis arrivent ici dès que vos clients répondent. Essayez une période plus longue, ou regardez l’onglet Demandes.
    </Vide>
  );
  return (
    <>
      <div role="list" aria-label="Avis">
        {t.avis.map((a) => {
          const v = a.visite, plats = v.plats.map((p) => (p.quantite > 1 ? `${p.quantite}${NBSP}× ${p.nom}` : p.nom));
          return (
            <article className="fd-card cp-avis" role="listitem" key={a.id}>
              <div className="cp-avis-tete"><Etoiles n={a.note} /><b>{a.client ?? "Client sans fiche"}</b><span className="fd-caption">{ecrireInstant(a.creeLe, fuseau)}</span></div>
              {a.commentaire ? <p className="cp-commentaire">{a.commentaire}</p> : <p className="fd-caption">Pas de commentaire, seulement la note.</p>}
              <p className="fd-caption">Visite du {ecrireInstant(v.le, fuseau)}{v.table ? `, table ${v.table}` : ""}{v.serveur ? `, servie par ${v.serveur}` : ""}{plats.length ? `. Plats : ${plats.join(", ")}.` : "."}</p>
              {a.reponse ? (
                <div className="cp-reponse">
                  <span className="fd-label">Votre réponse{a.reponse.par ? `, par ${a.reponse.par}` : ""}</span>
                  <p>{a.reponse.texte}</p>
                  {peut("avis.repondre") && <button type="button" className="fd-btn fd-btn--small" onClick={() => setReponse(a)}>Modifier la réponse</button>}
                </div>
              ) : peut("avis.repondre") ? (
                <button type="button" className="fd-btn fd-btn--small cp-repondre" onClick={() => setReponse(a)}>Répondre à cet avis</button>
              ) : <p className="fd-caption">Pas encore de réponse.</p>}
            </article>
          );
        })}
      </div>
      {reponse && <Repondre avis={reponse} onFermer={() => setReponse(null)} onFaite={onRepondu} />}
    </>
  );
}

/** Répondre : le serveur propose des modèles, à adapter ; la réponse est gardée chez Feedy, elle n'est pas publiée sur Google. */
function Repondre({ avis, onFermer, onFaite }: { avis: AvisVu; onFermer: () => void; onFaite: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [texte, setTexte] = useState(avis.reponse?.texte ?? "");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const [modeles] = useCharge(() => api<string[]>("GET", `${base}/avis/${avis.id}/modeles`), [base, avis.id]);
  const valider = async () => {
    if (!texte.trim()) { setErreur("Écrivez votre réponse avant de l’enregistrer."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/avis/${avis.id}/reponse`, { texte: texte.trim() }); await onFaite(); dire("Votre réponse est enregistrée."); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={avis.reponse ? "Modifier votre réponse" : "Répondre à cet avis"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer la réponse</Bouton></>}>
      <p className="fd-caption"><Etoiles n={avis.note} /> {avis.commentaire ?? "Pas de commentaire."}</p>
      {modeles.phase === "pret" && modeles.donnees.length > 0 && (
        <div className="cp-modeles">
          <span className="fd-label">Modèles de réponse, à adapter</span>
          {modeles.donnees.map((m, i) => (
            <button type="button" className="fd-btn fd-btn--secondary fd-btn--small cp-modele" key={i} onClick={() => { setTexte(m); setErreur(undefined); }}>{m}</button>
          ))}
        </div>
      )}
      <div className="fd-field">
        <label htmlFor="avis-reponse">Votre réponse</label>
        <textarea className="fd-input cp-grand" id="avis-reponse" value={texte} onChange={(e) => { setTexte(e.target.value); setErreur(undefined); }} aria-invalid={erreur ? true : undefined} aria-describedby="avis-reponse-e avis-reponse-a" autoFocus />
        <ErreurChamp id="avis-reponse-e">{erreur}</ErreurChamp>
        <small id="avis-reponse-a">Votre réponse est gardée dans Feedy. Elle n’est pas encore publiée sur Google : copiez-la là-bas si vous le souhaitez.</small>
      </div>
    </Fenetre>
  );
}

// ---------- Les demandes

function Demandes({ t }: { t: TableauAvis }) {
  const d = t.demandes, ecartees = Object.entries(d.ecartees), nEcartees = ecartees.reduce((a, [, n]) => a + n, 0);
  if (d.envoyees + nEcartees === 0) return (
    <Vide icone={MessageSquareText} pastel={4} titre="Aucune demande d’avis sur cette période">Une demande part par e-mail après chaque visite d’un client qui a donné son accord. Vérifiez le délai dans l’onglet Réglages.</Vide>
  );
  return (
    <div className="st-col st-col--large">
      <div className="cp-chiffres">
        <div className="fd-kpi cp-chiffre"><span>Demandes envoyées</span><b>{d.envoyees}</b></div>
        <div className="fd-kpi cp-chiffre"><span>Réponses reçues</span><b>{d.repondues}</b><small>{d.envoyees ? `${Math.round((d.repondues / d.envoyees) * 100)}${NBSP}% des demandes envoyées` : "Rien d’envoyé"}</small></div>
        <div className="fd-kpi cp-chiffre"><span>Demandes écartées</span><b>{nEcartees}</b></div>
      </div>
      <section aria-label="Demandes écartées">
        <div className="fd-section-header"><h2>Pourquoi des demandes n’ont pas été envoyées</h2></div>
        {ecartees.length === 0 ? <p className="fd-caption">Aucune demande écartée : toutes les visites éligibles ont reçu leur demande.</p> : (
          <div role="list">{ecartees.sort((a, b) => b[1] - a[1]).map(([raison, n]) => (
            <div className="fd-row cp-row" role="listitem" key={raison}>
              <span className="fd-row-main"><span className="fd-row-title st-titre-souple">{d.raisons[raison] ?? raison}</span></span>
              <span className="fd-row-end">{pluriel(n, "visite", "visites")}</span>
            </div>
          ))}</div>
        )}
      </section>
    </div>
  );
}

// ---------- Les réglages

function Reglages() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<ReglagesAvis>("GET", `${base}/avis-reglages`), [base]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages des avis" />;
  if (etat.phase === "chargement") return <Attente quoi="des réglages" lignes={3} />;
  return <FormulaireReglages r={etat.donnees} modifiable={peut("avis.regler")} onFait={recharger} />;
}

function FormulaireReglages({ r, modifiable, onFait }: { r: ReglagesAvis; modifiable: boolean; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [s, setS] = useState({ delaiJours: String(r.delaiJours), heure: String(r.heure), seuilAlerte: String(r.seuilAlerte), sujet: r.sujet ?? "", message: r.message ?? "", lienGoogle: r.lienGoogle ?? "" });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = (k: keyof typeof s, v: string) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const entier = (v: string, min: number, max: number) => /^\d+$/.test(v.trim()) && Number(v) >= min && Number(v) <= max;
  const valider = async () => {
    const e: typeof erreur = {};
    if (!entier(s.delaiJours, 0, 7)) e.delaiJours = "Le délai est de 0 à 7 jours après la visite.";
    if (!entier(s.heure, 0, 23)) e.heure = "L’heure d’envoi va de 0 à 23.";
    if (!entier(s.seuilAlerte, 1, 4)) e.seuilAlerte = "La note qui vous prévient va de 1 à 4.";
    if (s.lienGoogle.trim() && !/^https:\/\/\S+$/.test(s.lienGoogle.trim())) e.lienGoogle = "Le lien doit commencer par https://, par exemple l’adresse de votre fiche Google.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try {
      await api("PUT", `${base}/avis-reglages`, { delaiJours: Number(s.delaiJours), heure: Number(s.heure), seuilAlerte: Number(s.seuilAlerte), sujet: s.sujet.trim() || null, message: s.message.trim() || null, lienGoogle: s.lienGoogle.trim() || null });
      await onFait(); dire("Les réglages des avis sont enregistrés.");
    } catch (x) { setErreur({ autre: messageDe(x) }); } finally { setOccupe(false); }
  };
  return (
    <form className="cp-reglages" onSubmit={(ev) => { ev.preventDefault(); void valider(); }} noValidate>
      <fieldset className="cp-fiche st-col st-col--large" disabled={!modifiable || occupe}>
        <p className="fd-caption">La demande part par e-mail, après la visite, aux clients qui ont donné leur accord. Elle ne part qu’une fois par visite.</p>
        <div className="fd-form st-prix">
          <Champ id="avis-delai" libelle="Délai après la visite, en jours" type="number" min={0} max={7} inputMode="numeric" valeur={s.delaiJours} onChange={(v) => regler("delaiJours", v)} erreur={erreur.delaiJours} aide="0 envoie le jour même, 1 le lendemain." />
          <Champ id="avis-heure" libelle="Heure d’envoi" type="number" min={0} max={23} inputMode="numeric" valeur={s.heure} onChange={(v) => regler("heure", v)} erreur={erreur.heure} aide="De 0 à 23 heures." />
          <Champ id="avis-seuil" libelle="Note qui vous prévient" type="number" min={1} max={4} inputMode="numeric" valeur={s.seuilAlerte} onChange={(v) => regler("seuilAlerte", v)} erreur={erreur.seuilAlerte} aide="Un avis à cette note ou en dessous prévient le gérant." />
        </div>
        <div className="fd-form">
          <Champ id="avis-sujet" libelle="Objet de l’e-mail" classe="is-wide" valeur={s.sujet} onChange={(v) => regler("sujet", v)} placeholder="Comment s’est passé votre repas chez {restaurant} ?" autoComplete="off" />
          <div className="fd-field is-wide">
            <label htmlFor="avis-message">Message</label>
            <textarea className="fd-input cp-grand" id="avis-message" value={s.message} onChange={(e) => regler("message", e.target.value)} aria-describedby="avis-message-a" placeholder="Laissez vide pour utiliser le message proposé par Feedy." />
            <small id="avis-message-a">Vous pouvez écrire {"{prenom}"}, {"{restaurant}"} et {"{lien}"} : Feedy les remplace. Le lien de l’avis figure toujours dans le message.</small>
          </div>
          <Champ id="avis-lien" libelle="Lien pour publier l’avis en ligne" classe="is-wide" type="url" valeur={s.lienGoogle} onChange={(v) => regler("lienGoogle", v)} erreur={erreur.lienGoogle} placeholder="https://" autoComplete="off" aide="Facultatif. L’adresse de votre fiche Google, par exemple." />
        </div>
        <Refus>{erreur.autre}</Refus>
      </fieldset>
      {modifiable ? <Bouton type="submit" classe="st-bloc" occupe={occupe}>Enregistrer les réglages</Bouton> : <p className="fd-caption st-note">Votre rôle permet de lire ces réglages, pas de les changer.</p>}
    </form>
  );
}
