"use client";
/** Écran 3 : ma commande, le panier commun de la table (maquette 3). */
import { Check, Clock, Plus, Trash2, TriangleAlert, Utensils } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { type Element, grouper, libelleDeFormule } from "@/lib/formules";
import { compter, enumerer, NB, pastelDe } from "@/lib/texte";
import { type Etape, type LigneEnvoyee, type LigneVue, Refus } from "@/lib/types";
import { Avatar, BandeauConnexion, Fenetre, Haut, Pied } from "./briques";
import { useTable } from "./Table";

export const MOT_ETAPE: Record<Etape, { mot: string; sorte: "" | "positive" | "warning"; icone: "check" | "clock" | "bell" }> = {
  "en-attente": { mot: "En attente d’un serveur", sorte: "warning", icone: "clock" },
  recue: { mot: "Reçu en cuisine", sorte: "", icone: "clock" },
  "en-preparation": { mot: "En préparation", sorte: "", icone: "clock" },
  prete: { mot: "Prêt, il arrive", sorte: "positive", icone: "bell" },
  servie: { mot: "Servi", sorte: "positive", icone: "check" },
};
/** Les choix et la remarque d'une ligne, en une phrase. */
export const detail = (l: LigneVue) => [l.options.join(", "), l.note].filter(Boolean).join(". ");

type Menu<L extends LigneVue> = Extract<Element<L>, { sorte: "formule" }>;

/** Où en est un plat envoyé, en une pastille. */
function etiquette(l: LigneEnvoyee) {
  const e = l.etape ? MOT_ETAPE[l.etape] : null;
  return e ? <span className={`fd-tag${e.sorte ? ` fd-tag--${e.sorte}` : ""}`}>{e.icone === "check" ? <Check className="fd-icon" aria-hidden="true" /> : <Clock className="fd-icon" aria-hidden="true" />}{e.mot}</span> : null;
}

export function Commande() {
  const { carte, etat, base, prix, prenom, changerPrenom, appel, rechargerEtat, recharger, dire } = useTable();
  const routeur = useRouter();
  const [saisie, setSaisie] = useState(prenom);
  const [confirmer, setConfirmer] = useState(false);
  const [encours, setEncours] = useState(false);
  const [retrait, setRetrait] = useState<string | null>(null);
  /** Le menu dont le client demande le retrait : on lui dit avant que tout part avec. */
  const [aRetirer, setARetirer] = useState<Menu<LigneVue> | null>(null);
  const [refus, setRefus] = useState<{ message: string; lignes: string[] } | null>(null);
  useEffect(() => setSaisie(prenom), [prenom]);

  const panier = etat.panier, envoyes = etat.commande;
  const articles = panier.reduce((a, l) => a + l.quantite, 0);
  const aEnvoyer = panier.reduce((a, l) => a + l.prix, 0), deja = etat.addition?.total ?? 0;
  const convives = [...new Set([...panier, ...envoyes].map((l) => l.convive).filter((c): c is string => !!c))];
  const sous = !panier.length && !envoyes.length ? "Rien n’est encore commandé" : convives.length > 1 ? `${convives.length} personnes commandent ensemble` : "Tout le monde à la table peut ajouter des plats";
  // chacun retire ses plats, et voit ceux des autres
  const aMoi = (l: LigneVue) => !l.convive || l.convive === prenom;

  // retirer un plat d'un menu retire tout le menu : l'API le fait, on l'a dit avant
  const retirer = async (l: LigneVue, ids = [l.id], nom = l.nom, cle = l.id) => {
    setRetrait(cle);
    try {
      await appel("DELETE", `/panier/${l.id}`);
      setRefus((r) => (r ? (r.lignes.filter((x) => !ids.includes(x)).length ? { ...r, lignes: r.lignes.filter((x) => !ids.includes(x)) } : null) : null));
      dire(`${nom} est retiré de la commande.`);
    } catch (e) { dire(e instanceof Error ? e.message : ""); }
    await rechargerEtat();
    setRetrait(null);
  };
  const envoyer = async () => {
    setEncours(true);
    try {
      const r = await appel<{ etat: "envoyee" | "a-valider"; plats: number }>("POST", "/envoyer");
      await rechargerEtat();
      setConfirmer(false);
      dire(r.etat === "a-valider" ? "La commande est envoyée. Un serveur va la valider." : "La commande est partie en cuisine.");
      routeur.push(`${base}/suivi`);
    } catch (e) {
      // le refus est montré tel quel : il dit ce qui s'est passé et quoi faire
      setConfirmer(false);
      setRefus({ message: e instanceof Error ? e.message : "", lignes: e instanceof Refus && Array.isArray(e.detail?.lignes) ? (e.detail.lignes as string[]) : [] });
      void recharger();
    }
    setEncours(false);
  };

  return (
    <>
      <Haut retour={base} retourNom="Revenir à la carte" titre="Ma commande" sous={`Table ${carte.table}. ${sous}`}
        droite={convives.length > 0 && <span className="fd-avatars" role="img" aria-label={enumerer(convives.map((c) => (c === prenom ? "Vous" : c)))}>{convives.slice(0, 5).map((c) => <span className="fd-avatar pc-avatar-sm" data-pastel={pastelDe(c)} key={c} aria-hidden="true">{c.charAt(0).toUpperCase()}</span>)}</span>} />
      <main className="fd-sheet">
        <BandeauConnexion />
        {refus && (
          <div className="fd-banner fd-banner--alert" role="alert"><TriangleAlert className="fd-icon" aria-hidden="true" /><div className="fd-banner-main"><b>La commande n’est pas partie.</b><span>{refus.message}</span></div></div>
        )}

        {!panier.length && !envoyes.length ? (
          <div className="fd-empty pc-vide-haut">
            <span className="fd-badge" data-pastel="7" aria-hidden="true"><Utensils className="fd-icon" /></span>
            <b className="pc-vide-titre">Votre commande est vide</b>
            <p>Ajoutez des plats depuis la carte. Tout le monde à la table peut en ajouter.</p>
            <Link className="fd-btn fd-btn--inline" href={base}>Voir la carte</Link>
          </div>
        ) : (
          <>
            {panier.length > 0 && (
              <div>
                <div className="fd-section-header"><h2>À envoyer</h2><span className="fd-caption">{compter(articles, "plat")}</span></div>
                {grouper(panier).map((el) => {
                  if (el.sorte === "formule") {
                    const perdu = el.lignes.some((x) => refus?.lignes.includes(x.id)), premier = el.lignes[0]!;
                    return (
                      <div className={`fd-cart-line${perdu ? " is-out" : ""}`} key={el.id}>
                        <Avatar nom={el.convive} moi={!!el.convive && el.convive === prenom} />
                        <div className="fd-cart-main">
                          <div className="fd-cart-name">{el.nom}</div>
                          {el.lignes.map((x) => <div className="fd-cart-opt" key={x.id}>{libelleDeFormule(x, true)}</div>)}
                          {premier.note && <div className="fd-cart-opt">{premier.note}</div>}
                          {el.convive && el.convive !== prenom && <div className="fd-cart-opt">Ajouté par {el.convive}</div>}
                          {perdu && <div className="fd-cart-alert"><TriangleAlert className="fd-icon" aria-hidden="true" />Indisponible depuis votre ajout</div>}
                          {(aMoi(premier) || perdu) && (
                            <div className="pc-line pc-tags"><span className="fd-cart-opt">Un menu se retire en entier.</span><button className="fd-btn fd-btn--small" type="button" disabled={retrait === el.id} aria-busy={retrait === el.id} onClick={() => setARetirer(el)}><Trash2 className="fd-icon" aria-hidden="true" />Retirer le menu<span className="fd-sr"> {el.nom}</span></button></div>
                          )}
                        </div>
                        <div className="fd-cart-side"><span className="fd-cart-price">{prix(el.prix)}</span></div>
                      </div>
                    );
                  }
                  const l = el.ligne, perdu = refus?.lignes.includes(l.id);
                  return (
                    <div className={`fd-cart-line${perdu ? " is-out" : ""}`} key={l.id}>
                      <Avatar nom={l.convive} moi={!!l.convive && l.convive === prenom} />
                      <div className="fd-cart-main">
                        <div className="fd-cart-name">{l.quantite > 1 ? `${l.quantite}${NB}× ` : ""}{l.nom}</div>
                        {detail(l) && <div className="fd-cart-opt">{detail(l)}</div>}
                        {l.convive && l.convive !== prenom && <div className="fd-cart-opt">Ajouté par {l.convive}</div>}
                        {perdu && <div className="fd-cart-alert"><TriangleAlert className="fd-icon" aria-hidden="true" />Indisponible depuis votre ajout</div>}
                        {(aMoi(l) || perdu) && (
                          <div className="pc-line pc-tags"><button className="fd-btn fd-btn--small" type="button" disabled={retrait === l.id} aria-busy={retrait === l.id} onClick={() => void retirer(l)}><Trash2 className="fd-icon" aria-hidden="true" />Retirer<span className="fd-sr"> {l.nom}</span></button></div>
                        )}
                      </div>
                      <div className="fd-cart-side"><span className="fd-cart-price">{prix(l.prix)}</span></div>
                    </div>
                  );
                })}
              </div>
            )}
            <Link className="fd-btn fd-btn--small pc-gauche" href={base}><Plus className="fd-icon" aria-hidden="true" />Ajouter des plats</Link>

            {panier.length > 0 && (
              <div className="fd-field">
                <label htmlFor="pc-prenom">Votre prénom <small>(facultatif)</small></label>
                <input className="fd-input" id="pc-prenom" value={saisie} maxLength={40} autoComplete="given-name" enterKeyHint="done" onChange={(e) => setSaisie(e.target.value)} onBlur={() => { if (saisie.trim() !== prenom) changerPrenom(saisie); }} />
                <small>Il sert à savoir qui a commandé quoi, et à payer vos plats. Il vaut pour vos prochains ajouts.</small>
              </div>
            )}

            {envoyes.length > 0 && (
              <div>
                <div className="fd-section-header"><h2>Déjà en cuisine</h2><Link href={`${base}/suivi`}>Suivre la commande</Link></div>
                {grouper(envoyes).map((el) => {
                  if (el.sorte === "formule") return (
                    <div className="fd-cart-line" key={el.id}>
                      <span className="fd-cart-name pc-qte">1</span>
                      <div className="fd-cart-main"><div className="fd-cart-name">{el.nom}</div>
                        {el.lignes.map((x) => (
                          <div className="pc-line pc-tags" key={x.id}><span className="fd-cart-opt">{libelleDeFormule(x, false)}</span>{etiquette(x)}{x.offert && <span className="fd-tag fd-tag--positive">Offert</span>}</div>
                        ))}
                      </div>
                      <div className="fd-cart-side"><span className="fd-cart-price">{prix(el.prix)}</span></div>
                    </div>
                  );
                  const l = el.ligne;
                  const e = l.etape ? MOT_ETAPE[l.etape] : null;
                  return (
                    <div className="fd-cart-line" key={l.id}>
                      <span className="fd-cart-name pc-qte">{l.quantite}</span>
                      <div className="fd-cart-main"><div className="fd-cart-name">{l.nom}</div>
                        {detail(l) && <div className="fd-cart-opt">{detail(l)}</div>}
                        {(e || l.offert) && <div className="pc-line pc-tags">
                          {e && <span className={`fd-tag${e.sorte ? ` fd-tag--${e.sorte}` : ""}`}>{e.icone === "check" ? <Check className="fd-icon" aria-hidden="true" /> : <Clock className="fd-icon" aria-hidden="true" />}{e.mot}</span>}
                          {l.offert && <span className="fd-tag fd-tag--positive">Offert</span>}</div>}
                      </div>
                      <div className="fd-cart-side"><span className="fd-cart-price">{prix(l.prix)}</span></div>
                    </div>
                  );
                })}
              </div>
            )}

            <div>
              {panier.length > 0 && <div className="fd-sum"><span>À envoyer</span><span>{prix(aEnvoyer)}</span></div>}
              {envoyes.length > 0 && <div className="fd-sum"><span>Déjà en cuisine</span><span>{prix(deja)}</span></div>}
              <div className="fd-sum fd-sum--total"><span>Total de la table</span><b>{prix(aEnvoyer + deja)}</b></div>
            </div>
          </>
        )}
      </main>

      {panier.length > 0 ? (
        <Pied><button className="fd-btn" type="button" onClick={() => setConfirmer(true)}>{articles > 1 ? `Envoyer ${articles} plats en cuisine` : "Envoyer 1 plat en cuisine"}<span className="pc-fin">{prix(aEnvoyer)}</span></button></Pied>
      ) : envoyes.length > 0 ? (
        <Pied><Link className="fd-btn" href={`${base}/suivi`}>Suivre la commande</Link></Pied>
      ) : null}

      <Fenetre ouverte={aRetirer !== null} fermer={() => setARetirer(null)} titre={`Retirer ${aRetirer?.nom ?? "le menu"}${NB}?`}>
        <p>Retirer un plat d’un menu retire tout le menu. {aRetirer ? `Les ${aRetirer.lignes.length}${NB}plats seront enlevés de la commande${NB}: ${enumerer(aRetirer.lignes.map((l) => l.nom))}.` : ""}</p>
        <div className="fd-dialog-actions">
          <button className="fd-btn" type="button" onClick={() => { const m = aRetirer; setARetirer(null); if (m) void retirer(m.lignes[0]!, m.lignes.map((l) => l.id), m.nom, m.id); }}>Retirer le menu</button>
          <button className="fd-btn fd-btn--secondary" type="button" onClick={() => setARetirer(null)}>Garder le menu</button>
        </div>
      </Fenetre>

      <Fenetre ouverte={confirmer} fermer={() => setConfirmer(false)} titre={articles > 1 ? `Envoyer ${articles} plats en cuisine${NB}?` : `Envoyer 1 plat en cuisine${NB}?`}>
        <p>Une fois envoyés, vous ne pourrez plus les modifier d’ici. Pour un changement, votre serveur s’en occupe.</p>
        <div className="fd-dialog-actions">
          <button className="fd-btn" type="button" aria-busy={encours} disabled={encours} onClick={() => void envoyer()}>{encours && <span className="fd-spinner" aria-hidden="true" />}Envoyer en cuisine</button>
          <button className="fd-btn fd-btn--secondary" type="button" onClick={() => setConfirmer(false)}>Revoir la commande</button>
        </div>
      </Fenetre>
    </>
  );
}
