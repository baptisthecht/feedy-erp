/**
 * Avant chaque fichier de tests : on solde ce que les fichiers précédents ont laissé en attente (événements et messages).
 * Sans cela, la file grossit au fil de la suite et un test qui traite « les 1000 premiers » ne voit plus les siens.
 */
import pg from "pg";
import { beforeAll } from "vitest";
import { URL_ADMIN } from "./preparer.js";

beforeAll(async () => {
  const c = new pg.Client({ connectionString: URL_ADMIN });
  await c.connect();
  await c.query("UPDATE evenements SET traite_le = now() WHERE traite_le IS NULL; UPDATE messages SET etat = 'envoye', envoye_le = now() WHERE etat = 'a-envoyer';");
  await c.end();
});
