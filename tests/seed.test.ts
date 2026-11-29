import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { seed } from "@/db/seed";
import type { DB } from "@/db";

describe("seed", () => {
  it("seeds every stage once and is safe to run again", async () => {
    const db = drizzle(new PGlite(), { schema }) as unknown as DB;
    await migrate(db as never, { migrationsFolder: "./drizzle" });
    expect(await seed(db)).toEqual({ seeded: true });
    expect(await seed(db)).toEqual({ seeded: false });
    const { rows } = (await db.execute(
      sql`select p.code, count(*)::int as n from personnel pe join principals p on p.id = pe.principal_id group by 1 order by 1`,
    )) as unknown as { rows: { code: string; n: number }[] };
    expect(rows.find((r) => r.code === "PRN-A")!.n).toBeGreaterThan(150);
    expect(rows.find((r) => r.code === "PRN-B")!.n).toBeGreaterThan(20);

    const q = async (query: ReturnType<typeof sql>) => ((await db.execute(query)) as unknown as { rows: Record<string, unknown>[] }).rows;
    const watchers = await q(sql`select p.code, count(*)::int as n from watchers w join principals p on p.id = w.principal_id group by 1 order by 1`);
    const appts = await q(sql`select status, count(*)::int as n from watcher_appointments group by 1 order by 1`);
    const versions = await q(sql`select label, status, is_current, cluster_count from precinct_versions order by created_at`);
    expect(watchers.find((r) => r.code === "PRN-A")!.n).toBeGreaterThan(80);
    expect(appts.find((r) => r.status === "confirmed")!.n).toBeGreaterThan(50);
    expect(versions.filter((v) => v.is_current)).toHaveLength(2);
    expect(versions.some((v) => v.status === "pending")).toBe(true);
    const [{ n: docs }] = await q(sql`select count(*)::int as n from document_files`);
    expect(docs).toBeGreaterThan(50);
  });
});
