/** Les tickets de la Caisse (A05) : la liste, puis un ticket avec son duplicata, son annulation et ses remboursements. Un ticket n'est jamais modifié : on en émet un autre. */
import { ecrireMontant } from "@feedy/core";
import { ChevronLeft, Copy, Receipt, Undo2, Wallet } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, messageDe } from "../../api";
import { Tete, Vide } from "../../ecrans/Tete";
import { Bouton, Champ, Fenetre, Ic, useCharge, useDire, useLarge } from "../../outils";
import { useEtablissement } from "../../session";
import { Attente, Bandeau, Echec, ecrireInstant, fuseauDe, lire, NOMS_SORTE, nomMoyen, pluriel, Refus, SansDroit } from "./commun";
import type { SorteTicket, TicketListe, TicketVu } from "./formes";

const FILTRES: [SorteTicket | "tous", string][] = [["tous", "Tous"], ["vente", "Ventes"], ["annulation", "Annulations"], ["remboursement", "Remboursements"]];
const etiquette = (s: SorteTicket) => s === "vente" ? <span className="fd-tag fd-tag--positive">Vente</span> : s === "annulation" ? <span className="fd-tag fd-tag--alert">Annulation</span> : <span className="fd-tag fd-tag--warning">Remboursement</span>;

export function Tickets() {
  const { base, etablissement, peut } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const large = useLarge();
  const [filtre, setFiltre] = useState<SorteTicket | "tous">("tous");
  const [etat, recharger] = useCharge(() => api<{ tickets: TicketListe[]; conformite: { certifie: boolean; avertissement: string } }>("GET", `${base}/caisse/tickets?limite=200`), [base]);
  const tete = <Tete titre="Tickets" sous="Les écritures de la caisse, numérotées sans trou" />;
  if (!peut("caisse.voir")) return <>{tete}<SansDroit quoi="les tickets" /></>;
  if (etat.phase === "erreur") return <>{tete}<Echec erreur={etat.erreur} recharger={recharger} quoi="les tickets" /></>;
  if (etat.phase === "chargement") return <>{tete}<Attente quoi="des tickets" /></>;
  const { tickets, conformite } = etat.donnees;
  const visibles = tickets.filter((t) => filtre === "tous" || t.sorte === filtre);

  return (
    <>
      {tete}
      <div className="st-col st-col--large cs-page">
        <Bandeau conformite={conformite} />
        {tickets.length === 0 ? (
          <Vide icone={Receipt} pastel={3} titre="Aucun ticket pour le moment" actions={peut("caisse.encaisser") ? <Link className="fd-btn fd-btn--inline" to="/caisse/vente">Encaisser une vente</Link> : undefined}>
            Chaque encaissement émet un ticket numéroté. Ils apparaîtront ici dès la première vente.
          </Vide>
        ) : (
          <>
            <div className="fd-pills" role="group" aria-label="Type de ticket">
              {FILTRES.map(([k, nom]) => <button type="button" className="fd-pill" key={k} aria-pressed={filtre === k} onClick={() => setFiltre(k)}>{nom}</button>)}
            </div>
            {visibles.length === 0 ? <p className="fd-caption">Aucun ticket de ce type parmi les {pluriel(tickets.length, "dernier", "derniers")}. Choisissez « Tous ».</p>
              : large ? (
                <table className="fd-table st-table">
                  <thead><tr><th>N°</th><th>Émis</th><th>Type</th><th className="is-num">Total</th><th className="is-num">Pourboire</th></tr></thead>
                  <tbody>{visibles.map((t) => (
                    <tr key={t.id}>
                      <td className="is-strong"><Link to={`/caisse/tickets/${t.id}`}>{t.numero}</Link></td>
                      <td>{ecrireInstant(t.emisLe, fuseau)}</td><td>{etiquette(t.sorte)}</td>
                      <td className="is-num is-strong">{ecrireMontant(t.total)}</td><td className="is-num">{t.pourboire ? ecrireMontant(t.pourboire) : "–"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              ) : (
                <div role="list">{visibles.map((t) => (
                  <Link className="fd-row cs-ligne" role="listitem" key={t.id} to={`/caisse/tickets/${t.id}`}>
                    <span className="fd-row-main"><span className="fd-row-title st-titre-souple">Ticket n° {t.numero} {etiquette(t.sorte)}</span><span className="fd-row-sub st-sub-souple">{ecrireInstant(t.emisLe, fuseau)}</span></span>
                    <span className="fd-row-end">{ecrireMontant(t.total)}</span>
                  </Link>
                ))}</div>
              )}
            {tickets.length >= 200 && <p className="fd-caption">Les 200 derniers tickets sont affichés. L’export des écritures les contient tous.</p>}
          </>
        )}
      </div>
    </>
  );
}

// ---------- Un ticket

type Geste = null | "annuler" | "rembourser" | "duplicata";

export function TicketFiche() {
  const { ticketId = "" } = useParams();
  const { base, etablissement, peut } = useEtablissement();
  const fuseau = fuseauDe(etablissement);
  const dire = useDire();
  const navigate = useNavigate();
  const [geste, setGeste] = useState<Geste>(null);
  const [duplicata, setDuplicata] = useState<TicketVu | null>(null);
  const [etat, recharger] = useCharge(() => api<TicketVu>("GET", `${base}/caisse/tickets/${ticketId}`), [base, ticketId]);
  const retour = <Link className="fd-btn fd-btn--small fd-btn--inline" to="/caisse/tickets"><Ic i={ChevronLeft} />Tous les tickets</Link>;

  if (!peut("caisse.voir")) return <><Tete titre="Ticket" /><SansDroit quoi="les tickets" /></>;
  if (etat.phase === "erreur") return <><Tete titre="Ticket">{retour}</Tete><Echec erreur={etat.erreur} recharger={recharger} quoi="ce ticket" /></>;
  if (etat.phase === "chargement") return <><Tete titre="Ticket">{retour}</Tete><Attente quoi="du ticket" lignes={4} /></>;
  const t = etat.donnees, vente = t.sorte === "vente";
  const fermer = () => setGeste(null);
  const moyensPayes = [...new Set(t.paiements.filter((p) => p.montant > 0).map((p) => p.moyen))];

  return (
    <>
      <Tete titre={`Ticket n° ${t.numero}`} sous={`${NOMS_SORTE[t.sorte]}, ${ecrireInstant(t.emisLe, fuseau)}`}>{retour}</Tete>
      <div className="st-col st-col--large cs-page">
        <Bandeau conformite={t.conformite} />
        <div className="cs-chiffres">
          <div className="fd-kpi cs-chiffre"><span>Total</span><b>{ecrireMontant(t.total)}</b></div>
          {t.pourboire !== 0 && <div className="fd-kpi cs-chiffre"><span>Pourboire</span><b>{ecrireMontant(t.pourboire)}</b></div>}
          <div className="fd-kpi cs-chiffre"><span>Payé par</span><b className="cs-moyens">{t.paiements.map((p) => nomMoyen(p.moyen)).join(", ") || "–"}</b></div>
        </div>
        {(t.corrigeNumero !== null || t.raison) && <p className="fd-caption">{t.corrigeNumero !== null ? `Corrige le ticket n° ${t.corrigeNumero}. ` : ""}{t.raison ? `Raison : ${t.raison}.` : ""}</p>}
        <div className="st-line cs-actions">
          {peut("caisse.encaisser") && <Bouton classe="fd-btn--secondary fd-btn--inline" onClick={() => setGeste("duplicata")}><Ic i={Copy} />Éditer un duplicata</Bouton>}
          {vente && peut("caisse.annuler") && <>
            <Bouton classe="fd-btn--secondary fd-btn--inline" onClick={() => setGeste("rembourser")}><Ic i={Wallet} />Rembourser une partie</Bouton>
            <Bouton classe="fd-btn--secondary fd-btn--inline" onClick={() => setGeste("annuler")}><Ic i={Undo2} />Annuler ce ticket</Bouton>
          </>}
        </div>
        <section aria-label="Le ticket">
          <div className="fd-section-header"><h2>Ticket</h2>{t.duplicatas > 0 && <span className="fd-caption">{pluriel(t.duplicatas, "duplicata édité", "duplicatas édités")}</span>}</div>
          <pre className="st-ticket cs-ticket" tabIndex={0} aria-label={`Ticket n° ${t.numero}`}>{t.texte}</pre>
          <p className="fd-caption">Conservé jusqu’au {new Date(`${t.conserverJusquAu}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}.</p>
        </section>
      </div>

      {geste === "annuler" && <Annuler base={base} ticket={t} onFermer={fermer} onFait={(a) => { fermer(); dire(`Ticket annulé : le ticket d’annulation n° ${a.numero} est émis.`); navigate(`/caisse/tickets/${a.id}`); }} />}
      {geste === "rembourser" && <Rembourser base={base} ticket={t} moyens={moyensPayes} onFermer={fermer} onFait={(r) => { fermer(); dire(`Remboursement de ${ecrireMontant(-r.total)} noté : ticket n° ${r.numero}.`); navigate(`/caisse/tickets/${r.id}`); }} />}
      {geste === "duplicata" && <Duplicata base={base} ticket={t} onFermer={fermer} onFait={(d) => { fermer(); setDuplicata(d); void recharger(); }} />}
      {duplicata && (
        <Fenetre titre={`Duplicata n° ${duplicata.duplicata ?? 1}`} onFermer={() => setDuplicata(null)} onValider={() => setDuplicata(null)} actions={<Bouton type="submit">Fermer</Bouton>}>
          <pre className="st-ticket cs-ticket" tabIndex={0} aria-label="Duplicata">{duplicata.texte}</pre>
        </Fenetre>
      )}
    </>
  );
}

function Annuler({ base, ticket, onFermer, onFait }: { base: string; ticket: TicketVu; onFermer: () => void; onFait: (t: TicketVu) => void }) {
  const [raison, setRaison] = useState("");
  const [vu, setVu] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    if (!raison.trim()) { setVu(true); return; }
    setOccupe(true); setRefus(null);
    try { onFait(await api<TicketVu>("POST", `${base}/caisse/tickets/${ticket.id}/annuler`, { raison: raison.trim() })); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Annuler le ticket n° ${ticket.numero} ?`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Garder le ticket</Bouton><Bouton type="submit" occupe={occupe}>Annuler le ticket</Bouton></>}>
      <p>Un ticket d’annulation de {ecrireMontant(ticket.total)} est émis : le ticket d’origine reste dans les écritures, et l’addition se rouvre. Cela ne se défait pas. Une session de caisse doit être ouverte.</p>
      <Champ id="ann-raison" libelle="Raison" valeur={raison} onChange={setRaison} erreur={vu && !raison.trim() ? "Indiquez pourquoi ce ticket est annulé : la raison figure sur le ticket d’annulation." : undefined} autoComplete="off" autoFocus />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function Rembourser({ base, ticket, moyens, onFermer, onFait }: { base: string; ticket: TicketVu; moyens: string[]; onFermer: () => void; onFait: (t: TicketVu) => void }) {
  const [moyen, setMoyen] = useState(moyens[0] ?? "carte");
  const [montantTxt, setMontantTxt] = useState("");
  const [raison, setRaison] = useState("");
  const [vu, setVu] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const montant = lire(montantTxt);
  const erreurMontant = montant === null ? "Indiquez un montant comme 5,00." : vu && montant === 0 ? "Indiquez le montant à rembourser." : undefined;
  const valider = async () => {
    if (!montant || !raison.trim()) { setVu(true); return; }
    setOccupe(true); setRefus(null);
    try { onFait(await api<TicketVu>("POST", `${base}/caisse/tickets/${ticket.id}/rembourser`, { montant, moyen, raison: raison.trim() })); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre={`Rembourser une partie du ticket n° ${ticket.numero}`} onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Rembourser</Bouton></>}>
      <p>On rembourse par le moyen qui a servi à payer : pas en espèces ce qui a été payé par carte. Une session de caisse doit être ouverte.</p>
      <div className="fd-pills" role="group" aria-label="Moyen du remboursement">
        {moyens.map((m) => <button type="button" className="fd-pill st-cible" key={m} aria-pressed={moyen === m} onClick={() => setMoyen(m)}>{nomMoyen(m)}</button>)}
      </div>
      <Champ id="rem-montant" libelle="Montant à rembourser (€)" valeur={montantTxt} onChange={setMontantTxt} erreur={erreurMontant} inputMode="decimal" autoComplete="off" autoFocus />
      <Champ id="rem-raison" libelle="Raison" valeur={raison} onChange={setRaison} erreur={vu && !raison.trim() ? "Indiquez la raison du remboursement : elle figure sur le ticket." : undefined} autoComplete="off" />
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}

function Duplicata({ base, ticket, onFermer, onFait }: { base: string; ticket: TicketVu; onFermer: () => void; onFait: (t: TicketVu) => void }) {
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const valider = async () => {
    setOccupe(true); setRefus(null);
    try { onFait(await api<TicketVu>("POST", `${base}/caisse/tickets/${ticket.id}/duplicata`)); }
    catch (e) { setRefus(messageDe(e)); setOccupe(false); }
  };
  return (
    <Fenetre titre="Éditer un duplicata ?" onFermer={onFermer} onValider={() => void valider()}
      actions={<><Bouton classe="fd-btn--secondary" onClick={onFermer}>Annuler</Bouton><Bouton type="submit" occupe={occupe}>Éditer le duplicata</Bouton></>}>
      <p>Le duplicata est le même ticket, marqué « duplicata » et numéroté. Chaque duplicata est compté dans les rapports de la caisse.</p>
      <Refus>{refus}</Refus>
    </Fenetre>
  );
}
