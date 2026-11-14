import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { creerFeedy } from "./racine.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL manque. Copiez .env.example en .env à la racine du projet.");
const { socle, module } = creerFeedy(url);
const app = await NestFactory.create(module);
app.enableShutdownHooks();
// Le distributeur d'événements : la base le réveille dès qu'un événement est écrit.
const arreter = await socle.evenements.demarrer();
process.on("SIGTERM", () => void arreter());
// Les messages (invitations, mots de passe) : envoyés toutes les deux secondes. En développement, ils s'affichent dans la console.
const courrier = setInterval(() => socle.messagerie.envoyer().catch((e) => console.error(e)), 2000);
process.on("SIGTERM", () => clearInterval(courrier));
const port = Number(process.env.PORT ?? 3000);
await app.listen(port);
console.log(`Feedy écoute sur le port ${port}.`);
