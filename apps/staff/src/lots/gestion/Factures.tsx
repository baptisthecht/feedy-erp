/** Factures (A38) : la liste des factures et des avoirs, puis la fiche d'une facture (texte, suivi, avoir, envoi, fichier électronique). */
import { ecrireMontant } from "@feedy/core";
import { Check, Clock, Download, FileMinus, FileText, Mail, Search, Send, TriangleAlert, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, ErreurChamp, Fenetre, Ic, simple, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, EchecGestion, ecrireInstant, enregistrer, fuseauDe, Pages, pluriel } from "./commun";
import type { FactureDetail, FactureListe } from "./formes";

const PAR_PAGE = 25;
const ONGLETS: [string, string][] = [["", "Tout"], ["facture", "Factures"], ["avoir", "Avoirs"]];

/** L'état d'une facture, toujours avec un mot et une icône. */
function EtatFacture({ f }: { f: FactureListe }) {
  if (f.sorte === "avoir") return <span className="fd-tag"><Ic i={Undo2} />Annule la facture n° {f.corrige ?? "inconnue"}</span>;
  return (
    <span className="st-line st-line--serre">
      {f.annuleePar ? <span className="fd-tag fd-tag--warning"><Ic i={Undo2} />Annulée par l’avoir n° {f.annuleePar}</span>
        : f.payee ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Payée</span> : <span className="fd-tag fd-tag--warning"><Ic i={Clock} />À payer</span>}
      {f.envoyee && <span className="fd-tag"><Ic i={Send} />Envoyée</span>}
    </span>
  );
}
const nomDe = (f: { sorte: "facture" | "avoir"; numero: string }) => `${f.sorte === "avoir" ? "Avoir" : "Facture"} n° ${f.numero}`;

export function Factures() {
  const { base, etablissement } = useEtablissement();
  const large = useLarge();
  const [etat, recharger] = useCharge(() => api<FactureListe[]>("GET", `${base}/factures`), [base]);
  const [recherche, setRecherche] = useState("");
  const [onglet, setOnglet] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [recherche, onglet]);

  const toutes = etat.phase === "pret" ? etat.donnees : [];
  const filtrees = useMemo(() => {
    const q = simple(recherche.trim());
    return toutes.filter((f) => (!onglet || f.sorte === onglet) && (!q || simple(`${f.numero} ${f.client}`).includes(q)));
  }, [toutes, recherche, onglet]);

  if (etat.phase === "erreur") return <><Tete titre="Factures" /><EchecGestion erreur={etat.erreur} recharger={recharger} quoi="les factures" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Factures" sous="Chargement des factures" /><Attente quoi="des factures" /></>;

  const fuseau = fuseauDe(etablissement), nFactures = toutes.filter((f) => f.sorte === "facture").length, nAvoirs = toutes.length - nFactures;
  if (toutes.length === 0) return (
    <>
      <Tete titre="Factures" sous="Aucune facture pour le moment" />
      <Vide icone={FileText} pastel={5} titre="Aucune facture émise" actions={<Link className="fd-btn fd-btn--inline" to="/chiffres/additions">Voir les additions du jour</Link>}>
        Une facture se fait à partir d’une addition réglée. Ouvrez les additions dans Chiffres, puis choisissez « Facturer » sur celle de votre client.
      </Vide>
    </>
  );
  const visibles = filtrees.slice(page * PAR_PAGE, (page + 1) * PAR_PAGE);

  return (
    <>
      <Tete titre="Factures" sous={`${pluriel(nFactures, "facture", "factures")}${nAvoirs ? `, ${pluriel(nAvoirs, "avoir", "avoirs")}` : ""}`}>
        <label className="fd-sr" htmlFor="q-factures">Chercher une facture</label>
        <div className="st-search"><Ic i={Search} /><input id="q-factures" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Numéro ou client" /></div>
        <Link className="fd-btn fd-btn--small" to="/chiffres/additions"><Ic i={FileText} />Facturer une addition</Link>
      </Tete>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Sorte de document">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => setOnglet(k)}>{nom}</button>)}
      </div>

      {filtrees.length === 0 ? (
        <Vide icone={Search} pastel={5} titre={recherche.trim() ? `Aucun document pour « ${recherche.trim()} »` : "Aucun document de cette sorte"}
          actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => { setRecherche(""); setOnglet(""); }}>Tout afficher</button>}>
          Vérifiez le numéro ou le nom du client, ou affichez toutes les factures.
        </Vide>
      ) : large ? (
        <table className="fd-table st-table gs-table">
          <thead><tr><th>Numéro</th><th>Émise</th><th>Client</th><th className="is-num">Montant, toutes taxes comprises</th><th>État</th></tr></thead>
          <tbody>
            {visibles.map((f) => (
              <tr key={f.id}>
                <td><Link className="is-strong" to={`/factures/${f.id}`}>{nomDe(f)}</Link></td>
                <td className="is-soft">{ecrireInstant(f.emiseLe, fuseau)}</td>
                <td>{f.client}</td>
                <td className="is-num is-strong">{ecrireMontant(f.totalTtc)}</td>
                <td><EtatFacture f={f} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div role="list" aria-label="Factures et avoirs">
          {visibles.map((f) => (
            <div role="listitem" key={f.id}>
              <Link className="fd-row gs-row" to={`/factures/${f.id}`}>
                <span className="fd-badge" data-pastel={f.sorte === "avoir" ? 8 : 5} aria-hidden="true"><Ic i={f.sorte === "avoir" ? FileMinus : FileText} /></span>
                <span className="fd-row-main">
                  <span className="fd-row-title st-titre-souple">{nomDe(f)}</span>
                  <span className="fd-row-sub st-sub-souple">{f.client}, {ecrireInstant(f.emiseLe, fuseau).toLowerCase()}</span>
                  <EtatFacture f={f} />
                </span>
                <span className="fd-row-end">{ecrireMontant(f.totalTtc)}</span>
              </Link>
            </div>
          ))}
        </div>
      )}
      <Pages page={page} parPage={PAR_PAGE} total={filtrees.length} quoi="documents" onPage={setPage} />
    </>
  );
}

const SUIVI: Record<string, string> = { payee: "Payée", envoyee: "Envoyée", relance: "Relance envoyée" };

export function FactureFiche() {
  const { factureId = "" } = useParams();
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const [fenetre, setFenetre] = useState<null | "avoir" | "envoyer">(null);
  const [etat, recharger] = useCharge(async () => {
    const [detail, liste] = await Promise.all([api<FactureDetail>("GET", `${base}/factures/${factureId}`), api<FactureListe[]>("GET", `${base}/factures`)]);
    return { detail, liste };
  }, [base, factureId]);

  const fil = <Link to="/factures">Factures</Link>;
  if (etat.phase === "erreur") return <><Tete titre="Facture" sous={fil} /><EchecGestion erreur={etat.erreur} recharger={recharger} quoi="cette facture" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Facture" sous={fil} /><Attente quoi="de la facture" /></>;

  const d = etat.donnees.detail, liste = etat.donnees.liste, fuseau = fuseauDe(etablissement), peutEmettre = peut("factures.emettre");
  const moi = liste.find((f) => f.id === d.id), avoir = moi?.annuleePar ? liste.find((f) => f.numero === moi.annuleePar && f.sorte === "avoir") : undefined;
  const origine = d.corrige ? liste.find((f) => f.numero === d.corrige && f.sorte === "facture") : undefined;
  const titre = nomDe(d), le = d.sorte === "avoir" ? "l’avoir" : "la facture";
  const fichier = () => {
    enregistrer(new Blob([d.ubl], { type: "application/xml" }), `${d.sorte}-${d.numero}.xml`);
    dire(`Le fichier ${d.sorte}-${d.numero}.xml est téléchargé. Il n’est pas encore validé officiellement.`);
  };

  return (
    <>
      <Tete titre={titre} sous={<>{fil}, {d.client.nom}, {ecrireInstant(d.emiseLe, fuseau).toLowerCase()}</>}>
        {peutEmettre && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("envoyer")}><Ic i={Mail} />Envoyer par e-mail</button>}
        {peutEmettre && d.sorte === "facture" && !moi?.annuleePar && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("avoir")}><Ic i={Undo2} />Émettre un avoir</button>}
      </Tete>

      {moi?.annuleePar && (
        <div className="fd-banner fd-banner--warning gs-alerte">
          <Ic i={Undo2} />
          <div className="fd-banner-main"><b>Cette facture est annulée.</b><span>L’avoir n° {moi.annuleePar} la reprend à l’envers. Pour facturer de nouveau cette addition, émettez une nouvelle facture depuis Chiffres.</span></div>
          {avoir && <Link className="fd-btn fd-btn--small" to={`/factures/${avoir.id}`}>Ouvrir l’avoir</Link>}
        </div>
      )}
      {d.sorte === "avoir" && (
        <div className="fd-banner gs-alerte">
          <Ic i={Undo2} />
          <div className="fd-banner-main"><b>Cet avoir annule la facture n° {d.corrige ?? "inconnue"}.</b><span>{d.raison ? `Raison : ${d.raison}` : "Aucune raison notée."}</span></div>
          {origine && <Link className="fd-btn fd-btn--small" to={`/factures/${origine.id}`}>Ouvrir la facture</Link>}
        </div>
      )}

      <div className="st-cols st-cols--apercu">
        <section aria-label={`Texte de ${le}`}>
          <pre className="fd-card gs-facture fd-num">{d.texte}</pre>
        </section>
        <div className="st-col st-col--large">
          <section aria-label="Suivi">
            <div className="fd-section-header"><h2>Suivi</h2></div>
            {d.suivi.length === 0 ? <p className="fd-caption gs-serre">{d.sorte === "avoir" ? "Cet avoir n’a pas encore été envoyé." : "Aucun envoi ni paiement noté pour le moment."}</p> : (
              <div role="list">
                {d.suivi.map((s, i) => (
                  <div className="fd-row gs-row" role="listitem" key={i}>
                    <span className="fd-row-main">
                      <span className="fd-row-title st-titre-souple">{SUIVI[s.sorte] ?? s.sorte}{s.sorte === "envoyee" && s.detail ? ` à ${s.detail}` : ""}</span>
                      <span className="fd-row-sub st-sub-souple">{ecrireInstant(s.le, fuseau)}{s.sorte !== "envoyee" && s.detail ? `, ${s.detail.toLowerCase()}` : ""}</span>
                    </span>
                    {s.montant !== null && <span className="fd-row-end">{ecrireMontant(s.montant)}</span>}
                  </div>
                ))}
              </div>
            )}
          </section>
          <section aria-label="Fichier électronique">
            <div className="fd-section-header"><h2>Fichier électronique</h2></div>
            <div className="fd-banner fd-banner--warning gs-alerte gs-alerte--colonne">
              <Ic i={TriangleAlert} />
              <div className="fd-banner-main"><b>Pas encore validé officiellement</b><span>Ce fichier suit la structure de la norme européenne (EN 16931, profil Peppol), mais il n’est passé dans aucun validateur officiel. Ne l’utilisez pas comme facture électronique légale pour le moment.</span></div>
            </div>
            <button type="button" className="fd-btn fd-btn--small gs-apres" onClick={fichier}><Ic i={Download} />Télécharger le fichier (.xml)</button>
          </section>
        </div>
      </div>

      {fenetre === "avoir" && <EmettreAvoir facture={d} onFermer={() => setFenetre(null)} />}
      {fenetre === "envoyer" && <EnvoyerFacture facture={d} onFermer={() => setFenetre(null)} onEnvoyee={recharger} />}
    </>
  );
}

/** Un avoir annule la facture : c'est la seule façon de la corriger. La raison est obligatoire, elle figure sur l'avoir. */
function EmettreAvoir({ facture, onFermer }: { facture: FactureDetail; onFermer: () => void }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!raison.trim()) { setErreur("Indiquez pourquoi cette facture est annulée : la raison figure sur l’avoir."); return; }
    setOccupe(true);
    try {
      const a = await api<{ id: string; numero: string }>("POST", `${base}/factures/${facture.id}/avoir`, { raison: raison.trim() });
      dire(`L’avoir n° ${a.numero} est émis. La facture n° ${facture.numero} est annulée.`);
      onFermer();
      aller(`/factures/${a.id}`);
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Annuler la facture n° ${facture.numero} par un avoir ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne pas annuler</Bouton><Bouton type="submit" occupe={occupe}>Émettre l’avoir</Bouton></>}>
      <p>L’avoir reprend la facture à l’envers, pour {ecrireMontant(facture.totaux.totalTtc)}. Il prend le numéro suivant et ne se supprime pas.</p>
      <div className="fd-field">
        <label htmlFor="avoir-raison">Raison de l’annulation</label>
        <textarea className="fd-input" id="avoir-raison" value={raison} onChange={(e) => { setRaison(e.target.value); setErreur(undefined); }} aria-invalid={erreur ? true : undefined} aria-describedby="avoir-raison-e" placeholder="Erreur sur le nom de l’entreprise" autoFocus />
        <ErreurChamp id="avoir-raison-e">{erreur}</ErreurChamp>
      </div>
    </Fenetre>
  );
}

function EnvoyerFacture({ facture, onFermer, onEnvoyee }: { facture: FactureDetail; onFermer: () => void; onEnvoyee: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [email, setEmail] = useState(facture.client.email ?? "");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const quoi = facture.sorte === "avoir" ? "L’avoir" : "La facture";
  const valider = async () => {
    if (!email.trim()) { setErreur("Indiquez l’adresse e-mail du client."); return; }
    setOccupe(true);
    try {
      const r = await api<{ email: string }>("POST", `${base}/factures/${facture.id}/envoyer`, { email: email.trim() });
      await onEnvoyee();
      dire(`${quoi} n° ${facture.numero} est ${facture.sorte === "avoir" ? "parti" : "partie"} à ${r.email}.`);
      onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Envoyer ${quoi.toLowerCase()} n° ${facture.numero}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Envoyer par e-mail</Bouton></>}>
      <p>{quoi} part au nom de {facture.vendeur.nom}, avec son texte complet. L’envoi est noté dans le suivi.</p>
      <Champ id="envoi-email" libelle="Adresse e-mail du client" type="email" valeur={email} onChange={(v) => { setEmail(v); setErreur(undefined); }} erreur={erreur} autoComplete="email" autoFocus />
    </Fenetre>
  );
}
