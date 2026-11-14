/** Écran 11 : l'addition côté salle (app Addition). Le grand chiffre est ce qu'il reste à payer.
    En phase 1, l'encaissement se fait sur la caisse du restaurant : le serveur le reporte ici (« Marquer payé à la caisse »). */
import { ecrireMontant, ecrireTaux, lireMontant, partagerEnPartsEgales, pourcentage, repartir } from "@feedy/core";
import { BedDouble, Check, ChevronLeft, ChevronRight, type LucideIcon, Percent, Printer, Smartphone, Split, TriangleAlert, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Paiement as PaiementCaisse } from "../../lots/caisse/Vente";
import { Bouton, Champ, enumerer, Fenetre, Ic, minuscule, useDire, useMedia } from "../../outils";
import { Compteur, EchecSalle, HorsConnexion, Squelette, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { type CommandeVue, detailLigne, estDue, heure, type Ligne, montantLigne, nomTable, type Paiement, pluriel } from "../../salle/formes";
import { useEtablissement } from "../../session";
import { Vide } from "../Tete";

type Mode = "egales" | "personne" | "plat";
type Ouverte = { sorte: "remise" } | { sorte: "montant" } | { sorte: "caisse" } | { sorte: "chambre" } | { sorte: "ticket"; contenu: string; imprimantes: number } | { sorte: "liberer"; plats: string[] };
const MOYENS: Record<string, string> = { caisse: "caisse du restaurant", carte: "carte bancaire", especes: "espèces" };
const RAISONS = ["Geste commercial", "Attente trop longue", "Plat renvoyé", "Habitué"];

export function Addition() {
  const { commandeId = "" } = useParams();
  const { base, peut } = useEtablissement();
  const deux = useMedia("(min-width: 900px)");
  const dire = useDire();
  const aller = useNavigate();
  const { etat, recharger, horsLigne } = useVivant(() => api<CommandeVue>("GET", `${base}/commandes/${commandeId}`), [base, commandeId]);
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, (m) => { if (m.type === "reconnecte" || m.donnees.commandeId === commandeId) bientot(); });

  const tableDuTitre = etat.phase === "pret" ? etat.donnees.table : null;
  useEffect(() => { document.title = `${tableDuTitre ? `Addition, table ${tableDuTitre}` : "Addition"} · Feedy`; }, [tableDuTitre]);

  const [diviser, setDiviser] = useState(false);
  const [mode, setMode] = useState<Mode>("egales");
  const [parts, setParts] = useState<number | null>(null);
  const [payees, setPayees] = useState<Set<string>>(new Set());
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [fenetre, setFenetre] = useState<Ouverte | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  /** La caisse et l'hôtel sont des apps à part : leurs gestes ne s'affichent que si elles répondent (app activée, droit donné, caisse ouverte). */
  const [caisse, setCaisse] = useState<{ moyens: string[] } | null>(null);
  const [hotel, setHotel] = useState(false);
  useEffect(() => {
    let vivant = true;
    if (peut("caisse.encaisser")) api<{ id: string }>("GET", `${base}/caisse/sessions/en-cours`)
      .then(async () => { const r = await api<{ moyens?: string[] }>("GET", `${base}/caisse/reglages`).catch(() => null); if (vivant) setCaisse({ moyens: r?.moyens ?? ["carte", "especes"] }); })
      .catch(() => undefined);
    if (peut("hotels.porter")) api("GET", `${base}/hotels/chambres`).then(() => { if (vivant) setHotel(true); }).catch(() => undefined);
    return () => { vivant = false; };
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps

  const retour = <Link className="fd-round" to={`/commandes/${commandeId}`} aria-label="Revenir à la commande"><Ic i={ChevronLeft} /></Link>;
  if (etat.phase === "erreur") return <main className="fd-sheet st-plein-feuille"><div className="st-line"><Link className="fd-btn fd-btn--small" to="/service"><Ic i={ChevronLeft} />Revenir au service</Link></div><EchecSalle erreur={etat.erreur} recharger={recharger} /></main>;
  if (etat.phase !== "pret") return (
    <>
      <header className="fd-screen-top st-top"><div className="st-top-ligne">{retour}<div className="fd-screen-title">Addition</div></div></header>
      <main className="fd-sheet st-plein-feuille"><Squelette lignes={6} nom="Chargement de l’addition" /></main>
    </>
  );
  const c = etat.donnees, a = c.addition;
  const table = nomTable(c.table), laTable = minuscule(table);
  if (c.fermeeLe) return (
    <main className="fd-sheet st-plein-feuille">
      <Vide icone={Check} pastel={1} titre={`La ${laTable} a été libérée`} actions={<Link className="fd-btn fd-btn--inline" to="/service">Revenir au service</Link>}>
        Cette addition est terminée : {ecrireMontant(a.total)} payés.
      </Vide>
    </main>
  );

  const dues = c.lignes.filter(estDue), offertes = c.lignes.filter((l) => l.offert && l.etat !== "annulee" && l.envoi !== null);
  const nonEnvoyees = c.lignes.filter((l) => l.etat === "a-envoyer" || l.etat === "a-valider").length;
  // ce que chaque ligne pèse dans le total, remise répartie, sans perdre un centime
  const nets = repartir(a.total, dues.map(montantLigne));
  const netDe = (l: Ligne) => nets[dues.indexOf(l)] ?? 0;
  const reussis = c.paiements.filter((p) => p.statut === "reussi");
  const parTelephone = reussis.filter((p) => p.origine === "client"), aLaCaisse = reussis.filter((p) => p.origine === "serveur");
  const sommeDe = (ps: Paiement[]) => ps.reduce((x, p) => x + p.montant, 0);
  const peutEncaisser = peut("addition.encaisser"), peutRemise = peut("addition.remise") && !c.regleeLe;

  const encaisser = async (montant: number, cle: string, apres?: () => void) => {
    if (montant <= 0) return;
    setOccupe(cle);
    try {
      const r = await api<{ reste: number; reglee: boolean }>("POST", `${base}/commandes/${commandeId}/paiements`, { montant });
      apres?.();
      await recharger();
      dire(r.reglee ? `L’addition de la ${laTable} est réglée.` : `${ecrireMontant(montant)} marqués payés. Il reste ${ecrireMontant(r.reste)}.`);
    } catch (e) { dire(messageDe(e), { alerte: true }); await recharger(); } finally { setOccupe(null); }
  };
  const imprimer = async () => {
    setOccupe("ticket");
    try { setFenetre({ sorte: "ticket", ...(await api<{ contenu: string; imprimantes: number }>("POST", `${base}/commandes/${commandeId}/ticket`, {})) }); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  const liberer = async (abandonnerNonEnvoye = false) => {
    setOccupe("liberer");
    try {
      await api("POST", `${base}/commandes/${commandeId}/liberer`, abandonnerNonEnvoye ? { abandonnerNonEnvoye: true } : {});
      dire(`La ${laTable} est libérée.`);
      aller("/service");
    } catch (e) {
      if (e instanceof ErreurApi && e.code === "lignes-non-envoyees") setFenetre({ sorte: "liberer", plats: Array.isArray(e.detail?.plats) ? e.detail.plats.map(String) : [] });
      else { setFenetre(null); dire(messageDe(e), { alerte: true }); await recharger(); }
    } finally { setOccupe(null); }
  };

  // ---------- Morceaux d'écran
  const ligne = (l: Ligne) => (
    <div className="fd-row st-ligne" role="listitem" key={l.id}>
      <b className="fd-num st-ligne-q">{l.quantite}</b>
      <span className="fd-row-main"><span className="fd-row-title st-libre">{l.nom}{l.offert && <span className="fd-tag fd-tag--positive"><Ic i={Check} />Offert</span>}</span>
        {(detailLigne(l) || l.offert) && <span className="fd-row-sub st-libre">{[detailLigne(l), l.offert && l.raison ? `Offert : ${l.raison}` : ""].filter(Boolean).join(". ")}</span>}</span>
      <span className="fd-row-end">{ecrireMontant(l.offert ? 0 : montantLigne(l))}</span>
    </div>
  );
  const detail = (
    <div>
      <h2 className="fd-section-title">Le détail</h2>
      {dues.length + offertes.length === 0 ? <p className="fd-caption st-note">Aucun plat n’est encore parti en cuisine. L’addition se remplit à chaque envoi.</p> : <div role="list" aria-label="Plats de l’addition">{[...dues, ...offertes].map(ligne)}</div>}
      {nonEnvoyees > 0 && <p className="fd-caption st-note">{pluriel(nonEnvoyees, "plat n’est pas encore envoyé", "plats ne sont pas encore envoyés")} en cuisine : {nonEnvoyees > 1 ? "ils ne comptent" : "il ne compte"} pas dans l’addition.</p>}
    </div>
  );
  const dejaPaye = parTelephone.length > 0 && (
    <div className="fd-banner fd-banner--positive" role="status"><Ic i={Smartphone} /><div className="fd-banner-main"><b>{ecrireMontant(sommeDe(parTelephone))} déjà payés par téléphone.</b>
      <span>{pluriel(parTelephone.length, "paiement", "paiements")}, le dernier à {heure(parTelephone[parTelephone.length - 1]!.creeLe)}.</span></div></div>
  );
  const remiseNom = c.remises.length === 1 && c.remises[0]!.sorte === "pourcent" ? `Remise de ${c.remises[0]!.valeur} %` : c.remises.length > 1 ? "Remises" : "Remise";
  const sommes = (
    <div>
      <div className="fd-sum"><span>Total des plats</span><span>{ecrireMontant(a.sousTotal)}</span></div>
      {a.remise > 0 && <div className="fd-sum"><span>{remiseNom}</span><span>−{ecrireMontant(a.remise)}</span></div>}
      {a.remise > 0 && <div className="fd-sum"><span>Total</span><span>{ecrireMontant(a.total)}</span></div>}
      {a.tva.map((t) => <div className="fd-sum st-sum-fin" key={t.taux}><span>dont TVA à {ecrireTaux(t.taux)}</span><span>{ecrireMontant(t.tva)}</span></div>)}
      {parTelephone.length > 0 && <div className="fd-sum"><span>Payé par téléphone</span><span>−{ecrireMontant(sommeDe(parTelephone))}</span></div>}
      {aLaCaisse.length > 0 && <div className="fd-sum"><span>Payé à la caisse</span><span>−{ecrireMontant(sommeDe(aLaCaisse))}</span></div>}
      <div className="fd-sum fd-sum--total"><span>Reste à payer</span><b>{ecrireMontant(a.reste)}</b></div>
      {a.reserve > 0 && <p className="fd-caption st-note">{ecrireMontant(a.reserve)} sont en cours de paiement sur un téléphone. Vous pouvez marquer payé jusqu’à {ecrireMontant(a.disponible)}.</p>}
    </div>
  );
  const action = (icone: LucideIcon, pastel: number, nom: string, sous: string, faire: () => void, inactive = false) => (
    <button type="button" className="fd-row" onClick={faire} disabled={inactive}>
      <span className="fd-badge" data-pastel={pastel} aria-hidden="true"><Ic i={icone} /></span>
      <span className="fd-row-main"><span className="fd-row-title">{nom}</span><span className="fd-row-sub">{sous}</span></span><Ic i={ChevronRight} />
    </button>
  );
  const actions = (
    <div>
      {!deux && <h2 className="fd-section-title">Actions</h2>}
      {action(Split, 5, "Diviser l’addition", "En parts égales, par personne ou par plat", () => setDiviser(true), a.reste === 0)}
      {action(Percent, 3, "Remise ou offert", "Sur un plat ou sur toute l’addition", () => setFenetre({ sorte: "remise" }), !peutRemise || dues.length === 0)}
      {caisse && action(Wallet, 1, "Encaisser à la caisse", "Plusieurs moyens, monnaie à rendre, ticket de caisse", () => setFenetre({ sorte: "caisse" }), a.disponible === 0)}
      {hotel && action(BedDouble, 6, "Porter sur une chambre", "L’addition rejoint la note du séjour", () => setFenetre({ sorte: "chambre" }), a.disponible === 0)}
      {!deux && action(Printer, 7, "Imprimer", "Le ticket de la table", () => void imprimer(), occupe === "ticket")}
    </div>
  );
  const paiements = reussis.length + c.paiements.filter((p) => p.statut === "rembourse").length > 0 && (
    <div>
      <h2 className="fd-section-title">Les paiements</h2>
      <div role="list">{c.paiements.filter((p) => p.statut === "reussi" || p.statut === "rembourse").map((p) => (
        <div className="fd-row" role="listitem" key={p.id}>
          <span className="fd-row-main"><span className="fd-row-title">{p.origine === "client" ? (p.convive ? `${p.convive}, par téléphone` : "Par téléphone") : "À la caisse"}{p.statut === "rembourse" && <span className="fd-tag">Remboursé</span>}</span>
            <span className="fd-row-sub">{heure(p.creeLe)}, {MOYENS[p.moyen] ?? p.moyen}{p.pourboire ? `, pourboire ${ecrireMontant(p.pourboire)}` : ""}</span></span>
          <span className="fd-row-end">{ecrireMontant(p.montant + p.pourboire)}</span>
        </div>
      ))}</div>
    </div>
  );
  const boutonPayer = a.reste > 0 && (
    <Bouton classe={deux ? "" : "st-flotte"} occupe={occupe === "tout"} disabled={!peutEncaisser || a.disponible === 0} onClick={() => void encaisser(a.disponible, "tout")}>Marquer payé à la caisse<span className="fd-num st-fin-auto">{ecrireMontant(a.disponible)}</span></Bouton>
  );
  const boutonLiberer = a.reste === 0 && <Bouton classe={deux ? "" : "st-flotte"} occupe={occupe === "liberer"} onClick={() => void liberer()}>Libérer la table</Bouton>;
  const autreMontant = a.reste > 0 && peutEncaisser && a.disponible > 0 && <button type="button" className="fd-btn fd-btn--secondary" onClick={() => setFenetre({ sorte: "montant" })}>Marquer payé un autre montant</button>;

  // ---------- Diviser : parts égales, par personne (couvert ou prénom), par plat
  const division = () => {
    const tete = (
      <div className="st-line st-top-entre"><h2 className="fd-section-title">Diviser l’addition</h2>
        <div className="fd-pills" role="group" aria-label="Comment diviser">{([["egales", "Parts égales"], ["personne", "Par personne"], ["plat", "Par plat"]] as [Mode, string][]).map(([m, nom]) => (
          <button type="button" className="fd-pill st-cible" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{nom}</button>))}</div></div>
    );
    const payee = <span className="fd-tag fd-tag--positive"><Ic i={Check} />Payée</span>;
    const part = (cle: string, nom: string, sous: string, montant: number, estPayee: boolean, apres?: () => void) => (
      <div className="fd-row" role="listitem" key={cle}>
        <span className="fd-row-main"><span className="fd-row-title">{nom}</span><span className="fd-row-sub st-libre">{sous}</span></span>
        {estPayee ? payee : <Bouton classe="fd-btn--small" occupe={occupe === cle} disabled={!peutEncaisser || a.disponible === 0} onClick={() => void encaisser(Math.min(montant, a.disponible), cle, apres)}>Marquer payée</Bouton>}
      </div>
    );
    if (mode === "egales") {
      const n = parts ?? Math.max(2, c.couverts), montants = partagerEnPartsEgales(a.total, n);
      let cumul = 0;
      return <>{tete}
        <div className="fd-setting"><span><b className="st-fort">Nombre de parts</b><br /><span className="fd-caption">{ecrireMontant(a.total)} divisés par {n}, soit {ecrireMontant(montants[0]!)} la part</span></span>
          <Compteur valeur={n} min={2} max={40} onChange={setParts} moins="Une part de moins" plus="Une part de plus" /></div>
        <div role="list" aria-label="Les parts">{montants.map((m, i) => {
          const debut = cumul; cumul += m;
          const resteDePart = cumul - Math.max(a.paye, debut), estPayee = a.paye >= cumul;
          return part(`part-${i}`, `Part ${i + 1}`, estPayee ? "Payée" : resteDePart < m ? `${ecrireMontant(resteDePart)} à payer sur ${ecrireMontant(m)}` : ecrireMontant(m), resteDePart, estPayee);
        })}</div></>;
    }
    if (mode === "personne") {
      const groupes = new Map<string, Ligne[]>();
      for (const l of dues) { const k = l.convive ?? (l.couvert ? `Couvert ${l.couvert}` : "À partager"); groupes.set(k, [...(groupes.get(k) ?? []), l]); }
      return <>{tete}
        <p className="fd-caption st-note">Chaque personne paie ce qu’elle a commandé. Les plats sans couvert ni prénom sont « à partager ».</p>
        {groupes.size === 0 ? <p className="fd-caption">Aucun plat à payer.</p> : <div role="list" aria-label="Par personne">{[...groupes.entries()].map(([nom, ls]) => {
          const montant = ls.reduce((x, l) => x + netDe(l), 0);
          return part(`qui-${nom}`, nom, `${ecrireMontant(montant)} : ${enumerer(ls.map((l) => `${l.quantite} ${l.nom}`))}`, montant, payees.has(`qui-${nom}`), () => setPayees((s) => new Set(s).add(`qui-${nom}`)));
        })}</div>}</>;
    }
    const choisies = dues.filter((l) => coches.has(l.id) && !payees.has(l.id)), montant = choisies.reduce((x, l) => x + netDe(l), 0);
    return <>{tete}
      <p className="fd-caption st-note">Cochez les plats que la personne paie.</p>
      <div>{dues.map((l) => (
        <label className="fd-option" key={l.id}>
          <input type="checkbox" className="fd-tick" checked={coches.has(l.id) || payees.has(l.id)} disabled={payees.has(l.id)} onChange={() => setCoches((s) => { const x = new Set(s); if (x.has(l.id)) x.delete(l.id); else x.add(l.id); return x; })} />
          <span className="fd-option-name">{l.quantite} {l.nom}{payees.has(l.id) && <> {payee}</>}</span><span className="fd-option-price">{ecrireMontant(netDe(l))}</span>
        </label>
      ))}</div>
      <Bouton occupe={occupe === "plats"} disabled={!peutEncaisser || montant === 0 || a.disponible === 0} onClick={() => void encaisser(Math.min(montant, a.disponible), "plats", () => { setPayees((s) => new Set([...s, ...choisies.map((l) => l.id)])); setCoches(new Set()); })}>
        Marquer payé<span className="fd-num st-fin-auto">{ecrireMontant(Math.min(montant, a.disponible))}</span></Bouton></>;
  };

  const reglee = (
    <div className="fd-empty"><span className="fd-badge" data-pastel="1" aria-hidden="true"><Ic i={Check} /></span><b className="st-vide-titre">{table} réglée</b>
      <p>{ecrireMontant(a.total)} d’addition{a.pourboires > 0 ? ` et ${ecrireMontant(a.pourboires)} de pourboire pour l’équipe` : ""}, en {pluriel(reussis.length, "paiement", "paiements")}.</p></div>
  );
  const bandeaux = <>
    {horsLigne && <HorsConnexion>L’addition affichée n’est peut-être plus à jour. Attendez le retour du réseau avant de marquer un paiement.</HorsConnexion>}
    {!horsLigne && coupe && <div className="st-line"><TempsReel coupe /></div>}
  </>;
  const fenetres = fenetre && (
    fenetre.sorte === "remise" ? <FenetreRemise commande={c} dues={dues} chemin={`${base}/commandes/${commandeId}`} onFermer={() => setFenetre(null)} onFaite={(message) => { setFenetre(null); void recharger(); dire(message); }} />
    : fenetre.sorte === "caisse" ? <PaiementCaisse base={base} commandeId={commandeId!} du={a.disponible} moyens={caisse?.moyens ?? []} numero={0} titre={`Encaisser la ${laTable}`} onFermer={() => setFenetre(null)} onFait={() => { setFenetre(null); void recharger(); dire("Paiement enregistré à la caisse."); }} />
    : fenetre.sorte === "chambre" ? <FenetreChambre chemin={`${base}/commandes/${commandeId}/porter-chambre`} onFermer={() => setFenetre(null)} onFaite={(m) => { setFenetre(null); void recharger(); dire(m); }} />
    : fenetre.sorte === "montant" ? <FenetreMontant disponible={a.disponible} onFermer={() => setFenetre(null)} onValider={(m) => { setFenetre(null); void encaisser(m, "tout"); }} />
    : fenetre.sorte === "ticket" ? (
      <Fenetre titre={`Ticket de la ${laTable}`} onFermer={() => setFenetre(null)} onValider={() => setFenetre(null)} actions={<button type="submit" className="fd-btn">Fermer</button>}>
        <p>{fenetre.imprimantes > 0 ? `Le ticket est parti sur ${pluriel(fenetre.imprimantes, "imprimante", "imprimantes")}.` : "Aucune imprimante à tickets n’est réglée dans le matériel. Voici le ticket tel qu’il sera imprimé."}</p>
        <pre className="st-ticket" tabIndex={0} aria-label="Texte du ticket">{fenetre.contenu}</pre>
      </Fenetre>
    ) : (
      <Fenetre titre="Des plats n’ont pas été envoyés" onFermer={() => setFenetre(null)} onValider={() => void liberer(true)}
        actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={() => setFenetre(null)}>Garder la table</button><Bouton type="submit" occupe={occupe === "liberer"}>Abandonner et libérer</Bouton></>}>
        <p>{fenetre.plats.length ? `Pas encore envoyé en cuisine : ${fenetre.plats.join(" ; ")}. ` : ""}Si vous libérez la table, ce qui n’est pas envoyé est abandonné : ni préparé, ni compté dans l’addition.</p>
      </Fenetre>
    )
  );
  const titre = <><div className="fd-label">Addition, {laTable}</div><div className="fd-hero st-hero-serre">{ecrireMontant(a.reste)}</div><div className="fd-label">{a.reste === 0 ? (a.total > 0 ? "tout est payé" : "rien à payer") : `reste à payer sur ${ecrireMontant(a.total)}`}</div></>;
  const imprimante = <button type="button" className="fd-round" aria-label="Imprimer l’addition" aria-busy={occupe === "ticket" || undefined} onClick={() => void imprimer()}><Ic i={Printer} /></button>;
  const retourAddition = <button type="button" className="fd-btn fd-btn--secondary" onClick={() => setDiviser(false)}>Revenir à l’addition</button>;

  // ---------- Tablette et PC : ce qu'on lit à gauche, ce qu'on fait à droite (maquette 11, tablette)
  if (deux) return (
    <>
      <header className="fd-screen-top st-top"><div className="st-top-ligne st-top-entre"><div className="st-top-ligne">{retour}<h1 className="st-titre-nu">{titre}</h1></div>{imprimante}</div></header>
      <main className="fd-sheet st-plein-feuille st-deux st-deux--addition">
        <div className="st-col">{bandeaux}{a.reglee && !diviser ? <>{reglee}{detail}</> : diviser ? division() : detail}</div>
        <div className="st-col st-col--large">
          {a.reglee ? <>{paiements}{sommes}{boutonLiberer}</> : <>{dejaPaye}{sommes}{diviser ? retourAddition : <>{boutonPayer}{autreMontant}{boutonLiberer}{actions}</>}{paiements}</>}
        </div>
      </main>
      {fenetres}
    </>
  );

  // ---------- Téléphone (maquette 11)
  return (
    <>
      <header className="fd-screen-top st-top"><div className="st-top-ligne st-top-entre">{retour}{imprimante}</div><h1 className="st-titre-nu st-top-titre">{titre}</h1></header>
      <main className="fd-sheet st-plein-feuille st-col st-col--large st-avec-pied">
        {bandeaux}
        {a.reglee ? <>{reglee}{paiements}{detail}</>
          : diviser ? <>{division()}{sommes}{retourAddition}</>
          : <>{dejaPaye}{detail}{sommes}{autreMontant}{actions}{paiements}</>}
      </main>
      {!diviser && <div className="st-pied">{boutonPayer}{boutonLiberer}</div>}
      {fenetres}
    </>
  );
}

// ---------- Fenêtres

function FenetreChambre({ chemin, onFermer, onFaite }: { chemin: string; onFermer: () => void; onFaite: (message: string) => void }) {
  const [chambre, setChambre] = useState("");
  const [nom, setNom] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string>();
  const valider = async () => {
    if (!chambre.trim() || !nom.trim()) { setRefus("Indiquez le numéro de la chambre et le nom du client."); return; }
    setOccupe(true); setRefus(undefined);
    try {
      const r = await api<{ verification?: boolean }>("POST", chemin, { chambre: chambre.trim(), nom: nom.trim() });
      if (r?.verification === false) { setRefus("Le numéro de chambre et le nom ne correspondent à aucun séjour en cours. Vérifiez-les avec le client."); setOccupe(false); return; }
      onFaite(`Addition portée sur la chambre ${chambre.trim()}.`);
    } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Porter sur une chambre" onFermer={onFermer} onValider={() => void valider()}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><Bouton type="submit" occupe={occupe}>Porter sur la chambre</Bouton></>}>
      <Champ id="chambre-numero" libelle="Numéro de la chambre" valeur={chambre} onChange={setChambre} autoComplete="off" />
      <Champ id="chambre-nom" libelle="Nom du client" valeur={nom} onChange={setNom} erreur={refus} aide="Le nom donné à la réception." autoComplete="off" />
    </Fenetre>
  );
}

function FenetreMontant({ disponible, onFermer, onValider }: { disponible: number; onFermer: () => void; onValider: (montant: number) => void }) {
  const [texte, setTexte] = useState("");
  const [refus, setRefus] = useState<string>();
  const valider = () => {
    let montant: number;
    try { montant = lireMontant(texte); } catch { setRefus("Indiquez un montant, par exemple 20,00."); return; }
    if (montant <= 0) { setRefus("Indiquez un montant à payer."); return; }
    if (montant > disponible) { setRefus(`Ce montant dépasse ce qu’il reste à payer : ${ecrireMontant(disponible)}.`); return; }
    onValider(montant);
  };
  return (
    <Fenetre titre="Marquer payé un montant" onFermer={onFermer} onValider={valider}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><button type="submit" className="fd-btn">Marquer payé</button></>}>
      <p>Encaissez d’abord sur la caisse du restaurant, puis reportez le montant ici.</p>
      <Champ id="mt" libelle="Montant payé, en euros" classe="fd-num" inputMode="decimal" valeur={texte} onChange={setTexte} erreur={refus} aide={`Il reste ${ecrireMontant(disponible)} à payer.`} autoFocus />
    </Fenetre>
  );
}

/** Une remise sur toute l'addition (pourcentage ou montant), ou un plat offert. Toujours avec une raison, que le gérant verra. */
function FenetreRemise({ commande, dues, chemin, onFermer, onFaite }: { commande: CommandeVue; dues: Ligne[]; chemin: string; onFermer: () => void; onFaite: (message: string) => void }) {
  const a = commande.addition;
  const [surPlat, setSurPlat] = useState(false);
  const [combien, setCombien] = useState<5 | 10 | 20 | "pourcent" | "montant">(10);
  const [valeur, setValeur] = useState("");
  const [ligneId, setLigneId] = useState(dues[0]?.id ?? "");
  const [raison, setRaison] = useState(RAISONS[0]!);
  const [autre, setAutre] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<{ valeur?: string; raison?: string; tout?: string }>({});

  const ligne = dues.find((l) => l.id === ligneId);
  const lire = (): { sorte: "pourcent" | "montant"; valeur: number } | null => {
    if (typeof combien === "number") return { sorte: "pourcent", valeur: combien };
    if (combien === "pourcent") { const v = Number(valeur.replace(",", ".")); return Number.isInteger(v) && v >= 1 && v <= 100 ? { sorte: "pourcent", valeur: v } : null; }
    try { const v = lireMontant(valeur); return v > 0 ? { sorte: "montant", valeur: v } : null; } catch { return null; }
  };
  const remise = lire();
  const moins = surPlat ? (ligne ? Math.min(montantLigne(ligne), a.total) : 0) : remise ? Math.min(a.sousTotal - a.remise, remise.sorte === "pourcent" ? pourcentage(a.sousTotal - a.remise, remise.valeur) : remise.valeur) : 0;
  const laRaison = raison === "autre" ? autre.trim() : raison;

  const valider = async () => {
    const r: typeof refus = {};
    if (!surPlat && !remise) r.valeur = combien === "montant" ? "Indiquez le montant de la remise, par exemple 5,00." : "Indiquez un pourcentage entre 1 et 100.";
    if (!laRaison) r.raison = "Indiquez la raison : le gérant la verra.";
    setRefus(r);
    if (r.valeur || r.raison || (surPlat && !ligne)) return;
    setOccupe(true);
    try {
      if (surPlat) { await api("PUT", `${chemin}/lignes/${ligne!.id}/offert`, { raison: laRaison }); onFaite(`${ligne!.nom} est offert.`); }
      else { await api("POST", `${chemin}/remises`, { ...remise!, raison: laRaison }); onFaite(`La remise de ${ecrireMontant(moins)} est appliquée.`); }
    } catch (e) { setRefus({ tout: messageDe(e) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Remise ou offert" onFermer={onFermer} onValider={valider}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><Bouton type="submit" occupe={occupe}>{surPlat ? "Offrir ce plat" : "Appliquer la remise"}<span className="fd-num st-fin-auto">−{ecrireMontant(moins)}</span></Bouton></>}>
      <div><div className="fd-label st-bloc-titre">Sur quoi</div><div className="fd-pills" role="group" aria-label="Sur quoi">
        <button type="button" className="fd-pill st-cible" aria-pressed={!surPlat} onClick={() => setSurPlat(false)}>Toute l’addition</button>
        <button type="button" className="fd-pill st-cible" aria-pressed={surPlat} onClick={() => setSurPlat(true)}>Un plat</button></div></div>
      {surPlat ? (
        <div className="fd-field"><label htmlFor="rp">Le plat offert</label>
          <select className="fd-input" id="rp" value={ligneId} onChange={(e) => setLigneId(e.target.value)}>{dues.map((l) => <option key={l.id} value={l.id}>{l.quantite} {l.nom}, {ecrireMontant(montantLigne(l))}</option>)}</select>
          <small>Il reste sur le ticket, à zéro, avec la raison.</small></div>
      ) : <>
        <div><div className="fd-label st-bloc-titre">Combien</div><div className="fd-pills" role="group" aria-label="Combien">
          {([5, 10, 20] as const).map((p) => <button type="button" className="fd-pill st-cible" key={p} aria-pressed={combien === p} onClick={() => setCombien(p)}>{p} %</button>)}
          <button type="button" className="fd-pill st-cible" aria-pressed={combien === "pourcent"} onClick={() => { setCombien("pourcent"); setValeur(""); }}>Un pourcentage</button>
          <button type="button" className="fd-pill st-cible" aria-pressed={combien === "montant"} onClick={() => { setCombien("montant"); setValeur(""); }}>Un montant</button></div></div>
        {typeof combien !== "number" && <Champ id="rv" libelle={combien === "montant" ? "Montant de la remise, en euros" : "Pourcentage de remise"} classe="fd-num" inputMode="decimal" valeur={valeur} onChange={setValeur} erreur={refus.valeur} />}
      </>}
      <div className="fd-field"><label htmlFor="rs">Raison</label>
        <select className="fd-input" id="rs" value={raison} onChange={(e) => setRaison(e.target.value)}>{RAISONS.map((r) => <option key={r}>{r}</option>)}<option value="autre">Autre raison</option></select>
        <small>Elle apparaît dans le suivi des remises du gérant.</small></div>
      {raison === "autre" && <Champ id="ra" libelle="Votre raison" valeur={autre} onChange={setAutre} erreur={refus.raison} maxLength={200} />}
      <div className="fd-sum fd-sum--total"><span>Nouvelle addition</span><b>{ecrireMontant(Math.max(0, a.total - moins))}</b></div>
      {refus.tout && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus.tout}</span>}
    </Fenetre>
  );
}
