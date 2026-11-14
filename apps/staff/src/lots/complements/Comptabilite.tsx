/** Comptabilité (A37) : le journal des ventes d'un mois, les exports pour le comptable, les comptes réglables et la clôture du mois. */
import { ecrireMontant } from "@feedy/core";
import { BookCheck, ChevronLeft, ChevronRight, Download, Lock, Pencil, ShieldAlert, Undo2 } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhuiDans, Attente, decalerMois, Echec, ecrireInstant, ecrireJour, ecrireMois, fuseauDe, nomMoyen, NBSP, pluriel, pourcent, Refus, telecharger } from "./commun";
import type { ClotureVue, ComptesVus, CompteLigne, ControleCloture, JournalVu } from "./formes";

const ONGLETS = [["journal", "Journal"], ["exports", "Exports"], ["comptes", "Comptes"], ["clotures", "Clôtures"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Comptabilite() {
  const { base, etablissement } = useEtablissement();
  const [params, setParams] = useSearchParams();
  const courant = aujourdhuiDans(fuseauDe(etablissement)).slice(0, 7);
  const demande = params.get("mois");
  const mois = demande && /^\d{4}-(0[1-9]|1[0-2])$/.test(demande) ? demande : courant;
  const onglet: Onglet = ONGLETS.find(([k]) => k === params.get("onglet"))?.[0] ?? "journal";
  const changer = (fn: (p: URLSearchParams) => void) => setParams((p) => { const n = new URLSearchParams(p); fn(n); return n; }, { replace: true });
  const [etat, recharger] = useCharge(() => api<JournalVu>("GET", `${base}/comptabilite/journal?mois=${mois}`), [base, mois]);

  const tete = <Tete titre="Comptabilité" sous="Ventes préparées pour votre comptable" />;
  if (etat.phase === "erreur") return <>{tete}<Echec erreur={etat.erreur} recharger={recharger} quoi="la comptabilité" /></>;

  return (
    <>
      {tete}
      <div className="cp-mois">
        <button type="button" className="fd-round" aria-label="Mois précédent" onClick={() => changer((p) => p.set("mois", decalerMois(mois, -1)))}><Ic i={ChevronLeft} /></button>
        <h2 className="fd-section-title cp-mois-nom" aria-live="polite">{ecrireMois(mois)}</h2>
        <button type="button" className="fd-round" aria-label="Mois suivant" disabled={mois >= courant} onClick={() => changer((p) => p.set("mois", decalerMois(mois, 1)))}><Ic i={ChevronRight} /></button>
        {mois !== courant && <button type="button" className="fd-btn fd-btn--small" onClick={() => changer((p) => p.delete("mois"))}>Revenir au mois en cours</button>}
      </div>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Comptabilité">
        {ONGLETS.map(([k, nom]) => <button type="button" className="fd-tabs-item" role="tab" key={k} aria-selected={onglet === k} onClick={() => changer((p) => p.set("onglet", k))}>{nom}</button>)}
      </div>

      {onglet === "journal" && (etat.phase === "chargement" ? <Attente quoi="du journal" /> : <Journal j={etat.donnees} mois={mois} />)}
      {onglet === "exports" && <Exports mois={mois} clos={etat.phase === "pret" && etat.donnees.clos.includes(mois)} />}
      {onglet === "comptes" && <Comptes />}
      {onglet === "clotures" && <Clotures mois={mois} courant={courant} onCloture={recharger} />}
    </>
  );
}

// ---------- Le journal

function Journal({ j, mois }: { j: JournalVu; mois: string }) {
  const large = useLarge();
  const t = j.totaux, clos = j.clos.includes(mois);
  if (t.parJour.length === 0 && t.parMoyen.length === 0) return (
    <>
      {clos && <BandeauClos />}
      <Vide icone={BookCheck} pastel={5} titre={`Aucune vente en ${ecrireMois(mois)}`}>Le journal se remplit avec les additions réglées. Choisissez un autre mois, ou revenez après le prochain service.</Vide>
    </>
  );
  return (
    <div className="st-col st-col--large cp-journal">
      {clos && <BandeauClos />}
      <p className="fd-caption">{j.mention}</p>
      <div className="cp-chiffres">
        <div className="fd-kpi cp-chiffre"><span>Ventes hors taxes</span><b>{ecrireMontant(t.total.ht)}</b></div>
        <div className="fd-kpi cp-chiffre"><span>TVA</span><b>{ecrireMontant(t.total.tva)}</b></div>
        <div className="fd-kpi cp-chiffre"><span>Ventes toutes taxes</span><b>{ecrireMontant(t.total.ttc)}</b></div>
      </div>

      <section aria-label="Ventes par jour">
        <div className="fd-section-header"><h2>Ventes par jour</h2></div>
        {large ? (
          <table className="fd-table st-table">
            <thead><tr><th>Jour</th><th className="is-num">Hors taxes</th><th className="is-num">TVA</th><th className="is-num">Toutes taxes</th></tr></thead>
            <tbody>{t.parJour.filter((x) => x.ttc || x.tva || x.ht).map((x) => (
              <tr key={x.jour}><td>{ecrireJour(x.jour)}</td><td className="is-num">{ecrireMontant(x.ht)}</td><td className="is-num">{ecrireMontant(x.tva)}</td><td className="is-num is-strong">{ecrireMontant(x.ttc)}</td></tr>
            ))}</tbody>
          </table>
        ) : (
          <div role="list">{t.parJour.filter((x) => x.ttc || x.tva || x.ht).map((x) => (
            <div className="fd-row cp-row" role="listitem" key={x.jour}>
              <span className="fd-row-main"><span className="fd-row-title">{ecrireJour(x.jour)}</span><span className="fd-row-sub st-sub-souple">Hors taxes {ecrireMontant(x.ht)}, TVA {ecrireMontant(x.tva)}</span></span>
              <span className="fd-row-end">{ecrireMontant(x.ttc)}</span>
            </div>
          ))}</div>
        )}
      </section>

      <section aria-label="Ventes par taux de TVA">
        <div className="fd-section-header"><h2>Par taux de TVA</h2></div>
        <div role="list">{t.parTaux.map((x) => (
          <div className="fd-row cp-row" role="listitem" key={x.taux}>
            <span className="fd-row-main"><span className="fd-row-title">TVA à {pourcent(x.taux)}</span><span className="fd-row-sub st-sub-souple">Hors taxes {ecrireMontant(x.ht)}, TVA {ecrireMontant(x.tva)}</span></span>
            <span className="fd-row-end">{ecrireMontant(x.ttc)}</span>
          </div>
        ))}</div>
      </section>

      <section aria-label="Encaissements">
        <div className="fd-section-header"><h2>Encaissements par moyen de paiement</h2></div>
        {t.parMoyen.length === 0 ? <p className="fd-caption">Aucun encaissement ce mois-ci.</p> : (
          <div role="list">{t.parMoyen.map((x) => (
            <div className="fd-row cp-row" role="listitem" key={x.moyen}>
              <span className="fd-row-main"><span className="fd-row-title">{nomMoyen(x.moyen)}</span><span className="fd-row-sub st-sub-souple">{pluriel(x.nombre, "paiement", "paiements")}</span></span>
              <span className="fd-row-end">{ecrireMontant(x.montant)}</span>
            </div>
          ))}</div>
        )}
        <p className="fd-caption st-note">
          {t.rapprochement.ecart === 0
            ? `Les ventes (${ecrireMontant(t.rapprochement.ventes)}) retombent sur les encaissements (${ecrireMontant(t.rapprochement.encaisse)})${t.rapprochement.resteAEncaisser ? ` et ${ecrireMontant(t.rapprochement.resteAEncaisser)} restent à encaisser.` : "."}`
            : `Écart de ${ecrireMontant(t.rapprochement.ecart)} entre les ventes et les encaissements : parlez-en à votre comptable.`}
        </p>
      </section>

      <section aria-label="Pourboires">
        <div className="fd-section-header"><h2>Pourboires, à part des ventes</h2></div>
        {t.pourboires === 0 ? <p className="fd-caption">Aucun pourboire ce mois-ci.</p> : (
          <>
            <p><b className="fd-amount">{ecrireMontant(t.pourboires)}</b> <span className="fd-caption">à reverser à l’équipe, hors des ventes et de la TVA.</span></p>
            <div role="list">{t.parMoyen.filter((x) => x.pourboires > 0).map((x) => (
              <div className="fd-row cp-row" role="listitem" key={x.moyen}><span className="fd-row-main"><span className="fd-row-title">{nomMoyen(x.moyen)}</span></span><span className="fd-row-end">{ecrireMontant(x.pourboires)}</span></div>
            ))}</div>
          </>
        )}
      </section>
    </div>
  );
}

function BandeauClos() {
  return (
    <div className="fd-banner cp-bandeau"><Ic i={Lock} /><div className="fd-banner-main"><b>Ce mois est clôturé.</b><span>Ses chiffres sont figés tels qu’ils étaient à la clôture : une addition corrigée ensuite ne les change pas.</span></div></div>
  );
}

// ---------- Les exports

const EXPORTS: { format: string; nom: string; texte: string }[] = [
  { format: "ventes", nom: "Ventes", texte: "Un tableau des ventes par jour, par famille de produits et par taux de TVA." },
  { format: "paiements", nom: "Encaissements", texte: "Les paiements par jour et par moyen de paiement." },
  { format: "ecritures", nom: "Écritures comptables", texte: "Les écritures du mois, prêtes à être reprises par votre comptable." },
  { format: "fec", nom: "Fichier des écritures comptables (FEC)", texte: "Le fichier réglementaire français, pour votre comptable ou un contrôle." },
];

function Exports({ mois, clos }: { mois: string; clos: boolean }) {
  const { base, etablissement } = useEtablissement();
  const dire = useDire();
  const [occupe, setOccupe] = useState<string | null>(null);
  const exporter = async (format: string) => {
    setOccupe(format);
    try { dire(`Le fichier ${await telecharger(`${base}/comptabilite/export?mois=${mois}&format=${format}`, `compta-${format}-${mois}.csv`)} est téléchargé.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  const liste = EXPORTS.filter((x) => x.format !== "fec" || etablissement.pays === "FR");
  return (
    <div className="st-col">
      <p className="fd-caption">Chaque fichier couvre {ecrireMois(mois)}{clos ? ", tel qu’il a été clôturé" : ""}. Les montants sont écrits avec une virgule et les colonnes séparées par un point-virgule : ils s’ouvrent dans un tableur.</p>
      <div role="list">{liste.map((x) => (
        <div className="fd-row cp-row" role="listitem" key={x.format}>
          <span className="fd-row-main"><span className="fd-row-title st-titre-souple">{x.nom}</span><span className="fd-row-sub st-sub-souple">{x.texte}</span></span>
          <Bouton classe="fd-btn--small" occupe={occupe === x.format} onClick={() => void exporter(x.format)}>{occupe !== x.format && <Ic i={Download} />}Télécharger</Bouton>
        </div>
      ))}</div>
      {etablissement.pays !== "FR" && <p className="fd-caption">Le fichier des écritures comptables (FEC) ne concerne que la France. Les formats belges restent à préciser avec votre comptable.</p>}
    </div>
  );
}

// ---------- Les comptes

const NOMS_DE_CLE: Record<string, string> = { vente: "Ventes", tva: "TVA collectée", paiement: "Encaissements, tous moyens", "paiement:especes": "Encaissements en espèces", pourboire: "Pourboires à reverser", attente: "Additions non encaissées" };
function nomDeCle(cle: string): string {
  if (NOMS_DE_CLE[cle]) return NOMS_DE_CLE[cle];
  const [quoi, a, b] = cle.split(":");
  if (quoi === "vente") return `Ventes de la famille « ${a} »${b ? `, TVA à ${pourcent(Number(b))}` : ""}`;
  if (quoi === "tva") return `TVA à ${pourcent(Number(a))}`;
  if (quoi === "paiement") return `Encaissements : ${nomMoyen(a ?? "")}`;
  return cle;
}

function Comptes() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ComptesVus>("GET", `${base}/comptabilite/comptes`), [base]);
  const [edition, setEdition] = useState<CompteLigne | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les comptes" />;
  if (etat.phase === "chargement") return <Attente quoi="des comptes" lignes={6} />;
  const c = etat.donnees, peutRegler = peut("comptabilite.regler");
  const regle = (cle: string) => c.regles.find((r) => r.cle === cle);
  const supplementaires = c.regles.filter((r) => !c.parDefaut.some((d) => d.cle === r.cle));
  const lignes = [...c.parDefaut.map((d) => ({ cle: d.cle, courant: regle(d.cle) ?? d, propose: d, regle: !!regle(d.cle) })), ...supplementaires.map((r) => ({ cle: r.cle, courant: r, propose: null, regle: true }))];
  const revenir = async (cle: string) => {
    try { await api("DELETE", `${base}/comptabilite/comptes?cle=${encodeURIComponent(cle)}`); await recharger(); dire("Le compte proposé par défaut est de retour."); }
    catch (e) { dire(messageDe(e), { alerte: true }); }
  };
  return (
    <div className="st-col">
      <div className="fd-banner fd-banner--warning cp-bandeau"><Ic i={ShieldAlert} /><div className="fd-banner-main"><b>À valider par votre comptable</b><span>{c.mention} Feedy n’est pas un logiciel de comptabilité : ces comptes ne sont que des propositions.</span></div></div>
      <p className="fd-caption">Un réglage vaut pour les mois à venir et pour ceux qui ne sont pas clôturés. Un mois clôturé ne change pas.</p>
      <div role="list" aria-label="Comptes">{lignes.map((l) => (
        <div className="fd-row cp-row" role="listitem" key={l.cle}>
          <span className="fd-row-main">
            <span className="fd-row-title st-titre-souple">{nomDeCle(l.cle)} {l.regle ? <span className="fd-tag fd-tag--tint">Réglé par vous</span> : <span className="fd-tag">Proposé par défaut</span>}</span>
            <span className="fd-row-sub st-sub-souple">Compte {l.courant.numero}, {l.courant.libelle}</span>
          </span>
          {peutRegler && (
            <span className="st-line st-line--serre">
              <button type="button" className="fd-btn fd-btn--small" aria-label={`Modifier le compte ${nomDeCle(l.cle)}`} onClick={() => setEdition({ cle: l.cle, numero: l.courant.numero, libelle: l.courant.libelle })}><Ic i={Pencil} />Modifier</button>
              {l.regle && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" aria-label={`Revenir au compte proposé pour ${nomDeCle(l.cle)}`} onClick={() => void revenir(l.cle)}><Ic i={Undo2} />Revenir au compte proposé</button>}
            </span>
          )}
        </div>
      ))}</div>
      {!peutRegler && <p className="fd-caption">Votre rôle permet de lire ces comptes, pas de les régler.</p>}
      {edition && <ReglerCompte compte={edition} nom={nomDeCle(edition.cle)} onFermer={() => setEdition(null)} onFait={recharger} />}
    </div>
  );
}

function ReglerCompte({ compte, nom, onFermer, onFait }: { compte: CompteLigne; nom: string; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [numero, setNumero] = useState(compte.numero);
  const [libelle, setLibelle] = useState(compte.libelle);
  const [erreur, setErreur] = useState<{ numero?: string; libelle?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const e: typeof erreur = {};
    if (!/^\d{3,10}$/.test(numero.trim())) e.numero = "Un numéro de compte s’écrit avec 3 à 10 chiffres, par exemple 707100.";
    if (!libelle.trim()) e.libelle = "Donnez un nom à ce compte, par exemple « Ventes de boissons ».";
    setErreur(e);
    if (e.numero || e.libelle) return;
    setOccupe(true);
    try { await api("PUT", `${base}/comptabilite/comptes`, { cle: compte.cle, numero: numero.trim(), libelle: libelle.trim() }); await onFait(); dire("Le compte est réglé. Pensez à le faire valider par votre comptable."); onFermer(); }
    catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Régler le compte : ${nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Enregistrer le compte</Bouton></>}>
      <p>À valider par votre comptable : c’est lui qui choisit les comptes de votre plan comptable.</p>
      <Champ id="compte-numero" libelle="Numéro du compte" valeur={numero} onChange={(v) => { setNumero(v); setErreur({}); }} erreur={erreur.numero} inputMode="numeric" autoComplete="off" autoFocus />
      <Champ id="compte-libelle" libelle="Nom du compte" valeur={libelle} onChange={(v) => { setLibelle(v); setErreur({}); }} erreur={erreur.libelle} autoComplete="off" />
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

// ---------- Les clôtures

function Clotures({ mois, courant, onCloture }: { mois: string; courant: string; onCloture: () => Promise<void> }) {
  const { base, etablissement, peut } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<ClotureVue[]>("GET", `${base}/comptabilite/clotures`), [base]);
  const [fenetre, setFenetre] = useState(false);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les clôtures" />;
  if (etat.phase === "chargement") return <Attente quoi="des clôtures" lignes={3} />;
  const fuseau = fuseauDe(etablissement), faites = etat.donnees, deja = faites.some((c) => c.mois === mois), termine = mois < courant;
  return (
    <div className="st-col st-col--large">
      <section aria-label={`Clôturer ${ecrireMois(mois)}`}>
        <div className="fd-section-header"><h2>Clôturer {ecrireMois(mois)}</h2></div>
        <p>Clôturer un mois fige ses chiffres : le mois ne bougera plus, même si une addition est corrigée ensuite. Les exports de ce mois seront toujours les mêmes. Cela ne bloque rien d’autre dans Feedy et cela ne se défait pas.</p>
        {deja ? <p className="fd-tag fd-tag--positive cp-tag-seul"><Ic i={Lock} />Ce mois est déjà clôturé</p>
          : !termine ? <p className="fd-caption">Ce mois n’est pas terminé. Vous pourrez le clôturer à partir du mois suivant.</p>
          : peut("comptabilite.cloturer") ? <button type="button" className="fd-btn fd-btn--small st-bloc" onClick={() => setFenetre(true)}><Ic i={Lock} />Clôturer {ecrireMois(mois)}</button>
          : <p className="fd-caption">Votre rôle ne permet pas de clôturer un mois : demandez au gérant.</p>}
      </section>
      <section aria-label="Mois clôturés">
        <div className="fd-section-header"><h2>Mois clôturés</h2></div>
        {faites.length === 0 ? <p className="fd-caption">Aucun mois clôturé pour le moment.</p> : (
          <div role="list">{faites.map((c) => <LigneCloture key={c.mois} c={c} fuseau={fuseau} />)}</div>
        )}
      </section>
      {fenetre && <ConfirmerCloture mois={mois} onFermer={() => setFenetre(false)} onFaite={async () => { await Promise.all([recharger(), onCloture()]); }} />}
    </div>
  );
}

function LigneCloture({ c, fuseau }: { c: ClotureVue; fuseau: string | undefined }) {
  const { base } = useEtablissement();
  const [occupe, setOccupe] = useState(false);
  const [controle, setControle] = useState<ControleCloture | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const verifier = async () => {
    setOccupe(true); setRefus(null);
    try { setControle(await api<ControleCloture>("GET", `${base}/comptabilite/clotures/${c.mois}/controle`)); }
    catch (e) { setRefus(e instanceof ErreurApi ? e.message : "La vérification a échoué. Réessayez dans un instant."); } finally { setOccupe(false); }
  };
  return (
    <div className="fd-row cp-row" role="listitem">
      <span className="fd-row-main">
        <span className="fd-row-title st-titre-souple">{ecrireMois(c.mois)} <span className="fd-tag"><Ic i={Lock} />Clôturé</span></span>
        <span className="fd-row-sub st-sub-souple">Le {ecrireInstant(c.closLe, fuseau)}. Ventes toutes taxes : {ecrireMontant(c.totaux.total.ttc)}.</span>
        {controle && (controle.identique
          ? <span className="fd-row-sub st-sub-souple">Les additions d’aujourd’hui donnent les mêmes chiffres que la clôture.</span>
          : <span className="fd-row-sub st-sub-souple">Une addition a bougé depuis : {ecrireMontant(controle.aujourdhui.ttc)} aujourd’hui contre {ecrireMontant(controle.fige.ttc)} à la clôture. Le mois figé ne change pas : parlez-en à votre comptable.</span>)}
        <Refus>{refus}</Refus>
      </span>
      <Bouton classe="fd-btn--small" occupe={occupe} onClick={() => void verifier()}>Comparer avec aujourd’hui</Bouton>
    </div>
  );
}

function ConfirmerCloture({ mois, onFermer, onFaite }: { mois: string; onFermer: () => void; onFaite: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/comptabilite/clotures`, { mois }); await onFaite(); dire(`${ecrireMois(mois)} est clôturé. Ses chiffres ne bougeront plus.`); onFermer(); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Clôturer ${ecrireMois(mois)} ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Ne pas clôturer</Bouton><Bouton type="submit" occupe={occupe}>Clôturer le mois</Bouton></>}>
      <p>Après la clôture, <b>{ecrireMois(mois)} ne bougera plus</b>{NBSP}: ses ventes, ses encaissements et ses exports resteront ceux d’aujourd’hui, même si une addition est corrigée ensuite. Cela ne se défait pas.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
