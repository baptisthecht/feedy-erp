/** Assemble le socle. C'est le seul endroit où ses services sont créés. */
import { MANIFESTES } from "../apps/manifestes.js";
import { Apps } from "./apps.js";
import { Auth } from "./auth.js";
import { Base } from "./base/base.js";
import { Comptes } from "./comptes.js";
import { Droits } from "./droits.js";
import { Evenements } from "./evenements.js";
import { Fichiers } from "./fichiers.js";
import { Messagerie, type Transport, TransportConsole } from "./messagerie.js";
import { Registre } from "./registre.js";

export function creerSocle(urlBase: string, o: { transport?: Transport; urlEquipe?: string; stockage?: string } = {}) {
  const base = new Base(urlBase);
  const registre = new Registre(MANIFESTES);
  const evenements = new Evenements(base, registre);
  const messagerie = new Messagerie(base, o.transport ?? new TransportConsole());
  const auth = new Auth(base, registre, messagerie, o.urlEquipe ?? "http://localhost:5173");
  const fichiers = new Fichiers(base, o.stockage ?? process.env.STOCKAGE ?? new URL("../../stockage", import.meta.url).pathname);
  return { base, registre, evenements, messagerie, auth, fichiers, comptes: new Comptes(base, registre, evenements), droits: new Droits(base, registre, evenements, auth, messagerie), apps: new Apps(base, registre, evenements) };
}
export type Socle = ReturnType<typeof creerSocle>;
