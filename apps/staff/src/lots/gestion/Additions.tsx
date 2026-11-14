/** Les additions qui composent un chiffre (règle A36-R2). La somme affichée en tête est exactement le chiffre d'où l'on vient. */
import { ecrireMontant } from "@feedy/core";
import { Check, Clock, FileText, Receipt } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, ErreurApi, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, ErreurChamp, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, aujourdhuiDans, EchecGestion, ecrireHeure, ecrireJourCourt, ecrirePeriode, Exporter, fuseauDe, nomMoyen, nomTable, Pages, pluriel } from "./commun";
import type { AdditionsVues, AdditionVue } from "./formes";

const CLES = ["jour", "heure", "service", "canal", "zone", "categorie", "platId", "serveurId", "moyen", "tauxTva"];
const PAR_LIGNE = ["heure", "categorie", "platId", "tauxTva"];
const PAR_PAGE = 25;
/** Les chiffres qui ne sont pas un filtre de l'API : on garde les additions qui en portent, et on montre leur montant. */
const MONTRER: Record<string, { titre: string; colonne: string; unite: string; de: (a: AdditionVue) => number }> = {
  remises: { titre: "Additions avec une remise", colonne: "Remise", unite: "de remises", de: (a) => a.remise },
  offerts: { titre: "Additions avec un plat offert", colonne: "Offert", unite: "de plats offerts", de: (a) => a.offerts },
  annulations: { titre: "Additions avec une annulation", colonne: "Annulé", unite: "de plats annulés", de: (a) => a.annulations },
  pourboires: { titre: "Additions avec un pourboire", colonne: "Pourboire", unite: "de pourboires", de: (a) => a.pourboires },
};

export function Additions() {
  const { base, etablissement, peut } = useEtablissement();
  const large = useLarge();
  const [params] = useSearchParams();
  const [page, setPage] = useState(0);
  const [aFacturer, setAFacturer] = useState<AdditionVue | null>(null);

  const q = new URLSearchParams();
  for (const k of ["du", "au", ...CLES]) { const v = params.get(k); if (v) q.set(k, v); }
  const requete = q.toString();
  useEffect(() => setPage(0), [requete]);
  const [etat, recharger] = useCharge(() => api<AdditionsVues>("GET", `${base}/chiffres/additions?${requete}`), [base, requete]);

  const du = params.get("du"), au = params.get("au"), auj = aujourdhuiDans(fuseauDe(etablissement));
  const retour = du && au && !(du === auj && au === auj) ? `/chiffres?p=libre&du=${du}&au=${au}` : "/chiffres";
  const fil = <Link to={retour}>Chiffres</Link>;
  if (etat.phase === "erreur") return <><Tete titre="Additions" sous={fil} /><EchecGestion erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return <><Tete titre="Additions" sous={fil} /><Attente quoi="des additions" /></>;

  const d = etat.donnees, montre = MONTRER[params.get("montre") ?? ""], moyen = params.get("moyen"), parLigne = PAR_LIGNE.some((k) => params.has(k));
  const additions = montre ? d.additions.filter((a) => montre.de(a) !== 0) : d.additions;
  const valeur = (a: AdditionVue) => (montre ? montre.de(a) : moyen ? a.encaisse : parLigne ? a.part.ttc : a.ttc);
  const colonne = montre ? montre.colonne : moyen ? "Encaissé" : parLigne ? "Part dans ce chiffre" : "Toutes taxes comprises";
  const entiere = !montre && !moyen && !parLigne;
  const somme = additions.reduce((n, a) => n + valeur(a), 0);
  const titre = montre ? montre.titre : params.get("nom") || "Toutes les additions";
  const plusieursJours = d.periode.du !== d.periode.au;
  const peutFacturer = peut("factures.emettre");
  const visibles = additions.slice(page * PAR_PAGE, (page + 1) * PAR_PAGE);

  const etatDe = (a: AdditionVue) => a.reglee
    ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Réglée</span>
    : <span className="fd-tag fd-tag--warning"><Ic i={Clock} />Reste {ecrireMontant(a.reste)}</span>;
  const facturer = (a: AdditionVue) => peutFacturer && a.reglee && a.ttc > 0 && (
    <button type="button" className="fd-btn fd-btn--small" onClick={() => setAFacturer(a)} aria-label={`Émettre une facture pour l’addition n° ${a.numero}`}><Ic i={FileText} />Facturer</button>
  );

  return (
    <>
      <Tete titre="Additions" sous={<>{fil}, {ecrirePeriode(d.periode).toLowerCase()}</>}>
        <Exporter chemin={`${base}/chiffres/export?du=${d.periode.du}&au=${d.periode.au}&vue=additions`}>Exporter les additions de la période</Exporter>
      </Tete>

      <section className="gs-resume" aria-label="Le chiffre expliqué">
        <h2 className="fd-section-title">{titre}</h2>
        <div className="gs-total">
          <span className="fd-hero">{ecrireMontant(somme)}</span>
          <span className="fd-label">
            {montre ? montre.unite : moyen ? `encaissés, ${nomMoyen(moyen).toLowerCase()}` : `toutes taxes comprises, ${ecrireMontant(d.total.ht)} hors taxes`}, sur {pluriel(additions.length, "addition", "additions")}
          </span>
        </div>
        {parLigne && <p className="fd-caption gs-serre">Seule la part de chaque addition qui entre dans ce chiffre est comptée. Le total de l’addition est rappelé à côté.</p>}
      </section>

      {additions.length === 0 ? (
        <Vide icone={Receipt} pastel={5} titre="Aucune addition ne compose ce chiffre" actions={<Link className="fd-btn fd-btn--inline" to={retour}>Revenir aux chiffres</Link>}>
          La période ou le filtre ne correspond à aucune addition. Revenez aux chiffres pour en choisir un autre.
        </Vide>
      ) : large ? (
        <table className="fd-table st-table gs-table">
          <thead><tr>
            {plusieursJours && <th>Jour</th>}<th>Heure</th><th>Addition</th><th>Serveur</th><th className="is-num">Couverts</th>
            <th className="is-num">{colonne}</th>{!entiere && <th className="is-num">Total de l’addition</th>}{entiere && <th className="is-num">Hors taxes</th>}
            <th>État</th><th><span className="fd-sr">Facture</span></th>
          </tr></thead>
          <tbody>
            {visibles.map((a) => (
              <tr key={a.commandeId}>
                {plusieursJours && <td className="is-soft">{ecrireJourCourt(a.jour)}</td>}
                <td className="is-soft">{ecrireHeure(a.heure)}</td>
                <td><span className="is-strong">{nomTable(a.table, a.numero)}</span>{a.table && <span className="is-soft st-sous"> n° {a.numero}</span>}</td>
                <td>{a.serveur}</td>
                <td className="is-num">{a.couverts}</td>
                <td className="is-num is-strong">{ecrireMontant(valeur(a))}</td>
                {!entiere && <td className="is-num is-soft">{ecrireMontant(a.ttc)}</td>}
                {entiere && <td className="is-num is-soft">{ecrireMontant(a.ht)}</td>}
                <td>{etatDe(a)}</td>
                <td className="is-num">{facturer(a)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div role="list" aria-label="Additions">
          {visibles.map((a) => (
            <div className="fd-row gs-row" role="listitem" key={a.commandeId}>
              <span className="fd-row-main">
                <span className="fd-row-title st-titre-souple">{nomTable(a.table, a.numero)}{etatDe(a)}</span>
                <span className="fd-row-sub st-sub-souple">{plusieursJours ? `${ecrireJourCourt(a.jour)}, ` : ""}{ecrireHeure(a.heure)}, {a.serveur}, {pluriel(a.couverts, "couvert", "couverts")}{!entiere ? `, addition de ${ecrireMontant(a.ttc)}` : ""}</span>
                {facturer(a)}
              </span>
              <span className="fd-row-end">{ecrireMontant(valeur(a))}<small className="gs-row-unite">{colonne.toLowerCase()}</small></span>
            </div>
          ))}
        </div>
      )}
      <Pages page={page} parPage={PAR_PAGE} total={additions.length} quoi="additions" onPage={setPage} />

      {aFacturer && <EmettreFacture addition={aFacturer} onFermer={() => setAFacturer(null)} />}
    </>
  );
}

/** Émettre une facture à partir d'une addition réglée : il faut au moins le nom de l'entreprise. */
function EmettreFacture({ addition, onFermer }: { addition: AdditionVue; onFermer: () => void }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const aller = useNavigate();
  const [s, setS] = useState({ nom: "", numeroTva: "", adresse: "", codePostal: "", ville: "", email: "" });
  const [erreurs, setErreurs] = useState<Record<string, string>>({});
  const [occupe, setOccupe] = useState(false);
  const regler = (k: keyof typeof s) => (v: string) => { setS((x) => ({ ...x, [k]: v })); setErreurs({}); };

  const valider = async () => {
    if (!s.nom.trim()) { setErreurs({ nom: "Indiquez le nom de l’entreprise à facturer." }); return; }
    setOccupe(true);
    try {
      const f = await api<{ id: string; numero: string }>("POST", `${base}/commandes/${addition.commandeId}/facture`,
        { nom: s.nom.trim(), numeroTva: s.numeroTva.trim() || null, adresse: s.adresse.trim() || null, codePostal: s.codePostal.trim() || null, ville: s.ville.trim() || null, email: s.email.trim() || null });
      dire(`La facture n° ${f.numero} est émise.`, { action: { libelle: "Ouvrir la facture", faire: () => aller(`/factures/${f.id}`) } });
      onFermer();
    } catch (e) {
      const champ = e instanceof ErreurApi && typeof e.detail?.champ === "string" ? e.detail.champ : "general";
      setErreurs({ [champ]: messageDe(e) }); setOccupe(false);
    }
  };
  return (
    <Fenetre titre={`Facturer l’addition n° ${addition.numero}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Émettre la facture</Bouton></>}>
      <p>{nomTable(addition.table, addition.numero)}, {ecrireMontant(addition.ttc)} toutes taxes comprises. Une facture émise ne se modifie pas : elle se corrige par un avoir.</p>
      <Champ id="fac-nom" libelle="Entreprise à facturer" valeur={s.nom} onChange={regler("nom")} erreur={erreurs.nom} autoComplete="organization" autoFocus />
      <Champ id="fac-tva" libelle="Numéro de TVA" valeur={s.numeroTva} onChange={regler("numeroTva")} aide="Facultatif. Il figure sur la facture." autoComplete="off" />
      <Champ id="fac-adresse" libelle="Adresse" valeur={s.adresse} onChange={regler("adresse")} autoComplete="street-address" />
      <div className="gs-duo">
        <Champ id="fac-cp" libelle="Code postal" valeur={s.codePostal} onChange={regler("codePostal")} autoComplete="postal-code" />
        <Champ id="fac-ville" libelle="Ville" valeur={s.ville} onChange={regler("ville")} autoComplete="address-level2" />
      </div>
      <Champ id="fac-email" libelle="E-mail du client" type="email" valeur={s.email} onChange={regler("email")} erreur={erreurs.email} aide="Facultatif. Il sert à lui envoyer la facture." autoComplete="email" />
      <ErreurChamp id="fac-e">{erreurs.general}</ErreurChamp>
    </Fenetre>
  );
}
