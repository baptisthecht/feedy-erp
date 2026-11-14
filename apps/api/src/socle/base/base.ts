/** L'accès à la base. Tout ce qui touche aux données d'un restaurant passe par pourCompte(). */
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema.js";

export type Tx = Parameters<Parameters<NodePgDatabase<typeof schema>["transaction"]>[0]>[0];

export class Base {
  readonly pool: pg.Pool;
  private readonly db: NodePgDatabase<typeof schema>;

  constructor(url: string) {
    this.pool = new pg.Pool({ connectionString: url, max: 10 });
    this.db = drizzle(this.pool, { schema });
  }

  /**
   * Ouvre une transaction dans un compte. La base ne laisse voir et écrire que les lignes de ce compte (RLS) :
   * un oubli de filtre dans le code ne peut pas montrer les données d'un autre restaurant.
   */
  pourCompte<T>(compteId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.compte_id', ${compteId}, true)`);
      return fn(tx);
    });
  }

  /** Pour ce qui n'appartient à aucun compte : les personnes, les sessions. Les tables d'un compte y sont vides. */
  horsCompte<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.db.transaction(fn);
  }

  fermer(): Promise<void> {
    return this.pool.end();
  }
}
