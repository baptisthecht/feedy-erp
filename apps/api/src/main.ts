import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { SocleModule } from "./http/socle.module.js";
import { creerSocle } from "./socle/index.js";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL manque. Copiez .env.example en .env à la racine du projet.");
const socle = creerSocle(url);
const app = await NestFactory.create(SocleModule.avec(socle));
app.enableShutdownHooks();
// Le distributeur d'événements : il regarde toutes les 200 ms s'il y a du travail. À remplacer par une écoute de la base quand il faudra tenir la demi-seconde partout.
const minuteur = setInterval(() => socle.evenements.traiter().catch((e) => console.error(e)), 200);
process.on("SIGTERM", () => clearInterval(minuteur));
const port = Number(process.env.PORT ?? 3000);
await app.listen(port);
console.log(`Feedy écoute sur le port ${port}.`);
