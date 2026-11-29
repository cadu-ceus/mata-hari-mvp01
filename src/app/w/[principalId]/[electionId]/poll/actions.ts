"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema, type DB } from "@/db";
import type { SurveyWave, User } from "@/db/schema";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/roles";
import { nameKey } from "@/lib/names";
import { requestVerification } from "@/lib/verifier";
import { decideRequest } from "@/lib/approval-effects";
import { enumeratorForUser, getQuestions, getSurvey, getWave, recomputeWeights } from "@/lib/poll";
import { runQc, type QcFlag } from "@/lib/poll-logic";
import type { Scope } from "@/lib/machinery";

export type FormState = { error?: string; fieldErrors?: Record<string, string>; ok?: string; code?: string; status?: string };

const uuid = z.string().uuid();
const MAX_ROWS = 5000;

/** Research functions: research administrators and system administrators, never enumerators. */
async function ctx(principalId: string, electionId: string, action: "manage" | "approve") {
  const ws = await loadWorkspace(principalId, electionId);
  if (!can(ws.user.role, "poll", action) || ws.user.role === "enumerator") throw new Error("Your role cannot do this.");
  return { ...ws, scope: { principalId, electionId } as Scope, db: await getDb() };
}

function done(scope: Scope) {
  revalidatePath(workspacePath(scope.principalId, scope.electionId), "layout");
}

function audit(db: DB, scope: Scope, user: User, action: string, summary: string, entity?: { type: string; id: string }, details?: Record<string, unknown>) {
  return logAudit(db, { ...scope, userId: user.id, module: "poll", action, entityType: entity?.type, entityId: entity?.id, summary, details });
}

const fieldErrors = (e: z.ZodError) => Object.fromEntries(e.issues.map((i) => [String(i.path[0]), i.message]));

/* --------------------------------- Surveys --------------------------------- */

const surveySchema = z.object({
  title: z.string().trim().min(5, "Give the research project a title"),
  surveymonkeyId: z.string().trim().max(40).optional(),
  methodology: z.string().trim().min(20, "Describe the methodology (sampling, mode, weighting)"),
  population: z.string().trim().min(5, "Describe the target population"),
  mode: z.string().trim().min(3),
  requireEligibility: z.boolean(),
});

export async function createSurvey(principalId: string, electionId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const { db, scope, user, principal } = await ctx(principalId, electionId, "manage");
  const parsed = surveySchema.safeParse({
    title: fd.get("title"),
    surveymonkeyId: fd.get("surveymonkeyId") || undefined,
    methodology: fd.get("methodology"),
    population: fd.get("population"),
    mode: fd.get("mode"),
    requireEligibility: fd.get("requireEligibility") === "on",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const [{ n }] = await db.select({ n: count() }).from(schema.surveys).where(eq(schema.surveys.principalId, principalId));
  const code = `SRV-${principal.code.replace(/^PRN-/, "")}-${String(n + 1).padStart(3, "0")}`;
  const [survey] = await db
    .insert(schema.surveys)
    .values({ ...scope, ...parsed.data, surveymonkeyId: parsed.data.surveymonkeyId ?? null, code, createdBy: user.id })
    .returning();
  await audit(db, scope, user, "survey.create", `Created research project ${code}: ${survey.title}`, { type: "survey", id: survey.id });
  done(scope);
  return { ok: `Created ${code}. Add the questionnaire and a wave next.`, code: survey.id };
}

const optionLine = /^\s*([A-Za-z0-9_]+)\s*[=:]\s*(.+?)\s*$/;

export async function addQuestion(principalId: string, electionId: string, surveyId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const { db, scope, user } = await ctx(principalId, electionId, "manage");
  const survey = uuid.safeParse(surveyId).success ? await getSurvey(scope, surveyId) : null;
  if (!survey) return { error: "Survey not found." };
  const questions = await getQuestions(scope, survey.id);
  const code = String(fd.get("code") ?? "").trim().toUpperCase();
  const text = String(fd.get("text") ?? "").trim();
  const errors: Record<string, string> = {};
  if (!/^[A-Z][A-Z0-9_]{0,11}$/.test(code)) errors.code = "Use the SurveyMonkey question ID, e.g. Q9";
  else if (questions.some((q) => q.code === code)) errors.code = "That question ID is already in the questionnaire";
  if (text.length < 3) errors.text = "Enter the question wording";
  const options = String(fd.get("options") ?? "")
    .split("\n")
    .map((l) => l.match(optionLine))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ code: m[1].toUpperCase(), label: m[2] }));
  if (options.length < 2) errors.options = "Add at least two options, one per line as CODE = Label";
  else if (new Set(options.map((o) => o.code)).size !== options.length) errors.options = "Option codes must be unique";
  const condQ = String(fd.get("conditionQuestion") ?? "");
  const condIn = String(fd.get("conditionIn") ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const parent = questions.find((q) => q.code === condQ);
  if (condQ && (!parent || !condIn.length || condIn.some((c) => !parent.options.some((o) => o.code === c)))) errors.conditionIn = "List option codes of the earlier question, separated by commas";
  if (Object.keys(errors).length) return { fieldErrors: errors };
  const [q] = await db
    .insert(schema.surveyQuestions)
    .values({
      surveyId: survey.id,
      principalId,
      code,
      text,
      options,
      isDemographic: fd.get("isDemographic") === "on",
      required: fd.get("required") !== "off",
      condition: parent ? { question: parent.code, in: condIn } : null,
      sequence: (questions.at(-1)?.sequence ?? 0) + 1,
    })
    .returning();
  await audit(db, scope, user, "questionnaire.add", `Added ${code} to ${survey.code} questionnaire`, { type: "survey_question", id: q.id });
  done(scope);
  return { ok: `Added ${code}.` };
}

/* ---------------------------------- Waves ---------------------------------- */

const waveSchema = z
  .object({
    name: z.string().trim().min(2, "Name the wave, e.g. Wave 2"),
    targetSample: z.coerce.number().int().min(30, "At least 30").max(100000),
    fieldStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
    fieldEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
    minDurationSeconds: z.coerce.number().int().min(0).max(7200),
    samplingNote: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.fieldEnd >= v.fieldStart, { path: ["fieldEnd"], message: "Ends before it starts" });

export async function createWave(principalId: string, electionId: string, surveyId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const { db, scope, user } = await ctx(principalId, electionId, "manage");
  const survey = uuid.safeParse(surveyId).success ? await getSurvey(scope, surveyId) : null;
  if (!survey) return { error: "Survey not found." };
  const parsed = waveSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const waves = await db.select().from(schema.surveyWaves).where(and(eq(schema.surveyWaves.surveyId, survey.id), eq(schema.surveyWaves.principalId, principalId)));
  if (waves.some((w) => w.name.toLowerCase() === parsed.data.name.toLowerCase())) return { fieldErrors: { name: "A wave with that name exists" } };
  const last = [...waves].sort((a, b) => b.sequence - a.sequence)[0];
  const [wave] = await db
    .insert(schema.surveyWaves)
    .values({
      ...scope,
      surveyId: survey.id,
      ...parsed.data,
      samplingNote: parsed.data.samplingNote || null,
      sequence: (last?.sequence ?? 0) + 1,
      weighting: last?.weighting ?? [],
      questionnaireVersion: last?.questionnaireVersion ?? 1,
    })
    .returning();
  await audit(db, scope, user, "wave.create", `Created ${wave.name} for ${survey.code} (target ${wave.targetSample})`, { type: "survey_wave", id: wave.id });
  done(scope);
  return { ok: `Created ${wave.name}.` };
}

const NEXT_STATUS: Partial<Record<SurveyWave["status"], SurveyWave["status"]>> = { planning: "fieldwork", fieldwork: "closed" };

export async function advanceWave(principalId: string, electionId: string, waveId: string): Promise<FormState> {
  const { db, scope, user } = await ctx(principalId, electionId, "manage");
  const wave = uuid.safeParse(waveId).success ? await getWave(scope, waveId) : null;
  const next = wave && NEXT_STATUS[wave.status];
  if (!wave || !next) return { error: "This wave cannot move to another stage here." };
  await db.update(schema.surveyWaves).set({ status: next }).where(eq(schema.surveyWaves.id, wave.id));
  await audit(db, scope, user, "wave.status", `${wave.name}: ${wave.status} → ${next}`, { type: "survey_wave", id: wave.id });
  done(scope);
  return { ok: next === "fieldwork" ? "Fieldwork opened. Imports are now accepted." : "Fieldwork closed. Review flagged responses, then submit the wave for validation." };
}

const weightingSchema = z.array(z.object({ question: z.string(), targets: z.record(z.string(), z.number().min(0).max(1)) })).max(4);

export async function saveWeighting(principalId: string, electionId: string, waveId: string, targets: unknown): Promise<FormState> {
  const { db, scope, user } = await ctx(principalId, electionId, "approve");
  const wave = uuid.safeParse(waveId).success ? await getWave(scope, waveId) : null;
  if (!wave) return { error: "Wave not found." };
  if (wave.status === "validated") return { error: "Weights of a validated wave are locked." };
  const parsed = weightingSchema.safeParse(targets);
  if (!parsed.success) return { error: "Targets must be proportions between 0 and 1." };
  const questions = await getQuestions(scope, wave.surveyId);
  for (const t of parsed.data) {
    const q = questions.find((x) => x.code === t.question && x.isDemographic);
    if (!q) return { error: `${t.question} is not a demographic question.` };
    const sum = Object.values(t.targets).reduce((s, v) => s + v, 0);
    if (Math.abs(sum - 1) > 0.011) return { error: `${t.question} targets add up to ${(sum * 100).toFixed(1)}%, not 100%.` };
    if (Object.keys(t.targets).some((k) => !q.options.some((o) => o.code === k))) return { error: `${t.question} has a target for an unknown option.` };
  }
  await db.update(schema.surveyWaves).set({ weighting: parsed.data }).where(eq(schema.surveyWaves.id, wave.id));
  const n = await recomputeWeights(db, scope, wave.id);
  await audit(db, scope, user, "weights.update", `Updated weighting targets for ${wave.name} (${parsed.data.map((t) => t.question).join(", ") || "unweighted"}); ${n} weights recomputed`, { type: "survey_wave", id: wave.id }, { targets: parsed.data });
  done(scope);
  return { ok: `Saved. ${n} accepted responses re-weighted.` };
}

/* --------------------------------- Import ---------------------------------- */

const importSchema = z.object({
  waveId: uuid,
  fileName: z.string().max(200),
  rows: z
    .array(
      z.object({
        responseRef: z.string().min(1).max(40),
        enumeratorCode: z.string().max(40).nullable(),
        barangay: z.string().max(120).nullable(),
        eligibilityCode: z.string().max(40).nullable(),
        collectedAt: z.string().datetime({ offset: true }),
        durationSeconds: z.number().int().min(0).nullable(),
        complete: z.boolean(),
        answers: z.record(z.string().max(12), z.string().max(60)),
      }),
    )
    .min(1)
    .max(MAX_ROWS),
});

export async function importResponses(principalId: string, electionId: string, input: z.input<typeof importSchema>): Promise<FormState> {
  const { db, scope, user } = await ctx(principalId, electionId, "manage");
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { error: "Some rows could not be read. Re-export from SurveyMonkey and try again." };
  const { waveId, fileName, rows } = parsed.data;
  const wave = await getWave(scope, waveId);
  if (!wave) return { error: "Wave not found." };
  if (wave.status === "validated") return { error: `${wave.name} is validated and locked. Create a new wave for new fieldwork.` };
  if (wave.status === "planning") return { error: `${wave.name} has not started fieldwork yet.` };
  const survey = (await getSurvey(scope, wave.surveyId))!;
  const questions = await getQuestions(scope, survey.id);

  const [enums, geo, checks, existing] = await Promise.all([
    db.select().from(schema.enumerators).where(and(eq(schema.enumerators.principalId, principalId), eq(schema.enumerators.electionId, electionId))),
    db.select().from(schema.geographicUnits).where(eq(schema.geographicUnits.level, "barangay")),
    db
      .select({ code: schema.pollEligibilityChecks.code, status: schema.pollEligibilityChecks.status })
      .from(schema.pollEligibilityChecks)
      .where(and(eq(schema.pollEligibilityChecks.surveyId, survey.id), eq(schema.pollEligibilityChecks.principalId, principalId))),
    db
      .select()
      .from(schema.surveyResponses)
      .where(and(eq(schema.surveyResponses.waveId, wave.id), eq(schema.surveyResponses.principalId, principalId))),
  ]);
  const enumByCode = new Map(enums.map((e) => [e.code.toUpperCase(), e.id]));
  const brgyByName = new Map<string, string | null>();
  for (const g of geo) {
    const k = g.name.toLowerCase();
    brgyByName.set(k, brgyByName.has(k) ? null : g.id); // ambiguous names stay unassigned
  }
  const eligibility = new Map(checks.map((c) => [c.code.toUpperCase(), c.status]));
  const unknownEnumerators = new Set<string>();

  const batchId = crypto.randomUUID();
  const incoming = rows.map((r) => {
    const enumeratorId = r.enumeratorCode ? enumByCode.get(r.enumeratorCode.toUpperCase()) ?? null : null;
    if (r.enumeratorCode && !enumeratorId) unknownEnumerators.add(r.enumeratorCode);
    const elig: schema.VerificationStatus = r.eligibilityCode
      ? eligibility.get(r.eligibilityCode.toUpperCase()) ?? "not_found"
      : survey.requireEligibility
        ? "pending"
        : "not_applicable";
    return {
      id: crypto.randomUUID(),
      waveId: wave.id,
      surveyId: survey.id,
      ...scope,
      responseRef: r.responseRef,
      enumeratorId,
      barangayId: r.barangay ? brgyByName.get(r.barangay.toLowerCase()) ?? null : null,
      collectedAt: new Date(r.collectedAt),
      durationSeconds: r.durationSeconds,
      complete: r.complete,
      answers: r.answers,
      eligibility: elig,
      importBatchId: batchId,
    };
  });

  // QC runs over the whole wave so duplicates against earlier imports are caught; existing rows keep their status.
  const flags = runQc(
    [...existing, ...incoming].sort((a, b) => new Date(a.collectedAt).getTime() - new Date(b.collectedAt).getTime()),
    questions,
    { minDurationSeconds: wave.minDurationSeconds, requireEligibility: survey.requireEligibility },
  );
  // A re-uploaded response is a duplicate of the earlier copy, not the other way round.
  const existingRefs = new Set(existing.map((e) => e.responseRef));
  const values = incoming.map((r) => {
    const f = new Set<QcFlag>(flags.get(r.id) ?? []);
    if (existingRefs.has(r.responseRef)) f.add("duplicate");
    return { ...r, qcFlags: [...f], qcStatus: f.size ? ("flagged" as const) : ("accepted" as const) };
  });
  const flagged = values.filter((v) => v.qcStatus === "flagged").length;

  await db.insert(schema.importBatches).values({
    id: batchId,
    ...scope,
    module: "poll",
    fileName,
    totalRows: values.length,
    importedRows: values.length,
    flaggedDuplicates: values.filter((v) => v.qcFlags.includes("duplicate")).length,
    createdBy: user.id,
  });
  for (let i = 0; i < values.length; i += 250) await db.insert(schema.surveyResponses).values(values.slice(i, i + 250));
  await recomputeWeights(db, scope, wave.id);
  await syncExclusionRequest(db, scope, wave, user);
  await db
    .update(schema.dataSources)
    .set({ name: `SurveyMonkey export: ${wave.name}`, version: fileName, status: "Imported, validation pending", lastUpdatedAt: new Date() })
    .where(and(eq(schema.dataSources.principalId, principalId), eq(schema.dataSources.electionId, electionId), eq(schema.dataSources.module, "poll")));
  await audit(
    db,
    scope,
    user,
    "import.complete",
    `Imported ${values.length} responses into ${survey.code} ${wave.name}; ${flagged} flagged by quality control`,
    { type: "import_batch", id: batchId },
    { fileName, unknownEnumerators: [...unknownEnumerators] },
  );
  done(scope);
  return {
    ok: `Imported ${values.length} responses. ${flagged} flagged for review.${unknownEnumerators.size ? ` Unknown enumerator codes: ${[...unknownEnumerators].slice(0, 5).join(", ")}.` : ""}`,
  };
}

/** Keeps one pending "confirm exclusions" request per wave, titled with the current flagged count. */
async function syncExclusionRequest(db: DB, scope: Scope, wave: SurveyWave, user: User) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.surveyResponses)
    .where(and(eq(schema.surveyResponses.waveId, wave.id), eq(schema.surveyResponses.principalId, scope.principalId), eq(schema.surveyResponses.qcStatus, "flagged")));
  const [pending] = await db
    .select()
    .from(schema.approvalRequests)
    .where(
      and(
        eq(schema.approvalRequests.principalId, scope.principalId),
        eq(schema.approvalRequests.entityType, "survey_exclusions"),
        eq(schema.approvalRequests.entityId, wave.id),
        eq(schema.approvalRequests.status, "pending"),
      ),
    )
    .limit(1);
  const title = `Confirm ${n} flagged survey response${n === 1 ? "" : "s"} for exclusion: ${wave.name}`;
  if (pending) await db.update(schema.approvalRequests).set({ title }).where(eq(schema.approvalRequests.id, pending.id));
  else if (n > 0)
    await db.insert(schema.approvalRequests).values({
      ...scope,
      module: "poll",
      entityType: "survey_exclusions",
      entityId: wave.id,
      title,
      detail: "Incomplete, inconsistent, too-fast, duplicate and eligibility-pending submissions. Approving excludes the responses still flagged; rejecting returns them for record-by-record review.",
      requestedBy: user.id,
    });
}

/* ------------------------------ Quality review ----------------------------- */

export async function reviewResponses(principalId: string, electionId: string, ids: string[], decision: "accept" | "exclude", reason: string): Promise<FormState> {
  const { db, scope, user } = await ctx(principalId, electionId, "approve");
  const clean = ids.filter((id) => uuid.safeParse(id).success).slice(0, 500);
  if (!clean.length) return { error: "Select at least one response." };
  if (decision === "exclude" && reason.trim().length < 3) return { error: "Give the exclusion reason." };
  const r = schema.surveyResponses;
  const rows = await db
    .select({ id: r.id, waveId: r.waveId, ref: r.responseRef })
    .from(r)
    .where(and(inArray(r.id, clean), eq(r.principalId, principalId), eq(r.electionId, electionId)));
  const waveIds = [...new Set(rows.map((x) => x.waveId))];
  const waves = await Promise.all(waveIds.map((id) => getWave(scope, id)));
  if (waves.some((w) => !w || w.status === "validated")) return { error: "Responses of a validated wave are locked." };
  await db
    .update(r)
    .set(
      decision === "accept"
        ? { qcStatus: "accepted", exclusionReason: null, reviewedBy: user.id, reviewedAt: new Date() }
        : { qcStatus: "excluded", exclusionReason: reason.trim(), reviewedBy: user.id, reviewedAt: new Date() },
    )
    .where(inArray(r.id, rows.map((x) => x.id)));
  for (const w of waves) {
    await recomputeWeights(db, scope, w!.id);
    await syncExclusionRequest(db, scope, w!, user);
  }
  await audit(
    db,
    scope,
    user,
    `response.${decision}`,
    `${decision === "accept" ? "Accepted" : "Excluded"} ${rows.length} response${rows.length === 1 ? "" : "s"} after review${decision === "exclude" ? `: ${reason.trim()}` : ""}`,
    rows.length === 1 ? { type: "survey_response", id: rows[0].id } : undefined,
    { responseRefs: rows.map((x) => x.ref).slice(0, 50) },
  );
  done(scope);
  return { ok: `${rows.length} response${rows.length === 1 ? "" : "s"} ${decision === "accept" ? "accepted" : "excluded"}. Weights recomputed.` };
}

export async function decideExclusions(principalId: string, electionId: string, requestId: string, decision: "approved" | "rejected", note: string): Promise<FormState> {
  const { db, user } = await ctx(principalId, electionId, "approve");
  if (!uuid.safeParse(requestId).success) return { error: "Request not found." };
  const [req] = await db
    .select()
    .from(schema.approvalRequests)
    .where(and(eq(schema.approvalRequests.id, requestId), eq(schema.approvalRequests.principalId, principalId), eq(schema.approvalRequests.module, "poll")))
    .limit(1);
  if (!req) return { error: "Request not found." };
  try {
    const effect = await decideRequest(db, user, req, decision, note);
    done({ principalId, electionId });
    return { ok: `${decision === "approved" ? "Approved" : "Rejected"}: ${effect}.` };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function submitValidation(principalId: string, electionId: string, waveId: string): Promise<FormState> {
  const { db, scope, user } = await ctx(principalId, electionId, "manage");
  const wave = uuid.safeParse(waveId).success ? await getWave(scope, waveId) : null;
  if (!wave) return { error: "Wave not found." };
  if (wave.status !== "closed") return { error: "Close fieldwork before submitting the wave for validation." };
  const r = schema.surveyResponses;
  const counts = await db
    .select({ status: r.qcStatus, n: count() })
    .from(r)
    .where(and(eq(r.waveId, wave.id), eq(r.principalId, principalId)))
    .groupBy(r.qcStatus);
  const n = (s: string) => counts.find((c) => c.status === s)?.n ?? 0;
  if (n("flagged") > 0) return { error: `${n("flagged")} responses are still flagged. Review them or decide the pending exclusion request first.` };
  const [pending] = await db
    .select({ id: schema.approvalRequests.id })
    .from(schema.approvalRequests)
    .where(and(eq(schema.approvalRequests.principalId, principalId), eq(schema.approvalRequests.entityType, "survey_wave"), eq(schema.approvalRequests.entityId, wave.id), eq(schema.approvalRequests.status, "pending")))
    .limit(1);
  if (pending) return { error: "This wave is already waiting for validation." };
  const [req] = await db
    .insert(schema.approvalRequests)
    .values({
      ...scope,
      module: "poll",
      entityType: "survey_wave",
      entityId: wave.id,
      title: `Validate ${wave.name} results (${n("accepted")} accepted, ${n("excluded")} excluded)`,
      detail: "Human research validation of exclusions, weights and methodology before results appear in reports.",
      requestedBy: user.id,
    })
    .returning();
  await audit(db, scope, user, "wave.submit_validation", `Submitted ${wave.name} for research validation`, { type: "approval_request", id: req.id });
  done(scope);
  return { ok: "Submitted for validation. A research administrator approves it from Approvals or Quality review." };
}

/* ------------------------------- Eligibility ------------------------------- */

/**
 * The enumerator enters the respondent's name and barangay only for this
 * check. The Verifier returns a status; Mata Hari stores the status against a
 * one-time code and discards the name. The code is entered in SurveyMonkey so
 * the interview carries eligibility without carrying identity.
 */
export async function checkEligibility(principalId: string, electionId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const ws = await loadWorkspace(principalId, electionId);
  if (!can(ws.user.role, "poll", "manage")) return { error: "Your role cannot do this." };
  const db = await getDb();
  const scope = { principalId, electionId };
  const surveyId = String(fd.get("surveyId") ?? "");
  const survey = uuid.safeParse(surveyId).success ? await getSurvey(scope, surveyId) : null;
  if (!survey) return { fieldErrors: { surveyId: "Choose the survey" } };
  const key = nameKey(String(fd.get("fullName") ?? ""));
  const barangayId = String(fd.get("barangayId") ?? "");
  const errors: Record<string, string> = {};
  if (key.split(" ").length < 2) errors.fullName = "Enter the respondent's full name as registered";
  if (!uuid.safeParse(barangayId).success) errors.barangayId = "Choose the barangay where they are registered";
  if (fd.get("consent") !== "on") errors.consent = "Consent for this check is required";
  if (Object.keys(errors).length) return { fieldErrors: errors };
  const enumerator = await enumeratorForUser(scope, ws.user);
  const code = `EL-${crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase()}`;
  const [check] = await db
    .insert(schema.pollEligibilityChecks)
    .values({ ...scope, surveyId: survey.id, code, status: "pending", enumeratorId: enumerator?.id ?? null, checkedBy: ws.user.id })
    .returning();
  const status = await requestVerification(db, {
    principalId,
    electionId,
    module: "poll",
    purpose: "Research eligibility check",
    subjectType: "respondent",
    subjectId: check.id,
    subjectLabel: `Respondent ${code}`,
    nameKey: key,
    barangayId,
    requestedBy: ws.user.id,
  });
  await db.update(schema.pollEligibilityChecks).set({ status }).where(eq(schema.pollEligibilityChecks.id, check.id));
  await audit(db, scope, ws.user, "eligibility.check", `Eligibility check ${code} for ${survey.code}: ${status.replace(/_/g, " ")}`, { type: "poll_eligibility_check", id: check.id });
  done(scope);
  return { ok: status === "verified" ? "Registered voter: eligible." : "Sent to a Verification Officer for review.", code, status };
}
