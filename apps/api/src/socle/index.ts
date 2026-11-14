/** Assemble le socle. C'est le seul endroit où ses services sont créés. */
import { MANIFESTES } from "../apps/manifestes.js";
import { Apps } from "./apps.js";
import { Auth } from "./auth.js";
import { Base } from "./base/base.js";
import { Comptes } from "./comptes.js";
import { Droits } from "./droits.js";
import { Evenements } from "./evenements.js";
import { Registre } from "./registre.js";

export function creerSocle(urlBase: string) {
  const base = new Base(urlBase);
  const registre = new Registre(MANIFESTES);
  const evenements = new Evenements(base, registre);
  return { base, registre, evenements, comptes: new Comptes(base, registre, evenements), auth: new Auth(base, registre), droits: new Droits(base, registre, evenements), apps: new Apps(base, registre, evenements) };
}
export type Socle = ReturnType<typeof creerSocle>;
