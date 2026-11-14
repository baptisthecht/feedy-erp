/** Ce que les écrans de la salle et de la cuisine ont en commun : le cadre plein écran, le chargement qui garde ce qu'il sait,
    l'état « app pas activée », le compteur, l'indicateur du temps réel, et les fenêtres « ouvrir une table » et « changer de table ». */
import { CloudOff, Ellipsis, Minus, Plus, Power, TriangleAlert, WifiOff } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Navigate, Outlet } from "react-router";
import { api, ErreurApi, messageDe } from "../api";
import { Vide } from "../ecrans/Tete";
import { Bouton, type Charge, Fenetre, Ic, useDire, useLarge } from "../outils";
import { useEtablissement, useSession } from "../session";
import { nomTable, type PlanVue, reseauAbsent, type TableVue } from "./formes";
import "./salle.css";

// ---------- Cadre plein écran : pas de menu, on ne navigue pas pendant une prise de commande ni en cuisine

/** La prise de commande, l'addition et l'écran cuisine prennent tout l'écran. La cuisine est en sombre et toujours en « confort ». */
export function Plein({ cuisine }: { cuisine?: boolean }) {
  const { etat } = useSession();
  const large = useLarge();
  const etablissement = etat.phase === "prete" ? etat.etablissements.find((e) => e.id === etat.etablissementId) ?? null : null;
  const teinte = etablissement?.teinteEquipe ?? "brique";
  useEffect(() => {
    const racine = document.documentElement;
    racine.dataset.tint = teinte;
    racine.dataset.density = large && !cuisine ? "dense" : "comfort";
    if (cuisine) racine.dataset.theme = "dark";
    return () => { if (cuisine) racine.dataset.theme = "light"; };
  }, [teinte, large, cuisine]);

  if (etat.phase === "absente" || etat.phase === "choix" || etat.phase === "erreur") return <Navigate to="/connexion" replace />;
  if (etat.phase === "prete" && !etablissement) return <Navigate to="/service" replace />;
  return (
    <div className="fd-app st-plein">
      {etat.phase === "chargement" ? <main className="fd-sheet st-plein-feuille"><Squelette lignes={4} nom="Chargement" /></main> : <Outlet />}
    </div>
  );
}

export function Squelette({ lignes, nom }: { lignes: number; nom: string }) {
  return (
    <div role="status" aria-label={nom}>
      {Array.from({ length: lignes }, (_, n) => (
        <div className="fd-row" key={n} aria-hidden="true">
          <span className="fd-skeleton fd-skeleton--badge" />
          <span className="fd-row-main st-col st-col--fin"><span className="fd-skeleton fd-skeleton--text st-w40" /><span className="fd-skeleton fd-skeleton--text st-w60" /></span>
          <span className="fd-skeleton fd-skeleton--text st-w10" />
        </div>
      ))}
    </div>
  );
}

// ---------- Chargement d'une donnée vivante : si le réseau manque au rechargement, on garde ce qu'on sait et on le dit

export interface Vivant<T> { etat: Charge<T>; recharger: () => Promise<void>; /** Le dernier rechargement a échoué faute de réseau. */ horsLigne: boolean; /** Quand les données affichées ont été lues. */ aJourLe: Date | null }

export function useVivant<T>(charger: () => Promise<T>, dependances: unknown[]): Vivant<T> {
  const [etat, setEtat] = useState<Charge<T>>({ phase: "chargement" });
  const [horsLigne, setHorsLigne] = useState(false);
  const [aJourLe, setAJourLe] = useState<Date | null>(null);
  const tour = useRef(0), fn = useRef(charger), aDesDonnees = useRef(false);
  fn.current = charger;
  const recharger = useCallback(async () => {
    const moi = ++tour.current;
    try {
      const donnees = await fn.current();
      if (moi !== tour.current) return;
      aDesDonnees.current = true;
      setEtat({ phase: "pret", donnees }); setHorsLigne(false); setAJourLe(new Date());
    } catch (e) {
      if (moi !== tour.current) return;
      if (aDesDonnees.current && reseauAbsent(e)) { setHorsLigne(true); return; }
      aDesDonnees.current = false;
      setEtat({ phase: "erreur", erreur: e instanceof ErreurApi ? e : new ErreurApi(0, "erreur", "Une erreur est survenue. Réessayez dans un instant.") });
    }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { aDesDonnees.current = false; setEtat({ phase: "chargement" }); setHorsLigne(false); void recharger(); }, dependances);
  // sans réseau, on réessaie seul : au retour du réseau, et toutes les quelques secondes
  useEffect(() => {
    if (!horsLigne) return;
    const retour = () => void recharger();
    addEventListener("online", retour);
    const minuteur = setInterval(retour, 8000);
    return () => { removeEventListener("online", retour); clearInterval(minuteur); };
  }, [horsLigne, recharger]);
  return { etat, recharger, horsLigne, aJourLe };
}

/** Recharge au plus une fois par instant, même si dix messages arrivent d'un coup. */
export function useBientot(fn: () => void, delai = 150): () => void {
  const ref = useRef(fn), minuteur = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  ref.current = fn;
  useEffect(() => () => clearTimeout(minuteur.current), []);
  return useCallback(() => { clearTimeout(minuteur.current); minuteur.current = setTimeout(() => ref.current(), delai); }, [delai]);
}

// ---------- États de page

const APPS: Record<string, { nom: string; active: string; phrase: string }> = {
  "service": { nom: "Le Service", active: "Le Service est activé.", phrase: "Le Service montre les tables à traiter, celles en cours et les alertes du moment." },
  "plan-de-salle": { nom: "Le Plan de salle", active: "Le Plan de salle est activé.", phrase: "Le Plan de salle montre vos tables et leur état, et sert à ouvrir une table." },
  "prise-de-commande": { nom: "La Prise de commande", active: "La Prise de commande est activée.", phrase: "La Prise de commande sert à choisir les plats d’une table et à les envoyer en cuisine." },
  "ecran-cuisine": { nom: "L’Écran cuisine", active: "L’Écran cuisine est activé.", phrase: "L’Écran cuisine affiche les bons à préparer, à la place du papier." },
  "addition": { nom: "L’Addition", active: "L’Addition est activée.", phrase: "L’Addition sert à diviser, accorder une remise et marquer une table payée." },
};

/** Le chargement a échoué. Si l'app n'est pas activée dans l'établissement, on propose de l'activer, comme le fait la Carte. */
export function EchecSalle({ erreur, recharger }: { erreur: ErreurApi; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const cle = erreur.code === "app-coupee" && typeof erreur.detail?.app === "string" ? erreur.detail.app : null;
  const app = cle ? APPS[cle] : undefined;

  if (cle) {
    const nom = app?.nom ?? "Cette app";
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try {
        await api("POST", `${base}/apps/${cle}`, { avecCeQuIlFaut: true });
        await recharger();
        dire(app?.active ?? "L’app est activée.");
      } catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={Power} pastel={2} titre={`${nom} n’est pas encore dans cet établissement`}
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={activer}>Activer {nom.charAt(0).toLowerCase() + nom.slice(1)}</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        {app?.phrase ?? erreur.message} Activez-la pour commencer : ce dont elle a besoin sera activé avec elle.
      </Vide>
    );
  }
  return (
    <Vide icone={CloudOff} pastel={6} titre="La page ne s’est pas chargée"
      actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={async () => { setOccupe(true); await recharger(); setOccupe(false); }}>Réessayer</Bouton>}>
      {erreur.message}
    </Vide>
  );
}

/** Le temps réel est coupé : un mot discret, avec son icône. Rien quand tout va bien. */
export function TempsReel({ coupe, teinte }: { coupe: boolean; teinte?: boolean }) {
  if (!coupe) return null;
  return <span className={`fd-tag${teinte ? " st-tag-teinte" : " fd-tag--warning"}`} role="status"><Ic i={WifiOff} />Temps réel coupé, reconnexion en cours</span>;
}

/** Le bandeau « hors connexion » des maquettes 8. */
export function HorsConnexion({ children }: { children: ReactNode }) {
  return <div className="fd-banner fd-banner--warning st-bandeau" role="status"><Ic i={WifiOff} /><div className="fd-banner-main"><b>Vous êtes hors connexion.</b><span>{children}</span></div></div>;
}

// ---------- Compteur de quantité (fd-stepper)

export function Compteur({ valeur, min = 1, max = 99, onChange, moins, plus, occupe }: { valeur: number; min?: number; max?: number; onChange: (v: number) => void; moins: string; plus: string; occupe?: boolean }) {
  return (
    <div className="fd-stepper">
      <button type="button" aria-label={moins} disabled={occupe || valeur <= min} onClick={() => onChange(valeur - 1)}><Ic i={Minus} /></button>
      <output aria-live="polite">{valeur}</output>
      <button type="button" aria-label={plus} disabled={occupe || valeur >= max} onClick={() => onChange(valeur + 1)}><Ic i={Plus} /></button>
    </div>
  );
}

// ---------- Fenêtres communes

/** Ouvrir une table libre : il suffit du nombre de couverts. */
export function OuvrirTable({ table, onFermer, onOuverte }: { table: TableVue; onFermer: () => void; onOuverte: (commandeId: string) => void }) {
  const { base } = useEtablissement();
  const [nombre, setNombre] = useState(Math.min(2, table.places));
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const ouvrir = async () => {
    setOccupe(true); setRefus(null);
    try { onOuverte((await api<{ commandeId: string }>("POST", `${base}/plan/tables/${table.id}/ouvrir`, { couverts: nombre })).commandeId); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Ouvrir la ${nomTable(table.nom).toLowerCase()}`} onFermer={onFermer} onValider={ouvrir}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><Bouton type="submit" occupe={occupe}>Ouvrir la table</Bouton></>}>
      <div className="fd-setting"><span><b className="st-fort">Combien de couverts ?</b><br /><span className="fd-caption">{table.places} places à cette table</span></span>
        <Compteur valeur={nombre} max={40} onChange={setNombre} moins="Un couvert de moins" plus="Un couvert de plus" /></div>
      {refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}
    </Fenetre>
  );
}

/** Déplacer un groupe vers une table libre : la commande, les envois et les paiements suivent. */
export function ChangerTable({ commandeId, de, onFermer, onChangee }: { commandeId: string; de: string | null; onFermer: () => void; onChangee: (table: TableVue) => void }) {
  const { base } = useEtablissement();
  const [libres, setLibres] = useState<TableVue[] | null>(null);
  const [choix, setChoix] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  useEffect(() => {
    api<PlanVue>("GET", `${base}/plan`).then((p) => setLibres(p.tables.filter((t) => t.etat === "libre")), (e) => { setLibres([]); setRefus(messageDe(e)); });
  }, [base]);
  const changer = async () => {
    const table = libres?.find((t) => t.id === choix);
    if (!table) { setRefus("Choisissez la table d’arrivée."); return; }
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/commandes/${commandeId}/changer-de-table`, { tableId: table.id }); onChangee(table); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Changer de table" onFermer={onFermer} onValider={changer}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><Bouton type="submit" occupe={occupe} disabled={!libres?.length}>Déplacer la commande</Bouton></>}>
      <p>{de ? `La commande de la ${nomTable(de).toLowerCase()} part vers une table libre. ` : ""}Rien n’est perdu : les plats envoyés et les paiements suivent.</p>
      {libres === null ? <span className="fd-skeleton st-h-ligne" role="status" aria-label="Chargement des tables libres" />
        : libres.length === 0 ? (!refus && <p>Aucune table n’est libre pour le moment.</p>)
        : <div className="fd-pills" role="group" aria-label="Table d’arrivée">{libres.map((t) => (
            <button type="button" className="fd-pill st-cible" key={t.id} aria-pressed={choix === t.id} onClick={() => setChoix(t.id)}>{nomTable(t.nom)}, {t.places} places</button>
          ))}</div>}
      {refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}
    </Fenetre>
  );
}

// ---------- Menu « Plus d'actions » derrière un bouton rond (fd-menu). Échap ou un clic ailleurs le referme.

export function MenuRond({ nom, children }: { nom: string; children: (fermer: () => void) => ReactNode }) {
  const [ouvert, setOuvert] = useState(false);
  const ancre = useRef<HTMLSpanElement>(null), bouton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!ouvert) return;
    ancre.current?.querySelector<HTMLElement>("[role=menuitem]:not(:disabled)")?.focus();
    const dehors = (e: MouseEvent) => { if (!ancre.current?.contains(e.target as Node)) setOuvert(false); };
    const touche = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOuvert(false); bouton.current?.focus(); }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [...(ancre.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not(:disabled)") ?? [])];
        items[(items.indexOf(document.activeElement as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", touche);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", touche); };
  }, [ouvert]);
  return (
    <span className="fd-menu-anchor st-fin" ref={ancre}>
      <button type="button" ref={bouton} className="fd-round" aria-label={nom} aria-haspopup="menu" aria-expanded={ouvert} onClick={() => setOuvert((o) => !o)}><Ic i={Ellipsis} /></button>
      {ouvert && <div className="fd-menu" role="menu" aria-label={nom}>{children(() => setOuvert(false))}</div>}
    </span>
  );
}

/** Faux quand le navigateur sait qu'il n'a plus de réseau. */
export function useEnLigne(): boolean {
  return useSyncExternalStore((fn) => { addEventListener("online", fn); addEventListener("offline", fn); return () => { removeEventListener("online", fn); removeEventListener("offline", fn); }; }, () => navigator.onLine !== false);
}
