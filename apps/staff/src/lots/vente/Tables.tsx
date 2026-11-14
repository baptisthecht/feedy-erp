/** Les tables regroupées d'une commande : voir le groupe, lui joindre une table libre, le réunir avec une table occupée
    (les deux additions n'en font plus qu'une), ou séparer une table en disant quels plats et combien de couverts partent avec elle. */
import { ecrireMontant } from "@feedy/core";
import { Armchair, ChevronLeft, Info, TriangleAlert, Utensils } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, messageDe } from "../../api";
import { Confirmer } from "../../ecrans/reglages/commun";
import { Vide } from "../../ecrans/Tete";
import { Bouton, enumerer, Fenetre, Ic, minuscule, useDire } from "../../outils";
import { Compteur, EchecSalle, HorsConnexion, Squelette, TempsReel, useBientot, useVivant } from "../../salle/commun";
import { useFlux } from "../../salle/flux";
import { type CommandeDeTable, type CommandeVue, couverts, detailLigne, montantLigne, nomTable, pluriel, type TableVue, type Zone } from "../../salle/formes";
import { useEtablissement } from "../../session";

/** Le plan, avec ce que le serveur dit des groupes : les noms des tables du groupe, et si cette table en est la principale. */
type TableDuPlan = Omit<TableVue, "commande"> & { commande: (CommandeDeTable & { principale: boolean; tables: string[] }) | null };
interface Plan { zones: Zone[]; tables: TableDuPlan[] }
const laTable = (t: { nom: string }) => minuscule(nomTable(t.nom));

export function Tables() {
  const { commandeId = "" } = useParams();
  const { base, peut } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const commande = useVivant(() => api<CommandeVue>("GET", `${base}/commandes/${commandeId}`), [base, commandeId]);
  const plan = useVivant(() => api<Plan>("GET", `${base}/plan`), [base]);
  const recharger = async () => { await Promise.all([commande.recharger(), plan.recharger()]); };
  const bientot = useBientot(() => void recharger());
  const { coupe } = useFlux(base, bientot);
  const [occupe, setOccupe] = useState<string | null>(null);
  const [aReunir, setAReunir] = useState<TableDuPlan | null>(null);
  const [aSeparer, setASeparer] = useState<TableDuPlan | null>(null);
  useEffect(() => { document.title = "Tables regroupées · Feedy"; }, []);

  const retour = <Link className="fd-round" to={`/commandes/${commandeId}`} aria-label="Revenir à la commande"><Ic i={ChevronLeft} /></Link>;
  const tete = (sous?: string) => (
    <header className="fd-screen-top st-top">
      <div className="st-top-ligne st-top-entre"><div className="st-top-ligne">{retour}<h1 className="fd-screen-title">Tables regroupées</h1></div><TempsReel coupe={coupe && !commande.horsLigne && !plan.horsLigne} teinte /></div>
      {sous && <div className="fd-label st-top-titre">{sous}</div>}
    </header>
  );
  const erreur = commande.etat.phase === "erreur" ? commande.etat.erreur : plan.etat.phase === "erreur" ? plan.etat.erreur : null;
  if (erreur) return <main className="fd-sheet st-plein-feuille"><div className="st-line"><Link className="fd-btn fd-btn--small" to="/service"><Ic i={ChevronLeft} />Revenir au service</Link></div><EchecSalle erreur={erreur} recharger={recharger} /></main>;
  if (commande.etat.phase !== "pret" || plan.etat.phase !== "pret") return <>{tete()}<main className="fd-sheet st-plein-feuille"><Squelette lignes={5} nom="Chargement des tables" /></main></>;

  const c = commande.etat.donnees, tables = plan.etat.donnees.tables;
  if (c.fermeeLe) return (
    <main className="fd-sheet st-plein-feuille">
      <Vide icone={Armchair} pastel={7} titre="Cette commande est terminée" actions={<Link className="fd-btn fd-btn--inline" to="/plan">Revenir au plan de salle</Link>}>
        Ses tables ont été libérées, ou réunies avec une autre commande. Retrouvez-les sur le plan de salle.
      </Vide>
    </main>
  );
  const groupe = tables.filter((t) => t.commande?.id === commandeId).sort((a, b) => Number(b.commande!.principale) - Number(a.commande!.principale));
  const principale = groupe.find((t) => t.commande?.principale);
  if (!principale) return (
    <main className="fd-sheet st-plein-feuille">
      <Vide icone={Utensils} pastel={2} titre="Cette commande n’est pas à table" actions={<Link className="fd-btn fd-btn--inline" to={`/commandes/${commandeId}`}>Revenir à la commande</Link>}>
        Seules les commandes servies à table peuvent regrouper des tables.
      </Vide>
    </main>
  );
  const peutPrendre = peut("prise-de-commande.prendre");
  const libres = tables.filter((t) => !t.commande);
  // une table déjà jointe à un autre groupe, ou dont l'addition est réglée, ne se réunit pas : on ne la propose pas
  const occupees = tables.filter((t) => t.commande && t.commande.id !== commandeId && t.commande.principale && t.etat !== "reglee");
  const noms = enumerer(groupe.map((t, n) => n === 0 ? nomTable(t.nom) : laTable(t)));

  const joindre = async (t: TableDuPlan, fait: string) => {
    await api("POST", `${base}/commandes/${commandeId}/tables`, { tableId: t.id });
    await recharger();
    dire(fait);
  };
  const joindreLibre = async (t: TableDuPlan) => {
    setOccupe(t.id);
    try { await joindre(t, `La ${laTable(t)} a rejoint le groupe.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); await recharger(); } finally { setOccupe(null); }
  };

  return (
    <>
      {tete(`${noms}, ${couverts(c.couverts)}, ${ecrireMontant(c.addition.total)}`)}
      <main className="fd-sheet st-plein-feuille">
        {(commande.horsLigne || plan.horsLigne) && <HorsConnexion>Les tables affichées ne sont plus à jour. Elles se rechargeront au retour du réseau.</HorsConnexion>}
        {!peutPrendre && <div className="fd-banner st-bandeau"><Ic i={Info} /><div className="fd-banner-main"><b>Vous pouvez voir ce groupe, pas le modifier.</b><span>Votre rôle ne permet pas de prendre les commandes. Demandez-le à un responsable.</span></div></div>}
        <div className="st-cols st-cols--deux vt-tables">
          <section aria-labelledby="vt-groupe-titre">
            <h2 className="fd-section-title" id="vt-groupe-titre">{groupe.length > 1 ? "Les tables du groupe" : "La table"}</h2>
            <p className="fd-caption st-note">{groupe.length > 1 ? "Elles partagent une seule commande et une seule addition." : "Cette table est seule. Joignez-lui une table libre, ou réunissez-la avec une table occupée."}</p>
            <div role="list" className="st-bloc">
              {groupe.map((t) => (
                <div className="fd-row" role="listitem" key={t.id}>
                  <span className="fd-badge" data-pastel={t.commande!.principale ? 2 : 4} aria-hidden="true"><Ic i={Armchair} /></span>
                  <span className="fd-row-main">
                    <span className="fd-row-title">{nomTable(t.nom)}{t.commande!.principale && groupe.length > 1 && <span className="fd-tag">Table principale</span>}</span>
                    <span className="fd-row-sub">{t.places} places{t.commande!.principale && groupe.length > 1 ? ", elle garde la commande" : ""}</span>
                  </span>
                  {!t.commande!.principale && peutPrendre && <button type="button" className="fd-btn fd-btn--small" aria-label={`Séparer la ${laTable(t)} du groupe`} onClick={() => setASeparer(t)}>Séparer</button>}
                </div>
              ))}
            </div>
          </section>

          <div className="st-col st-col--large">
            <section aria-labelledby="vt-libres-titre">
              <h2 className="fd-section-title" id="vt-libres-titre">Joindre une table libre</h2>
              {libres.length === 0 ? <p className="fd-caption st-note">Aucune table n’est libre pour le moment.</p> : (
                <div role="list" className="st-bloc">{libres.map((t) => (
                  <div className="fd-row" role="listitem" key={t.id}>
                    <span className="fd-badge" data-pastel="7" aria-hidden="true"><Ic i={Armchair} /></span>
                    <span className="fd-row-main"><span className="fd-row-title">{nomTable(t.nom)}</span><span className="fd-row-sub">{t.places} places, libre</span></span>
                    {peutPrendre && <Bouton classe="fd-btn--small" occupe={occupe === t.id} aria-label={`Joindre la ${laTable(t)} au groupe`} onClick={() => void joindreLibre(t)}>Joindre</Bouton>}
                  </div>
                ))}</div>
              )}
            </section>
            <section aria-labelledby="vt-occupees-titre">
              <h2 className="fd-section-title" id="vt-occupees-titre">Réunir avec une table occupée</h2>
              <p className="fd-caption st-note">Les deux additions n’en feront plus qu’une, sur la {laTable(principale)}.</p>
              {occupees.length === 0 ? <p className="fd-caption st-note">Aucune autre table n’est occupée.</p> : (
                <div role="list" className="st-bloc">{occupees.map((t) => (
                  <div className="fd-row" role="listitem" key={t.id}>
                    <span className="fd-badge" data-pastel="2" aria-hidden="true"><Ic i={Utensils} /></span>
                    <span className="fd-row-main">
                      <span className="fd-row-title">{t.commande!.tables.length > 1 ? enumerer(t.commande!.tables.map((n, k) => k === 0 ? nomTable(n) : minuscule(nomTable(n)))) : nomTable(t.nom)}</span>
                      <span className="fd-row-sub">{couverts(t.commande!.couverts)}, {ecrireMontant(t.commande!.total)}</span>
                    </span>
                    {peutPrendre && <button type="button" className="fd-btn fd-btn--small" aria-label={`Réunir la ${laTable(t)} avec la ${laTable(principale)}`} onClick={() => setAReunir(t)}>Réunir</button>}
                  </div>
                ))}</div>
              )}
            </section>
          </div>
        </div>
      </main>

      {aReunir && (
        <Confirmer titre={`Réunir la ${laTable(aReunir)} avec la ${laTable(principale)}`} bouton="Réunir les deux tables" onFermer={() => setAReunir(null)}
          faire={() => joindre(aReunir, `La ${laTable(aReunir)} est réunie avec la ${laTable(principale)} : une seule addition.`)}>
          Les deux additions n’en feront plus qu’une. Les plats, les remises et les paiements de la {laTable(aReunir)} passent sur l’addition de la {laTable(principale)}, qui comptera {couverts(c.couverts + aReunir.commande!.couverts)} et {ecrireMontant(c.addition.total + aReunir.commande!.total)}. Vous pourrez séparer la {laTable(aReunir)} ensuite, en choisissant les plats qui repartent avec elle.
        </Confirmer>
      )}
      {aSeparer && <Separer base={base} commande={c} table={aSeparer} onFermer={() => setASeparer(null)} onFaite={async (nouvelle, n) => {
        const nom = laTable(aSeparer);
        setASeparer(null); await recharger();
        if (nouvelle) dire(`La ${nom} a maintenant sa propre addition, avec ${pluriel(n, "plat", "plats")}.`, { action: { libelle: "Ouvrir", faire: () => aller(`/commandes/${nouvelle}`) } });
        else dire(`La ${nom} est séparée du groupe : elle est libre.`);
      }} />}
    </>
  );
}

/** Séparer une table : on dit quels plats et combien de couverts partent avec elle. Sans plat, elle redevient simplement libre. */
function Separer({ base, commande: c, table, onFermer, onFaite }: { base: string; commande: CommandeVue; table: TableDuPlan; onFermer: () => void; onFaite: (nouvelle: string | null, plats: number) => Promise<void> }) {
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [nombre, setNombre] = useState(1);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const lignes = c.lignes.filter((l) => l.etat !== "annulee");
  const nom = laTable(table), seul = c.couverts < 2;
  const total = lignes.filter((l) => coches.has(l.id) && !l.offert).reduce((a, l) => a + montantLigne(l), 0);
  const cocher = (id: string, oui: boolean) => { setCoches((x) => { const s = new Set(x); if (oui) s.add(id); else s.delete(id); return s; }); setRefus(null); };
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try {
      const r = await api<{ commandeId: string | null }>("POST", `${base}/commandes/${c.id}/tables/${table.id}/separer`, coches.size ? { lignes: [...coches], couverts: nombre } : {});
      await onFaite(r.commandeId, coches.size);
    } catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Séparer la ${nom}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>{coches.size ? `Séparer avec ${pluriel(coches.size, "plat", "plats")}` : `Libérer la ${nom}`}</Bouton></>}>
      {seul ? <p>Le groupe ne compte qu’un couvert : la {nom} ne peut pas emporter de plat, elle redevient libre. Pour lui donner des plats, changez d’abord le nombre de couverts depuis la commande.</p>
        : lignes.length === 0 ? <p>Aucun plat n’est encore commandé : la {nom} redevient simplement libre.</p>
        : <>
          <p>Cochez les plats qui partent avec la {nom} : elle aura sa propre addition. Sans plat coché, elle redevient simplement libre.</p>
          <fieldset className="st-groupe vt-choix">
            <legend className="fd-sr">Plats qui partent avec la {nom}</legend>
            {lignes.map((l) => {
              const detail = detailLigne(l);
              return (
                <label className="st-case vt-choix-ligne" key={l.id}>
                  <input className="fd-tick" type="checkbox" checked={coches.has(l.id)} onChange={(e) => cocher(l.id, e.target.checked)} />
                  <span className="fd-row-main"><span className="st-fort">{l.quantite} {l.nom}</span>{detail && <span className="fd-caption vt-choix-detail">{detail}</span>}</span>
                  <span className="fd-row-end">{l.offert ? "Offert" : ecrireMontant(montantLigne(l))}</span>
                </label>
              );
            })}
          </fieldset>
          {coches.size > 0 && (
            <div className="fd-setting">
              <span><b className="st-fort">Couverts qui partent avec elle</b><br /><span className="fd-caption">Il en restera {c.couverts - nombre} au groupe. Sa part : {ecrireMontant(total)}</span></span>
              <Compteur valeur={nombre} max={c.couverts - 1} onChange={setNombre} moins="Un couvert de moins" plus="Un couvert de plus" />
            </div>
          )}
        </>}
      {refus && <span className="fd-error" role="alert"><Ic i={TriangleAlert} />{refus}</span>}
    </Fenetre>
  );
}
