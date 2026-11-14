/** La fiche d'un employé (app Équipe) : la créer, la modifier, ses documents, son départ. Le gérant modifie ; la personne lit la sienne.
    Le serveur ne donne la fiche entière qu'à qui gère l'équipe et à la personne elle-même. */
import { ecrireMontant, lireMontant } from "@feedy/core";
import { Check, Info, KeyRound, UserX } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, ErreurApi, type Role } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Ic, useCharge, useDire } from "../../outils";
import { useEtablissement } from "../../session";
import { aujourdhui, Choix, EchecLot, ecrireDate, ecrireDuree, FenetreAgir, Interrupteur, prenom, refusDe, useAgir, Zone } from "./commun";
import { posteEcrit } from "./Equipe";
import type { FicheComplete, FicheSaisie, Secteur } from "./types";

interface Saisie {
  nom: string; poste: string; secteur: string; competences: string; telephone: string; email: string; adresse: string;
  contrat: string; taux: string; heures: string; debut: string; fin: string; finEssai: string; auxPourboires: boolean;
  acces: "sans" | "avec"; accesEmail: string; roleId: string;
}
type Erreurs = Partial<Record<"nom" | "taux" | "heures" | "fin" | "accesEmail", string>>;
const CONTRATS = ["CDI", "CDD", "Extra", "Étudiant", "Apprentissage", "Flexi-job", "Saisonnier"];
const fil = <><Link to="/equipe">Équipe</Link>, fiches</>;

const depuis = (f: FicheComplete | undefined): Saisie => ({
  nom: f?.nom ?? "", poste: f?.poste ?? "", secteur: f?.secteur ?? "", competences: f?.competences.join(", ") ?? "", telephone: f?.telephone ?? "", email: f?.email ?? "", adresse: f?.adresse ?? "",
  contrat: f?.contrat ?? "", taux: f?.tauxHoraire == null ? "" : ecrireMontant(f.tauxHoraire, "").trim(), heures: f?.minutesSemaine == null ? "" : String(f.minutesSemaine / 60).replace(".", ","),
  debut: f?.debut ?? "", fin: f?.fin ?? "", finEssai: f?.finEssai ?? "", auxPourboires: f?.auxPourboires ?? true, acces: "sans", accesEmail: "", roleId: "",
});

export function EquipeFiche() {
  const { ficheId } = useParams();
  const { base, peut } = useEtablissement();
  const gere = peut("equipe.gerer");
  const [etat, recharger] = useCharge(async () => {
    // une fiche introuvable (404) n'est pas une panne : la page le dit et renvoie à l'équipe
    const fiche = ficheId ? await api<FicheComplete>("GET", `${base}/equipe/fiches/${ficheId}`).catch((e) => { if (e instanceof ErreurApi && e.statut === 404) return null; throw e; }) : undefined;
    // les rôles ne servent qu'à donner un accès à une nouvelle personne ; sans le droit de les lire, on crée la fiche sans accès
    const roles = !ficheId && gere ? await api<Role[]>("GET", "/roles").catch(() => [] as Role[]) : [];
    if (!ficheId) await api("GET", `${base}/equipe/moi`); // dit si l'app est activée avant de montrer un formulaire
    return { fiche, roles };
  }, [base, ficheId, gere]);

  const titre = ficheId ? "Fiche" : "Nouvelle personne";
  if (etat.phase === "erreur") return <><Tete titre={titre} sous={fil} /><EchecLot erreur={etat.erreur} recharger={recharger} /></>;
  if (etat.phase === "chargement") return (
    <>
      <Tete titre={titre} sous={fil} />
      <div className="st-col st-bloc st-etroit" role="status" aria-label="Chargement de la fiche">
        {[0, 1, 2, 3].map((n) => <span className="fd-skeleton" key={n} style={{ height: "var(--fd-input-h)" }} aria-hidden="true" />)}
      </div>
    </>
  );
  const fiche = etat.donnees.fiche ?? undefined;
  if (ficheId && !fiche) return (
    <>
      <Tete titre="Fiche introuvable" sous={fil} />
      <Vide icone={UserX} pastel={6} titre="Cette fiche n’existe pas" actions={<Link className="fd-btn fd-btn--inline" to="/equipe">Revenir à l’équipe</Link>}>Elle a peut-être été ouverte depuis un autre établissement. Retrouvez la personne dans la liste de l’équipe.</Vide>
    </>
  );
  if (!ficheId && !gere) return (
    <>
      <Tete titre={titre} sous={fil} />
      <Vide icone={KeyRound} pastel={8} titre="Seul le gérant ajoute une personne" actions={<Link className="fd-btn fd-btn--inline" to="/equipe">Revenir à l’équipe</Link>}>Votre rôle ne permet pas de créer une fiche. Demandez-le à un responsable.</Vide>
    </>
  );
  if (fiche && !gere) return <Lecture fiche={fiche} />;
  return <Formulaire key={fiche?.id ?? "nouveau"} fiche={fiche} roles={etat.donnees.roles} recharger={recharger} />;
}

/** Ce que la personne lit de sa propre fiche : tout ce que le restaurant sait d'elle, sans pouvoir le changer. */
function Lecture({ fiche: f }: { fiche: FicheComplete }) {
  const info = (libelle: string, valeur: string | null | undefined) => <div><dt>{libelle}</dt><dd>{valeur || "Pas renseigné"}</dd></div>;
  return (
    <>
      <Tete titre={f.moi ? "Ma fiche" : f.nom} sous={fil} />
      <div className="st-col st-col--large st-bloc st-etroit">
        <section className="st-col">
          <h2 className="fd-section-title">Coordonnées</h2>
          <dl className="eq-infos">{info("Nom", f.nom)}{info("Poste", posteEcrit(f))}{info("Téléphone", f.telephone)}{info("E-mail", f.email)}{info("Adresse", f.adresse)}{info("Compétences", f.competences.join(", "))}</dl>
        </section>
        <section className="st-col">
          <h2 className="fd-section-title">Contrat</h2>
          <dl className="eq-infos">
            {info("Contrat", f.contrat)}{info("Taux horaire", f.tauxHoraire == null ? null : `${ecrireMontant(f.tauxHoraire)} de l’heure`)}{info("Durée par semaine", f.minutesSemaine == null ? null : ecrireDuree(f.minutesSemaine))}
            {info("Début", f.debut && ecrireDate(f.debut))}{info("Fin", f.fin ? ecrireDate(f.fin) : "Sans date de fin")}{info("Fin de la période d’essai", f.finEssai && ecrireDate(f.finEssai))}{info("Pourboires", f.auxPourboires ? "Vous participez au partage" : "Vous ne participez pas au partage")}
          </dl>
        </section>
        <section className="st-col">
          <h2 className="fd-section-title">Documents</h2>
          <div role="list">
            {f.documents.map((d) => (
              <div className="fd-row eq-row" role="listitem" key={d.cle}>
                <span className="fd-row-main"><span className="fd-row-title">{d.nom}</span></span>
                {d.recuLe ? <span className="fd-tag fd-tag--positive"><Ic i={Check} />Reçu le {ecrireDate(d.recuLe)}</span> : <span className="fd-tag fd-tag--warning"><Ic i={Info} />À remettre au gérant</span>}
              </div>
            ))}
          </div>
        </section>
        <p className="fd-caption st-note">Une information à corriger ? Dites-le à votre responsable : lui seul peut modifier une fiche. Vos collègues ne voient que votre nom et votre poste.</p>
      </div>
    </>
  );
}

function Formulaire({ fiche, roles, recharger }: { fiche: FicheComplete | undefined; roles: Role[]; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const aller = useNavigate();
  const dire = useDire();
  const agir = useAgir(recharger);
  const [s, setS] = useState<Saisie>(() => ({ ...depuis(fiche), roleId: roles.find((r) => r.cle === "serveur")?.id ?? roles[0]?.id ?? "" }));
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [depart, setDepart] = useState(false);
  const change = <K extends keyof Saisie>(cle: K, valeur: Saisie[K]) => { setS((x) => ({ ...x, [cle]: valeur })); setErreurs((e) => ({ ...e, [cle]: undefined })); setRefus(null); };
  const parti = !!fiche?.parti;

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    const err: Erreurs = {};
    if (!s.nom.trim()) err.nom = "Indiquez le nom de la personne.";
    let tauxHoraire: number | null = null, minutesSemaine: number | null = null;
    if (s.taux.trim()) { try { tauxHoraire = lireMontant(s.taux); if (tauxHoraire < 0) throw new Error(); } catch { err.taux = "Écrivez le taux en chiffres, par exemple 14,50."; } }
    if (s.heures.trim()) { const h = Number(s.heures.replace(",", ".")); if (!Number.isFinite(h) || h < 0 || h > 80) err.heures = "Écrivez un nombre d’heures par semaine, par exemple 38."; else minutesSemaine = Math.round(h * 60); }
    if (s.debut && s.fin && s.fin < s.debut) err.fin = "Le contrat ne peut pas finir avant d’avoir commencé.";
    if (!fiche && s.acces === "avec" && !/^\S+@\S+\.\S+$/.test(s.accesEmail.trim())) err.accesEmail = "Indiquez l’adresse e-mail où envoyer l’invitation.";
    setErreurs(err);
    if (Object.values(err).some(Boolean)) return;
    const vide = (v: string) => v.trim() || null;
    const corps: FicheSaisie = {
      nom: s.nom.trim(), poste: vide(s.poste), secteur: (s.secteur || null) as Secteur | null, competences: s.competences.split(",").map((c) => c.trim()).filter(Boolean), telephone: vide(s.telephone), email: vide(s.email), adresse: vide(s.adresse),
      contrat: vide(s.contrat), tauxHoraire, minutesSemaine, debut: s.debut || null, fin: s.fin || null, finEssai: s.finEssai || null, auxPourboires: s.auxPourboires,
    };
    setOccupe(true); setRefus(null);
    try {
      if (fiche) {
        await api("PATCH", `${base}/equipe/fiches/${fiche.id}`, corps);
        await recharger();
        dire(`La fiche de ${prenom(corps.nom)} est enregistrée.`);
      } else {
        const avec = s.acces === "avec";
        const { id } = await api<{ id: string }>("POST", `${base}/equipe/fiches`, { ...corps, ...(avec && { acces: { email: s.accesEmail.trim(), roleId: s.roleId } }) });
        dire(avec ? `La fiche de ${prenom(corps.nom)} est créée. Une invitation part à ${s.accesEmail.trim()}.` : `La fiche de ${prenom(corps.nom)} est créée, sans accès au logiciel.`);
        aller(`/equipe/${id}`, { replace: true });
      }
    } catch (x) { setRefus(refusDe(x)); } finally { setOccupe(false); }
  };

  const marquer = (cle: string, nom: string, recu: boolean) => fiche && agir(async () => {
    await api("PUT", `${base}/equipe/fiches/${fiche.id}/documents/${cle}`, { recu });
    return recu ? `« ${nom} » est noté comme reçu aujourd’hui.` : `« ${nom} » est de nouveau à recevoir.`;
  });

  return (
    <>
      <Tete titre={fiche ? fiche.nom : "Nouvelle personne"} sous={fil} />
      <form className="st-col st-col--large st-bloc st-etroit" onSubmit={(e) => void enregistrer(e)} noValidate>
        {fiche?.departLe && (
          <div className={`fd-banner${parti ? "" : " fd-banner--warning"}`}>
            <Ic i={UserX} />
            <div className="fd-banner-main">
              <b>{parti ? `${prenom(fiche.nom)} a quitté l’équipe le ${ecrireDate(fiche.departLe)}` : `${prenom(fiche.nom)} quitte l’équipe le ${ecrireDate(fiche.departLe)}`}</b>
              <span>{parti ? "Son accès au logiciel est coupé. Sa fiche, ses heures et ce qu’elle a fait restent gardés." : "Ce jour-là, son accès au logiciel sera coupé. Sa fiche et son historique resteront gardés."}{fiche.departMotif ? ` Motif : « ${fiche.departMotif} ».` : ""}</span>
            </div>
          </div>
        )}

        <section className="st-col">
          <h2 className="fd-section-title">Coordonnées</h2>
          <div className="fd-form">
            <Champ id="f-nom" libelle="Nom" valeur={s.nom} onChange={(v) => change("nom", v)} erreur={erreurs.nom} autoComplete="off" classe="is-wide" autoFocus={!fiche} placeholder="Prénom et nom" />
            <Champ id="f-poste" libelle="Poste" valeur={s.poste} onChange={(v) => change("poste", v)} placeholder="Serveur, chef de partie, plongeur…" autoComplete="off" />
            <Choix id="f-secteur" libelle="Secteur" valeur={s.secteur} onChange={(v) => change("secteur", v)} options={[["", "Les deux, ou aucun"], ["salle", "Salle"], ["cuisine", "Cuisine"]]} aide="Sert à lui montrer les annonces de la salle ou de la cuisine." />
            <Champ id="f-tel" libelle="Téléphone" type="tel" valeur={s.telephone} onChange={(v) => change("telephone", v)} autoComplete="off" />
            <Champ id="f-email" libelle="E-mail" type="email" valeur={s.email} onChange={(v) => change("email", v)} autoComplete="off" aide={fiche?.aUnAcces ? undefined : "Sans accès au logiciel, c’est à cette adresse qu’elle reçoit son planning."} />
            <Champ id="f-adresse" libelle="Adresse" valeur={s.adresse} onChange={(v) => change("adresse", v)} autoComplete="off" classe="is-wide" />
            <Champ id="f-comp" libelle="Compétences" valeur={s.competences} onChange={(v) => change("competences", v)} autoComplete="off" classe="is-wide" placeholder="Bar, Caisse, Plonge" aide="Séparées par des virgules. Elles disent à quels postes la personne peut aussi travailler." />
          </div>
        </section>

        <section className="st-col">
          <h2 className="fd-section-title">Contrat</h2>
          <p className="fd-caption st-note">Le contrat et le taux horaire ne sont vus que par vous et par la personne elle-même. Chaque changement est noté dans le journal.</p>
          <div className="fd-form">
            <div className="fd-field">
              <label htmlFor="f-contrat">Contrat</label>
              <input className="fd-input" id="f-contrat" list="f-contrats" value={s.contrat} onChange={(e) => change("contrat", e.target.value)} placeholder="CDI, CDD, extra…" autoComplete="off" />
              <datalist id="f-contrats">{CONTRATS.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <Champ id="f-taux" libelle="Taux horaire, en euros" inputMode="decimal" valeur={s.taux} onChange={(v) => change("taux", v)} erreur={erreurs.taux} placeholder="14,50" autoComplete="off" aide="Sert à calculer le coût du planning." />
            <Champ id="f-heures" libelle="Heures par semaine" inputMode="decimal" valeur={s.heures} onChange={(v) => change("heures", v)} erreur={erreurs.heures} placeholder="38" autoComplete="off" aide="Au-delà, les heures comptent comme supplémentaires." />
            <Champ id="f-debut" libelle="Début du contrat" type="date" valeur={s.debut} onChange={(v) => change("debut", v)} />
            <Champ id="f-fin" libelle="Fin du contrat" type="date" valeur={s.fin} onChange={(v) => change("fin", v)} erreur={erreurs.fin} aide="Laissez vide pour un contrat sans date de fin. Vous êtes prévenu avant l’échéance." />
            <Champ id="f-essai" libelle="Fin de la période d’essai" type="date" valeur={s.finEssai} onChange={(v) => change("finEssai", v)} />
          </div>
          <div className="fd-card">
            <Interrupteur id="f-pourboires" libelle="Participe aux pourboires" detail="Décochez pour sortir cette personne du partage des pourboires." actif={s.auxPourboires} onChange={(v) => change("auxPourboires", v)} />
          </div>
        </section>

        {!fiche && (
          <fieldset className="st-groupe st-col">
            <legend className="fd-section-title">Accès au logiciel</legend>
            <label className="fd-option"><input type="radio" className="fd-radio" name="acces" checked={s.acces === "sans"} onChange={() => change("acces", "sans")} /><span className="fd-option-name"><b>Sans accès</b><span className="fd-caption eq-bloc">Elle a sa fiche, son planning et ses heures, mais ne se connecte pas. Un responsable pointe pour elle.</span></span></label>
            <label className="fd-option"><input type="radio" className="fd-radio" name="acces" checked={s.acces === "avec"} disabled={roles.length === 0} onChange={() => change("acces", "avec")} /><span className="fd-option-name"><b>Avec un accès</b><span className="fd-caption eq-bloc">{roles.length ? "Elle reçoit une invitation par e-mail pour choisir son mot de passe, puis voit son planning et pointe elle-même." : "Votre rôle ne permet pas d’inviter quelqu’un. Demandez-le au gérant."}</span></span></label>
            {s.acces === "avec" && (
              <div className="fd-form">
                <Champ id="f-acces-email" libelle="E-mail de connexion" type="email" valeur={s.accesEmail} onChange={(v) => change("accesEmail", v)} erreur={erreurs.accesEmail} autoComplete="off" />
                <Choix id="f-role" libelle="Rôle" valeur={s.roleId} onChange={(v) => change("roleId", v)} options={roles.map((r) => [r.id, r.nom])} aide="Le rôle dit ce qu’elle peut faire. Il se change dans les réglages." />
              </div>
            )}
          </fieldset>
        )}
        {fiche && (
          <p className="fd-caption st-note">{fiche.aUnAcces ? <>Cette personne a un accès au logiciel. Son rôle et son invitation se règlent dans <Link className="st-lien" to="/reglages/equipe">Réglages, équipe et droits</Link>.</> : "Cette personne n’a pas d’accès au logiciel : un responsable pointe pour elle, et son planning lui est envoyé à son adresse e-mail si elle en a une."}</p>
        )}

        {refus && <span className="fd-error" role="alert">{refus}</span>}
        {!parti && (
          <div className="st-line">
            <Bouton type="submit" classe="fd-btn--inline" occupe={occupe}>{fiche ? "Enregistrer la fiche" : "Créer la fiche"}</Bouton>
            <Link className="fd-btn fd-btn--inline fd-btn--secondary" to="/equipe">{fiche ? "Revenir à l’équipe" : "Annuler"}</Link>
          </div>
        )}

        {fiche && (
          <section className="st-col">
            <h2 className="fd-section-title eq-titre-section">Documents attendus</h2>
            <p className="fd-caption st-note">Cochez un document quand vous l’avez reçu : la date est gardée. Le document lui-même n’est pas déposé ici.</p>
            <div role="list">
              {fiche.documents.map((d) => (
                <label className="fd-row eq-doc" role="listitem" key={d.cle}>
                  <input type="checkbox" className="fd-tick" checked={!!d.recuLe} disabled={parti} onChange={(e) => void marquer(d.cle, d.nom, e.target.checked)} />
                  <span className="fd-row-main"><span className="fd-row-title eq-souple">{d.nom}</span><span className="fd-row-sub">{d.recuLe ? `Reçu le ${ecrireDate(d.recuLe)}` : "Pas encore reçu"}</span></span>
                </label>
              ))}
            </div>
          </section>
        )}

        {fiche && !fiche.departLe && (
          <section className="st-col">
            <h2 className="fd-section-title eq-titre-section">Départ</h2>
            <p className="fd-caption st-note">Quand {prenom(fiche.nom)} quitte le restaurant, notez son départ ici plutôt que de supprimer sa fiche : son historique doit rester.</p>
            <button type="button" className="fd-btn fd-btn--small st-debut st-danger" onClick={() => setDepart(true)}><Ic i={UserX} />Noter le départ de {prenom(fiche.nom)}</button>
          </section>
        )}
      </form>
      {depart && fiche && <FenetreDepart fiche={fiche} onFermer={() => setDepart(false)} recharger={recharger} />}
    </>
  );
}

/** Le départ d'un employé : on dit clairement ce qui se passe avant de le faire. */
function FenetreDepart({ fiche, onFermer, recharger }: { fiche: FicheComplete; onFermer: () => void; recharger: () => Promise<void> }) {
  const { base } = useEtablissement();
  const dire = useDire();
  const [date, setDate] = useState(aujourdhui());
  const [motif, setMotif] = useState("");
  const tout = date <= aujourdhui(), p = prenom(fiche.nom);
  return (
    <FenetreAgir titre={`Noter le départ de ${p}`} bouton={tout ? `Noter le départ et couper l’accès` : `Noter le départ au ${ecrireDate(date)}`} danger onFermer={onFermer}
      faire={async () => {
        const r = await api<{ accesCoupe: boolean; date: string }>("POST", `${base}/equipe/fiches/${fiche.id}/depart`, { date, motif: motif.trim() || undefined });
        await recharger();
        dire(r.accesCoupe ? `${p} a quitté l’équipe. Son accès est coupé, son historique est gardé.` : `Le départ de ${p} est noté pour le ${ecrireDate(r.date)}. Son accès sera coupé ce jour-là.`);
      }}>
      <Champ id="dp-date" libelle="Dernier jour" type="date" valeur={date} onChange={setDate} />
      <Zone id="dp-motif" libelle="Motif (facultatif)" valeur={motif} onChange={setMotif} rows={2} placeholder="Fin de contrat, démission…" />
      <div className="fd-banner">
        <Ic i={Info} />
        <div className="fd-banner-main">
          <b>Ce qui va se passer</b>
          <ul className="eq-liste">
            <li>{fiche.aUnAcces ? (tout ? `L’accès de ${p} au logiciel est coupé tout de suite : mot de passe et code personnel ne marchent plus.` : `L’accès de ${p} au logiciel sera coupé le ${ecrireDate(date)}.`) : `${p} n’a pas d’accès au logiciel : il n’y a rien à couper.`}</li>
            <li>Ses créneaux d’après son départ redeviennent des postes à couvrir dans le planning.</li>
            <li>Sa fiche, ses heures pointées et ce qu’elle a fait restent gardés. Rien n’est supprimé.</li>
          </ul>
          <span>Un départ noté ne s’annule pas d’ici : pour une personne qui revient, créez une nouvelle fiche.</span>
        </div>
      </div>
    </FenetreAgir>
  );
}
