/** Assemble Feedy : le socle, puis chaque app. Ajouter une app, c'est ajouter une ligne ici et son manifeste. */
import { Module } from "@nestjs/common";
import { Carte } from "./apps/carte/carte.js";
import { CarteModule } from "./apps/carte/carte.http.js";
import { SocleModule } from "./http/socle.module.js";
import { creerSocle } from "./socle/index.js";

export function creerFeedy(urlBase: string) {
  const socle = creerSocle(urlBase);
  const carte = new Carte(socle.base, socle.evenements);
  @Module({ imports: [SocleModule.avec(socle), CarteModule.avec(carte)] })
  class Feedy {}
  return { socle, carte, module: Feedy };
}
export type Feedy = ReturnType<typeof creerFeedy>;
