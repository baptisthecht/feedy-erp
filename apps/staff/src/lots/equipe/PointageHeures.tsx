/** Ce que les écrans du Pointage partagent : la ligne d'un pointage, et la fenêtre où l'on saisit des heures (correction, oubli, demande). */
import { Check, Coffee, Hourglass, LogIn, LogOut, type LucideIcon, Play, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Champ, Ic } from "../../outils";
import { ajouterJours, aujourdhui, Choix, ecrireDuree, ecrireHeure, ecrireJour, FenetreAgir, heureChamp, heureDe, instantDe, jourDe, Zone } from "./commun";
import type { ActionPointage, Correction, PointageVu } from "./types";

export const ACTIONS: Record<ActionPointage, { nom: string; icone: LucideIcon }> = {
  arrivee: { nom: "Arrivée", icone: LogIn }, pause: { nom: "Pause", icone: Coffee }, reprise: { nom: "Reprise", icone: Play }, depart: { nom: "Départ", icone: LogOut },
};

const ETATS_DEMANDE: Record<Correction["statut"], { mot: string; classe: string; icone: LucideIcon }> = {
  demandee: { mot: "En attente", classe: "fd-tag--warning", icone: Hourglass }, acceptee: { mot: "Acceptée", classe: "fd-tag--positive", icone: Check }, refusee: { mot: "Refusée", classe: "fd-tag--alert", icone: X },
};
/** L'état d'une demande de correction : un mot et une icône. */
export function EtatDemande({ statut }: { statut: Correction["statut"] }) {
  const e = ETATS_DEMANDE[statut];
  return <span className={`fd-tag ${e.classe}`}><Ic i={e.icone} />{e.mot}</span>;
}
/** « lundi 16 novembre, de 11 h 58 à 15 h 02 ». */
export const heuresDemandees = (c: Correction): string => `${ecrireJour(jourDe(new Date(c.arrivee)))}, de ${heureDe(c.arrivee)} à ${heureDe(c.depart)}${c.pauseMinutes !== null ? `, pause de ${ecrireDuree(c.pauseMinutes)}` : ""}`;

const SOURCES: Record<string, string> = { tablette: "sur la tablette", telephone: "sur son téléphone", responsable: "par un responsable", correction: "ajouté par correction" };
export const sourceEcrite = (source: string): string => SOURCES[source] ?? source;

/** « 11 h 58 à 15 h 02 », ou « Depuis 11 h 58 » tant que le départ n'est pas pointé. */
export const plage = (p: Pick<PointageVu, "de" | "a">): string => p.a ? `${ecrireHeure(p.de)} à ${ecrireHeure(p.a)}` : `Depuis ${ecrireHeure(p.de)}`;
/** Le détail d'un pointage : sa pause, d'où il vient, et ce qui était prévu. */
export function detailPointage(p: PointageVu): string {
  const morceaux = [p.minutesPause > 0 ? `pause de ${ecrireDuree(p.minutesPause)}` : "sans pause", `pointé ${sourceEcrite(p.source)}`];
  if (p.minutesPrevues !== null) morceaux.push(`${ecrireDuree(p.minutesPrevues)} prévues`);
  if (p.retard > 0) morceaux.push(`${ecrireDuree(p.retard)} de retard`);
  return morceaux.join(", ");
}

export interface HeuresSaisies { ficheId: string; arrivee: string; depart: string | null; pauseMinutes: number | null; motif: string }

/**
 * La fenêtre où l'on saisit des heures : le jour, l'arrivée, le départ, la pause et, toujours, la raison.
 * Un départ plus tôt que l'arrivée est compris comme le lendemain (un service qui finit après minuit).
 */
export function FenetreHeures({ titre, bouton, pointage, personnes, departOblige, aideMotif, children, envoyer, onFermer }: {
  titre: string; bouton: string; pointage?: PointageVu; personnes?: [string, string][]; departOblige?: boolean; aideMotif: string; children?: ReactNode;
  envoyer: (h: HeuresSaisies) => Promise<void>; onFermer: () => void;
}) {
  const [ficheId, setFicheId] = useState(pointage?.ficheId ?? personnes?.[0]?.[0] ?? "");
  const [jour, setJour] = useState(pointage?.jour ?? aujourdhui());
  const [de, setDe] = useState(pointage ? heureChamp(pointage.arrivee) : "");
  const [a, setA] = useState(pointage?.depart ? heureChamp(pointage.depart) : "");
  const [pause, setPause] = useState("");
  const [motif, setMotif] = useState("");
  const [erreurs, setErreurs] = useState<{ jour?: string; de?: string; a?: string; pause?: string; motif?: string }>({});

  const faire = async () => {
    const e: typeof erreurs = {};
    if (!jour) e.jour = "Indiquez le jour.";
    if (!de) e.de = "Indiquez l’heure d’arrivée.";
    if (departOblige && !a) e.a = "Indiquez l’heure de départ.";
    if (pause.trim() && !/^\d{1,3}$/.test(pause.trim())) e.pause = "Écrivez la pause en minutes, par exemple 30.";
    if (!motif.trim()) e.motif = "Dites pourquoi : la raison est gardée avec la modification.";
    setErreurs(e);
    if (Object.keys(e).length) return false;
    await envoyer({ ficheId, arrivee: instantDe(jour, de), depart: a ? instantDe(a <= de ? ajouterJours(jour, 1) : jour, a) : null, pauseMinutes: pause.trim() ? Number(pause.trim()) : null, motif: motif.trim() });
  };

  return (
    <FenetreAgir titre={titre} bouton={bouton} faire={faire} onFermer={onFermer}>
      {children}
      {personnes && !pointage && <Choix id="h-qui" libelle="Personne" valeur={ficheId} onChange={setFicheId} options={personnes} />}
      <Champ id="h-jour" libelle="Jour" type="date" valeur={jour} onChange={setJour} erreur={erreurs.jour} max={aujourdhui()} />
      <div className="eq-duo">
        <Champ id="h-de" libelle="Arrivée" type="time" valeur={de} onChange={setDe} erreur={erreurs.de} />
        <Champ id="h-a" libelle="Départ" type="time" valeur={a} onChange={setA} erreur={erreurs.a} aide={departOblige ? undefined : "Laissez vide si la personne est encore là."} />
      </div>
      <Champ id="h-pause" libelle="Pause, en minutes" inputMode="numeric" valeur={pause} onChange={setPause} erreur={erreurs.pause}
        aide={pointage ? `Laissez vide pour garder la pause actuelle (${ecrireDuree(pointage.minutesPause)}).` : "Laissez vide s’il n’y a pas eu de pause."} />
      <Zone id="h-motif" libelle="Raison" valeur={motif} onChange={setMotif} erreur={erreurs.motif} aide={aideMotif} rows={2} />
    </FenetreAgir>
  );
}
