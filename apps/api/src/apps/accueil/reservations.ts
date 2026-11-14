/**
 * Les Réservations (A11) : la page de réservation des clients (sans compte, par l'identifiant public de l'établissement)
 * et le carnet de l'équipe. Les règles de créneaux sont dans creneaux.ts ; ici, on lit la base, on applique, on écrit.
 */
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { Fermeture, Horaires } from "@feedy/core";
import { ecrireMontant, ouverture } from "@feedy/core";
import type { Base, Tx } from "../../socle/base/base.js";
import { appsActives, type etablissements } from "../../socle/base/schema.js";
import type { Contexte } from "../../socle/contexte.js";
import { codePg, conflit, introuvable, invalide, Refus } from "../../socle/erreurs.js";
import type { Evenements } from "../../socle/evenements.js";
import { noter } from "../../socle/journal.js";
import type { Messagerie } from "../../socle/messagerie.js";
import { empreinte, nouveauJeton } from "../../socle/securite.js";
import { dans, etablissement } from "../salle/outils.js";
import { tables } from "../salle/schema.js";
import type { FichierClients, Resume } from "./clients.js";
import { creneauxDuJour, creneauxProches, dateValide, dureeDuRepas, enHeure, enMinutes, estLibre, garantieDemandee, heureValide, type Jour, lireReglagesFile, lireReglagesReservations, type Occupation, refusDuCreneau, type ReglagesReservations, tableLibre, type TablePlan } from "./creneaux.js";
import { APPS, enPublic, identifiantPublic, type Lieu, lieuPublic, momentDans, texte } from "./outils.js";
import { type EtatReservation, reservations } from "./schema.js";

type Etablissement = typeof etablissements.$inferSelect;
type Reservation = typeof reservations.$inferSelect;

export interface ReservationSaisie {
  nom: string; couverts: number; date: string; heure: string; email?: string | null; telephone?: string | null;
  /** Chaise haute, allergie, anniversaire, terrasse… */
  demandes?: string | null;
  /** Ce que le client accepte de recevoir, canal par canal. Sans accord, rien ne lui est envoyé. */
  accords?: { email?: boolean; sms?: boolean };
  /** S'inscrire sur la liste d'attente si l'heure demandée est complète. */
  listeAttente?: boolean;
  /** Le client a lu et accepté la politique d'annulation de l'acompte ou de l'empreinte de carte. */
  politiqueAcceptee?: boolean;
  /** Côté équipe seulement : choisir la table, et l'imposer même si elle est trop petite. */
  tableId?: string | null; forcer?: boolean;
}
export interface ReservationModifiee { nom?: string; couverts?: number; date?: string; heure?: string; demandes?: string | null; listeAttente?: boolean }

const lienInvalide = () => new Refus(404, "lien-invalide", "Ce lien n'est plus valable : il a déjà servi, ou la réservation a changé. Utilisez le lien du dernier e-mail reçu, ou appelez le restaurant.");
/** La date et l'heure d'un moment, à l'heure de l'établissement. */
function local(d: Date, fuseau: string): { date: string; heure: string } {
  return { date: new Intl.DateTimeFormat("en-CA", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit" }).format(d),
    heure: new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d) };
}
/** « samedi 14 novembre à 20:00 » */
const quand = (d: Date, fuseau: string) => `${new Intl.DateTimeFormat("fr-FR", { timeZone: fuseau, weekday: "long", day: "numeric", month: "long" }).format(d)} à ${local(d, fuseau).heure}`;
const personnes = (n: number) => `${n} personne${n > 1 ? "s" : ""}`;

export class Reservations {
  constructor(private readonly base: Base, private readonly evenements: Evenements, private readonly messagerie: Messagerie, private readonly fiches: FichierClients, private readonly urlPublic: string) {
    // À l'ouverture de la table d'un client arrivé, on retient sa commande ; quand la table est libérée, ce qu'il a dépensé (fonction A33-F2).
    evenements.ecouter("reservations", "plan-de-salle.table.ouverte", async (tx, e) => {
      const { tableId, commandeId } = e.donnees as { tableId?: string; commandeId?: string };
      if (!tableId || !commandeId || !e.etablissementId) return;
      await tx.update(reservations).set({ commandeId }).where(and(eq(reservations.etablissementId, e.etablissementId), eq(reservations.tableId, tableId), eq(reservations.etat, "arrivee"), isNull(reservations.commandeId),
        sql`${reservations.debut} - interval '1 hour' <= now()`, sql`${reservations.fin} > now()`));
    });
    evenements.ecouter("reservations", "plan-de-salle.table.liberee", async (tx, e) => {
      const { commandeId, total } = e.donnees as { commandeId?: string; total?: number };
      if (commandeId && typeof total === "number") await tx.update(reservations).set({ depense: total }).where(eq(reservations.commandeId, commandeId));
    });
  }

  // ---------- Ce qui sert aux deux côtés

  private reglages(e: Etablissement): ReglagesReservations { return lireReglagesReservations(e.reglages.reservations); }
  /** Une seule réservation à la fois par établissement : la recherche d'une table et son attribution ne se croisent pas. La base garde le dernier mot (critère A11-C2). */
  private async verrou(tx: Tx, etablissementId: string): Promise<void> {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`reservations:${etablissementId}`}))`);
  }
  /** Tout ce qu'il faut pour calculer les créneaux d'un jour : l'heure qu'il est, les horaires, les tables, et ce qui est déjà réservé. */
  private async journee(tx: Tx, e: Etablissement, date: string, sauf?: string): Promise<{ jour: Jour; tables: TablePlan[]; occupations: Occupation[]; dansJours: number }> {
    const m = await momentDans(tx, e.id, date);
    const ts = await tx.select({ id: tables.id, nom: tables.nom, places: tables.places }).from(tables).where(and(eq(tables.etablissementId, e.id), isNull(tables.supprimeLe)));
    const r = await tx.execute(sql`SELECT id, table_id, floor(extract(epoch FROM (debut AT TIME ZONE ${e.fuseau}) - ${date}::date::timestamp) / 60)::int AS debut,
        ceil(extract(epoch FROM (fin AT TIME ZONE ${e.fuseau}) - ${date}::date::timestamp) / 60)::int AS fin
      FROM resa_reservations WHERE etablissement_id = ${e.id}::uuid AND etat IN ('confirmee', 'arrivee') AND table_id IS NOT NULL
        AND fin > (${date}::date::timestamp AT TIME ZONE ${e.fuseau}) - interval '1 day' AND debut < (${date}::date::timestamp AT TIME ZONE ${e.fuseau}) + interval '2 days'`);
    const occupations = (r.rows as { id: string; table_id: string; debut: number; fin: number }[]).filter((x) => x.id !== sauf).map((x) => ({ tableId: x.table_id, debut: x.debut, fin: x.fin }));
    return { jour: { date, jour: m.jour, horaires: e.reglages.horaires as Horaires | undefined, fermetures: e.reglages.fermetures as Fermeture[] | undefined, maintenant: m.maintenant }, tables: ts, occupations, dansJours: m.dansJours };
  }
  private verifierSaisie(p: { couverts: number; date: string; heure: string }): void {
    if (!Number.isInteger(p.couverts) || p.couverts < 1) throw invalide("couverts-invalides", "Indiquez le nombre de personnes.");
    if (!dateValide(p.date)) throw invalide("date-invalide", "Indiquez la date sous la forme 2026-11-14.");
    if (!heureValide(p.heure)) throw invalide("heure-invalide", "Indiquez l'heure sous la forme 20:00.");
  }
  /** Les limites propres à la réservation en ligne : taille du groupe, et jusqu'à combien de jours à l'avance. */
  private limitesEnLigne(e: Etablissement, r: ReglagesReservations, couverts: number, dansJours: number): void {
    if (couverts > r.groupeMaxEnLigne) throw invalide("groupe-trop-grand", `En ligne, on réserve pour ${r.groupeMaxEnLigne} personnes au plus. Pour un groupe plus grand, appelez le restaurant${e.telephone ? ` au ${e.telephone}` : ""}.`, { groupeMax: r.groupeMaxEnLigne });
    if (dansJours > r.horizonJours) throw invalide("trop-loin", `Les réservations ouvrent ${r.horizonJours} jours à l'avance. Choisissez une date plus proche.`, { horizonJours: r.horizonJours });
  }
  private async creneauxDans(tx: Tx, e: Etablissement, date: string, couverts: number, enLigne: boolean) {
    if (!Number.isInteger(couverts) || couverts < 1) throw invalide("couverts-invalides", "Indiquez le nombre de personnes.");
    if (!dateValide(date)) throw invalide("date-invalide", "Indiquez la date sous la forme 2026-11-14.");
    const r = this.reglages(e), j = await this.journee(tx, e, date);
    if (enLigne) this.limitesEnLigne(e, r, couverts, j.dansJours);
    const creneaux = creneauxDuJour(j.jour, r, j.tables, j.occupations, couverts, { enLigne });
    const o = ouverture(j.jour.horaires, j.jour.fermetures, { date, jour: j.jour.jour, heure: "12:00" });
    const message = creneaux.length ? null
      : !o ? "Les horaires d'ouverture ne sont pas encore saisis. Indiquez-les dans les réglages de l'établissement pour ouvrir les réservations."
      : o.raison ? `Le restaurant est fermé ce jour-là (${o.raison}). Choisissez une autre date.`
      : !j.tables.some((t) => t.places >= couverts) ? `Aucune table n'accueille ${personnes(couverts)}. Appelez le restaurant pour un groupe.`
      : "Il n'y a pas de créneau à réserver ce jour-là. Choisissez une autre date.";
    return { date, couverts, duree: dureeDuRepas(r, couverts), creneaux, message, garantie: garantieDemandee(r, couverts, j.jour.jour, e.monnaie === "EUR" ? "€" : e.monnaie) };
  }

  /** Écrit un e-mail au client, si et seulement s'il a donné son accord pour ce canal (exigence G-51). L'expéditeur affiché est le restaurant. */
  private async ecrire(tx: Tx, e: Etablissement, r: Reservation, modele: "confirmation" | "liste-attente" | "place-liberee" | "modification" | "annulation", lien?: string): Promise<boolean> {
    if (!r.email || !(await this.fiches.accordDans(tx, r.clientId, "email"))) return false;
    const moment = quand(r.debut, e.fuseau), pour = personnes(r.couverts);
    const gerer = lien ? [``, `Pour modifier ou annuler votre réservation, ouvrez ce lien :`, `${this.urlPublic}/r/${await identifiantPublic(tx, { compteId: e.compteId, etablissementId: e.id })}/reservation/${lien}`, `Il ne sert qu'une fois : après un changement, vous en recevez un nouveau.`] : [];
    const garantie = r.garantiePolitique ? [``, r.garantiePolitique] : [];
    const textes = {
      confirmation: { sujet: `Votre réservation chez ${e.nom}`, corps: [`Votre table est réservée chez ${e.nom}.`, ``, `Le ${moment}, pour ${pour}.`, ...(r.demandes ? [`Votre demande : ${r.demandes}`] : []), ...garantie, ...gerer] },
      "place-liberee": { sujet: `Une table s'est libérée chez ${e.nom}`, corps: [`Une table s'est libérée : votre réservation chez ${e.nom} est confirmée.`, ``, `Le ${moment}, pour ${pour}.`, ...garantie, ...gerer] },
      "liste-attente": { sujet: `Vous êtes sur la liste d'attente de ${e.nom}`, corps: [`Il n'y a plus de table le ${moment} pour ${pour}. Vous êtes inscrit sur la liste d'attente.`, ``, `Si une table se libère, votre réservation est confirmée et nous vous écrivons aussitôt.`, ...gerer] },
      modification: { sujet: `Votre réservation chez ${e.nom} est modifiée`, corps: [`Votre réservation chez ${e.nom} est modifiée.`, ``, `Elle est maintenant le ${moment}, pour ${pour}.`, ...(r.demandes ? [`Votre demande : ${r.demandes}`] : []), ...garantie, ...gerer] },
      annulation: { sujet: `Votre réservation chez ${e.nom} est annulée`, corps: [`Votre réservation du ${moment} chez ${e.nom}, pour ${pour}, est annulée.`, ``, `Vous pouvez réserver à nouveau quand vous le souhaitez.`] },
    }[modele];
    const adresse = [e.adresse, [e.codePostal, e.ville].filter(Boolean).join(" "), e.telephone].filter((x): x is string => !!x);
    await this.messagerie.ecrire(tx, { canal: "email", destinataire: r.email, expediteur: e.nom, sujet: textes.sujet, modele: `reservation-${modele}`, compteId: e.compteId,
      corps: [`Bonjour ${r.nom},`, ``, ...textes.corps, ``, `À bientôt,`, e.nom, ...adresse].join("\n") });
    return true;
  }

  /** Ce que l'équipe voit d'une réservation. */
  private vue(e: Etablissement, r: Reservation, ts: { id: string; nom: string }[], resumes: Map<string, Resume>) {
    const l = local(r.debut, e.fuseau), t = ts.find((x) => x.id === r.tableId);
    return {
      id: r.id, nom: r.nom, email: r.email, telephone: r.telephone, couverts: r.couverts, date: l.date, heure: l.heure, debut: r.debut, fin: r.fin, etat: r.etat, origine: r.origine, demandes: r.demandes,
      table: t ? { id: t.id, nom: t.nom } : null,
      // la fiche du client : ses allergies sont rappelées, et il est signalé s'il a été absent plusieurs fois (règles A33-R3, A11-R4)
      client: r.clientId ? resumes.get(r.clientId) ?? null : null,
      garantie: r.garantieSorte ? { sorte: r.garantieSorte, montant: r.garantieMontant!, etat: r.garantieEtat!, politique: r.garantiePolitique! } : null,
      depense: r.depense,
    };
  }
  private async vueDe(tx: Tx, e: Etablissement, id: string) {
    const [r] = await tx.select().from(reservations).where(and(eq(reservations.id, id), eq(reservations.etablissementId, e.id)));
    if (!r) throw introuvable("Cette réservation");
    const ts = await tx.select({ id: tables.id, nom: tables.nom }).from(tables).where(eq(tables.etablissementId, e.id));
    return this.vue(e, r, ts, await this.fiches.resumesDans(tx, r.clientId ? [r.clientId] : [], this.reglages(e).absencesSignalees));
  }

  /**
   * Prend une réservation. Une table n'est donnée que si elle est assez grande et libre pendant tout le repas (règle A11-R1) ;
   * la fiche du client est retrouvée ou créée, sans doublon (règle A11-R2). Quand c'est complet, on propose les heures proches et la liste d'attente.
   */
  private async creerDans(tx: Tx, e: Etablissement, p: ReservationSaisie, o: { enLigne: boolean; par?: Contexte }): Promise<{ id: string; etat: EtatReservation; lien: string; confirmationEnvoyee: boolean }> {
    const nom = texte(p.nom, 120);
    if (!nom) throw invalide("nom-manquant", "Indiquez le nom de la réservation.");
    this.verifierSaisie(p);
    const coordonnees = this.fiches.coordonnees(p, e.pays);
    if (o.enLigne && !coordonnees.email && !coordonnees.telephone) throw invalide("coordonnees-manquantes", "Indiquez un e-mail ou un téléphone, pour que le restaurant puisse vous joindre.");
    await this.verrou(tx, e.id);
    const r = this.reglages(e), j = await this.journee(tx, e, p.date), minutes = enMinutes(p.heure), duree = dureeDuRepas(r, p.couverts);
    if (o.enLigne) this.limitesEnLigne(e, r, p.couverts, j.dansJours);
    const refus = refusDuCreneau(j.jour, r, minutes, o);
    if (refus) throw conflit(refus.code, refus.message);
    let table: TablePlan | null;
    if (!o.enLigne && p.tableId) {
      table = j.tables.find((t) => t.id === p.tableId) ?? null;
      if (!table) throw introuvable("Cette table");
      if (table.places < p.couverts && !p.forcer) throw conflit("table-trop-petite", `La table ${table.nom} a ${table.places} places, pour ${personnes(p.couverts)}. Choisissez une table plus grande, ou confirmez ce choix.`, { places: table.places });
      if (!estLibre(j.occupations, table.id, minutes, minutes + duree)) throw conflit("table-deja-reservee", `La table ${table.nom} est déjà réservée à cette heure. Choisissez-en une autre.`);
    } else table = tableLibre(j.tables, j.occupations, p.couverts, minutes, minutes + duree);
    if (!table && !p.listeAttente) {
      const autres = creneauxProches(creneauxDuJour(j.jour, r, j.tables, j.occupations, p.couverts, o), p.heure);
      throw conflit("creneau-complet", `Il n'y a plus de table pour ${personnes(p.couverts)} à ${p.heure}. ${autres.length ? `Heures encore libres : ${autres.join(", ")}. Vous pouvez aussi` : "Vous pouvez"} vous inscrire sur la liste d'attente.`, { autres, listeAttente: true });
    }
    // la garantie ne concerne que la réservation en ligne : sa politique doit avoir été affichée, et acceptée (règle A11-R3)
    const garantie = o.enLigne ? garantieDemandee(r, p.couverts, j.jour.jour, e.monnaie === "EUR" ? "€" : e.monnaie) : null;
    if (garantie && !p.politiqueAcceptee) throw conflit("politique-a-accepter", `${garantie.politique} Acceptez ces conditions pour réserver.`, { garantie });
    const debut = sql`(${p.date}::date + make_interval(mins => ${minutes}::int)) AT TIME ZONE ${e.fuseau}`, fin = sql`(${p.date}::date + make_interval(mins => ${minutes + duree}::int)) AT TIME ZONE ${e.fuseau}`;
    const fiche = await this.fiches.retrouverDans(tx, { compteId: e.compteId, etablissementId: e.id, pays: e.pays }, { nom, ...coordonnees });
    if (fiche) for (const canal of ["email", "sms"] as const) if (typeof p.accords?.[canal] === "boolean") await this.fiches.consentirDans(tx, e.compteId, fiche.id, canal, p.accords[canal]!, o.enLigne ? "reservation-en-ligne" : "equipe");
    const jeton = nouveauJeton();
    let n: Reservation;
    try {
      [n] = await tx.insert(reservations).values({
        compteId: e.compteId, etablissementId: e.id, clientId: fiche?.id ?? null, tableId: table?.id ?? null, nom, email: coordonnees.email, telephone: coordonnees.telephone, couverts: p.couverts,
        debut, fin, etat: table ? "confirmee" : "en-attente", origine: o.enLigne ? "en-ligne" : "equipe", demandes: texte(p.demandes, 500),
        ...(garantie && { garantieSorte: garantie.sorte, garantieMontant: garantie.montant, garantiePolitique: garantie.politique, garantieAnnulationHeures: garantie.annulationGratuiteHeures, garantieEtat: "a-demander" as const }),
        lienEmpreinte: jeton.empreinte, creePar: o.par?.membreId ?? null,
      }).returning() as [Reservation];
    } catch (err) { if (codePg(err) === "23P01") throw conflit("creneau-complet", "Cette table vient d'être réservée par quelqu'un d'autre. Choisissez une autre heure.", { autres: [], listeAttente: true }); throw err; }
    // une réservation à venir compte comme une activité à venir : la fiche n'est pas effacée avant
    if (fiche) await tx.execute(sql`UPDATE client_fiches SET derniere_activite_le = greatest(derniere_activite_le, ${n.debut.toISOString()}::timestamptz) WHERE id = ${fiche.id}::uuid`);
    const confirmationEnvoyee = await this.ecrire(tx, e, n, table ? "confirmation" : "liste-attente", jeton.jeton);
    await this.evenements.publier(tx, e.compteId, "reservations", "reservations.reservation.creee", { etablissementId: e.id, donnees: { reservationId: n.id, etat: n.etat, tableId: n.tableId, couverts: n.couverts, debut: n.debut.toISOString(), origine: n.origine } });
    return { id: n.id, etat: n.etat, lien: jeton.jeton, confirmationEnvoyee };
  }

  /** Change une réservation. Elle garde sa table si elle convient encore ; sinon on lui en cherche une autre. La place qu'elle rend profite à la liste d'attente. */
  private async modifierDans(tx: Tx, e: Etablissement, r: Reservation, p: ReservationModifiee, o: { enLigne: boolean }): Promise<{ etat: EtatReservation; lien: string }> {
    if (r.etat !== "confirmee" && r.etat !== "en-attente") throw conflit("reservation-terminee", "Cette réservation n'est plus modifiable : elle est passée ou annulée.");
    const avant = local(r.debut, e.fuseau), nouveau = { couverts: p.couverts ?? r.couverts, date: p.date ?? avant.date, heure: p.heure ?? avant.heure };
    if (p.nom !== undefined && !texte(p.nom, 120)) throw invalide("nom-manquant", "Indiquez le nom de la réservation.");
    this.verifierSaisie(nouveau);
    await this.verrou(tx, e.id);
    const jeton = nouveauJeton(), autres = { ...(p.nom !== undefined && { nom: texte(p.nom, 120)! }), ...(p.demandes !== undefined && { demandes: texte(p.demandes, 500) }), modifieeLe: new Date(), lienEmpreinte: jeton.empreinte };
    const deplacee = nouveau.couverts !== r.couverts || nouveau.date !== avant.date || nouveau.heure !== avant.heure;
    let apres: Reservation;
    if (!deplacee) [apres] = await tx.update(reservations).set(autres).where(eq(reservations.id, r.id)).returning() as [Reservation];
    else {
      const reg = this.reglages(e), j = await this.journee(tx, e, nouveau.date, r.id), minutes = enMinutes(nouveau.heure), duree = dureeDuRepas(reg, nouveau.couverts);
      if (o.enLigne) this.limitesEnLigne(e, reg, nouveau.couverts, j.dansJours);
      const refus = refusDuCreneau(j.jour, reg, minutes, o);
      if (refus) throw conflit(refus.code, refus.message);
      const actuelle = j.tables.find((t) => t.id === r.tableId);
      const table = actuelle && actuelle.places >= nouveau.couverts && estLibre(j.occupations, actuelle.id, minutes, minutes + duree) ? actuelle : tableLibre(j.tables, j.occupations, nouveau.couverts, minutes, minutes + duree);
      if (!table && !(p.listeAttente ?? r.etat === "en-attente")) {
        const proches = creneauxProches(creneauxDuJour(j.jour, reg, j.tables, j.occupations, nouveau.couverts, o), nouveau.heure);
        throw conflit("creneau-complet", `Il n'y a plus de table pour ${personnes(nouveau.couverts)} à ${nouveau.heure}. ${proches.length ? `Heures encore libres : ${proches.join(", ")}. ` : ""}Votre réservation n'a pas changé.`, { autres: proches, listeAttente: true });
      }
      try {
        [apres] = await tx.update(reservations).set({ ...autres, couverts: nouveau.couverts, tableId: table?.id ?? null, etat: table ? "confirmee" : "en-attente", rappelLe: null,
          debut: sql`(${nouveau.date}::date + make_interval(mins => ${minutes}::int)) AT TIME ZONE ${e.fuseau}`, fin: sql`(${nouveau.date}::date + make_interval(mins => ${minutes + duree}::int)) AT TIME ZONE ${e.fuseau}`,
        }).where(eq(reservations.id, r.id)).returning() as [Reservation];
      } catch (err) { if (codePg(err) === "23P01") throw conflit("creneau-complet", "Cette table vient d'être réservée par quelqu'un d'autre. Choisissez une autre heure.", { autres: [], listeAttente: true }); throw err; }
      if (apres.clientId) await tx.execute(sql`UPDATE client_fiches SET derniere_activite_le = greatest(derniere_activite_le, ${apres.debut.toISOString()}::timestamptz) WHERE id = ${apres.clientId}::uuid`);
    }
    await this.ecrire(tx, e, apres, apres.etat === "en-attente" ? "liste-attente" : "modification", jeton.jeton);
    await this.evenements.publier(tx, e.compteId, "reservations", "reservations.reservation.modifiee", { etablissementId: e.id, donnees: { reservationId: r.id, etat: apres.etat, tableId: apres.tableId, couverts: apres.couverts, debut: apres.debut.toISOString() } });
    if (deplacee && r.etat === "confirmee") await this.promouvoirAttente(tx, e, avant.date);
    return { etat: apres.etat, lien: jeton.jeton };
  }

  /** Annule. Le lien ne sert plus, la garantie suit sa politique (rendue si l'annulation arrive à temps), et la table rendue profite à la liste d'attente. */
  private async annulerDans(tx: Tx, e: Etablissement, r: Reservation): Promise<{ garantie: { sorte: "acompte" | "empreinte"; montant: number; etat: "rendue" | "gardee" } | null }> {
    if (r.etat !== "confirmee" && r.etat !== "en-attente") throw conflit("reservation-terminee", "Cette réservation ne peut plus être annulée : elle est passée ou déjà annulée.");
    const aTemps = Date.now() <= r.debut.getTime() - (r.garantieAnnulationHeures ?? 0) * 3_600_000;
    const garantieEtat = r.garantieSorte ? (r.etat === "en-attente" || aTemps ? "rendue" as const : "gardee" as const) : null;
    await tx.update(reservations).set({ etat: "annulee", annuleeLe: new Date(), lienEmpreinte: null, garantieEtat }).where(eq(reservations.id, r.id));
    await this.ecrire(tx, e, r, "annulation");
    await this.evenements.publier(tx, e.compteId, "reservations", "reservations.reservation.annulee", { etablissementId: e.id, donnees: { reservationId: r.id, tableId: r.tableId, debut: r.debut.toISOString() } });
    if (r.etat === "confirmee") await this.promouvoirAttente(tx, e, local(r.debut, e.fuseau).date);
    return { garantie: r.garantieSorte ? { sorte: r.garantieSorte, montant: r.garantieMontant!, etat: garantieEtat! } : null };
  }

  /** Une place vient de se libérer ce jour-là : les inscrits de la liste d'attente passent dans l'ordre d'inscription, chacun s'il reste une table pour lui (fonction A11-F5). */
  private async promouvoirAttente(tx: Tx, e: Etablissement, date: string): Promise<void> {
    const attente = (await tx.select().from(reservations).where(and(eq(reservations.etablissementId, e.id), eq(reservations.etat, "en-attente"), gt(reservations.debut, new Date()))).orderBy(reservations.creeLe))
      .filter((r) => local(r.debut, e.fuseau).date === date);
    for (const r of attente) {
      const j = await this.journee(tx, e, date), minutes = enMinutes(local(r.debut, e.fuseau).heure), duree = Math.round((r.fin.getTime() - r.debut.getTime()) / 60000);
      const table = tableLibre(j.tables, j.occupations, r.couverts, minutes, minutes + duree);
      if (!table) continue;
      const jeton = nouveauJeton();
      const [apres] = await tx.update(reservations).set({ etat: "confirmee", tableId: table.id, lienEmpreinte: jeton.empreinte, modifieeLe: new Date() }).where(eq(reservations.id, r.id)).returning();
      await this.ecrire(tx, e, apres!, "place-liberee", jeton.jeton);
      await this.evenements.publier(tx, e.compteId, "reservations", "reservations.reservation.confirmee", { etablissementId: e.id, donnees: { reservationId: r.id, tableId: table.id, debut: r.debut.toISOString() } });
    }
  }

  // ---------- Côté équipe

  /** L'adresse de la page de réservation, à poser sur un site ou à imprimer (fonction A11-F1). */
  async adresse(ctx: Contexte, e: string): Promise<{ jeton: string; url: string }> {
    return dans(this.base, ctx, e, APPS.reservations, null, async (tx) => {
      const jeton = await identifiantPublic(tx, { compteId: ctx.compteId, etablissementId: e });
      return { jeton, url: `${this.urlPublic}/r/${jeton}` };
    });
  }
  /** Les créneaux d'un jour pour un nombre de couverts. L'équipe n'a ni délai minimum ni taille de groupe maximale. */
  async creneaux(ctx: Contexte, e: string, date: string, couverts: number) {
    return dans(this.base, ctx, e, APPS.reservations, null, async (tx) => this.creneauxDans(tx, await etablissement(tx, e), date, couverts, false));
  }
  /** Le carnet du jour : les réservations dans l'ordre, leur table, la fiche de chaque client, et la liste d'attente (fonction A11-F7). */
  async carnet(ctx: Contexte, e: string, date?: string) {
    return dans(this.base, ctx, e, APPS.reservations, null, async (tx) => {
      const etab = await etablissement(tx, e), jour = date ?? (await momentDans(tx, e)).aujourdhui;
      if (!dateValide(jour)) throw invalide("date-invalide", "Indiquez la date sous la forme 2026-11-14.");
      const rs = await tx.select().from(reservations).where(and(eq(reservations.etablissementId, e),
        sql`${reservations.debut} >= (${jour}::date::timestamp AT TIME ZONE ${etab.fuseau})`, sql`${reservations.debut} < ((${jour}::date + 1)::timestamp AT TIME ZONE ${etab.fuseau})`)).orderBy(reservations.debut, reservations.creeLe);
      const ts = await tx.select({ id: tables.id, nom: tables.nom, places: tables.places }).from(tables).where(eq(tables.etablissementId, e));
      const resumes = await this.fiches.resumesDans(tx, rs.flatMap((r) => (r.clientId ? [r.clientId] : [])), this.reglages(etab).absencesSignalees);
      const vues = rs.map((r) => this.vue(etab, r, ts, resumes)), prevues = vues.filter((r) => r.etat === "confirmee" || r.etat === "arrivee");
      return { date: jour, couverts: prevues.reduce((s, r) => s + r.couverts, 0), reservations: vues.filter((r) => r.etat !== "en-attente"), attente: vues.filter((r) => r.etat === "en-attente") };
    });
  }
  async reservation(ctx: Contexte, e: string, id: string) {
    return dans(this.base, ctx, e, APPS.reservations, null, async (tx) => this.vueDe(tx, await etablissement(tx, e), id));
  }
  /** Une réservation prise par l'équipe, au téléphone ou sur place : elle va dans le même carnet (fonction A11-F8). */
  async reserver(ctx: Contexte, e: string, p: ReservationSaisie) {
    return dans(this.base, ctx, e, APPS.reservations, "reservations.gerer", async (tx) => {
      const etab = await etablissement(tx, e), r = await this.creerDans(tx, etab, p, { enLigne: false, par: ctx });
      return { ...(await this.vueDe(tx, etab, r.id)), confirmationEnvoyee: r.confirmationEnvoyee };
    });
  }
  private async aModifier(tx: Tx, e: string, id: string): Promise<Reservation> {
    const [r] = await tx.select().from(reservations).where(and(eq(reservations.id, id), eq(reservations.etablissementId, e))).for("update");
    if (!r) throw introuvable("Cette réservation");
    return r;
  }
  async modifier(ctx: Contexte, e: string, id: string, p: ReservationModifiee) {
    return dans(this.base, ctx, e, APPS.reservations, "reservations.gerer", async (tx) => {
      const etab = await etablissement(tx, e);
      await this.modifierDans(tx, etab, await this.aModifier(tx, e, id), p, { enLigne: false });
      return this.vueDe(tx, etab, id);
    });
  }
  /** Attribue une autre table à une réservation (fonction A11-F7). Une table trop petite demande une confirmation. */
  async placer(ctx: Contexte, e: string, id: string, tableId: string, o: { forcer?: boolean } = {}) {
    return dans(this.base, ctx, e, APPS.reservations, "reservations.gerer", async (tx) => {
      const etab = await etablissement(tx, e), r = await this.aModifier(tx, e, id);
      if (r.etat !== "confirmee" && r.etat !== "en-attente") throw conflit("reservation-terminee", "Cette réservation n'est plus modifiable : elle est passée ou annulée.");
      await this.verrou(tx, e);
      const [t] = await tx.select().from(tables).where(and(eq(tables.id, tableId), eq(tables.etablissementId, e), isNull(tables.supprimeLe)));
      if (!t) throw introuvable("Cette table");
      if (t.places < r.couverts && !o.forcer) throw conflit("table-trop-petite", `La table ${t.nom} a ${t.places} places, pour ${personnes(r.couverts)}. Choisissez une table plus grande, ou confirmez ce choix.`, { places: t.places });
      const [prise] = await tx.select({ id: reservations.id }).from(reservations).where(and(eq(reservations.tableId, tableId), inArray(reservations.etat, ["confirmee", "arrivee"]), sql`${reservations.id} <> ${id}::uuid`,
        sql`${reservations.debut} < ${r.fin.toISOString()}::timestamptz`, sql`${reservations.fin} > ${r.debut.toISOString()}::timestamptz`)).limit(1);
      if (prise) throw conflit("table-deja-reservee", `La table ${t.nom} est déjà réservée à cette heure. Choisissez-en une autre.`);
      const jeton = nouveauJeton(), promue = r.etat === "en-attente";
      const [apres] = await tx.update(reservations).set({ tableId, etat: "confirmee", modifieeLe: new Date(), ...(promue && { lienEmpreinte: jeton.empreinte }) }).where(eq(reservations.id, id)).returning();
      if (promue) await this.ecrire(tx, etab, apres!, "place-liberee", jeton.jeton);
      await this.evenements.publier(tx, ctx.compteId, "reservations", promue ? "reservations.reservation.confirmee" : "reservations.reservation.modifiee", { etablissementId: e, donnees: { reservationId: id, tableId, debut: r.debut.toISOString() } });
      return this.vueDe(tx, etab, id);
    });
  }
  /**
   * Marque une réservation « arrivée », « absente » ou « annulée », ou revient à « confirmée » après une erreur (fonction A11-F11).
   * À l'arrivée, on rend la réservation avec la fiche du client (fonction A33-F9). Une absence compte sur sa fiche (règle A11-R4).
   */
  async marquer(ctx: Contexte, e: string, id: string, etat: "arrivee" | "absente" | "annulee" | "confirmee") {
    return dans(this.base, ctx, e, APPS.reservations, "reservations.gerer", async (tx) => {
      const etab = await etablissement(tx, e), r = await this.aModifier(tx, e, id);
      if (r.etat === etat) return this.vueDe(tx, etab, id);
      if (etat === "annulee") {
        await this.annulerDans(tx, etab, r);
        await noter(tx, ctx, "reservation.annulee", { etablissementId: e, cible: id });
        return this.vueDe(tx, etab, id);
      }
      const possible = etat === "confirmee" ? r.etat === "arrivee" || r.etat === "absente" : r.etat === "confirmee";
      if (!possible) throw conflit("etat-impossible", r.etat === "en-attente" ? "Cette réservation est sur la liste d'attente : donnez-lui d'abord une table." : r.etat === "annulee" ? "Cette réservation est annulée. Prenez-en une nouvelle." : "Remettez d'abord cette réservation à « confirmée ».");
      if (etat === "absente" && r.debut.getTime() > Date.now()) throw conflit("pas-encore-l-heure", "L'heure de cette réservation n'est pas encore passée. Si le client a prévenu, annulez-la plutôt.");
      try {
        await tx.update(reservations).set({ etat, ...(r.garantieSorte && { garantieEtat: etat === "absente" ? "gardee" as const : "a-demander" as const }) }).where(eq(reservations.id, id));
      } catch (err) { if (codePg(err) === "23P01") throw conflit("table-deja-reservee", "Entre-temps, la table a été donnée à une autre réservation. Choisissez une autre table."); throw err; }
      if (etat !== "confirmee") await this.evenements.publier(tx, ctx.compteId, "reservations", `reservations.reservation.${etat}`, { etablissementId: e, donnees: { reservationId: id, tableId: r.tableId, clientId: r.clientId } });
      if (etat === "absente") await noter(tx, ctx, "reservation.absente", { etablissementId: e, cible: id });
      return this.vueDe(tx, etab, id);
    });
  }

  // ---------- Côté clients : pas de compte, l'identifiant public de l'établissement est la seule clé

  /** Ce que la page publique affiche avant tout : le restaurant, et ce qu'on peut y faire (réserver, s'inscrire dans la file). */
  async page(jeton: string) {
    const l = await lieuPublic(this.base, jeton);
    return this.base.pourCompte(l.compteId, async (tx) => {
      const e = await etablissement(tx, l.etablissementId), r = this.reglages(e);
      const actives = new Set((await tx.select({ app: appsActives.app }).from(appsActives).where(eq(appsActives.etablissementId, e.id))).map((a) => a.app));
      const m = await momentDans(tx, e.id);
      return {
        restaurant: { nom: e.nom, teinte: e.teinteClients, logo: e.logo, langue: e.langue, monnaie: e.monnaie, adresse: e.adresse, codePostal: e.codePostal, ville: e.ville, telephone: e.telephone,
          ouverture: ouverture(e.reglages.horaires as Horaires | undefined, e.reglages.fermetures as Fermeture[] | undefined, { date: m.aujourdhui, jour: m.jour, heure: m.heure }) },
        aujourdhui: m.aujourdhui,
        reservations: actives.has("reservations") ? { groupeMax: r.groupeMaxEnLigne, horizonJours: r.horizonJours,
          // la règle de la garantie, pour l'annoncer dès le début ; le montant exact et la politique sont rendus avec les créneaux
          garantie: r.garantie ? { sorte: r.garantie.sorte, aPartirDe: r.garantie.aPartirDe, montantParCouvert: r.garantie.montantParCouvert, montantParCouvertEcrit: ecrireMontant(r.garantie.montantParCouvert, e.monnaie === "EUR" ? "€" : e.monnaie), jours: r.garantie.jours, annulationGratuiteHeures: r.garantie.annulationGratuiteHeures } : null } : null,
        fileDAttente: actives.has("file-d-attente") ? { groupeMax: lireReglagesFile(e.reglages.fileAttente).groupeMax } : null,
      };
    });
  }
  async creneauxPublics(jeton: string, date: string, couverts: number) {
    return enPublic(this.base, jeton, APPS.reservations, async (tx, l) => this.creneauxDans(tx, await etablissement(tx, l.etablissementId), date, couverts, true));
  }
  /** Le client réserve en ligne, sans compte (critère A11-C1). Il reçoit le lien pour modifier ou annuler : dans la réponse, et par e-mail s'il a donné son accord. */
  async reserverEnLigne(jeton: string, p: Omit<ReservationSaisie, "tableId" | "forcer">) {
    return enPublic(this.base, jeton, APPS.reservations, async (tx, l) => {
      const e = await etablissement(tx, l.etablissementId), r = await this.creerDans(tx, e, { ...p, tableId: undefined, forcer: undefined }, { enLigne: true });
      return { lien: r.lien, confirmationEnvoyee: r.confirmationEnvoyee, ...(await this.vuePublique(tx, e, r.id)) };
    });
  }
  private async vuePublique(tx: Tx, e: Etablissement, id: string) {
    const [r] = await tx.select().from(reservations).where(eq(reservations.id, id));
    const l = local(r!.debut, e.fuseau);
    return { nom: r!.nom, couverts: r!.couverts, date: l.date, heure: l.heure, etat: r!.etat, demandes: r!.demandes, modifiable: (r!.etat === "confirmee" || r!.etat === "en-attente") && r!.debut.getTime() > Date.now(),
      garantie: r!.garantieSorte ? { sorte: r!.garantieSorte, montant: r!.garantieMontant!, politique: r!.garantiePolitique!, etat: r!.garantieEtat! } : null,
      restaurant: { nom: e.nom, logo: e.logo, adresse: e.adresse, codePostal: e.codePostal, ville: e.ville, telephone: e.telephone } };
  }
  /** La réservation que désigne un lien. Un lien inconnu, déjà utilisé ou d'un autre établissement ne dit rien de plus. */
  private async parLien(tx: Tx, l: Lieu, lien: string): Promise<Reservation> {
    const [r] = await tx.select().from(reservations).where(and(eq(reservations.lienEmpreinte, empreinte(lien)), eq(reservations.etablissementId, l.etablissementId))).for("update");
    if (!r) throw lienInvalide();
    return r;
  }
  /** Le client relit sa réservation par son lien. Lire ne consomme pas le lien. */
  async voirParLien(jeton: string, lien: string) {
    return enPublic(this.base, jeton, APPS.reservations, async (tx, l) => this.vuePublique(tx, await etablissement(tx, l.etablissementId), (await this.parLien(tx, l, lien)).id));
  }
  /** Le client modifie sa réservation par son lien, sans compte (fonction A11-F9). Le lien ne sert qu'une fois : la réponse en porte un nouveau. */
  async modifierParLien(jeton: string, lien: string, p: Omit<ReservationModifiee, "nom">) {
    return enPublic(this.base, jeton, APPS.reservations, async (tx, l) => {
      const e = await etablissement(tx, l.etablissementId), r = await this.parLien(tx, l, lien);
      if (r.debut.getTime() <= Date.now()) throw conflit("reservation-terminee", "L'heure de cette réservation est passée : elle ne se modifie plus en ligne.");
      const apres = await this.modifierDans(tx, e, r, { couverts: p.couverts, date: p.date, heure: p.heure, demandes: p.demandes, listeAttente: p.listeAttente }, { enLigne: true });
      return { lien: apres.lien, ...(await this.vuePublique(tx, e, r.id)) };
    });
  }
  /** Le client annule par son lien. Le lien ne sert plus ensuite. */
  async annulerParLien(jeton: string, lien: string) {
    return enPublic(this.base, jeton, APPS.reservations, async (tx, l) => {
      const e = await etablissement(tx, l.etablissementId), r = await this.parLien(tx, l, lien);
      if (r.debut.getTime() <= Date.now()) throw conflit("reservation-terminee", "L'heure de cette réservation est passée : elle ne s'annule plus en ligne. Appelez le restaurant.");
      return { etat: "annulee" as const, ...(await this.annulerDans(tx, e, r)) };
    });
  }

  // ---------- L'entretien

  /**
   * Écrit les rappels qui sont dus : tant d'heures avant la réservation (réglage du restaurant), par les canaux choisis,
   * et seulement au client qui a donné son accord pour ce canal. À appeler régulièrement. Rend le nombre de rappels écrits.
   */
  async envoyerRappels(): Promise<number> {
    const r = await this.base.horsCompte((tx) => tx.execute(sql`SELECT compte_id, reservation_id FROM resa_rappels_possibles()`));
    let ecrits = 0;
    for (const x of r.rows as { compte_id: string; reservation_id: string }[])
      ecrits += await this.base.pourCompte(x.compte_id, async (tx) => {
        const [res] = await tx.select().from(reservations).where(and(eq(reservations.id, x.reservation_id), eq(reservations.etat, "confirmee"), isNull(reservations.rappelLe))).for("update");
        if (!res) return 0;
        const e = await etablissement(tx, res.etablissementId), rappel = this.reglages(e).rappel;
        if (!rappel) return 0;
        const seuil = res.debut.getTime() - rappel.heuresAvant * 3_600_000;
        // pas encore l'heure ; ou réservation prise après ce moment : la confirmation vient de partir, un rappel n'apporterait rien
        if (Date.now() < seuil || res.creeLe.getTime() >= seuil) return 0;
        const moment = quand(res.debut, e.fuseau);
        let n = 0;
        if (rappel.canaux.includes("email") && res.email && (await this.fiches.accordDans(tx, res.clientId, "email"))) {
          await this.messagerie.ecrire(tx, { canal: "email", destinataire: res.email, expediteur: e.nom, sujet: `Rappel : votre table chez ${e.nom}`, modele: "reservation-rappel", compteId: e.compteId,
            corps: [`Bonjour ${res.nom},`, ``, `Nous vous attendons chez ${e.nom} le ${moment}, pour ${personnes(res.couverts)}.`, ``, `Un empêchement ? Utilisez le lien reçu avec votre confirmation pour modifier ou annuler${e.telephone ? `, ou appelez-nous au ${e.telephone}` : ""}.`, ``, `À bientôt,`, e.nom].join("\n") });
          n++;
        }
        if (rappel.canaux.includes("sms") && res.telephone && (await this.fiches.accordDans(tx, res.clientId, "sms"))) {
          await this.messagerie.ecrire(tx, { canal: "sms", destinataire: res.telephone, expediteur: e.nom, sujet: "Rappel de réservation", modele: "reservation-rappel", compteId: e.compteId,
            corps: `${e.nom} : nous vous attendons le ${moment}, pour ${personnes(res.couverts)}.${e.telephone ? ` Un empêchement ? Appelez-nous au ${e.telephone}.` : ""}` });
          n++;
        }
        await tx.update(reservations).set({ rappelLe: new Date() }).where(eq(reservations.id, res.id));
        return n;
      });
    return ecrits;
  }
}
