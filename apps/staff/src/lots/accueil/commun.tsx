/** Ce que les écrans de l'accueil partagent : les états de page, l'adresse publique à copier, quelques champs. */
import { Check, CloudOff, Copy, Lock, Power, TriangleAlert } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { api, type ErreurApi, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, ErreurChamp, Ic, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import type { AdressePublique, Resume } from "./formes";

const APPS: Record<string, { nom: string; titre: string; active: string; phrase: string }> = {
  "clients": { nom: "Le fichier Clients", titre: "Le fichier Clients n’est pas encore activé", active: "Le fichier Clients est activé.", phrase: "Le fichier Clients garde une fiche par client : ses coordonnées, ses allergies, ses visites et ses accords." },
  "reservations": { nom: "Les Réservations", titre: "Les Réservations ne sont pas encore activées", active: "Les Réservations sont activées. Vérifiez vos horaires d’ouverture dans leurs réglages.", phrase: "Les Réservations tiennent le carnet du jour et ouvrent une page pour réserver en ligne." },
  "file-d-attente": { nom: "La File d’attente", titre: "La File d’attente n’est pas encore activée", active: "La File d’attente est activée.", phrase: "La File d’attente accueille les clients sans réservation et les prévient quand leur table est prête." },
  "plan-de-salle": { nom: "Le Plan de salle", titre: "Le Plan de salle n’est pas encore activé", active: "Le Plan de salle est activé.", phrase: "Le Plan de salle montre vos tables et leur état." },
};

/** Le chargement a échoué : app pas activée (on propose de l'activer), droit manquant, ou panne. */
export function EchecAccueil({ erreur, recharger }: { erreur: ErreurApi; recharger: () => Promise<void> }) {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const cle = erreur.code === "app-coupee" && typeof erreur.detail?.app === "string" ? erreur.detail.app : null;

  if (cle) {
    const app = APPS[cle], nom = app?.nom ?? "Cette app";
    const activer = async () => {
      setOccupe(true); setRefus(null);
      try {
        await api("POST", `${base}/apps/${cle}`, { avecCeQuIlFaut: true });
        await recharger();
        dire(app?.active ?? "L’app est activée.");
      } catch (e) { setRefus(messageDe(e)); } finally { setOccupe(false); }
    };
    return (
      <Vide icone={Power} pastel={2} titre={app?.titre ?? "Cette app n’est pas encore activée"}
        actions={peut("etablissements.modifier") && <Bouton classe="fd-btn--inline" occupe={occupe} onClick={activer}>Activer {nom.charAt(0).toLowerCase() + nom.slice(1)}</Bouton>}
        apres={refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}>
        {app?.phrase ?? erreur.message} {peut("etablissements.modifier") ? "Activez l’app pour commencer : ce dont elle a besoin sera activé avec elle." : "Demandez au gérant de l’activer."}
      </Vide>
    );
  }
  if (erreur.statut === 403) return (
    <Vide icone={Lock} pastel={8} titre="Votre rôle ne donne pas accès à cette page">Demandez au gérant de vous donner ce droit, dans les réglages de l’équipe.</Vide>
  );
  return (
    <Vide icone={CloudOff} pastel={6} titre="La page ne s’est pas chargée"
      actions={<Bouton classe="fd-btn--inline" occupe={occupe} onClick={async () => { setOccupe(true); await recharger(); setOccupe(false); }}>Réessayer</Bouton>}>
      {erreur.message}
    </Vide>
  );
}

/** Une adresse publique (page de réservation, code de la file) : on la lit, on la copie. */
export function Adresse({ chemin, bouton }: { chemin: string; bouton: string }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, setEtat] = useState<{ url?: string; refus?: string }>({});
  useEffect(() => {
    let vivant = true;
    api<AdressePublique>("GET", `${base}${chemin}`).then((a) => { if (vivant) setEtat({ url: a.url }); }, (e) => { if (vivant) setEtat({ refus: messageDe(e) }); });
    return () => { vivant = false; };
  }, [base, chemin]);
  const copier = async () => {
    if (!etat.url) return;
    try { await navigator.clipboard.writeText(etat.url); dire("L’adresse est copiée."); }
    catch { dire("L’adresse n’a pas pu être copiée. Sélectionnez-la et copiez-la à la main.", { alerte: true }); }
  };
  if (etat.refus) return <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{etat.refus}</span>;
  if (!etat.url) return <span className="fd-skeleton ac-h-champ" role="status" aria-label="Chargement de l’adresse" />;
  return (
    <div className="st-col ac-serre">
      <a className="ac-adresse" href={etat.url} target="_blank" rel="noreferrer">{etat.url}</a>
      <button type="button" className="fd-btn fd-btn--small st-debut" onClick={() => void copier()}><Ic i={Copy} />{bouton}</button>
    </div>
  );
}

/** Un champ de texte sur plusieurs lignes, avec son libellé. */
export function Zone({ id, libelle, valeur, onChange, aide, erreur, ...reste }: { id: string; libelle: string; valeur: string; onChange: (v: string) => void; aide?: string; erreur?: string } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "id" | "value" | "onChange" | "className">) {
  return (
    <div className="fd-field">
      <label htmlFor={id}>{libelle}</label>
      <textarea className="fd-input" id={id} value={valeur} onChange={(e) => onChange(e.target.value)} aria-invalid={erreur ? true : undefined} aria-describedby={[erreur && `${id}-e`, aide && `${id}-a`].filter(Boolean).join(" ") || undefined} {...reste} />
      <ErreurChamp id={`${id}-e`}>{erreur}</ErreurChamp>
      {aide && <small id={`${id}-a`}>{aide}</small>}
    </div>
  );
}

/** Une vraie case à cocher dans son libellé. */
export function Case({ coche, onChange, children, disabled }: { coche: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className={`st-case ac-case${disabled ? " is-off" : ""}`}>
      <input type="checkbox" className="fd-tick st-tick" checked={coche} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

/** Un refus affiché dans une fenêtre ou une page. */
export function Refus({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <span className="fd-error ac-refus" role="alert"><Ic i={TriangleAlert} /><span>{children}</span></span>;
}

/** Ce qu'il faut savoir d'un client d'un coup d'œil : allergie (alerte) et absences répétées (attention), toujours avec un mot et une icône. */
export function Signaux({ client }: { client: Resume | null }) {
  if (!client || (!client.allergies && !client.signale)) return null;
  return (
    <span className="ac-signaux">
      {client.allergies && <span className="fd-tag fd-tag--alert ac-tag-long"><Ic i={TriangleAlert} />Allergie : {client.allergies}</span>}
      {client.signale && <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Signalé : {client.absences} absences</span>}
    </span>
  );
}

/** Le message qui confirme qu'un geste est fait. */
export const Fait = ({ children }: { children: ReactNode }) => <span className="fd-tag fd-tag--positive"><Ic i={Check} />{children}</span>;
