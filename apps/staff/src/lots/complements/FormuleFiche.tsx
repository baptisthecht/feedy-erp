/** La fiche d'une formule : créer ou modifier son nom, ses trois prix, sa disponibilité et ses étapes (chacune avec ses plats de la carte). */
import { lireMontant } from "@feedy/core";
import { ChevronDown, ChevronUp, Info, Plus, Trash2, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, type Plat, messageDe } from "../../api";
import { Tete } from "../../ecrans/Tete";
import { Bouton, Champ, ErreurChamp, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Echec, enSaisie, JOURS_COURTS, nomJour, Refus } from "./commun";
import type { FormuleSaisie, FormuleVue } from "./formes";

interface EtapeSaisie { cle: number; nom: string; choix: string; plats: { platId: string; supplement: string }[] }
interface Saisie {
  nom: string; description: string; surPlace: string; emporter: string; livraison: string; enVente: boolean;
  toujours: boolean; jours: number[]; de: string; a: string; etapes: EtapeSaisie[];
}
let suivante = 1;
const nouvelleEtape = (nom = ""): EtapeSaisie => ({ cle: suivante++, nom, choix: "1", plats: [] });
const VIDE: Saisie = { nom: "", description: "", surPlace: "", emporter: "", livraison: "", enVente: true, toujours: true, jours: [], de: "", a: "", etapes: [] };

function depuis(f: FormuleVue): Saisie {
  const d = f.disponibilite;
  return {
    nom: f.nom, description: f.description, surPlace: enSaisie(f.prix.surPlace), emporter: f.prixSaisis.emporter === null ? "" : enSaisie(f.prixSaisis.emporter),
    livraison: f.prixSaisis.livraison === null ? "" : enSaisie(f.prixSaisis.livraison), enVente: f.enVente,
    toujours: !d || (!d.jours?.length && !d.de && !d.a), jours: d?.jours ?? [], de: d?.de ?? "", a: d?.a ?? "",
    // les plats retirés pour l'instant (épuisés…) restent dans l'étape : on ne les efface pas en enregistrant
    etapes: f.etapes.map((e) => ({ cle: suivante++, nom: e.nom, choix: String(e.choix), plats: [...e.plats, ...e.indisponibles.map((p) => ({ ...p, supplement: 0 }))].map((p) => ({ platId: p.platId, supplement: p.supplement ? enSaisie(p.supplement) : "" })) })),
  };
}

type Erreurs = Partial<Record<"nom" | "surPlace" | "emporter" | "livraison" | "horaire" | "etapes", string>>;

export function FormuleFiche() {
  const { formuleId } = useParams();
  const { base, peut } = useEtablissement();
  const [etat, recharger] = useCharge(async () => {
    const [formule, plats] = await Promise.all([formuleId ? api<FormuleVue>("GET", `${base}/carte/formules/${formuleId}`) : Promise.resolve(null), api<Plat[]>("GET", `${base}/carte`)]);
    return { formule, plats };
  }, [base, formuleId]);
  const titre = formuleId ? "Formule" : "Nouvelle formule";
  const fil = <Link to="/formules">Formules</Link>;
  if (etat.phase === "erreur") return <><Tete titre={titre} sous={fil} /><Echec erreur={etat.erreur} recharger={recharger} quoi="cette formule" /></>;
  if (etat.phase === "chargement") return <><Tete titre={titre} sous={fil} /><Attente quoi="de la formule" /></>;
  return <Formulaire formule={etat.donnees.formule} plats={etat.donnees.plats} modifiable={peut("carte.modifier")} />;
}

function Formulaire({ formule, plats, modifiable }: { formule: FormuleVue | null; plats: Plat[]; modifiable: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [s, setS] = useState<Saisie>(() => (formule ? depuis(formule) : { ...VIDE, etapes: [nouvelleEtape("Plat")] }));
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => { if (formule) setS(depuis(formule)); }, [formule]);

  const regler = <K extends keyof Saisie>(k: K, v: Saisie[K]) => { setS((x) => ({ ...x, [k]: v })); setErreurs((e) => ({ ...e, [k]: undefined })); setRefus(null); };
  const etape = (cle: number, fn: (e: EtapeSaisie) => EtapeSaisie) => { setS((x) => ({ ...x, etapes: x.etapes.map((e) => (e.cle === cle ? fn(e) : e)) })); setErreurs((e) => ({ ...e, etapes: undefined })); setRefus(null); };
  const deplacer = (i: number, d: -1 | 1) => setS((x) => { const l = [...x.etapes], j = i + d; if (j < 0 || j >= l.length) return x; [l[i], l[j]] = [l[j]!, l[i]!]; return { ...x, etapes: l }; });
  const nomPlat = (id: string) => plats.find((p) => p.id === id)?.nom ?? "Plat retiré de la carte";

  const prix = (texte: string, obligatoire: boolean): { ok: number | null } | { erreur: string } => {
    if (!texte.trim()) return obligatoire ? { erreur: "Indiquez le prix de la formule, par exemple 22,00." } : { ok: null };
    try { const c = lireMontant(texte); return c < 0 ? { erreur: "Le prix ne peut pas être négatif." } : { ok: c }; }
    catch { return { erreur: "Écrivez un prix comme 22,00." }; }
  };
  const valider = (): FormuleSaisie | null => {
    const e: Erreurs = {};
    if (!s.nom.trim()) e.nom = "Donnez un nom à la formule, par exemple « Menu du midi ».";
    const p1 = prix(s.surPlace, true), p2 = prix(s.emporter, false), p3 = prix(s.livraison, false);
    if ("erreur" in p1) e.surPlace = p1.erreur;
    if ("erreur" in p2) e.emporter = p2.erreur;
    if ("erreur" in p3) e.livraison = p3.erreur;
    if (!s.toujours && s.de && s.a && s.de >= s.a) e.horaire = "L’heure de fin doit venir après l’heure de début.";
    const etapes: FormuleSaisie["etapes"] = [];
    if (s.etapes.length === 0) e.etapes = "Ajoutez au moins une étape, par exemple « Plat ».";
    for (const et of s.etapes) {
      const choix = Number(et.choix);
      if (!et.nom.trim()) { e.etapes = "Donnez un nom à chaque étape, par exemple « Entrée »."; break; }
      if (!Number.isInteger(choix) || choix < 1) { e.etapes = `L’étape « ${et.nom} » doit demander au moins un choix.`; break; }
      if (et.plats.length === 0) { e.etapes = `L’étape « ${et.nom} » ne propose aucun plat : ajoutez-en au moins un.`; break; }
      if (et.plats.length < choix) { e.etapes = `L’étape « ${et.nom} » demande ${choix} choix mais ne propose que ${et.plats.length} plat${et.plats.length > 1 ? "s" : ""}.`; break; }
      const ps = et.plats.map((x) => ({ platId: x.platId, sup: prix(x.supplement, false) }));
      const faux = ps.find((x) => "erreur" in x.sup);
      if (faux) { e.etapes = `Le supplément de « ${nomPlat(faux.platId)} » n’est pas un montant : écrivez par exemple 2,50.`; break; }
      etapes.push({ nom: et.nom.trim(), choix, plats: ps.map((x) => ({ platId: x.platId, supplement: ("ok" in x.sup && x.sup.ok) || 0 })) });
    }
    setErreurs(e);
    if (Object.keys(e).length || "erreur" in p1 || "erreur" in p2 || "erreur" in p3) return null;
    const disponibilite = s.toujours || (!s.jours.length && !s.de && !s.a) ? null : { ...(s.jours.length && { jours: [...s.jours].sort() }), ...(s.de && { de: s.de }), ...(s.a && { a: s.a }) };
    return { nom: s.nom.trim(), description: s.description.trim(), prixSurPlace: p1.ok ?? 0, prixEmporter: p2.ok, prixLivraison: p3.ok, enVente: s.enVente, disponibilite, etapes };
  };

  const enregistrer = async (ev: FormEvent) => {
    ev.preventDefault();
    const corps = valider();
    if (!corps) return;
    setOccupe(true); setRefus(null);
    try {
      if (formule) { await api("PATCH", `${base}/carte/formules/${formule.id}`, corps); dire(`La formule « ${corps.nom} » est enregistrée.`); }
      else { await api("POST", `${base}/carte/formules`, corps); aller("/formules"); dire(`La formule « ${corps.nom} » est créée.`); }
    } catch (x) { setRefus(messageDe(x)); } finally { setOccupe(false); }
  };
  const retirer = async () => {
    if (!formule) return;
    setOccupe(true); setRefus(null);
    try { await api("DELETE", `${base}/carte/formules/${formule.id}`); aller("/formules"); dire(`La formule « ${formule.nom} » est à la Corbeille.`, { action: { libelle: "Annuler", faire: () => void api("POST", `${base}/carte/formules/corbeille/${formule.id}/restaurer`).catch(() => undefined) } }); }
    catch (x) { setRefus(messageDe(x)); setOccupe(false); }
  };

  const fil = <Link to="/formules">Formules</Link>;
  return (
    <form onSubmit={(e) => void enregistrer(e)} noValidate>
      <Tete titre={formule ? formule.nom : "Nouvelle formule"} sous={fil}>
        {modifiable && <Bouton type="submit" classe="fd-btn--small" occupe={occupe}>{formule ? "Enregistrer" : "Créer la formule"}</Bouton>}
      </Tete>
      {!modifiable && (
        <div className="fd-banner cp-bandeau"><Ic i={Info} /><div className="fd-banner-main"><b>Vous pouvez voir cette formule, pas la modifier.</b><span>Pour la changer, demandez au gérant de vous donner le droit de modifier la carte.</span></div></div>
      )}
      {formule && formule.etat === "indisponible" && formule.raison && (
        <div className="fd-banner fd-banner--warning cp-bandeau"><Ic i={Info} /><div className="fd-banner-main"><b>Cette formule n’est pas disponible pour l’instant.</b><span>{formule.raison} Elle revient dès que les plats reviennent, ou modifiez ses étapes.</span></div></div>
      )}

      <fieldset className="cp-fiche st-col st-col--large" disabled={!modifiable || occupe}>
        <div className="fd-form">
          <Champ id="f-nom" libelle="Nom de la formule" classe="is-wide" valeur={s.nom} onChange={(v) => regler("nom", v)} erreur={erreurs.nom} autoComplete="off" placeholder="Ex. Menu du midi" />
          <div className="fd-field is-wide">
            <label htmlFor="f-description">Description</label>
            <textarea className="fd-input" id="f-description" value={s.description} onChange={(e) => regler("description", e.target.value)} placeholder="Ex. Une entrée et un plat, du mardi au vendredi" />
          </div>
        </div>

        <div>
          <h2 className="fd-section-title st-bloc-titre">Prix</h2>
          <div className="fd-form st-prix">
            <Champ id="f-sur-place" libelle="Sur place" valeur={s.surPlace} onChange={(v) => regler("surPlace", v)} erreur={erreurs.surPlace} inputMode="decimal" autoComplete="off" placeholder="Ex. 22,00" />
            <Champ id="f-emporter" libelle="À emporter" valeur={s.emporter} onChange={(v) => regler("emporter", v)} erreur={erreurs.emporter} inputMode="decimal" autoComplete="off" placeholder="Comme sur place" />
            <Champ id="f-livraison" libelle="En livraison" valeur={s.livraison} onChange={(v) => regler("livraison", v)} erreur={erreurs.livraison} inputMode="decimal" autoComplete="off" placeholder="Comme sur place" />
          </div>
          <p className="fd-caption st-note">Prix toutes taxes comprises, en euros. Un prix laissé vide reprend le prix sur place.</p>
        </div>

        <div className="fd-card">
          <label className="fd-setting">
            <span className="st-setting-texte"><b>En vente</b><span className="fd-caption">{s.enVente ? "La formule est proposée à vos clients et à vos serveurs." : "La formule est masquée : personne ne peut la commander."}</span></span>
            <input className="fd-switch" type="checkbox" role="switch" checked={s.enVente} onChange={(e) => regler("enVente", e.target.checked)} />
          </label>
        </div>

        <fieldset className="st-groupe st-col">
          <legend className="fd-label st-bloc-titre">Quand la formule est proposée</legend>
          <div className="fd-pills" role="group" aria-label="Quand la formule est proposée">
            <button type="button" className="fd-pill st-cible" aria-pressed={s.toujours} onClick={() => regler("toujours", true)}>Toujours</button>
            <button type="button" className="fd-pill st-cible" aria-pressed={!s.toujours} onClick={() => regler("toujours", false)}>À certains moments</button>
          </div>
          {!s.toujours && (
            <>
              <div className="fd-pills st-jours" role="group" aria-label="Jours où la formule est proposée">
                {JOURS_COURTS.map((court, i) => (
                  <button type="button" className="fd-pill st-cible" key={i} aria-pressed={s.jours.includes(i + 1)} aria-label={nomJour(i + 1)}
                    onClick={() => regler("jours", s.jours.includes(i + 1) ? s.jours.filter((j) => j !== i + 1) : [...s.jours, i + 1])}>{court}</button>
                ))}
              </div>
              <div className="fd-form st-heures">
                <div className="fd-field"><label htmlFor="f-de">À partir de</label><input className="fd-input fd-num" id="f-de" type="time" value={s.de} onChange={(e) => regler("de", e.target.value)} aria-invalid={erreurs.horaire ? true : undefined} aria-describedby="f-horaire-e" /></div>
                <div className="fd-field"><label htmlFor="f-a">Jusqu’à</label><input className="fd-input fd-num" id="f-a" type="time" value={s.a} onChange={(e) => regler("a", e.target.value)} aria-invalid={erreurs.horaire ? true : undefined} aria-describedby="f-horaire-e" /></div>
              </div>
              <ErreurChamp id="f-horaire-e">{erreurs.horaire}</ErreurChamp>
              <p className="fd-caption st-note">Sans jour choisi, la formule est proposée tous les jours. Sans heure, toute la journée. En dehors, elle est « Hors horaire ».</p>
            </>
          )}
        </fieldset>

        <div>
          <div className="fd-section-header">
            <h2>Étapes</h2>
            <button type="button" className="fd-btn fd-btn--small" onClick={() => setS((x) => ({ ...x, etapes: [...x.etapes, nouvelleEtape()] }))}><Ic i={Plus} />Ajouter une étape</button>
          </div>
          <p className="fd-caption st-note">Le client choisit des plats de la carte à chaque étape, dans cet ordre. Le prix de la formule se répartit sur les plats choisis.</p>
          <ErreurChamp id="f-etapes-e">{erreurs.etapes}</ErreurChamp>
          <ol className="cp-etapes">
            {s.etapes.map((et, i) => {
              const libres = plats.filter((p) => !et.plats.some((x) => x.platId === p.id));
              return (
                <li className="fd-card cp-etape" key={et.cle}>
                  <div className="cp-etape-tete">
                    <span className="fd-tag">Étape {i + 1}</span>
                    <span className="st-line st-line--serre">
                      <button type="button" className="fd-round" aria-label={`Monter l’étape ${et.nom || i + 1}`} disabled={i === 0} onClick={() => deplacer(i, -1)}><Ic i={ChevronUp} /></button>
                      <button type="button" className="fd-round" aria-label={`Descendre l’étape ${et.nom || i + 1}`} disabled={i === s.etapes.length - 1} onClick={() => deplacer(i, 1)}><Ic i={ChevronDown} /></button>
                      <button type="button" className="fd-round" aria-label={`Retirer l’étape ${et.nom || i + 1}`} onClick={() => setS((x) => ({ ...x, etapes: x.etapes.filter((e) => e.cle !== et.cle) }))}><Ic i={Trash2} /></button>
                    </span>
                  </div>
                  <div className="fd-form cp-etape-champs">
                    <Champ id={`e-nom-${et.cle}`} libelle="Nom de l’étape" valeur={et.nom} onChange={(v) => etape(et.cle, (e) => ({ ...e, nom: v }))} autoComplete="off" placeholder="Ex. Entrée" />
                    <Champ id={`e-choix-${et.cle}`} libelle="Nombre de choix" type="number" min={1} inputMode="numeric" valeur={et.choix} onChange={(v) => etape(et.cle, (e) => ({ ...e, choix: v }))} aide="Combien de plats le client prend à cette étape." />
                  </div>
                  <div>
                    <div className="fd-label st-bloc-titre">Plats proposés</div>
                    {et.plats.length === 0 ? <p className="fd-caption">Aucun plat pour l’instant. Choisissez-en dans la liste ci-dessous.</p> : (
                      <div role="list" aria-label={`Plats de l’étape ${et.nom || i + 1}`}>
                        {et.plats.map((p) => (
                          <div className="fd-row cp-plat" role="listitem" key={p.platId}>
                            <span className="fd-row-main"><span className="fd-row-title st-titre-souple">{nomPlat(p.platId)}</span></span>
                            <span className="cp-supplement">
                              <label className="fd-sr" htmlFor={`e-sup-${et.cle}-${p.platId}`}>Supplément pour {nomPlat(p.platId)}</label>
                              <input className="fd-input fd-num" id={`e-sup-${et.cle}-${p.platId}`} inputMode="decimal" autoComplete="off" placeholder="Supplément" value={p.supplement}
                                onChange={(e) => etape(et.cle, (x) => ({ ...x, plats: x.plats.map((y) => (y.platId === p.platId ? { ...y, supplement: e.target.value } : y)) }))} />
                            </span>
                            <button type="button" className="fd-round" aria-label={`Retirer ${nomPlat(p.platId)} de l’étape`} onClick={() => etape(et.cle, (x) => ({ ...x, plats: x.plats.filter((y) => y.platId !== p.platId) }))}><Ic i={X} /></button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="fd-field cp-ajout">
                      <label htmlFor={`e-ajout-${et.cle}`}>Ajouter un plat de la carte</label>
                      <select className="fd-input" id={`e-ajout-${et.cle}`} value="" disabled={libres.length === 0} onChange={(e) => { const id = e.target.value; if (id) etape(et.cle, (x) => ({ ...x, plats: [...x.plats, { platId: id, supplement: "" }] })); }}>
                        <option value="">{libres.length ? "Choisir un plat" : plats.length ? "Tous les plats sont déjà dans l’étape" : "Aucun plat dans la carte"}</option>
                        {libres.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
                      </select>
                    </div>
                    <p className="fd-caption st-note">Un supplément facultatif s’ajoute au prix de la formule quand le client choisit ce plat. Laissez vide s’il n’y en a pas.</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <Refus>{refus}</Refus>
        {modifiable && formule && (
          <div className="fd-banner">
            <Ic i={Info} />
            <div className="fd-banner-main st-col">
              <span>Cette formule n’est plus à votre carte ? Mettez-la à la Corbeille : vous pourrez l’en ressortir. Les commandes déjà prises ne changent pas.</span>
              <button type="button" className="fd-btn fd-btn--small st-danger st-debut" onClick={() => void retirer()}><Ic i={Trash2} />Mettre à la Corbeille</button>
            </div>
          </div>
        )}
      </fieldset>
    </form>
  );
}
