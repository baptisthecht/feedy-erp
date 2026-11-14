/** Applique les migrations SQL dans l'ordre. Chaque fichier passe une seule fois, dans une transaction. */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const DOSSIER = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations");

export async function migrer(urlAdmin: string): Promise<string[]> {
  const client = new pg.Client({ connectionString: urlAdmin });
  await client.connect();
  const faites: string[] = [];
  try {
    await client.query("CREATE TABLE IF NOT EXISTS _migrations (nom text PRIMARY KEY, appliquee_le timestamptz NOT NULL DEFAULT now())");
    const deja = new Set((await client.query("SELECT nom FROM _migrations")).rows.map((r) => r.nom as string));
    // 000_roles.sql crée les rôles du serveur : il est joué par Docker à la création, pas ici.
    const fichiers = readdirSync(DOSSIER).filter((f) => f.endsWith(".sql") && !f.startsWith("000_")).sort();
    for (const f of fichiers) {
      if (deja.has(f)) continue;
      await client.query("BEGIN");
      try {
        await client.query(readFileSync(join(DOSSIER, f), "utf8"));
        await client.query("INSERT INTO _migrations (nom) VALUES ($1)", [f]);
        await client.query("COMMIT");
        faites.push(f);
      } catch (e) {
        await client.query("ROLLBACK");
        throw new Error(`La migration ${f} a échoué : ${(e as Error).message}`);
      }
    }
  } finally {
    await client.end();
  }
  return faites;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = process.env.DATABASE_URL_ADMIN;
  if (!url) throw new Error("DATABASE_URL_ADMIN manque dans .env");
  const faites = await migrer(url);
  console.log(faites.length ? `Migrations appliquées : ${faites.join(", ")}` : "La base est à jour.");
}
