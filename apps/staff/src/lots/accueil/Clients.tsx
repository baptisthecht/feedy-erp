/** Clients (A33) : le fichier. Une recherche et une liste ; chaque ligne ouvre la fiche. */
import { Plus, Search, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { EchecAccueil, Refus, Signaux, Zone } from "./commun";
import { type ClientLigne, type FicheSaisie, initiales, ouRien, pastelDe, pluriel } from "./formes";

const PROPOSEES = ["Habitué", "Client à soigner", "Professionnel"];

export function Clients() {
  const { base, peut } = useEtablissement();
  const aller = useNavigate();
  const dire = useDire();
  const [saisie, setSaisie] = useState("");
  const [recherche, setRecherche] = useState("");
  const [creer, setCreer] = useState<string | null>(null);
  // on attend la fin de la frappe avant de chercher
  useEffect(() => { const m = setTimeout(() => setRecherche(saisie.trim()), 250); return () => clearTimeout(m); }, [saisie]);
  const [etat, recharger] = useCharge(() => api<ClientLigne[]>("GET", `${base}/clients${recherche ? `?recherche=${encodeURIComponent(recherche)}` : ""}`), [base, recherche]);
  const peutModifier = peut("clients.modifier");

  if (etat.phase === "erreur") return <><Tete titre="Clients" /><EchecAccueil erreur={etat.erreur} recharger={recharger} /></>;
  const clients = etat.phase === "pret" ? etat.donnees : [];
  const sous = etat.phase === "chargement" ? "Chargement des fiches" : recherche ? `${pluriel(clients.length, "fiche trouvée", "fiches trouvées")} pour « ${recherche} »`
    : clients.length === 0 ? "Aucune fiche pour le moment" : clients.length >= 100 ? "Les 100 premières fiches" : pluriel(clients.length, "fiche", "fiches");
  const fenetre = creer !== null && <FenetreFiche nomPropose={creer} onFermer={() => setCreer(null)} onFaite={(id) => { dire("La fiche est créée."); aller(`/clients/${id}`); }} />;

  if (etat.phase === "pret" && clients.length === 0 && !recherche) return (
    <>
      <Tete titre="Clients" sous={sous} />
      <Vide icone={Users} pastel={4} titre="Votre fichier clients est vide"
        actions={peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setCreer("")}><Ic i={Plus} />Ajouter un client</button>}>
        Une fiche se crée toute seule à chaque réservation ou inscription dans la file qui donne un e-mail ou un téléphone. Vous pouvez aussi en ajouter une à la main.
      </Vide>
      {fenetre}
    </>
  );

  return (
    <>
      <Tete titre="Clients" sous={sous}>
        <label className="fd-sr" htmlFor="ac-q">Chercher un client</label>
        <div className="st-search ac-search"><Ic i={Search} /><input id="ac-q" type="search" value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="Nom, téléphone ou e-mail" /></div>
        {peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setCreer("")}><Ic i={Plus} />Ajouter un client</button>}
      </Tete>

      {etat.phase === "chargement" ? (
        <div className="st-bloc" role="status" aria-label="Chargement des fiches">
          {[0, 1, 2, 3, 4].map((n) => (
            <div className="fd-row" key={n} aria-hidden="true">
              <span className="fd-skeleton fd-skeleton--badge" />
              <span className="fd-row-main st-col ac-serre"><span className="fd-skeleton fd-skeleton--text ac-w40" /><span className="fd-skeleton fd-skeleton--text ac-w60" /></span>
            </div>
          ))}
        </div>
      ) : clients.length === 0 ? (
        <Vide icone={Search} pastel={5} titre={`Aucun client pour « ${recherche} »`}
          actions={<>
            <button type="button" className="fd-btn fd-btn--small" onClick={() => setSaisie("")}>Effacer la recherche</button>
            {peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setCreer(/\d{3}|@/.test(recherche) ? "" : recherche)}><Ic i={Plus} />Ajouter ce client</button>}
          </>}>
          Vérifiez l’orthographe, essayez son téléphone ou son e-mail, ou ajoutez sa fiche.
        </Vide>
      ) : (
        <>
          <div className="st-bloc" role="list" aria-label="Clients">
            {clients.map((c) => (
              <div role="listitem" key={c.id}>
                <Link className="fd-row ac-ligne" to={`/clients/${c.id}`}>
                  <span className="fd-avatar" data-pastel={pastelDe(c.nom)} aria-hidden="true">{initiales(c.nom)}</span>
                  <span className="fd-row-main">
                    <span className="fd-row-title ac-souple">{c.nom || "Sans nom"}{c.etiquettes.map((e) => <span className="fd-tag" key={e}>{e}</span>)}</span>
                    <span className="fd-row-sub ac-souple">{[c.telephone, c.email].filter(Boolean).join(", ") || "Sans coordonnées"}</span>
                    <Signaux client={c} />
                  </span>
                  <span className="fd-row-end">{c.visites === 0 ? "Pas encore venu" : pluriel(c.visites, "visite", "visites")}</span>
                </Link>
              </div>
            ))}
          </div>
          {!recherche && clients.length >= 100 && <p className="fd-caption st-note">Seules les 100 premières fiches s’affichent. Cherchez un nom, un téléphone ou un e-mail pour trouver les autres.</p>}
        </>
      )}
      {fenetre}
    </>
  );
}

/** Créer une fiche, ou la modifier. Si la personne a déjà une fiche, on le dit et on propose de l'ouvrir. */
export function FenetreFiche({ fiche, nomPropose = "", onFermer, onFaite }: { fiche?: ClientLigne; nomPropose?: string; onFermer: () => void; onFaite: (id: string) => void }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState(fiche?.nom ?? nomPropose);
  const [telephone, setTelephone] = useState(fiche?.telephone ?? "");
  const [email, setEmail] = useState(fiche?.email ?? "");
  const [allergies, setAllergies] = useState(fiche?.allergies ?? "");
  const [preferences, setPreferences] = useState(fiche?.preferences ?? "");
  const [etiquettes, setEtiquettes] = useState<string[]>(fiche?.etiquettes ?? []);
  const [nouvelle, setNouvelle] = useState("");
  const [erreurNom, setErreurNom] = useState<string>();
  const [refus, setRefus] = useState<{ message: string; ficheId?: string } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const basculer = (e: string) => setEtiquettes((xs) => (xs.includes(e) ? xs.filter((x) => x !== e) : [...xs, e]));
  const ajouter = () => { const e = nouvelle.trim(); if (e && !etiquettes.includes(e)) setEtiquettes([...etiquettes, e]); setNouvelle(""); };

  const valider = async () => {
    if (!nom.trim()) { setErreurNom("Donnez un nom à ce client."); document.getElementById("ac-c-nom")?.focus(); return; }
    const corps: FicheSaisie = { nom: nom.trim(), telephone: ouRien(telephone), email: ouRien(email), allergies: ouRien(allergies), preferences: ouRien(preferences), etiquettes: [...etiquettes, ...(nouvelle.trim() && !etiquettes.includes(nouvelle.trim()) ? [nouvelle.trim()] : [])] };
    setOccupe(true); setRefus(null);
    try {
      if (fiche) { await api("PATCH", `${base}/clients/${fiche.id}`, corps); onFaite(fiche.id); }
      else onFaite((await api<{ id: string }>("POST", `${base}/clients`, corps)).id);
    } catch (e) {
      const autre = e instanceof ErreurApi && e.code === "fiche-en-double" && typeof e.detail?.ficheId === "string" ? e.detail.ficheId : undefined;
      setRefus({ message: messageDe(e), ficheId: autre }); setOccupe(false);
    }
  };

  return (
    <Fenetre titre={fiche ? "Modifier la fiche" : "Ajouter un client"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{fiche ? "Enregistrer" : "Créer la fiche"}</Bouton></>}>
      <Champ id="ac-c-nom" libelle="Nom" valeur={nom} onChange={(v) => { setNom(v); setErreurNom(undefined); }} erreur={erreurNom} autoComplete="off" autoFocus={!fiche} />
      <div className="ac-duo">
        <Champ id="ac-c-tel" libelle="Téléphone" type="tel" inputMode="tel" valeur={telephone} onChange={setTelephone} autoComplete="off" />
        <Champ id="ac-c-email" libelle="E-mail" type="email" inputMode="email" valeur={email} onChange={setEmail} autoComplete="off" />
      </div>
      <Zone id="ac-c-allergies" libelle="Allergies" valeur={allergies} onChange={setAllergies} rows={2} aide="Elles sont rappelées à la réservation et à l’arrivée du client." />
      <Zone id="ac-c-preferences" libelle="Préférences" valeur={preferences} onChange={setPreferences} rows={2} placeholder="Table près de la fenêtre, eau pétillante" />
      <div className="fd-field">
        <span className="fd-field-label" id="ac-c-etiquettes">Étiquettes</span>
        <div className="fd-pills" role="group" aria-labelledby="ac-c-etiquettes">
          {[...new Set([...PROPOSEES, ...etiquettes])].map((e) => <button type="button" className="fd-pill st-cible" key={e} aria-pressed={etiquettes.includes(e)} onClick={() => basculer(e)}>{e}</button>)}
        </div>
        <div className="st-line ac-etiquette">
          <label className="fd-sr" htmlFor="ac-c-etiquette">Autre étiquette</label>
          <input className="fd-input" id="ac-c-etiquette" value={nouvelle} maxLength={40} onChange={(e) => setNouvelle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouter(); } }} placeholder="Autre étiquette" autoComplete="off" />
          <button type="button" className="fd-btn fd-btn--small" disabled={!nouvelle.trim()} onClick={ajouter}><Ic i={Plus} />Ajouter</button>
        </div>
      </div>
      {refus && <Refus>{refus.message}{refus.ficheId && <> <Link className="st-lien" to={`/clients/${refus.ficheId}`} onClick={onFermer}>Ouvrir cette fiche</Link></>}</Refus>}
    </Fenetre>
  );
}
