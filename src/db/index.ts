import "server-only";
import path from "node:path";
import { drizzle as drizzlePostgres, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { seed } from "./seed";
import { runtimeDatabaseUrl, sslFor } from "./url";

export type DB = PostgresJsDatabase<typeof schema>;

/**
 * Two ways to run:
 *  - DATABASE_URL or POSTGRES_URL set (Supabase): a normal pooled Postgres connection.
 *    Migrations and the first seed run at build time (scripts/migrate.ts).
 *  - Neither set ("demo mode"): an in-memory Postgres (PGlite) that is
 *    migrated and seeded on first use. Changes last only as long as the
 *    server instance, which is fine for click-through demos and tests.
 */
const databaseUrl = runtimeDatabaseUrl();
export const isDemoMode = !databaseUrl;

const globalForDb = globalThis as unknown as { __mhDb?: Promise<DB> };

async function createDb(): Promise<DB> {
  if (!isDemoMode) {
    const client = postgres(databaseUrl!, { prepare: false, max: 5, ssl: sslFor(databaseUrl!) });
    return drizzlePostgres(client, { schema });
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const client = new PGlite();
  const db = drizzlePglite(client, { schema });
  await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  await seed(db as unknown as DB);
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
