"use client";
/** Choisir le nombre de personnes, le jour et l'heure d'une réservation. Sert à réserver, et à modifier sa réservation. */
import { CalendarDays, Info } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { appelApi, messageDe } from "@/lib/client";
import { compter, heureFr, jourCourt, jourFr, majuscule, NB, numeroDuJour, plusJours } from "@/lib/texte";
import { type CreneauVu, type CreneauxVus, Refus } from "@/lib/types";
import { Compteur } from "./communs";

export interface Creneaux { etat: "attente" | "pret" | "refus" | "coupe"; donnees: CreneauxVus | null; message: string | null; relire: () => void }

/** Les créneaux d'un jour pour un nombre de personnes, relus à chaque changement. */
export function useCreneaux(api: string, date: string, couverts: number): Creneaux {
  const [c, setC] = useState<Omit<Creneaux, "relire">>({ etat: "attente", donnees: null, message: null });
  const tour = useRef(0);
  const relire = useCallback(() => {
    const n = ++tour.current;
    setC((x) => ({ ...x, etat: "attente" }));
    appelApi<CreneauxVus>("GET", `${api}/creneaux?date=${date}&couverts=${couverts}`).then(
      (d) => { if (n === tour.current) setC({ etat: "pret", donnees: d, message: d.message }); },
      (e) => { if (n === tour.current) setC({ etat: e instanceof Refus && e.code !== "connexion" ? "refus" : "coupe", donnees: null, message: messageDe(e) }); },
    );
  }, [api, date, couverts]);
  useEffect(relire, [relire]);
  return { ...c, relire };
}
/** Les heures encore libres les plus proches d'une heure complète, la plus proche d'abord. */
export function heuresProches(creneaux: CreneauVu[], heure: string, combien = 3): string[] {
  const m = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  return creneaux.filter((c) => c.libre && c.heure !== heure).sort((a, b) => Math.abs(m(a.heure) - m(heure)) - Math.abs(m(b.heure) - m(heure)) || a.heure.localeCompare(b.heure)).slice(0, combien).map((c) => c.heure);
}

const JOURS_EN_PILULES = 14;

export function ChoixCreneau({ aujourdhui, groupeMax, horizonJours, telephone, sansHoraires, couverts, date, heure, creneaux, surCouverts, surDate, surHeure }: {
  aujourdhui: string; groupeMax: number; horizonJours: number; telephone: string | null; sansHoraires: boolean;
  couverts: number; date: string; heure: string | null; creneaux: Creneaux;
  surCouverts: (n: number) => void; surDate: (d: string) => void; surHeure: (c: CreneauVu) => void;
}) {
  const jours = Array.from({ length: Math.min(JOURS_EN_PILULES, horizonJours + 1) }, (_, i) => plusJours(aujourdhui, i));
  const [autre, setAutre] = useState(!jours.includes(date));
  const liste = creneaux.donnees?.creneaux ?? [];
  const appeler = telephone ? `appelez le restaurant au ${telephone}` : "appelez le restaurant";
  return (
    <>
      <div className="fd-setting pc-reglage">
        <span className="fd-label" id="pc-couverts">Nombre de personnes</span>
        <Compteur valeur={couverts} max={groupeMax} changer={surCouverts} nom="Nombre de personnes" un="Une personne de moins" plus="Une personne de plus" />
      </div>
      {couverts >= groupeMax && <p className="fd-caption pc-m0">En ligne, on réserve pour {compter(groupeMax, "personne")} au plus. Pour un groupe plus grand, {appeler}.</p>}

      <div className="pc-bloc">
        <div className="fd-section-header"><h2>Quel jour{NB}?</h2><span className="fd-caption">{majuscule(jourFr(date))}</span></div>
        <div className="pc-defile pc-jours" role="group" aria-label="Jour de la réservation">
          {jours.map((j, i) => (
            <button className="fd-pill pc-jour" type="button" key={j} aria-pressed={j === date && !autre} aria-label={i === 0 ? `Aujourd’hui, ${jourFr(j)}` : i === 1 ? `Demain, ${jourFr(j)}` : majuscule(jourFr(j))} onClick={() => { setAutre(false); surDate(j); }}>
              <span aria-hidden="true">{i === 0 ? "auj." : jourCourt(j)}</span><b aria-hidden="true">{numeroDuJour(j)}</b>
            </button>
          ))}
          {horizonJours + 1 > jours.length && <button className="fd-pill pc-jour" type="button" aria-pressed={autre} aria-expanded={autre} onClick={() => setAutre(true)}><CalendarDays className="fd-icon" aria-hidden="true" /><span>Autre date</span></button>}
        </div>
        {autre && (
          <div className="fd-field">
            <label htmlFor="pc-date">Choisir une autre date</label>
            <input className="fd-input" id="pc-date" type="date" min={aujourdhui} max={plusJours(aujourdhui, horizonJours)} value={date} onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) surDate(e.target.value); }} />
            <small>Les réservations ouvrent {compter(horizonJours, "jour")} à l’avance.</small>
          </div>
        )}
      </div>

      <div className="pc-bloc" aria-busy={creneaux.etat === "attente"}>
        <div className="fd-section-header"><h2>À quelle heure{NB}?</h2>{liste.length > 0 && <span className="fd-caption">{compter(liste.filter((c) => c.libre).length, "heure libre", "heures libres")}</span>}</div>
        {creneaux.etat === "attente" && !liste.length ? (
          <div className="pc-heures" aria-label="Chargement des heures">{Array.from({ length: 8 }, (_, i) => <span className="fd-skeleton pc-sq-heure" key={i} />)}</div>
        ) : creneaux.etat === "coupe" ? (
          <div className="fd-banner fd-banner--warning" role="alert"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Les heures ne s’affichent pas.</b><span>{creneaux.message}</span>
            <div className="pc-banner-action"><button className="fd-btn fd-btn--small" type="button" onClick={creneaux.relire}>Réessayer</button></div></div></div>
        ) : !liste.length ? (
          <div className="fd-banner" role="status"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main">
            <b>Aucune heure à réserver ce jour-là.</b>
            {/* sans horaires saisis, le message de l'API s'adresse au restaurateur : on dit au client quoi faire */}
            <span>{sansHoraires && creneaux.etat !== "refus" ? `Ce restaurant n’a pas encore ouvert la réservation en ligne. Pour réserver, ${appeler}.` : creneaux.message}</span></div></div>
        ) : (
          <div className="pc-heures" role="group" aria-label={`Heures du ${jourFr(date)}`}>
            {liste.map((c) => (
              <button className={`fd-pill pc-heure${c.libre ? "" : " is-full"}`} type="button" key={c.heure} aria-pressed={c.heure === heure} onClick={() => surHeure(c)}>
                <b>{heureFr(c.heure)}</b>{!c.libre && <small>Complet</small>}
              </button>
            ))}
          </div>
        )}
        {liste.length > 0 && liste.every((c) => !c.libre) && <p className="fd-caption pc-m0">Tout est complet ce jour-là. Touchez une heure pour vous inscrire sur la liste d’attente, ou choisissez un autre jour.</p>}
      </div>
    </>
  );
}
