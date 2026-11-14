"use client";
/**
 * Les menus et formules : la section « Menus » de la carte, et la page où le client choisit un plat à chaque étape.
 * Le choix est le même à table et en commande en ligne ; seuls le haut de page, le prix et l'ajout au panier changent.
 */
import { ALLERGENES } from "@/lib/core";
import { Info, Minus, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { clePlat, etapesEcrites, totalFormule } from "@/lib/formules";
import { enumerer, NB } from "@/lib/texte";
import type { ChoixEnvoye, EtapeFormuleVue, FormuleVue, GroupeVu, PlatDeFormuleVu } from "@/lib/types";
import { useBoutique } from "./Boutique";
import { BandeauConnexion, Haut, Pied } from "./briques";
import { Coupure, HautResto, useDire } from "./communs";
import { manque, mention } from "./FichePlat";
import { useTable } from "./Table";

// ---------- Sur la carte

/** La section « Menus », en tête de la carte : chaque menu s'ouvre sur sa page, où l'on compose son choix. */
export function SectionMenus({ formules, base, prix, peut }: { formules: FormuleVue[]; base: string; prix: (f: FormuleVue) => string; peut: boolean }) {
  if (!formules.length) return null;
  return (
    <section id="cat-menus" className="pc-section" aria-labelledby="cat-t-menus">
      <h2 className="fd-section-title" id="cat-t-menus">Menus</h2>
      {formules.map((f) => (
        <div className="fd-dish" key={f.id}>
          <div className="fd-dish-main">
            <div className="fd-dish-name"><Link className="pc-plat-lien" href={`${base}/formule/${f.id}`}>{f.nom}</Link></div>
            {f.description && <div className="fd-dish-desc">{f.description}</div>}
            <div className="fd-dish-desc">{etapesEcrites(f)}</div>
            <span className="fd-dish-price">{prix(f)}</span>
          </div>
          {peut && <div className="fd-dish-side"><Link className="fd-add" href={`${base}/formule/${f.id}`} aria-label={`Composer ${f.nom}`}><Plus className="fd-icon" aria-hidden="true" /></Link></div>}
        </div>
      ))}
    </section>
  );
}

// ---------- Le choix

const phraseAllergenes = (p: PlatDeFormuleVu) => (!p.allergenesRenseignes ? "Allergènes non renseignés" : p.allergenes.length ? `Contient${NB}: ${enumerer(p.allergenes.map((a) => ALLERGENES[a].toLowerCase()))}` : "Sans allergène à déclarer");
const mentionEtape = (e: EtapeFormuleVue) => (e.choix === 1 ? "Un plat au choix" : `${e.choix} plats au choix`);
const manqueEtape = (e: EtapeFormuleVue) => (e.choix === 1 ? "Choisissez un plat" : `Choisissez ${e.choix} plats`);
/** Les choix obligatoires à une seule réponse sont cochés d'avance, comme sur la fiche d'un plat. */
const defauts = (p: PlatDeFormuleVu): Record<string, string[]> => Object.fromEntries(p.groupes.map((g) => [g.id, g.choixMin >= 1 && g.choixMax === 1 && g.options[0] ? [g.options[0].id] : []]));

interface Saisie { quantite: number; choix: ChoixEnvoye[]; note?: string }
interface Props {
  formule: FormuleVue;
  /** Le prix de la formule pour cette façon de commander. */
  prixBase: number;
  prix: (centimes: number) => string;
  /** Faux quand on ne peut que regarder (la table ne commande pas, le restaurant a mis la commande en pause). */
  commander: boolean;
  sansCommande: ReactNode;
  /** Ce que le client doit faire pour une allergie sévère : à table, prévenir le serveur ; en ligne, le dire dans la commande. */
  consigne: string;
  avecNote: boolean;
  haut: ReactNode;
  bandeau: ReactNode;
  base: string;
  /** Ajoute au panier. Vrai quand c'est fait. */
  valider: (s: Saisie) => Promise<boolean> | boolean;
}

function ChoixFormule({ formule: f, prixBase, prix, commander, sansCommande, consigne, avecNote, haut, bandeau, base, valider }: Props) {
  // un plat choisi par étape ; une étape qui n'a qu'un plat et un choix l'a déjà
  const [choisis, setChoisis] = useState<Record<string, string[]>>(() => Object.fromEntries(f.etapes.map((e) => [e.id, e.choix === 1 && e.plats.length === 1 ? [e.plats[0]!.platId] : []])));
  const [options, setOptions] = useState<Record<string, Record<string, string[]>>>(() => Object.fromEntries(f.etapes.filter((e) => e.choix === 1 && e.plats.length === 1).map((e) => [clePlat(e.id, e.plats[0]!.platId), defauts(e.plats[0]!)])));
  const [note, setNote] = useState("");
  const [quantite, setQuantite] = useState(1);
  const [oublies, setOublies] = useState<string[]>([]);
  const [encours, setEncours] = useState(false);

  // un plat retiré de l'étape par le restaurant pendant la lecture sort du choix
  const pris = (e: EtapeFormuleVue) => (choisis[e.id] ?? []).filter((id) => e.plats.some((p) => p.platId === id));
  const optionsDe = (e: EtapeFormuleVue, p: PlatDeFormuleVu) => p.groupes.flatMap((g) => g.options.filter((o) => options[clePlat(e.id, p.platId)]?.[g.id]?.includes(o.id)));
  const choix: ChoixEnvoye[] = f.etapes.flatMap((e) => pris(e).map((platId) => ({ etapeId: e.id, platId, options: optionsDe(e, e.plats.find((p) => p.platId === platId)!).map((o) => o.id) })));
  const total = totalFormule(prixBase, f, choix) * quantite;

  const basculerPlat = (e: EtapeFormuleVue, p: PlatDeFormuleVu, coche: boolean) => {
    setOublies((o) => o.filter((x) => x !== e.id));
    setChoisis((c) => {
      const avant = pris(e);
      return { ...c, [e.id]: !coche ? avant.filter((x) => x !== p.platId) : e.choix === 1 ? [p.platId] : [...avant, p.platId] };
    });
    if (coche) setOptions((o) => (o[clePlat(e.id, p.platId)] ? o : { ...o, [clePlat(e.id, p.platId)]: defauts(p) }));
  };
  const basculerOption = (e: EtapeFormuleVue, p: PlatDeFormuleVu, g: GroupeVu, optionId: string, coche: boolean) => {
    const cle = clePlat(e.id, p.platId);
    setOublies((o) => o.filter((x) => x !== `${cle}:${g.id}`));
    setOptions((o) => {
      const avant = o[cle]?.[g.id] ?? [];
      return { ...o, [cle]: { ...o[cle], [g.id]: !coche ? avant.filter((x) => x !== optionId) : g.choixMax === 1 ? [optionId] : [...avant, optionId] } };
    });
  };

  const envoyer = async () => {
    const vides: string[] = [];
    for (const e of f.etapes) {
      if (pris(e).length < e.choix) { vides.push(e.id); continue; }
      for (const p of e.plats.filter((x) => pris(e).includes(x.platId))) for (const g of p.groupes) if ((options[clePlat(e.id, p.platId)]?.[g.id]?.length ?? 0) < g.choixMin) vides.push(`${clePlat(e.id, p.platId)}:${g.id}`);
    }
    if (vides.length) {
      // le bouton reste actif : au toucher, la page descend jusqu'au choix oublié et le signale
      setOublies(vides);
      const el = document.getElementById(`m-${vides[0]}`);
      el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      el?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
      return;
    }
    setEncours(true);
    await valider({ quantite, choix, ...(avecNote && note.trim() && { note: note.trim() }) });
    setEncours(false);
  };

  return (
    <>
      {haut}
      <main className="fd-sheet">
        <div>
          <div className="pc-entete-plat"><h1 className="fd-screen-title pc-titre-plat">{f.nom}</h1><span className="fd-amount pc-titre-prix">{prix(prixBase)}</span></div>
          {f.description && <p className="pc-desc">{f.description}</p>}
        </div>
        {bandeau}
        <div className="fd-banner"><Info className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Les allergènes sont indiqués pour chaque plat.</b><span>{consigne}</span></div></div>

        {f.etapes.map((e) => {
          const oublie = oublies.includes(e.id), radio = e.choix === 1, prisIci = pris(e);
          return (
            <div className="pc-bloc" key={e.id}>
              <fieldset className={`fd-options${oublie ? " is-missing" : ""}`} id={`m-${e.id}`} disabled={!commander}>
                <legend>{e.nom}<small>{oublie ? <><TriangleAlert className="fd-icon" aria-hidden="true" />{manqueEtape(e)}</> : mentionEtape(e)}</small></legend>
                {e.plats.map((p) => {
                  const coche = prisIci.includes(p.platId);
                  return (
                    <label className="fd-option" key={p.platId}>
                      <span className="fd-option-name">{p.nom}{p.description && <small>{p.description}</small>}<small>{phraseAllergenes(p)}</small></span>
                      {p.supplement > 0 && <span className="fd-option-price">+{NB}{prix(p.supplement)}</span>}
                      {commander && (radio
                        ? <input className="fd-radio" type="radio" name={`m-${e.id}`} checked={coche} onChange={() => basculerPlat(e, p, true)} />
                        : <input className="fd-tick" type="checkbox" checked={coche} disabled={!coche && prisIci.length >= e.choix} onChange={(x) => basculerPlat(e, p, x.target.checked)} />)}
                    </label>
                  );
                })}
              </fieldset>

              {commander && e.plats.filter((p) => prisIci.includes(p.platId)).flatMap((p) => p.groupes.map((g) => {
                const cle = `${clePlat(e.id, p.platId)}:${g.id}`, prisG = options[clePlat(e.id, p.platId)]?.[g.id] ?? [], oubliG = oublies.includes(cle), radioG = g.choixMin >= 1 && g.choixMax === 1;
                return (
                  <fieldset className={`fd-options${oubliG ? " is-missing" : ""}`} id={`m-${cle}`} key={cle}>
                    <legend>{p.nom}{NB}: {g.nom}<small>{oubliG ? <><TriangleAlert className="fd-icon" aria-hidden="true" />{manque(g)}</> : mention(g)}</small></legend>
                    {g.options.map((o) => {
                      const cocheG = prisG.includes(o.id);
                      return (
                        <label className="fd-option" key={o.id}>
                          <span className="fd-option-name">{o.nom}{o.allergenes.length > 0 && <small>Contient{NB}: {enumerer(o.allergenes.map((a) => ALLERGENES[a].toLowerCase()))}</small>}</span>
                          {o.supplement > 0 && <span className="fd-option-price">+{NB}{prix(o.supplement)}</span>}
                          {radioG
                            ? <input className="fd-radio" type="radio" name={`m-${cle}`} checked={cocheG} onChange={() => basculerOption(e, p, g, o.id, true)} />
                            : <input className="fd-tick" type="checkbox" checked={cocheG} disabled={!cocheG && g.choixMax > 1 && prisG.length >= g.choixMax} onChange={(x) => basculerOption(e, p, g, o.id, x.target.checked)} />}
                        </label>
                      );
                    })}
                  </fieldset>
                );
              }))}
            </div>
          );
        })}

        {commander && avecNote && (
          <div className="fd-field"><label htmlFor="pc-note">Une remarque pour la cuisine <small>(facultatif)</small></label>
            <textarea className="fd-input" id="pc-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Ex. sans oignon" /></div>
        )}
        {!commander && <p className="fd-caption pc-m0">{sansCommande}</p>}
      </main>

      {commander ? (
        <Pied ligne>
          <div className="fd-stepper" role="group" aria-label="Quantité">
            <button type="button" aria-label="Retirer un" disabled={quantite <= 1} onClick={() => setQuantite((n) => Math.max(1, n - 1))}><Minus className="fd-icon" aria-hidden="true" /></button>
            <output aria-live="polite">{quantite}</output>
            <button type="button" aria-label="Ajouter un" disabled={quantite >= 20} onClick={() => setQuantite((n) => Math.min(20, n + 1))}><Plus className="fd-icon" aria-hidden="true" /></button>
          </div>
          <button className="fd-btn" type="button" aria-busy={encours} disabled={encours} onClick={() => void envoyer()}>{encours ? <span className="fd-spinner" aria-hidden="true" /> : null}Ajouter<span className="pc-fin">{prix(total)}</span></button>
        </Pied>
      ) : (
        <Pied><Link className="fd-btn fd-btn--secondary" href={base}>Revenir à la carte</Link></Pied>
      )}
    </>
  );
}

/** Le menu a quitté la carte pendant que le client le regardait (plus de plat, autre horaire), ou l'adresse est fausse. */
function FormuleAbsente({ haut, base }: { haut: ReactNode; base: string }) {
  return (
    <>
      {haut}
      <main className="fd-sheet">
        <div className="fd-empty pc-vide-haut">
          <b className="pc-vide-titre">Ce menu n’est pas proposé pour l’instant</b>
          <p>Il est peut-être réservé à d’autres horaires, ou le restaurant vient de le retirer. Le reste de la carte reste disponible.</p>
          <Link className="fd-btn fd-btn--inline" href={base}>Voir la carte</Link>
        </div>
      </main>
    </>
  );
}

// ---------- À table

export function FormuleTable({ id }: { id: string }) {
  const { carte, base, prix, ajouterFormule } = useTable();
  const routeur = useRouter();
  const f = carte.formules?.find((x) => x.id === id);
  const haut = <Haut retour={base} retourNom="Revenir à la carte" droite={<span className="fd-label">Table {carte.table}</span>} />;
  if (!f) return <FormuleAbsente haut={haut} base={base} />;
  return (
    <ChoixFormule formule={f} prixBase={f.prix.surPlace} prix={prix} commander={carte.peut.commander} base={base} avecNote haut={haut} bandeau={<BandeauConnexion />}
      sansCommande="Pour commander ce menu, faites signe à votre serveur." consigne="Pour une allergie sévère, prévenez votre serveur."
      valider={async (s) => {
        const ok = await ajouterFormule({ formuleId: f.id, ...s });
        if (ok) routeur.push(base);
        return ok;
      }} />
  );
}

// ---------- En commande en ligne

export function FormuleEnLigne({ id }: { id: string }) {
  const { boutique, base, prix, prixFormule, ajouterFormule, enLigne, recharger } = useBoutique();
  const routeur = useRouter(), dire = useDire();
  const f = boutique.formules?.find((x) => x.id === id);
  const haut = <HautResto nom={boutique.restaurant.nom} logo={boutique.restaurant.logo} retour={base} retourNom="Revenir à la carte" />;
  if (!f) return <FormuleAbsente haut={haut} base={base} />;
  return (
    <ChoixFormule formule={f} prixBase={prixFormule(f)} prix={prix} commander={boutique.commande.ouverte} base={base} avecNote={false} haut={haut} bandeau={<Coupure enLigne={enLigne} reessayer={() => void recharger()} />}
      sansCommande="La commande en ligne est fermée pour le moment. Vous pouvez tout de même voir le menu." consigne="Pour une allergie sévère, signalez-la dans votre commande."
      valider={(s) => {
        ajouterFormule({ formuleId: f.id, nom: f.nom, quantite: s.quantite, choix: s.choix.map((c) => ({ etapeId: c.etapeId, platId: c.platId, options: c.options ?? [] })) });
        dire(`${f.nom} est ajouté à votre commande.`);
        routeur.push(base);
        return true;
      }} />
  );
}
