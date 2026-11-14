/** Écran 18 : le matériel. Les appareils du restaurant, rangés par sorte, avec leur état en mots et ce qu'il faut vérifier. */
import { Check, Clock, Copy, CreditCard, type LucideIcon, Monitor, Plus, Printer, Router, Smartphone, Tablet, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { api, type Appareil, ErreurApi, messageDe, type SorteAppareil, type UsageImprimante } from "../../api";
import { Bouton, Champ, Fenetre, Ic, minuscule, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Echec, Vide } from "../Tete";
import { Cadre, Confirmer, ecrireMoment, POSTES, Squelette } from "./commun";

const SORTES: Record<SorteAppareil, { nom: string; icone: LucideIcon; pastel: number }> = {
  imprimante: { nom: "Imprimante", icone: Printer, pastel: 5 },
  "ecran-cuisine": { nom: "Écran de cuisine", icone: Monitor, pastel: 4 },
  tablette: { nom: "Tablette", icone: Tablet, pastel: 2 },
  telephone: { nom: "Téléphone", icone: Smartphone, pastel: 2 },
  terminal: { nom: "Terminal de paiement", icone: CreditCard, pastel: 7 },
};
const GROUPES: { titre: string; sortes: SorteAppareil[] }[] = [
  { titre: "Imprimantes", sortes: ["imprimante"] }, { titre: "Écrans de cuisine", sortes: ["ecran-cuisine"] },
  { titre: "Tablettes et téléphones", sortes: ["tablette", "telephone"] }, { titre: "Terminaux de paiement", sortes: ["terminal"] },
];
const USAGES: [UsageImprimante, string][] = [["tickets", "Tickets et additions"], ["bons-cuisine", "Bons de cuisine"], ["bons-bar", "Bons du bar"]];
const nomPostes = (cles: string[]) => cles.map((c) => POSTES.find(([cle]) => cle === c)?.[1] ?? c);

/** Ce que fait l'appareil, puis ce qu'on sait de sa présence. */
function detail(a: Appareil): string {
  const quoi = a.sorte === "imprimante" ? USAGES.find(([u]) => u === a.usage)?.[1] ?? "Imprimante" : SORTES[a.sorte].nom;
  const postes = a.postes.length ? `Postes : ${nomPostes(a.postes).map(minuscule).join(", ")}.` : a.usage === "tickets" || (a.sorte !== "imprimante" && a.sorte !== "ecran-cuisine") ? "" : "Tous les postes.";
  const presence = a.etat === "jamais-connecte" ? "Son code n’a pas encore été saisi dans l’appareil." : a.etat === "hors-ligne" ? `Ne répond plus${a.vuLe ? ` depuis ${minuscule(ecrireMoment(a.vuLe))}` : ""}.` : a.vuLe ? `Vu ${minuscule(ecrireMoment(a.vuLe))}.` : "";
  return [`${quoi}.`, postes, presence, a.aVerifier ?? ""].filter(Boolean).join(" ");
}
function Etat({ a }: { a: Appareil }) {
  if (a.etat === "en-ligne") return <span className="fd-tag fd-tag--positive"><Ic i={Check} />En ligne</span>;
  if (a.etat === "hors-ligne") return <span className="fd-tag fd-tag--alert"><Ic i={TriangleAlert} />Hors ligne</span>;
  return <span className="fd-tag fd-tag--warning"><Ic i={Clock} />Jamais connecté</span>;
}

export function Materiel() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [charge, recharger] = useCharge(() => api<Appareil[]>("GET", `${base}/appareils`), [base]);
  const [fenetre, setFenetre] = useState<null | { sorte: "ajouter" } | { sorte: "jeton"; nom: string; jeton: string } | { sorte: "retirer"; appareil: Appareil } | { sorte: "regler"; appareil: Appareil }>(null);
  const [enCours, setEnCours] = useState<string | null>(null);
  const [reessai, setReessai] = useState(false);
  const peutGerer = peut("materiel.gerer");

  if (charge.phase === "erreur") return <Cadre onglet="materiel" titre="Matériel"><Echec erreur={charge.erreur} recharger={recharger} /></Cadre>;
  if (charge.phase === "chargement") return <Cadre onglet="materiel" titre="Matériel"><Squelette quoi="de vos appareils" /></Cadre>;

  const appareils = charge.donnees;
  const muettes = appareils.filter((a) => a.sorte === "imprimante" && a.etat === "hors-ligne");
  const ajouter = peutGerer && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setFenetre({ sorte: "ajouter" })}><Ic i={Plus} />Ajouter un appareil</button>;

  const tester = async (a: Appareil) => {
    setEnCours(a.id);
    try {
      await api("POST", `${base}/appareils/${a.id}/tester`);
      await recharger();
      dire(a.etat === "en-ligne" ? `Un essai est envoyé à « ${a.nom} ». Il s’imprime dans un instant.` : `Un essai attend « ${a.nom} ». Il s’imprimera dès qu’elle répondra.`);
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setEnCours(null); }
  };
  const reessayer = async () => { setReessai(true); await recharger(); setReessai(false); };

  return (
    <Cadre onglet="materiel" titre="Matériel" actions={ajouter}>
      {muettes.map((a) => (
        <div className="fd-banner fd-banner--alert st-banner" role="alert" key={a.id}>
          <Ic i={TriangleAlert} />
          <div className="fd-banner-main"><b>« {a.nom} » ne répond plus.</b><span>{a.aVerifier}</span></div>
          <Bouton classe="fd-btn--small" occupe={reessai} onClick={() => void reessayer()}>Réessayer</Bouton>
        </div>
      ))}
      {appareils.length === 0 ? (
        <Vide icone={Router} pastel={5} titre="Aucun appareil pour l’instant" actions={ajouter}>
          Ajoutez vos imprimantes, vos écrans de cuisine, vos tablettes : Feedy vous dira lesquels répondent, et quoi vérifier quand l’un se tait.
        </Vide>
      ) : (
        <div className="st-cols st-cols--deux">
          {GROUPES.map((g) => {
            const liste = appareils.filter((a) => g.sortes.includes(a.sorte));
            if (!liste.length) return null;
            return (
              <div key={g.titre}>
                <div className="fd-section-header"><h2>{g.titre}</h2><span className="fd-caption">{liste.length} {liste.length > 1 ? "appareils" : "appareil"}</span></div>
                <div role="list" aria-label={g.titre}>
                  {liste.map((a) => (
                    <div className="fd-row st-ing" role="listitem" key={a.id}>
                      <span className="fd-badge" data-pastel={a.etat === "hors-ligne" ? 6 : SORTES[a.sorte].pastel} aria-hidden="true"><Ic i={SORTES[a.sorte].icone} /></span>
                      <span className="fd-row-main">
                        <span className="fd-row-title st-titre-souple">{a.nom} <Etat a={a} /></span>
                        <span className="fd-row-sub">{detail(a)}</span>
                      </span>
                      {peutGerer && (
                        <span className="st-line">
                          {a.sorte === "imprimante" && <Bouton classe="fd-btn--small" occupe={enCours === a.id} disabled={enCours !== null} onClick={() => void tester(a)} aria-label={`Tester ${a.nom}`}>Tester</Bouton>}
                          <button type="button" className="fd-btn fd-btn--small" aria-label={`Régler ${a.nom}`} onClick={() => setFenetre({ sorte: "regler", appareil: a })}>Régler</button>
                          <button type="button" className="fd-btn fd-btn--small st-btn-nu" aria-label={`Retirer ${a.nom}`} data-tip="Retirer" onClick={() => setFenetre({ sorte: "retirer", appareil: a })}><Ic i={Trash2} /></button>
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {fenetre?.sorte === "ajouter" && (
        <FenetreAjouter onFermer={() => setFenetre(null)} fait={async (nom, jeton) => { await recharger(); setFenetre({ sorte: "jeton", nom, jeton }); }} />
      )}
      {fenetre?.sorte === "regler" && (
        <FenetreRegler appareil={fenetre.appareil} onFermer={() => setFenetre(null)} fait={async (nom) => { await recharger(); dire(`Les réglages de « ${nom} » sont enregistrés.`); }} />
      )}
      {fenetre?.sorte === "jeton" && <FenetreJeton nom={fenetre.nom} jeton={fenetre.jeton} onFermer={() => setFenetre(null)} />}
      {fenetre?.sorte === "retirer" && (
        <Confirmer titre={`Retirer « ${fenetre.appareil.nom} » ?`} bouton="Retirer l’appareil" onFermer={() => setFenetre(null)}
          faire={async () => { await api("DELETE", `${base}/appareils/${fenetre.appareil.id}`); await recharger(); dire(`« ${fenetre.appareil.nom} » est retiré de vos appareils.`); }}>
          L’appareil ne recevra plus rien de Feedy. Pour le relier à nouveau, il faudra l’ajouter et saisir un nouveau code.
        </Confirmer>
      )}
    </Cadre>
  );
}

/** « Ajouter un appareil » : sa sorte, son nom, et pour une imprimante ce qu'elle imprime. */
function FenetreAjouter({ fait, onFermer }: { fait: (nom: string, jeton: string) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [sorte, setSorte] = useState<SorteAppareil>("imprimante");
  const [nom, setNom] = useState("");
  const [usage, setUsage] = useState<UsageImprimante>("tickets");
  const [postes, setPostes] = useState<string[]>([]);
  const [erreurs, setErreurs] = useState<{ nom?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const avecPostes = sorte === "ecran-cuisine" || (sorte === "imprimante" && usage !== "tickets");
  const feminin = sorte === "imprimante" || sorte === "tablette";
  const valider = async () => {
    if (!nom.trim()) { setErreurs({ nom: "Donnez un nom à l’appareil, par exemple « Imprimante de la cuisine »." }); return; }
    setOccupe(true);
    try {
      const { jeton } = await api<{ id: string; jeton: string }>("POST", `${base}/appareils`, { nom: nom.trim(), sorte, ...(sorte === "imprimante" && { usage }), postes: avecPostes ? postes : [] });
      await fait(nom.trim(), jeton);
    } catch (e) {
      const c = e instanceof ErreurApi ? e.code : "";
      setErreurs(c === "nom-manquant" || c === "nom-pris" ? { nom: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };
  return (
    <Fenetre titre="Ajouter un appareil" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter l’appareil</Bouton></>}>
      <div>
        <div className="fd-label st-bloc-titre" id="ap-sorte">Quel appareil ?</div>
        <div className="fd-pills" role="group" aria-labelledby="ap-sorte">
          {(Object.keys(SORTES) as SorteAppareil[]).map((x) => <button type="button" className="fd-pill st-cible" key={x} aria-pressed={sorte === x} onClick={() => setSorte(x)}>{SORTES[x].nom}</button>)}
        </div>
      </div>
      <Champ id="ap-nom" libelle="Comment l’appeler ?" valeur={nom} onChange={(v) => { setNom(v); setErreurs({}); }} erreur={erreurs.nom} autoComplete="off"
        placeholder={sorte === "imprimante" ? "Ex. Imprimante du bar" : sorte === "ecran-cuisine" ? "Ex. Écran du passe" : sorte === "tablette" ? "Ex. Tablette de la salle" : sorte === "telephone" ? "Ex. Téléphone de Karim" : "Ex. Terminal de la salle"} />
      {sorte === "imprimante" && (
        <div className="fd-field">
          <label htmlFor="ap-usage">À quoi sert-elle ?</label>
          <select className="fd-input" id="ap-usage" value={usage} onChange={(e) => setUsage(e.target.value as UsageImprimante)}>
            {USAGES.map(([cle, mot]) => <option key={cle} value={cle}>{mot}</option>)}
          </select>
        </div>
      )}
      {avecPostes && (
        <fieldset className="st-cases">
          <legend>Postes de cuisine {feminin ? "qu’elle" : "qu’il"} reçoit</legend>
          {POSTES.map(([cle, mot]) => (
            <label className="st-case" key={cle}>
              <input className="fd-tick" type="checkbox" checked={postes.includes(cle)} onChange={(e) => setPostes((p) => (e.target.checked ? [...p, cle] : p.filter((x) => x !== cle)))} />
              <span>{mot}</span>
            </label>
          ))}
          <small className="fd-caption st-cases-aide">Sans poste coché, l’appareil reçoit tout.</small>
        </fieldset>
      )}
      {erreurs.general && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreurs.general}</span>}
    </Fenetre>
  );
}

/** « Régler » : le nom de l'appareil, ce qu'imprime une imprimante, les postes de cuisine qu'il reçoit. */
function FenetreRegler({ appareil, fait, onFermer }: { appareil: Appareil; fait: (nom: string) => Promise<void>; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState(appareil.nom);
  const [usage, setUsage] = useState<UsageImprimante>(appareil.usage ?? "tickets");
  const [postes, setPostes] = useState<string[]>(appareil.postes);
  const [erreurs, setErreurs] = useState<{ nom?: string; general?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const imprimante = appareil.sorte === "imprimante";
  const avecPostes = appareil.sorte === "ecran-cuisine" || (imprimante && usage !== "tickets");
  const feminin = imprimante || appareil.sorte === "tablette";
  const valider = async () => {
    if (!nom.trim()) { setErreurs({ nom: "Donnez un nom à l’appareil." }); return; }
    setOccupe(true);
    try {
      await api("PATCH", `${base}/appareils/${appareil.id}`, { nom: nom.trim(), ...(imprimante && { usage }), postes: avecPostes ? postes : [] });
      await fait(nom.trim());
      onFermer();
    } catch (e) {
      const c = e instanceof ErreurApi ? e.code : "";
      setErreurs(c === "nom-manquant" || c === "nom-pris" ? { nom: messageDe(e) } : { general: messageDe(e) });
      setOccupe(false);
    }
  };
  return (
    <Fenetre titre={`Régler « ${appareil.nom} »`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer</Bouton></>}>
      <Champ id="rg-nom" libelle="Nom de l’appareil" valeur={nom} onChange={(v) => { setNom(v); setErreurs({}); }} erreur={erreurs.nom} autoComplete="off" autoFocus />
      {imprimante && (
        <div className="fd-field">
          <label htmlFor="rg-usage">À quoi sert-elle ?</label>
          <select className="fd-input" id="rg-usage" value={usage} onChange={(e) => setUsage(e.target.value as UsageImprimante)}>
            {USAGES.map(([cle, mot]) => <option key={cle} value={cle}>{mot}</option>)}
          </select>
        </div>
      )}
      {avecPostes && (
        <fieldset className="st-cases">
          <legend>Postes de cuisine {feminin ? "qu’elle" : "qu’il"} reçoit</legend>
          {POSTES.map(([cle, mot]) => (
            <label className="st-case" key={cle}>
              <input className="fd-tick" type="checkbox" checked={postes.includes(cle)} onChange={(e) => setPostes((p) => (e.target.checked ? [...p, cle] : p.filter((x) => x !== cle)))} />
              <span>{mot}</span>
            </label>
          ))}
          <small className="fd-caption st-cases-aide">Sans poste coché, l’appareil reçoit tout.</small>
        </fieldset>
      )}
      {erreurs.general && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{erreurs.general}</span>}
    </Fenetre>
  );
}

/** Le code à saisir dans l'appareil pour le relier. Il n'est montré qu'ici, une seule fois. */
function FenetreJeton({ nom, jeton, onFermer }: { nom: string; jeton: string; onFermer: () => void }) {
  const [copie, setCopie] = useState<null | "fait" | "rate">(null);
  const copier = async () => { try { await navigator.clipboard.writeText(jeton); setCopie("fait"); } catch { setCopie("rate"); } };
  return (
    <Fenetre titre={`« ${nom} » est ajouté`} onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">J’ai noté le code</Bouton>}>
      <p>Saisissez ce code dans l’appareil pour le relier à Feedy. Notez-le maintenant : il ne sera plus affiché.</p>
      <div className="fd-field">
        <label htmlFor="ap-jeton">Code de l’appareil</label>
        <input className="fd-input st-code" id="ap-jeton" value={jeton} readOnly onFocus={(e) => e.target.select()} aria-describedby="ap-jeton-a" />
        <small id="ap-jeton-a" role="status">{copie === "fait" ? "Le code est copié." : copie === "rate" ? "La copie n’a pas marché. Sélectionnez le code et copiez-le à la main." : "Tant que le code n’est pas saisi, l’appareil reste « Jamais connecté »."}</small>
      </div>
      <button type="button" className="fd-btn fd-btn--small st-debut" onClick={() => void copier()}><Ic i={Copy} />Copier le code</button>
    </Fenetre>
  );
}
