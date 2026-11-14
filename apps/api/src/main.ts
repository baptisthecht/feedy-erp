import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { creerFeedy } from "./racine.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL manque. Copiez .env.example en .env à la racine du projet.");
const feedy = creerFeedy(url);
const { socle, module } = feedy;
const app = await NestFactory.create(module);
app.enableShutdownHooks();
// Le distributeur d'événements : la base le réveille dès qu'un événement est écrit.
const arreter = await socle.evenements.demarrer();
process.on("SIGTERM", () => void arreter());
// Les messages (invitations, mots de passe) : envoyés toutes les deux secondes. En développement, ils s'affichent dans la console.
const courrier = setInterval(() => socle.messagerie.envoyer().catch((e) => console.error(e)), 2000);
process.on("SIGTERM", () => clearInterval(courrier));
// Chaque minute : le brief du jour à son heure, les rappels de réservation, les places de la file d'attente dont le délai est passé, les vieilles fiches à rendre anonymes.
const minute = setInterval(() => {
  feedy.brief.tour().catch((e) => console.error(e));
  feedy.accueil.entretien().catch((e) => console.error(e));
  feedy.campagnes.tour().catch((e) => console.error(e));           // campagnes programmées et automatiques
  feedy.reseau.connexions.tour().catch((e) => console.error(e));   // messages automatiques vers les services reliés
}, 60_000);
// Toutes les 20 secondes : ce qu'il reste à dire aux plateformes de livraison, et leurs commandes à relever.
const livraison = setInterval(() => feedy.reseau.plateformes.tour().catch((e) => console.error(e)), 20_000);
process.on("SIGTERM", () => clearInterval(livraison));
// Tous les quarts d'heure : les demandes d'avis des visites terminées, et le suivi des abonnements (fin d'essai, impayé).
const quart = setInterval(() => {
  feedy.avis.tour().catch((e) => console.error(e));
  feedy.miseEnPlace.tour().catch((e) => console.error(e));         // la liste de mise en place du matin
  feedy.abonnement.entretien().catch((e) => console.error(e));
}, 15 * 60_000);
process.on("SIGTERM", () => clearInterval(quart));
process.on("SIGTERM", () => clearInterval(minute));
const port = Number(process.env.PORT ?? 3000);
await app.listen(port);
console.log(`Feedy écoute sur le port ${port}.`);
