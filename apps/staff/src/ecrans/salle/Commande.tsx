/** Écran 10 : la prise de commande (app Prise de commande). Sur tablette et PC, la carte à gauche et la commande à droite ;
    sur téléphone, la carte, une barre « Voir la commande », puis l'écran de la commande.
    Hors connexion, les plats ajoutés attendent dans une file gardée sur l'appareil et partent seuls au retour du réseau. */
import { ALLERGENES, type Allergene, ecrireMontant } from "@feedy/core";
import { ArrowLeftRight, Check, ChevronLeft, CookingPot, HandPlatter, Pencil, Plus, Receipt, Search, Smartphone, Trash2, TriangleAlert, Users, UtensilsCrossed, WifiOff, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { api, type Categorie, messageDe, type Plat } from "../../api";
import { Bouton, Champ, enumerer, Fenetre, Ic, minuscule, simple, useDire, useMedia } from "../../outils";
import { ChangerTable, Compteur, EchecSalle, HorsConnexion, MenuRond, Squelette, TempsReel, useBientot, useEnLigne, useVivant } from "../../salle/commun";
import { type Attente, file, useFile } from "../../salle/file";
import { useFlux } from "../../salle/flux";
import { type CommandeVue, couverts, detailLigne, heure, type Ligne, type LigneSaisie, montantLigne, nomTable, nouvelleCle, pluriel, reseauAbsent } from "../../salle/formes";
import { useEtablissement } from "../../session";
import { Vide } from "../Tete";

const AUTRES = "autres";
/** Les allergènes que le texte de l'allergie de la table nomme (« fruits à coque, œuf »). */
const allergenesNommes = (texte: string | null): Allergene[] => {
  const t = simple(texte ?? "");
  return t ? (Object.keys(ALLERGENES) as Allergene[]).filter((k) => { const nom = simple(ALLERGENES[k]); return t.includes(nom) || t.includes(nom.replace(/s$/, "")); }) : [];
};
const raisonIndisponible = (p: Plat) => p.etat === "epuise" ? "Épuisé aujourd’hui" : p.ruptures.length ? `${enumerer(p.ruptures.map((r) => r.nom))} en rupture` : "Indisponible";

type Ouverte =
  | { sorte: "options"; plat: Plat } | { sorte: "ligne"; ligne: Ligne } | { sorte: "annuler" }
  | { sorte: "allergie" } | { sorte: "couverts" } | { sorte: "table" };

export function Commande() {
  const { commandeId = "" } = useParams();
  const { base, peut } = useEtablissement();
  const deux = useMedia("(min-width: 900px)");
  const dire = useDire();
  const enLigne = useEnLigne();

  const commande = useVivant(() => api<CommandeVue>("GET", `${base}/commandes/${commandeId}`), [base, commandeId]);
  const carte = useVivant(async () => {
    const [plats, categories] = await Promise.all([api<Plat[]>("GET", `${base}/carte`), api<Categorie[]>("GET", `${base}/carte/categories`)]);
    return { plats, categories };
  }, [base]);
  const rechargerCommande = useBientot(() => void commande.recharger()), rechargerCarte = useBientot(() => void carte.recharger());
  const { coupe } = useFlux(base, (m) => {
    if (m.type.startsWith("carte.") || m.type === "reconnecte") rechargerCarte();
    if (!m.type.startsWith("carte.") && (m.type === "reconnecte" || m.donnees.commandeId === undefined || m.donnees.commandeId === commandeId)) rechargerCommande();
  });
  const attente = useFile((v) => {
    void commande.recharger();
    for (const r of v.refus) dire(`${r.attente.nom} n’a pas été ajouté. ${r.message}`, { alerte: true });
    if (v.envoyes.length && !v.refus.length) dire(v.envoyes.length > 1 ? `Le réseau est revenu : ${v.envoyes.length} plats sont ajoutés à la commande.` : "Le réseau est revenu : le plat est ajouté à la commande.");
  }).filter((a) => a.commandeId === commandeId);

  const tableDuTitre = commande.etat.phase === "pret" ? commande.etat.donnees.table : null;
  useEffect(() => { document.title = `${tableDuTitre ? `Commande, table ${tableDuTitre}` : "Commande"} · Feedy`; }, [tableDuTitre]);

  const [categorie, setCategorie] = useState<string | null>(null);
  const [recherche, setRecherche] = useState<string | null>(null);
  const [vue, setVue] = useState<"carte" | "commande">("carte");
  const [fenetre, setFenetre] = useState<Ouverte | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);

  const plats = useMemo(() => carte.etat.phase === "pret" ? carte.etat.donnees.plats.filter((p) => p.etat !== "masque") : [], [carte.etat]);
  const categories = useMemo(() => {
    if (carte.etat.phase !== "pret") return [];
    const toutes = carte.etat.donnees.categories;
    const cs = toutes.filter((c) => plats.some((p) => p.categorieId === c.id)).map((c) => ({ id: c.id, nom: c.nom }));
    if (plats.some((p) => !p.categorieId || !toutes.some((c) => c.id === p.categorieId))) cs.push({ id: AUTRES, nom: "Autres" });
    return cs;
  }, [carte.etat, plats]);

  if (commande.etat.phase === "erreur" || carte.etat.phase === "erreur") {
    const erreur = commande.etat.phase === "erreur" ? commande.etat.erreur : carte.etat.phase === "erreur" ? carte.etat.erreur : null;
    return <main className="fd-sheet st-plein-feuille"><div className="st-line"><Link className="fd-btn fd-btn--small" to="/service"><Ic i={ChevronLeft} />Revenir au service</Link></div><EchecSalle erreur={erreur!} recharger={async () => { await Promise.all([commande.recharger(), carte.recharger()]); }} /></main>;
  }
  if (commande.etat.phase !== "pret" || carte.etat.phase !== "pret") return (
    <>
      <header className="fd-screen-top st-top"><div className="st-top-ligne"><Link className="fd-round" to="/service" aria-label="Revenir au service"><Ic i={ChevronLeft} /></Link><div className="fd-screen-title">Commande</div></div></header>
      <main className="fd-sheet st-plein-feuille"><Squelette lignes={6} nom="Chargement de la commande" /></main>
    </>
  );
  const c = commande.etat.donnees;
  if (c.fermeeLe) return (
    <main className="fd-sheet st-plein-feuille">
      <Vide icone={Check} pastel={1} titre={`La ${minuscule(nomTable(c.table))} a été libérée`} actions={<Link className="fd-btn fd-btn--inline" to="/service">Revenir au service</Link>}>
        Cette commande est terminée. Pour en prendre une nouvelle, ouvrez la table depuis le service ou le plan de salle.
      </Vide>
    </main>
  );

  const peutPrendre = peut("prise-de-commande.prendre");
  const horsReseau = !enLigne || commande.horsLigne || carte.horsLigne || attente.length > 0;
  const categorieId = categories.find((x) => x.id === categorie)?.id ?? categories[0]?.id ?? null;
  const q = simple((recherche ?? "").trim());
  const visibles = plats.filter((p) => q ? simple(p.nom).includes(q) : (categorieId === AUTRES ? !categories.some((x) => x.id === p.categorieId) : p.categorieId === categorieId));
  const allergiques = allergenesNommes(c.allergies);

  // ---------- La commande, en groupes
  const lignes = c.lignes.filter((l) => !(l.origine === "client" && l.etat === "a-envoyer")); // le panier d'un client, pas encore commandé, ne regarde que lui
  const aValider = lignes.filter((l) => l.etat === "a-valider"), aEnvoyer = lignes.filter((l) => l.etat === "a-envoyer");
  const envoyees = lignes.filter((l) => l.envoi !== null && l.etat !== "a-valider" && l.etat !== "a-envoyer");
  const pretes = envoyees.filter((l) => l.etat === "prete");
  const annulables = peut("prise-de-commande.annuler-envoye") && !c.regleeLe ? envoyees.filter((l) => l.etat !== "annulee") : [];
  const comptees = lignes.filter((l) => l.etat !== "annulee");
  const articles = comptees.reduce((a, l) => a + l.quantite, 0) + attente.reduce((a, x) => a + x.ligne.quantite, 0);
  const total = comptees.filter((l) => !l.offert).reduce((a, l) => a + montantLigne(l), 0) + attente.reduce((a, x) => a + x.prix * x.ligne.quantite, 0);
  const quantiteDe = (p: Plat) => aEnvoyer.filter((l) => l.platId === p.id).reduce((a, l) => a + l.quantite, 0) + attente.filter((x) => x.ligne.platId === p.id).reduce((a, x) => a + x.ligne.quantite, 0);

  // ---------- Actions
  const agir = async (cle: string, fn: () => Promise<void>) => {
    setOccupe(cle);
    try { await fn(); await commande.recharger(); return true; }
    catch (e) { dire(messageDe(e), { alerte: true }); return false; } finally { setOccupe(null); }
  };
  /** Ajoute un plat. Chaque saisie porte sa clé ; si le réseau manque, elle attend dans la file de l'appareil. */
  const ajouter = async (p: Plat, o: { options?: string[]; note?: string; couvert?: number; quantite?: number } = {}) => {
    const choisies = p.groupes.flatMap((g) => g.options).filter((x) => o.options?.includes(x.id));
    const ligne: LigneSaisie = { platId: p.id, quantite: o.quantite ?? 1, options: o.options ?? [], ...(o.note?.trim() && { note: o.note.trim() }), ...(o.couvert && { couvert: o.couvert }), cle: nouvelleCle() };
    const mettreEnFile = () => file.ajouter({ base, commandeId, ligne, nom: p.nom, prix: p.prix.surPlace + choisies.reduce((a, x) => a + x.supplement, 0), detail: detailLigne({ options: choisies, couvert: o.couvert ?? null, note: o.note?.trim() || null }), table: c.table });
    // tant que des plats attendent, les suivants attendent derrière eux : l'ordre de la saisie est gardé
    if (attente.length || !enLigne) { mettreEnFile(); void file.vider(); return; }
    setOccupe(p.id);
    try {
      // un plat sans option déjà dans la commande, pas encore envoyé : on en ajoute un au lieu de créer une ligne de plus
      const meme = !o.options?.length && !o.note && !o.couvert && (o.quantite ?? 1) === 1 ? aEnvoyer.find((l) => l.platId === p.id && l.origine === "serveur" && !l.options.length && !l.note && !l.couvert && l.quantite < 99) : undefined;
      if (meme) await api("PATCH", `${base}/commandes/${commandeId}/lignes/${meme.id}`, { quantite: meme.quantite + 1 });
      else await api("POST", `${base}/commandes/${commandeId}/lignes`, ligne);
      await commande.recharger();
    } catch (e) {
      if (reseauAbsent(e)) { mettreEnFile(); void commande.recharger(); }
      else { dire(messageDe(e), { alerte: true }); void carte.recharger(); }
    } finally { setOccupe(null); }
  };
  const retirerUn = (p: Plat) => {
    const enFile = [...attente].reverse().find((x) => x.ligne.platId === p.id);
    if (enFile) { file.retirer(enFile.ligne.cle); return; }
    const l = [...aEnvoyer].reverse().find((x) => x.platId === p.id);
    if (l) void changerQuantite(l, l.quantite - 1);
  };
  const changerQuantite = (l: Ligne, quantite: number) => agir(l.id, () => quantite < 1 ? api("DELETE", `${base}/commandes/${commandeId}/lignes/${l.id}`, {}) : api("PATCH", `${base}/commandes/${commandeId}/lignes/${l.id}`, { quantite }));
  const envoyer = async () => { if (await agir("envoyer", () => api("POST", `${base}/commandes/${commandeId}/envoyer`, {}))) dire("La commande est partie en cuisine."); };
  const servir = () => agir("servir", () => api("POST", `${base}/commandes/${commandeId}/servir`, { lignes: pretes.map((l) => l.id) }));
  const toucherPlat = (p: Plat) => p.groupes.length ? setFenetre({ sorte: "options", plat: p }) : void ajouter(p);

  // ---------- Morceaux d'écran
  const etatLigne = (l: Ligne) => {
    if (l.etat === "annulee") return <span className="fd-tag"><Ic i={X} />Annulé</span>;
    if (l.offert) return <span className="fd-tag fd-tag--positive"><Ic i={Check} />Offert</span>;
    if (l.etat === "a-valider") return <span className="fd-tag fd-tag--warning"><Ic i={Smartphone} />À valider</span>;
    if (l.etat === "envoyee") return <span className="fd-tag fd-tag--positive"><Ic i={Check} />Envoyé</span>;
    if (l.etat === "en-preparation") return <span className="fd-tag fd-tag--warning"><Ic i={CookingPot} />En préparation</span>;
    if (l.etat === "prete") return <span className="fd-tag fd-tag--positive"><Ic i={HandPlatter} />Prêt</span>;
    if (l.etat === "servie") return <span className="fd-tag"><Ic i={Check} />Servi</span>;
    return null;
  };
  const rangLigne = (l: Ligne) => {
    const detail = [detailLigne(l), l.etat === "annulee" && l.raison ? `Annulé : ${l.raison}` : l.offert && l.raison ? `Offert : ${l.raison}` : ""].filter(Boolean).join(". ");
    const modifiable = peutPrendre && (l.etat === "a-envoyer" || l.etat === "a-valider");
    return (
      <div className={`fd-row st-ligne${l.etat === "annulee" ? " st-ligne-annulee" : ""}`} role="listitem" key={l.id}>
        <b className="fd-num st-ligne-q">{l.quantite}</b>
        <span className="fd-row-main">
          <span className="fd-row-title st-libre">{l.nom} {etatLigne(l)}</span>
          {detail && <span className="fd-row-sub st-libre">{detail}</span>}
          {modifiable && <span className="st-line st-line--serre st-ligne-actions">
            <Compteur valeur={l.quantite} min={0} occupe={occupe === l.id} onChange={(v) => void changerQuantite(l, v)} moins={l.quantite > 1 ? `Un ${l.nom} de moins` : `Retirer ${l.nom}`} plus={`Un ${l.nom} de plus`} />
            <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Modifier ${l.nom} : couvert et note`} onClick={() => setFenetre({ sorte: "ligne", ligne: l })}><Ic i={Pencil} /></button>
            <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer ${l.nom}`} disabled={occupe === l.id} onClick={() => void changerQuantite(l, 0)}><Ic i={Trash2} /></button>
          </span>}
        </span>
        <span className="fd-row-end">{ecrireMontant(montantLigne(l))}</span>
      </div>
    );
  };
  const rangAttente = (a: Attente) => (
    <div className="fd-row st-ligne" role="listitem" key={a.ligne.cle}>
      <b className="fd-num st-ligne-q">{a.ligne.quantite}</b>
      <span className="fd-row-main">
        <span className="fd-row-title st-libre">{a.nom} <span className="fd-tag fd-tag--warning"><Ic i={WifiOff} />En attente du réseau</span></span>
        {a.detail && <span className="fd-row-sub st-libre">{a.detail}</span>}
        <span className="st-line st-ligne-actions"><button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer ${a.nom}`} onClick={() => file.retirer(a.ligne.cle)}><Ic i={Trash2} /></button></span>
      </span>
      <span className="fd-row-end">{ecrireMontant(a.prix * a.ligne.quantite)}</span>
    </div>
  );
  const parCategorie = (ls: Ligne[]) => { const m = new Map<string, Ligne[]>(); for (const l of ls) { const k = l.categorie ?? "Autres"; m.set(k, [...(m.get(k) ?? []), l]); } return [...m.entries()]; };
  const envois = [...new Set(envoyees.map((l) => l.envoi!))].sort((a, b) => a - b);
  const groupe = (cle: string, nom: string, fin: string, contenu: React.ReactNode) => (
    <div key={cle}><div className="fd-day st-day-serre"><span>{nom}</span><span>{fin}</span></div><div role="list" aria-label={`${nom}, ${fin}`}>{contenu}</div></div>
  );
  const detailCommande = articles === 0 ? (
    <div className="fd-empty"><span className="fd-badge" data-pastel="2" aria-hidden="true"><Ic i={UtensilsCrossed} /></span><b>La commande est vide</b><p>Touchez un plat de la carte pour l’ajouter.</p></div>
  ) : (
    <div className="st-commande-lignes">
      {aValider.length > 0 && groupe("v", "Commandé par un client", "à valider", aValider.map(rangLigne))}
      {attente.length > 0 && groupe("f", "Hors connexion", "en attente du réseau", attente.map(rangAttente))}
      {parCategorie(aEnvoyer).map(([nom, ls]) => groupe(`a-${nom}`, nom, "à envoyer", ls.map(rangLigne)))}
      {envois.flatMap((n) => parCategorie(envoyees.filter((l) => l.envoi === n)).map(([nom, ls]) => groupe(`e-${n}-${nom}`, nom, ls[0]!.envoyeeLe ? `envoyé à ${heure(ls[0]!.envoyeeLe)}` : "envoyé", ls.map(rangLigne))))}
    </div>
  );
  const rienAEnvoyer = aValider.length + aEnvoyer.length === 0;
  const boutonEnvoyer = <Bouton classe={deux ? "" : "st-flotte"} occupe={occupe === "envoyer"} disabled={rienAEnvoyer || !peutPrendre} onClick={() => void envoyer()}>Envoyer en cuisine</Bouton>;
  const boutonServir = pretes.length > 0 && peutPrendre && <Bouton classe="fd-btn--small st-debut" occupe={occupe === "servir"} onClick={() => void servir()}><Ic i={HandPlatter} />Marquer {pluriel(pretes.reduce((a, l) => a + l.quantite, 0), "plat servi", "plats servis")}</Bouton>;

  const bandeaux = (
    <>
      {horsReseau && <HorsConnexion>{attente.length ? `${pluriel(attente.reduce((a, x) => a + x.ligne.quantite, 0), "plat attend", "plats attendent")} l’envoi. ` : ""}Vous pouvez continuer à prendre la commande : les plats ajoutés partiront tout seuls au retour du réseau.</HorsConnexion>}
      {!horsReseau && coupe && <div className="st-line"><TempsReel coupe /></div>}
      {c.allergies && <div className="fd-banner fd-banner--alert st-bandeau" role="status"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Allergie à cette table : {c.allergies}.</b><span>{allergiques.length ? "Les plats concernés sont signalés." : "Vérifiez chaque plat avec la cuisine : cette allergie ne correspond à aucun allergène de la carte."}</span></div>
        {peutPrendre && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre({ sorte: "allergie" })}>Modifier</button>}</div>}
    </>
  );
  const carteDesPlats = visibles.length === 0 ? (
    <div className="fd-empty"><span className="fd-badge" data-pastel="5" aria-hidden="true"><Ic i={Search} /></span><b>{q ? `Aucun plat pour « ${(recherche ?? "").trim()} »` : "Aucun plat dans cette catégorie"}</b><p>{q ? "Vérifiez l’orthographe, ou choisissez une catégorie." : plats.length ? "Choisissez une autre catégorie." : "La carte est vide. Ajoutez vos plats dans la Carte."}</p></div>
  ) : (
    <div className={deux ? "st-plats" : undefined} role="list" aria-label="Plats">
      {visibles.map((p) => {
        const n = quantiteDe(p), concernes = p.allergenes.filter((a) => allergiques.includes(a));
        return (
          <div className={`${deux ? "fd-card st-plat" : "fd-row"}${p.commandable ? "" : " st-plat-grise"}`} role="listitem" key={p.id}>
            <span className="fd-row-main">
              <span className="fd-row-title st-libre">{p.nom}</span>
              <span className="fd-row-sub fd-num st-libre">{ecrireMontant(p.prix.surPlace)}{p.commandable ? "" : `, ${minuscule(raisonIndisponible(p))}`}{p.commandable && p.message ? `, ${minuscule(p.message)}` : ""}</span>
              {concernes.length > 0 && <span className="fd-cart-alert"><Ic i={TriangleAlert} />Contient : {enumerer(concernes.map((a) => ALLERGENES[a].toLowerCase()))}</span>}
              {c.allergies && !p.allergenesRenseignes && <span className="fd-cart-alert"><Ic i={TriangleAlert} />Allergènes non renseignés</span>}
            </span>
            {!p.commandable ? <span className="fd-tag">{p.etat === "epuise" ? "Épuisé" : "Indisponible"}</span>
              : !peutPrendre ? null
              : p.groupes.length ? <button type="button" className={`fd-add${n ? " is-on" : ""}`} aria-label={n ? `Ajouter ${p.nom}, ${n} dans la commande` : `Ajouter ${p.nom}`} onClick={() => toucherPlat(p)}>{n || <Ic i={Plus} />}</button>
              : n ? <Compteur valeur={n} min={0} occupe={occupe === p.id} onChange={(v) => v > n ? void ajouter(p) : retirerUn(p)} moins={`Retirer un ${p.nom}`} plus={`Ajouter un ${p.nom}`} />
              : <button type="button" className="fd-add" aria-label={`Ajouter ${p.nom}`} disabled={occupe === p.id} onClick={() => toucherPlat(p)}><Ic i={Plus} /></button>}
          </div>
        );
      })}
    </div>
  );
  const pilules = (
    <div className="fd-pills st-categories" role="group" aria-label="Catégories">
      {categories.map((x) => <button type="button" className="fd-pill fd-pill--tint st-cible" key={x.id} aria-pressed={!q && x.id === categorieId} onClick={() => { setCategorie(x.id); setRecherche(null); }}>{x.nom}</button>)}
    </div>
  );
  const boutonsHaut = (
    <div className="st-top-ligne st-top-fin">
      <button type="button" className="fd-round" aria-label="Chercher un plat" aria-pressed={recherche !== null} onClick={() => setRecherche((r) => r === null ? "" : null)}><Ic i={Search} /></button>
      <MenuRond nom="Plus d’actions">{(fermer) => <>
        <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutPrendre} onClick={() => { fermer(); setFenetre({ sorte: "allergie" }); }}><Ic i={TriangleAlert} />{c.allergies ? "Modifier l’allergie" : "Signaler une allergie"}</button>
        <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutPrendre} onClick={() => { fermer(); setFenetre({ sorte: "couverts" }); }}><Ic i={Users} />Changer le nombre de couverts</button>
        <button type="button" className="fd-menu-item" role="menuitem" disabled={!peutPrendre} onClick={() => { fermer(); setFenetre({ sorte: "table" }); }}><Ic i={ArrowLeftRight} />Changer de table</button>
        <a className="fd-menu-item" role="menuitem" href={`/commandes/${commandeId}/tables`}><Ic i={ArrowLeftRight} />Regrouper ou séparer des tables</a>
        <a className="fd-menu-item" role="menuitem" href={`/commandes/${commandeId}/formules`}><Ic i={ArrowLeftRight} />Ajouter ou annuler une formule</a>
        <button type="button" className="fd-menu-item is-danger" role="menuitem" disabled={annulables.length === 0} onClick={() => { fermer(); setFenetre({ sorte: "annuler" }); }}><Ic i={X} />Annuler un plat envoyé</button>
        <div className="fd-menu-sep" role="separator" />
        <Link className="fd-menu-item" role="menuitem" to={`/commandes/${commandeId}/addition`}><Ic i={Receipt} />Voir l’addition</Link>
      </>}</MenuRond>
    </div>
  );
  const champRecherche = recherche !== null && (
    <div><label className="fd-sr" htmlFor="qp">Chercher un plat</label><div className="st-search st-search-large"><Ic i={Search} /><input id="qp" type="search" autoFocus value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un plat" /></div></div>
  );
  const sousTitre = `${couverts(c.couverts)}, ouverte à ${heure(c.ouverteLe)}`;

  const fenetres = fenetre && (
    fenetre.sorte === "options" ? <FenetreOptions plat={fenetre.plat} couverts={c.couverts} allergiques={allergiques} onFermer={() => setFenetre(null)} onAjouter={(o) => { setFenetre(null); void ajouter(fenetre.plat, o); }} />
    : fenetre.sorte === "ligne" ? <FenetreLigne ligne={fenetre.ligne} couverts={c.couverts} chemin={`${base}/commandes/${commandeId}/lignes/${fenetre.ligne.id}`} onFermer={() => setFenetre(null)} onFaite={() => { setFenetre(null); void commande.recharger(); }} />
    : fenetre.sorte === "annuler" ? <FenetreAnnuler lignes={annulables} chemin={`${base}/commandes/${commandeId}/lignes`} onFermer={() => setFenetre(null)} onFaite={(l) => { setFenetre(null); void commande.recharger(); dire(`${l.nom} est annulé. La cuisine est prévenue.`); }} />
    : fenetre.sorte === "allergie" ? <FenetreAllergie valeur={c.allergies} chemin={`${base}/commandes/${commandeId}`} onFermer={() => setFenetre(null)} onFaite={() => { setFenetre(null); void commande.recharger(); }} />
    : fenetre.sorte === "couverts" ? <FenetreCouverts valeur={c.couverts} chemin={`${base}/commandes/${commandeId}`} onFermer={() => setFenetre(null)} onFaite={() => { setFenetre(null); void commande.recharger(); }} />
    : <ChangerTable commandeId={commandeId} de={c.table} onFermer={() => setFenetre(null)} onChangee={(t) => { setFenetre(null); void commande.recharger(); dire(`La commande est maintenant à la ${minuscule(nomTable(t.nom))}.`); }} />
  );

  // ---------- Tablette et PC : la carte à gauche, la commande toujours visible à droite (maquette 10, tablette)
  if (deux) return (
    <>
      <header className="fd-screen-top st-top">
        <div className="st-top-ligne st-top-entre">
          <div className="st-top-ligne"><Link className="fd-round" to="/service" aria-label="Revenir au service"><Ic i={ChevronLeft} /></Link><div><h1 className="fd-screen-title">{nomTable(c.table)}</h1><div className="fd-label">{sousTitre}</div></div></div>
          <div className="st-top-ligne">{pilules}{boutonsHaut}</div>
        </div>
      </header>
      <main className="fd-sheet st-plein-feuille st-deux">
        <div className="st-col">{bandeaux}{champRecherche}{carteDesPlats}</div>
        <section className="fd-card st-col st-commande" aria-label="Commande">
          <div className="fd-section-header"><h2>Commande</h2><span className="fd-caption">{pluriel(articles, "article", "articles")}</span></div>
          {detailCommande}
          {boutonServir}
          <div className="fd-sum fd-sum--total"><span>Total</span><b>{ecrireMontant(total)}</b></div>
          {boutonEnvoyer}
          <Link className="fd-btn fd-btn--secondary" to={`/commandes/${commandeId}/addition`}>Voir l’addition</Link>
        </section>
      </main>
      {fenetres}
    </>
  );

  // ---------- Téléphone : l'écran de la commande (maquette 10, « La commande »)
  if (vue === "commande") return (
    <>
      <header className="fd-screen-top st-top">
        <div className="st-top-ligne st-top-entre"><button type="button" className="fd-round" aria-label="Revenir à la carte" onClick={() => setVue("carte")}><Ic i={ChevronLeft} /></button><span className="fd-label">{pluriel(articles, "article", "articles")}</span></div>
        <h1 className="fd-screen-title st-top-titre">Commande, {minuscule(nomTable(c.table))}</h1>
        <div className="fd-hero">{ecrireMontant(total)}</div>
      </header>
      <main className="fd-sheet st-plein-feuille st-col st-avec-pied">
        {bandeaux}
        {detailCommande}
        {boutonServir}
        <button type="button" className="fd-btn fd-btn--small st-debut" onClick={() => setVue("carte")}><Ic i={Plus} />Ajouter des plats</button>
      </main>
      <div className="st-pied st-pied-ligne"><Link className="fd-btn fd-btn--secondary fd-btn--inline st-flotte st-sur-fond" to={`/commandes/${commandeId}/addition`}>Addition</Link>{boutonEnvoyer}</div>
      {fenetres}
    </>
  );

  // ---------- Téléphone : la carte (maquette 10, « La carte »)
  return (
    <>
      <header className="fd-screen-top st-top">
        <div className="st-top-ligne st-top-entre"><Link className="fd-round" to="/service" aria-label="Revenir au service"><Ic i={ChevronLeft} /></Link>{boutonsHaut}</div>
        <h1 className="fd-screen-title st-top-titre">{nomTable(c.table)}</h1><div className="fd-label">{sousTitre}</div>
        {pilules}
      </header>
      <main className="fd-sheet st-plein-feuille st-col st-avec-pied">{bandeaux}{champRecherche}{carteDesPlats}</main>
      <div className="st-pied"><button type="button" className="fd-cartbar" onClick={() => setVue("commande")}><span className="fd-cartbar-n">{articles}</span>Voir la commande<span className="fd-cartbar-total">{ecrireMontant(total)}</span></button></div>
      {fenetres}
    </>
  );
}

// ---------- Fenêtres

function PourQui({ couverts: n, valeur, onChange }: { couverts: number; valeur: number | null; onChange: (v: number | null) => void }) {
  return (
    <div><div className="fd-label st-bloc-titre">Pour qui <small className="fd-caption">(facultatif)</small></div>
      <div className="fd-pills" role="group" aria-label="Pour qui">{Array.from({ length: Math.max(n, valeur ?? 0) }, (_, i) => i + 1).map((k) => (
        <button type="button" className="fd-pill st-cible" key={k} aria-pressed={valeur === k} onClick={() => onChange(valeur === k ? null : k)}>Couvert {k}</button>
      ))}</div></div>
  );
}

/** Un plat avec des choix : tout se règle en pilules. Les choix obligatoires sont vérifiés avant d'ajouter. */
function FenetreOptions({ plat, couverts: n, allergiques, onFermer, onAjouter }: { plat: Plat; couverts: number; allergiques: Allergene[]; onFermer: () => void; onAjouter: (o: { options: string[]; note: string; couvert?: number; quantite: number }) => void }) {
  const [choix, setChoix] = useState<Set<string>>(new Set());
  const [couvert, setCouvert] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [quantite, setQuantite] = useState(1);
  const [verifie, setVerifie] = useState(false);
  const pris = (g: Plat["groupes"][number]) => g.options.filter((o) => choix.has(o.id)).length;
  const basculer = (g: Plat["groupes"][number], id: string) => setChoix((s) => {
    const suite = new Set(s);
    if (suite.has(id)) suite.delete(id);
    else {
      if (g.choixMax === 1) for (const o of g.options) suite.delete(o.id);
      else if (pris(g) >= g.choixMax) return s;
      suite.add(id);
    }
    return suite;
  });
  const prix = (plat.prix.surPlace + plat.groupes.flatMap((g) => g.options).filter((o) => choix.has(o.id)).reduce((a, o) => a + o.supplement, 0)) * quantite;
  const manque = plat.groupes.filter((g) => pris(g) < g.choixMin);
  const valider = () => { setVerifie(true); if (!manque.length) onAjouter({ options: [...choix], note, couvert: couvert ?? undefined, quantite }); };
  return (
    <Fenetre titre={plat.nom} onFermer={onFermer} onValider={valider}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><button type="submit" className="fd-btn">Ajouter<span className="fd-num st-fin-auto">{ecrireMontant(prix)}</span></button></>}>
      {plat.groupes.map((g) => {
        const oubli = verifie && pris(g) < g.choixMin;
        return (
          <div key={g.id}>
            <div className="fd-label st-bloc-titre">{g.nom} <small className="fd-caption">{g.choixMin > 0 ? (g.choixMin === 1 && g.choixMax === 1 ? "(un choix)" : `(${g.choixMin} au moins)`) : g.choixMax > 1 ? `(facultatif, ${g.choixMax} au plus)` : "(facultatif)"}</small></div>
            <div className="fd-pills" role="group" aria-label={g.nom}>{g.options.map((o) => {
              const alerte = o.allergenes.some((a) => allergiques.includes(a));
              return <button type="button" className="fd-pill st-cible" key={o.id} aria-pressed={choix.has(o.id)} disabled={!o.disponible} onClick={() => basculer(g, o.id)}>
                {alerte && <Ic i={TriangleAlert} />}{o.nom}{o.supplement ? `, +${ecrireMontant(o.supplement)}` : ""}{o.disponible ? "" : ", indisponible"}{alerte ? ", allergène" : ""}</button>;
            })}</div>
            {oubli && <span className="fd-error st-note" role="alert"><Ic i={TriangleAlert} />Choisissez {g.choixMin === 1 ? "une option" : `${g.choixMin} options`} pour « {g.nom} ».</span>}
          </div>
        );
      })}
      <PourQui couverts={n} valeur={couvert} onChange={setCouvert} />
      <Champ id="nt" libelle="Note pour la cuisine (facultatif)" valeur={note} onChange={setNote} maxLength={200} />
      <div className="fd-setting st-setting-nu"><span><b className="st-fort">Quantité</b></span><Compteur valeur={quantite} onChange={setQuantite} moins="Un de moins" plus="Un de plus" /></div>
    </Fenetre>
  );
}

/** Une ligne pas encore envoyée : son couvert et sa note se changent librement. */
function FenetreLigne({ ligne, couverts: n, chemin, onFermer, onFaite }: { ligne: Ligne; couverts: number; chemin: string; onFermer: () => void; onFaite: () => void }) {
  const [couvert, setCouvert] = useState<number | null>(ligne.couvert);
  const [note, setNote] = useState(ligne.note ?? "");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("PATCH", chemin, { couvert, note: note.trim() || null }); onFaite(); } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={ligne.nom} onFermer={onFermer} onValider={valider}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><Bouton type="submit" occupe={occupe}>Enregistrer</Bouton></>}>
      {ligne.options.length > 0 && <p>{enumerer(ligne.options.map((o) => o.nom))}. Pour changer ces choix, retirez le plat et ajoutez-le de nouveau.</p>}
      <PourQui couverts={n} valeur={couvert} onChange={setCouvert} />
      <Champ id="ln" libelle="Note pour la cuisine (facultatif)" valeur={note} onChange={setNote} maxLength={200} />
      {refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}
    </Fenetre>
  );
}

const RAISONS_ANNULATION = ["Erreur de saisie", "Le client a changé d’avis", "Plat renvoyé", "Attente trop longue"];
/** Annuler un plat déjà parti en cuisine : il faut une raison, que la cuisine et le gérant verront. */
function FenetreAnnuler({ lignes, chemin, onFermer, onFaite }: { lignes: Ligne[]; chemin: string; onFermer: () => void; onFaite: (l: Ligne) => void }) {
  const [ligneId, setLigneId] = useState(lignes[0]?.id ?? "");
  const [raison, setRaison] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string>();
  const valider = async () => {
    const ligne = lignes.find((l) => l.id === ligneId);
    if (!ligne) return;
    if (!raison.trim()) { setRefus("Indiquez pourquoi ce plat est annulé : la cuisine et le gérant le verront."); return; }
    setOccupe(true); setRefus(undefined);
    try { await api("DELETE", `${chemin}/${ligne.id}`, { raison: raison.trim() }); onFaite(ligne); } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Annuler un plat envoyé" onFermer={onFermer} onValider={valider}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Garder le plat</button><Bouton type="submit" occupe={occupe}>Annuler le plat</Bouton></>}>
      <p>Ce plat est déjà parti en cuisine. Il sera retiré de l’addition, et la cuisine sera prévenue.</p>
      <div className="fd-field"><label htmlFor="rl">Le plat à annuler</label>
        <select className="fd-input" id="rl" value={ligneId} onChange={(e) => setLigneId(e.target.value)}>{lignes.map((l) => <option key={l.id} value={l.id}>{l.quantite} {l.nom}{detailLigne(l) ? ` (${detailLigne(l)})` : ""}</option>)}</select></div>
      <div className="fd-pills" role="group" aria-label="Raisons fréquentes">{RAISONS_ANNULATION.map((r) => <button type="button" className="fd-pill st-cible" key={r} aria-pressed={raison === r} onClick={() => setRaison(r)}>{r}</button>)}</div>
      <Champ id="ra" libelle="Raison" valeur={raison} onChange={setRaison} erreur={refus} maxLength={200} />
    </Fenetre>
  );
}

/** L'allergie de la table : elle reste affichée en haut et marque les plats concernés. */
function FenetreAllergie({ valeur, chemin, onFermer, onFaite }: { valeur: string | null; chemin: string; onFermer: () => void; onFaite: () => void }) {
  const [texte, setTexte] = useState(valeur ?? "");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const nommes = allergenesNommes(texte);
  const basculer = (k: Allergene) => {
    const nom = ALLERGENES[k].toLowerCase(), morceaux = texte.split(",").map((m) => m.trim()).filter(Boolean);
    setTexte(nommes.includes(k) ? morceaux.filter((m) => !allergenesNommes(m).includes(k)).join(", ") : [...morceaux, nom].join(", "));
  };
  const enregistrer = async (v: string | null) => {
    setOccupe(true); setRefus(null);
    try { await api("PATCH", chemin, { allergies: v }); onFaite(); } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Allergie à cette table" onFermer={onFermer} onValider={() => void enregistrer(texte.trim() || null)}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={valeur ? () => void enregistrer(null) : onFermer}>{valeur ? "Retirer l’allergie" : "Annuler"}</button><Bouton type="submit" occupe={occupe}>Enregistrer</Bouton></>}>
      <p>Elle s’affichera en haut de la commande et sur chaque bon en cuisine.</p>
      <div className="fd-pills" role="group" aria-label="Allergènes">{(Object.keys(ALLERGENES) as Allergene[]).map((k) => <button type="button" className="fd-pill st-cible" key={k} aria-pressed={nommes.includes(k)} onClick={() => basculer(k)}>{ALLERGENES[k]}</button>)}</div>
      <Champ id="al" libelle="Allergie" valeur={texte} onChange={setTexte} aide="Vous pouvez préciser : « fruits à coque, couvert 3 »." maxLength={200} />
      {refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}
    </Fenetre>
  );
}

function FenetreCouverts({ valeur, chemin, onFermer, onFaite }: { valeur: number; chemin: string; onFermer: () => void; onFaite: () => void }) {
  const [nombre, setNombre] = useState(valeur);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("PATCH", chemin, { couverts: nombre }); onFaite(); } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Nombre de couverts" onFermer={onFermer} onValider={valider}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><Bouton type="submit" occupe={occupe}>Enregistrer</Bouton></>}>
      <div className="fd-setting st-setting-nu"><span><b className="st-fort">Combien de couverts ?</b></span><Compteur valeur={nombre} max={40} onChange={setNombre} moins="Un couvert de moins" plus="Un couvert de plus" /></div>
      {refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}
    </Fenetre>
  );
}
