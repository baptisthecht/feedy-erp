/** Une enseigne (A47) : ses réglages et ses horaires, son choix de plats avec leur nom et leur prix à elle, et la prise d'une commande pour elle. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { ArrowLeft, Plus, ShoppingBag, Store, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, messageDe, type Plat } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, EchecReseau, lireNombre, NBSP, pluriel, Refus, saisieMontant } from "./commun";
import type { CarteEnseigne, CommandeMarquePrise, EnseigneVue, HorairesMarque, PlateformeVue } from "./formes";
import "./reseau.css";

const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

/** « 12:00-14:30, 19h-22h » devient [["12:00","14:30"],["19:00","22:00"]] ; une phrase d'erreur sinon. */
function lireJour(texte: string, nom: string): [string, string][] | string {
  if (!texte.trim()) return [];
  const sortie: [string, string][] = [];
  for (const morceau of texte.split(/[,;]/)) {
    const m = /^\s*(\d{1,2})\s*[:h]\s*(\d{0,2})\s*[-–à]\s*(\d{1,2})\s*[:h]\s*(\d{0,2})\s*$/.exec(morceau);
    const t = (h: string, mn: string) => `${h.padStart(2, "0")}:${(mn || "00").padStart(2, "0")}`;
    if (!m) return `${nom} : écrivez les services sous la forme 12:00-14:30, 19:00-22:30.`;
    const [a, b] = [t(m[1]!, m[2]!), t(m[3]!, m[4]!)];
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(a) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(b)) return `${nom} : une heure n’est pas valide.`;
    if (a >= b) return `${nom} : un service doit finir après avoir commencé.`;
    if (sortie.length && a < sortie[sortie.length - 1]![1]) return `${nom} : deux services se chevauchent.`;
    sortie.push([a, b]);
  }
  return sortie;
}
const ecrireJourTexte = (services: [string, string][] | undefined) => (services ?? []).map(([a, b]) => `${a}-${b}`).join(", ");

export function MarqueFiche() {
  const { marqueId } = useParams();
  const { base, peut } = useEtablissement();
  const nouvelle = !marqueId;
  const [etat, recharger] = useCharge(async () => {
    if (nouvelle) return { enseigne: null, plateformes: await api<PlateformeVue[]>("GET", `${base}/plateformes`).catch(() => [] as PlateformeVue[]) };
    const [liste, plateformes] = await Promise.all([api<EnseigneVue[]>("GET", `${base}/marques`), api<PlateformeVue[]>("GET", `${base}/plateformes`).catch(() => [] as PlateformeVue[])]);
    return { enseigne: liste.find((e) => e.id === marqueId) ?? null, plateformes };
  }, [base, marqueId]);
  const retour = <Link className="fd-btn fd-btn--small fd-btn--secondary st-debut" to="/marques"><Ic i={ArrowLeft} />Toutes les enseignes</Link>;

  if (etat.phase === "erreur") return <><Tete titre="Enseigne" />{retour}<EchecReseau erreur={etat.erreur} recharger={recharger} quoi="cette enseigne" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Enseigne" /><Attente quoi="de l’enseigne" /></>;
  const { enseigne, plateformes } = etat.donnees, gere = peut("marques-virtuelles.gerer");
  if (!nouvelle && !enseigne) return <><Tete titre="Enseigne" />{retour}<Vide icone={Store} pastel={6} titre="Cette enseigne n’existe pas">Elle a peut-être été supprimée. Revenez à la liste des enseignes.</Vide></>;
  return (
    <>
      <Tete titre={enseigne ? enseigne.nom : "Créer une enseigne"} sous={enseigne ? (enseigne.ouverte ? "Ouverte maintenant" : enseigne.active ? "Fermée maintenant" : "Désactivée") : "Un nom, des horaires, puis ses plats"} />
      {retour}
      <div className="st-col st-col--large st-bloc">
        {!gere && <p className="fd-caption">Votre rôle permet de voir cette enseigne, pas de la modifier.</p>}
        <Reglages enseigne={enseigne} plateformes={plateformes} gere={gere} onFait={recharger} />
        {enseigne && <CarteDeLEnseigne id={enseigne.id} gere={gere} />}
      </div>
    </>
  );
}

// ---------- Les réglages

function Reglages({ enseigne, plateformes, gere, onFait }: { enseigne: EnseigneVue | null; plateformes: PlateformeVue[]; gere: boolean; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [nom, setNom] = useState(enseigne?.nom ?? "");
  const [active, setActive] = useState(enseigne?.active ?? true);
  const [toujours, setToujours] = useState(enseigne ? enseigne.horaires === null : true);
  const [jours, setJours] = useState<string[]>(() => JOURS.map((_, n) => ecrireJourTexte(enseigne?.horaires?.[String(n + 1)])));
  const [emballage, setEmballage] = useState(enseigne?.emballage ?? "");
  const [consignes, setConsignes] = useState(enseigne?.consignes ?? "");
  const [choisies, setChoisies] = useState<Set<string>>(new Set(enseigne?.plateformes ?? []));
  const [erreur, setErreur] = useState<{ nom?: string; horaires?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const cles = [...new Set([...plateformes.map((p) => p.plateforme), ...(enseigne?.plateformes ?? [])])];
  const nomPlateforme = (k: string) => plateformes.find((p) => p.plateforme === k)?.libelle ?? k;

  const enregistrer = async () => {
    const e: typeof erreur = {};
    if (!nom.trim()) e.nom = "Donnez un nom à l’enseigne : c’est lui que verront les clients et la cuisine.";
    let horaires: HorairesMarque | null = null;
    if (!toujours) {
      horaires = {};
      for (let n = 0; n < 7; n++) { const r = lireJour(jours[n]!, JOURS[n]!); if (typeof r === "string") { e.horaires = r; break; } if (r.length) horaires[String(n + 1)] = r; }
      if (!e.horaires && Object.keys(horaires).length === 0) e.horaires = "Indiquez les services d’au moins un jour, ou cochez « Ouverte à toute heure ».";
    }
    setErreur(e);
    if (e.nom || e.horaires) return;
    setOccupe(true);
    const corps = { nom: nom.trim(), horaires, emballage: emballage.trim() || null, consignes: consignes.trim() || null, plateformes: [...choisies] };
    try {
      if (enseigne) { await api("PATCH", `${base}/marques/${enseigne.id}`, { ...corps, active }); await onFait(); dire("L’enseigne est enregistrée."); }
      else { const r = await api<{ id: string }>("POST", `${base}/marques`, corps); dire("L’enseigne est créée. Choisissez maintenant ses plats."); aller(`/marques/${r.id}`); }
    } catch (x) { setErreur({ autre: messageDe(x) }); } finally { setOccupe(false); }
  };
  return (
    <form className="st-col rs-etroit" onSubmit={(ev) => { ev.preventDefault(); void enregistrer(); }} noValidate aria-label="Réglages de l’enseigne">
      <div className="fd-section-header"><h2>Réglages</h2></div>
      <Champ id="m-nom" libelle="Nom de l’enseigne" valeur={nom} onChange={(v) => { setNom(v); setErreur({}); }} erreur={erreur.nom} disabled={!gere} autoComplete="off" />
      {enseigne && (
        <label className="fd-setting"><span>Enseigne active<span className="fd-caption" style={{ display: "block" }}>Désactivée, elle ne prend plus de commande.</span></span>
          <input className="fd-switch" type="checkbox" role="switch" checked={active} disabled={!gere} onChange={(e) => setActive(e.target.checked)} /></label>
      )}
      <fieldset className="rs-fiche">
        <legend>Horaires</legend>
        <label className="rs-case"><input className="fd-tick" type="checkbox" checked={toujours} disabled={!gere} onChange={(e) => { setToujours(e.target.checked); setErreur({}); }} />Ouverte à toute heure</label>
        {!toujours && (
          <div className="st-col">
            <p className="fd-caption">Les services de chaque jour, par exemple 12:00-14:30, 19:00-22:30. Laissez vide un jour de fermeture. Ce sont les horaires de l’enseigne : ceux de l’établissement ne la concernent pas.</p>
            <div className="rs-champs">{JOURS.map((j, n) => <Champ key={j} id={`m-jour-${n}`} libelle={j} valeur={jours[n]!} onChange={(v) => { setJours((js) => js.map((x, i) => i === n ? v : x)); setErreur({}); }} disabled={!gere} autoComplete="off" />)}</div>
          </div>
        )}
        <Refus>{erreur.horaires}</Refus>
      </fieldset>
      <Champ id="m-emballage" libelle="Emballage (facultatif)" valeur={emballage} onChange={setEmballage} aide="Affiché sur le bon de cuisine, par exemple : boîte noire avec le logo." disabled={!gere} autoComplete="off" />
      <Champ id="m-consignes" libelle="Consignes pour la cuisine (facultatif)" valeur={consignes} onChange={setConsignes} aide="Par exemple : sauce à part, couverts en bois." disabled={!gere} autoComplete="off" />
      {cles.length > 0 && (
        <fieldset className="rs-fiche">
          <legend>Plateformes où l’enseigne est vendue</legend>
          <div className="rs-cases">{cles.map((k) => (
            <label className="rs-case" key={k}><input className="fd-tick" type="checkbox" checked={choisies.has(k)} disabled={!gere} onChange={(e) => setChoisies((s) => { const n = new Set(s); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />{nomPlateforme(k)}</label>
          ))}</div>
        </fieldset>
      )}
      <Refus>{erreur.autre}</Refus>
      {gere && <div className="rs-actions"><Bouton type="submit" classe="fd-btn--small" occupe={occupe}>{enseigne ? "Enregistrer l’enseigne" : "Créer l’enseigne"}</Bouton></div>}
    </form>
  );
}

// ---------- La carte de l'enseigne

function CarteDeLEnseigne({ id, gere }: { id: string; gere: boolean }) {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(async () => {
    const [carte, plats] = await Promise.all([api<CarteEnseigne>("GET", `${base}/marques/${id}/carte`), api<Plat[]>("GET", `${base}/carte`).catch(() => [] as Plat[])]);
    return { carte, plats };
  }, [base, id]);
  const [saisies, setSaisies] = useState<Record<string, { nom?: string; prix?: string }>>({});
  const [ajout, setAjout] = useState("");
  const [occupe, setOccupe] = useState<string | null>(null);
  const [refus, setRefus] = useState<string | null>(null);
  const [commande, setCommande] = useState(false);
  if (etat.phase === "erreur") return <EchecReseau erreur={etat.erreur} recharger={recharger} quoi="la carte de l’enseigne" />;
  if (etat.phase === "chargement") return <Attente quoi="de la carte" lignes={3} />;
  const { carte, plats } = etat.donnees, libres = plats.filter((p) => !carte.plats.some((c) => c.platId === p.id));

  const regler = async (platId: string, corps: { nom?: string; prix?: number }, fait: string) => {
    setOccupe(platId); setRefus(null);
    try { await api("PUT", `${base}/marques/${id}/plats/${platId}`, corps); await recharger(); setSaisies((s) => { const n = { ...s }; delete n[platId]; return n; }); dire(fait); return true; }
    catch (e) { setRefus(messageDe(e)); return false; } finally { setOccupe(null); }
  };
  const enregistrer = (p: CarteEnseigne["plats"][number]) => {
    const s = saisies[p.platId] ?? {}, corps: { nom?: string; prix?: number } = {};
    if (s.nom !== undefined) corps.nom = s.nom;
    try { if (s.prix !== undefined) { corps.prix = lireMontant(s.prix); if (corps.prix < 0) throw new Error(); } }
    catch { setRefus(`Le prix de « ${p.nom} » n’est pas lisible. Écrivez un montant en euros, par exemple 14,50.`); return; }
    if (corps.nom !== undefined && !corps.nom.trim()) { setRefus("Le plat doit avoir un nom dans l’enseigne."); return; }
    void regler(p.platId, corps, `« ${corps.nom ?? p.nom} » est enregistré dans l’enseigne.`);
  };
  const retirer = async (p: CarteEnseigne["plats"][number]) => {
    setOccupe(p.platId); setRefus(null);
    try { await api("DELETE", `${base}/marques/${id}/plats/${p.platId}`); await recharger(); dire(`« ${p.nom} » est retiré de l’enseigne.`); }
    catch (e) { setRefus(messageDe(e)); } finally { setOccupe(null); }
  };
  return (
    <section aria-label="Carte de l’enseigne" className="st-col">
      <div className="fd-section-header"><h2>Les plats de l’enseigne</h2></div>
      <p className="fd-caption">Un plat de la Carte vendu sous un autre nom et à un autre prix. S’il est épuisé ou qu’un ingrédient manque, il est indisponible ici aussi.</p>
      <Refus>{refus}</Refus>
      {gere && libres.length > 0 && (
        <div className="rs-actions">
          <div className="fd-field"><label htmlFor="ma-ajout">Ajouter un plat de la Carte</label>
            <select className="fd-input" id="ma-ajout" value={ajout} onChange={(e) => setAjout(e.target.value)}><option value="">Choisir un plat</option>{libres.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select>
          </div>
          <Bouton classe="fd-btn--small" disabled={!ajout} occupe={occupe === ajout} onClick={() => void regler(ajout, {}, "Le plat est ajouté, avec son nom et son prix de la Carte. Vous pouvez les changer.").then((ok) => { if (ok) setAjout(""); })}><Ic i={Plus} />Ajouter</Bouton>
        </div>
      )}
      {carte.plats.length === 0 ? (
        <Vide icone={Store} pastel={4} titre="Aucun plat dans cette enseigne">{gere ? "Ajoutez un plat de la Carte pour que l’enseigne puisse le vendre." : "Aucun plat n’a encore été choisi pour cette enseigne."}</Vide>
      ) : (
        <div role="list" aria-label="Plats de l’enseigne">
          {carte.plats.map((p) => {
            const s = saisies[p.platId] ?? {}, modifie = (s.nom !== undefined && s.nom !== p.nom) || (s.prix !== undefined && s.prix !== saisieMontant(p.prix));
            return (
              <div className="fd-row rs-row" role="listitem" key={p.platId}>
                <span className="fd-row-main">
                  <span className="fd-row-title st-titre-souple">{gere ? <span className="fd-field"><label className="fd-caption" htmlFor={`mn-${p.platId}`}>Nom dans l’enseigne</label><input className="fd-input" id={`mn-${p.platId}`} autoComplete="off" value={s.nom ?? p.nom} onChange={(e) => setSaisies((x) => ({ ...x, [p.platId]: { ...x[p.platId], nom: e.target.value } }))} /></span> : p.nom} {p.disponible ? <span className="fd-tag fd-tag--positive">Disponible</span> : <span className="fd-tag fd-tag--warning">Indisponible</span>}</span>
                  <span className="fd-row-sub st-sub-souple">Dans la Carte : {p.nomDansLaCarte}.{p.raison ? ` ${p.raison}` : ""}</span>
                </span>
                {gere ? (
                  <span className="rs-actions">
                    <span className="fd-field"><label className="fd-caption" htmlFor={`mp-${p.platId}`}>Prix{NBSP}(€)</label><input className="fd-input" id={`mp-${p.platId}`} inputMode="decimal" autoComplete="off" value={s.prix ?? saisieMontant(p.prix)} onChange={(e) => setSaisies((x) => ({ ...x, [p.platId]: { ...x[p.platId], prix: e.target.value } }))} /></span>
                    {modifie && <Bouton classe="fd-btn--small" occupe={occupe === p.platId} onClick={() => enregistrer(p)}>Enregistrer</Bouton>}
                    <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" aria-label={`Retirer ${p.nom} de l’enseigne`} onClick={() => void retirer(p)}><Ic i={Trash2} />Retirer</button>
                  </span>
                ) : <span className="fd-row-end">{ecrireMontant(p.prix)}</span>}
              </div>
            );
          })}
        </div>
      )}
      {peut("marques-virtuelles.commander") && carte.plats.length > 0 && (
        <div className="rs-actions">
          <Bouton classe="fd-btn--small" disabled={!carte.active || !carte.ouverte} onClick={() => setCommande(true)}><Ic i={ShoppingBag} />Prendre une commande</Bouton>
          {!carte.active ? <span className="fd-caption">L’enseigne est désactivée.</span> : !carte.ouverte ? <span className="fd-caption">L’enseigne est fermée à cette heure.</span> : null}
        </div>
      )}
      {commande && <Commander carte={carte} onFermer={() => setCommande(false)} onFait={recharger} />}
    </section>
  );
}

function Commander({ carte, onFermer, onFait }: { carte: CarteEnseigne; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [canal, setCanal] = useState<"livraison" | "emporter">("livraison");
  const [client, setClient] = useState("");
  const [telephone, setTelephone] = useState("");
  const [quantites, setQuantites] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { setErreur(null); }, [quantites]);
  const valider = async () => {
    const lignes = Object.entries(quantites).map(([platId, q]) => ({ platId, quantite: Math.round(lireNombre(q)) })).filter((l) => l.quantite > 0);
    if (lignes.length === 0) { setErreur("Indiquez la quantité d’au moins un plat."); return; }
    setOccupe(true); setErreur(null);
    try {
      const r = await api<CommandeMarquePrise>("POST", `${base}/marques/${carte.id}/commandes`, { canal, lignes, ...((client.trim() || telephone.trim()) && { client: { ...(client.trim() && { nom: client.trim() }), ...(telephone.trim() && { telephone: telephone.trim() }) } }) });
      await onFait(); dire(`Commande n° ${r.numero} partie en cuisine pour ${r.enseigne}.`); onFermer();
    } catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  const disponibles = carte.plats.filter((p) => p.disponible);
  return (
    <Fenetre titre={`Prendre une commande pour ${carte.nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Envoyer en cuisine</Bouton></>}>
      <div className="fd-field"><label htmlFor="mc-canal">Pour</label>
        <select className="fd-input" id="mc-canal" value={canal} onChange={(e) => setCanal(e.target.value as "livraison" | "emporter")}><option value="livraison">Une livraison</option><option value="emporter">Une vente à emporter</option></select>
      </div>
      <div className="rs-champs">
        <Champ id="mc-client" libelle="Nom du client (facultatif)" valeur={client} onChange={setClient} autoComplete="off" />
        <Champ id="mc-tel" libelle="Téléphone (facultatif)" valeur={telephone} onChange={setTelephone} inputMode="tel" autoComplete="off" />
      </div>
      <fieldset className="rs-fiche">
        <legend>Plats ({pluriel(disponibles.length, "disponible", "disponibles")})</legend>
        {disponibles.length === 0 ? <p>Aucun plat de cette enseigne n’est disponible maintenant.</p> : disponibles.map((p) => (
          <div className="rs-ligne-plat" key={p.platId}>
            <span><b>{p.nom}</b><span className="fd-caption"> {ecrireMontant(p.prix)}</span></span>
            <Champ id={`mq-${p.platId}`} libelle="Quantité" valeur={quantites[p.platId] ?? ""} onChange={(v) => setQuantites((q) => ({ ...q, [p.platId]: v }))} inputMode="numeric" placeholder="0" autoComplete="off" />
          </div>
        ))}
      </fieldset>
      <Refus>{erreur}</Refus>
    </Fenetre>
  );
}
