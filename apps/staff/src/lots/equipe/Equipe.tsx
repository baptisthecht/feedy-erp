/** L'équipe (app Équipe) : les fiches des employés, les congés, les pourboires. Le gérant voit tout ; un employé voit le nom et le poste
    de ses collègues, sa propre fiche, ses congés et sa part des pourboires : c'est le serveur qui décide de ce que chacun reçoit. */
import { ChevronRight, Plus, Search, TriangleAlert, UserX, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Ic, simple, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { alaFrancaise, Avatar, EchecLot, ecrireDate, Onglets, Squelette } from "./commun";
import { Conges } from "./EquipeConges";
import { Pourboires } from "./EquipePourboires";
import { type AlerteContrat, estComplete, type Fiche } from "./types";

type Onglet = "fiches" | "conges" | "pourboires";
const SECTEURS: Record<string, string> = { salle: "salle", cuisine: "cuisine" };
export const posteEcrit = (f: Pick<Fiche, "poste" | "secteur">) => [f.poste, f.secteur && f.poste?.toLowerCase() !== f.secteur ? SECTEURS[f.secteur] : null].filter(Boolean).join(", ") || "Poste à préciser";

export function Equipe() {
  const { base, peut } = useEtablissement();
  const gere = peut("equipe.gerer");
  const dire = useDire();
  const [params, setParams] = useSearchParams();
  const onglet: Onglet = params.get("onglet") === "conges" ? "conges" : params.get("onglet") === "pourboires" ? "pourboires" : "fiches";
  const [recherche, setRecherche] = useState("");
  const [partis, setPartis] = useState(false);
  const [etat, recharger] = useCharge(async () => {
    // les départs dont la date est arrivée sont appliqués à l'ouverture de l'écran : l'accès est coupé, l'historique reste
    if (gere) {
      const r = await api<{ coupes: string[] }>("POST", `${base}/equipe/departs/appliquer`).catch(() => null);
      for (const nom of r?.coupes ?? []) dire(`${nom} a quitté l’équipe aujourd’hui : son accès est coupé, son historique est gardé.`);
    }
    const [fiches, alertes] = await Promise.all([api<Fiche[]>("GET", `${base}/equipe`), gere ? api<AlerteContrat[]>("GET", `${base}/equipe/alertes`) : Promise.resolve<AlerteContrat[]>([])]);
    return { fiches, alertes };
  }, [base, gere]);

  const fiches = etat.phase === "pret" ? etat.donnees.fiches : [];
  const presents = useMemo(() => fiches.filter((f) => !f.parti), [fiches]);
  const anciens = useMemo(() => fiches.filter((f) => f.parti), [fiches]);
  const visibles = useMemo(() => { const q = simple(recherche.trim()); return (partis ? anciens : presents).filter((f) => !q || simple(`${f.nom} ${f.poste ?? ""}`).includes(q)); }, [presents, anciens, partis, recherche]);

  if (etat.phase === "erreur") return <><Tete titre="Équipe" /><EchecLot erreur={etat.erreur} recharger={recharger} /></>;
  const sous = etat.phase === "chargement" ? "Chargement de l’équipe" : `${presents.length} ${presents.length > 1 ? "personnes" : "personne"}`;

  const etiquettes = (f: Fiche) => {
    if (!estComplete(f) || !gere) return null;
    if (!f.departLe && f.aUnAcces) return null;
    return (
      <span className="eq-tags">
        {f.departLe && <span className="fd-tag"><Ic i={UserX} />{f.parti ? `A quitté l’équipe le ${ecrireDate(f.departLe)}` : `Part le ${ecrireDate(f.departLe)}`}</span>}
        {!f.aUnAcces && !f.parti && <span className="fd-tag">Sans accès au logiciel</span>}
      </span>
    );
  };
  /** Les documents qui manquent se disent en toutes lettres, sans couleur : c'est une chose à faire, pas une alerte. */
  const aRecevoir = (f: Fiche) => {
    const n = estComplete(f) && gere && !f.parti ? f.documents.filter((d) => !d.recuLe).length : 0;
    return n === 0 ? "" : n > 1 ? `, ${n} documents à recevoir` : ", 1 document à recevoir";
  };
  const ligne = (f: Fiche) => {
    const contenu = (
      <>
        <Avatar nom={f.nom} />
        <span className="fd-row-main">
          <span className="fd-row-title">{f.nom}{f.moi && <span className="fd-tag fd-tag--tint">Vous</span>}</span>
          <span className="fd-row-sub">{posteEcrit(f)}{aRecevoir(f)}</span>
          {etiquettes(f)}
        </span>
      </>
    );
    // on n'ouvre que les fiches que le serveur accepte de donner : toutes pour qui gère l'équipe, la sienne sinon
    return (
      <div role="listitem" key={f.id}>
        {gere || f.moi
          ? <Link className="fd-row eq-row" to={`/equipe/${f.id}`}>{contenu}<span className="fd-caption st-line st-line--serre">{f.moi && !gere ? "Voir ma fiche" : <span className="fd-sr">Ouvrir la fiche</span>}<Ic i={ChevronRight} /></span></Link>
          : <div className="fd-row eq-row">{contenu}</div>}
      </div>
    );
  };

  return (
    <>
      <Tete titre="Équipe" sous={sous}>
        {onglet === "fiches" && gere && presents.length > 0 && (
          <>
            <label className="fd-sr" htmlFor="eq-q">Chercher une personne</label>
            <div className="st-search"><Ic i={Search} /><input id="eq-q" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher une personne" /></div>
          </>
        )}
        {onglet === "fiches" && gere && <Link className="fd-btn fd-btn--inline" to="/equipe/nouveau"><Ic i={Plus} />Ajouter une personne</Link>}
      </Tete>
      <Onglets nom="Équipe" actif={onglet} onChange={(o) => setParams(o === "fiches" ? {} : { onglet: o }, { replace: true })}
        onglets={[["fiches", gere ? "Fiches" : "Collègues"], ["conges", "Congés et absences"], ["pourboires", "Pourboires"]]} />

      {onglet === "conges" ? <Conges fiches={presents} gere={gere} />
        : onglet === "pourboires" ? <Pourboires fiches={presents} gere={gere} />
        : etat.phase === "chargement" ? <Squelette quoi="de l’équipe" />
        : (
          <div className="st-col st-bloc st-etroit">
            {etat.donnees.alertes.map((a) => (
              <div className="fd-banner fd-banner--warning" key={`${a.ficheId}-${a.sorte}`}>
                <Ic i={TriangleAlert} />
                <div className="fd-banner-main"><b>{alaFrancaise(a.message)}</b><span>{a.sorte === "fin-contrat" ? "Fin du contrat" : "Fin de la période d’essai"} le {ecrireDate(a.date)}. Pensez à en parler avec {a.nom.split(" ")[0]}.</span></div>
                <Link className="fd-btn fd-btn--small" to={`/equipe/${a.ficheId}`}>Ouvrir la fiche</Link>
              </div>
            ))}
            {presents.length <= 1 && gere && !partis && !recherche.trim() && (
              <div className="fd-banner">
                <Ic i={Users} />
                <div className="fd-banner-main"><b>Ajoutez les personnes de votre équipe</b><span>Chacune a sa fiche : coordonnées, contrat, documents. Vous pouvez lui donner un accès au logiciel, ou non : un plongeur qui ne s’en sert pas a quand même sa fiche, son planning et ses heures.</span></div>
              </div>
            )}
            {visibles.length === 0 ? (
              recherche.trim()
                ? <Vide icone={Search} pastel={5} titre={`Personne pour « ${recherche.trim()} »`} actions={<button type="button" className="fd-btn fd-btn--small" onClick={() => setRecherche("")}>Effacer la recherche</button>}>Vérifiez l’orthographe du nom ou du poste.</Vide>
                : <Vide icone={Users} pastel={5} titre="Personne pour l’instant">{gere ? "Ajoutez la première personne de votre équipe : un nom suffit pour commencer." : "Votre équipe apparaîtra ici dès que le gérant aura ajouté vos collègues."}</Vide>
            ) : <div role="list" aria-label={partis ? "Personnes qui ont quitté l’équipe" : "Équipe"}>{visibles.map(ligne)}</div>}
            {gere && anciens.length > 0 && (
              <p className="fd-caption st-note">
                <button type="button" className="st-lien" onClick={() => setPartis(!partis)}>
                  {partis ? "Revenir à l’équipe actuelle" : anciens.length > 1 ? `Voir les ${anciens.length} personnes qui ont quitté l’équipe` : "Voir la personne qui a quitté l’équipe"}
                </button>
              </p>
            )}
            {!gere && <p className="fd-caption st-note">Vous voyez le nom et le poste de vos collègues. Les contrats et les coordonnées ne sont visibles que par le gérant.</p>}
          </div>
        )}
    </>
  );
}
