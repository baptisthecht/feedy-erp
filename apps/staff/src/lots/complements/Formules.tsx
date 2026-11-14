/** Formules (A24) : la liste des menus et formules à prix fixe, avec leur état, et la Corbeille. La fiche d'une formule est dans FormuleFiche.tsx. */
import { ecrireMontant } from "@feedy/core";
import { Check, Clock, EyeOff, Plus, TriangleAlert, Trash2, Undo2, UtensilsCrossed } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api, type Disponibilite, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Echec, ecrireHeure, ecrireInstant, fuseauDe, nomJour, NBSP, pluriel } from "./commun";
import type { EtatFormule, FormuleCorbeille, FormuleVue } from "./formes";

/** Quand la formule est proposée, en une phrase. */
export function ecrireDisponibilite(d: Disponibilite | null): string {
  if (!d || (!d.jours?.length && !d.de && !d.a)) return "Tous les jours, toute la journée";
  const jours = d.jours?.length ? (d.jours.length === 7 ? "tous les jours" : [...d.jours].sort().map(nomJour).join(", ")) : "tous les jours";
  const heures = d.de && d.a ? `de ${ecrireHeure(d.de)} à ${ecrireHeure(d.a)}` : d.de ? `à partir de ${ecrireHeure(d.de)}` : d.a ? `jusqu’à ${ecrireHeure(d.a)}` : "toute la journée";
  return `${jours.charAt(0).toUpperCase()}${jours.slice(1)}, ${heures}`;
}

/** L'état d'une formule : toujours un mot et une icône. */
export function EtatDeFormule({ f }: { f: Pick<FormuleVue, "etat"> }) {
  const etat: EtatFormule = f.etat;
  if (etat === "en-vente") return <span className="fd-tag fd-tag--positive"><Ic i={Check} />En vente</span>;
  if (etat === "masque") return <span className="fd-tag"><Ic i={EyeOff} />Masquée</span>;
  if (etat === "hors-horaire") return <span className="fd-tag fd-tag--warning"><Ic i={Clock} />Hors horaire</span>;
  return <span className="fd-tag fd-tag--warning"><Ic i={TriangleAlert} />Indisponible</span>;
}

export function Formules() {
  const { base, peut } = useEtablissement();
  const peutModifier = peut("carte.modifier");
  const [onglet, setOnglet] = useState<"liste" | "corbeille">("liste");
  const [etat, recharger] = useCharge(() => api<FormuleVue[]>("GET", `${base}/carte/formules`), [base]);

  const nouvelle = peutModifier && <Link className="fd-btn fd-btn--small" to="/formules/nouvelle"><Ic i={Plus} />Créer une formule</Link>;
  if (etat.phase === "erreur") return <><Tete titre="Formules" /><Echec erreur={etat.erreur} recharger={recharger} quoi="les formules" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Formules" sous="Chargement des formules" /><Attente quoi="des formules" /></>;

  const fs = etat.donnees;
  return (
    <>
      <Tete titre="Formules" sous={fs.length ? pluriel(fs.length, "formule", "formules") : "Aucune formule pour le moment"}>{nouvelle}</Tete>
      <div className="fd-tabs st-onglets" role="tablist" aria-label="Formules">
        <button type="button" className="fd-tabs-item" role="tab" aria-selected={onglet === "liste"} onClick={() => setOnglet("liste")}>Formules</button>
        <button type="button" className="fd-tabs-item" role="tab" aria-selected={onglet === "corbeille"} onClick={() => setOnglet("corbeille")}>Corbeille</button>
      </div>

      {onglet === "corbeille" ? <CorbeilleFormules onRestauree={recharger} /> : fs.length === 0 ? (
        <Vide icone={UtensilsCrossed} pastel={3} titre="Aucune formule pour le moment"
          actions={peutModifier ? <Link className="fd-btn fd-btn--inline" to="/formules/nouvelle">Créer une formule</Link> : undefined}>
          Une formule vend plusieurs plats de votre carte à prix fixe, par exemple une entrée et un plat à 22{NBSP},00{NBSP}€. {peutModifier ? "Créez la première : vos clients et vos serveurs la verront dès qu’elle est en vente." : "Demandez au gérant d’en créer une."}
        </Vide>
      ) : (
        <div role="list" aria-label="Formules">
          {fs.map((f) => (
            <div role="listitem" key={f.id}>
              <Link className="fd-row cp-row" to={`/formules/${f.id}`}>
                <span className="fd-badge" data-pastel={f.commandable ? 1 : 6} aria-hidden="true"><Ic i={UtensilsCrossed} /></span>
                <span className="fd-row-main">
                  <span className="fd-row-title st-titre-souple">{f.nom}</span>
                  <span className="fd-row-sub st-sub-souple">{f.etapes.length ? f.etapes.map((e) => e.nom).join(", ") : "Aucune étape"}</span>
                  <EtatDeFormule f={f} />
                  {f.etat === "indisponible" && f.raison && <span className="fd-row-sub st-sub-souple">{f.raison}</span>}
                  {f.etat === "hors-horaire" && <span className="fd-row-sub st-sub-souple">Proposée : {ecrireDisponibilite(f.disponibilite).toLowerCase()}.</span>}
                </span>
                <span className="fd-row-end">{ecrireMontant(f.prix.surPlace)}</span>
              </Link>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Les formules mises à la Corbeille : on les en ressort d'un bouton. */
function CorbeilleFormules({ onRestauree }: { onRestauree: () => Promise<void> }) {
  const { base, etablissement, peut } = useEtablissement();
  const dire = useDire();
  const [etat, recharger] = useCharge(() => api<FormuleCorbeille[]>("GET", `${base}/carte/formules/corbeille`), [base]);
  const [occupe, setOccupe] = useState<string | null>(null);

  if (etat.phase === "erreur") return <Echec erreur={etat.erreur} recharger={recharger} quoi="la Corbeille des formules" />;
  if (etat.phase === "chargement") return <Attente quoi="de la Corbeille" lignes={3} />;
  const restaurer = async (f: FormuleCorbeille) => {
    setOccupe(f.id);
    try { await api("POST", `${base}/carte/formules/corbeille/${f.id}/restaurer`); await Promise.all([recharger(), onRestauree()]); dire(`La formule « ${f.nom} » est de retour.`); }
    catch (e) { dire(messageDe(e), { alerte: true }); } finally { setOccupe(null); }
  };
  if (etat.donnees.length === 0) return (
    <Vide icone={Trash2} pastel={8} titre="La Corbeille est vide">
      Une formule que vous retirez arrive ici. Elle n’est jamais effacée d’un geste : vous pouvez la remettre en vente.
    </Vide>
  );
  return (
    <div role="list" aria-label="Formules à la Corbeille">
      {etat.donnees.map((f) => (
        <div className="fd-row cp-row" role="listitem" key={f.id}>
          <span className="fd-badge" data-pastel={8} aria-hidden="true"><Ic i={Trash2} /></span>
          <span className="fd-row-main">
            <span className="fd-row-title st-titre-souple">{f.nom}</span>
            <span className="fd-row-sub st-sub-souple">Mise à la Corbeille le {ecrireInstant(f.supprimeLe, fuseauDe(etablissement))}</span>
          </span>
          {peut("carte.modifier") && <Bouton classe="fd-btn--small" occupe={occupe === f.id} onClick={() => void restaurer(f)}>{occupe !== f.id && <Ic i={Undo2} />}Restaurer</Bouton>}
        </div>
      ))}
    </div>
  );
}
