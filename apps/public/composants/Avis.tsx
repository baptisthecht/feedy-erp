"use client";
/** Donner son avis (A14) : une page publique, sans compte, aux couleurs du restaurant. Une note de 1 à 5, un commentaire facultatif, puis le merci. */
import { CircleCheck, ExternalLink, Star, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { appelApi, messageDe } from "@/lib/client";
import { jourFr, NB } from "@/lib/texte";
import { type AvisPage, type AvisRecu, Refus } from "@/lib/types";
import { Pied, Propulse } from "./briques";
import { Alerte, Ecran, HautResto } from "./communs";

/** Chaque note a son mot : on ne choisit pas seulement des étoiles. */
export const MOTS_NOTE: Record<number, string> = { 1: "À revoir", 2: "Décevant", 3: "Correct", 4: "Très bien", 5: "Excellent" };

function Etoiles({ n }: { n: number }) {
  return <span className="pc-etoiles" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <Star className={`fd-icon${i <= n ? " is-on" : ""}`} key={i} />)}</span>;
}

export const nomDe = (r: AvisPage["restaurant"]) => (typeof r === "string" ? r : r.nom);
export const teinteDe = (r: AvisPage["restaurant"]) => (typeof r === "string" ? undefined : r.teinte);

export function Avis({ jeton, page }: { jeton: string; page: AvisPage }) {
  const nom = nomDe(page.restaurant);
  const [note, setNote] = useState<number | null>(null);
  const [commentaire, setCommentaire] = useState("");
  const [erreurNote, setErreurNote] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [recu, setRecu] = useState<AvisRecu | null>(null);
  const [deja, setDeja] = useState(page.dejaRepondu);
  const premiere = useRef(true);

  // quand l'écran change (le merci, ou « déjà répondu »), le lecteur d'écran est amené sur son titre
  useEffect(() => {
    if (premiere.current) { premiere.current = false; return; }
    document.querySelector<HTMLElement>(".pc-app h1")?.focus();
    document.querySelector(".pc-app > .fd-sheet")?.scrollTo({ top: 0 });
  }, [recu, deja]);

  const envoyer = async () => {
    if (note === null) {
      setErreurNote("Choisissez une note de 1 à 5.");
      document.getElementById("pc-avis-1")?.focus();
      return;
    }
    // le bouton est désactivé pendant l'envoi : l'avis ne part pas deux fois
    if (envoi) return;
    setEnvoi(true); setRefus(null); setErreurNote(null);
    try {
      setRecu(await appelApi<AvisRecu>("POST", `/avis/${encodeURIComponent(jeton)}`, { note, ...(commentaire.trim() && { commentaire: commentaire.trim() }) }));
    } catch (e) {
      if (e instanceof Refus && e.code === "deja-repondu") setDeja(true);
      else if (e instanceof Refus && e.code === "note-invalide") { setErreurNote(e.message); document.getElementById("pc-avis-1")?.focus(); }
      else { setRefus(messageDe(e)); document.querySelector(".pc-app > .fd-sheet")?.scrollTo({ top: 0 }); }
    }
    setEnvoi(false);
  };

  return (
    <Ecran teinte={teinteDe(page.restaurant)}>
      {recu ? (
        <>
          <HautResto nom={nom} titre="Merci pour votre avis" mention={`Votre visite du ${jourFr(page.visite)}`} />
          <main className="fd-sheet">
            <div className="fd-card pc-bloc">
              <b>Votre note</b>
              <p className="pc-m0 pc-note-merci"><Etoiles n={recu.note} />{recu.note} sur 5{NB}: {(MOTS_NOTE[recu.note] ?? "").toLowerCase()}</p>
            </div>
            {/* proposé à tous les clients, quelle que soit la note */}
            {recu.publier.propose && recu.publier.lien && (
              <div className="fd-card pc-bloc">
                <b>Partager votre avis</b>
                <p className="pc-m0">Vous pouvez aussi le publier en ligne, pour aider d’autres clients à choisir ce restaurant.</p>
                <a className="fd-btn" href={recu.publier.lien} target="_blank" rel="noopener noreferrer">Publier mon avis<ExternalLink className="fd-icon" aria-hidden="true" /><span className="fd-sr"> (s’ouvre dans un nouvel onglet)</span></a>
              </div>
            )}
            <p className="fd-caption pc-m0">Vous pouvez fermer cette page.</p>
            <Propulse />
          </main>
        </>
      ) : deja ? (
        <>
          <HautResto nom={nom} titre="Votre avis est déjà envoyé" mention={`Votre visite du ${jourFr(page.visite)}`} />
          <main className="fd-sheet">
            <div className="fd-empty pc-vide-haut">
              <span className="fd-badge" data-pastel="5" aria-hidden="true"><CircleCheck className="fd-icon" /></span>
              <b className="pc-vide-titre">Merci, nous l’avons bien reçu</b>
              <p>Un lien ne sert qu’une fois. Vous n’avez rien d’autre à faire.</p>
            </div>
            <Propulse />
          </main>
        </>
      ) : (
        <>
          <HautResto nom={nom} titre="Votre avis" mention={`Votre visite du ${jourFr(page.visite)}`} />
          <main className="fd-sheet">
            {refus && <Alerte titre="Votre avis n’est pas parti.">{refus}</Alerte>}
            <form className="pc-form" id="pc-avis" noValidate onSubmit={(e) => { e.preventDefault(); void envoyer(); }}>
              <fieldset className={`fd-options${erreurNote ? " is-missing" : ""}`} aria-describedby={erreurNote ? "pc-avis-erreur" : undefined}>
                <legend>Comment s’est passée votre visite{NB}?<small>Choisissez une note de 1 à 5</small></legend>
                {[5, 4, 3, 2, 1].map((n) => (
                  <label className="fd-option" key={n}>
                    <span className="fd-option-name">{MOTS_NOTE[n]}<small>{n} sur 5</small></span>
                    <Etoiles n={n} />
                    <input className="fd-radio" type="radio" name="pc-avis-note" id={`pc-avis-${n}`} value={n} checked={note === n} onChange={() => { setNote(n); setErreurNote(null); }} />
                  </label>
                ))}
              </fieldset>
              {erreurNote && <span className="fd-error" id="pc-avis-erreur" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" />{erreurNote}</span>}
              <div className="fd-field">
                <label htmlFor="pc-avis-commentaire">Un commentaire <small>(facultatif)</small></label>
                <textarea className="fd-input" id="pc-avis-commentaire" value={commentaire} maxLength={2000} onChange={(e) => setCommentaire(e.target.value)} placeholder="Ce qui vous a plu, ou ce qui pourrait être mieux" />
              </div>
            </form>
            <Propulse />
          </main>
          <Pied><button className="fd-btn" type="submit" form="pc-avis" disabled={envoi} aria-busy={envoi}>{envoi && <span className="fd-spinner" aria-hidden="true" />}Envoyer mon avis</button></Pied>
        </>
      )}
    </Ecran>
  );
}
