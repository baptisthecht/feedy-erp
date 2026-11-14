/** Écran 15 : l'import de la carte (app Import). Trois temps : déposer, vérifier, terminé. Rien n'est ajouté avant la validation. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { Check, ChevronRight, CircleX, EyeOff, Carrot, TriangleAlert, Upload, Utensils } from "lucide-react";
import { type DragEvent, useRef, useState } from "react";
import { Link } from "react-router";
import { api, type AppVue, ErreurApi, type ImportFait, type LigneLue, messageDe } from "../api";
import { Bouton, Ic, useCharge, useLarge } from "../outils";
import { useEtablissement } from "../session";
import { Echec, Tete, Vide } from "./Tete";

const TAILLE_MAX = 200_000;
interface Ligne { cle: number; nom: string; categorie: string; prix: string; description: string; coche: boolean; lecture: LigneLue["lecture"]; raison: string | null }

/** Le prix d'une ligne, en centimes, ou rien s'il manque ou ne se lit pas. */
function prixDe(texte: string): number | null {
  if (!texte.trim()) return null;
  try { const v = lireMontant(texte); return v >= 0 ? v : null; } catch { return null; }
}
const importable = (l: Ligne) => l.coche && !!l.nom.trim() && prixDe(l.prix) !== null;

function Etapes({ n }: { n: number }) {
  return (
    <ol className="fd-steps fd-steps--row st-etapes">
      {["Déposer votre carte", "Vérifier les plats", "Terminé"].map((nom, i) => (
        <li className={`fd-step${i + 1 < n ? " is-done" : i + 1 === n ? " is-now" : ""}`} key={nom} aria-current={i + 1 === n ? "step" : undefined}>
          <span className="fd-step-dot" aria-hidden="true">{i + 1 < n && <Ic i={Check} />}</span>
          <span className="fd-step-main">{nom}{i + 1 < n && <span className="fd-sr"> (fait)</span>}</span>
        </li>
      ))}
    </ol>
  );
}

export function Import() {
  const { base, peut } = useEtablissement();
  const large = useLarge();
  const [apps, rechargerApps] = useCharge(() => api<AppVue[]>("GET", `${base}/apps`), [base]);
  const [etape, setEtape] = useState<1 | 2 | 3>(1);
  const [texte, setTexte] = useState("");
  const [source, setSource] = useState("le texte collé");
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [fait, setFait] = useState<ImportFait | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [survol, setSurvol] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);
  const fil = <><Link to="/carte">Carte</Link>, import</>;

  if (apps.phase === "erreur") return <><Tete titre="Importer votre carte" sous={fil} /><Echec erreur={apps.erreur} recharger={rechargerApps} /></>;
  if (apps.phase === "chargement") return (
    <><Tete titre="Importer votre carte" sous={fil} /><div className="st-col st-bloc" role="status" aria-label="Chargement de l’import">{[0, 1].map((n) => <span className="fd-skeleton" key={n} style={{ height: "var(--fd-input-h)" }} aria-hidden="true" />)}</div></>
  );
  // L'Import est une app à part : si elle est coupée dans l'établissement, on propose de l'activer avant d'aller plus loin.
  const coupee = (["carte", "import"] as const).find((cle) => !apps.donnees.find((a) => a.cle === cle)?.active);
  if (coupee) return <><Tete titre="Importer votre carte" sous={fil} /><Echec erreur={new ErreurApi(409, "app-coupee", "", { app: "import" })} recharger={rechargerApps} /></>;
  if (!peut("import.lancer")) return (
    <><Tete titre="Importer votre carte" sous={fil} />
      <Vide icone={Upload} pastel={5} titre="Votre rôle ne permet pas d’importer une carte" actions={<Link className="fd-btn fd-btn--inline" to="/carte">Revenir à la carte</Link>}>Demandez-le au gérant, ou demandez-lui de vous en donner le droit.</Vide></>
  );

  const analyser = async (contenu: string, depuis: string) => {
    if (!contenu.trim()) { setErreur("Collez d’abord le texte de votre carte, ou choisissez un fichier."); return; }
    if (contenu.length > TAILLE_MAX) { setErreur("Ce texte est trop long pour être lu d’un coup. Importez votre carte en plusieurs fois, une catégorie après l’autre."); return; }
    setOccupe(true); setErreur(null);
    try {
      const lues = await api<LigneLue[]>("POST", `${base}/import/analyser`, { texte: contenu });
      if (!lues.length) { setErreur("Feedy n’a trouvé aucun plat. Écrivez un plat par ligne, avec son prix à la fin : « Risotto aux cèpes 18,00 »."); return; }
      setLignes(lues.map((l, cle) => ({ cle, nom: l.nom, categorie: l.categorie ?? "", prix: l.prix === null ? "" : ecrireMontant(l.prix, "").trim(), description: l.description, coche: true, lecture: l.lecture, raison: l.raison })));
      setSource(depuis);
      setEtape(2);
    } catch (e) { setErreur(messageDe(e)); } finally { setOccupe(false); }
  };
  const lireFichier = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(csv|txt)$/i.test(f.name) && !f.type.startsWith("text/")) {
      setErreur(`Feedy ne lit pas encore « ${f.name} ». Choisissez un fichier .csv ou .txt, ou copiez le texte de votre carte et collez-le ci-contre.`);
      return;
    }
    try { const contenu = await f.text(); setTexte(contenu); await analyser(contenu, f.name); }
    catch { setErreur(`« ${f.name} » n’a pas pu être lu. Réessayez, ou collez le texte de votre carte.`); }
  };
  const deposer = (e: DragEvent) => { e.preventDefault(); setSurvol(false); void lireFichier(e.dataTransfer.files[0]); };

  const regler = (cle: number, champ: Partial<Ligne>) => setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...champ } : l)));
  const choisies = lignes.filter(importable);
  const aVerifier = lignes.filter((l) => l.lecture === "a-verifier").length;
  const sansPrix = lignes.filter((l) => prixDe(l.prix) === null).length;

  const importer = async () => {
    setOccupe(true); setErreur(null);
    try {
      const r = await api<ImportFait>("POST", `${base}/import`, { lignes: choisies.map((l) => ({ nom: l.nom.trim(), prix: prixDe(l.prix)!, categorie: l.categorie.trim() || null, description: l.description })) });
      setFait(r);
      setEtape(3);
    } catch (e) { setErreur(messageDe(e)); } finally { setOccupe(false); }
  };
  const recommencer = () => { setEtape(1); setLignes([]); setErreur(null); };

  const refus = erreur && (
    <div className="fd-banner fd-banner--alert st-banner" role="alert"><Ic i={CircleX} /><div className="fd-banner-main"><b>{etape === 1 ? "La carte n’a pas été lue." : "Rien n’a été importé."}</b><span>{erreur}</span></div></div>
  );

  if (etape === 1) return (
    <>
      <Tete titre="Importer votre carte" sous={fil} />
      <Etapes n={1} />
      {refus}
      <div className="st-cols st-cols--import">
        <div className={`fd-drop${survol ? " st-drop-survol" : ""}`} onDragOver={(e) => { e.preventDefault(); setSurvol(true); }} onDragLeave={() => setSurvol(false)} onDrop={deposer}>
          <span className="fd-badge" data-pastel="5" aria-hidden="true"><Ic i={Upload} /></span>
          <b className="st-drop-titre">Déposez votre carte ici</b>
          <p>Un fichier .csv ou .txt : un plat par ligne, avec son prix. Pour un tableur, les colonnes « nom », « prix », « catégorie » et « description ».</p>
          <input ref={fichier} className="fd-sr" type="file" accept=".csv,.txt,text/csv,text/plain" tabIndex={-1} aria-hidden="true" onChange={(e) => { void lireFichier(e.target.files?.[0]); e.target.value = ""; }} />
          <Bouton classe="fd-btn--inline" occupe={occupe} onClick={() => fichier.current?.click()}>Choisir un fichier</Bouton>
          <p className="fd-caption">Feedy ne lit pas encore les PDF ni les photos. Copiez le texte de votre carte et collez-le ci-contre.</p>
        </div>
        <form className="st-col" onSubmit={(e) => { e.preventDefault(); void analyser(texte, "le texte collé"); }} noValidate>
          <div className="fd-field">
            <label htmlFor="im-texte" className="st-label-titre">Ou collez le texte de votre carte</label>
            <textarea className="fd-input st-import-texte" id="im-texte" value={texte} onChange={(e) => { setTexte(e.target.value); setErreur(null); }} aria-describedby="im-texte-a"
              placeholder={"Entrées\nBurrata, tomates anciennes 14,00\nŒuf parfait, crème de cèpes 12,50\n\nPlats\nRisotto aux cèpes 18,00"} />
            <small id="im-texte-a">Un plat par ligne, le prix à la fin. Une ligne seule, comme « Entrées », devient une catégorie.</small>
          </div>
          <Bouton type="submit" classe="fd-btn--inline st-debut" occupe={occupe}>Lire ce texte</Bouton>
        </form>
      </div>
    </>
  );

  if (etape === 3 && fait) {
    const n = fait.plats, s = n > 1 ? "s" : "";
    const reste: [typeof Carrot, number, string, string][] = [
      [TriangleAlert, 3, `${fait.aCompleter.sansIngredients} plat${fait.aCompleter.sansIngredients > 1 ? "s" : ""} sans ingrédients`, "Les allergènes en dépendent : à remplir avant la mise en vente"],
      [Utensils, 5, `${fait.aCompleter.sansPhoto} plat${fait.aCompleter.sansPhoto > 1 ? "s" : ""} sans photo`, "Facultatif, mais la carte est plus belle avec"],
      [EyeOff, 7, `${fait.aCompleter.horsVente} plat${fait.aCompleter.horsVente > 1 ? "s" : ""} hors vente`, "Ouvrez chaque plat pour le relire et le mettre en vente"],
    ];
    return (
      <>
        <Tete titre="Importer votre carte" sous={fil} />
        <Etapes n={4} />
        <div className="fd-empty st-vide">
          <span className="fd-badge" data-pastel="1" aria-hidden="true"><Ic i={Check} /></span>
          <b role="status">{n} plat{s} {n > 1 ? "sont" : "est"} dans votre carte</b>
          <p>{n > 1 ? "Ils ne sont pas encore en vente : vous pouvez les relire" : "Il n’est pas encore en vente : vous pouvez le relire"} avant de {n > 1 ? "les" : "le"} montrer à vos clients.
            {fait.categories > 0 && ` ${fait.categories} ${fait.categories > 1 ? "catégories ont été créées" : "catégorie a été créée"}.`}</p>
          <div className="st-col st-import-reste" role="list" aria-label="Ce qu’il reste à compléter">
            {reste.filter(([, , titre]) => !titre.startsWith("0 ")).map(([icone, pastel, titre, detail]) => (
              <div role="listitem" key={titre}>
                <Link className="fd-row" to="/carte">
                  <span className="fd-badge" data-pastel={pastel} aria-hidden="true"><Ic i={icone} /></span>
                  <span className="fd-row-main"><span className="fd-row-title">{titre}</span><span className="fd-row-sub st-sub-souple">{detail}</span></span>
                  <span className="fd-row-end"><Ic i={ChevronRight} /></span>
                </Link>
              </div>
            ))}
          </div>
          <div className="st-line"><Link className="fd-btn fd-btn--inline" to="/carte">Voir ma carte</Link><button type="button" className="fd-btn fd-btn--small" onClick={() => { setTexte(""); recommencer(); }}>Importer une autre carte</button></div>
        </div>
      </>
    );
  }

  const lecture = (l: Ligne) => {
    const manque = prixDe(l.prix) === null;
    const mot = manque ? (l.prix.trim() ? "Prix illisible." : "Prix manquant.") : l.lecture === "a-verifier" && l.raison !== "Prix manquant." && l.raison !== "Prix illisible." ? l.raison : null;
    return <>{mot ? <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />À vérifier</span> : <span className="fd-tag fd-tag--positive"><Ic i={Check} />Lu</span>}{mot && <> <span className="is-soft st-sous">{mot}</span></>}</>;
  };
  const caseA = (l: Ligne) => (
    <input className="fd-tick st-tick" type="checkbox" checked={importable(l)} disabled={!l.nom.trim() || prixDe(l.prix) === null} onChange={(e) => regler(l.cle, { coche: e.target.checked })} aria-label={`Importer ${l.nom || "ce plat"}`} />
  );
  const champNom = (l: Ligne) => <input className="fd-input st-import-champ" value={l.nom} onChange={(e) => regler(l.cle, { nom: e.target.value })} aria-label="Nom du plat" aria-invalid={l.nom.trim() ? undefined : true} autoComplete="off" />;
  const champCategorie = (l: Ligne) => <input className="fd-input st-import-champ" value={l.categorie} onChange={(e) => regler(l.cle, { categorie: e.target.value })} aria-label={`Catégorie de ${l.nom}`} placeholder="Sans catégorie" autoComplete="off" />;
  const champPrix = (l: Ligne) => <input className="fd-input fd-num st-import-champ st-import-prix" value={l.prix} onChange={(e) => regler(l.cle, { prix: e.target.value })} aria-label={`Prix de ${l.nom}`} aria-invalid={prixDe(l.prix) === null ? true : undefined} inputMode="decimal" placeholder="Ex. 14,00" autoComplete="off" />;

  return (
    <>
      <Tete titre="Importer votre carte" sous={fil}>
        <button type="button" className="fd-btn fd-btn--small" onClick={recommencer}>Recommencer</button>
        <Bouton classe="fd-btn--inline" occupe={occupe} disabled={choisies.length === 0} onClick={() => void importer()}>{choisies.length === 0 ? "Importer" : `Importer ${choisies.length} plat${choisies.length > 1 ? "s" : ""}`}</Bouton>
      </Tete>
      <Etapes n={2} />
      {refus}
      <div className={`fd-banner st-banner ${aVerifier ? "fd-banner--warning" : "fd-banner--positive"}`} role="status">
        <Ic i={aVerifier ? TriangleAlert : Check} />
        <div className="fd-banner-main">
          <b>{lignes.length} plat{lignes.length > 1 ? "s" : ""} lu{lignes.length > 1 ? "s" : ""} dans {source}{aVerifier ? `, dont ${aVerifier} à vérifier` : ""}.</b>
          <span>Rien n’est encore ajouté à votre carte. Corrigez ce qui doit l’être, puis importez.{sansPrix > 0 && ` ${sansPrix > 1 ? `${sansPrix} plats n’ont pas de prix : ils ne seront importés` : "Un plat n’a pas de prix : il ne sera importé"} qu’une fois le prix indiqué.`}</span>
        </div>
      </div>
      {large ? (
        <table className="fd-table st-table st-import-table">
          <thead><tr><th><span className="fd-sr">Importer</span></th><th>Plat</th><th>Catégorie</th><th className="is-num">Prix sur place</th><th>Lecture</th></tr></thead>
          <tbody>
            {lignes.map((l) => (
              <tr key={l.cle}><td className="st-cell-vignette">{caseA(l)}</td><td>{champNom(l)}</td><td>{champCategorie(l)}</td><td className="is-num">{champPrix(l)}</td><td>{lecture(l)}</td></tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div role="list" aria-label="Plats lus">
          {lignes.map((l) => (
            <div className="fd-row st-import-ligne" role="listitem" key={l.cle}>
              {caseA(l)}
              <span className="fd-row-main st-col">
                {champNom(l)}
                <span className="st-import-duo">{champCategorie(l)}{champPrix(l)}</span>
                <span>{lecture(l)}</span>
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="fd-caption st-note">{choisies.length} plat{choisies.length > 1 ? "s" : ""} à importer sur {lignes.length}. Les plats importés arrivent hors vente.</p>
    </>
  );
}
