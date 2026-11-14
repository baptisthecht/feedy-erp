/** Avant les tests : une base « feedy_test » remise à neuf, avec toutes les migrations. Il faut que PostgreSQL tourne (pnpm db:demarrer). */
import pg from "pg";
import { migrer } from "../src/outils/migrer.js";

export const URL_ADMIN = "postgres://feedy:feedy@localhost:5433/feedy_test";
export const URL_APP = "postgres://feedy_app:feedy_app@localhost:5433/feedy_test";

export default async function () {
  const c = new pg.Client({ connectionString: URL_ADMIN });
  try {
    await c.connect();
  } catch {
    throw new Error("PostgreSQL ne répond pas sur le port 5433. Lancez « pnpm db:demarrer » à la racine du projet, puis relancez les tests.");
  }
  await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO feedy_app;");
  await c.end();
  await migrer(URL_ADMIN);
}
