/** Fidélité et cartes cadeaux (A15) : le programme (règle de gain, récompenses), la carte d'un client, les cartes cadeaux et leur suivi. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { Gift, Heart, Search } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Chiffre, Echec, ecrireInstant, enSaisie, entierDe, fuseauDe, NBSP, pluriel, Refus, Zone } from "./commun";
import type { CarteCadeauDetail, CarteCadeauLigne, CarteFidelite, ClientLigne, Recompense, ReglagesFidelite, SuiviCartes } from "./formes";

const ONGLETS = [["programme", "Programme"], ["clients", "Carte d’un client"], ["cartes", "Cartes cadeaux"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Fidelite() {
  const { ficheId } = useParams();
  const [onglet, setOnglet] = useState<Onglet>(ficheId ? "clients" : "programme");
  return (
    <>
      <Tete titre="Fidélité" sous="Points, tampons, récompenses et cartes cadeaux" />
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Fidélité">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setOnglet(k)}>{nom}</button>)}
      </div>
      {onglet === "programme" && <Programme />}
      {onglet === "clients" && <CarteClient ficheDepart={ficheId} />}
      {onglet === "cartes" && <CartesCadeaux />}
    </>
  );
}

// ---------- Le programme : la règle de gain, la durée de validité, les récompenses

function Programme() {
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<ReglagesFidelite>("GET", `${base}/fidelite/reglages`), [base]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="le programme de fidélité" />;
  if (etat.phase === "chargement") return <Attente quoi="du programme" lignes={3} />;
  return (
    <>
      <FormulaireProgramme r={etat.donnees} modifiable={peut("fidelite.regler")} onFait={recharger} />
      <Recompenses modifiable={peut("fidelite.regler")} mode={etat.donnees.mode} />
    </>
  );
}

function FormulaireProgramme({ r, modifiable, onFait }: { r: ReglagesFidelite; modifiable: boolean; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [s, setS] = useState({ mode: r.mode, pointsParEuro: String(r.pointsParEuro), tamponsParVisite: String(r.tamponsParVisite), visiteMinimum: enSaisie(r.visiteMinimum), validiteMois: r.validiteMois === null ? "" : String(r.validiteMois), carteValiditeMois: String(r.carteValiditeMois) });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = <K extends keyof typeof s>(k: K, v: (typeof s)[K]) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {};
    const points = entierDe(s.pointsParEuro), tampons = entierDe(s.tamponsParVisite), carte = entierDe(s.carteValiditeMois), validite = s.validiteMois.trim() === "" ? null : entierDe(s.validiteMois);
    let minimum = 0;
    if (s.mode === "points" && (points === null || points < 1 || points > 1000)) e.pointsParEuro = "Indiquez de 1 à 1 000 points par euro dépensé.";
    if (s.mode === "tampons" && (tampons === null || tampons < 1 || tampons > 10)) e.tamponsParVisite = "Indiquez de 1 à 10 tampons par visite.";
    try { minimum = s.visiteMinimum.trim() ? lireMontant(s.visiteMinimum) : 0; if (minimum < 0) throw new Error(); } catch { e.visiteMinimum = "Indiquez un montant, par exemple 15,00."; }
    if (s.validiteMois.trim() !== "" && (validite === null || validite < 1 || validite > 120)) e.validiteMois = "La validité va de 1 à 120 mois. Laissez vide pour que les points ne périment jamais.";
    if (carte === null || carte < 1 || carte > 120) e.carteValiditeMois = "La validité d’une carte cadeau va de 1 à 120 mois.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try {
      await api("PUT", `${base}/fidelite/reglages`, { mode: s.mode, ...(points !== null && { pointsParEuro: points }), ...(tampons !== null && { tamponsParVisite: tampons }), visiteMinimum: minimum, validiteMois: validite, carteValiditeMois: carte });
      await onFait(); dire("Le programme de fidélité est enregistré.");
    } catch (x) { setErreur({ autre: messageDe(x) }); } finally { setOccupe(false); }
  };
  return (
    <form className="fi-section" onSubmit={(ev) => { ev.preventDefault(); void valider(); }} noValidate>
      <fieldset className="fi-fiche st-col st-col--large" disabled={!modifiable || occupe}>
        <p className="fd-caption">Une addition réglée rapporte des points ou des tampons au client qui y est rattaché. Les plats offerts et les remises ne rapportent rien.</p>
        <div className="fi-choix" role="radiogroup" aria-label="Comment le client gagne">
          <label><input className="fd-radio" type="radio" name="mode" checked={s.mode === "points"} onChange={() => regler("mode", "points")} />Des points, selon ce qu’il dépense</label>
          <label><input className="fd-radio" type="radio" name="mode" checked={s.mode === "tampons"} onChange={() => regler("mode", "tampons")} />Des tampons, à chaque visite</label>
        </div>
        <div className="fd-form fi-champs">
          {s.mode === "points"
            ? <Champ id="fid-points" libelle="Points par euro dépensé" type="number" min={1} max={1000} inputMode="numeric" valeur={s.pointsParEuro} onChange={(v) => regler("pointsParEuro", v)} erreur={erreur.pointsParEuro} aide="Les euros entiers comptent, pas les centimes." />
            : <Champ id="fid-tampons" libelle="Tampons par visite" type="number" min={1} max={10} inputMode="numeric" valeur={s.tamponsParVisite} onChange={(v) => regler("tamponsParVisite", v)} erreur={erreur.tamponsParVisite} />}
          {s.mode === "tampons" && <Champ id="fid-minimum" libelle="Montant minimum d’une visite, en €" inputMode="decimal" valeur={s.visiteMinimum} onChange={(v) => regler("visiteMinimum", v)} erreur={erreur.visiteMinimum} aide="Une addition plus petite ne rapporte pas de tampon. 0 pour aucun minimum." />}
          <Champ id="fid-validite" libelle="Validité des points, en mois" type="number" min={1} max={120} inputMode="numeric" valeur={s.validiteMois} onChange={(v) => regler("validiteMois", v)} erreur={erreur.validiteMois} placeholder="Jamais" aide="Vide : les points ne périment pas." />
          <Champ id="fid-carte" libelle="Validité d’une carte cadeau, en mois" type="number" min={1} max={120} inputMode="numeric" valeur={s.carteValiditeMois} onChange={(v) => regler("carteValiditeMois", v)} erreur={erreur.carteValiditeMois} />
        </div>
        <Refus>{erreur.autre}</Refus>
      </fieldset>
      {modifiable ? <Bouton type="submit" classe="st-bloc" occupe={occupe}>Enregistrer le programme</Bouton> : <p className="fd-caption st-note">Votre rôle permet de lire le programme, pas de le changer.</p>}
    </form>
  );
}

function ecrireRecompense(r: Pick<Recompense, "sorte" | "valeur">) { return r.sorte === "pourcent" ? `${r.valeur}${NBSP}% de réduction` : `${ecrireMontant(r.valeur)} de réduction`; }

function Recompenses({ modifiable, mode }: { modifiable: boolean; mode: "points" | "tampons" }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<Recompense[]>("GET", `${base}/fidelite/recompenses`), [base]);
  const [ajout, setAjout] = useState(false);
  const [aRetirer, setARetirer] = useState<Recompense | null>(null);
  const unite = mode === "points" ? "points" : "tampons";
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les récompenses" />;
  if (etat.phase === "chargement") return <Attente quoi="des récompenses" lignes={2} />;
  const rs = etat.donnees;
  return (
    <section className="fi-section" aria-label="Récompenses">
      <div className="fd-section-header"><h2>Récompenses</h2>{modifiable && <Bouton classe="fd-btn--small" onClick={() => setAjout(true)}>Ajouter une récompense</Bouton>}</div>
      {rs.length === 0 ? (
        <Vide icone={Heart} pastel={3} titre="Aucune récompense"
          actions={modifiable ? <Bouton classe="fd-btn--inline" onClick={() => setAjout(true)}>Ajouter une récompense</Bouton> : undefined}>
          Une récompense est une réduction que le client obtient en dépensant ses {unite}, par exemple un dessert offert. Elle se choisit sur l’addition.
        </Vide>
      ) : (
        <div role="list">
          {rs.map((r) => (
            <div className="fd-row fi-row" role="listitem" key={r.id}>
              <span className="fd-row-main"><span className="fd-row-title">{r.nom}</span><span className="fd-row-sub">{ecrireRecompense(r)}</span></span>
              <span className="fd-row-end st-line">
                <span className="fd-tag">{pluriel(r.cout, unite === "points" ? "point" : "tampon", unite)}</span>
                {modifiable && <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setARetirer(r)}>Retirer</Bouton>}
              </span>
            </div>
          ))}
        </div>
      )}
      {ajout && <AjouterRecompense unite={unite} onFermer={() => setAjout(false)} onFait={async () => { await recharger(); dire("La récompense est ajoutée."); }} />}
      {aRetirer && <RetirerRecompense r={aRetirer} onFermer={() => setARetirer(null)} onFait={async () => { await recharger(); dire("La récompense est retirée."); }} />}
    </section>
  );
}

function AjouterRecompense({ unite, onFermer, onFait }: { unite: string; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [s, setS] = useState({ nom: "", cout: "", sorte: "montant" as "montant" | "pourcent", valeur: "" });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = <K extends keyof typeof s>(k: K, v: (typeof s)[K]) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {}, cout = entierDe(s.cout);
    let valeur = 0;
    if (!s.nom.trim()) e.nom = "Donnez un nom à cette récompense, par exemple « Un dessert offert ».";
    if (cout === null || cout < 1) e.cout = `Indiquez combien de ${unite} elle coûte.`;
    if (s.sorte === "pourcent") { const p = entierDe(s.valeur); if (p === null || p < 1 || p > 100) e.valeur = "Indiquez un pourcentage entre 1 et 100."; else valeur = p; }
    else { try { valeur = lireMontant(s.valeur); if (valeur < 1) throw new Error(); } catch { e.valeur = "Indiquez le montant de la réduction, par exemple 5,00."; } }
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try { await api("POST", `${base}/fidelite/recompenses`, { nom: s.nom.trim(), cout, sorte: s.sorte, valeur }); await onFait(); onFermer(); }
    catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter une récompense" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter la récompense</Bouton></>}>
      <div className="fd-form">
        <Champ id="rec-nom" classe="is-wide" libelle="Nom" valeur={s.nom} onChange={(v) => regler("nom", v)} erreur={erreur.nom} placeholder="Un dessert offert" autoFocus autoComplete="off" />
        <Champ id="rec-cout" libelle={`Coût, en ${unite}`} type="number" min={1} inputMode="numeric" valeur={s.cout} onChange={(v) => regler("cout", v)} erreur={erreur.cout} />
        <div className="fd-field">
          <label htmlFor="rec-sorte">Réduction</label>
          <select className="fd-input" id="rec-sorte" value={s.sorte} onChange={(e) => regler("sorte", e.target.value as "montant" | "pourcent")}>
            <option value="montant">En euros</option>
            <option value="pourcent">En pourcentage</option>
          </select>
        </div>
        <Champ id="rec-valeur" libelle={s.sorte === "pourcent" ? "Pourcentage" : "Montant, en €"} inputMode="decimal" valeur={s.valeur} onChange={(v) => regler("valeur", v)} erreur={erreur.valeur} />
      </div>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

function RetirerRecompense({ r, onFermer, onFait }: { r: Recompense; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const retirer = async () => {
    setOccupe(true);
    try { await api("DELETE", `${base}/fidelite/recompenses/${r.id}`); await onFait(); onFermer(); } catch (x) { setErreur(messageDe(x)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Retirer cette récompense" onFermer={onFermer} onValider={() => void retirer()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder la récompense</Bouton><Bouton type="submit" occupe={occupe}>Retirer la récompense</Bouton></>}>
      <p>« {r.nom} » ne sera plus proposée. Les clients qui l’ont déjà utilisée gardent leur historique.</p>
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}

// ---------- La carte d'un client

const ressembleA = (t: string) => /@/.test(t) ? "email" : /^[+\d][\d\s.()-]{5,}$/.test(t.trim()) ? "telephone" : "nom";

function CarteClient({ ficheDepart }: { ficheDepart?: string }) {
  const { base } = useEtablissement();
  const [saisie, setSaisie] = useState("");
  const [choix, setChoix] = useState<ClientLigne[] | null>(null);
  const [cherche, setCherche] = useState(false);
  const [refus, setRefus] = useState<string>();
  const [cible, setCible] = useState<{ ficheId?: string; email?: string; telephone?: string } | null>(ficheDepart ? { ficheId: ficheDepart } : null);

  const chercher = async () => {
    const t = saisie.trim();
    if (!t) { setRefus("Écrivez un nom, un e-mail ou un téléphone."); return; }
    setRefus(undefined); setChoix(null); setCible(null);
    const sorte = ressembleA(t);
    if (sorte === "email") { setCible({ email: t }); return; }
    if (sorte === "telephone") { setCible({ telephone: t }); return; }
    setCherche(true);
    try { const rs = await api<ClientLigne[]>("GET", `${base}/clients?recherche=${encodeURIComponent(t)}`); setChoix(rs); if (rs.length === 1) { setCible({ ficheId: rs[0]!.id }); setChoix(null); } }
    catch (e) { setRefus(messageDe(e)); } finally { setCherche(false); }
  };

  return (
    <section className="fi-section" aria-label="Carte d’un client">
      <form className="fi-actions" onSubmit={(e) => { e.preventDefault(); void chercher(); }} noValidate>
        <div className="fd-field fi-recherche">
          <label htmlFor="fid-recherche">Retrouver un client</label>
          <input className="fd-input" id="fid-recherche" type="search" value={saisie} onChange={(e) => { setSaisie(e.target.value); setRefus(undefined); }} placeholder="Nom, e-mail ou téléphone" autoComplete="off" />
        </div>
        <Bouton type="submit" occupe={cherche}><Ic i={Search} />Chercher la carte</Bouton>
      </form>
      <Refus>{refus}</Refus>
      {choix && choix.length === 0 && <p className="fd-caption st-note">Aucun client ne correspond. Vérifiez l’orthographe, ou cherchez avec son e-mail ou son téléphone.</p>}
      {choix && choix.length > 1 && (
        <div role="list" aria-label="Clients trouvés">
          {choix.slice(0, 20).map((c) => (
            <button type="button" className="fd-row fi-row fi-ligne-bouton" role="listitem" key={c.id} onClick={() => { setCible({ ficheId: c.id }); setChoix(null); }}>
              <span className="fd-row-main"><span className="fd-row-title">{c.nom}</span><span className="fd-row-sub">{[c.email, c.telephone].filter(Boolean).join(" · ") || "Pas de coordonnées"}</span></span>
            </button>
          ))}
        </div>
      )}
      {cible && <Carte key={JSON.stringify(cible)} cible={cible} />}
      {!cible && !choix && <p className="fd-caption st-note">Le solde, les récompenses disponibles et l’historique d’un client s’affichent ici.</p>}
    </section>
  );
}

function Carte({ cible }: { cible: { ficheId?: string; email?: string; telephone?: string } }) {
  const { base, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const q = new URLSearchParams(Object.entries(cible).filter(([, v]) => v) as [string, string][]).toString();
  const [etat, recharger] = useCharge(() => api<CarteFidelite>("GET", `${base}/fidelite/carte?${q}`), [base, q]);
  if (etat.phase === "chargement") return <Attente quoi="de la carte" lignes={3} />;
  if (etat.phase === "erreur") {
    if (etat.erreur.statut === 404) return <Vide icone={Search} pastel={6} titre="Client introuvable">Aucune fiche ne correspond. Vérifiez l’e-mail ou le téléphone, ou cherchez par nom : un client n’a une carte que s’il a une fiche.</Vide>;
    return <Echec erreur={etat.erreur} recharger={recharger} quoi="la carte de ce client" />;
  }
  const c = etat.donnees, unite = c.mode === "points" ? "points" : "tampons";
  return (
    <div className="st-col st-col--large fi-section">
      <div>
        <h2 className="fd-card-title">{c.nom}</h2>
        <div className="fi-chiffres">
          <Chiffre nom={c.mode === "points" ? "Points" : "Tampons"} valeur={c.solde.toLocaleString("fr-FR")}
            aide={c.periment ? `${pluriel(c.periment.points, c.mode === "points" ? "point périme" : "tampon périme", `${unite} périment`)} le ${ecrireInstant(c.periment.le, fuseau).split(" à ")[0]}` : undefined} />
          <Chiffre nom="Récompenses accessibles" valeur={c.recompenses.filter((r) => r.disponible).length} aide={`sur ${c.recompenses.length}`} />
        </div>
      </div>
      <section aria-label="Récompenses">
        <div className="fd-section-header"><h3>Récompenses</h3></div>
        {c.recompenses.length === 0 ? <p className="fd-caption">Aucune récompense n’est encore définie dans l’onglet Programme.</p> : (
          <div role="list">{c.recompenses.map((r) => (
            <div className="fd-row fi-row" role="listitem" key={r.id}>
              <span className="fd-row-main"><span className="fd-row-title">{r.nom}</span><span className="fd-row-sub">{pluriel(r.cout, unite === "points" ? "point" : "tampon", unite)}</span></span>
              <span className="fd-row-end">{r.disponible ? <span className="fd-status fd-status--positive">Disponible</span> : <span className="fd-status">Il manque {r.cout - c.solde}{NBSP}{unite}</span>}</span>
            </div>
          ))}</div>
        )}
        <p className="fd-caption st-note">Pour utiliser une récompense, rattachez le client à son addition : la réduction s’y applique.</p>
      </section>
      <section aria-label="Historique">
        <div className="fd-section-header"><h3>Historique</h3></div>
        {c.historique.length === 0 ? <p className="fd-caption">Pas encore de mouvement : le premier arrive avec la prochaine addition réglée.</p> : (
          <div role="list">{c.historique.slice(0, 50).map((h, i) => (
            <div className="fd-row fi-row" role="listitem" key={i}>
              <span className="fd-row-main"><span className="fd-row-title">{h.libelle}</span><span className="fd-row-sub">{ecrireInstant(h.le, fuseau)}</span></span>
              <span className="fd-row-end"><b className="fd-num">{h.points > 0 ? "+" : "−"}{NBSP}{Math.abs(h.points).toLocaleString("fr-FR")}</b></span>
            </div>
          ))}</div>
        )}
      </section>
      <Anniversaire ficheId={c.ficheId} />
    </div>
  );
}

/** Le jour et le mois de naissance, jamais l'année : ils servent aux campagnes d'anniversaire. Le serveur ne rend pas la date déjà notée. */
function Anniversaire({ ficheId }: { ficheId: string }) {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [jour, setJour] = useState(""), [mois, setMois] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  if (!peut("campagnes.ecrire")) return null;
  const noter = async () => {
    const j = entierDe(jour), m = entierDe(mois);
    if (j === null || m === null) { setErreur("Indiquez le jour et le mois de l’anniversaire."); return; }
    setOccupe(true);
    try { await api("PUT", `${base}/clients/${ficheId}/anniversaire`, { mois: m, jour: j }); dire("L’anniversaire est noté."); setErreur(undefined); }
    catch (e) { setErreur(messageDe(e)); } finally { setOccupe(false); }
  };
  const retirer = async () => {
    setOccupe(true);
    try { await api("DELETE", `${base}/clients/${ficheId}/anniversaire`); dire("L’anniversaire est retiré."); setErreur(undefined); }
    catch (e) { setErreur(messageDe(e)); } finally { setOccupe(false); }
  };
  return (
    <section aria-label="Anniversaire">
      <div className="fd-section-header"><h3>Anniversaire</h3></div>
      <p className="fd-caption">Le jour et le mois suffisent, sans l’année. Ils servent aux campagnes d’anniversaire.</p>
      <form className="fi-actions" onSubmit={(e) => { e.preventDefault(); void noter(); }} noValidate>
        <Champ id="ann-jour" classe="fi-court" libelle="Jour" type="number" min={1} max={31} inputMode="numeric" valeur={jour} onChange={(v) => { setJour(v); setErreur(undefined); }} />
        <Champ id="ann-mois" classe="fi-court" libelle="Mois" type="number" min={1} max={12} inputMode="numeric" valeur={mois} onChange={(v) => { setMois(v); setErreur(undefined); }} />
        <Bouton type="submit" occupe={occupe}>Noter l’anniversaire</Bouton>
        <Bouton classe="fd-btn--secondary" occupe={occupe} onClick={() => void retirer()}>Retirer l’anniversaire</Bouton>
      </form>
      <Refus>{erreur}</Refus>
    </section>
  );
}

// ---------- Les cartes cadeaux

const ETATS_CARTE = { active: ["Valable", "fd-status--positive"], expiree: ["Expirée", "fd-status--warning"], annulee: ["Annulée", "fd-status--alert"] } as const;

function CartesCadeaux() {
  const { base, peut, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const [etat, recharger] = useCharge(async () => {
    const [cartes, suivi] = await Promise.all([api<CarteCadeauLigne[]>("GET", `${base}/cartes-cadeaux`), api<SuiviCartes>("GET", `${base}/cartes-cadeaux-suivi`)]);
    return { cartes, suivi };
  }, [base]);
  const [vente, setVente] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const dire = useDire();
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les cartes cadeaux" />;
  if (etat.phase === "chargement") return <Attente quoi="des cartes cadeaux" />;
  const { cartes, suivi } = etat.donnees;
  return (
    <section className="fi-section" aria-label="Cartes cadeaux">
      <div className="fi-chiffres">
        <Chiffre nom="À servir en repas" valeur={ecrireMontant(suivi.encours)} aide="Solde des cartes encore valables" />
        <Chiffre nom="Vendues" valeur={ecrireMontant(suivi.vendues)} aide={pluriel(suivi.nombreVendues, "carte", "cartes")} />
        <Chiffre nom="Dépensées" valeur={ecrireMontant(suivi.utilisees)} />
        <Chiffre nom="Non dépensées à temps" valeur={ecrireMontant(suivi.expirees)} aide="Cartes expirées" />
      </div>
      <p className="fd-caption st-note">Ces montants ne sont pas du chiffre d’affaires : il naît quand une carte paie une addition.</p>
      <div className="fd-section-header fi-section"><h2>Cartes</h2>{peut("fidelite.cartes-cadeaux") && <Bouton classe="fd-btn--small" onClick={() => setVente(true)}><Ic i={Gift} />Vendre une carte</Bouton>}</div>
      {cartes.length === 0 ? (
        <Vide icone={Gift} pastel={5} titre="Aucune carte cadeau vendue"
          actions={peut("fidelite.cartes-cadeaux") ? <Bouton classe="fd-btn--inline" onClick={() => setVente(true)}>Vendre une carte</Bouton> : undefined}>
          Vendez une carte au comptoir : Feedy crée le code et l’envoie par e-mail. Les cartes achetées en ligne apparaissent ici une fois payées.
        </Vide>
      ) : (
        <div role="list">
          {cartes.map((c) => {
            const [mot, classe] = ETATS_CARTE[c.etat];
            return (
              <button type="button" className="fd-row fi-row fi-ligne-bouton" role="listitem" key={c.id} onClick={() => setDetail(c.id)}>
                <span className="fd-row-main">
                  <span className="fd-row-title"><span className="fi-code">{c.code}</span></span>
                  <span className="fd-row-sub">{c.destinataire ? `Pour ${c.destinataire}` : c.acheteur ? `Acheteur : ${c.acheteur}` : "Sans nom"} · jusqu’au {ecrireInstant(c.expireLe, fuseau).split(" à ")[0]}</span>
                </span>
                <span className="fd-row-end st-col fi-fin">
                  <b className="fd-num">{ecrireMontant(c.solde)}</b>
                  <span className="fd-caption">sur {ecrireMontant(c.valeur)}</span>
                  <span className={`fd-status ${classe}`}>{mot}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      {vente && <VendreCarte onFermer={() => setVente(false)} onFait={async (code) => { await recharger(); dire(`La carte ${code} est vendue. Le code part par e-mail si une adresse est indiquée.`); }} />}
      {detail && <DetailCarte id={detail} onFermer={() => setDetail(null)} onChange={recharger} />}
    </section>
  );
}

function VendreCarte({ onFermer, onFait }: { onFermer: () => void; onFait: (code: string) => Promise<void> }) {
  const { base } = useEtablissement();
  const [s, setS] = useState({ valeur: "", acheteurNom: "", acheteurEmail: "", destinataireNom: "", destinataireEmail: "", message: "" });
  const [erreur, setErreur] = useState<Partial<Record<keyof typeof s | "autre", string>>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = (k: keyof typeof s, v: string) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    let valeur = 0;
    try { valeur = lireMontant(s.valeur); } catch { setErreur({ valeur: "Indiquez le montant de la carte, par exemple 50,00." }); return; }
    if (valeur < 500 || valeur > 50_000) { setErreur({ valeur: "Une carte vaut de 5,00 € à 500,00 €." }); return; }
    setOccupe(true);
    try {
      const r = await api<{ code: string }>("POST", `${base}/cartes-cadeaux`, { valeur, acheteurNom: s.acheteurNom.trim() || null, acheteurEmail: s.acheteurEmail.trim() || null, destinataireNom: s.destinataireNom.trim() || null, destinataireEmail: s.destinataireEmail.trim() || null, message: s.message.trim() || null });
      await onFait(r.code); onFermer();
    } catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre="Vendre une carte cadeau" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Vendre la carte</Bouton></>}>
      <p className="fd-caption">Encaissez le montant à la caisse du restaurant : Feedy crée la carte et envoie son code.</p>
      <div className="fd-form">
        <Champ id="cc-valeur" libelle="Montant, en €" inputMode="decimal" valeur={s.valeur} onChange={(v) => regler("valeur", v)} erreur={erreur.valeur} autoFocus />
        <Champ id="cc-acheteur" libelle="Nom de l’acheteur" valeur={s.acheteurNom} onChange={(v) => regler("acheteurNom", v)} autoComplete="off" />
        <Champ id="cc-acheteur-mail" libelle="E-mail de l’acheteur" type="email" valeur={s.acheteurEmail} onChange={(v) => regler("acheteurEmail", v)} autoComplete="off" />
        <Champ id="cc-dest" libelle="Nom du destinataire" valeur={s.destinataireNom} onChange={(v) => regler("destinataireNom", v)} autoComplete="off" />
        <Champ id="cc-dest-mail" libelle="E-mail du destinataire" type="email" valeur={s.destinataireEmail} onChange={(v) => regler("destinataireEmail", v)} autoComplete="off" />
        <Zone id="cc-message" classe="is-wide" libelle="Message" valeur={s.message} onChange={(v) => regler("message", v)} aide="Facultatif. Il figure dans l’e-mail du destinataire." />
      </div>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

function DetailCarte({ id, onFermer, onChange }: { id: string; onFermer: () => void; onChange: () => Promise<void> }) {
  const { base, peut, etablissement } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<CarteCadeauDetail>("GET", `${base}/cartes-cadeaux/${id}`), [base, id]);
  const [raison, setRaison] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const c = etat.phase === "pret" ? etat.donnees : null;
  const annuler = async () => {
    if (!raison?.trim()) { setErreur("Indiquez pourquoi cette carte est annulée."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/cartes-cadeaux/${id}/annuler`, { raison: raison.trim() }); await onChange(); await recharger(); dire("La carte est annulée."); setRaison(null); setErreur(undefined); }
    catch (e) { setErreur(messageDe(e)); } finally { setOccupe(false); }
  };
  const LIBELLES: Record<string, string> = { achat: "Achat", utilisation: "Dépense sur une addition", annulation: "Annulation" };
  return (
    <Fenetre titre="Carte cadeau" onFermer={onFermer} onValider={() => { if (raison !== null) void annuler(); else onFermer(); }}
      actions={<>
        {c && c.etat === "active" && peut("fidelite.cartes-cadeaux") && raison === null && <Bouton classe="fd-btn--secondary" onClick={() => setRaison("")}>Annuler la carte</Bouton>}
        {raison !== null ? <><Bouton classe="fd-btn--secondary" onClick={() => { setRaison(null); setErreur(undefined); }}>Garder la carte</Bouton><Bouton type="submit" occupe={occupe}>Annuler la carte</Bouton></> : <Bouton type="submit">Fermer</Bouton>}
      </>}>
      {etat.phase === "chargement" && <p className="fd-caption" role="status">Chargement de la carte…</p>}
      {etat.phase === "erreur" && <Refus>{etat.erreur.message}</Refus>}
      {c && (
        <div className="st-col">
          <div className="fi-chiffres">
            <Chiffre nom="Code" valeur={<span className="fi-code">{c.code}</span>} />
            <Chiffre nom="Solde" valeur={ecrireMontant(c.solde)} aide={`sur ${ecrireMontant(c.valeur)}`} />
          </div>
          <p className="fd-caption">Valable jusqu’au {ecrireInstant(c.expireLe, fuseau).split(" à ")[0]}.{c.acheteur ? ` Acheteur : ${c.acheteur}.` : ""}{c.destinataire ? ` Destinataire : ${c.destinataire}.` : ""}</p>
          {c.message && <p className="fi-texte">{c.message}</p>}
          <div role="list" aria-label="Mouvements">{c.mouvements.map((m, i) => (
            <div className="fd-row fi-row" role="listitem" key={i}>
              <span className="fd-row-main"><span className="fd-row-title">{LIBELLES[m.sorte] ?? m.sorte}</span><span className="fd-row-sub">{ecrireInstant(m.le, fuseau)}</span></span>
              <span className="fd-row-end"><b className="fd-num">{ecrireMontant(m.montant)}</b></span>
            </div>
          ))}</div>
          {raison !== null && <Zone id="cc-raison" libelle="Pourquoi annuler cette carte ?" valeur={raison} onChange={(v) => { setRaison(v); setErreur(undefined); }} aide="Le solde restant est retiré. La carte ne sert plus et rien ne s’efface de son historique." autoFocus />}
          <Refus>{erreur}</Refus>
        </div>
      )}
    </Fenetre>
  );
}
