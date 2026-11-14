/** Assemble Feedy : le socle, puis chaque app. Ajouter une app, c'est ajouter une ligne ici et son manifeste. */
import { Module } from "@nestjs/common";
import { Carte } from "./apps/carte/carte.js";
import { creerEquipe } from "./apps/equipe/index.js";
import { AccueilModule } from "./apps/accueil/accueil.http.js";
import { creerAccueil } from "./apps/accueil/index.js";
import { Factures } from "./apps/factures/factures.js";
import { FacturesModule } from "./apps/factures/factures.http.js";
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
import { Ecrans } from "./apps/vente/ecrans.js";
import { EnLigne } from "./apps/vente/en-ligne.js";
import { VenteModule } from "./apps/vente/vente.http.js";
import { creerGestion } from "./apps/gestion/index.js";
import { GestionModule } from "./apps/gestion/gestion.http.js";
import { creerStocks, StocksModule } from "./apps/stocks/stocks.http.js";
import { SocleModule } from "./http/socle.module.js";
import { Flux } from "./socle/flux.js";
import type { Transport } from "./socle/messagerie.js";
import { creerSocle } from "./socle/index.js";

export function creerFeedy(urlBase: string, o: { prestataire?: Prestataire; transport?: Transport; urlEquipe?: string; urlPublic?: string; stockage?: string } = {}) {
  const socle = creerSocle(urlBase, o);
  const { base, evenements } = socle;
  const flux = new Flux(evenements);
  const carte = new Carte(base, evenements);
  const plan = new Plan(base, evenements), commandes = new Commandes(base, evenements, carte), addition = new Addition(base, evenements);
  const prestataire = o.prestataire ?? new PrestataireSimule();
  const clients = new Clients(base, evenements, carte, commandes, addition, prestataire, socle.messagerie), service = new Service(base, plan, evenements);
  const salle = { plan, commandes, addition, clients, service, flux };
  const factures = new Factures(base, evenements, socle.messagerie);
  const reglages = { materiel: new Materiel(base, evenements), import: new Import(base, evenements) };
  const vente = { enLigne: new EnLigne(base, evenements, carte, commandes, addition, prestataire, socle.messagerie, o.urlPublic ?? process.env.URL_PUBLIC ?? "http://localhost:5174"), ecrans: new Ecrans(base, evenements), flux };
  const gestion = creerGestion(base, evenements, socle.messagerie, o.urlEquipe);
  const chaine = creerStocks(base, evenements, carte); // Fiches techniques, Stocks, Achats
  const accueil = creerAccueil(base, evenements, socle.messagerie, plan, o.urlPublic ?? process.env.URL_PUBLIC ?? "http://localhost:5174"); // Clients, Réservations, File d'attente
  // L'analyse de la carte prend ses coûts dans les fiches techniques : seules les fiches complètes comptent, les autres sont classées sur leurs ventes.
  gestion.analyse.brancherCouts(async (tx, e) => {
    const fiches = await chaine.fichesTechniques.calculer(tx, e, true);
    return Object.fromEntries(fiches.flatMap((f) => (f.complet && typeof f.cout === "number" && f.ingredients.some((i) => (i.quantite ?? 0) > 0) ? [[f.platId, f.cout] as const] : [])));
  });
  const personnel = creerEquipe(socle); // Équipe, Planning, Pointage, Tâches et consignes, Annonces
  @Module({ imports: [personnel.module, AccueilModule.avec(accueil), StocksModule.avec(chaine), GestionModule.avec(gestion), SocleModule.avec(socle), CarteModule.avec(carte), SalleModule.avec(salle), ReglagesModule.avec(reglages), FacturesModule.avec(factures), VenteModule.avec(vente)] })
  class Feedy {}
  return { ...personnel.services, accueil, ...chaine, ...gestion, socle, carte, ...salle, ...reglages, factures, enLigne: vente.enLigne, ecrans: vente.ecrans, prestataire, module: Feedy };
}
export type Feedy = ReturnType<typeof creerFeedy>;
