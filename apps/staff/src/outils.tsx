/** Petites briques communes : icône, fenêtre, messages, chargement d'une donnée, largeur d'écran. */
import type { LucideIcon } from "lucide-react";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { createContext, type FormEvent, type ReactNode, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ErreurApi } from "./api";

/** Une icône Lucide aux mesures du système (classe fd-icon). Toujours décorative : le mot est à côté. */
export function Ic({ i: Icone }: { i: LucideIcon }) {
  return <Icone className="fd-icon" aria-hidden="true" focusable="false" />;
}

/** Vrai quand la fenêtre répond à la requête (« (min-width: 1024px) »). */
export function useMedia(requete: string): boolean {
  const abonner = useCallback((fn: () => void) => { const m = matchMedia(requete); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); }, [requete]);
  return useSyncExternalStore(abonner, () => matchMedia(requete).matches);
}
/** Écran large : menu à gauche et densité « dense ». En dessous : densité « confort », pour le doigt. */
export const LARGE = "(min-width: 1024px)";
export const useLarge = () => useMedia(LARGE);

// ---------- Chargement d'une donnée

export type Charge<T> = { phase: "chargement" } | { phase: "erreur"; erreur: ErreurApi } | { phase: "pret"; donnees: T };

export function useCharge<T>(charger: () => Promise<T>, dependances: unknown[]): [Charge<T>, () => Promise<void>] {
  const [etat, setEtat] = useState<Charge<T>>({ phase: "chargement" });
  const tour = useRef(0);
  const fn = useRef(charger);
  fn.current = charger;
  const recharger = useCallback(async () => {
    const moi = ++tour.current;
    try {
      const donnees = await fn.current();
      if (moi === tour.current) setEtat({ phase: "pret", donnees });
    } catch (e) {
      if (moi === tour.current) setEtat({ phase: "erreur", erreur: e instanceof ErreurApi ? e : new ErreurApi(0, "erreur", "Une erreur est survenue. Réessayez dans un instant.") });
    }
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setEtat({ phase: "chargement" }); void recharger(); }, dependances);
  return [etat, recharger];
}

// ---------- Messages (fd-toast) : confirment ce qui vient de se passer, puis s'effacent

interface OptionsMessage { action?: { libelle: string; faire: () => void }; /** Vrai pour un refus : l'icône change, le mot dit le reste. */ alerte?: boolean }
interface Message extends OptionsMessage { id: number; texte: string }
const CtxMessages = createContext<(texte: string, options?: OptionsMessage) => void>(() => {});
export const useDire = () => useContext(CtxMessages);

export function FournirMessages({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const suivant = useRef(1);
  const retirer = useCallback((id: number) => setMessages((ms) => ms.filter((m) => m.id !== id)), []);
  const dire = useCallback((texte: string, options: OptionsMessage = {}) => {
    const id = suivant.current++;
    setMessages((ms) => [...ms.slice(-2), { id, texte, ...options }]);
    setTimeout(() => retirer(id), options.action || options.alerte ? 9000 : 5000);
  }, [retirer]);
  return (
    <CtxMessages.Provider value={dire}>
      {children}
      <div className="fd-toasts" role="status" aria-live="polite">
        {messages.map((m) => (
          <span className="fd-toast" key={m.id}>
            <Ic i={m.alerte ? TriangleAlert : CircleCheck} />
            <span>{m.texte}</span>
            {m.action && <button type="button" onClick={() => { m.action!.faire(); retirer(m.id); }}>{m.action.libelle}</button>}
          </span>
        ))}
      </div>
    </CtxMessages.Provider>
  );
}

// ---------- Fenêtre : l'élément natif <dialog>, ouvert avec showModal (clavier, Échap et focus gérés par le navigateur)

export function Fenetre({ titre, children, actions, onFermer, onValider }: { titre: string; children: ReactNode; actions: ReactNode; onFermer: () => void; onValider: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const large = useMedia("(min-width: 600px)");
  useEffect(() => {
    const d = ref.current;
    // Pas de fermeture au démontage : retirer l'élément suffit, et un close() ici déclencherait onFermer à tort.
    if (d && !d.open) d.showModal();
  }, []);
  const envoyer = (e: FormEvent) => { e.preventDefault(); onValider(); };
  return (
    <dialog ref={ref} className={`fd-dialog${large ? "" : " fd-dialog--sheet"}`} aria-labelledby="fenetre-titre" onClose={onFermer} onClick={(e) => { if (e.target === ref.current) onFermer(); }}>
      <form className="fd-dialog-body" onSubmit={envoyer} noValidate>
        <h2 className="fd-dialog-title" id="fenetre-titre">{titre}</h2>
        {children}
        <div className="fd-dialog-actions">{actions}</div>
      </form>
    </dialog>
  );
}

/** Le message d'erreur sous un champ : une icône, une phrase, la couleur d'alerte. */
export function ErreurChamp({ id, children }: { id: string; children: ReactNode }) {
  if (!children) return null;
  return <span className="fd-error" id={id}><Ic i={TriangleAlert} />{children}</span>;
}

/** Un champ de texte avec son libellé, son aide et son erreur. */
export function Champ({ id, libelle, valeur, onChange, erreur, aide, classe = "", ...reste }: {
  id: string; libelle: string; valeur: string; onChange: (v: string) => void; erreur?: string; aide?: string; classe?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "id" | "value" | "onChange" | "className">) {
  const decrit = [erreur && `${id}-e`, aide && `${id}-a`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`fd-field ${classe}`.trim()}>
      <label htmlFor={id}>{libelle}</label>
      <input className="fd-input" id={id} value={valeur} onChange={(e) => onChange(e.target.value)} aria-invalid={erreur ? true : undefined} aria-describedby={decrit} {...reste} />
      <ErreurChamp id={`${id}-e`}>{erreur}</ErreurChamp>
      {aide && <small id={`${id}-a`}>{aide}</small>}
    </div>
  );
}

/** Un bouton qui montre qu'il travaille (roue) et ne se déclenche pas deux fois. */
export function Bouton({ occupe, classe = "", children, ...reste }: { occupe?: boolean; classe?: string; children: ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className">) {
  return (
    <button type="button" className={`fd-btn ${classe}`.trim()} aria-busy={occupe || undefined} {...reste}>
      {occupe && <span className="fd-spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

/** Enlève les accents et la casse, pour chercher « oeuf » et trouver « Œuf ». */
export const simple = (s: string) => s.toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/[̀-ͯ]/g, "");

/** « a », « a et b », « a, b et c ». */
export const enumerer = (noms: string[]) => noms.length <= 1 ? (noms[0] ?? "") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`;
export const minuscule = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
