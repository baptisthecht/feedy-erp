/** Assemble les quatre apps de métier : Livraison (A07), Borne de commande (A46), Hôtels (A48), Site du restaurant (A13). */
import type { Base } from "../../socle/base/base.js";
import type { Evenements } from "../../socle/evenements.js";
import type { Messagerie } from "../../socle/messagerie.js";
import type { Carte } from "../carte/carte.js";
import type { Formules } from "../carte/formules.js";
import type { Addition } from "../salle/addition.js";
import type { Commandes } from "../salle/commandes.js";
import type { Prestataire } from "../salle/prestataire.js";
import { BorneDeCommande } from "./borne.js";
import { Hotels } from "./hotels.js";
import { Livraison } from "./livraison.js";
import { type LogicielHotel, LogicielHotelSimule } from "./logiciel-hotel.js";
import { MetiersModule } from "./metiers.http.js";
import { SiteDuRestaurant } from "./site.js";

export function creerMetiers(d: { base: Base; evenements: Evenements; messagerie: Messagerie; carte: Carte; formules: Formules; commandes: Commandes; addition: Addition; prestataire: Prestataire; urlPublic: string; logicielHotel?: LogicielHotel }) {
  const services = {
    livraison: new Livraison(d.base, d.evenements, d.addition, d.messagerie, d.urlPublic),
    borne: new BorneDeCommande(d.base, d.evenements, d.carte, d.formules, d.commandes, d.addition, d.prestataire, d.urlPublic),
    hotels: new Hotels(d.base, d.evenements, d.carte, d.formules, d.commandes, d.addition, d.logicielHotel ?? new LogicielHotelSimule(), d.urlPublic),
    site: new SiteDuRestaurant(d.base, d.evenements, d.carte, d.formules, d.urlPublic),
  };
  return { services, module: MetiersModule.avec(services) };
}
