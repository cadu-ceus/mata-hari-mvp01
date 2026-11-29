import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { descendants, getRosterSkeleton, visiblePersonnelIds } from "@/lib/machinery";
import { OutOfScope, requestVerification } from "@/lib/verifier";
import { nameKey, normaliseMobile } from "@/lib/names";
import { toCsv } from "@/lib/csv";

let db: Awaited<ReturnType<typeof getDb>>;
let scope: { principalId: string; electionId: string };
const user = async (h: string) => (await db.select().from(schema.users).where(eq(schema.users.email, `${h}@demo.minokawa.test`)))[0];

beforeAll(async () => {
  db = await getDb();
  const [p] = await db.select().from(schema.principals).where(eq(schema.principals.code, "PRN-A"));
  const [e] = await db.select().from(schema.elections).where(and(eq(schema.elections.principalId, p.id), eq(schema.elections.status, "active")));
  scope = { principalId: p.id, electionId: e.id };
});

describe("helpers", () => {
  it("normalises names and PH mobiles", () => {
    expect(nameKey("  José  DELA Cruz Jr. ")).toBe("jose dela cruz");
    expect(normaliseMobile("0917 123 4567")).toBe("+639171234567");
    expect(normaliseMobile("+63 917 123 4567")).toBe("+639171234567");
    expect(normaliseMobile("12345")).toBeUndefined();
    expect(normaliseMobile("")).toBeNull();
  });

  it("neutralises formulas in CSV exports but keeps phone numbers", () => {
    const csv = toCsv([["=HYPERLINK(1)", "+639171234567", 'a "q"']]);
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain(",+639171234567,");
    expect(csv).toContain('"a ""q"""');
  });
});

describe("machinery leader scope", () => {
  it("limits a Machinery Leader to their own branch", async () => {
    const leader = await user("leader");
    const visible = await visiblePersonnelIds(leader, scope);
    const skeleton = await getRosterSkeleton(scope);
    expect(visible).not.toBeNull();
    expect(visible!.size).toBeGreaterThan(1);
    expect(visible!.size).toBeLessThan(skeleton.length);
    const own = skeleton.find((p) => p.userId === leader.id)!;
    expect(visible).toEqual(descendants(skeleton, own.id));
  });

  it("does not restrict administrators", async () => {
    expect(await visiblePersonnelIds(await user("machinery"), scope)).toBeNull();
  });
});

describe("the verifier", () => {
  const base = () => ({
    ...scope,
    module: "machinery" as const,
    purpose: "Personnel registration check",
    subjectType: "personnel" as const,
    subjectId: crypto.randomUUID(),
    subjectLabel: "test subject",
  });

  it("rejects purposes outside the permitted scope", async () => {
    const u = await user("machinery");
    await expect(
      requestVerification(db, { ...base(), purpose: "Find supporters", nameKey: "x", barangayId: null, requestedBy: u.id }),
    ).rejects.toBeInstanceOf(OutOfScope);
  });

  it("verifies a single match in the same barangay and routes everything else to review", async () => {
    const u = await user("machinery");
    const all = await db.select().from(schema.voterReferenceRecords);
    const unique = all.find((r) => all.filter((x) => x.nameKey === r.nameKey).length === 1 && r.barangayId)!;
    expect(await requestVerification(db, { ...base(), nameKey: unique.nameKey, barangayId: unique.barangayId, requestedBy: u.id })).toBe("verified");

    const otherBarangay = all.find((r) => r.barangayId && r.barangayId !== unique.barangayId)!.barangayId;
    expect(await requestVerification(db, { ...base(), nameKey: unique.nameKey, barangayId: otherBarangay, requestedBy: u.id })).toBe("manual_review");
    expect(await requestVerification(db, { ...base(), nameKey: "nobody by this name", barangayId: unique.barangayId, requestedBy: u.id })).toBe(
      "manual_review",
    );

    const reqs = await db.select().from(schema.verificationRequests).where(eq(schema.verificationRequests.subjectLabel, "test subject"));
    expect(reqs.map((r) => r.automatedResult).sort()).toEqual(["geographic_discrepancy", "not_found", "verified"]);
  });
});
