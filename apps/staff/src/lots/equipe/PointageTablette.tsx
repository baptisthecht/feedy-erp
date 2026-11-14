/** Le pointage sur la tablette du restaurant : tout l'écran, sans menu. On saisit son code personnel, puis on dit ce qu'on fait.
    La réponse du serveur s'affiche en grand, puis l'écran revient au pavé pour la personne suivante. */
import { CircleCheck, Coffee, Delete, LogIn, LogOut, type LucideIcon, Play, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router";
import { api, ErreurApi, memoire } from "../../api";
import { Ic, useCharge } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { alaFrancaise, aujourdhui, EchecLot, ecrireJour, majuscule, Squelette } from "./commun";
import type { ActionPointage, ReglagesPointage, ReponsePointage } from "./types";
import "./pointage.css";

const ACTIONS: [ActionPointage, string, LucideIcon, boolean][] = [["arrivee", "Arrivée", LogIn, true], ["pause", "Pause", Coffee, false], ["reprise", "Reprise", Play, false], ["depart", "Départ", LogOut, true]];
const CODE_MIN = 4, CODE_MAX = 6;
/** Combien de temps la réponse reste à l'écran avant le retour au pavé. */
const RETOUR_MS = 7000;

/**
 * Pointe avec un code. Cet appel ne passe pas par api() : un code inconnu répond 401, et api() y verrait une session perdue
 * et déconnecterait la tablette. Ici, un 401 n'est qu'un code à ressaisir.
 */
async function pointerAvecCode(base: string, code: string, action: ActionPointage): Promise<ReponsePointage> {
  const enTetes: Record<string, string> = { "Content-Type": "application/json" };
  const jeton = memoire.jeton(), compte = memoire.compte();
  if (jeton) enTetes.Authorization = `Bearer ${jeton}`;
  if (compte) enTetes["X-Feedy-Compte"] = compte;
  let reponse: Response;
  try { reponse = await fetch(`/api${base}/pointage/code`, { method: "POST", headers: enTetes, body: JSON.stringify({ code, action }) }); }
  catch { throw new ErreurApi(0, "hors-ligne", "Feedy ne répond pas. Vérifiez la connexion à Internet de la tablette, puis réessayez."); }
  if (reponse.ok) return reponse.json() as Promise<ReponsePointage>;
  let refus: { code?: string; message?: string; detail?: Record<string, unknown> } = {};
  try { refus = await reponse.json(); } catch { /* pas du JSON : le serveur est sans doute arrêté */ }
  throw new ErreurApi(reponse.status, refus.code ?? "erreur", refus.message ?? "Feedy ne répond pas pour le moment. Réessayez dans un instant.", refus.detail);
}

export function PointageTablette() {
  const { etat } = useSession();
  const etablissement = etat.phase === "prete" ? etat.etablissements.find((e) => e.id === etat.etablissementId) ?? null : null;
  const teinte = etablissement?.teinteEquipe ?? "brique";
  // Un écran au doigt : toujours en « confort », quelle que soit la largeur.
  useEffect(() => {
    const racine = document.documentElement;
    racine.dataset.tint = teinte;
    racine.dataset.density = "comfort";
  }, [teinte]);

  if (etat.phase === "absente" || etat.phase === "choix" || etat.phase === "erreur") return <Navigate to="/connexion" replace />;
  if (etat.phase === "prete" && !etablissement) return <Navigate to="/service" replace />;
  if (etat.phase === "chargement") return <div className="fd-screen eq-kiosque"><main className="fd-sheet eq-kiosque-feuille"><Squelette quoi="de l’écran de pointage" /></main></div>;
  return <Kiosque />;
}

function Kiosque() {
  const { etablissement, base } = useEtablissement();
  // Lire les réglages suffit à savoir si le Pointage est activé ici.
  const [etat, recharger] = useCharge(() => api<ReglagesPointage>("GET", `${base}/pointage/reglages`), [base]);
  const [code, setCode] = useState("");
  const [occupe, setOccupe] = useState<ActionPointage | null>(null);
  const [reponse, setReponse] = useState<{ ok: boolean; message: string } | null>(null);
  const [maintenant, setMaintenant] = useState(() => new Date());
  useEffect(() => { document.title = "Pointage · Feedy"; }, []);
  useEffect(() => { const t = setInterval(() => setMaintenant(new Date()), 5000); return () => clearInterval(t); }, []);

  const recommencer = useCallback(() => { setReponse(null); setCode(""); }, []);
  // La réponse s'efface d'elle-même : la personne suivante retrouve le pavé, sans le code de la précédente.
  useEffect(() => {
    if (!reponse) return;
    const t = setTimeout(recommencer, RETOUR_MS);
    return () => clearTimeout(t);
  }, [reponse, recommencer]);

  const taper = useCallback((chiffre: string) => setCode((c) => (c.length < CODE_MAX ? c + chiffre : c)), []);
  // Un clavier branché à la tablette sert aussi : chiffres, retour arrière, Échap.
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (reponse) { if (e.key === "Escape") recommencer(); return; }
      if (/^\d$/.test(e.key)) taper(e.key);
      else if (e.key === "Backspace") setCode((c) => c.slice(0, -1));
      else if (e.key === "Escape") setCode("");
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [reponse, taper, recommencer]);

  const pointer = async (action: ActionPointage) => {
    if (occupe || code.length < CODE_MIN) return;
    setOccupe(action);
    try { setReponse({ ok: true, message: alaFrancaise((await pointerAvecCode(base, code, action)).message) }); }
    catch (e) { setReponse({ ok: false, message: e instanceof ErreurApi ? alaFrancaise(e.message) : "Une erreur est survenue. Réessayez dans un instant." }); }
    finally { setOccupe(null); setCode(""); }
  };

  const pret = code.length >= CODE_MIN;
  return (
    <div className="fd-screen eq-kiosque">
      <header className="fd-screen-top eq-kiosque-haut">
        <div>
          <div className="fd-label">{etablissement.nom}</div>
          <div className="fd-caption eq-kiosque-jour">{majuscule(ecrireJour(aujourdhui()))}</div>
        </div>
        {/* Une horloge garde ses minutes : « 12 h 00 », pas « 12 h ». */}
        <div className="fd-hero">{`${maintenant.getHours()} h ${String(maintenant.getMinutes()).padStart(2, "0")}`}</div>
      </header>
      <main className="fd-sheet eq-kiosque-feuille">
        {etat.phase === "chargement" ? <Squelette quoi="de l’écran de pointage" />
          : etat.phase === "erreur" ? <EchecLot erreur={etat.erreur} recharger={recharger} />
          : reponse ? (
            <div className="eq-kiosque-reponse">
              <span className={`eq-kiosque-signe ${reponse.ok ? "is-ok" : "is-refus"}`} aria-hidden="true"><Ic i={reponse.ok ? CircleCheck : TriangleAlert} /></span>
              <p className="fd-screen-title eq-kiosque-message" role={reponse.ok ? "status" : "alert"}>{reponse.message}</p>
              <button type="button" className="fd-btn fd-btn--secondary fd-btn--inline" onClick={recommencer}>{reponse.ok ? "Personne suivante" : "Recommencer"}</button>
            </div>
          ) : (
            <div className="eq-kiosque-saisie">
              <h1 className="fd-section-title eq-kiosque-titre">Saisissez votre code personnel</h1>
              <div className="eq-kiosque-points" aria-hidden="true">
                {Array.from({ length: CODE_MAX }, (_, n) => <span key={n} className={n < code.length ? "is-plein" : n >= CODE_MIN ? "is-option" : ""} />)}
              </div>
              <span className="fd-sr" role="status">{code.length === 0 ? "Aucun chiffre saisi" : `${code.length} ${code.length > 1 ? "chiffres saisis" : "chiffre saisi"}`}</span>
              <div className="fd-keypad eq-kiosque-pave" role="group" aria-label="Code personnel">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((c) => <button type="button" key={c} onClick={() => taper(c)}>{c}</button>)}
                <button type="button" aria-label="Effacer tout le code" disabled={!code} onClick={() => setCode("")}><Ic i={X} /></button>
                <button type="button" onClick={() => taper("0")}>0</button>
                <button type="button" aria-label="Effacer le dernier chiffre" disabled={!code} onClick={() => setCode((c) => c.slice(0, -1))}><Ic i={Delete} /></button>
              </div>
              <div className="eq-kiosque-actions" role="group" aria-label="Ce que vous faites">
                {ACTIONS.map(([action, nom, icone, plein]) => (
                  <button type="button" key={action} className={`fd-btn${plein ? "" : " fd-btn--secondary"}`} disabled={!pret} aria-busy={occupe === action || undefined} onClick={() => void pointer(action)}>
                    {occupe === action ? <span className="fd-spinner" aria-hidden="true" /> : <Ic i={icone} />}{nom}
                  </button>
                ))}
              </div>
              <p className="fd-caption eq-kiosque-aide">{pret ? "Choisissez ce que vous faites." : "Votre code compte 4 à 6 chiffres. Vous l’avez choisi dans vos réglages ; en cas d’oubli, demandez à un responsable."}</p>
            </div>
          )}
        <p className="eq-kiosque-pied"><Link className="st-lien" to="/pointage">Quitter l’écran de pointage</Link></p>
      </main>
    </div>
  );
}
