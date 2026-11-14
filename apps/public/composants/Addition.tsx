"use client";
/** Écran 5 : l'addition et son partage (maquette 5). Quatre façons de payer ; jamais plus que ce qui reste disponible. */
import { partagerEnPartsEgales } from "@/lib/core";
import { Check, Clock, Delete, Minus, Plus, Receipt } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { compter, NB } from "@/lib/texte";
import { Avatar, BandeauConnexion, Haut, Pied, Propulse } from "./briques";
import { detail } from "./Commande";
import { useTable } from "./Table";

type Mode = "tout" | "mes-plats" | "parts" | "montant";
const MODES: [Mode, string][] = [["tout", "Tout"], ["mes-plats", "Mes plats"], ["parts", "Parts égales"], ["montant", "Un montant"]];

export function Addition() {
  const { carte, etat, base, prix, prenom, choisir } = useTable();
  const routeur = useRouter();
  const a = etat.addition;
  const noms = Object.keys(a?.parConvive ?? {});
  const [mode, setMode] = useState<Mode>("tout");
  const [qui, setQui] = useState("");
  const [parts, setParts] = useState(0);
  const [saisie, setSaisie] = useState("");
  useEffect(() => { if (prenom && !qui) setQui(prenom); }, [prenom, qui]);

  if (!a || a.total === 0) return (
    <>
      <Haut retour={`${base}/suivi`} retourNom="Revenir à la commande" droite={<span className="fd-label">L’addition</span>} titre="L’addition" sous={`Table ${carte.table}`} />
      <main className="fd-sheet"><BandeauConnexion />
        <div className="fd-empty pc-vide-haut"><span className="fd-badge" data-pastel="5" aria-hidden="true"><Receipt className="fd-icon" /></span>
          <b className="pc-vide-titre">Rien à payer pour l’instant</b><p>L’addition se remplit quand votre commande part en cuisine.</p>
          <Link className="fd-btn fd-btn--inline" href={base}>Voir la carte</Link></div>
      </main>
    </>
  );
  if (a.reglee) return (
    <>
      <Haut droite={<span className="fd-label">Table {carte.table}</span>} titre="À bientôt" sous="Toute la table a payé." />
      <main className="fd-sheet"><BandeauConnexion />
        <div className="fd-empty"><span className="fd-badge" data-pastel="1" aria-hidden="true"><Check className="fd-icon" /></span>
          <b className="pc-vide-titre">L’addition est réglée</b><p>{prix(a.total)} payés{a.paiements.length > 1 ? ` en ${a.paiements.length} fois` : ""}. Vous pouvez partir quand vous voulez.</p></div>
        <Propulse />
      </main>
    </>
  );

  const articles = etat.commande.reduce((n, l) => n + l.quantite, 0);
  const dejaPayePar = (nom: string) => a.paiements.filter((p) => p.convive === nom).reduce((n, p) => n + p.montant, 0);
  const moi = noms.includes(qui) ? qui : "";
  const mesPlats = moi ? Math.max(0, (a.parConvive[moi] ?? 0) - dejaPayePar(moi)) : 0;
  const nParts = parts || Math.max(2, noms.length);
  const part = partagerEnPartsEgales(a.total, nParts)[0] ?? 0;
  const tape = saisie === "" ? 0 : Number(saisie);
  // quelle que soit la façon de payer, on n'envoie jamais plus que ce qui reste disponible
  const voulu = mode === "tout" ? a.disponible : mode === "mes-plats" ? mesPlats : mode === "parts" ? part : tape;
  const montant = Math.min(voulu, a.disponible);
  const trop = mode === "montant" && tape > a.disponible;
  const libelle = { tout: "Toute l’addition", "mes-plats": moi === prenom ? "Mes plats" : `Les plats de ${moi}`, parts: `Une part sur ${nParts}`, montant: "Un montant" }[mode];
  const bouton = { tout: a.paye > 0 ? "Payer le reste" : "Payer toute l’addition", "mes-plats": moi && moi !== prenom ? `Payer les plats de ${moi}` : "Payer mes plats", parts: "Payer ma part", montant: "Payer ce montant" }[mode];
  const enCours = a.disponible < a.reste;

  const touche = (t: string) => setSaisie((s) => (t === "eff" ? s.slice(0, -1) : (s + t).replace(/^0+(?=\d)/, "").slice(0, 7)));
  const payer = () => { choisir({ montant, libelle, ...((mode === "mes-plats" ? moi : prenom) && { convive: mode === "mes-plats" ? moi : prenom }) }); routeur.push(`${base}/paiement`); };

  return (
    <>
      <Haut retour={`${base}/suivi`} retourNom="Revenir à la commande" droite={<span className="fd-label">L’addition</span>} grand={prix(a.reste)}
        sous={`Table ${carte.table}. ${a.paye > 0 ? `Reste à payer sur ${prix(a.total)}.` : `${compter(articles, "article")}.`}`}>
        <div className="pc-defile" role="group" aria-label={`Que voulez-vous payer${NB}?`}>
          {MODES.map(([m, nom]) => <button className="fd-pill fd-pill--tint" type="button" key={m} aria-pressed={m === mode} onClick={() => setMode(m)}>{nom}</button>)}
        </div>
      </Haut>
      <main className="fd-sheet">
        <BandeauConnexion />
        {enCours && <div className="fd-banner" role="status"><Clock className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Quelqu’un à votre table est en train de payer.</b><span>{a.disponible > 0 ? `Vous pouvez payer jusqu’à ${prix(a.disponible)} pour l’instant.` : "Attendez un instant : cet écran se met à jour tout seul."}</span></div></div>}

        {mode === "tout" && (
          <div><h2 className="fd-section-title">Le détail</h2>
            {etat.commande.map((l) => (
              <div className="fd-cart-line" key={l.id}><Avatar nom={l.convive} moi={!!l.convive && l.convive === prenom} />
                <div className="fd-cart-main"><div className="fd-cart-name">{l.quantite > 1 ? `${l.quantite}${NB}× ` : ""}{l.nom}</div>{detail(l) && <div className="fd-cart-opt">{detail(l)}</div>}
                  {l.offert && <div className="pc-line pc-tags"><span className="fd-tag fd-tag--positive">Offert</span></div>}</div>
                <div className="fd-cart-side"><span className="fd-cart-price">{l.offert ? prix(0) : prix(l.prix)}</span></div></div>
            ))}
          </div>
        )}

        {mode === "mes-plats" && (
          <>
            {noms.length > 0 ? (
              <div><div className="fd-label">Vous êtes</div>
                <div className="fd-pills pc-tags" role="group" aria-label="Vous êtes">
                  {noms.map((n) => <button className="fd-pill" type="button" key={n} aria-pressed={n === moi} onClick={() => setQui(n)}>{n}</button>)}</div></div>
            ) : (
              <div className="fd-banner"><Receipt className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>Aucun plat ne porte de prénom.</b><span>Choisissez une autre façon de payer : tout, une part égale ou un montant.</span></div></div>
            )}
            {moi && (
              <div><div className="fd-section-header"><h2>Ce que vous payez</h2><span className="fd-caption">{compter(etat.commande.filter((l) => l.convive === moi).length, "plat")} sur {etat.commande.length}</span></div>
                {etat.commande.filter((l) => l.convive === moi).map((l) => (
                  <div className="fd-cart-line" key={l.id}><span className="fd-cart-name pc-qte">{l.quantite}</span>
                    <div className="fd-cart-main"><div className="fd-cart-name">{l.nom}</div>{detail(l) && <div className="fd-cart-opt">{detail(l)}</div>}</div>
                    <div className="fd-cart-side"><span className="fd-cart-price">{l.offert ? prix(0) : prix(l.prix)}</span></div></div>
                ))}
                {dejaPayePar(moi) > 0 && <p className="fd-caption pc-legende">{prix(dejaPayePar(moi))} déjà payés à ce prénom.</p>}
              </div>
            )}
            {noms.length > 0 && !moi && <p className="fd-caption pc-m0">Touchez votre prénom pour voir vos plats.</p>}
          </>
        )}

        {mode === "parts" && (
          <>
            <div className="fd-setting pc-reglage"><span><b className="fd-label">En combien de parts{NB}?</b><br /><span className="fd-caption">{prix(a.total)} divisés par {nParts}</span></span>
              <div className="fd-stepper" role="group" aria-label="Nombre de parts">
                <button type="button" aria-label="Une part de moins" disabled={nParts <= 2} onClick={() => setParts(Math.max(2, nParts - 1))}><Minus className="fd-icon" aria-hidden="true" /></button>
                <output aria-live="polite">{nParts}</output>
                <button type="button" aria-label="Une part de plus" disabled={nParts >= 30} onClick={() => setParts(Math.min(30, nParts + 1))}><Plus className="fd-icon" aria-hidden="true" /></button></div></div>
            <div className="fd-card pc-centre"><div className="fd-caption">Chaque part</div><div className="fd-hero pc-hero-m">{prix(part)}</div></div>
            {a.paiements.length > 0 && (
              <div><h2 className="fd-section-title">Où en est la table</h2>
                {a.paiements.map((p, i) => (
                  <div className="fd-cart-line pc-part" key={i}><Avatar nom={p.convive} moi={!!p.convive && p.convive === prenom} />
                    <div className="fd-cart-main"><div className="fd-cart-name">{p.convive ?? (p.origine === "client" ? "Quelqu’un à la table" : "Au serveur")}</div></div>
                    <div className="fd-cart-side"><span className="fd-tag fd-tag--positive"><Check className="fd-icon" aria-hidden="true" />A payé {prix(p.montant)}</span></div></div>
                ))}
              </div>
            )}
          </>
        )}

        {mode === "montant" && (
          <>
            <div className="pc-centre pc-saisie"><div className="fd-caption">Vous payez</div><div className="fd-hero" aria-live="polite">{prix(tape)}</div>
              <div className={trop ? "fd-error pc-pilules-centre" : "fd-caption"} role={trop ? "alert" : undefined}>{trop ? `Ce montant dépasse ce qu’il reste à payer${NB}: ${prix(a.disponible)}.` : `Il restera ${prix(a.reste - montant)} pour la table.`}</div></div>
            <div className="fd-pills pc-pilules-centre">
              {[1000, 2000, 4000].filter((v) => v < a.disponible).map((v) => <button className="fd-pill" type="button" key={v} aria-pressed={tape === v} onClick={() => setSaisie(String(v))}>{prix(v).replace(",00", "")}</button>)}
              <button className="fd-pill" type="button" aria-pressed={tape === a.disponible} onClick={() => setSaisie(String(a.disponible))}>Le reste{NB}: {prix(a.disponible)}</button>
            </div>
            <div className="fd-keypad" role="group" aria-label="Pavé numérique">
              {"123456789".split("").map((t) => <button type="button" key={t} onClick={() => touche(t)}>{t}</button>)}
              <button type="button" aria-label="Double zéro" onClick={() => touche("00")}>00</button>
              <button type="button" onClick={() => touche("0")}>0</button>
              <button type="button" aria-label="Effacer" onClick={() => touche("eff")}><Delete className="fd-icon" aria-hidden="true" /></button>
            </div>
          </>
        )}

        <div>
          {mode !== "tout" && mode !== "montant" && <div className="fd-sum"><span>Vous payez</span><span>{prix(montant)}</span></div>}
          {mode !== "tout" && mode !== "montant" && <div className="fd-sum"><span>Il restera pour la table</span><span>{prix(a.reste - montant)}</span></div>}
          {mode === "tout" && a.remise > 0 && <div className="fd-sum"><span>Remise</span><span>-{NB}{prix(a.remise)}</span></div>}
          {mode === "tout" && <div className="fd-sum"><span>Total</span><span>{prix(a.total)}</span></div>}
          {mode === "tout" && a.paye > 0 && <div className="fd-sum"><span>Déjà payé</span><span>{prix(a.paye)}</span></div>}
          {mode === "tout" && <div className="fd-sum fd-sum--total"><span>Reste à payer</span><b>{prix(a.reste)}</b></div>}
          <p className="fd-caption pc-m0">Service et TVA compris.</p>
        </div>
      </main>
      <Pied><button className="fd-btn" type="button" disabled={montant <= 0 || trop} onClick={payer}>{bouton}<span className="pc-fin">{prix(montant)}</span></button></Pied>
    </>
  );
}
