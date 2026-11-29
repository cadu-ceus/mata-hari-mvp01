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
  });
});
