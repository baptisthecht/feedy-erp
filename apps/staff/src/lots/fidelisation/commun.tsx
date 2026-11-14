/** Ce que les écrans de ce lot partagent : les mots, les dates, les états de page. */
import { CloudOff, Lock, Power, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { api, type ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useDire } from "../../outils";
import { useEtablissement } from "../../session";

export const NBSP = " ";
export const pluriel = (n: number, un: string, plusieurs: string) => `${n.toLocaleString("fr-FR")}${NBSP}${n > 1 ? plusieurs : un}`;
export const majuscule = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const pourcent = (milliemes: number) => `${(milliemes / 10).toLocaleString("fr-FR")}${NBSP}%`;
/** « 22,00 » pour un champ de saisie : sans le signe de la monnaie. */
export const enSaisie = (centimes: number) => (centimes / 100).toFixed(2).replace(".", ",");
/** Un nombre entier saisi, ou null s'il est vide ou illisible. */
export const entierDe = (v: string): number | null => (/^\d+$/.test(v.trim()) ? Number(v.trim()) : null);

// ---------- Les dates

export const fuseauDe = (etablissement: object) => (typeof (etablissement as { fuseau?: unknown }).fuseau === "string" ? (etablissement as { fuseau: string }).fuseau : undefined);
export function ecrireInstant(iso: string, fuseau: string | undefined): string {
  try { return new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)); }
  catch { return new Date(iso).toLocaleString("fr-FR"); }
}
export function ecrireHeure(iso: string, fuseau: string | undefined): string {
  try { return new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, hour: "2-digit", minute: "2-digit" }).format(new Date(iso)); }
  catch { return new Date(iso).toLocaleTimeString("fr-FR"); }
}
export function ecrireJourDe(iso: string, fuseau: string | undefined): string {
  try { return new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)); }
  catch { return new Date(iso).toLocaleDateString("fr-FR"); }
}
/** « 2026-12-05 » devient « samedi 5 décembre 2026 ». */
export function ecrireDate(date: string): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${date}T12:00:00Z`));
}
/** Pour un champ « datetime-local » : l'heure de cet appareil, au format « 2026-12-05T20:00 ». */
export function versChamp(iso: string): string {
  const d = new Date(iso), deux = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}T${deux(d.getHours())}:${deux(d.getMinutes())}`;
}
/** Un champ « datetime-local » devient un instant (texte ISO), ou null s'il est vide ou illisible. */
export function depuisChamp(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
export const dansJours = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
/** Le jour d'aujourd'hui, « 2026-11-14 », pour le minimum d'un champ date. */
export const aujourdhui = () => versChamp(new Date().toISOString()).slice(0, 10);

// ---------- Les états d'une page : sans droit, app pas activée, panne

const APPS: Record<string, { nom: string; titre: string; fait: string; texte: string }> = {
  fidelite: { nom: "la Fidélité", titre: "La Fidélité n’est pas encore activée", fait: "La Fidélité est activée.", texte: "La Fidélité récompense vos habitués avec des points ou des tampons, et vend des cartes cadeaux. Activez-la pour commencer." },
  campagnes: { nom: "les Campagnes", titre: "Les Campagnes ne sont pas encore activées", fait: "Les Campagnes sont activées.", texte: "Les Campagnes vous laissent écrire par e-mail ou SMS aux clients qui ont donné leur accord. Activez-les pour commencer." },
  soirees: { nom: "les Soirées", titre: "Les Soirées ne sont pas encore activées", fait: "Les Soirées sont activées.", texte: "Les Soirées vendent des places à l’avance pour un repas à thème. Activez-les pour commencer." },
  evenements: { nom: "les Événements", titre: "Les Événements ne sont pas encore activés", fait: "Les Événements sont activés.", texte: "Les Événements suivent les demandes de groupes, de privatisations et de traiteur, du devis jusqu’au jour J. Activez-les pour commencer." },
  clients: { nom: "les Clients", titre: "Les Clients ne sont pas encore activés", fait: "Les Clients sont activés.", texte: "Cette app s’appuie sur le fichier clients, où se trouvent les coordonnées et les accords de chaque client. Activez-le pour continuer." },
  addition: { nom: "l’Addition", titre: "L’Addition n’est pas encore activée", fait: "L’Addition est activée.", texte: "La Fidélité se branche sur l’Addition : un client est rattaché à son addition, qui lui rapporte des points. Activez-la pour continuer." },
  reservations: { nom: "les Réservations", titre: "Les Réservations ne sont pas encore activées", fait: "Les Réservations sont activées.", texte: "Les Événements s’appuient sur les Réservations pour garder la date d’un événement. Activez-les pour continuer." },
};

/** Le chargement a échoué. Sans le droit, on le dit ; si l'app n'est pas activée, on propose de l'activer ; sinon, de réessayer. */
export function Echec({ erreur, recharger, quoi }: { erreur: ErreurApi; recharger: () => Promise<void>; quoi: string }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);

  if (erreur.statut === 403) return (
    <Vide icone={Lock} pastel={8} titre={`Votre rôle ne permet pas de voir ${quoi}`}>
      Si vous en avez besoin, demandez au gérant de vous donner ce droit : il se règle dans Réglages, puis Équipe et droits.
    </Vide>
  );
  const cle = typeof erreur.detail?.app === "string" ? erreur.detail.app : "";
  const app = APPS[cle];
  if (erreur.code === "app-coupee" && app) {
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try { await api("POST", `${base}/apps/${cle}`, { avecCeQuIlFaut: true }); await recharger(); dire(app.fait); }
      catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={Power} pastel={2} titre={app.titre}
        actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => void activer()}>Activer {app.nom}</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        {app.texte}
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

/** Des lignes grises pendant le chargement. */
export function Attente({ quoi, lignes = 4 }: { quoi: string; lignes?: number }) {
  return (
    <div className="st-bloc" role="status" aria-label={`Chargement ${quoi}`}>
      {Array.from({ length: lignes }, (_, n) => (
        <div className="fd-row" key={n} aria-hidden="true">
          <span className="fd-row-main st-col fi-attente"><span className="fd-skeleton fd-skeleton--text fi-w40" /><span className="fd-skeleton fd-skeleton--text fi-w60" /></span>
          <span className="fd-skeleton fd-skeleton--text fi-w10" />
        </div>
      ))}
    </div>
  );
}

/** Un refus montré sous un champ ou une fenêtre. */
export function Refus({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{children}</span>;
}

/** Le texte d'une zone de saisie de plusieurs lignes, avec son libellé. */
export function Zone({ id, libelle, valeur, onChange, aide, erreur, classe = "", ...reste }: {
  id: string; libelle: string; valeur: string; onChange: (v: string) => void; aide?: string; erreur?: string; classe?: string;
} & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "value" | "onChange" | "className">) {
  return (
    <div className={`fd-field ${classe}`.trim()}>
      <label htmlFor={id}>{libelle}</label>
      <textarea className="fd-input fi-grand" id={id} value={valeur} onChange={(e) => onChange(e.target.value)} aria-invalid={erreur ? true : undefined} aria-describedby={[erreur && `${id}-e`, aide && `${id}-a`].filter(Boolean).join(" ") || undefined} {...reste} />
      {erreur && <span className="fd-error" id={`${id}-e`}><Ic i={TriangleAlert} />{erreur}</span>}
      {aide && <small id={`${id}-a`}>{aide}</small>}
    </div>
  );
}

/** Un chiffre avec son nom. */
export function Chiffre({ nom, valeur, aide }: { nom: string; valeur: ReactNode; aide?: ReactNode }) {
  return <div className="fd-kpi fi-chiffre"><span>{nom}</span><b>{valeur}</b>{aide && <small>{aide}</small>}</div>;
}
