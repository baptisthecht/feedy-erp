/** Une soirée (A18) : ses ventes, ses participants, la publication, le report, l'annulation et le remboursement d'un billet. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { ArrowLeft, Copy, Info, ScanLine, Users } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Chiffre, Echec, ecrireHeure, ecrireInstant, entierDe, enSaisie, fuseauDe, NBSP, pluriel, Refus, Zone, depuisChamp, versChamp } from "./commun";
import type { Participant, Participants, SoireeLigne } from "./formes";
import { ETATS_SOIREE } from "./Soirees";

export function SoireeFiche() {
  const { soireeId = "" } = useParams();
  const { base, peut, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [liste, gens] = await Promise.all([api<SoireeLigne[]>("GET", `${base}/soirees`), api<Participants>("GET", `${base}/soirees/${soireeId}/participants`).catch((e) => { if (e?.statut === 404) return null; throw e; })]);
    return { soiree: liste.find((s) => s.id === soireeId) ?? null, gens };
  }, [base, soireeId]);
  const [fenetre, setFenetre] = useState<"modifier" | "reporter" | "annuler" | null>(null);
  const [aRembourser, setARembourser] = useState<Participant | null>(null);
  const [occupe, setOccupe] = useState(false);
  const retour = <Link to="/soirees"><Ic i={ArrowLeft} /> Soirées</Link>;

  if (etat.phase === "erreur") return <><Tete titre="Soirée" sous={retour} /><Echec erreur={etat.erreur} recharger={recharger} quoi="cette soirée" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Soirée" sous="Chargement" /><Attente quoi="de la soirée" lignes={3} /></>;
  const { soiree: s, gens } = etat.donnees;
  if (!s || !gens) return <><Tete titre="Soirée" sous={retour} /><Vide icone={Info} pastel={6} titre="Soirée introuvable">Cette soirée n’existe pas ou plus. Retournez à la liste des soirées.</Vide></>;

  const [mot, classe] = ETATS_SOIREE[s.etat], gerer = peut("soirees.gerer");
  const publier = async () => {
    setOccupe(true);
    try { await api("POST", `${base}/soirees/${s.id}/publier`); await recharger(); dire("La soirée est en vente. Partagez son adresse à vos clients."); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  const copier = async () => {
    try { await navigator.clipboard.writeText(s.adresse); dire("L’adresse de la page est copiée."); } catch { dire("Copiez l’adresse à la main : elle est affichée sous le titre.", { alerte: true }); }
  };

  return (
    <>
      <Tete titre={s.titre} sous={retour} />
      <p className="fi-sous"><span className={`fd-status ${classe}`.trim()}>{mot}</span> · {ecrireInstant(s.debut, fuseau)} · {s.prix === 0 ? "Gratuite" : `${ecrireMontant(s.prix)} la place`}</p>
      {s.etat === "publiee" && <p className="fd-caption st-note">Page à partager : <span className="fi-code">{s.adresse}</span> · Les ventes se ferment le {ecrireInstant(s.finVentes, fuseau)}.</p>}
      {s.etat === "brouillon" && <p className="fd-caption st-note">Cette soirée n’est pas encore visible de vos clients. Publiez-la quand elle est prête.</p>}

      <div className="fi-actions">
        {gerer && s.etat === "brouillon" && <Bouton occupe={occupe} onClick={() => void publier()}>Publier la soirée</Bouton>}
        {s.etat === "publiee" && <Bouton classe="fd-btn--secondary" onClick={() => void copier()}><Ic i={Copy} />Copier l’adresse</Bouton>}
        {peut("soirees.valider") && s.etat === "publiee" && <Link className="fd-btn fd-btn--secondary" to="/soirees/entree"><Ic i={ScanLine} />Pointer à l’entrée</Link>}
        {gerer && s.etat !== "annulee" && <Bouton classe="fd-btn--secondary" onClick={() => setFenetre("modifier")}>Modifier</Bouton>}
        {gerer && s.etat !== "annulee" && <Bouton classe="fd-btn--secondary" onClick={() => setFenetre("reporter")}>Reporter</Bouton>}
        {gerer && s.etat !== "annulee" && <Bouton classe="fd-btn--secondary" onClick={() => setFenetre("annuler")}>Annuler la soirée</Bouton>}
      </div>

      <div className="fi-chiffres">
        <Chiffre nom="Places vendues" valeur={`${s.placesVendues}${NBSP}/${NBSP}${s.places}`} aide={`${pluriel(s.placesRestantes, "place restante", "places restantes")}`} />
        <Chiffre nom="Attendus" valeur={gens.attendus} aide="Places payées, pas encore pointées" />
        <Chiffre nom="Arrivés" valeur={gens.arrives} aide="Places pointées à l’entrée" />
      </div>

      {gens.options.length > 0 && (
        <section className="fi-section" aria-label="Options choisies">
          <div className="fd-section-header"><h2>Options choisies</h2></div>
          <div role="list">{gens.options.map((o) => (
            <div className="fd-row fi-row" role="listitem" key={o.nom}><span className="fd-row-main"><span className="fd-row-title">{o.nom}</span></span><span className="fd-row-end"><b className="fd-num">{o.quantite}</b></span></div>
          ))}</div>
        </section>
      )}

      <section className="fi-section" aria-label="Participants">
        <div className="fd-section-header"><h2>Participants</h2></div>
        {gens.participants.length === 0 ? (
          <Vide icone={Users} pastel={4} titre="Aucun billet pour l’instant">{s.etat === "brouillon" ? "Les billets arrivent ici dès que la soirée est publiée et que vos clients réservent." : "Les billets payés arrivent ici. Une place retenue mais pas payée revient à la vente au bout d’un quart d’heure."}</Vide>
        ) : (
          <div role="list">{gens.participants.map((p) => (
            <div className="fd-row fi-row" role="listitem" key={p.billetId}>
              <span className="fd-row-main">
                <span className="fd-row-title">{p.nom} · {pluriel(p.places, "place", "places")}</span>
                <span className="fd-row-sub"><span className="fi-code">{p.code}</span> · {ecrireMontant(p.montant)}{p.choix.length ? ` · ${p.choix.map((c) => `${c.quantite}${NBSP}× ${c.nom}`).join(", ")}` : ""}{p.email ? ` · ${p.email}` : ""}{p.telephone ? ` · ${p.telephone}` : ""}</span>
              </span>
              <span className="fd-row-end st-line">
                {p.etat === "arrive" ? <span className="fd-status fd-status--positive">Arrivé{p.arriveLe ? ` à ${ecrireHeure(p.arriveLe, fuseau)}` : ""}</span> : <span className="fd-status fd-status--warning">Attendu</span>}
                {gerer && p.etat === "paye" && <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setARembourser(p)}>Rembourser</Bouton>}
              </span>
            </div>
          ))}</div>
        )}
      </section>

      {gens.aRembourser.length > 0 && (
        <section className="fi-section" aria-label="À rembourser">
          <div className="fd-banner fd-banner--warning"><Ic i={Info} /><div className="fd-banner-main"><b>{pluriel(gens.aRembourser.length, "billet est à rembourser", "billets sont à rembourser")}</b><span>Feedy prévient les clients, mais ne commande pas encore le remboursement : faites-le chez votre prestataire de paiement avec les montants ci-dessous.</span></div></div>
          <div role="list">{gens.aRembourser.map((r) => (
            <div className="fd-row fi-row" role="listitem" key={r.billetId}><span className="fd-row-main"><span className="fd-row-title">{r.nom}</span><span className="fd-row-sub">{r.email ?? "Pas d’e-mail"}</span></span><span className="fd-row-end"><b className="fd-num">{ecrireMontant(r.montant)}</b></span></div>
          ))}</div>
        </section>
      )}

      {fenetre === "modifier" && <Modifier s={s} onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("La soirée est modifiée."); }} />}
      {fenetre === "reporter" && <Reporter s={s} onFermer={() => setFenetre(null)} onFait={async (n) => { await recharger(); dire(n > 0 ? `La soirée est reportée. ${pluriel(n, "participant est prévenu", "participants sont prévenus")} par e-mail.` : "La soirée est reportée."); }} />}
      {fenetre === "annuler" && <AnnulerSoiree s={s} onFermer={() => setFenetre(null)} onFait={async (n) => { await recharger(); dire(n.billets > 0 ? `La soirée est annulée. ${pluriel(n.billets, "billet", "billets")}, dont ${ecrireMontant(n.aRembourser)} à rembourser.` : "La soirée est annulée."); }} />}
      {aRembourser && <Rembourser p={aRembourser} onFermer={() => setARembourser(null)} onFait={async (m) => { await recharger(); dire(`Le billet est annulé. ${ecrireMontant(m)} sont à rembourser au client.`); }} />}
    </>
  );
}

function Modifier({ s, onFermer, onFait }: { s: SoireeLigne; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [v, setV] = useState({ titre: s.titre, description: "", menu: "", places: String(s.places), finVentes: versChamp(s.finVentes), prix: enSaisie(s.prix) });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof v | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = (k: keyof typeof v, x: string) => { setV((y) => ({ ...y, [k]: x })); setErreur({}); };
  const vendues = s.placesVendues > 0;
  const valider = async () => {
    const e: typeof erreur = {}, places = entierDe(v.places), fin = depuisChamp(v.finVentes);
    let prix = s.prix;
    if (!v.titre.trim()) e.titre = "Donnez un nom à la soirée.";
    if (places === null || places < 1) e.places = "Indiquez le nombre de places.";
    else if (places < s.placesVendues) e.places = `${pluriel(s.placesVendues, "place est déjà vendue", "places sont déjà vendues")} : vous ne pouvez pas descendre sous ce nombre.`;
    if (!fin || new Date(fin) > new Date(s.debut)) e.finVentes = "La vente doit se terminer au plus tard au début de la soirée.";
    try { prix = lireMontant(v.prix); if (prix < 0) throw new Error(); } catch { e.prix = "Indiquez le prix d’une place, par exemple 45,00."; }
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try {
      await api("PATCH", `${base}/soirees/${s.id}`, { titre: v.titre.trim(), ...(v.description.trim() && { description: v.description.trim() }), ...(v.menu.trim() && { menu: v.menu.trim() }), places: places!, finVentes: fin!, ...(!vendues && prix !== s.prix && { prix }) });
      await onFait(); onFermer();
    } catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Modifier la soirée" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer les changements</Bouton></>}>
      <div className="fd-form">
        <Champ id="sm-titre" classe="is-wide" libelle="Nom de la soirée" valeur={v.titre} onChange={(x) => regler("titre", x)} erreur={erreur.titre} autoComplete="off" />
        <Champ id="sm-places" libelle="Nombre de places" type="number" min={Math.max(1, s.placesVendues)} inputMode="numeric" valeur={v.places} onChange={(x) => regler("places", x)} erreur={erreur.places} aide={vendues ? `Pas en dessous de ${s.placesVendues}, les places déjà vendues.` : undefined} />
        <Champ id="sm-fin" libelle="Fin des ventes" type="datetime-local" valeur={v.finVentes} onChange={(x) => regler("finVentes", x)} erreur={erreur.finVentes} />
        <Champ id="sm-prix" libelle="Prix d’une place, en €" inputMode="decimal" disabled={vendues} valeur={v.prix} onChange={(x) => regler("prix", x)} erreur={erreur.prix} aide={vendues ? "Des places sont déjà vendues : le prix ne change plus." : undefined} />
        <Zone id="sm-menu" classe="is-wide" libelle="Nouveau menu" valeur={v.menu} onChange={(x) => regler("menu", x)} aide="Laissez vide pour garder le menu actuel." />
        <Zone id="sm-desc" classe="is-wide" libelle="Nouvelle description" valeur={v.description} onChange={(x) => regler("description", x)} aide="Laissez vide pour garder la description actuelle." />
      </div>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

function Reporter({ s, onFermer, onFait }: { s: SoireeLigne; onFermer: () => void; onFait: (prevenus: number) => Promise<void> }) {
  const { base } = useEtablissement();
  const [quand, setQuand] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const iso = depuisChamp(quand);
    if (!iso || new Date(iso).getTime() <= Date.now()) { setErreur("Choisissez une nouvelle date à venir."); return; }
    setOccupe(true);
    try { const r = await api<{ prevenus: number }>("POST", `${base}/soirees/${s.id}/reporter`, { debut: iso }); await onFait(r.prevenus); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Reporter la soirée" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Reporter la soirée</Bouton></>}>
      <p className="fd-caption">Les billets restent valables avec le même code. Les participants sont prévenus par e-mail et peuvent demander à être remboursés : vous le faites ensuite billet par billet.</p>
      <Champ id="sr-quand" libelle="Nouvelle date et heure" type="datetime-local" valeur={quand} onChange={(v) => { setQuand(v); setErreur(undefined); }} erreur={erreur} autoFocus />
    </Fenetre>
  );
}

function AnnulerSoiree({ s, onFermer, onFait }: { s: SoireeLigne; onFermer: () => void; onFait: (r: { billets: number; aRembourser: number }) => Promise<void> }) {
  const { base } = useEtablissement();
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!raison.trim()) { setErreur("Indiquez pourquoi la soirée est annulée : les participants la liront."); return; }
    setOccupe(true);
    try { const r = await api<{ billets: number; aRembourser: number }>("POST", `${base}/soirees/${s.id}/annuler`, { raison: raison.trim() }); await onFait(r); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Annuler la soirée" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder la soirée</Bouton><Bouton type="submit" occupe={occupe}>Annuler la soirée</Bouton></>}>
      <p>Tous les billets payés seront à rembourser en totalité, et chaque participant sera prévenu par e-mail. Cela ne se défait pas.</p>
      <Zone id="sa-raison" libelle="Pourquoi annulez-vous ?" valeur={raison} onChange={(v) => { setRaison(v); setErreur(undefined); }} erreur={erreur} aide="Cette raison figure dans l’e-mail envoyé aux participants." autoFocus />
    </Fenetre>
  );
}

function Rembourser({ p, onFermer, onFait }: { p: Participant; onFermer: () => void; onFait: (montant: number) => Promise<void> }) {
  const { base } = useEtablissement();
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!raison.trim()) { setErreur("Indiquez la raison du remboursement."); return; }
    setOccupe(true);
    try { const r = await api<{ aRembourser: number }>("POST", `${base}/soiree-billets/${p.billetId}/rembourser`, { raison: raison.trim() }); await onFait(r.aRembourser); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Rembourser ce billet" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder le billet</Bouton><Bouton type="submit" occupe={occupe}>Rembourser le billet</Bouton></>}>
      <p>Le billet de {p.nom} ({pluriel(p.places, "place", "places")}, {ecrireMontant(p.montant)}) est annulé et ses places reviennent à la vente. Le remboursement lui-même se fait chez votre prestataire de paiement.</p>
      <Zone id="sb-raison" libelle="Raison du remboursement" valeur={raison} onChange={(v) => { setRaison(v); setErreur(undefined); }} erreur={erreur} autoFocus />
    </Fenetre>
  );
}
