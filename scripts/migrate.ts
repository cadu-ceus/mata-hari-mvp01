/**
 * Runs at build time (see package.json "build").
 * With DATABASE_URL set: applies pending migrations and seeds fictional data
 * if the database is empty. Without it: does nothing (demo mode migrates an
 * in-memory database at runtime instead).
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { seed } from "../src/db/seed";
import { migrationDatabaseUrl, sslFor } from "../src/db/url";

async function main() {
  const url = migrationDatabaseUrl();
  if (!url) {
    console.log("[migrate] No database configured: demo mode, skipping.");
    return;
  }
  const client = postgres(url, { prepare: false, max: 1, ssl: sslFor(url), onnotice: () => {} });
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  const result = await seed(db);
  console.log(`[migrate] Migrations applied. Seeded: ${result.seeded}`);
  await client.end();
}

main().catch((err) => {
  console.error("[migrate] failed", err);
  process.exit(1);
});
