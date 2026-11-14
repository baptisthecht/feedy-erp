/** Ce que les onglets des réglages partagent : le cadre (titre et onglets), le chargement, deux petites fenêtres. */
import { TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useNavigate } from "react-router";
import { messageDe } from "../../api";
import { Bouton, Champ, Fenetre, Ic } from "../../outils";
import { Tete } from "../Tete";

/** Les onglets, dans l'ordre de la maquette. Le dernier garde ce que faisait le premier écran de réglages : apps et session. */
export const ONGLETS: [string, string][] = [["etablissement", "Établissement"], ["equipe", "Équipe et droits"], ["materiel", "Matériel"], ["pays", "Pays"], ["compte", "Apps et session"]];

/** Les douze teintes du système, dans l'ordre de tokens.css. */
export const TEINTES: [string, string][] = [["givre", "Givre"], ["rose", "Rose"], ["sauge", "Sauge"], ["lilas", "Lilas"], ["beurre", "Beurre"], ["peche", "Pêche"], ["lagon", "Lagon"], ["sable", "Sable"], ["olive", "Olive"], ["ambre", "Ambre"], ["brique", "Brique"], ["sapin", "Sapin"]];

/** Les postes de la cuisine. La clé est ce que l'API garde. */
export const POSTES: [string, string][] = [["chaud", "Chaud"], ["froid", "Froid"], ["bar", "Bar"], ["patisserie", "Pâtisserie"]];

/** Un écran de réglages : le titre, les onglets pour passer d'un réglage à l'autre, puis le contenu. */
export function Cadre({ onglet, titre, actions, children }: { onglet: string; titre: string; actions?: ReactNode; children: ReactNode }) {
  const aller = useNavigate();
  return (
    <>
      <Tete titre={titre} sous="Réglages">{actions}</Tete>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Réglages">
        {ONGLETS.map(([cle, nom]) => (
          <button type="button" className="fd-tabs-item" role="tab" key={cle} aria-selected={cle === onglet} onClick={() => aller(`/reglages/${cle}`)}>{nom}</button>
        ))}
      </div>
      {children}
    </>
  );
}

/** Des lignes grises pendant le chargement d'un onglet. */
export function Squelette({ quoi, lignes = 4 }: { quoi: string; lignes?: number }) {
  return (
    <div className="st-bloc" role="status" aria-label={`Chargement ${quoi}`}>
      {Array.from({ length: lignes }, (_, n) => (
        <div className="fd-row" key={n} aria-hidden="true">
          <span className="fd-skeleton fd-skeleton--badge" />
          <span className="fd-row-main st-col" style={{ gap: "0.5em" }}><span className="fd-skeleton fd-skeleton--text" style={{ width: "34%" }} /><span className="fd-skeleton fd-skeleton--text" style={{ width: "58%" }} /></span>
        </div>
      ))}
    </div>
  );
}

/** Une fenêtre qui demande un nom (créer ou renommer). Le refus de l'API s'affiche sous le champ. */
export function FenetreNom({ titre, libelle, exemple, bouton, depart = "", faire, onFermer }: { titre: string; libelle: string; exemple?: string; bouton: string; depart?: string; faire: (nom: string) => Promise<void>; onFermer: () => void }) {
  const [nom, setNom] = useState(depart);
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!nom.trim()) { setErreur("Indiquez un nom."); return; }
    setOccupe(true);
    try { await faire(nom.trim()); onFermer(); } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={titre} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{bouton}</Bouton></>}>
      <Champ id="fenetre-nom" libelle={libelle} valeur={nom} onChange={(v) => { setNom(v); setErreur(undefined); }} erreur={erreur} placeholder={exemple} autoComplete="off" autoFocus />
    </Fenetre>
  );
}

/** Une fenêtre qui fait confirmer un geste sur lequel on ne revient pas. Le bouton dit ce qu'il fait. */
export function Confirmer({ titre, children, bouton, faire, onFermer }: { titre: string; children: ReactNode; bouton: string; faire: () => Promise<void>; onFermer: () => void }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setErreur(null);
    try { await faire(); onFermer(); } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={titre} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{bouton}</Bouton></>}>
      <p>{children}</p>
      {erreur && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreur}</span>}
    </Fenetre>
  );
}

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const heure = (d: Date) => `${d.getHours()} h ${String(d.getMinutes()).padStart(2, "0")}`;
/** « Aujourd’hui, 11 h 42 », « Hier, 22 h 10 », « Le 2 novembre ». */
export function ecrireMoment(iso: string): string {
  const d = new Date(iso), jour = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const m = new Date(), auj = new Date(m.getFullYear(), m.getMonth(), m.getDate()).getTime();
  if (jour === auj) return `Aujourd’hui, ${heure(d)}`;
  if (jour === auj - 86_400_000) return `Hier, ${heure(d)}`;
  return `Le ${d.getDate() === 1 ? "1er" : d.getDate()} ${MOIS[d.getMonth()]}${d.getFullYear() === m.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}
