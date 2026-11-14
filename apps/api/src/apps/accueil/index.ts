/** Assemble l'accueil : le fichier Clients, les Réservations et la File d'attente. */
import type { Base } from "../../socle/base/base.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Messagerie } from "../../socle/messagerie.js";
import type { Plan } from "../salle/plan.js";
import { FichierClients } from "./clients.js";
import { FileAttente } from "./file.js";
import { Reservations } from "./reservations.js";

export function creerAccueil(base: Base, evenements: Evenements, messagerie: Messagerie, plan: Plan, urlPublic: string) {
  const clients = new FichierClients(base, evenements);
  const reservations = new Reservations(base, evenements, messagerie, clients, urlPublic), file = new FileAttente(base, evenements, messagerie, clients, plan, urlPublic);
  return {
    clients, reservations, file,
    /** L'entretien régulier, à appeler chaque minute : rappels de réservation, places de la file dont le délai est passé, fiches trop anciennes. */
    async entretien() { return { rappels: await reservations.envoyerRappels(), placesPassees: await file.passerLesAbsents(), fichesAnonymisees: await clients.anonymiserAnciennes() }; },
  };
}
export type Accueil = ReturnType<typeof creerAccueil>;
