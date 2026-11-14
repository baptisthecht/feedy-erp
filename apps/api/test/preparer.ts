/**
 * Avant les tests : une base de test remise à neuf, avec toutes les migrations. Il faut que PostgreSQL tourne (pnpm db:demarrer).
 * Par défaut la base s'appelle « feedy_test ». Pour lancer plusieurs séries de tests en même temps sans qu'elles se marchent dessus,
 * donnez à chacune sa base : FEEDY_TEST_DB=feedy_test_stocks pnpm vitest run test/stocks.test.ts
 */
import pg from "pg";
import { migrer } from "../src/outils/migrer.js";

const BASE = (process.env.FEEDY_TEST_DB ?? "feedy_test").replace(/[^a-z0-9_]/g, "");
export const URL_ADMIN = `postgres://feedy:feedy@localhost:5433/${BASE}`;
export const URL_APP = `postgres://feedy_app:feedy_app@localhost:5433/${BASE}`;

export default async function () {
  const racine = new pg.Client({ connectionString: "postgres://feedy:feedy@localhost:5433/feedy" });
  try {
    await racine.connect();
  } catch {
    throw new Error("PostgreSQL ne répond pas sur le port 5433. Lancez « pnpm db:demarrer » à la racine du projet, puis relancez les tests.");
  }
  const existe = await racine.query("SELECT 1 FROM pg_database WHERE datname = $1", [BASE]);
  if (!existe.rowCount) await racine.query(`CREATE DATABASE ${BASE} OWNER feedy`);
  await racine.end();
  const c = new pg.Client({ connectionString: URL_ADMIN });
  await c.connect();
  await c.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO feedy_app;");
  await c.end();
  await migrer(URL_ADMIN);
}
