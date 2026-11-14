/** Assemble Feedy : le socle, puis chaque app. Ajouter une app, c'est ajouter une ligne ici et son manifeste. */
import { Module } from "@nestjs/common";
import { Carte } from "./apps/carte/carte.js";
import { CarteModule } from "./apps/carte/carte.http.js";
import { Addition } from "./apps/salle/addition.js";
import { Clients } from "./apps/salle/clients.js";
import { Commandes } from "./apps/salle/commandes.js";
import { Plan } from "./apps/salle/plan.js";
import { type Prestataire, PrestataireSimule } from "./apps/salle/prestataire.js";
import { Import } from "./apps/reglages/import.js";
import { Materiel } from "./apps/reglages/materiel.js";
import { ReglagesModule } from "./apps/reglages/reglages.http.js";
import { SalleModule } from "./apps/salle/salle.http.js";
import { Service } from "./apps/salle/service.js";
import { SocleModule } from "./http/socle.module.js";
import { Flux } from "./socle/flux.js";
import type { Transport } from "./socle/messagerie.js";
import { creerSocle } from "./socle/index.js";

export function creerFeedy(urlBase: string, o: { prestataire?: Prestataire; transport?: Transport; urlEquipe?: string; stockage?: string } = {}) {
  const socle = creerSocle(urlBase, o);
  const { base, evenements } = socle;
  const flux = new Flux(evenements);
  const carte = new Carte(base, evenements);
  const plan = new Plan(base, evenements), commandes = new Commandes(base, evenements, carte), addition = new Addition(base, evenements);
  const prestataire = o.prestataire ?? new PrestataireSimule();
  const clients = new Clients(base, evenements, carte, commandes, addition, prestataire, socle.messagerie), service = new Service(base, plan, evenements);
  const salle = { plan, commandes, addition, clients, service, flux };
  const reglages = { materiel: new Materiel(base, evenements), import: new Import(base, evenements) };
  @Module({ imports: [SocleModule.avec(socle), CarteModule.avec(carte), SalleModule.avec(salle), ReglagesModule.avec(reglages)] })
  class Feedy {}
  return { socle, carte, ...salle, ...reglages, prestataire, module: Feedy };
}
export type Feedy = ReturnType<typeof creerFeedy>;
