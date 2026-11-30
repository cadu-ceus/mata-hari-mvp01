import "server-only";
import path from "node:path";
import { drizzle as drizzleNodePg, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";
import { seed } from "./seed";
import { runtimeDatabaseUrl, sslFor } from "./url";

export type DB = NodePgDatabase<typeof schema>;

/**
 * Two ways to run:
 *  - DATABASE_URL or POSTGRES_URL set (Supabase): a normal pooled Postgres connection.
 *    Migrations and the first seed run at build time (scripts/migrate.ts).
 *    The runtime uses node-postgres ("pg") rather than postgres.js: with prepared
 *    statements off (required by Supabase's transaction pooler), postgres.js spends
 *    an extra network round trip describing every query that has parameters, which
 *    doubles database time when the database is far away. node-postgres sends a
 *    parameterised query in one round trip.
 *  - Neither set ("demo mode"): an in-memory Postgres (PGlite) that is
 *    migrated and seeded on first use. Changes last only as long as the
 *    server instance, which is fine for click-through demos and tests.
 */
const databaseUrl = runtimeDatabaseUrl();
export const isDemoMode = !databaseUrl;

const globalForDb = globalThis as unknown as { __mhDb?: Promise<DB> };

async function createDb(): Promise<DB> {
  if (!isDemoMode) {
    const ssl = sslFor(databaseUrl!) ? { rejectUnauthorized: false } : false;
    // Strip sslmode from the URL: pg would otherwise turn it into strict certificate checks.
    const url = new URL(databaseUrl!);
    url.searchParams.delete("sslmode");
    const pool = new Pool({ connectionString: url.toString(), ssl, max: 10, idleTimeoutMillis: 30_000 });
    return drizzleNodePg(pool, { schema });
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = new PGlite();
  const db = drizzlePglite(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  await seed(db);
  return db as unknown as DB;
}

export function getDb(): Promise<DB> {
  if (!globalForDb.__mhDb) {
    globalForDb.__mhDb = createDb().catch((err) => {
      globalForDb.__mhDb = undefined;
      throw err;
    });
  }
  return globalForDb.__mhDb;
}

export { schema };
