import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { AccessDenied, assertPrincipalAccess, listAccessiblePrincipals } from "@/lib/access";

// No DATABASE_URL in tests: runs against the in-memory, seeded demo database.
let db: Awaited<ReturnType<typeof getDb>>;
const user = async (handle: string) =>
  (await db.select().from(schema.users).where(eq(schema.users.email, `${handle}@demo.minokawa.test`)))[0];
const principal = async (code: string) =>
  (await db.select().from(schema.principals).where(eq(schema.principals.code, code)))[0];

beforeAll(async () => {
  db = await getDb();
});

describe("principal isolation", () => {
  it("lets a principal see only their own environment", async () => {
    const carmela = await user("principal.b");
    const list = await listAccessiblePrincipals(carmela);
    expect(list.map((p) => p.code)).toEqual(["PRN-B"]);
    await expect(assertPrincipalAccess(carmela, (await principal("PRN-A")).id)).rejects.toBeInstanceOf(AccessDenied);
    await expect(assertPrincipalAccess(carmela, (await principal("PRN-B")).id)).resolves.toBeUndefined();
  });

  it("only returns elections that belong to the listed principals", async () => {
    const ramon = await user("principal.a");
    const list = await listAccessiblePrincipals(ramon);
    expect(list.map((p) => p.code)).toEqual(["PRN-A"]);
    for (const p of list) for (const e of p.elections) expect(e.principalId).toBe(p.id);
  });

  it("gives system administrators and the DPO every environment", async () => {
    for (const h of ["admin", "dpo"]) {
      const list = await listAccessiblePrincipals(await user(h));
      expect(list.map((p) => p.code)).toEqual(["PRN-A", "PRN-B", "PRN-C"]);
    }
  });

  it("refuses Principal C to staff who were only granted A and B", async () => {
    const liza = await user("machinery");
    await expect(assertPrincipalAccess(liza, (await principal("PRN-C")).id)).rejects.toBeInstanceOf(AccessDenied);
  });
});
