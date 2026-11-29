/**
 * Resolve the Postgres connection string.
 * Works with a manually set DATABASE_URL or with the variables the
 * Vercel <-> Supabase integration creates (POSTGRES_URL, POSTGRES_URL_NON_POOLING).
 */
export function runtimeDatabaseUrl() {
  return clean(process.env.DATABASE_URL ?? process.env.POSTGRES_URL);
}

export function migrationDatabaseUrl() {
  return clean(process.env.DATABASE_URL_MIGRATIONS ?? process.env.POSTGRES_URL_NON_POOLING ?? runtimeDatabaseUrl());
}

/** Drop provider-specific query params (e.g. "supa=...") that Postgres would reject as settings. */
function clean(url: string | undefined) {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    for (const key of Array.from(u.searchParams.keys())) {
      if (key !== "sslmode") u.searchParams.delete(key);
    }
    return u.toString();
  } catch {
    return url;
  }
}

export function sslFor(url: string) {
  return /localhost|127\.0\.0\.1/.test(url) ? false : ("require" as const);
}
