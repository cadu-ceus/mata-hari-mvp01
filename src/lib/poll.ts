import "server-only";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Survey, SurveyResponse, SurveyWave, User } from "@/db/schema";
import type { Scope } from "./machinery";
import { requireWorkspace, workspacePath } from "./access";
import { WAVE_STATUS_META, rakeWeights, type Question } from "./poll-logic";
import { cacheByScope } from "./request-cache";

/**
 * Scoped data loaders for The Poll. Callers must have passed
 * requireWorkspace()/loadWorkspace() for the same principal and election.
 */

/** Research pages: any role with Poll access except enumerators, who only see their own submissions and the eligibility check. */
export async function requireResearch(principalId: string, electionId: string) {
  const ws = await requireWorkspace(principalId, electionId, "poll");
  if (ws.user.role === "enumerator") redirect(workspacePath(principalId, electionId, "poll"));
  return ws;
}

const inScope = <T extends { principalId: unknown; electionId: unknown }>(t: T, scope: Scope) =>
  and(eq(t.principalId as never, scope.principalId), eq(t.electionId as never, scope.electionId));

export const getSurveys = cacheByScope(async function getSurveys(scope: Scope) {
  const db = await getDb();
  return db.select().from(schema.surveys).where(inScope(schema.surveys, scope)).orderBy(desc(schema.surveys.createdAt));
});

export async function getSurvey(scope: Scope, id: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.surveys)
    .where(and(eq(schema.surveys.id, id), inScope(schema.surveys, scope)))
    .limit(1);
  return row ?? null;
}

export const getQuestions = cacheByScope(async function getQuestions(scope: Scope, surveyId: string): Promise<(Question & { id: string; sequence: number; version: number })[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.surveyQuestions)
    .where(and(eq(schema.surveyQuestions.surveyId, surveyId), eq(schema.surveyQuestions.principalId, scope.principalId)))
    .orderBy(asc(schema.surveyQuestions.sequence));
  return rows.map((q) => ({ ...q, condition: q.condition ?? null }));
});

export const getWaves = cacheByScope(async function getWaves(scope: Scope, surveyId?: string) {
  const db = await getDb();
  return db
    .select()
    .from(schema.surveyWaves)
    .where(surveyId ? and(inScope(schema.surveyWaves, scope), eq(schema.surveyWaves.surveyId, surveyId)) : inScope(schema.surveyWaves, scope))
    .orderBy(asc(schema.surveyWaves.sequence));
});

export async function getWave(scope: Scope, id: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.surveyWaves)
    .where(and(eq(schema.surveyWaves.id, id), inScope(schema.surveyWaves, scope)))
    .limit(1);
  return row ?? null;
}

export const getEnumerators = cacheByScope(async function getEnumerators(scope: Scope) {
  const db = await getDb();
  return db.select().from(schema.enumerators).where(inScope(schema.enumerators, scope)).orderBy(asc(schema.enumerators.code));
});

/** The enumerator record linked to a signed-in enumerator account, if any. */
export async function enumeratorForUser(scope: Scope, user: User) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.enumerators)
    .where(and(inScope(schema.enumerators, scope), eq(schema.enumerators.userId, user.id)))
    .limit(1);
  return row ?? null;
}

export async function getResponses(scope: Scope, waveId: string, opts: { enumeratorId?: string } = {}) {
  const db = await getDb();
  return db
    .select()
    .from(schema.surveyResponses)
    .where(
      and(
        inScope(schema.surveyResponses, scope),
        eq(schema.surveyResponses.waveId, waveId),
        opts.enumeratorId ? eq(schema.surveyResponses.enumeratorId, opts.enumeratorId) : undefined,
      ),
    )
    .orderBy(asc(schema.surveyResponses.collectedAt));
}

/** Surveys of the election and the selected survey's waves (one parallel round trip). */
async function loadSurveyAndWaves(scope: Scope, surveyId?: string | null) {
  const [surveys, allWaves] = await Promise.all([getSurveys(scope), getWaves(scope)]);
  const survey = surveys.find((s) => s.id === surveyId) ?? surveys[0] ?? null;
  const waves = survey ? allWaves.filter((w) => w.surveyId === survey.id) : [];
  return { surveys, survey, waves };
}

/** Everything the module pages need for one survey: waves, questions and responses. */
export async function loadSurvey(scope: Scope, surveyId?: string | null) {
  const { surveys, survey, waves } = await loadSurveyAndWaves(scope, surveyId);
  if (!survey) return { surveys, survey: null, questions: [], waves: [] as SurveyWave[] };
  const questions = await getQuestions(scope, survey.id);
  return { surveys, survey, questions, waves };
}

/** Picks the requested wave, else the latest one with responses. */
export function pickWave(waves: SurveyWave[], id?: string | null) {
  return waves.find((w) => w.id === id) ?? [...waves].reverse().find((w) => w.status !== "planning") ?? waves.at(-1) ?? null;
}

export type WaveStats = ReturnType<typeof waveStats>;

export function waveStats(wave: SurveyWave, responses: SurveyResponse[]) {
  const accepted = responses.filter((r) => r.qcStatus === "accepted").length;
  const flagged = responses.filter((r) => r.qcStatus === "flagged").length;
  const excluded = responses.filter((r) => r.qcStatus === "excluded").length;
  const collected = responses.length;
  const reviewed = accepted + excluded;
  return {
    target: wave.targetSample,
    collected,
    accepted,
    flagged,
    excluded,
    progress: wave.targetSample ? collected / wave.targetSample : 0,
    acceptanceRate: collected ? accepted / collected : 0,
    reviewed,
  };
}

/** Cumulative responses per fieldwork day against a straight-line target. */
export function dailyProgress(wave: SurveyWave, responses: SurveyResponse[]) {
  const start = new Date(`${wave.fieldStart}T00:00:00+08:00`).getTime();
  const end = new Date(`${wave.fieldEnd}T00:00:00+08:00`).getTime();
  const days = Math.max(1, Math.round((end - start) / 86_400_000) + 1);
  const counts = Array.from({ length: days }, () => 0);
  for (const r of responses) {
    const d = Math.floor((new Date(r.collectedAt).getTime() - start) / 86_400_000);
    counts[Math.min(days - 1, Math.max(0, d))]++;
  }
  const today = Math.floor((Date.now() - start) / 86_400_000);
  let total = 0;
  return counts.map((n, i) => {
    total += n;
    return {
      name: `Day ${i + 1}`,
      collected: i <= today ? total : null,
      target: Math.round((wave.targetSample * (i + 1)) / days),
    };
  });
}

/** Re-rakes the accepted responses of a wave to its targets and stores the weights (one statement). */
export async function recomputeWeights(db: DB, scope: Scope, waveId: string) {
  const [wave] = await db
    .select()
    .from(schema.surveyWaves)
    .where(and(eq(schema.surveyWaves.id, waveId), inScope(schema.surveyWaves, scope)))
    .limit(1);
  if (!wave) return 0;
  const rows = await db
    .select({ id: schema.surveyResponses.id, answers: schema.surveyResponses.answers })
    .from(schema.surveyResponses)
    .where(and(eq(schema.surveyResponses.waveId, waveId), eq(schema.surveyResponses.principalId, scope.principalId), eq(schema.surveyResponses.qcStatus, "accepted")));
  const weights = rakeWeights(rows, wave.weighting);
  const payload = JSON.stringify(rows.map((r, i) => ({ id: r.id, w: weights[i] })));
  await db.execute(sql`
    update ${schema.surveyResponses} as r set weight = case when r.qc_status = 'accepted' then coalesce(v.w, 1) else 1 end
    from (select r2.id, v.w from ${schema.surveyResponses} r2 left join jsonb_to_recordset(${payload}::jsonb) as v(id uuid, w real) on v.id = r2.id
          where r2.wave_id = ${waveId} and r2.principal_id = ${scope.principalId}) as v
    where r.id = v.id`);
  return rows.length;
}

export type SurveyWithWaves = Survey & { waves: SurveyWave[] };

/** Survey, wave and that wave's responses selected by ?survey= and ?wave=. */
export async function loadWaveContext(scope: Scope, sp: { survey?: string | string[]; wave?: string | string[] }, opts: { enumeratorId?: string } = {}) {
  const { surveys, survey, waves } = await loadSurveyAndWaves(scope, typeof sp.survey === "string" ? sp.survey : null);
  if (!survey) return { surveys, survey: null, questions: [], waves: [] as SurveyWave[], wave: null, responses: [] as SurveyResponse[] };
  const wave = pickWave(waves, typeof sp.wave === "string" ? sp.wave : null);
  // Questions and responses only depend on the survey and wave, so they load together.
  const [questions, responses] = await Promise.all([getQuestions(scope, survey.id), wave ? getResponses(scope, wave.id, opts) : Promise.resolve([] as SurveyResponse[])]);
  return { surveys, survey, questions, waves, wave, responses };
}

export function pickerSelects(ctx: { surveys: Survey[]; survey: Survey | null; waves: SurveyWave[]; wave: SurveyWave | null }) {
  return [
    { name: "survey", label: "Research project", value: ctx.survey?.id ?? null, options: ctx.surveys.map((s) => ({ value: s.id, label: `${s.code} · ${s.title}` })), resets: ["wave"] },
    {
      name: "wave",
      label: "Wave",
      value: ctx.wave?.id ?? null,
      options: ctx.waves.map((w) => ({ value: w.id, label: `${w.name} (${WAVE_STATUS_META[w.status].label.toLowerCase()})` })),
    },
  ];
}

