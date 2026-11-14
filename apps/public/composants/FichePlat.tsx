"use client";
/** Écran 2 : la fiche d'un plat (maquettes 2 et 21). Photo repliable, choix, remarque, quantité, allergènes. */
import { ALLERGENES, type Allergene } from "@/lib/core";
import { ChevronLeft, Info, Minus, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { adressePhoto, enumerer, NB } from "@/lib/texte";
import type { GroupeVu, PlatVu } from "@/lib/types";
import { BandeauConnexion, Haut, Pied } from "./briques";
import { useTable } from "./Table";

const ORDRE = Object.keys(ALLERGENES) as Allergene[];
/** Ce que le groupe demande, en quelques mots. */
export function mention(g: GroupeVu): string {
  if (g.choixMin >= 1 && g.choixMax === 1) return "Un choix";
  if (g.choixMin >= 1) return g.choixMin === g.choixMax ? `${g.choixMin} choix` : `De ${g.choixMin} à ${g.choixMax} choix`;
  return g.choixMax > 1 && g.choixMax < g.options.length ? `Facultatif, ${g.choixMax} au plus` : "Facultatif";
}
export const manque = (g: GroupeVu) => (g.choixMin === 1 ? "Choisissez-en un" : `Choisissez-en ${g.choixMin}`);

export function FichePlat({ id }: { id: string }) {
  const { carte, base, prix, ajouter } = useTable();
  const routeur = useRouter();
  const plat = carte.plats.find((p) => p.id === id);
  // les choix obligatoires à une seule réponse sont cochés d'avance : qui ne veut rien changer ajoute en un geste
  const [choisis, setChoisis] = useState<Record<string, string[]>>(() => Object.fromEntries((plat?.groupes ?? []).map((g) => [g.id, g.choixMin >= 1 && g.choixMax === 1 && g.options[0] ? [g.options[0].id] : []])));
  const [note, setNote] = useState("");
  const [quantite, setQuantite] = useState(1);
  const [oublies, setOublies] = useState<string[]>([]);
  const [encours, setEncours] = useState(false);
  const fiche = useRef<HTMLDivElement>(null);

  // La photo se replie pendant le défilement : --p va de 0 (en grand) à 1 (petit carré à côté du titre)
  const replier = (e: React.UIEvent<HTMLDivElement>) => fiche.current?.style.setProperty("--p", Math.min(1, e.currentTarget.scrollTop / 190).toFixed(3));

  // Une option retirée par le restaurant pendant la lecture sort des choix
  useEffect(() => {
    if (!plat) return;
    setChoisis((c) => Object.fromEntries(plat.groupes.map((g) => [g.id, (c[g.id] ?? []).filter((o) => g.options.some((x) => x.id === o))])));
  }, [plat]);

  const options = useMemo(() => (plat?.groupes ?? []).flatMap((g) => g.options.filter((o) => choisis[g.id]?.includes(o.id))), [plat, choisis]);
  if (!plat) return <PlatAbsent />;

  const unitaire = plat.prix.surPlace + options.reduce((a, o) => a + o.supplement, 0);
  const allergenes = ORDRE.filter((a) => plat.allergenes.includes(a) || options.some((o) => o.allergenes.includes(a)));
  const commander = carte.peut.commander && plat.commandable;

  const basculer = (g: GroupeVu, optionId: string, coche: boolean) => {
    setOublies((o) => o.filter((x) => x !== g.id));
    setChoisis((c) => {
      const avant = c[g.id] ?? [];
      const apres = !coche ? avant.filter((x) => x !== optionId) : g.choixMax === 1 ? [optionId] : [...avant, optionId];
      return { ...c, [g.id]: apres };
    });
  };

  const envoyer = async () => {
    const vides = plat.groupes.filter((g) => (choisis[g.id]?.length ?? 0) < g.choixMin).map((g) => g.id);
    if (vides.length) {
      // le bouton reste actif : au toucher, la fiche descend jusqu'au groupe oublié et le signale
      setOublies(vides);
      const el = document.getElementById(`g-${vides[0]}`);
      el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      el?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
      return;
    }
    setEncours(true);
    const ok = await ajouter({ platId: plat.id, quantite, options: options.map((o) => o.id), ...(note.trim() && { note: note.trim() }) });
    setEncours(false);
    if (ok) routeur.push(base);
  };

  const corps = (
    <>
      <div>
        <div className="pc-entete-plat"><h1 className="fd-screen-title pc-titre-plat">{plat.nom}</h1><span className="fd-amount pc-titre-prix">{prix(plat.prix.surPlace)}</span></div>
        {plat.description && <p className="pc-desc">{plat.description}</p>}
      </div>
      <BandeauConnexion />
      {!plat.commandable && (
        <div className="fd-banner fd-banner--warning" role="status"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Ce plat est indisponible pour l’instant.</b><span>Il reste d’autres plats sur la carte.</span></div></div>
      )}
      {plat.message && <div className="fd-banner"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Aujourd’hui</b><span>{plat.message}</span></div></div>}

      {!plat.allergenesRenseignes ? (
        <div className="fd-banner fd-banner--warning"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Allergènes non renseignés.</b><span>Le restaurant n’a pas encore indiqué les allergènes de ce plat. Demandez à votre serveur.</span></div></div>
      ) : (
        <div className="fd-banner"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main">
          <b>{allergenes.length ? `Contient${NB}: ${enumerer(allergenes.map((a) => ALLERGENES[a].toLowerCase()))}.` : "Aucun des 14 allergènes à déclarer."}</b>
          <span>Pour une allergie sévère, prévenez votre serveur.</span></div></div>
      )}
      {plat.allergenesIncertains && (
        <div className="fd-banner fd-banner--warning"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Les allergènes ont pu changer aujourd’hui.</b><span>Un ingrédient de ce plat manque et la recette est adaptée. Si vous êtes allergique, demandez à votre serveur avant de commander.</span></div></div>
      )}

      {plat.groupes.map((g) => {
        const pris = choisis[g.id] ?? [], oublie = oublies.includes(g.id), radio = g.choixMin >= 1 && g.choixMax === 1;
        return (
          <fieldset className={`fd-options${oublie ? " is-missing" : ""}`} key={g.id} id={`g-${g.id}`} disabled={!commander}>
            <legend>{g.nom}<small>{oublie ? <><TriangleAlert className="fd-icon" aria-hidden="true" />{manque(g)}</> : mention(g)}</small></legend>
            {g.options.map((o) => {
              const coche = pris.includes(o.id);
              return (
                <label className="fd-option" key={o.id}>
                  <span className="fd-option-name">{o.nom}{o.allergenes.length > 0 && <small>Contient{NB}: {enumerer(o.allergenes.map((a) => ALLERGENES[a].toLowerCase()))}</small>}</span>
                  {o.supplement > 0 && <span className="fd-option-price">+{NB}{prix(o.supplement)}</span>}
                  {commander && (radio
                    ? <input className="fd-radio" type="radio" name={`g-${g.id}`} checked={coche} onChange={() => basculer(g, o.id, true)} />
                    : <input className="fd-tick" type="checkbox" checked={coche} disabled={!coche && g.choixMax > 1 && pris.length >= g.choixMax} onChange={(e) => basculer(g, o.id, e.target.checked)} />)}
                </label>
              );
            })}
          </fieldset>
        );
      })}

      {commander && (
        <div className="fd-field"><label htmlFor="pc-note">Une remarque pour la cuisine <small>(facultatif)</small></label>
          <textarea className="fd-input" id="pc-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Ex. sans oignon" /></div>
      )}
      {carte.peut.commander || <p className="fd-caption pc-m0">Pour commander ce plat, faites signe à votre serveur.</p>}
    </>
  );

  return (
    <>
      {plat.photo ? (
        <div className={`fd-fiche${plat.commandable ? "" : " is-out"}`} ref={fiche}>
          <div className="fd-fiche-scroll" onScroll={replier}><div className="fd-fiche-space" /><main className="fd-sheet">{corps}</main></div>
          <div className="fd-fiche-bar" aria-hidden="true"><div className="fd-fiche-bar-t"><b>{plat.nom}</b><span>{prix(plat.prix.surPlace)}</span></div></div>
          <img className="fd-fiche-img" src={adressePhoto(plat.photo)} alt={plat.nom} />
          <div className="fd-fiche-cap" />
          <Link className="fd-round fd-fiche-back" href={base} aria-label="Revenir à la carte"><ChevronLeft className="fd-icon" aria-hidden="true" /></Link>
        </div>
      ) : (
        <>
          <Haut retour={base} retourNom="Revenir à la carte" droite={<span className="fd-label">Table {carte.table}</span>} />
          <main className="fd-sheet">{corps}</main>
        </>
      )}
      {commander ? (
        <Pied ligne>
          <div className="fd-stepper" role="group" aria-label="Quantité">
            <button type="button" aria-label="Retirer un" disabled={quantite <= 1} onClick={() => setQuantite((n) => Math.max(1, n - 1))}><Minus className="fd-icon" aria-hidden="true" /></button>
            <output aria-live="polite">{quantite}</output>
            <button type="button" aria-label="Ajouter un" disabled={quantite >= 99} onClick={() => setQuantite((n) => Math.min(99, n + 1))}><Plus className="fd-icon" aria-hidden="true" /></button>
          </div>
          <button className="fd-btn" type="button" aria-busy={encours} onClick={() => void envoyer()}>{encours ? <span className="fd-spinner" aria-hidden="true" /> : null}Ajouter<span className="pc-fin">{prix(unitaire * quantite)}</span></button>
        </Pied>
      ) : (
        <Pied><Link className="fd-btn fd-btn--secondary" href={base}>Revenir à la carte</Link></Pied>
      )}
    </>
  );
}

/** Le plat a été retiré de la carte pendant que le client le regardait, ou l'adresse est fausse. */
function PlatAbsent() {
  const { base, carte } = useTable();
  return (
    <>
      <Haut retour={base} retourNom="Revenir à la carte" droite={<span className="fd-label">Table {carte.table}</span>} />
      <main className="fd-sheet">
        <div className="fd-empty pc-vide-haut">
          <b className="pc-vide-titre">Ce plat n’est plus à la carte</b>
          <p>Le restaurant vient peut-être de le retirer. Il reste d’autres plats.</p>
          <Link className="fd-btn fd-btn--inline" href={base}>Voir la carte</Link>
        </div>
      </main>
    </>
  );
}
