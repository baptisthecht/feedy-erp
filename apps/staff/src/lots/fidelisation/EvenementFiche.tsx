/** Un événement privé (A35) : la demande, le devis (lignes, acompte), l'envoi, l'acompte reçu, la confirmation, ce qu'il reste à faire. */
import { ecrireMontant, ecrireTaux, lireMontant } from "@feedy/core";
import { ArrowLeft, Check, Info, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhui, Attente, Echec, ecrireDate, ecrireInstant, enSaisie, entierDe, fuseauDe, NBSP, pluriel, Refus, Zone } from "./commun";
import type { DevisVu, EvenementDetail, LigneEnvoyee, PlatDeCarte, ReglagesEvenements } from "./formes";
import { ETATS_EVENEMENT, NOMS_SORTES } from "./Evenements";

const ETATS_DEVIS: Record<DevisVu["etat"], [string, string]> = { brouillon: ["Pas encore envoyé", ""], envoye: ["Envoyé, en attente de réponse", "fd-status--warning"], accepte: ["Accepté", "fd-status--positive"], refuse: ["Refusé par le client", "fd-status--alert"], remplace: ["Remplacé", ""] };
const MOYENS = ["Espèces", "Virement", "Carte bancaire", "Chèque", "Autre"];
const acompteDe = (total: number, pourcent: number) => (total > 0 ? Math.round((total * pourcent) / 100) : 0);

export function EvenementFiche() {
  const { evenementId = "" } = useParams();
  const { base, peut, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<EvenementDetail>("GET", `${base}/evenements/${evenementId}`), [base, evenementId]);
  const [fenetre, setFenetre] = useState<"devis" | "envoyer" | "acompte" | "annuler" | "tache" | null>(null);
  const [occupe, setOccupe] = useState(false);
  const retour = <Link to="/evenements"><Ic i={ArrowLeft} /> Événements</Link>;

  if (etat.phase === "erreur") return <><Tete titre="Événement" sous={retour} /><Echec erreur={etat.erreur} recharger={recharger} quoi="cet événement" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Événement" sous="Chargement" /><Attente quoi="de l’événement" lignes={3} /></>;
  const x = etat.donnees, gerer = peut("evenements.gerer");
  const [mot, classe] = ETATS_EVENEMENT[x.etat];
  const courant = x.devis.find((d) => d.etat !== "remplace") ?? null;
  const ouvert = x.etat === "demande" || x.etat === "devis-envoye";
  const agir = async (chemin: string, message: string, corps?: unknown) => {
    setOccupe(true);
    try { await api("POST", `${base}/${chemin}`, corps); await recharger(); dire(message); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };

  return (
    <>
      <Tete titre={`${NOMS_SORTES[x.sorte]} · ${x.nom}`} sous={retour} />
      <p className="fi-sous"><span className={`fd-status ${classe}`.trim()}>{mot}</span> · {ecrireDate(x.date)}{x.heure ? ` · ${x.heure}` : ""} · {pluriel(x.convives, "personne", "personnes")}</p>
      {x.etat === "annule" && x.raisonAnnulation && <div className="fd-banner fd-banner--alert fi-bandeau"><Ic i={Info} /><div className="fd-banner-main"><b>Événement annulé</b><span>{x.raisonAnnulation}</span></div></div>}

      <section className="fi-section" aria-label="La demande">
        <div className="fd-section-header"><h2>La demande</h2></div>
        <div className="fi-apercu">
          <p><b>{x.nom}</b>{x.email ? ` · ${x.email}` : ""}{x.telephone ? ` · ${x.telephone}` : ""}</p>
          <p className="fd-caption">{x.origine === "en-ligne" ? "Reçue par le formulaire du site." : "Saisie par l’équipe."}{x.lieu ? ` Lieu : ${x.lieu}.` : ""}</p>
          {x.message ? <p className="fi-texte">{x.message}</p> : <p className="fd-caption">Pas de message.</p>}
        </div>
      </section>

      <section className="fi-section" aria-label="Le devis">
        <div className="fd-section-header"><h2>Le devis</h2>{gerer && ouvert && <Bouton classe="fd-btn--small" onClick={() => setFenetre("devis")}>{courant ? "Refaire le devis" : "Faire le devis"}</Bouton>}</div>
        {!courant ? <p className="fd-caption">{ouvert ? "Aucun devis pour l’instant. Ajoutez des plats de la carte ou des lignes libres, puis envoyez-le au client." : "Aucun devis n’a été fait pour cet événement."}</p> : <DevisBloc d={courant} fuseau={fuseau} />}
        {gerer && courant && (courant.etat === "brouillon" || courant.etat === "envoye") && ouvert && (
          <div className="fi-actions"><Bouton onClick={() => setFenetre("envoyer")}>{courant.etat === "envoye" ? "Renvoyer le devis" : "Envoyer le devis"}</Bouton></div>
        )}
        {x.devis.filter((d) => d.etat === "remplace" || d.etat === "refuse").length > 0 && (
          <p className="fd-caption st-note">Versions précédentes : {x.devis.filter((d) => d !== courant).map((d) => `version ${d.version} (${ETATS_DEVIS[d.etat][0].toLowerCase()}, ${ecrireMontant(d.totalTtc)})`).join(", ")}.</p>
        )}
      </section>

      {x.acompte && (
        <section className="fi-section" aria-label="L’acompte">
          <div className="fd-section-header"><h2>L’acompte</h2></div>
          <div className="fd-row fi-row">
            <span className="fd-row-main"><span className="fd-row-title">{ecrireMontant(x.acompte.montant)}</span><span className="fd-row-sub">{x.acompte.etat === "recu" ? `Reçu${x.acompte.moyen ? ` : ${x.acompte.moyen}` : ""}${x.acompte.recuLe ? `, le ${ecrireInstant(x.acompte.recuLe, fuseau)}` : ""}` : "Pas encore reçu"}</span></span>
            <span className="fd-row-end">{x.acompte.etat === "recu" ? <span className="fd-status fd-status--positive">Reçu</span> : <span className="fd-status fd-status--warning">À recevoir</span>}</span>
          </div>
          {gerer && x.acompte.etat === "a-recevoir" && (x.etat === "accepte" || x.etat === "confirme") && <div className="fi-actions"><Bouton onClick={() => setFenetre("acompte")}>Noter l’acompte reçu</Bouton></div>}
          <p className="fd-caption st-note">Feedy ne prend aucun paiement pour les événements : encaissez l’acompte vous-même, puis notez-le ici.</p>
        </section>
      )}

      {gerer && x.etat === "accepte" && (
        <div className="fi-actions">
          <Bouton occupe={occupe} disabled={x.acompte?.etat === "a-recevoir"} onClick={() => void agir(`evenements/${x.id}/confirmer`, "L’événement est confirmé. Les tâches de préparation sont ajoutées.")}><Ic i={Check} />Confirmer l’événement</Bouton>
          {x.acompte?.etat === "a-recevoir" && <span className="fd-caption">Notez d’abord l’acompte reçu.</span>}
        </div>
      )}

      <section className="fi-section" aria-label="Ce qu’il reste à faire">
        <div className="fd-section-header"><h2>Ce qu’il reste à faire</h2>{gerer && x.etat !== "annule" && x.etat !== "passe" && <Bouton classe="fd-btn--small fd-btn--secondary" onClick={() => setFenetre("tache")}><Ic i={Plus} />Ajouter une tâche</Bouton>}</div>
        {x.resteAFaire.length === 0 ? <p className="fd-caption">Rien à faire : cet événement est annulé ou passé.</p> : (
          <div role="list">{x.resteAFaire.map((p) => <Point key={p.cle} p={p} modifiable={gerer && p.origine === "manuel" && x.etat !== "annule"} onChange={recharger} />)}</div>
        )}
      </section>

      {gerer && x.etat !== "annule" && x.etat !== "passe" && <div className="fi-actions"><Bouton classe="fd-btn--secondary" onClick={() => setFenetre("annuler")}>Annuler l’événement</Bouton></div>}

      {fenetre === "devis" && <EditeurDevis x={x} courant={courant} onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("Le devis est enregistré. Envoyez-le au client quand il est prêt."); }} />}
      {fenetre === "envoyer" && courant && <EnvoyerDevis x={x} d={courant} onFermer={() => setFenetre(null)} onFait={async (email) => { await recharger(); dire(`Le devis est envoyé à ${email}.`); }} />}
      {fenetre === "acompte" && <AcompteRecu x={x} onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("L’acompte est noté comme reçu."); }} />}
      {fenetre === "annuler" && <AnnulerEvenement x={x} onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("L’événement est annulé."); }} />}
      {fenetre === "tache" && <AjouterTache x={x} onFermer={() => setFenetre(null)} onFait={async () => { await recharger(); dire("La tâche est ajoutée."); }} />}
    </>
  );
}

function DevisBloc({ d, fuseau }: { d: DevisVu; fuseau: string | undefined }) {
  const [mot, classe] = ETATS_DEVIS[d.etat], acompte = acompteDe(d.totalTtc, d.acomptePourcent);
  return (
    <div className="st-col">
      <p><span className={`fd-status ${classe}`.trim()}>{mot}</span> · Version {d.version}{d.valableJusquAu && d.etat === "envoye" ? ` · valable jusqu’au ${ecrireInstant(d.valableJusquAu, fuseau).split(" à ")[0]}` : ""}{d.accepteLe ? ` · accepté le ${ecrireInstant(d.accepteLe, fuseau)}${d.acceptePar ? ` par ${d.acceptePar}` : ""}` : ""}</p>
      <div role="list">{d.lignes.map((l, i) => (
        <div className="fd-row fi-row" role="listitem" key={i}>
          <span className="fd-row-main"><span className="fd-row-title">{l.libelle}</span><span className="fd-row-sub">{l.quantite}{NBSP}× {ecrireMontant(l.prixUnitaire)} · TVA {ecrireTaux(l.taux)}</span></span>
          <span className="fd-row-end"><b className="fd-num">{ecrireMontant(l.prixUnitaire * l.quantite)}</b></span>
        </div>
      ))}</div>
      <div className="fi-totaux">
        <div className="fi-total-ligne"><span>Total hors taxes</span><span>{ecrireMontant(d.totalHt)}</span></div>
        {d.tva.map((t) => <div className="fi-total-ligne fd-caption" key={t.taux}><span>TVA {ecrireTaux(t.taux)}</span><span>{ecrireMontant(t.tva)}</span></div>)}
        <div className="fi-total-ligne fi-total-ligne--fort"><span>Total toutes taxes comprises</span><span>{ecrireMontant(d.totalTtc)}</span></div>
        {acompte > 0 && <div className="fi-total-ligne fd-caption"><span>Acompte demandé ({d.acomptePourcent}{NBSP}%)</span><span>{ecrireMontant(acompte)}</span></div>}
      </div>
      {d.conditions && <p className="fd-caption fi-texte">{d.conditions}</p>}
    </div>
  );
}

// ---------- Faire le devis

interface LigneSaisie { cle: number; sorte: "plat" | "libre"; platId: string; libelle: string; quantite: string; prix: string; taux: string }
let suivante = 1;

function EditeurDevis({ x, courant, onFermer, onFait }: { x: EvenementDetail; courant: DevisVu | null; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [donnees] = useCharge(async () => {
    const [plats, reglages] = await Promise.all([
      api<PlatDeCarte[]>("GET", `${base}/carte`).catch(() => [] as PlatDeCarte[]),
      api<ReglagesEvenements>("GET", `${base}/evenements-reglages`).catch(() => null),
    ]);
    return { plats, reglages };
  }, [base]);
  const [lignes, setLignes] = useState<LigneSaisie[]>(() => (courant?.lignes ?? []).map((l) => ({ cle: suivante++, sorte: l.platId ? "plat" : "libre", platId: l.platId ?? "", libelle: l.libelle, quantite: String(l.quantite), prix: enSaisie(l.prixUnitaire), taux: String(l.taux / 10).replace(".", ",") })));
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const plats = donnees.phase === "pret" ? donnees.donnees.plats : [];
  const pourcent = courant?.acomptePourcent ?? (donnees.phase === "pret" ? donnees.donnees.reglages?.acomptePourcent : undefined);

  const maj = (cle: number, p: Partial<LigneSaisie>) => { setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...p } : l))); setErreur(undefined); };
  const ajouterPlat = (platId: string) => {
    const p = plats.find((y) => y.id === platId);
    if (!p) return;
    setLignes((ls) => [...ls, { cle: suivante++, sorte: "plat", platId: p.id, libelle: p.nom, quantite: String(x.convives), prix: enSaisie(x.sorte === "traiteur" ? p.prix.livraison : p.prix.surPlace), taux: "" }]);
    setErreur(undefined);
  };
  const lire = (l: LigneSaisie): number | null => { try { return lireMontant(l.prix); } catch { return null; } };
  const total = lignes.reduce((a, l) => { const p = lire(l), q = entierDe(l.quantite); return a + (p !== null && q !== null ? p * q : 0); }, 0);

  const valider = async () => {
    if (lignes.length === 0) { setErreur("Ajoutez au moins une ligne au devis."); return; }
    const envoyees: LigneEnvoyee[] = [];
    for (const [i, l] of lignes.entries()) {
      const q = entierDe(l.quantite), p = lire(l);
      if (q === null || q < 1) { setErreur(`Indiquez une quantité entière pour la ligne ${i + 1}.`); return; }
      if (p === null) { setErreur(`Indiquez le prix de la ligne ${i + 1}, par exemple 28,00. Une remise s’écrit avec un signe moins.`); return; }
      if (l.sorte === "plat") envoyees.push({ platId: l.platId, quantite: q, prixUnitaire: p });
      else {
        const t = Number(l.taux.replace(",", "."));
        if (!l.libelle.trim()) { setErreur(`Donnez un libellé à la ligne ${i + 1}.`); return; }
        if (l.taux.trim() === "" || Number.isNaN(t) || t < 0 || t > 30) { setErreur(`Indiquez le taux de TVA de la ligne ${i + 1}, en pourcentage (par exemple 10).`); return; }
        envoyees.push({ libelle: l.libelle.trim(), quantite: q, prixUnitaire: p, taux: Math.round(t * 10) });
      }
    }
    setOccupe(true);
    try { await api("POST", `${base}/evenements/${x.id}/devis`, { lignes: envoyees }); await onFait(); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };

  return (
    <Fenetre titre={courant ? "Refaire le devis" : "Faire le devis"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer le devis</Bouton></>}>
      <p className="fd-caption">Les prix sont toutes taxes comprises, comme sur la carte. Un plat de la carte apporte son prix et sa TVA ; vous pouvez changer son prix pour un prix négocié. Refaire un devis remplace l’ancien : son lien cesse de marcher.</p>
      {lignes.length === 0 && <p className="fd-caption" role="status">Le devis est vide.</p>}
      <ul className="fi-lignes">
        {lignes.map((l, i) => (
          <li className="fi-ligne" key={l.cle}>
            <div className="fi-ligne-nom">{l.sorte === "plat" ? <div className="fd-field"><span className="fd-label">Plat de la carte</span><b>{l.libelle}</b></div> : <Champ id={`dv-lib-${l.cle}`} libelle="Libellé" valeur={l.libelle} onChange={(v) => maj(l.cle, { libelle: v })} placeholder="Location de la salle" autoComplete="off" />}</div>
            <Champ id={`dv-qte-${l.cle}`} libelle="Quantité" type="number" min={1} inputMode="numeric" valeur={l.quantite} onChange={(v) => maj(l.cle, { quantite: v })} />
            <Champ id={`dv-prix-${l.cle}`} libelle="Prix unitaire, en €" inputMode="decimal" valeur={l.prix} onChange={(v) => maj(l.cle, { prix: v })} />
            {l.sorte === "libre" ? <Champ id={`dv-tva-${l.cle}`} libelle="TVA, en %" inputMode="decimal" valeur={l.taux} onChange={(v) => maj(l.cle, { taux: v })} /> : <span />}
            <Bouton classe="fd-btn--secondary fd-btn--small" aria-label={`Retirer la ligne ${i + 1}`} onClick={() => setLignes((ls) => ls.filter((y) => y.cle !== l.cle))}><Ic i={Trash2} /></Bouton>
          </li>
        ))}
      </ul>
      <div className="fi-actions">
        <div className="fd-field">
          <label htmlFor="dv-ajout-plat">Ajouter un plat de la carte</label>
          <select className="fd-input" id="dv-ajout-plat" value="" disabled={plats.length === 0} onChange={(e) => { if (e.target.value) ajouterPlat(e.target.value); }}>
            <option value="">{donnees.phase === "chargement" ? "Chargement de la carte…" : plats.length === 0 ? "La carte n’est pas disponible" : "Choisir un plat"}</option>
            {plats.map((p) => <option key={p.id} value={p.id}>{p.nom} · {ecrireMontant(x.sorte === "traiteur" ? p.prix.livraison : p.prix.surPlace)}</option>)}
          </select>
        </div>
        <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setLignes((ls) => [...ls, { cle: suivante++, sorte: "libre", platId: "", libelle: "", quantite: "1", prix: "", taux: "10" }])}><Ic i={Plus} />Ajouter une ligne libre</Bouton>
      </div>
      <div className="fi-totaux">
        <div className="fi-total-ligne fi-total-ligne--fort"><span>Total toutes taxes comprises</span><span>{ecrireMontant(total)}</span></div>
        {pourcent !== undefined && acompteDe(total, pourcent) > 0 && <div className="fi-total-ligne fd-caption"><span>Acompte demandé ({pourcent}{NBSP}%)</span><span>{ecrireMontant(acompteDe(total, pourcent))}</span></div>}
        <span className="fd-caption">Le hors taxes et la TVA sont calculés à l’enregistrement.</span>
      </div>
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

function EnvoyerDevis({ x, d, onFermer, onFait }: { x: EvenementDetail; d: DevisVu; onFermer: () => void; onFait: (email: string) => Promise<void> }) {
  const { base } = useEtablissement();
  const [email, setEmail] = useState(x.email ?? "");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!email.trim()) { setErreur("Indiquez l’adresse e-mail du client pour lui envoyer le devis."); return; }
    setOccupe(true);
    try { const r = await api<{ email: string }>("POST", `${base}/devis/${d.id}/envoyer`, { email: email.trim() }); await onFait(r.email); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Envoyer le devis" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Envoyer le devis</Bouton></>}>
      <p>Le client reçoit le détail du devis, avec un lien pour l’accepter en ligne. {d.etat === "envoye" ? "Le renvoyer donne un nouveau lien et repart pour la durée de validité." : ""}</p>
      <Champ id="dvs-mail" libelle="E-mail du client" type="email" valeur={email} onChange={(v) => { setEmail(v); setErreur(undefined); }} erreur={erreur} autoFocus autoComplete="off" />
    </Fenetre>
  );
}

function AcompteRecu({ x, onFermer, onFait }: { x: EvenementDetail; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [moyen, setMoyen] = useState(MOYENS[0]!);
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true);
    try { await api("POST", `${base}/evenements/${x.id}/acompte`, { moyen }); await onFait(); onFermer(); } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Noter l’acompte reçu" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Noter l’acompte reçu</Bouton></>}>
      <p>Vous avez reçu {x.acompte ? ecrireMontant(x.acompte.montant) : "l’acompte"} de {x.nom}.</p>
      <div className="fd-field">
        <label htmlFor="ac-moyen">Reçu par</label>
        <select className="fd-input" id="ac-moyen" value={moyen} onChange={(e) => setMoyen(e.target.value)}>{MOYENS.map((m) => <option key={m}>{m}</option>)}</select>
      </div>
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

function AnnulerEvenement({ x, onFermer, onFait }: { x: EvenementDetail; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!raison.trim()) { setErreur("Indiquez pourquoi l’événement est annulé."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/evenements/${x.id}/annuler`, { raison: raison.trim() }); await onFait(); onFermer(); } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Annuler l’événement" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder l’événement</Bouton><Bouton type="submit" occupe={occupe}>Annuler l’événement</Bouton></>}>
      <p>L’événement de {x.nom} est annulé et le devis envoyé ne peut plus être accepté. Si un acompte a été reçu, c’est à vous de le rendre.</p>
      <Zone id="ae-raison" libelle="Pourquoi annulez-vous ?" valeur={raison} onChange={(v) => { setRaison(v); setErreur(undefined); }} erreur={erreur} autoFocus />
    </Fenetre>
  );
}

function AjouterTache({ x, onFermer, onFait }: { x: EvenementDetail; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [libelle, setLibelle] = useState(""), [echeance, setEcheance] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!libelle.trim()) { setErreur("Écrivez ce qu’il y a à faire."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/evenements/${x.id}/taches`, { libelle: libelle.trim(), echeance: echeance || null }); await onFait(); onFermer(); } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter une tâche" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter la tâche</Bouton></>}>
      <div className="fd-form">
        <Champ id="tc-libelle" classe="is-wide" libelle="Ce qu’il y a à faire" valeur={libelle} onChange={(v) => { setLibelle(v); setErreur(undefined); }} erreur={erreur} autoFocus autoComplete="off" />
        <Champ id="tc-echeance" libelle="Pour le" type="date" min={aujourdhui()} max={x.date} valeur={echeance} onChange={setEcheance} aide="Facultatif." />
      </div>
    </Fenetre>
  );
}

function Point({ p, modifiable, onChange }: { p: EvenementDetail["resteAFaire"][number]; modifiable: boolean; onChange: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const cocher = async (fait: boolean) => {
    setOccupe(true);
    try { await api("POST", `${base}/evenements-taches/${p.id}`, { fait }); await onChange(); } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  return (
    <div className="fd-row fi-row" role="listitem">
      {modifiable ? <input className="fd-tick" type="checkbox" checked={p.fait} disabled={occupe} onChange={(e) => void cocher(e.target.checked)} aria-label={p.libelle} /> : null}
      <span className="fd-row-main"><span className="fd-row-title">{p.libelle}</span>{p.echeance && <span className="fd-row-sub">Pour le {ecrireDate(p.echeance)}</span>}</span>
      <span className="fd-row-end">{p.fait ? <span className="fd-status fd-status--positive">Fait</span> : <span className="fd-status fd-status--warning">À faire</span>}</span>
    </div>
  );
}
