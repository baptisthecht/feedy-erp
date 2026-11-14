/** Hôtels (A48), côté équipe : chambres, séjours, commandes de chambre, repas compris et réglages. Le logiciel d'hôtel est simulé côté serveur. */
import { ecrireMontant } from "@feedy/core";
import { BedDouble, Check, FileText, Plus, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { ajouterJours, Attente, aujourdhui, Copier, Echec, ecrireDate, FORMULES, nomFormule, NBSP, Onglets, PasDroit, pluriel, REPAS, Refus } from "./commun";
import type { ChambreVue, CommandeChambre, ComprisVu, NoteChambre, ReglagesHotel, SejourVu } from "./formes";

const ONGLETS = [["chambres", "Chambres"], ["sejours", "Séjours"], ["commandes", "Commandes de chambre"], ["compris", "Repas compris"], ["reglages", "Réglages"]] as const;
type Onglet = (typeof ONGLETS)[number][0];

export function Hotels() {
  const { peut } = useEtablissement();
  const [onglet, setOnglet] = useState<Onglet>("chambres");
  const gere = peut("hotels.gerer"), porte = peut("hotels.porter");
  return (
    <>
      <Tete titre="Hôtel" sous="Chambres, séjours et additions portées sur une chambre" />
      <Onglets liste={ONGLETS} valeur={onglet} onChange={setOnglet} nom="Hôtel" />
      {onglet === "chambres" && <Chambres gere={gere} />}
      {onglet === "sejours" && <Sejours gere={gere} />}
      {onglet === "commandes" && <Commandes porte={porte} />}
      {onglet === "compris" && <Compris />}
      {onglet === "reglages" && <Reglages gere={gere} />}
    </>
  );
}

// ---------- Chambres

function Chambres({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ChambreVue[]>("GET", `${base}/hotels/chambres`), [base]);
  const [ajout, setAjout] = useState(false);
  const [sejour, setSejour] = useState<ChambreVue | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les chambres" app="hotels" />;
  if (etat.phase === "chargement") return <Attente quoi="des chambres" lignes={3} />;
  const retirer = async (c: ChambreVue) => {
    setOccupe(c.id);
    try { await api("DELETE", `${base}/hotels/chambres/${c.id}`); await recharger(); dire(`La chambre ${c.numero} est retirée.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <>
      {gere && <div className="mt-actions st-bloc"><Bouton classe="fd-btn--small" onClick={() => setAjout(true)}><Ic i={Plus} />Ajouter une chambre</Bouton></div>}
      {etat.donnees.length === 0 ? (
        <Vide icone={BedDouble} pastel={5} titre="Aucune chambre">Ajoutez vos chambres. Chacune reçoit une adresse à mettre sur un code QR : le client y commande depuis sa chambre.</Vide>
      ) : (
        <div role="list" aria-label="Chambres" className="st-bloc">
          {etat.donnees.map((c) => (
            <div className="fd-row mt-row" role="listitem" key={c.id}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">Chambre {c.numero}</span>
                <span className="st-line st-line--serre">
                  {c.sejour ? <span className="fd-tag fd-tag--tint">{c.sejour.client} · {nomFormule(c.sejour.formule)}</span> : <span className="fd-tag">Libre</span>}
                  {c.sejour && <span className="fd-caption">du {ecrireDate(c.sejour.arrivee)} au {ecrireDate(c.sejour.depart)}</span>}
                </span>
                <span className="fd-caption mt-adresse">{c.adresse}</span>
              </span>
              <span className="fd-row-end mt-ligne-fin">
                <Copier texte={c.adresse} libelle="Copier l’adresse" />
                {gere && !c.sejour && <Bouton classe="fd-btn--small" onClick={() => setSejour(c)}>Ouvrir un séjour</Bouton>}
                {gere && !c.sejour && <Bouton classe="fd-btn--secondary fd-btn--small" occupe={occupe === c.id} onClick={() => void retirer(c)}>Retirer</Bouton>}
              </span>
            </div>
          ))}
        </div>
      )}
      {!gere && <PasDroit>Votre rôle permet de voir les chambres, pas de les modifier.</PasDroit>}
      {ajout && <AjouterChambre onFermer={() => setAjout(false)} onFait={recharger} />}
      {sejour && <OuvrirSejour chambre={sejour} onFermer={() => setSejour(null)} onFait={recharger} />}
    </>
  );
}

function AjouterChambre({ onFermer, onFait }: { onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [numero, setNumero] = useState("");
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    if (!numero.trim()) { setErreur("Indiquez le numéro de la chambre, par exemple 12."); return; }
    setOccupe(true);
    try { await api("POST", `${base}/hotels/chambres`, { numero: numero.trim() }); await onFait(); dire("La chambre est ajoutée."); onFermer(); }
    catch (e) { setErreur(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Ajouter une chambre" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter</Bouton></>}>
      <Champ id="ch-num" libelle="Numéro de la chambre" valeur={numero} onChange={(v) => { setNumero(v); setErreur(undefined); }} erreur={erreur} autoComplete="off" autoFocus />
    </Fenetre>
  );
}

function OuvrirSejour({ chambre, onFermer, onFait }: { chambre: ChambreVue; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [s, setS] = useState({ client: "", arrivee: aujourdhui(), depart: ajouterJours(aujourdhui(), 1), formule: "chambre-seule", personnes: "1" });
  const [erreur, setErreur] = useState<{ client?: string; dates?: string; personnes?: string; autre?: string }>({});
  const [occupe, setOccupe] = useState(false);
  const regler = (k: keyof typeof s, v: string) => { setS((x) => ({ ...x, [k]: v })); setErreur({}); };
  const valider = async () => {
    const e: typeof erreur = {};
    if (s.client.trim().length < 2) e.client = "Indiquez le nom du client : il sert à vérifier l’addition portée sur la chambre.";
    if (!s.arrivee || !s.depart || s.depart < s.arrivee) e.dates = "Le départ ne peut pas précéder l’arrivée.";
    if (!/^\d+$/.test(s.personnes) || Number(s.personnes) < 1 || Number(s.personnes) > 20) e.personnes = "Indiquez de 1 à 20 personnes.";
    setErreur(e);
    if (Object.keys(e).length) return;
    setOccupe(true);
    try {
      await api("POST", `${base}/hotels/sejours`, { chambreId: chambre.id, client: s.client.trim(), arrivee: s.arrivee, depart: s.depart, formule: s.formule, personnes: Number(s.personnes) });
      await onFait(); dire(`Le séjour de la chambre ${chambre.numero} est ouvert.`); onFermer();
    } catch (x) { setErreur({ autre: messageDe(x) }); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Ouvrir un séjour, chambre ${chambre.numero}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ouvrir le séjour</Bouton></>}>
      <div className="fd-form">
        <Champ id="sj-client" libelle="Nom du client" classe="is-wide" valeur={s.client} onChange={(v) => regler("client", v)} erreur={erreur.client} autoComplete="off" autoFocus />
        <Champ id="sj-arrivee" libelle="Arrivée" type="date" valeur={s.arrivee} onChange={(v) => regler("arrivee", v)} />
        <Champ id="sj-depart" libelle="Départ" type="date" valeur={s.depart} onChange={(v) => regler("depart", v)} erreur={erreur.dates} />
        <div className="fd-field">
          <label htmlFor="sj-formule">Formule</label>
          <select className="fd-input" id="sj-formule" value={s.formule} onChange={(e) => regler("formule", e.target.value)}>
            {FORMULES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </div>
        <Champ id="sj-pers" libelle="Personnes" type="number" min={1} max={20} inputMode="numeric" valeur={s.personnes} onChange={(v) => regler("personnes", v)} erreur={erreur.personnes} />
      </div>
      <Refus>{erreur.autre}</Refus>
    </Fenetre>
  );
}

// ---------- Séjours

function Sejours({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<SejourVu[]>("GET", `${base}/hotels/sejours`), [base]);
  const [note, setNote] = useState<SejourVu | null>(null);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les séjours" app="hotels" />;
  if (etat.phase === "chargement") return <Attente quoi="des séjours" lignes={3} />;
  if (etat.donnees.length === 0) return <Vide icone={BedDouble} pastel={3} titre="Aucun séjour en cours">Ouvrez un séjour depuis l’onglet Chambres : il fixe le nom du client et les repas compris.</Vide>;
  const terminer = async (s: SejourVu) => {
    setOccupe(s.id);
    try { await api("POST", `${base}/hotels/sejours/${s.id}/terminer`); await recharger(); dire(`Le séjour de la chambre ${s.chambre} est terminé.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <>
      <div role="list" aria-label="Séjours" className="st-bloc">
        {etat.donnees.map((s) => (
          <div className="fd-row mt-row" role="listitem" key={s.id}>
            <span className="fd-row-main">
              <span className="fd-row-title st-titre-souple">Chambre {s.chambre} · {s.client}</span>
              <span className="fd-caption">du {ecrireDate(s.arrivee)} au {ecrireDate(s.depart)} · {pluriel(s.personnes, "personne", "personnes")} · {nomFormule(s.formule)}</span>
              <span className="fd-caption">{s.repasCompris.length ? `Repas compris : ${s.repasCompris.map((r) => (REPAS[r] ?? r).toLowerCase()).join(", ")}` : "Aucun repas compris"}</span>
            </span>
            <span className="fd-row-end mt-ligne-fin">
              <Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => setNote(s)}><Ic i={FileText} />Voir la note</Bouton>
              {gere && <Bouton classe="fd-btn--secondary fd-btn--small" occupe={occupe === s.id} onClick={() => void terminer(s)}>Terminer le séjour</Bouton>}
            </span>
          </div>
        ))}
      </div>
      {!gere && <PasDroit>Votre rôle permet de voir les séjours, pas de les terminer.</PasDroit>}
      {note && <Note sejour={note} onFermer={() => setNote(null)} />}
    </>
  );
}

function Note({ sejour, onFermer }: { sejour: SejourVu; onFermer: () => void }) {
  const { base } = useEtablissement();
  const [etat, recharger] = useCharge(() => api<NoteChambre>("GET", `${base}/hotels/sejours/${sejour.id}/note`), [base, sejour.id]);
  return (
    <Fenetre titre={`Note de la chambre ${sejour.chambre}`} onFermer={onFermer} onValider={onFermer} actions={<Bouton type="submit">Fermer</Bouton>}>
      {etat.phase === "chargement" && <p className="fd-caption" role="status">Chargement de la note</p>}
      {etat.phase === "erreur" && <><Refus>{etat.erreur.message}</Refus><Bouton classe="fd-btn--secondary fd-btn--small" onClick={() => void recharger()}>Réessayer</Bouton></>}
      {etat.phase === "pret" && (
        <div className="st-col">
          <p className="fd-caption">{etat.donnees.client} · {nomFormule(etat.donnees.formule)}</p>
          <div className="fd-label">Additions portées sur la chambre</div>
          {etat.donnees.lignes.length === 0 ? <p className="fd-caption">Rien n’a été porté sur cette chambre.</p> : (
            <div role="list">
              {etat.donnees.lignes.map((l) => (
                <div className="fd-row" role="listitem" key={l.id}>
                  <span className="fd-row-main"><span className="fd-row-title st-titre-souple">{l.libelle}</span><span className="fd-caption">{ecrireDate(l.jour)}{l.envoye ? " · envoyée au logiciel de l’hôtel" : " · pas encore envoyée"}</span></span>
                  <span className="fd-row-end">{ecrireMontant(l.montant)}</span>
                </div>
              ))}
            </div>
          )}
          <div className="fd-sum"><span>Total à régler à la réception</span><b>{ecrireMontant(etat.donnees.total)}</b></div>
          <p className="fd-caption">Repas compris dans le séjour : {pluriel(etat.donnees.compris.nombre, "repas", "repas")}, d’une valeur de {ecrireMontant(etat.donnees.compris.valeur)}. Ils ne s’ajoutent pas au total ci-dessus.</p>
          {etat.donnees.nonEnvoyees > 0 && <p className="fd-caption">{pluriel(etat.donnees.nonEnvoyees, "addition n’a", "additions n’ont")} pas été envoyée{etat.donnees.nonEnvoyees > 1 ? "s" : ""} au logiciel de l’hôtel.</p>}
          <p className="fd-caption">Logiciel d’hôtel : {etat.donnees.logiciel}.</p>
        </div>
      )}
    </Fenetre>
  );
}

// ---------- Commandes de chambre

function Commandes({ porte }: { porte: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<CommandeChambre[]>("GET", `${base}/hotels/commandes`), [base]);
  const [occupe, setOccupe] = useState<string | null>(null);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les commandes de chambre" app="hotels" />;
  if (etat.phase === "chargement") return <Attente quoi="des commandes" lignes={3} />;
  if (etat.donnees.length === 0) return <Vide icone={UtensilsCrossed} pastel={4} titre="Aucune commande de chambre en cours">Les commandes passées par les clients depuis leur chambre ou leur table apparaissent ici jusqu’à ce qu’elles soient servies.</Vide>;
  const servir = async (c: CommandeChambre) => {
    setOccupe(c.commandeId);
    try { await api("POST", `${base}/hotels/commandes/${c.commandeId}/servir`); await recharger(); dire(`La commande n° ${c.numero} est servie.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  return (
    <>
      <div role="list" aria-label="Commandes de chambre" className="st-bloc">
        {etat.donnees.map((c) => (
          <div className="fd-row mt-row" role="listitem" key={c.commandeId}>
            <span className="fd-row-main">
              <span className="fd-row-title st-titre-souple">Commande n°{NBSP}{c.numero} · chambre {c.chambre}</span>
              <span className="fd-caption">{c.client} · {c.lieu === "chambre" ? "servie en chambre" : "au restaurant"}{c.repas ? ` · ${(REPAS[c.repas] ?? c.repas).toLowerCase()}` : ""}</span>
              <span className="st-line st-line--serre">
                {c.compris ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Repas compris</span> : <span className="fd-tag">Hors formule</span>}
                {c.reste > 0 ? <span className="fd-tag fd-tag--warning">Reste à payer : {ecrireMontant(c.reste)}</span> : <span className="fd-tag fd-tag--positive">Réglée</span>}
              </span>
            </span>
            {porte && <span className="fd-row-end"><Bouton classe="fd-btn--small" occupe={occupe === c.commandeId} onClick={() => void servir(c)}>Marquer servie</Bouton></span>}
          </div>
        ))}
      </div>
      {!porte && <PasDroit>Votre rôle permet de voir ces commandes, pas de les marquer servies.</PasDroit>}
    </>
  );
}

// ---------- Repas compris

function Compris() {
  const { base } = useEtablissement();
  const [du, setDu] = useState(ajouterJours(aujourdhui(), -6));
  const [au, setAu] = useState(aujourdhui());
  const [etat, recharger] = useCharge(() => api<ComprisVu>("GET", `${base}/hotels/compris?du=${du}&au=${au}`), [base, du, au]);
  return (
    <>
      <div className="fd-form st-bloc">
        <Champ id="cp-du" libelle="Du" type="date" valeur={du} onChange={setDu} />
        <Champ id="cp-au" libelle="Au" type="date" valeur={au} onChange={setAu} />
      </div>
      {etat.phase === "erreur" && <Echec erreur={etat.erreur} recharger={recharger} quoi="les repas compris" app="hotels" />}
      {etat.phase === "chargement" && <Attente quoi="des repas compris" lignes={3} />}
      {etat.phase === "pret" && (etat.donnees.nombre === 0
        ? <Vide icone={UtensilsCrossed} pastel={4} titre="Aucun repas compris sur cette période">Les repas pris dans le cadre d’un séjour sont comptés ici, à part des ventes. Essayez une période plus longue.</Vide>
        : (
          <>
            <div className="mt-chiffres">
              <div className="fd-kpi"><span>Repas compris</span><b>{etat.donnees.nombre}</b></div>
              <div className="fd-kpi"><span>Valeur</span><b>{ecrireMontant(etat.donnees.valeur)}</b></div>
            </div>
            <div role="list" aria-label="Repas compris" className="st-bloc">
              {etat.donnees.repas.map((r, i) => (
                <div className="fd-row mt-row" role="listitem" key={i}>
                  <span className="fd-row-main"><span className="fd-row-title st-titre-souple">{REPAS[r.repas] ?? r.repas} · chambre {r.chambre}</span><span className="fd-caption">{ecrireDate(r.jour)} · {r.client}</span></span>
                  <span className="fd-row-end">{ecrireMontant(r.valeur)}</span>
                </div>
              ))}
            </div>
          </>
        ))}
    </>
  );
}

// ---------- Réglages

function Reglages({ gere }: { gere: boolean }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<ReglagesHotel>("GET", `${base}/hotels/reglages`), [base]);
  const [erreur, setErreur] = useState<string>();
  const [occupe, setOccupe] = useState(false);
  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="les réglages de l’hôtel" app="hotels" />;
  if (etat.phase === "chargement") return <Attente quoi="des réglages" lignes={1} />;
  const regler = async (relie: boolean) => {
    setOccupe(true); setErreur(undefined);
    try { await api("PUT", `${base}/hotels/reglages`, { logicielRelie: relie }); await recharger(); dire(relie ? "Les additions portées seront envoyées au logiciel de l’hôtel." : "Les additions portées restent sur la note de Feedy."); }
    catch (e) { setErreur(messageDe(e)); } finally { setOccupe(false); }
  };
  return (
    <div className="st-bloc st-col">
      <fieldset className="mt-fiche" disabled={!gere || occupe}>
        <label className="fd-setting">
          <span className="st-setting-texte"><b>Relier le logiciel de l’hôtel</b><span className="fd-caption">Envoie chaque addition portée sur une chambre au logiciel de réception</span></span>
          <input className="fd-switch" type="checkbox" role="switch" checked={etat.donnees.logicielRelie} onChange={(e) => void regler(e.target.checked)} />
        </label>
      </fieldset>
      <p className="fd-caption">Dans cette version, le logiciel d’hôtel est simulé : aucune addition n’est envoyée à un vrai logiciel de réception. La note de chaque séjour reste consultable dans l’onglet Séjours.</p>
      <Refus>{erreur}</Refus>
      {!gere && <PasDroit>Votre rôle permet de lire ces réglages, pas de les changer.</PasDroit>}
    </div>
  );
}
