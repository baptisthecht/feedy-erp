/** Le tableau de bord du jour (A36-F12) : pour le gérant qui n'est pas sur place. Pensé pour le téléphone : le chiffre d'abord, une colonne. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { ChartNoAxesColumn, Check, ChevronRight, RefreshCw, Target } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { Link } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, ErreurChamp, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement, useSession } from "../../session";
import { versAdditions } from "./Chiffres";
import { Attente, Barres, Chiffre, EcartVu, EchecGestion, ecrireJour, enEuros, majuscule, nomMoyen, pluriel, pourcent } from "./commun";
import type { JourVu, Objectif } from "./formes";

export function ChiffresJour() {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<JourVu>("GET", `${base}/chiffres/jour`), [base]);
  const [occupe, setOccupe] = useState(false);
  const [objectifs, setObjectifs] = useState(false);
  // le gérant garde la page ouverte : elle se met à jour toute seule, chaque minute
  useEffect(() => { const m = setInterval(() => void recharger(), 60000); return () => clearInterval(m); }, [recharger]);

  const fil = <Link to="/chiffres">Chiffres</Link>;
  if (etat.phase === "erreur") return <><Tete titre="Aujourd’hui" sous={fil} /><EchecGestion erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre="Aujourd’hui" sous={fil} /><Attente quoi="des chiffres du jour" /></>;

  const d = etat.donnees, r = d.resume, p = { du: d.jour, au: d.jour }, avant = d.semaineDerniere;
  const dernier = `${ecrireJour(d.jour).split(" ")[0]} dernier`;
  const fenetre = objectifs && <ReglerObjectifs onFermer={() => setObjectifs(false)} onRegle={recharger} />;
  const tete = (
    <Tete titre="Aujourd’hui" sous={<>{fil}, {ecrireJour(d.jour)}</>}>
      <Bouton classe="fd-btn--small" occupe={occupe} onClick={async () => { setOccupe(true); await recharger(); setOccupe(false); }}>{!occupe && <Ic i={RefreshCw} />}Actualiser</Bouton>
      <button type="button" className="fd-btn fd-btn--small" onClick={() => setObjectifs(true)}><Ic i={Target} />Objectifs</button>
    </Tete>
  );

  if (r.additions === 0 && r.total.ttc === 0) return (
    <>
      {tete}
      <Vide icone={ChartNoAxesColumn} pastel={5} titre="Aucune vente aujourd’hui" actions={<Link className="fd-btn fd-btn--inline" to="/chiffres?p=hier">Voir les chiffres d’hier</Link>}>
        Le chiffre du jour s’affiche ici dès qu’un plat part en cuisine. Cette page se met à jour toute seule.
        {avant.resume.additions > 0 && ` ${majuscule(dernier)}, le restaurant avait fait ${ecrireMontant(avant.resume.total.ttc)} toutes taxes comprises.`}
      </Vide>
      {fenetre}
    </>
  );

  return (
    <div className="gs-jour">
      {tete}
      <section className="gs-resume" aria-label="Le chiffre du jour">
        <Link className="gs-total" to={versAdditions(p)}>
          <span className="fd-hero">{ecrireMontant(r.total.ttc)}</span>
          <span className="fd-label">toutes taxes comprises, {ecrireMontant(r.total.ht)} hors taxes</span>
        </Link>
        {avant.resume.additions > 0
          ? <p className="gs-serre"><EcartVu e={avant.ecarts.chiffre} reference={`${dernier} (${ecrireMontant(avant.resume.total.ttc)})`} /></p>
          : <p className="fd-caption gs-serre">Aucune vente {dernier} : il n’y a rien à comparer.</p>}
        {d.objectifs.chiffreDuJour
          ? <Jauge nom="Objectif du jour" o={d.objectifs.chiffreDuJour} />
          : <p className="fd-caption gs-serre">Aucun objectif pour le chiffre du jour. <button type="button" className="st-lien" onClick={() => setObjectifs(true)}>Fixer un objectif</button></p>}
      </section>

      <div className="gs-chiffres">
        <Chiffre nom="Couverts" valeur={String(r.couverts)} sous={avant.resume.additions > 0 ? `${avant.resume.couverts} ${dernier}` : undefined} />
        <Chiffre nom="Additions" valeur={String(r.additions)} vers={versAdditions(p)} />
        <Chiffre nom="Ticket moyen" valeur={r.ticketMoyen.parAddition ? ecrireMontant(r.ticketMoyen.parAddition.ttc) : "Aucun"}
          sous={d.objectifs.ticketMoyen ? (d.objectifs.ticketMoyen.atteint ? `objectif de ${ecrireMontant(d.objectifs.ticketMoyen.objectif)} atteint` : `il manque ${ecrireMontant(d.objectifs.ticketMoyen.manque)} pour l’objectif`) : "toutes taxes comprises"} />
        <Chiffre nom="Encaissé" valeur={ecrireMontant(r.encaisse)} sous={r.pourboires ? `et ${ecrireMontant(r.pourboires)} de pourboires` : undefined} />
        <Chiffre nom="Reste à encaisser" valeur={ecrireMontant(r.resteAPayer)} sous={r.resteAPayer ? "sur les additions en cours" : "tout est réglé"} />
        <Chiffre nom="Attente en cuisine" valeur={r.attenteCuisine.minutes === null ? "Pas mesurée" : `${r.attenteCuisine.minutes} min`} sous={r.attenteCuisine.minutes === null ? undefined : "en moyenne"} />
      </div>

      {d.parHeure.length >= 2 && d.parHeure.length <= 14 && (
        <Barres titre="Chiffre par heure, en euros, toutes taxes comprises" points={d.parHeure.map((h) => ({ nom: `${h.heure} h`, valeur: h.ttc, ecrit: enEuros(h.ttc) }))} />
      )}

      <section aria-label="Par service">
        <div className="fd-day"><span>Par service</span><span>Toutes taxes comprises</span></div>
        <div role="list">
          {d.parService.map((s) => (
            <div role="listitem" key={s.service}>
              <Link className="fd-row" to={versAdditions(p, { service: s.service }, s.service === "midi" ? "Service du midi" : "Service du soir")}>
                <span className="fd-row-main"><span className="fd-row-title">{s.service === "midi" ? "Midi" : "Soir"}</span><span className="fd-row-sub">{pluriel(s.additions, "addition", "additions")}, {pluriel(s.couverts, "couvert", "couverts")}</span></span>
                <span className="fd-row-end">{ecrireMontant(s.ttc)}</span><Ic i={ChevronRight} />
              </Link>
            </div>
          ))}
        </div>
      </section>

      {d.parMoyen.length > 0 && (
        <section aria-label="Par moyen de paiement">
          <div className="fd-day"><span>Par moyen de paiement</span><span>Encaissé</span></div>
          <div role="list">
            {d.parMoyen.map((m) => (
              <div role="listitem" key={m.moyen}>
                <Link className="fd-row" to={versAdditions(p, { moyen: m.moyen }, nomMoyen(m.moyen))}>
                  <span className="fd-row-main"><span className="fd-row-title">{nomMoyen(m.moyen)}</span><span className="fd-row-sub">{pluriel(m.nombre, "paiement", "paiements")}{m.pourboires ? `, ${ecrireMontant(m.pourboires)} de pourboires` : ""}</span></span>
                  <span className="fd-row-end">{ecrireMontant(m.montant)}</span><Ic i={ChevronRight} />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
      {fenetre}
    </div>
  );
}

/** Où l'on en est d'un objectif : une barre, le pourcentage écrit, et ce qui manque. */
function Jauge({ nom, o }: { nom: string; o: Objectif }) {
  return (
    <div className="gs-jauge">
      <div className="fd-pace gs-pace" style={{ "--p": o.pourcent / 100 } as CSSProperties} role="img" aria-label={`${nom} : ${pourcent(o.pourcent)} de ${ecrireMontant(o.objectif)}`} />
      <div className="fd-pace-foot">
        <span>{nom} : {pourcent(o.pourcent)} de {ecrireMontant(o.objectif)}</span>
        {o.atteint ? <span className="fd-status fd-status--positive"><Ic i={Check} />Atteint</span> : <span>Il manque {ecrireMontant(o.manque)}</span>}
      </div>
    </div>
  );
}

const enTexte = (v: unknown) => (typeof v === "number" && v > 0 ? (v / 100).toString().replace(".", ",") : "");

/** Les objectifs du restaurant (réglage « chiffres ») : le chiffre du jour et le ticket moyen visés. Un champ vide retire l'objectif. */
function ReglerObjectifs({ onFermer, onRegle }: { onFermer: () => void; onRegle: () => Promise<void> }) {
  const { base, etablissement } = useEtablissement();
  const { rafraichir } = useSession();
  const dire = useDire();
  const avant = (etablissement.reglages.chiffres ?? {}) as Record<string, unknown>;
  const [jour, setJour] = useState(enTexte(avant.objectifJour));
  const [ticket, setTicket] = useState(enTexte(avant.objectifTicketMoyen));
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [occupe, setOccupe] = useState(false);

  const valider = async () => {
    const lire = (t: string): number | null | undefined => { if (!t.trim()) return null; try { const v = lireMontant(t); return v > 0 ? v : undefined; } catch { return undefined; } };
    const j = lire(jour), t = lire(ticket);
    if (j === undefined || t === undefined) { setErreurs({ ...(j === undefined && { jour: "Indiquez un montant en euros, par exemple 1500." }), ...(t === undefined && { ticket: "Indiquez un montant en euros, par exemple 45." }) }); return; }
    setOccupe(true);
    try {
      await api("PATCH", base, { reglages: { chiffres: { ...avant, objectifJour: j, objectifTicketMoyen: t } } });
      await rafraichir(); await onRegle();
      dire(j || t ? "Les objectifs sont enregistrés." : "Les objectifs sont retirés.");
      onFermer();
    } catch (e) { setErreurs({ general: messageDe(e) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Objectifs du restaurant" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer les objectifs</Bouton></>}>
      <p>Ils servent de repère sur cette page et dans le brief du soir. Laissez un champ vide pour ne pas avoir d’objectif.</p>
      <Champ id="obj-jour" libelle="Chiffre du jour visé, en euros" valeur={jour} onChange={(v) => { setJour(v); setErreurs({}); }} erreur={erreurs.jour} aide="Toutes taxes comprises." inputMode="decimal" autoComplete="off" autoFocus />
      <Champ id="obj-ticket" libelle="Ticket moyen visé, en euros" valeur={ticket} onChange={(v) => { setTicket(v); setErreurs({}); }} erreur={erreurs.ticket} aide="Par addition, toutes taxes comprises." inputMode="decimal" autoComplete="off" />
      <ErreurChamp id="obj-e">{erreurs.general}</ErreurChamp>
    </Fenetre>
  );
}
