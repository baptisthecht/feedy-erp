/** Site du restaurant (A13), côté gérant : contenu, pages et langues, adresse, annonces et aperçu. Le site public lui-même est une autre page. */
import { Check, ExternalLink, Image, Megaphone, Plus, Trash2, TriangleAlert, Upload } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { adressePhoto, api, deposerPhoto, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Copier, Echec, ecrireDate, Onglets, PasDroit, Refus } from "./commun";
import type { AnnonceVue, ApercuSite, ReglagesSite } from "./formes";

const ONGLETS = [["contenu", "Contenu"], ["pages", "Pages et langues"], ["adresse", "Adresse"], ["annonces", "Annonces"], ["apercu", "Aperçu"]] as const;
type Onglet = (typeof ONGLETS)[number][0];
const PAGES: [string, string][] = [["accueil", "Accueil"], ["carte", "Carte"], ["horaires", "Horaires"], ["contact", "Contact"], ["histoire", "Histoire"], ["equipe", "Équipe"], ["photos", "Photos"]];

export function Site() {
  const { base, peut } = useEtablissement();
  const [onglet, setOnglet] = useState<Onglet>("contenu");
  const [etat, recharger] = useCharge(() => api<ReglagesSite>("GET", `${base}/site`), [base]);
  const gere = peut("site.gerer");
  return (
    <>
      <Tete titre="Site du restaurant" sous="Votre vitrine sur Internet, avec vos horaires et votre carte" />
      {etat.phase === "erreur" && <Echec erreur={etat.erreur} recharger={recharger} quoi="le site" app="site" />}
      {etat.phase === "chargement" && <Attente quoi="du site" lignes={3} />}
      {etat.phase === "pret" && (
        <>
          <Onglets liste={ONGLETS} valeur={onglet} onChange={setOnglet} nom="Site du restaurant" />
          {onglet === "contenu" && <Contenu r={etat.donnees} gere={gere} recharger={recharger} />}
          {onglet === "pages" && <PagesEtLangues r={etat.donnees} gere={gere} recharger={recharger} />}
          {onglet === "adresse" && <Adresse r={etat.donnees} gere={gere} recharger={recharger} />}
          {onglet === "annonces" && <Annonces gere={gere} />}
          {onglet === "apercu" && <Apercu r={etat.donnees} />}
        </>
      )}
    </>
  );
}

/** Enregistre une partie des réglages, puis relit. */
function useSauver(recharger: () => Promise<void>, message: string) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string>();
  const sauver = async (partiel: Partial<ReglagesSite>, dit = message): Promise<boolean> => {
    setOccupe(true); setErreur(undefined);
    try { await api("PUT", `${base}/site`, partiel); await recharger(); dire(dit); return true; }
    catch (e) { setErreur(messageDe(e)); return false; } finally { setOccupe(false); }
  };
  return { sauver, occupe, erreur, setErreur };
}

function Pied({ gere, occupe, erreur }: { gere: boolean; occupe: boolean; erreur?: string }) {
  return (
    <>
      <Refus>{erreur}</Refus>
      {gere ? <Bouton type="submit" classe="st-bloc" occupe={occupe}>Enregistrer</Bouton> : <PasDroit>Votre rôle permet de lire ces réglages, pas de les changer.</PasDroit>}
    </>
  );
}

function Fichier({ libelle, onFichier, desactive }: { libelle: string; onFichier: (adresse: string) => void; desactive?: boolean }) {
  const { etablissement } = useEtablissement();
  const dire = useDire();
  const ref = useRef<HTMLInputElement>(null);
  const [occupe, setOccupe] = useState(false);
  const choisi = async (f: File | undefined) => {
    if (!f) return;
    setOccupe(true);
    try { onFichier((await deposerPhoto(etablissement.id, f)).adresse); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); if (ref.current) ref.current.value = ""; }
  };
  return (
    <>
      <input ref={ref} type="file" accept="image/*" hidden onChange={(e) => void choisi(e.target.files?.[0])} />
      <Bouton classe="fd-btn--secondary fd-btn--small" occupe={occupe} disabled={desactive} onClick={() => ref.current?.click()}><Ic i={Upload} />{libelle}</Bouton>
    </>
  );
}

// ---------- Contenu

function Contenu({ r, gere, recharger }: { r: ReglagesSite; gere: boolean; recharger: () => Promise<void> }) {
  const { sauver, occupe, erreur, setErreur } = useSauver(recharger, "Le contenu du site est enregistré.");
  const [s, setS] = useState({ presentation: r.presentation, histoire: r.histoire, cuisine: r.cuisine ?? "", logo: r.logo ?? "" });
  const [equipe, setEquipe] = useState(r.equipe);
  const [photos, setPhotos] = useState(r.photos);
  const [e, setE] = useState<{ presentation?: string; histoire?: string; equipe?: string }>({});
  const regler = (k: keyof typeof s, v: string) => { setS((x) => ({ ...x, [k]: v })); setE({}); setErreur(undefined); };
  const valider = () => {
    const x: typeof e = {};
    if (s.presentation.length > 3000) x.presentation = "La présentation fait 3 000 signes au plus.";
    if (s.histoire.length > 5000) x.histoire = "L’histoire du lieu fait 5 000 signes au plus.";
    if (equipe.some((p) => !p.nom.trim())) x.equipe = "Chaque personne de l’équipe a un nom. Complétez ou retirez la ligne vide.";
    setE(x);
    if (Object.keys(x).length) return;
    void sauver({ presentation: s.presentation, histoire: s.histoire, cuisine: s.cuisine.trim() || null, logo: s.logo || null, equipe, photos });
  };
  return (
    <form className="st-bloc" onSubmit={(ev) => { ev.preventDefault(); valider(); }} noValidate>
      <fieldset className="mt-fiche st-col st-col--large" disabled={!gere || occupe}>
        <div className="fd-form">
          <div className="fd-field is-wide">
            <label htmlFor="si-pres">Présentation</label>
            <textarea className="fd-input mt-grand" id="si-pres" value={s.presentation} onChange={(ev) => regler("presentation", ev.target.value)} aria-describedby="si-pres-a" aria-invalid={e.presentation ? true : undefined} />
            {e.presentation && <Refus>{e.presentation}</Refus>}
            <small id="si-pres-a">Quelques phrases pour l’accueil du site. 3 000 signes au plus.</small>
          </div>
          <div className="fd-field is-wide">
            <label htmlFor="si-hist">Histoire du lieu</label>
            <textarea className="fd-input mt-grand" id="si-hist" value={s.histoire} onChange={(ev) => regler("histoire", ev.target.value)} aria-invalid={e.histoire ? true : undefined} />
            {e.histoire && <Refus>{e.histoire}</Refus>}
          </div>
          <Champ id="si-cuisine" libelle="Type de cuisine" valeur={s.cuisine} onChange={(v) => regler("cuisine", v)} placeholder="Cuisine de saison" maxLength={80} autoComplete="off" />
        </div>
        <section aria-label="Logo">
          <div className="fd-label">Logo</div>
          <div className="mt-actions">
            {s.logo ? <img src={adressePhoto(s.logo)} alt="Logo du restaurant" height={48} /> : <span className="fd-caption">Pas de logo.</span>}
            <Fichier libelle={s.logo ? "Changer le logo" : "Ajouter un logo"} onFichier={(a) => regler("logo", a)} />
            {s.logo && <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => regler("logo", "")}>Retirer le logo</Bouton>}
          </div>
        </section>
        <section aria-label="Équipe">
          <div className="fd-section-header"><h2>Équipe</h2></div>
          <p className="fd-caption">Les personnes présentées sur la page Équipe. Elles sont saisies ici, pas reprises de votre planning.</p>
          <div className="mt-edit-liste">
            {equipe.map((p, i) => (
              <div className="mt-edit-ligne" key={i}>
                <Champ id={`si-eq-n${i}`} libelle="Nom" valeur={p.nom} onChange={(v) => { setEquipe(equipe.map((x, j) => j === i ? { ...x, nom: v } : x)); setE({}); }} autoComplete="off" />
                <Champ id={`si-eq-r${i}`} libelle="Rôle" valeur={p.role ?? ""} onChange={(v) => setEquipe(equipe.map((x, j) => j === i ? { ...x, role: v } : x))} autoComplete="off" />
                <Bouton classe="fd-btn--secondary fd-btn--small" aria-label={`Retirer ${p.nom || "cette personne"}`} onClick={() => setEquipe(equipe.filter((_, j) => j !== i))}><Ic i={Trash2} />Retirer</Bouton>
              </div>
            ))}
          </div>
          {e.equipe && <Refus>{e.equipe}</Refus>}
          <div className="mt-actions st-bloc"><Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setEquipe([...equipe, { nom: "" }])}><Ic i={Plus} />Ajouter une personne</Bouton></div>
        </section>
        <section aria-label="Photos">
          <div className="fd-section-header"><h2>Photos</h2></div>
          <div className="mt-edit-liste">
            {photos.map((p, i) => (
              <div className="mt-edit-ligne mt-edit-ligne--photo" key={i}>
                <span className="st-line"><img src={adressePhoto(p.url)} alt={p.legende ?? `Photo ${i + 1}`} height={48} /></span>
                <Champ id={`si-ph${i}`} libelle="Légende" valeur={p.legende ?? ""} onChange={(v) => setPhotos(photos.map((x, j) => j === i ? { ...x, legende: v } : x))} autoComplete="off" />
                <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setPhotos(photos.filter((_, j) => j !== i))}><Ic i={Trash2} />Retirer</Bouton>
              </div>
            ))}
          </div>
          {photos.length === 0 && <p className="fd-caption">Aucune photo pour l’instant.</p>}
          <div className="mt-actions st-bloc"><Fichier libelle="Ajouter une photo" desactive={photos.length >= 30} onFichier={(a) => setPhotos((x) => [...x, { url: a }])} /><span className="fd-caption">30 photos au plus.</span></div>
        </section>
      </fieldset>
      <Pied gere={gere} occupe={occupe} erreur={erreur} />
    </form>
  );
}

// ---------- Pages et langues

function PagesEtLangues({ r, gere, recharger }: { r: ReglagesSite; gere: boolean; recharger: () => Promise<void> }) {
  const { sauver, occupe, erreur, setErreur } = useSauver(recharger, "Les pages et les langues sont enregistrées.");
  const [pages, setPages] = useState(r.pages);
  const [langues, setLangues] = useState(r.langues.join(", "));
  const [trad, setTrad] = useState(r.traductions);
  const [e, setE] = useState<string>();
  const liste = langues.split(/[,\s]+/).map((l) => l.trim().toLowerCase()).filter(Boolean);
  const valider = () => {
    if (liste.some((l) => !/^[a-z]{2}$/.test(l))) { setE("Une langue s’écrit avec deux lettres, par exemple « en »."); return; }
    setE(undefined);
    const utiles = Object.fromEntries(Object.entries(trad).filter(([l]) => liste.includes(l)));
    void sauver({ pages, langues: [...new Set(liste)], traductions: utiles });
  };
  const change = (l: string, k: "presentation" | "histoire" | "description", v: string) => { setTrad((t) => ({ ...t, [l]: { ...t[l], [k]: v } })); setErreur(undefined); };
  return (
    <form className="st-bloc" onSubmit={(ev) => { ev.preventDefault(); valider(); }} noValidate>
      <fieldset className="mt-fiche st-col st-col--large" disabled={!gere || occupe}>
        <fieldset className="mt-fiche">
          <legend className="fd-label">Pages affichées</legend>
          <div className="mt-cases">
            {PAGES.map(([k, n]) => (
              <label className="mt-case" key={k}>
                <input type="checkbox" checked={pages.includes(k)} onChange={(ev) => setPages(ev.target.checked ? [...pages, k] : pages.filter((p) => p !== k))} />{n}
              </label>
            ))}
          </div>
        </fieldset>
        <Champ id="si-langues" libelle="Langues en plus de la vôtre" valeur={langues} onChange={(v) => { setLangues(v); setE(undefined); }} erreur={e} placeholder="en, nl" autoComplete="off" aide="Deux lettres par langue, séparées par une virgule. La carte est traduite avec les traductions de la Carte." />
        {liste.filter((l) => /^[a-z]{2}$/.test(l)).map((l) => (
          <section key={l} aria-label={`Traduction en ${l}`} className="st-col">
            <div className="fd-section-header"><h2>Traduction : {l}</h2></div>
            <p className="fd-caption">Laissez vide pour montrer le texte de votre langue.</p>
            <div className="fd-field"><label htmlFor={`tr-p-${l}`}>Présentation</label><textarea className="fd-input mt-grand" id={`tr-p-${l}`} value={trad[l]?.presentation ?? ""} onChange={(ev) => change(l, "presentation", ev.target.value)} /></div>
            <div className="fd-field"><label htmlFor={`tr-h-${l}`}>Histoire du lieu</label><textarea className="fd-input mt-grand" id={`tr-h-${l}`} value={trad[l]?.histoire ?? ""} onChange={(ev) => change(l, "histoire", ev.target.value)} /></div>
            <Champ id={`tr-d-${l}`} libelle="Description pour les moteurs de recherche" valeur={trad[l]?.description ?? ""} onChange={(v) => change(l, "description", v)} autoComplete="off" />
          </section>
        ))}
      </fieldset>
      <Pied gere={gere} occupe={occupe} erreur={erreur} />
    </form>
  );
}

// ---------- Adresse

function Adresse({ r, gere, recharger }: { r: ReglagesSite; gere: boolean; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const { sauver, occupe, erreur, setErreur } = useSauver(recharger, "L’adresse du site est enregistrée.");
  const [slug, setSlug] = useState(r.slug ?? "");
  const [domaine, setDomaine] = useState(r.domaine ?? "");
  const [verif, setVerif] = useState<{ disponible: boolean; raison: string | null } | null>(null);
  const [verifie, setVerifie] = useState(false);
  const verifier = async () => {
    setVerifie(true);
    try { setVerif(await api("GET", `${base}/site/adresse?slug=${encodeURIComponent(slug.trim())}`)); }
    catch (e) { setVerif({ disponible: false, raison: messageDe(e) }); } finally { setVerifie(false); }
  };
  const publier = async (actif: boolean) => { await sauver({ actif }, actif ? "Le site est publié." : "Le site n’est plus publié."); };
  return (
    <div className="st-bloc st-col st-col--large">
      <section aria-label="Publication">
        <div className="fd-section-header"><h2>Publication</h2>{r.actif ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Publié</span> : <span className="fd-tag">Pas publié</span>}</div>
        {r.manque.length > 0 && <div className="fd-banner fd-banner--warning" role="note"><Ic i={TriangleAlert} /><div className="fd-banner-main"><b>Il manque encore</b><span>{r.manque.join(", ")}. Le site peut être publié sans, mais il sera incomplet.</span></div></div>}
        <label className="fd-setting st-bloc">
          <span className="st-setting-texte"><b>Site publié</b><span className="fd-caption">Tant qu’il n’est pas publié, rien n’est montré au public</span></span>
          <input className="fd-switch" type="checkbox" role="switch" checked={r.actif} disabled={!gere || occupe} onChange={(e) => void publier(e.target.checked)} />
        </label>
        {r.adresse && <div className="mt-actions st-bloc"><span className="mt-adresse">{r.adresse}</span><Copier texte={r.adresse} libelle="Copier l’adresse" /><a className="fd-btn fd-btn--secondary fd-btn--small" href={r.adresse} target="_blank" rel="noreferrer"><Ic i={ExternalLink} />Ouvrir</a></div>}
      </section>
      <form onSubmit={(ev) => { ev.preventDefault(); void sauver({ slug: slug.trim() || null, domaine: domaine.trim() || null }); }} noValidate>
        <fieldset className="mt-fiche st-col" disabled={!gere || occupe}>
          <div className="fd-form">
            <div className="fd-field">
              <label htmlFor="si-slug">Adresse du site</label>
              <input className="fd-input" id="si-slug" value={slug} onChange={(e) => { setSlug(e.target.value.toLowerCase()); setVerif(null); setErreur(undefined); }} placeholder={r.propose} autoComplete="off" aria-describedby="si-slug-a" />
              <small id="si-slug-a">De 3 à 40 signes : lettres minuscules sans accent, chiffres et tirets.{r.propose ? ` Proposition : ${r.propose}.` : ""}</small>
              {verif && (verif.disponible ? <span className="fd-status fd-status--positive" role="status"><Ic i={Check} />Cette adresse est libre.</span> : <Refus>{verif.raison}</Refus>)}
            </div>
            <Champ id="si-domaine" libelle="Nom de domaine" valeur={domaine} onChange={(v) => { setDomaine(v); setErreur(undefined); }} placeholder="lecomptoir.be" autoComplete="off" aide="Facultatif. Sans « https:// ». Il faut aussi le faire pointer vers Feedy chez votre hébergeur de domaine : Feedy ne le fait pas pour vous." />
          </div>
          <div className="mt-actions"><Bouton classe="fd-btn--secondary fd-btn--small" occupe={verifie} disabled={!slug.trim()} onClick={() => void verifier()}>Vérifier que l’adresse est libre</Bouton></div>
          <Refus>{erreur}</Refus>
        </fieldset>
        {gere ? <Bouton type="submit" classe="st-bloc" occupe={occupe}>Enregistrer l’adresse</Bouton> : <PasDroit>Votre rôle permet de lire ces réglages, pas de les changer.</PasDroit>}
      </form>
    </div>
  );
}

// ---------- Annonces

const SORTES: [AnnonceVue["sorte"], string][] = [["info", "Information"], ["fermeture", "Fermeture"], ["soiree", "Soirée"], ["menu", "Menu"]];

function Annonces({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<AnnonceVue[]>("GET", `${base}/site/annonces`), [base]);
  const [edition, setEdition] = useState<AnnonceVue | "nouvelle" | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les annonces" app="site" />;
  if (etat.phase === "chargement") return <Attente quoi="des annonces" lignes={3} />;
  const retirer = async (a: AnnonceVue) => {
    setOccupe(a.id);
    try { await api("DELETE", `${base}/site/annonces/${a.id}`); await recharger(); dire("L’annonce est retirée."); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <>
      {gere && <div className="mt-actions st-bloc"><Bouton classe="fd-btn--small" onClick={() => setEdition("nouvelle")}><Ic i={Plus} />Publier une annonce</Bouton></div>}
      {etat.donnees.length === 0 ? (
        <Vide icone={Megaphone} pastel={5} titre="Aucune annonce">Une annonce prévient vos clients : fermeture exceptionnelle, soirée, nouveau menu. Elle s’affiche sur le site entre ses dates de début et de fin.</Vide>
      ) : (
        <div role="list" aria-label="Annonces" className="st-bloc">
          {etat.donnees.map((a) => (
            <div className="fd-row mt-row" role="listitem" key={a.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{a.titre}</span>
                <span className="fd-caption">{SORTES.find(([k]) => k === a.sorte)?.[1]}{a.debut ? ` · à partir du ${ecrireDate(a.debut)}` : ""}{a.fin ? ` · jusqu’au ${ecrireDate(a.fin)}` : ""}</span>
                {a.texte && <span className="fd-caption">{a.texte}</span>}
              </span>
              {gere && <span className="fd-row-end mt-ligne-fin">
                <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setEdition(a)}>Modifier</Bouton>
                <Bouton classe="fd-btn--secondary fd-btn--small" occupe={occupe === a.id} onClick={() => void retirer(a)}>Retirer</Bouton>
              </span>}
            </div>
          ))}
        </div>
      )}
      {!gere && <PasDroit>Votre rôle permet de voir les annonces, pas d’en publier.</PasDroit>}
      {edition && <FormAnnonce annonce={edition === "nouvelle" ? null : edition} onFermer={() => setEdition(null)} onFait={recharger} />}
    </>
  );
}

function FormAnnonce({ annonce, onFermer, onFait }: { annonce: AnnonceVue | null; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [s, setS] = useState({ sorte: annonce?.sorte ?? "info", titre: annonce?.titre ?? "", texte: annonce?.texte ?? "", debut: annonce?.debut ?? "", fin: annonce?.fin ?? "" });
  const [erreur, setErreur] = useState<{ titre?: string; dates?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const regler = (k: keyof typeof s, v: string) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {};
    if (!s.titre.trim()) e.titre = "Donnez un titre à l’annonce, par exemple « Fermé le 25 décembre ».";
    if (s.debut && s.fin && s.fin < s.debut) e.dates = "L’annonce doit finir après avoir commencé.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    const corps = { sorte: s.sorte, titre: s.titre.trim(), texte: s.texte.trim(), debut: s.debut || null, fin: s.fin || null };
    try {
      if (annonce) await api("PATCH", `${base}/site/annonces/${annonce.id}`, corps); else await api("POST", `${base}/site/annonces`, corps);
      await onFait(); dire(annonce ? "L’annonce est modifiée." : "L’annonce est publiée."); onFermer();
    } catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre={annonce ? "Modifier l’annonce" : "Publier une annonce"} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{annonce ? "Enregistrer" : "Publier"}</Bouton></>}>
      <div className="fd-form">
        <div className="fd-field">
          <label htmlFor="an-sorte">Sorte d’annonce</label>
          <select className="fd-input" id="an-sorte" value={s.sorte} onChange={(e) => regler("sorte", e.target.value)}>{SORTES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        </div>
        <Champ id="an-titre" libelle="Titre" valeur={s.titre} onChange={(v) => regler("titre", v)} erreur={erreur.titre} maxLength={120} autoComplete="off" autoFocus />
        <div className="fd-field is-wide"><label htmlFor="an-texte">Texte</label><textarea className="fd-input mt-grand" id="an-texte" value={s.texte} onChange={(e) => regler("texte", e.target.value)} maxLength={1000} /></div>
        <Champ id="an-debut" libelle="Affichée à partir du" type="date" valeur={s.debut} onChange={(v) => regler("debut", v)} aide="Facultatif." />
        <Champ id="an-fin" libelle="Jusqu’au" type="date" valeur={s.fin} onChange={(v) => regler("fin", v)} erreur={erreur.dates} aide="Facultatif." />
      </div>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

// ---------- Aperçu

function Apercu({ r }: { r: ReglagesSite }) {
  const { base } = useEtablissement();
  const [langue, setLangue] = useState("");
  const [etat, recharger] = useCharge(() => api<ApercuSite>("GET", `${base}/site/apercu${langue ? `?langue=${langue}` : ""}`), [base, langue]);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="l’aperçu du site" app="site" />;
  if (etat.phase === "chargement") return <Attente quoi="de l’aperçu" lignes={3} />;
  const a = etat.donnees;
  const Bloc = ({ titre, children }: { titre: string; children: ReactNode }) => <section className="fd-card mt-apercu"><h3>{titre}</h3>{children}</section>;
  return (
    <div className="st-bloc st-col">
      <p className="fd-caption">Voici ce que le site contient, avec vos horaires et votre carte. C’est un aperçu des données, pas la page publique elle-même.{r.adresse && r.actif ? " La page publique est ouverte depuis l’onglet Adresse." : ""}</p>
      {a.langues.length > 1 && (
        <div className="fd-pills" role="group" aria-label="Langue de l’aperçu">
          {a.langues.map((l, i) => <button type="button" key={l} className="fd-pill st-cible" aria-pressed={(langue || a.langues[0]) === l} onClick={() => setLangue(i === 0 ? "" : l)}>{l}</button>)}
        </div>
      )}
      <Bloc titre={a.restaurant.nom}>
        {a.restaurant.cuisine && <p>{a.restaurant.cuisine}</p>}
        <p>{a.presentation || "Pas de présentation."}</p>
      </Bloc>
      {a.annonces.length > 0 && <Bloc titre="Annonces affichées">{a.annonces.map((x) => <p key={x.id}><b>{x.titre}</b>{x.texte ? ` : ${x.texte}` : ""}</p>)}</Bloc>}
      <Bloc titre="Horaires">{a.horaires.length ? a.horaires.map((h) => <p key={h.jour}>{h.nom} : {h.ferme ? "fermé" : h.services.map((x) => `${x.de} à ${x.a}`).join(", ")}</p>) : <p>Pas d’horaires. Ils se règlent dans les réglages de l’établissement.</p>}</Bloc>
      <Bloc titre="Carte">{a.carte.sections.length ? a.carte.sections.map((s) => <p key={s.nom}><b>{s.nom}</b> : {s.plats.length} plat{s.plats.length > 1 ? "s" : ""}</p>) : <p>La carte est vide.</p>}</Bloc>
      <Bloc titre="Boutons">
        <p>Réserver : {a.liens.reserver ? "affiché" : "absent (l’app Réservations n’est pas activée)"}</p>
        <p>Commander : {a.liens.commander ? "affiché" : "absent (l’app Commande en ligne n’est pas activée)"}</p>
      </Bloc>
      <Bloc titre="Référencement"><p><b>{a.seo.titre}</b></p><p>{a.seo.description}</p>{a.seo.url && <p className="mt-adresse">{a.seo.url}</p>}</Bloc>
      <span className="fd-caption"><Ic i={Image} /> Les photos et l’équipe se règlent dans l’onglet Contenu.</span>
    </div>
  );
}
