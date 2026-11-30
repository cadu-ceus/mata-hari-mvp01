import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { rng } from "./seed-machinery";
import { rakeWeights, runQc, type Question } from "../lib/poll-logic";

/** Any Postgres driver: postgres.js at build time, node-postgres at runtime, PGlite in demo mode. */
type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Fictional polling data for Principal A: one research project with a
 * validated Baseline wave and a closed Wave 1 awaiting validation. Candidates
 * are placeholders ("Candidate A/B/C"); every figure is synthetic.
 */

export const DEMO_QUESTIONS: (Omit<Question, "condition"> & { condition?: Question["condition"] })[] = [
  { code: "Q1", text: "Sex", isDemographic: true, required: true, options: [{ code: "M", label: "Male" }, { code: "F", label: "Female" }] },
  {
    code: "Q2",
    text: "Age group",
    isDemographic: true,
    required: true,
    options: [
      { code: "A1", label: "18–29" },
      { code: "A2", label: "30–44" },
      { code: "A3", label: "45–59" },
      { code: "A4", label: "60 and over" },
    ],
  },
  {
    code: "Q3",
    text: "City or municipality of residence",
    isDemographic: true,
    required: true,
    options: [
      { code: "CAL", label: "Calamba" },
      { code: "STR", label: "Santa Rosa" },
      { code: "BIN", label: "Biñan" },
    ],
  },
  {
    code: "Q4",
    text: "Which issue matters most to you in choosing a governor?",
    isDemographic: false,
    required: true,
    options: [
      { code: "PRICES", label: "Prices of goods" },
      { code: "JOBS", label: "Jobs and wages" },
      { code: "HEALTH", label: "Health care" },
      { code: "PEACE", label: "Peace and order" },
      { code: "TRAFFIC", label: "Traffic and transport" },
      { code: "EDUC", label: "Education" },
    ],
  },
  {
    code: "Q5",
    text: "If the election for governor were held today, whom would you vote for?",
    isDemographic: false,
    required: true,
    options: [
      { code: "CA", label: "Candidate A" },
      { code: "CB", label: "Candidate B" },
      { code: "CC", label: "Candidate C" },
      { code: "UND", label: "Undecided" },
      { code: "REF", label: "Refused to answer" },
    ],
  },
  {
    code: "Q6",
    text: "How sure are you of that choice?",
    isDemographic: false,
    required: true,
    condition: { question: "Q5", in: ["CA", "CB", "CC"] },
    options: [
      { code: "VS", label: "Very sure" },
      { code: "SS", label: "Somewhat sure" },
      { code: "MC", label: "May still change" },
    ],
  },
  {
    code: "Q7",
    text: "How much have you heard about the provincial programs of Candidate A?",
    isDemographic: false,
    required: true,
    options: [
      { code: "LOT", label: "A lot" },
      { code: "LITTLE", label: "A little" },
      { code: "NONE", label: "Nothing at all" },
    ],
  },
  {
    code: "Q8",
    text: "How satisfied are you with the current provincial government?",
    isDemographic: false,
    required: true,
    options: [
      { code: "VSAT", label: "Very satisfied" },
      { code: "SAT", label: "Somewhat satisfied" },
      { code: "NEU", label: "Neither" },
      { code: "DIS", label: "Somewhat dissatisfied" },
      { code: "VDIS", label: "Very dissatisfied" },
    ],
  },
];

export const DEMO_WEIGHTING: schema.WeightingTarget[] = [
  { question: "Q1", targets: { M: 0.495, F: 0.505 } },
  { question: "Q2", targets: { A1: 0.28, A2: 0.32, A3: 0.24, A4: 0.16 } },
];

type Dist = Record<string, number>;
const WAVES: {
  name: string;
  status: schema.WaveStatus;
  target: number;
  start: number; // days ago
  perDay: number[];
  vote: Dist;
  issue: Dist;
  sat: Dist;
  aware: Dist;
}[] = [
  {
    name: "Baseline",
    status: "validated",
    target: 600,
    start: 70,
    perDay: [110, 140, 150, 130, 87],
    vote: { CA: 0.31, CB: 0.34, CC: 0.12, UND: 0.19, REF: 0.04 },
    issue: { PRICES: 0.34, JOBS: 0.24, HEALTH: 0.14, PEACE: 0.1, TRAFFIC: 0.11, EDUC: 0.07 },
    sat: { VSAT: 0.1, SAT: 0.32, NEU: 0.25, DIS: 0.21, VDIS: 0.12 },
    aware: { LOT: 0.18, LITTLE: 0.41, NONE: 0.41 },
  },
  {
    name: "Wave 1",
    status: "fieldwork",
    target: 1000,
    start: 4,
    perDay: [120, 160, 180, 230, 156],
    vote: { CA: 0.38, CB: 0.32, CC: 0.1, UND: 0.16, REF: 0.04 },
    issue: { PRICES: 0.38, JOBS: 0.22, HEALTH: 0.13, PEACE: 0.1, TRAFFIC: 0.11, EDUC: 0.06 },
    sat: { VSAT: 0.09, SAT: 0.3, NEU: 0.24, DIS: 0.23, VDIS: 0.14 },
    aware: { LOT: 0.27, LITTLE: 0.44, NONE: 0.29 },
  },
];

export async function seedPoll(db: DB) {
  const existing = await db.select({ id: schema.surveys.id }).from(schema.surveys).limit(1);
  if (existing.length > 0) return false;
  const [principal] = await db.select().from(schema.principals).where(eq(schema.principals.code, "PRN-A"));
  if (!principal) return false;
  const [election] = await db
    .select()
    .from(schema.elections)
    .where(and(eq(schema.elections.principalId, principal.id), eq(schema.elections.status, "active")));
  if (!election) return false;
  const users = await db.select().from(schema.users);
  const userByHandle = (h: string) => users.find((u) => u.email.startsWith(`${h}@`));
  const research = userByHandle("research")?.id;
  const geo = await db.select().from(schema.geographicUnits);
  const scope = { principalId: principal.id, electionId: election.id };
  const rand = rng(31);
  const now = Date.now();
  const day = 86_400_000;
  const pickW = (d: Dist) => {
    let x = rand();
    for (const [k, v] of Object.entries(d)) {
      x -= v;
      if (x <= 0) return k;
    }
    return Object.keys(d).at(-1)!;
  };

  const [survey] = await db
    .insert(schema.surveys)
    .values({
      ...scope,
      code: "SRV-A-001",
      surveymonkeyId: "SM-DEMO-48211937",
      title: "Laguna Provincial Voter Preference Survey",
      methodology:
        "Face-to-face interviews with tablet entry in SurveyMonkey. Multi-stage sample: barangays drawn with probability proportional to size, households by random walk, one adult per household by birthday rule. Weighted by sex and age to population targets.",
      population: "Registered voters aged 18 and over in Calamba, Santa Rosa and Biñan (fictional design for the prototype)",
      mode: "Face-to-face (tablet)",
      requireEligibility: true,
      createdBy: research,
      createdAt: new Date(now - 80 * day),
    })
    .returning();

  await db.insert(schema.surveyQuestions).values(
    DEMO_QUESTIONS.map((q, i) => ({
      surveyId: survey.id,
      principalId: principal.id,
      code: q.code,
      text: q.text,
      options: q.options,
      isDemographic: q.isDemographic,
      required: q.required,
      condition: q.condition ?? null,
      sequence: i + 1,
    })),
  );
  const questions = DEMO_QUESTIONS.map((q) => ({ ...q, condition: q.condition ?? null }));

  const areas = [
    { code: "CAL", city: "City of Calamba" },
    { code: "STR", city: "City of Santa Rosa" },
    { code: "BIN", city: "City of Biñan" },
  ];
  const barangaysOf = (cityName: string) => {
    const city = geo.find((g) => g.level === "city_municipality" && g.name === cityName);
    return geo.filter((g) => g.parentId === city?.id);
  };
  const enumRows = await db
    .insert(schema.enumerators)
    .values(
      Array.from({ length: 8 }, (_, i) => ({
        ...scope,
        code: `ENM-A-${String(i + 1).padStart(2, "0")}`,
        area: areas[i % 3].city,
        userId: i === 2 ? userByHandle("enumerator")?.id : null,
        createdAt: new Date(now - 75 * day),
      })),
    )
    .returning();
  const FAST = enumRows[5].id; // the enumerator whose interviews are often implausibly short

  let refCounter = 11_480_000_000;
  for (const [wi, spec] of WAVES.entries()) {
    const fieldStart = new Date(new Date(now - spec.start * day).setUTCHours(0, 0, 0, 0));
    const fieldEnd = new Date(fieldStart.getTime() + (spec.perDay.length - 1) * day);
    const importedAt = new Date(Math.min(now - 1800_000, fieldEnd.getTime() + day));
    const [wave] = await db
      .insert(schema.surveyWaves)
      .values({
        surveyId: survey.id,
        ...scope,
        name: spec.name,
        sequence: wi + 1,
        status: spec.status,
        targetSample: spec.target,
        fieldStart: fieldStart.toISOString().slice(0, 10),
        fieldEnd: fieldEnd.toISOString().slice(0, 10),
        samplingNote: "Quota by city proportional to registered voters. Non-response and digital collection limits apply; results are not a forecast.",
        weighting: DEMO_WEIGHTING,
        minDurationSeconds: 240,
        validatedBy: spec.status === "validated" ? research : null,
        validatedAt: spec.status === "validated" ? new Date(fieldEnd.getTime() + 3 * day) : null,
        createdAt: new Date(fieldStart.getTime() - 5 * day),
      })
      .returning();

    type R = typeof schema.surveyResponses.$inferInsert;
    const rows: R[] = [];
    spec.perDay.forEach((count, d) => {
      for (let i = 0; i < count; i++) {
        const area = areas[Math.floor(rand() * 3)];
        const brgys = barangaysOf(area.city);
        const enumerator = ((l) => l[Math.floor(rand() * l.length)])(enumRows.filter((e) => e.area === area.city));
        const answers: Record<string, string> = {
          Q1: rand() < 0.43 ? "M" : "F",
          Q2: pickW({ A1: 0.2, A2: 0.3, A3: 0.28, A4: 0.22 }),
          Q3: area.code,
          Q4: pickW(spec.issue),
          Q5: pickW(spec.vote),
          Q7: pickW(spec.aware),
          Q8: pickW(spec.sat),
        };
        answers.Q6 = ["CA", "CB", "CC"].includes(answers.Q5) ? pickW({ VS: 0.52, SS: 0.33, MC: 0.15 }) : "NA";
        rows.push({
          id: crypto.randomUUID(),
          waveId: wave.id,
          surveyId: survey.id,
          ...scope,
          responseRef: String(refCounter++),
          enumeratorId: enumerator.id,
          barangayId: brgys[Math.floor(rand() * brgys.length)]?.id ?? null,
          collectedAt: new Date(Math.min(now - 3600_000 * (1 + rand()), fieldStart.getTime() + d * day + rand() * 9 * 3600_000)),
          durationSeconds: 420 + Math.floor(rand() * 600),
          complete: true,
          answers,
          eligibility: "verified",
          createdAt: importedAt,
        });
      }
    });

    // Realistic problems for QC to find, each on a distinct interview so the
    // flagged count is exact (25 in Wave 1, matching the spec dashboard).
    const plan = wi === 1 ? { incomplete: 6, inconsistent: 4, ineligible: 4, duplicate: 4, fast: 7 } : { incomplete: 5, inconsistent: 3, ineligible: 3, duplicate: 3, fast: 6 };
    const order = rows.map((_, i) => i).sort(() => rand() - 0.5);
    const take = (n: number, ok: (r: R) => boolean = () => true) => {
      const out: R[] = [];
      while (out.length < n && order.length) {
        const r = rows[order.pop()!];
        if (ok(r)) out.push(r);
      }
      return out;
    };
    for (const r of take(plan.incomplete)) {
      r.complete = false;
      r.answers = { ...r.answers };
      delete r.answers.Q8;
    }
    for (const r of take(plan.inconsistent, (x) => x.answers.Q6 === "NA")) r.answers = { ...r.answers, Q6: "SS" };
    for (const r of take(plan.ineligible)) r.eligibility = "manual_review";
    for (const r of take(plan.fast)) {
      r.enumeratorId = FAST;
      r.durationSeconds = 95 + Math.floor(rand() * 110);
    }
    for (const src of take(plan.duplicate)) rows.push({ ...src, id: crypto.randomUUID(), collectedAt: new Date((src.collectedAt as Date).getTime() + 60_000) });
    rows.sort((a, b) => (a.collectedAt as Date).getTime() - (b.collectedAt as Date).getTime());

    const flags = runQc(
      rows.map((r) => ({ ...r, id: r.id!, collectedAt: r.collectedAt as Date, enumeratorId: r.enumeratorId ?? null, durationSeconds: r.durationSeconds ?? null, complete: r.complete ?? true, eligibility: r.eligibility ?? "verified" })),
      questions,
      { minDurationSeconds: 240, requireEligibility: true },
    );
    for (const r of rows) {
      const f = flags.get(r.id!) ?? [];
      r.qcFlags = f;
      if (!f.length) r.qcStatus = "accepted";
      else if (spec.status === "validated") {
        r.qcStatus = "excluded";
        r.exclusionReason = `Excluded at validation: ${f.join(", ").replace(/_/g, " ")}`;
        r.reviewedBy = research;
        r.reviewedAt = new Date(fieldEnd.getTime() + 2 * day);
      } else r.qcStatus = "flagged";
    }
    const accepted = rows.filter((r) => r.qcStatus === "accepted");
    const weights = rakeWeights(accepted as { answers: Record<string, string> }[], DEMO_WEIGHTING);
    accepted.forEach((r, i) => (r.weight = weights[i]));

    const [batch] = await db
      .insert(schema.importBatches)
      .values({
        ...scope,
        module: "poll",
        fileName: `SRV-A-001_${spec.name.replace(/\s+/g, "_")}_SurveyMonkey_export.csv`,
        totalRows: rows.length,
        importedRows: rows.length,
        flaggedDuplicates: rows.filter((r) => r.qcFlags?.includes("duplicate")).length,
        createdBy: research,
        createdAt: importedAt,
      })
      .returning();
    for (const r of rows) r.importBatchId = batch.id;
    for (let i = 0; i < rows.length; i += 200) await db.insert(schema.surveyResponses).values(rows.slice(i, i + 200));

    if (spec.status !== "validated") {
      const flagged = rows.filter((r) => r.qcStatus === "flagged").length;
      const approval = {
        entityType: "survey_exclusions",
        entityId: wave.id,
        title: `Confirm ${flagged} flagged survey responses for exclusion: ${spec.name}`,
        detail: "Incomplete, inconsistent, too-fast, duplicate and eligibility-pending submissions. Approving excludes the responses still flagged; rejecting returns them for record-by-record review.",
      };
      const [queued] = await db
        .select()
        .from(schema.approvalRequests)
        .where(and(eq(schema.approvalRequests.principalId, principal.id), eq(schema.approvalRequests.entityType, "survey_exclusions"), eq(schema.approvalRequests.status, "pending")))
        .limit(1);
      if (queued) await db.update(schema.approvalRequests).set(approval).where(eq(schema.approvalRequests.id, queued.id));
      else await db.insert(schema.approvalRequests).values({ ...scope, module: "poll", requestedBy: research, ...approval });
      await db
        .update(schema.dataSources)
        .set({ name: `SurveyMonkey export: ${spec.name}`, version: "CSV export", status: "Imported, validation pending", lastUpdatedAt: importedAt })
        .where(and(eq(schema.dataSources.principalId, principal.id), eq(schema.dataSources.module, "poll")));
    }
    await db.insert(schema.auditLogs).values({
      ...scope,
      userId: research,
      module: "poll",
      action: "import.complete",
      entityType: "import_batch",
      entityId: batch.id,
      summary: `Imported ${rows.length} responses for ${survey.code} ${spec.name}`,
      createdAt: importedAt,
    });
  }

  // Eligibility checks run before today's interviews (codes and statuses only; no names are stored).
  const codes = new Set<string>();
  while (codes.size < 150) codes.add(`EL-${Math.floor(rand() * 36 ** 6).toString(36).toUpperCase().padStart(6, "0")}`);
  await db.insert(schema.pollEligibilityChecks).values(
    [...codes].map((code, i) => {
      const e = enumRows[i % enumRows.length];
      return {
        ...scope,
        surveyId: survey.id,
        code,
        status: (i % 23 === 7 ? "manual_review" : "verified") as schema.VerificationStatus,
        enumeratorId: e.id,
        checkedBy: e.userId,
        createdAt: new Date(now - (150 - i) * 9 * 60_000),
      };
    }),
  );
  return true;
}
