"use client";
/**
 * La borne de commande (A46) : un grand écran tactile debout. Accueil, sur place ou à emporter, la carte en grand, la commande, le paiement au terminal, le numéro à retirer,
 * puis le retour à l'accueil. Après un moment sans toucher l'écran, la borne prévient puis revient à l'accueil et vide la commande.
 */
import { CircleX, FlaskConical, Hand, Languages, ShoppingBag, Store, Utensils } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fenetre } from "@/composants/briques";
import { Alerte } from "@/composants/communs";
import { appelApi, messageDe } from "@/lib/client";
import { type BorneCommandee, type BorneConfirmee, type BorneDisponible, type LieuBorne, lignesEnvoyees, montant, nomLieuBorne, resoudreLignes } from "@/lib/metiers";
import { initiales, nomLangue, NB } from "@/lib/texte";
import type { PlatVu } from "@/lib/types";
import { CarteClients, Lignes, Photo } from "../../_metiers/Carte";
import { usePanier } from "../../_metiers/panier";
import "../../metiers.css";

type Ecran = "accueil" | "lieu" | "carte" | "panier" | "paiement" | "merci";
const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Après le numéro, la borne revient seule à l'accueil. */
const RETOUR_MERCI = 20;

export function Borne({ jeton, page, langue }: { jeton: string; page: BorneDisponible; langue: string }) {
  const { restaurant: resto, choix, plats, categories, langues, inactiviteSecondes } = page;
  const api = `/borne/${encodeURIComponent(jeton)}`;
  const panier = usePanier(`feedy.borne.${jeton}`);
  const routeur = useRouter();
  const { vider } = panier;
  const [ecran, setEcran] = useState<Ecran>("accueil");
  const [lieu, setLieu] = useState<LieuBorne>(choix.surPlace ? "sur-place" : "emporter");
  const [commande, setCommande] = useState<BorneCommandee | null>(null);
  const [numero, setNumero] = useState<{ numero: number; lieu: LieuBorne } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [suggestions, setSuggestions] = useState<PlatVu[]>([]);
  const [reste, setReste] = useState<number | null>(null);
  const [retour, setRetour] = useState(RETOUR_MERCI);
  const dernier = useRef(Date.now());
  const etat = useRef({ ecran, commande });
  etat.current = { ecran, commande };

  const prix = useCallback((p: PlatVu) => (lieu === "emporter" ? p.prix.emporter : p.prix.surPlace), [lieu]);
  const calcul = useMemo(() => resoudreLignes(panier.lignes, plats, prix), [panier.lignes, plats, prix]);
  const quantites = useMemo(() => { const m = new Map<string, number>(); for (const l of panier.lignes) m.set(l.platId, (m.get(l.platId) ?? 0) + l.quantite); return m; }, [panier.lignes]);
  const aEmporterSeul = choix.aEmporter && !choix.surPlace, deuxChoix = choix.aEmporter && choix.surPlace;

  /** Une commande pas payée est abandonnée : on la rend au serveur. */
  const abandonner = useCallback(async (c: BorneCommandee | null) => {
    if (!c) return;
    try { await appelApi("POST", `${api}/commandes/${c.commandeId}/annuler`); } catch { /* le serveur l'abandonne de lui-même au bout de dix minutes */ }
  }, [api]);
  /** Retour à l'accueil : la commande en cours est vidée pour la personne suivante. */
  const accueil = useCallback((garderLaCommande?: boolean) => {
    if (!garderLaCommande) void abandonner(etat.current.commande);
    vider(); setCommande(null); setNumero(null); setErreur(null); setSuggestions([]); setReste(null); setEnCours(false); setEcran("accueil");
  }, [abandonner, vider]);

  // Le moindre toucher repousse le retour à l'accueil
  useEffect(() => {
    const toucher = (e: Event) => { if ((e.target as Element | null)?.closest?.("dialog")) return; dernier.current = Date.now(); setReste(null); };
    const evts = ["pointerdown", "keydown", "wheel", "scroll"] as const;
    for (const e of evts) window.addEventListener(e, toucher, { capture: true, passive: true });
    return () => { for (const e of evts) window.removeEventListener(e, toucher, { capture: true }); };
  }, []);
  // Un moment sans toucher : on prévient, puis on revient à l'accueil. Pas pendant le paiement (on est au terminal) ni sur l'accueil.
  useEffect(() => {
    if (ecran === "accueil" || ecran === "merci" || ecran === "paiement") return;
    dernier.current = Date.now();
    const avant = Math.min(10, Math.floor(inactiviteSecondes / 2));
    const t = setInterval(() => {
      const ecoule = (Date.now() - dernier.current) / 1000, reliquat = Math.ceil(inactiviteSecondes - ecoule);
      if (reliquat <= 0) { accueil(); return; }
      setReste(reliquat <= avant ? reliquat : null);
    }, 1000);
    return () => clearInterval(t);
  }, [ecran, inactiviteSecondes, accueil]);
  // Après le numéro : retour à l'accueil tout seul
  useEffect(() => {
    if (ecran !== "merci") return;
    setRetour(RETOUR_MERCI);
    const t = setInterval(() => setRetour((n) => n - 1), 1000);
    return () => clearInterval(t);
  }, [ecran]);
  useEffect(() => { if (ecran === "merci" && retour <= 0) accueil(true); }, [ecran, retour, accueil]);

  // Les plats que l'on commande souvent avec ceux du panier
  const cles = panier.lignes.map((l) => l.platId).sort().join(",");
  useEffect(() => {
    if (ecran !== "panier" || !page.suggestions || !cles) { setSuggestions([]); return; }
    let vivant = true;
    const q = cles.split(",").map((id) => `plat=${encodeURIComponent(id)}`).join("&");
    appelApi<{ plats: PlatVu[] }>("GET", `${api}/suggestions?${q}${langue !== resto.langue ? `&langue=${langue}` : ""}`).then((r) => { if (vivant) setSuggestions(r.plats.filter((p) => p.commandable && !cles.split(",").includes(p.id))); }).catch(() => { if (vivant) setSuggestions([]); });
    return () => { vivant = false; };
  }, [ecran, cles, api, langue, page.suggestions, resto.langue]);

  const commencer = () => { setErreur(null); setEcran(deuxChoix ? "lieu" : "carte"); if (!deuxChoix) setLieu(aEmporterSeul ? "emporter" : "sur-place"); };
  const payer = async () => {
    setErreur(null); setEnCours(true);
    try {
      const c = await appelApi<BorneCommandee>("POST", `${api}/commandes`, { lieu, lignes: lignesEnvoyees(panier.lignes), ...(langue !== resto.langue && { langue }) });
      setCommande(c); setEcran("paiement");
    } catch (e) { setErreur(messageDe(e)); }
    setEnCours(false);
  };

  const monnaie = resto.monnaie;
  const enseigne = <span className="fd-avatar pc-enseigne mt-enseigne" aria-hidden="true">{initiales(resto.nom)}</span>;
  const entete = (titre?: string) => (
    <header className="fd-screen-top mt-haut">
      <div className="pc-line pc-entre">
        <div className="pc-line pc-serre">{enseigne}<p className="fd-card-title mt-resto-nom">{resto.nom}</p></div>
        {langues.length > 1 && (
          <nav className="pc-line mt-langues" aria-label="Langue">
            <Languages className="fd-icon" aria-hidden="true" />
            {langues.map((l) => <button className="fd-pill fd-pill--tint" type="button" key={l} lang={l} aria-pressed={l === langue} onClick={() => routeur.replace(`/borne/${encodeURIComponent(jeton)}?langue=${l}`)}>{nomLangue(l)}</button>)}
          </nav>
        )}
      </div>
      {titre && <h1 className="fd-screen-title pc-haut-titre">{titre}</h1>}
    </header>
  );

  return (
    <div className="mt-app mt-borne" data-tint={resto.teinte} data-density="comfort">
      {ecran === "accueil" && (
        <>
          {entete()}
          <main className="fd-sheet mt-accueil">
            <span className="fd-badge mt-grand-badge" data-pastel={5} aria-hidden="true"><Utensils className="fd-icon" /></span>
            <h1 className="fd-hero mt-accueil-titre">Bienvenue chez {resto.nom}</h1>
            {resto.ouverture && !resto.ouverture.ouvert && <div className="fd-banner fd-banner--warning mt-etroit" role="status"><Store className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Le restaurant est fermé pour l’instant.</b><span>{resto.ouverture.raison ?? "Vous pouvez commander, mais la cuisine ne prépare rien avant l’ouverture."}</span></div></div>}
            {erreur && <Alerte titre="Quelque chose n’a pas marché.">{erreur}</Alerte>}
            <button className="fd-btn mt-gros-bouton" type="button" onClick={commencer}><Hand className="fd-icon" aria-hidden="true" />Touchez pour commander</button>
            <p className="fd-caption pc-m0">{page.borne.nom}</p>
          </main>
        </>
      )}

      {ecran === "lieu" && (
        <>
          {entete("Où mangez-vous ?")}
          <main className="fd-sheet mt-centre">
            <div className="mt-deux">
              {choix.surPlace && <button className="mt-gros-choix" type="button" onClick={() => { setLieu("sur-place"); setEcran("carte"); }}><Utensils className="fd-icon" aria-hidden="true" /><b>Sur place</b><span>Vous mangez au restaurant</span></button>}
              {choix.aEmporter && <button className="mt-gros-choix" type="button" onClick={() => { setLieu("emporter"); setEcran("carte"); }}><ShoppingBag className="fd-icon" aria-hidden="true" /><b>À emporter</b><span>Vous repartez avec votre commande</span></button>}
            </div>
            <button className="fd-btn fd-btn--secondary mt-retour" type="button" onClick={() => accueil()}>Annuler</button>
          </main>
        </>
      )}

      {ecran === "carte" && (
        <>
          {entete()}
          <main className="fd-sheet mt-carte">
            <CarteClients plats={plats} categories={categories} monnaie={monnaie} prix={prix} quantites={quantites} ajouter={panier.ajouter} peut tuiles />
          </main>
          <div className="mt-bas">
            <button className="fd-btn fd-btn--secondary mt-bas-petit" type="button" onClick={() => accueil()}>Annuler</button>
            <button className="fd-cartbar mt-bas-grand" type="button" disabled={!calcul.articles} onClick={() => setEcran("panier")}>
              <span className="fd-cartbar-n">{calcul.articles}</span>Voir ma commande<span className="fd-cartbar-total">{montant(calcul.total, monnaie)}</span>
            </button>
          </div>
        </>
      )}

      {ecran === "panier" && (
        <>
          {entete("Votre commande")}
          <main className="fd-sheet mt-panier">
            <p className="fd-label pc-m0">{nomLieuBorne(lieu)}</p>
            {erreur && <Alerte titre="La commande n’est pas partie.">{erreur}</Alerte>}
            {calcul.lignes.length ? <Lignes lignes={calcul.lignes} monnaie={monnaie} quantite={panier.quantite} /> : <div className="fd-empty"><b className="pc-vide-titre">Votre commande est vide</b><p>Touchez un plat pour l’ajouter.</p></div>}
            {!calcul.toutesDispo && <Alerte titre="Un plat n’est plus disponible.">Retirez-le de votre commande, ou choisissez un autre plat.</Alerte>}
            {suggestions.length > 0 && (
              <div>
                <h2 className="fd-section-title">Avec ça, on vous propose</h2>
                <div className="mt-suggestions">
                  {suggestions.slice(0, 4).map((p) => (
                    <button className="mt-suggestion" type="button" key={p.id} onClick={() => p.groupes.length ? setEcran("carte") : panier.ajouter({ platId: p.id, nom: p.nom, quantite: 1, options: [], note: "" })}>
                      <Photo plat={p} classe="mt-suggestion-photo" /><span className="mt-tuile-nom">{p.nom}</span><b className="fd-dish-price">{montant(prix(p), monnaie)}</b>
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div><div className="fd-sum fd-sum--total"><span>Total</span><b>{montant(calcul.total, monnaie)}</b></div></div>
          </main>
          <div className="mt-bas">
            <button className="fd-btn fd-btn--secondary mt-bas-petit" type="button" onClick={() => { setErreur(null); setEcran("carte"); }}>Ajouter un plat</button>
            <button className="fd-btn mt-bas-grand" type="button" aria-busy={enCours} disabled={!calcul.lignes.length || !calcul.toutesDispo || enCours} onClick={() => void payer()}>
              {enCours && <span className="fd-spinner" aria-hidden="true" />}Payer<span className="pc-fin">{montant(calcul.total, monnaie)}</span>
            </button>
          </div>
        </>
      )}

      {ecran === "paiement" && commande && (
        <Paiement api={api} commande={commande} monnaie={monnaie} entete={entete("Paiement")}
          fini={(n) => { setNumero({ numero: n, lieu }); vider(); setCommande(null); setEcran("merci"); }}
          refuse={(m) => { void abandonner(commande); setCommande(null); setErreur(m); setEcran("panier"); }}
          rembourse={() => { accueil(true); setErreur("Votre paiement est arrivé après l’annulation de la commande : vous êtes remboursé. Recommencez pour commander."); }}
          annuler={() => { void abandonner(commande); setCommande(null); setEcran("panier"); }} />
      )}

      {ecran === "merci" && numero && (
        <>
          {entete()}
          <main className="fd-sheet mt-accueil" role="status">
            <p className="fd-label pc-m0">Votre numéro de commande</p>
            <p className="fd-hero mt-numero">{numero.numero}</p>
            <h1 className="fd-card-title">Merci, votre commande est payée</h1>
            <p className="pc-doux pc-m0 mt-etroit">{numero.lieu === "emporter" ? `Votre commande est en préparation. Venez la retirer quand le numéro ${numero.numero} est appelé.` : `Votre commande est en préparation. Installez-vous : elle vous est apportée, ou appelée avec le numéro ${numero.numero}.`} Gardez votre ticket.</p>
            <button className="fd-btn mt-gros-bouton" type="button" onClick={() => accueil(true)}>Terminer</button>
            <p className="fd-caption pc-m0">Retour à l’accueil dans {retour}{NB}s</p>
          </main>
        </>
      )}

      <Fenetre ouverte={reste !== null && ecran !== "accueil" && ecran !== "merci" && ecran !== "paiement"} fermer={() => setReste(null)} titre="Êtes-vous toujours là ?">
        <p className="pc-m0">Sans réponse, la borne revient à l’accueil et votre commande est vidée, dans {reste}{NB}s.</p>
        <button className="fd-btn" type="button" onClick={() => { dernier.current = Date.now(); setReste(null); }}>Je continue ma commande</button>
        <button className="fd-btn fd-btn--secondary" type="button" onClick={() => accueil()}>Annuler ma commande</button>
      </Fenetre>
    </div>
  );
}

/** Le paiement au terminal fixé à la borne. Le prestataire est simulé : la démonstration fait réussir ou échouer le paiement, comme le ferait le terminal. */
function Paiement({ api, commande, monnaie, entete, fini, refuse, rembourse, annuler }: { api: string; commande: BorneCommandee; monnaie: string; entete: React.ReactNode; fini: (numero: number) => void; refuse: (message: string) => void; rembourse: () => void; annuler: () => void }) {
  const [attente, setAttente] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const simule = commande.paiement.prestataire === "simule";
  const confirmer = useCallback(async (essais: number) => {
    for (let i = 0; i < essais; i++) {
      const r = await appelApi<BorneConfirmee>("POST", `${api}/commandes/${commande.commandeId}/paiement/confirmer`);
      if (r.statut === "reussi") { fini(r.numero); return true; }
      if (r.statut === "echoue") { refuse("Le paiement a été refusé. Rien n’a été débité. Vous pouvez réessayer ou payer au comptoir."); return true; }
      if (r.statut === "rembourse") { rembourse(); return true; }
      await attendre(1500);
    }
    return false;
  }, [api, commande.commandeId, fini, refuse, rembourse]);
  // Avec un vrai terminal, la borne demande régulièrement ce qu'il a répondu
  useEffect(() => {
    if (simule) return;
    let vivant = true;
    (async () => { while (vivant) { try { if (await confirmer(1)) return; } catch (e) { if (vivant) setErreur(messageDe(e)); } await attendre(1500); } })();
    return () => { vivant = false; };
  }, [simule, confirmer]);
  const simuler = async (resultat: "reussi" | "echoue") => {
    setErreur(null); setAttente(true);
    try {
      await appelApi("POST", `${api}/commandes/${commande.commandeId}/paiement/simuler`, { resultat });
      if (!(await confirmer(8))) setErreur("Le paiement n’est pas encore confirmé. Attendez un instant, puis réessayez.");
    } catch (e) { setErreur(messageDe(e)); }
    setAttente(false);
  };
  return (
    <>
      {entete}
      <main className="fd-sheet mt-centre">
        <p className="fd-label pc-m0">À payer</p>
        <p className="fd-hero mt-numero">{montant(commande.total, monnaie)}</p>
        {erreur && <Alerte titre="Le paiement n’a pas abouti.">{erreur}</Alerte>}
        {attente ? (
          <div className="fd-empty" role="status"><span className="fd-spinner" aria-hidden="true" /><b className="pc-vide-titre">Paiement en cours</b><p>Cela prend quelques secondes.</p></div>
        ) : simule ? (
          <div className="pc-demo mt-etroit">
            <div className="fd-banner fd-banner--warning"><FlaskConical className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Mode démonstration</b><span>Aucun vrai paiement n’est fait ici : le terminal est simulé. Choisissez ce qu’il répond.</span></div></div>
            <button className="fd-btn" type="button" onClick={() => void simuler("reussi")}><FlaskConical className="fd-icon" aria-hidden="true" />Simuler un paiement réussi</button>
            <button className="fd-btn fd-btn--secondary" type="button" onClick={() => void simuler("echoue")}><CircleX className="fd-icon" aria-hidden="true" />Simuler un refus</button>
          </div>
        ) : (
          <div className="fd-empty" role="status"><span className="fd-spinner" aria-hidden="true" /><b className="pc-vide-titre">Payez sur le terminal</b><p>Présentez votre carte ou votre téléphone sur le terminal, sous l’écran.</p></div>
        )}
        {!attente && <button className="fd-btn fd-btn--secondary mt-retour" type="button" onClick={annuler}>Annuler et revenir à ma commande</button>}
      </main>
    </>
  );
}
