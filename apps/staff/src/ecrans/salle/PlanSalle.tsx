/** Écran 9 : le plan de salle (app Plan de salle). Le mode « Modifier le plan » est séparé du service :
    un geste en plein service ne déplace pas une table. */
import { ecrireMontant } from "@feedy/core";
import { Check, CircleCheck, Copy, Map as IconePlan, Pencil, Plus, Receipt, Trash2, Users } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, messageDe } from "../../api";
import { Bouton, Champ, Fenetre, Ic, useDire } from "../../outils";
import { ChangerTable, Compteur, EchecSalle, HorsConnexion, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { couverts, type Forme, nomTable, type PlanVue, pluriel, type TableVue } from "../../salle/formes";
import { lireTable } from "../../salle/tables";
import { useEtablissement } from "../../session";
import { Tete, Vide } from "../Tete";

/** Où les clients ouvrent la carte de leur table. Réglable par VITE_URL_CLIENTS. */
const URL_CLIENTS = ((import.meta.env.VITE_URL_CLIENTS as string | undefined) ?? "http://localhost:5174").replace(/\/$/, "");
/** La taille d'une table sur le plan, dans la même unité que sa position (x, y). */
const TAILLES: Record<Forme, [number, number]> = { carree: [124, 104], rectangle: [164, 104], ronde: [118, 118], comptoir: [200, 84] };
const PAS = 10, MARGE = 20, SANS_ZONE = "sans-zone";
const FORMES: { forme: Forme; nom: string }[] = [{ forme: "carree", nom: "Carrée" }, { forme: "ronde", nom: "Ronde" }, { forme: "rectangle", nom: "Longue" }];
interface Retouche { x?: number; y?: number; nom?: string; places?: string }

export function PlanSalle() {
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const { etat, recharger, horsLigne } = useVivant(() => api<PlanVue>("GET", `${base}/plan`), [base]);
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, bientot);
  useEffect(() => { const m = setInterval(() => void recharger(), 60000); return () => clearInterval(m); }, [recharger]);

  const [zone, setZone] = useState<string | null>(null);
  const [choisie, setChoisie] = useState<string | null>(null);
  const [edition, setEdition] = useState(false);
  const [retouches, setRetouches] = useState<Record<string, Retouche>>({});
  const [occupe, setOccupe] = useState(false);
  const [nombre, setNombre] = useState(2);
  const [fenetre, setFenetre] = useState<"zone" | "changer" | null>(null);
  const [nouvelle, setNouvelle] = useState<{ nom: string; places: string; forme: Forme }>({ nom: "", places: "2", forme: "carree" });
  const [erreurs, setErreurs] = useState<{ nom?: string; places?: string }>({});
  const glisse = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const plan = etat.phase === "pret" ? etat.donnees : null;
  const zones = useMemo(() => {
    if (!plan) return [];
    const z = plan.zones.map((x) => ({ id: x.id, nom: x.nom }));
    if (plan.zones.length === 0 || plan.tables.some((t) => !t.zoneId)) z.push({ id: SANS_ZONE, nom: plan.zones.length ? "Sans zone" : "Salle" });
    return z;
  }, [plan]);
  const zoneId = zones.find((z) => z.id === zone)?.id ?? zones[0]?.id ?? SANS_ZONE;
  const tables = useMemo(() => (plan?.tables ?? []).filter((t) => (t.zoneId ?? SANS_ZONE) === zoneId).map((t) => {
    const r = edition ? retouches[t.id] : undefined;
    return r ? { ...t, x: r.x ?? t.x, y: r.y ?? t.y } : t;
  }), [plan, zoneId, retouches, edition]);
  const table = tables.find((t) => t.id === choisie) ?? null;
  useEffect(() => { if (table && !table.commande) setNombre(Math.min(2, table.places)); }, [table?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (etat.phase === "erreur") return <><Tete titre="Plan de salle" /><EchecSalle erreur={etat.erreur} recharger={recharger} /></>;
  if (!plan) return <><Tete titre="Plan de salle" sous="Chargement de la salle" /><span className="fd-skeleton st-bloc st-plan-attente" role="status" aria-label="Chargement du plan de salle" /></>;

  const peutModifier = peut("plan-de-salle.modifier");
  const largeur = Math.max(560, ...tables.map((t) => t.x + TAILLES[t.forme][0] + MARGE)), hauteur = Math.max(430, ...tables.map((t) => t.y + TAILLES[t.forme][1] + MARGE));
  const occupees = plan.tables.filter((t) => t.commande).length;
  const modifiees = Object.keys(retouches).length;

  const retoucher = (id: string, r: Retouche) => setRetouches((x) => ({ ...x, [id]: { ...x[id], ...r } }));
  const quitterEdition = () => { setEdition(false); setRetouches({}); setErreurs({}); };

  // ---------- Déplacer une table : au doigt ou à la souris (glisser), et au clavier (flèches)
  const prendre = (e: PointerEvent<HTMLButtonElement>, t: TableVue) => {
    setChoisie(t.id);
    if (!edition) return;
    const fond = e.currentTarget.parentElement!.getBoundingClientRect();
    glisse.current = { id: t.id, dx: e.clientX - fond.left - t.x, dy: e.clientY - fond.top - t.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const glisser = (e: PointerEvent<HTMLButtonElement>) => {
    const g = glisse.current;
    if (!g) return;
    const fond = e.currentTarget.parentElement!.getBoundingClientRect();
    const cale = (v: number) => Math.max(0, Math.round(v / PAS) * PAS);
    retoucher(g.id, { x: cale(e.clientX - fond.left - g.dx), y: cale(e.clientY - fond.top - g.dy) });
  };
  const poser = () => { glisse.current = null; };
  const auClavier = (e: KeyboardEvent<HTMLButtonElement>, t: TableVue) => {
    if (!edition) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const pas = e.shiftKey ? PAS * 4 : PAS;
    retoucher(t.id, { x: Math.max(0, t.x + d[0]! * pas), y: Math.max(0, t.y + d[1]! * pas) });
  };

  const enregistrer = async () => {
    const corps: [string, Record<string, unknown>][] = [];
    const refus: { nom?: string; places?: string } = {};
    for (const [id, r] of Object.entries(retouches)) {
      const places = r.places === undefined ? undefined : Number(r.places);
      if (r.nom !== undefined && !r.nom.trim()) refus.nom = "Donnez un nom ou un numéro à la table.";
      if (places !== undefined && (!Number.isInteger(places) || places < 1)) refus.places = "Une table a au moins une place.";
      corps.push([id, { ...(r.x !== undefined && { x: r.x }), ...(r.y !== undefined && { y: r.y }), ...(r.nom !== undefined && { nom: r.nom.trim() }), ...(places !== undefined && { places }) }]);
    }
    setErreurs(refus);
    if (refus.nom || refus.places) return;
    setOccupe(true);
    try {
      for (const [id, c] of corps) await api("PATCH", `${base}/plan/tables/${id}`, c);
      await recharger();
      quitterEdition();
      dire("Le plan est enregistré.");
    } catch (e) { dire(messageDe(e), { alerte: true }); await recharger(); } finally { setOccupe(false); }
  };
  const ajouterTable = async () => {
    const places = Number(nouvelle.places);
    const refus = { nom: nouvelle.nom.trim() ? undefined : "Donnez un nom ou un numéro à la table.", places: Number.isInteger(places) && places >= 1 ? undefined : "Une table a au moins une place." };
    setErreurs(refus);
    if (refus.nom || refus.places) return;
    // une place libre sur le plan : la première case qui ne recouvre aucune table
    const [l, h] = TAILLES[nouvelle.forme];
    let x = MARGE, y = MARGE;
    const recouvre = () => tables.some((t) => x < t.x + TAILLES[t.forme][0] + PAS && t.x < x + l + PAS && y < t.y + TAILLES[t.forme][1] + PAS && t.y < y + h + PAS);
    for (let n = 0; n < 400 && recouvre(); n++) { x += PAS * 2; if (x + l > largeur) { x = MARGE; y += PAS * 2; } }
    setOccupe(true);
    try {
      const cree = await api<{ id: string }>("POST", `${base}/plan/tables`, { nom: nouvelle.nom.trim(), places, forme: nouvelle.forme, zoneId: zoneId === SANS_ZONE ? null : zoneId, x, y });
      await recharger();
      setChoisie(cree.id);
      dire(`La ${nomTable(nouvelle.nom.trim()).toLowerCase()} est ajoutée. Faites-la glisser à sa place.`);
      setNouvelle({ nom: "", places: nouvelle.places, forme: nouvelle.forme });
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  const corbeille = async (t: TableVue) => {
    setOccupe(true);
    try {
      await api("DELETE", `${base}/plan/tables/${t.id}`);
      setRetouches(({ [t.id]: _, ...reste }) => reste);
      setChoisie(null);
      await recharger();
      dire(`La ${nomTable(t.nom).toLowerCase()} est dans la Corbeille. Ses anciennes commandes restent lisibles.`);
    } catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(false); }
  };
  const ouvrir = async (t: TableVue) => {
    setOccupe(true);
    try { aller(`/commandes/${(await api<{ commandeId: string }>("POST", `${base}/plan/tables/${t.id}/ouvrir`, { couverts: nombre })).commandeId}`); }
    catch (e) { dire(messageDe(e), { alerte: true }); await recharger(); setOccupe(false); }
  };

  const lienQr = (t: TableVue) => {
    const lien = `${URL_CLIENTS}/t/${t.jeton}`;
    return (
      <div className="st-qr">
        <div className="fd-label">Lien du code QR</div>
        <a className="st-qr-lien" href={lien} target="_blank" rel="noreferrer">{lien}</a>
        <button type="button" className="fd-btn fd-btn--small st-debut" onClick={() => { navigator.clipboard.writeText(lien).then(() => dire("Le lien est copié."), () => dire("Le lien n’a pas pu être copié. Sélectionnez-le à la main.", { alerte: true })); }}><Ic i={Copy} />Copier le lien</button>
      </div>
    );
  };
  const panneau = (titre: string, sous: string, contenu: React.ReactNode) => (
    <div className="fd-card st-col st-panneau"><div><h2 className="fd-section-title">{titre}</h2><div className="fd-caption">{sous}</div></div>{contenu}</div>
  );

  let cote: React.ReactNode;
  if (edition) {
    const r = table ? retouches[table.id] : undefined;
    cote = panneau("Modifier le plan", "Faites glisser les tables pour les placer. Au clavier : choisissez une table, puis les flèches.", <>
      {table ? <>
        <Champ id="tn" libelle="Numéro de la table" valeur={r?.nom ?? table.nom} onChange={(v) => retoucher(table.id, { nom: v })} erreur={erreurs.nom} />
        <Champ id="tp" libelle="Nombre de places" classe="fd-num" inputMode="numeric" valeur={r?.places ?? String(table.places)} onChange={(v) => retoucher(table.id, { places: v })} erreur={erreurs.places} />
        {lienQr(table)}
        <button type="button" className="fd-btn fd-btn--small st-danger st-debut" disabled={occupe} onClick={() => void corbeille(table)}><Ic i={Trash2} />Mettre à la Corbeille</button>
        <button type="button" className="st-lien st-debut" onClick={() => setChoisie(null)}>Ajouter une autre table</button>
      </> : <>
        <Champ id="nn" libelle="Numéro de la nouvelle table" valeur={nouvelle.nom} onChange={(v) => setNouvelle({ ...nouvelle, nom: v })} erreur={erreurs.nom} />
        <Champ id="np" libelle="Nombre de places" classe="fd-num" inputMode="numeric" valeur={nouvelle.places} onChange={(v) => setNouvelle({ ...nouvelle, places: v })} erreur={erreurs.places} />
        <div><div className="fd-label st-bloc-titre">Forme</div><div className="fd-pills" role="group" aria-label="Forme">{FORMES.map((f) => (
          <button type="button" className="fd-pill st-cible" key={f.forme} aria-pressed={nouvelle.forme === f.forme} onClick={() => setNouvelle({ ...nouvelle, forme: f.forme })}>{f.nom}</button>
        ))}</div></div>
        <Bouton classe="fd-btn--small st-debut" occupe={occupe} onClick={() => void ajouterTable()}><Ic i={Plus} />Ajouter une table</Bouton>
      </>}
      <Bouton occupe={occupe} disabled={modifiees === 0} onClick={() => void enregistrer()}>Enregistrer le plan</Bouton>
      <button type="button" className="fd-btn fd-btn--secondary" onClick={quitterEdition}>{modifiees ? "Annuler" : "Revenir au service"}</button>
    </>);
  } else if (!table) {
    cote = panneau("Choisissez une table", "Touchez une table pour l’ouvrir ou pour voir sa commande.", null);
  } else if (table.commande) {
    const c = table.commande, l = lireTable(table);
    cote = panneau(nomTable(table.nom), `${couverts(c.couverts)}, depuis ${c.minutes} min`, <>
      <div>
        <div className="fd-sum"><span>{pluriel(c.plats, "article", "articles")}</span><span>{ecrireMontant(c.total)}</span></div>
        <div className="fd-sum"><span>État</span><span>{l.mot}</span></div>
        <div className="fd-sum"><span>Reste à payer</span><span>{ecrireMontant(c.reste)}</span></div>
      </div>
      <Link className="fd-btn" to={`/commandes/${c.id}`}>Ouvrir la commande</Link>
      <Link className="fd-btn fd-btn--secondary" to={`/commandes/${c.id}/addition`}>Voir l’addition</Link>
      {peut("prise-de-commande.prendre") && <button type="button" className="fd-row" onClick={() => setFenetre("changer")}>
        <span className="fd-badge" data-pastel="5" aria-hidden="true"><Ic i={Users} /></span>
        <span className="fd-row-main"><span className="fd-row-title">Changer de table</span><span className="fd-row-sub">Déplacer vers une table libre</span></span>
      </button>}
      {lienQr(table)}
    </>);
  } else {
    cote = panneau(nomTable(table.nom), `${table.places} places, libre`, <>
      <div className="fd-setting st-setting-nu"><span><b className="st-fort">Combien de couverts ?</b></span><Compteur valeur={nombre} max={40} onChange={setNombre} moins="Un couvert de moins" plus="Un couvert de plus" /></div>
      <Bouton occupe={occupe} disabled={!peut("prise-de-commande.prendre")} onClick={() => void ouvrir(table)}>Ouvrir la table</Bouton>
      {lienQr(table)}
    </>);
  }

  const vide = plan.tables.length === 0 && !edition;
  return (
    <>
      <Tete titre="Plan de salle" sous={`${pluriel(plan.tables.length, "table", "tables")}, ${plan.tables.reduce((a, t) => a + t.places, 0)} places`}>
        <TempsReel coupe={coupe && !horsLigne} />
        {peutModifier && !edition && !vide && <button type="button" className="fd-btn fd-btn--small" onClick={() => { setEdition(true); setChoisie(null); }}><Ic i={Pencil} />Modifier le plan</button>}
      </Tete>
      {horsLigne && <HorsConnexion>Le plan affiché n’est plus à jour. Il se rechargera au retour du réseau.</HorsConnexion>}
      {vide ? (
        <Vide icone={IconePlan} pastel={5} titre="Dessinez votre salle"
          actions={peutModifier && <button type="button" className="fd-btn fd-btn--inline" onClick={() => setEdition(true)}><Ic i={Plus} />Ajouter des tables</button>}>
          Ajoutez vos tables et placez-les comme dans votre salle. Chaque table reçoit son code QR, pour la carte de vos clients.
        </Vide>
      ) : (
        <div className="st-cols st-plan-cols">
          <div className="st-plan-colonne">
            <div className="st-line st-plan-tete">
              <div className="fd-pills" role="group" aria-label="Zone">
                {zones.map((z) => <button type="button" className="fd-pill st-cible" key={z.id} aria-pressed={z.id === zoneId} onClick={() => { setZone(z.id); setChoisie(null); }}>{z.nom}</button>)}
                {edition && <button type="button" className="fd-btn fd-btn--small" onClick={() => setFenetre("zone")}><Ic i={Plus} />Ajouter une zone</button>}
              </div>
              <span className="fd-caption">{edition ? (modifiees ? `${pluriel(modifiees, "table modifiée", "tables modifiées")}, à enregistrer` : "Aucun changement") : `${pluriel(occupees, "table occupée", "tables occupées")} sur ${plan.tables.length}`}</span>
            </div>
            <div className="fd-plan st-plan" role="group" aria-label={`Tables de la zone ${zones.find((z) => z.id === zoneId)?.nom ?? ""}`}>
              <div className="st-plan-fond" style={{ width: largeur, height: hauteur }}>
                {tables.length === 0 && <p className="fd-caption st-plan-vide">{edition ? "Aucune table dans cette zone. Ajoutez-en une avec le panneau « Modifier le plan »." : "Aucune table dans cette zone."}</p>}
                {tables.map((t) => {
                  const l = lireTable(t), c = t.commande, [w, h] = TAILLES[t.forme];
                  const r = retouches[t.id];
                  const nom = edition ? r?.nom ?? t.nom : t.nom, places = edition ? r?.places ?? t.places : t.places;
                  const icone = t.etat === "a-servir" ? Check : t.etat === "addition-demandee" ? Receipt : t.etat === "reglee" ? CircleCheck : null;
                  return (
                    <button type="button" key={t.id} className={`fd-spot${t.forme === "ronde" ? " fd-spot--round" : ""}${edition ? " is-edit" : l.spot}`} aria-pressed={t.id === choisie}
                      style={{ left: t.x, top: t.y, width: w, height: h }}
                      aria-label={edition ? `${nomTable(nom)}, ${places} places. Flèches pour la déplacer.` : `${nomTable(t.nom)}, ${t.places} places, ${l.mot}${c ? `, ${couverts(c.couverts)}, ${c.minutes} min, ${ecrireMontant(c.total)}` : ""}`}
                      onPointerDown={(e) => prendre(e, t)} onPointerMove={glisser} onPointerUp={poser} onPointerCancel={poser} onKeyDown={(e) => auClavier(e, t)} onClick={() => setChoisie(t.id)}>
                      <b>{nom}</b>
                      {edition ? <span>{places} places</span> : <>
                        <span className="st-spot-mot">{icone && <Ic i={icone} />}{l.mot}</span>
                        {c && <span className="st-spot-detail">{c.couverts} couv., {c.minutes} min</span>}
                        {c && <span className="fd-num st-spot-detail">{ecrireMontant(c.total)}</span>}
                      </>}
                    </button>
                  );
                })}
              </div>
            </div>
            {!edition && <div className="st-line st-plan-legende">
              <span className="fd-tag fd-tag--tint">Occupée</span><span className="fd-tag fd-tag--positive"><Ic i={Check} />Prêt à servir</span><span className="fd-tag fd-tag--warning"><Ic i={Receipt} />Addition demandée</span>
              <span className="fd-tag st-tag-reglee"><Ic i={CircleCheck} />Réglée</span><span className="fd-tag">Libre</span>
            </div>}
          </div>
          {cote}
        </div>
      )}
      {fenetre === "zone" && <NouvelleZone onFermer={() => setFenetre(null)} onCreee={async (id) => { await recharger(); setZone(id); setFenetre(null); }} />}
      {fenetre === "changer" && table?.commande && <ChangerTable commandeId={table.commande.id} de={table.nom} onFermer={() => setFenetre(null)}
        onChangee={async (vers) => { setFenetre(null); await recharger(); setZone(vers.zoneId ?? SANS_ZONE); setChoisie(vers.id); dire(`La commande est maintenant à la ${nomTable(vers.nom).toLowerCase()}.`); }} />}
    </>
  );
}

function NouvelleZone({ onFermer, onCreee }: { onFermer: () => void; onCreee: (id: string) => void }) {
  const { base } = useEtablissement();
  const [nom, setNom] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string>();
  const creer = async () => {
    if (!nom.trim()) { setRefus("Donnez un nom à la zone."); return; }
    setOccupe(true); setRefus(undefined);
    try { onCreee((await api<{ id: string }>("POST", `${base}/plan/zones`, { nom: nom.trim() })).id); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter une zone" onFermer={onFermer} onValider={creer}
      actions={<><button type="button" className="fd-btn fd-btn--secondary" onClick={onFermer}>Annuler</button><Bouton type="submit" occupe={occupe}>Ajouter la zone</Bouton></>}>
      <Champ id="zn" libelle="Nom de la zone" valeur={nom} onChange={setNom} erreur={refus} aide="Par exemple : Salle, Terrasse, Étage." autoFocus />
    </Fenetre>
  );
}
