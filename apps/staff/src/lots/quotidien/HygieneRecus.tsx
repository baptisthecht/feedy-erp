/** Hygiène : la traçabilité des produits reçus (lot, date limite, fournisseur), la recherche, et la correction d'une réception. */
import { PackageCheck, Pencil, Search } from "lucide-react";
import { useState } from "react";
import { api, messageDe } from "../../api";
import { Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, ChampPhoto, Echec, ecrireDate, jourHeureDe, pluriel, Refus, Selection, ZoneTexte } from "./commun";
import type { IngredientCarte, RecuListe } from "./formes";

export function HygieneRecus() {
  const { base, peut } = useEtablissement();
  const peutReleves = peut("hygiene.releves");
  const [filtre, setFiltre] = useState({ produit: "", lot: "", fournisseur: "" });
  const [applique, setApplique] = useState(filtre);
  const [etat, recharger] = useCharge(() => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(applique)) if (v.trim()) q.set(k, v.trim());
    return api<RecuListe[]>("GET", `${base}/hygiene/produits-recus${q.size ? `?${q}` : ""}`);
  }, [base, applique]);
  const [correction, setCorrection] = useState<RecuListe | null>(null);
  const dire = useDire();

  return (
    <div className="st-col st-col--large qt-recus">
      {peutReleves && <Reception onFait={recharger} />}
      <section aria-label="Produits reçus">
        <div className="fd-section-header"><h2>Produits reçus</h2></div>
        <form className="qt-recherche" onSubmit={(e) => { e.preventDefault(); setApplique(filtre); }} role="search">
          <Champ id="rc-f-produit" libelle="Produit" valeur={filtre.produit} onChange={(v) => setFiltre({ ...filtre, produit: v })} autoComplete="off" />
          <Champ id="rc-f-lot" libelle="Lot" valeur={filtre.lot} onChange={(v) => setFiltre({ ...filtre, lot: v })} autoComplete="off" />
          <Champ id="rc-f-fournisseur" libelle="Fournisseur" valeur={filtre.fournisseur} onChange={(v) => setFiltre({ ...filtre, fournisseur: v })} autoComplete="off" />
          <Bouton type="submit" classe="fd-btn--small fd-btn--inline qt-chercher"><Ic i={Search} />Chercher</Bouton>
        </form>
        {etat.phase === "erreur" ? <Echec erreur={etat.erreur} recharger={recharger} quoi="les produits reçus" />
          : etat.phase === "chargement" ? <Attente quoi="des produits reçus" />
          : etat.donnees.length === 0 ? (
            <Vide icone={PackageCheck} pastel={5} titre={Object.values(applique).some((v) => v.trim()) ? "Aucun produit ne correspond" : "Aucun produit reçu"}>
              {Object.values(applique).some((v) => v.trim()) ? "Essayez avec moins de mots, ou videz les champs de recherche." : "Notez chaque livraison au moment de la recevoir : en cas de rappel d’un lot, vous retrouvez tout de suite d’où il vient."}
            </Vide>
          ) : (
            <div role="list">{etat.donnees.map((r) => (
              <div className="fd-row" role="listitem" key={r.id}>
                <span className="fd-row-main">
                  <span className="fd-row-title">{r.produit}{r.quantite ? ` · ${r.quantite}` : ""}</span>
                  <span className="fd-row-sub st-sub-souple">Lot {r.lot} · à consommer avant le {ecrireDate(r.dlc)} · {r.fournisseur}</span>
                  <span className="fd-row-sub st-sub-souple">Reçu le {jourHeureDe(r.recuLe)} par {r.parNom}</span>
                </span>
                {peutReleves && <button type="button" className="fd-btn fd-btn--small fd-btn--secondary" onClick={() => setCorrection(r)}><Ic i={Pencil} />Corriger</button>}
              </div>
            ))}</div>
          )}
        {etat.phase === "pret" && etat.donnees.length > 0 && <p className="fd-caption st-note">{pluriel(etat.donnees.length, "produit affiché", "produits affichés")}, du plus récent au plus ancien.</p>}
      </section>
      {correction && <Correction cible="reception" id={correction.id} titre={`${correction.produit}, lot ${correction.lot}`} onFermer={() => setCorrection(null)} onFait={async () => { await recharger(); dire("La correction est ajoutée. L’original reste visible."); }} />}
    </div>
  );
}

// ---------- Noter un produit reçu

function Reception({ onFait }: { onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const vide = { produit: "", lot: "", dlc: "", fournisseur: "", quantite: "", ingredientId: "" };
  const [v, setV] = useState(vide);
  const [photo, setPhoto] = useState<string | null>(null);
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [ingredients] = useCharge(async () => { try { return await api<IngredientCarte[]>("GET", `${base}/carte/ingredients`); } catch { return [] as IngredientCarte[]; } }, [base]);

  const champ = (k: keyof typeof vide) => (x: string) => { setV({ ...v, [k]: x }); setErreurs({}); };
  const valider = async () => {
    const e: Record<string, string> = {};
    if (!v.produit.trim()) e.produit = "Écrivez le produit reçu.";
    if (!v.lot.trim()) e.lot = "Écrivez le numéro de lot, tel qu’il est sur l’emballage.";
    if (!v.dlc) e.dlc = "Indiquez la date limite de consommation.";
    if (!v.fournisseur.trim()) e.fournisseur = "Écrivez le fournisseur.";
    setErreurs(e);
    if (Object.keys(e).length) return;
    setOccupe(true); setRefus(null);
    try {
      await api("POST", `${base}/hygiene/produits-recus`, { produit: v.produit.trim(), lot: v.lot.trim(), dlc: v.dlc, fournisseur: v.fournisseur.trim(),
        ...(v.quantite.trim() && { quantite: v.quantite.trim() }), ...(v.ingredientId && { ingredientId: v.ingredientId }), ...(photo && { photo }) });
      dire(`${v.produit.trim()} est noté dans les produits reçus.`);
      setV(vide); setPhoto(null); await onFait();
    } catch (er) { setRefus(messageDe(er)); } finally { setOccupe(false); }
  };
  const liste = ingredients.phase === "pret" ? ingredients.donnees : [];
  return (
    <section aria-label="Noter un produit reçu">
      <div className="fd-section-header"><h2>Noter un produit reçu</h2></div>
      <form className="qt-form" onSubmit={(e) => { e.preventDefault(); void valider(); }} noValidate>
        <div className="qt-deux">
          <Champ id="rc-produit" libelle="Produit" valeur={v.produit} onChange={champ("produit")} erreur={erreurs.produit} autoComplete="off" />
          <Champ id="rc-fournisseur" libelle="Fournisseur" valeur={v.fournisseur} onChange={champ("fournisseur")} erreur={erreurs.fournisseur} autoComplete="off" />
          <Champ id="rc-lot" libelle="Numéro de lot" valeur={v.lot} onChange={champ("lot")} erreur={erreurs.lot} autoComplete="off" />
          <Champ id="rc-dlc" libelle="Date limite de consommation" type="date" valeur={v.dlc} onChange={champ("dlc")} erreur={erreurs.dlc} />
          <Champ id="rc-quantite" libelle="Quantité (facultatif)" valeur={v.quantite} onChange={champ("quantite")} autoComplete="off" aide="Par exemple : 2 caisses, 5 kg." />
          {liste.length > 0 && (
            <Selection id="rc-ingredient" libelle="Ingrédient de la carte (facultatif)" valeur={v.ingredientId} onChange={(x) => setV({ ...v, ingredientId: x, produit: v.produit || (liste.find((i) => i.id === x)?.nom ?? "") })}
              aide="Il relie le lot à vos plats, pour proposer un plat du jour quand la date limite approche.">
              <option value="">Aucun</option>
              {liste.map((i) => <option key={i.id} value={i.id}>{i.nom}</option>)}
            </Selection>
          )}
        </div>
        <ChampPhoto valeur={photo} onChange={setPhoto} libelle="Photo de l’étiquette (facultatif)" />
        <Refus>{refus}</Refus>
        <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>Noter le produit reçu</Bouton>
      </form>
    </section>
  );
}

// ---------- Corriger : un relevé ou une réception ne se modifie plus, on ajoute une correction datée et signée

export function Correction({ cible, id, titre, avecValeur, onFermer, onFait }: { cible: "releve" | "reception"; id: string; titre: string; avecValeur?: boolean; onFermer: () => void; onFait: () => Promise<void> }) {
  const { base } = useEtablissement();
  const [texte, setTexte] = useState("");
  const [valeur, setValeur] = useState("");
  const [erreurs, setErreurs] = useState<{ texte?: string; valeur?: string }>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const valider = async () => {
    const e: typeof erreurs = {}, t = valeur.trim().replace(",", ".").replace("−", "-");
    if (!texte.trim()) e.texte = "Expliquez ce qui était faux et ce qui est juste.";
    if (t && !/^-?\d+(\.\d+)?$/.test(t)) e.valeur = "Écrivez un nombre, par exemple 3,5.";
    setErreurs(e);
    if (e.texte || e.valeur) return;
    setOccupe(true); setRefus(null);
    try { await api("POST", `${base}/hygiene/corrections`, { cible, id, texte: texte.trim(), ...(t && { valeurCorrigee: Number(t) }) }); onFermer(); await onFait(); }
    catch (er) { setRefus(messageDe(er)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Corriger : ${titre}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Ajouter la correction</Bouton></>}>
      <p className="fd-caption">Ce qui a été noté ne se modifie pas : votre correction s’ajoute à côté, datée et signée, et l’original reste visible pour un contrôle.</p>
      <ZoneTexte id="corr-texte" libelle="Ce qui était faux, et ce qui est juste" valeur={texte} onChange={(v) => { setTexte(v); setErreurs({}); }} erreur={erreurs.texte} rows={3} />
      {avecValeur && <Champ id="corr-valeur" libelle="Valeur corrigée (facultatif)" valeur={valeur} onChange={(v) => { setValeur(v); setErreurs({}); }} erreur={erreurs.valeur} inputMode="decimal" autoComplete="off" />}
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
