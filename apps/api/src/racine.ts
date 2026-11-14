/** Assemble Feedy : le socle, puis chaque app. Ajouter une app, c'est ajouter une ligne ici et son manifeste. */
import { Module } from "@nestjs/common";
import { Carte } from "./apps/carte/carte.js";
import { creerEquipe } from "./apps/equipe/index.js";
import { AccueilModule } from "./apps/accueil/accueil.http.js";
import { creerAccueil } from "./apps/accueil/index.js";
import { Factures } from "./apps/factures/factures.js";
import { Caisse } from "./apps/caisse/caisse.js";
import { CaisseModule } from "./apps/caisse/caisse.http.js";
import { FacturesModule } from "./apps/factures/factures.http.js";
import { Compta } from "./apps/compta/compta.js";
import { ComptaModule } from "./apps/compta/compta.http.js";
import { Avis } from "./apps/avis/avis.js";
import { AvisModule } from "./apps/avis/avis.http.js";
import { Abonnement } from "./apps/abonnement/abonnement.js";
import { AbonnementModule } from "./apps/abonnement/abonnement.http.js";
import { CarteModule } from "./apps/carte/carte.http.js";
import { Formules } from "./apps/carte/formules.js";
import { FormulesModule } from "./apps/carte/formules.http.js";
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
import { creerQuotidien } from "./apps/quotidien/index.js";
import { QuotidienModule } from "./apps/quotidien/quotidien.http.js";
import { FidelisationModule } from "./apps/fidelisation/fidelisation.http.js";
import { creerFidelisation } from "./apps/fidelisation/index.js";
import { creerMetiers } from "./apps/metiers/index.js";
import { creerReseau, type OptionsReseau } from "./apps/reseau/index.js";
import { ReseauModule } from "./apps/reseau/reseau.http.js";
import { SocleModule } from "./http/socle.module.js";
import { Flux } from "./socle/flux.js";
import type { Transport } from "./socle/messagerie.js";
import { creerSocle } from "./socle/index.js";

export function creerFeedy(urlBase: string, o: { prestataire?: Prestataire; transport?: Transport; urlEquipe?: string; urlPublic?: string; stockage?: string; reseau?: OptionsReseau } = {}) {
  const socle = creerSocle(urlBase, o);
  const { base, evenements } = socle;
  const flux = new Flux(evenements);
  const carte = new Carte(base, evenements);
  const formules = new Formules(base, evenements, carte); // Menus et formules (A24-F3)
  const plan = new Plan(base, evenements), commandes = new Commandes(base, evenements, carte, formules), addition = new Addition(base, evenements);
  const prestataire = o.prestataire ?? new PrestataireSimule();
  const clients = new Clients(base, evenements, carte, commandes, addition, prestataire, socle.messagerie, formules), service = new Service(base, plan, evenements);
  const salle = { plan, commandes, addition, clients, service, flux };
  const factures = new Factures(base, evenements, socle.messagerie);
  const caisse = new Caisse(base, evenements, commandes, addition); // Caisse (pas certifiée : voir caisse/fiscal.ts)
  const reglages = { materiel: new Materiel(base, evenements), import: new Import(base, evenements) };
  const vente = { enLigne: new EnLigne(base, evenements, carte, commandes, addition, prestataire, socle.messagerie, o.urlPublic ?? process.env.URL_PUBLIC ?? "http://localhost:5174", formules), ecrans: new Ecrans(base, evenements), flux };
  const gestion = creerGestion(base, evenements, socle.messagerie, o.urlEquipe);
  const compta = new Compta(base, evenements, gestion.chiffres); // Comptabilité
  const chaine = creerStocks(base, evenements, carte); // Fiches techniques, Stocks, Achats
  const accueil = creerAccueil(base, evenements, socle.messagerie, plan, o.urlPublic ?? process.env.URL_PUBLIC ?? "http://localhost:5174"); // Clients, Réservations, File d'attente
  const avis = new Avis(base, evenements, socle.messagerie, accueil.clients, o.urlPublic ?? process.env.URL_PUBLIC ?? "http://localhost:5174", o.urlEquipe ?? process.env.URL_EQUIPE ?? "http://localhost:5173"); // Avis
  const fidelisation = creerFidelisation(base, evenements, socle.messagerie, accueil.clients, addition, prestataire, o.urlPublic ?? process.env.URL_PUBLIC ?? "http://localhost:5174"); // Fidélité et cartes cadeaux, Campagnes, Soirées à thème, Événements
  const abonnement = new Abonnement(base, evenements, socle.apps, socle.registre, socle.auth, socle.messagerie); // Abonnement
  // L'analyse de la carte prend ses coûts dans les fiches techniques : seules les fiches complètes comptent, les autres sont classées sur leurs ventes.
  gestion.analyse.brancherCouts(async (tx, e) => {
    const fiches = await chaine.fichesTechniques.calculer(tx, e, true);
    return Object.fromEntries(fiches.flatMap((f) => (f.complet && typeof f.cout === "number" && f.ingredients.some((i) => (i.quantite ?? 0) > 0) ? [[f.platId, f.cout] as const] : [])));
  });
  const quotidien = creerQuotidien(base, evenements, gestion.chiffres, chaine.stocks, chaine.fichesTechniques); // Prévisions, Mise en place, Hygiène, Anti-gaspillage, Dépenses
  const personnel = creerEquipe(socle); // Équipe, Planning, Pointage, Tâches et consignes, Annonces
  const metiers = creerMetiers({ base, evenements, messagerie: socle.messagerie, carte, formules, commandes, addition, prestataire, urlPublic: o.urlPublic ?? process.env.URL_PUBLIC ?? "http://localhost:5174" }); // Livraison, Borne de commande, Hôtels, Site du restaurant
  const reseau = creerReseau({ base, evenements, registre: socle.registre, carte, commandes, chiffres: gestion.chiffres, pointage: personnel.services.pointage, equipe: personnel.services.equipe }, o.reseau); // Paie, Groupe, Connexions, Plateformes de livraison, Marques virtuelles
  @Module({ imports: [ReseauModule.avec(reseau), metiers.module, personnel.module, AccueilModule.avec(accueil), StocksModule.avec(chaine), GestionModule.avec(gestion), SocleModule.avec(socle), CarteModule.avec(carte), FormulesModule.avec(formules), SalleModule.avec(salle), ReglagesModule.avec(reglages), FacturesModule.avec(factures), CaisseModule.avec(caisse), ComptaModule.avec(compta), AvisModule.avec(avis), AbonnementModule.avec(abonnement), VenteModule.avec(vente), QuotidienModule.avec(quotidien), FidelisationModule.avec(fidelisation)] })
  class Feedy {}
  return { ...personnel.services, ...fidelisation, ...quotidien, accueil, ...chaine, ...gestion, socle, carte, formules, ...salle, ...reglages, factures, caisse, compta, avis, abonnement, enLigne: vente.enLigne, ecrans: vente.ecrans, prestataire, metiers: metiers.services, reseau, module: Feedy };
}
export type Feedy = ReturnType<typeof creerFeedy>;
