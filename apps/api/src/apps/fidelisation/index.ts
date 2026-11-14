/** Assemble les quatre apps qui font revenir les clients : Fidélité et cartes cadeaux, Campagnes, Soirées à thème, Événements. */
import type { Base } from "../../socle/base/base.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Messagerie } from "../../socle/messagerie.js";
import type { FichierClients } from "../accueil/clients.js";
import type { Addition } from "../salle/addition.js";
import type { Prestataire } from "../salle/prestataire.js";
import { Campagnes } from "./campagnes.js";
import { EvenementsPrives } from "./evenements.js";
import { Fidelite } from "./fidelite.js";
import { Soirees } from "./soirees.js";

export function creerFidelisation(base: Base, evenements: Evenements, messagerie: Messagerie, clients: FichierClients, addition: Addition, prestataire: Prestataire, urlPublic: string) {
  return {
    fidelite: new Fidelite(base, evenements, messagerie, clients, addition, prestataire, urlPublic),
    campagnes: new Campagnes(base, evenements, messagerie, clients, urlPublic),
    soirees: new Soirees(base, evenements, messagerie, clients, prestataire, urlPublic),
    evenementsPrives: new EvenementsPrives(base, evenements, messagerie, clients, urlPublic),
  };
}
export type Fidelisation = ReturnType<typeof creerFidelisation>;
