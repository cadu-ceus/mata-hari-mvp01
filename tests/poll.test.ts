import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { decideRequest } from "@/lib/approval-effects";
import { getQuestions, getResponses, getWaves, recomputeWeights } from "@/lib/poll";
import { compareWaves, crosstab, effectiveN, marginOfError, rakeWeights, runQc, topline, type Question } from "@/lib/poll-logic";
import { parseSmDate, parseSurveyMonkey, sampleExport } from "@/lib/surveymonkey";
import { DEMO_QUESTIONS } from "@/db/seed-poll";

const Q: Question[] = DEMO_QUESTIONS.map((q) => ({ ...q, condition: q.condition ?? null }));
const answers = (extra: Record<string, string> = {}) => ({ Q1: "F", Q2: "A2", Q3: "CAL", Q4: "JOBS", Q5: "CA", Q6: "VS", Q7: "LOT", Q8: "SAT", ...extra });
const row = (id: string, extra: Partial<Parameters<typeof runQc>[0][number]> = {}) => ({
  id,
  responseRef: id,
  enumeratorId: "e1",
  complete: true,
  durationSeconds: 600,
  answers: answers(),
  eligibility: "verified",
  collectedAt: new Date(`2026-11-20T0${id.length % 9}:00:00Z`),
  ...extra,
});
const opts = { minDurationSeconds: 240, requireEligibility: true };

describe("poll quality control", () => {
  it("accepts a clean interview", () => {
    expect(runQc([row("1")], Q, opts).get("1")).toEqual([]);
  });

  it("flags incomplete, inconsistent, too fast, ineligible and duplicate submissions", () => {
    const rows = [
      row("a", { answers: answers({ Q8: "" }) }),
      row("b", { answers: answers({ Q5: "UND", Q6: "VS", Q4: "PRICES" }) }),
      row("c", { durationSeconds: 120, answers: answers({ Q4: "HEALTH" }) }),
      row("d", { eligibility: "manual_review", answers: answers({ Q4: "EDUC" }) }),
      row("e", { answers: answers({ Q4: "PEACE" }) }),
      row("e", { id: "e2", answers: answers({ Q4: "TRAFFIC" }) }),
      row("f", { answers: answers({ Q7: "NONE" }), collectedAt: new Date("2026-11-20T03:00:00Z") }),
      row("g", { answers: answers({ Q7: "NONE" }), collectedAt: new Date("2026-11-20T03:20:00Z") }),
    ];
    const f = runQc(rows, Q, opts);
    expect(f.get("a")).toContain("incomplete");
    expect(f.get("b")).toEqual(["inconsistent"]);
    expect(f.get("c")).toEqual(["too_fast"]);
    expect(f.get("d")).toEqual(["ineligible"]);
    expect(f.get("e")).toEqual([]);
    expect(f.get("e2")).toEqual(["duplicate"]);
    expect(f.get("g")).toEqual(["duplicate"]);
  });

  it("does not treat identical answers hours apart as a duplicate", () => {
    const f = runQc([row("x", { collectedAt: new Date("2026-11-20T01:00:00Z") }), row("y", { collectedAt: new Date("2026-11-20T06:00:00Z") })], Q, opts);
    expect(f.get("y")).toEqual([]);
  });
});

describe("poll statistics", () => {
  const rows = Array.from({ length: 400 }, (_, i) => ({ answers: answers({ Q1: i < 300 ? "F" : "M", Q5: i % 4 === 0 ? "CB" : "CA" }), weight: 1 }));

  it("rakes to the targets and keeps the mean weight at 1", () => {
    const w = rakeWeights(rows, [{ question: "Q1", targets: { M: 0.5, F: 0.5 } }]);
    const male = w.filter((_, i) => rows[i].answers.Q1 === "M").reduce((s, v) => s + v, 0);
    expect(male / w.reduce((s, v) => s + v, 0)).toBeCloseTo(0.5, 2);
    expect(w.reduce((s, v) => s + v, 0) / w.length).toBeCloseTo(1, 3);
    expect(Math.max(...w)).toBeLessThanOrEqual(3 / (w.reduce((s, v) => s + v, 0) / w.length) + 1e-9);
  });

  it("computes a Kish effective base and a 95% margin of error", () => {
    expect(effectiveN([1, 1, 1, 1])).toBe(4);
    expect(effectiveN([2, 0.5, 2, 0.5])).toBeLessThan(4);
    expect(marginOfError(0.5, 1000)).toBeCloseTo(0.031, 3);
  });

  it("reports toplines only among those asked", () => {
    const t = topline(
      [
        { answers: answers({ Q5: "UND", Q6: "NA" }), weight: 1 },
        { answers: answers({ Q6: "VS" }), weight: 1 },
      ],
      Q.find((q) => q.code === "Q6")!,
    );
    expect(t.base).toBe(1);
    expect(t.rows.find((r) => r.code === "VS")!.weightedPct).toBe(1);
  });

  it("suppresses cross-tab columns with small bases", () => {
    const xt = crosstab(rows, Q.find((q) => q.code === "Q5")!, Q.find((q) => q.code === "Q1")!);
    const male = xt.columns.find((c) => c.code === "M")!;
    expect(male.suppressed).toBe(false);
    const small = crosstab(rows.slice(0, 310), Q.find((q) => q.code === "Q5")!, Q.find((q) => q.code === "Q1")!);
    expect(small.columns.find((c) => c.code === "M")!.suppressed).toBe(true);
    expect(small.columns.find((c) => c.code === "M")!.cells.every((c) => c === null)).toBe(true);
  });

  it("marks a large change between waves as significant and a small one not", () => {
    const wave = (pA: number) => Array.from({ length: 800 }, (_, i) => ({ answers: answers({ Q5: i < pA * 800 ? "CA" : "CB" }), weight: 1 }));
    const q = Q.find((x) => x.code === "Q5")!;
    expect(compareWaves(wave(0.3), wave(0.4), q).find((c) => c.code === "CA")!.significant).toBe(true);
    expect(compareWaves(wave(0.3), wave(0.31), q).find((c) => c.code === "CA")!.significant).toBe(false);
  });
});

describe("SurveyMonkey export parsing", () => {
  it("reads SurveyMonkey dates as Philippine time", () => {
    expect(parseSmDate("11/24/2026 09:14:03 AM")!.toISOString()).toBe("2026-11-24T01:14:03.000Z");
    expect(parseSmDate("11/24/2026 12:05:00 PM")!.toISOString()).toBe("2026-11-24T04:05:00.000Z");
    expect(parseSmDate("11/24/2026 12:05:00 AM")!.toISOString()).toBe("2026-11-23T16:05:00.000Z");
  });

  it("maps a two-header-row export, drops identity columns and keeps skip logic", () => {
    const table = sampleExport(Q, { enumerators: ["ENM-A-01"], barangays: ["Real"], count: 40, startRef: 100, day: new Date("2026-11-24T00:00:00Z") });
    const out = parseSurveyMonkey(table, Q);
    expect(out.rows).toHaveLength(40);
    expect(out.missingQuestions).toEqual([]);
    expect(out.droppedIdentityColumns).toEqual(expect.arrayContaining(["IP Address", "Email Address", "First Name", "Last Name"]));
    const r = out.rows[0];
    expect(JSON.stringify(r)).not.toMatch(/203\.0\.113/);
    expect(r.enumeratorCode).toBe("ENM-A-01");
    expect(r.durationSeconds).toBeGreaterThan(0);
    for (const x of out.rows) {
      const asked = ["CA", "CB", "CC"].includes(x.answers.Q5);
      expect(asked ? x.answers.Q6 !== "NA" : x.answers.Q6 === "NA").toBe(true);
    }
  });

  it("rejects a file without the Respondent ID column", () => {
    expect(() => parseSurveyMonkey([["Q1. Sex"], ["Response"], ["Male"]], Q)).toThrow(/Respondent ID/);
  });
});

describe("poll workflow on seeded data", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let scope: { principalId: string; electionId: string };
  const user = async (h: string) => (await db.select().from(schema.users).where(eq(schema.users.email, `${h}@demo.minokawa.test`)))[0];

  beforeAll(async () => {
    db = await getDb();
    const [p] = await db.select().from(schema.principals).where(eq(schema.principals.code, "PRN-A"));
    const [e] = await db.select().from(schema.elections).where(and(eq(schema.elections.principalId, p.id), eq(schema.elections.status, "active")));
    scope = { principalId: p.id, electionId: e.id };
  });

  it("scopes surveys to their principal", async () => {
    const [b] = await db.select().from(schema.principals).where(eq(schema.principals.code, "PRN-B"));
    const [eb] = await db.select().from(schema.elections).where(eq(schema.elections.principalId, b.id));
    expect(await getWaves({ principalId: b.id, electionId: eb.id })).toEqual([]);
    const a = await getWaves(scope);
    expect(await getResponses({ principalId: b.id, electionId: eb.id }, a[0].id)).toEqual([]);
  });

  it("keeps the respondent table free of direct identifiers", () => {
    const cols = Object.keys(schema.surveyResponses);
    for (const c of ["name", "fullName", "email", "mobile", "ipAddress", "nameKey"]) expect(cols).not.toContain(c);
    expect(Object.keys(schema.pollEligibilityChecks)).not.toContain("fullName");
  });

  it("weights the accepted responses of Wave 1 to the sex and age targets", async () => {
    const waves = await getWaves(scope);
    const w1 = waves.find((w) => w.name === "Wave 1")!;
    await recomputeWeights(db, scope, w1.id);
    const rows = (await getResponses(scope, w1.id)).filter((r) => r.qcStatus === "accepted");
    const total = rows.reduce((s, r) => s + r.weight, 0);
    const male = rows.filter((r) => r.answers.Q1 === "M").reduce((s, r) => s + r.weight, 0);
    expect(male / total).toBeCloseTo(0.495, 2);
    const t = topline(rows, (await getQuestions(scope, w1.surveyId)).find((q) => q.code === "Q5")!);
    expect(t.rows.reduce((s, r) => s + r.weightedPct, 0)).toBeCloseTo(1, 5);
  });

  it("refuses an exclusion decision from a role without approval rights", async () => {
    const [req] = await db
      .select()
      .from(schema.approvalRequests)
      .where(and(eq(schema.approvalRequests.principalId, scope.principalId), eq(schema.approvalRequests.entityType, "survey_exclusions"), eq(schema.approvalRequests.status, "pending")));
    await expect(decideRequest(db, await user("enumerator"), req, "approved", null)).rejects.toThrow(/cannot decide/);
  });

  it("excludes the flagged responses when the exclusion request is approved", async () => {
    const [req] = await db
      .select()
      .from(schema.approvalRequests)
      .where(and(eq(schema.approvalRequests.principalId, scope.principalId), eq(schema.approvalRequests.entityType, "survey_exclusions"), eq(schema.approvalRequests.status, "pending")));
    const effect = await decideRequest(db, await user("research"), req, "approved", null);
    expect(effect).toMatch(/^25 responses excluded/);
    const rows = await getResponses(scope, req.entityId!);
    expect(rows.filter((r) => r.qcStatus === "flagged")).toHaveLength(0);
    expect(rows.filter((r) => r.qcStatus === "excluded").every((r) => r.exclusionReason?.startsWith("Excluded at review"))).toBe(true);
    expect(rows.filter((r) => r.qcStatus === "excluded").every((r) => r.weight === 1)).toBe(true);
  });

  it("validates a wave only through an approved request", async () => {
    const w1 = (await getWaves(scope)).find((w) => w.name === "Wave 1")!;
    await db.update(schema.surveyWaves).set({ status: "closed" }).where(eq(schema.surveyWaves.id, w1.id));
    const [req] = await db
      .insert(schema.approvalRequests)
      .values({ ...scope, module: "poll", entityType: "survey_wave", entityId: w1.id, title: "Validate Wave 1" })
      .returning();
    expect(await decideRequest(db, await user("research"), req, "approved", null)).toMatch(/validated/);
    const after = (await getWaves(scope)).find((w) => w.id === w1.id)!;
    expect(after.status).toBe("validated");
    expect(after.validatedBy).toBeTruthy();
  });
});
