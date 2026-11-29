import Link from "next/link";
import { and, count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { loadSurvey, requireResearch } from "@/lib/poll";
import { WAVE_STATUS_META } from "@/lib/poll-logic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { AddQuestionForm, AdvanceWaveButton, NewSurveyForm, NewWaveForm, WeightingEditor } from "./survey-forms";

export const metadata = { title: "Surveys and waves" };

export default async function SurveysPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/poll/surveys">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await requireResearch(principalId, electionId);
  const scope = { principalId, electionId };
  const base = workspacePath(principalId, electionId, "poll");
  const manage = can(user.role, "poll", "manage");
  const approve = can(user.role, "poll", "approve");
  const { surveys, survey, questions, waves } = await loadSurvey(scope, typeof sp.survey === "string" ? sp.survey : null);
  const db = await getDb();
  const counts = survey
    ? await db
        .select({ waveId: schema.surveyResponses.waveId, n: count() })
        .from(schema.surveyResponses)
        .where(and(eq(schema.surveyResponses.principalId, principalId), eq(schema.surveyResponses.surveyId, survey.id)))
        .groupBy(schema.surveyResponses.waveId)
    : [];
  const latest = waves.at(-1);
  const demographics = questions.filter((q) => q.isDemographic);

  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <div className="space-y-6 xl:col-span-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Research projects</CardTitle>
              <CardDescription>Questionnaires are built and fielded in SurveyMonkey. Mata Hari keeps the master record, waves and design.</CardDescription>
            </div>
          </CardHeader>
          <ul className="divide-y divide-border">
            {surveys.length === 0 && <li className="px-5 py-4 text-sm text-muted">No research projects yet.</li>}
            {surveys.map((s) => (
              <li key={s.id}>
                <Link href={`${base}/surveys?survey=${s.id}`} className={cn("flex flex-col gap-1 px-5 py-3 transition hover:bg-surface-2 sm:flex-row sm:items-center", s.id === survey?.id && "bg-brand-soft/40")}>
                  <span className="font-mono text-xs text-muted sm:w-24">{s.code}</span>
                  <span className="flex-1 font-medium">{s.title}</span>
                  <span className="text-xs text-muted">{s.mode}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        {survey && (
          <>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>{survey.title}</CardTitle>
                  <CardDescription>
                    {survey.code}
                    {survey.surveymonkeyId ? ` · SurveyMonkey ${survey.surveymonkeyId}` : ""} · {survey.requireEligibility ? "Registered-voter eligibility required" : "No eligibility requirement"}
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p>
                  <span className="text-muted">Population: </span>
                  {survey.population}
                </p>
                <p>
                  <span className="text-muted">Methodology: </span>
                  {survey.methodology}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Waves</CardTitle>
                  <CardDescription>Baseline, Wave 1, Wave 2… Each wave has its own sample target, fieldwork dates and validation.</CardDescription>
                </div>
              </CardHeader>
              <Table>
                <THead>
                  <tr>
                    <TH>Wave</TH>
                    <TH className="hidden md:table-cell">Fieldwork</TH>
                    <TH className="text-right">Collected / target</TH>
                    <TH>Status</TH>
                    {manage && <TH />}
                  </tr>
                </THead>
                <TBody>
                  {waves.map((w) => (
                    <TR key={w.id}>
                      <TD className="font-medium">
                        <Link href={`${base}?survey=${survey.id}&wave=${w.id}`} className="hover:underline">
                          {w.name}
                        </Link>
                        <span className="block text-xs text-muted">Questionnaire v{w.questionnaireVersion}</span>
                      </TD>
                      <TD className="hidden text-muted md:table-cell">
                        {formatDate(w.fieldStart)} to {formatDate(w.fieldEnd)}
                      </TD>
                      <TD className="text-right">
                        {(counts.find((c) => c.waveId === w.id)?.n ?? 0).toLocaleString()} / {w.targetSample.toLocaleString()}
                      </TD>
                      <TD>
                        <Badge tone={WAVE_STATUS_META[w.status].tone}>{WAVE_STATUS_META[w.status].label}</Badge>
                      </TD>
                      {manage && (
                        <TD className="text-right">
                          <AdvanceWaveButton principalId={principalId} electionId={electionId} waveId={w.id} status={w.status} />
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
              </Table>
              {manage && (
                <CardContent className="border-t border-border pt-5">
                  <p className="mb-3 text-sm font-medium">New wave</p>
                  <NewWaveForm principalId={principalId} electionId={electionId} surveyId={survey.id} suggested={`Wave ${waves.length}`} />
                </CardContent>
              )}
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Questionnaire</CardTitle>
                  <CardDescription>Question IDs and response options, matched to SurveyMonkey export columns on import.</CardDescription>
                </div>
              </CardHeader>
              <Table>
                <THead>
                  <tr>
                    <TH>ID</TH>
                    <TH>Question</TH>
                    <TH className="hidden lg:table-cell">Options</TH>
                  </tr>
                </THead>
                <TBody>
                  {questions.map((q) => (
                    <TR key={q.id}>
                      <TD className="font-mono text-xs">{q.code}</TD>
                      <TD>
                        {q.text}
                        <span className="mt-1 flex flex-wrap gap-1">
                          {q.isDemographic && <Badge tone="info">Demographic</Badge>}
                          {q.condition && (
                            <Badge>
                              If {q.condition.question} = {q.condition.in.join("/")}
                            </Badge>
                          )}
                        </span>
                      </TD>
                      <TD className="hidden text-xs text-muted lg:table-cell">{q.options.map((o) => `${o.code} ${o.label}`).join(" · ")}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
              {manage && (
                <CardContent className="border-t border-border pt-5">
                  <p className="mb-3 text-sm font-medium">Add a question</p>
                  <AddQuestionForm principalId={principalId} electionId={electionId} surveyId={survey.id} questions={questions} />
                </CardContent>
              )}
            </Card>
          </>
        )}
      </div>

      <div className="space-y-6">
        {survey && latest && (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Weighting: {latest.name}</CardTitle>
                <CardDescription>Raking to population targets on demographic questions. Weights are capped between 0.3 and 3.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {demographics.length === 0 ? (
                <p className="text-sm text-muted">Mark questions as demographic to weight by them.</p>
              ) : (
                <WeightingEditor
                  principalId={principalId}
                  electionId={electionId}
                  waveId={latest.id}
                  demographics={demographics}
                  initial={latest.weighting}
                  locked={!approve || latest.status === "validated"}
                />
              )}
              {latest.status === "validated" && <p className="mt-3 text-xs text-muted">This wave is validated, so its weights are locked.</p>}
            </CardContent>
          </Card>
        )}
        {manage && (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>New research project</CardTitle>
                <CardDescription>Step 1 of the workflow: principal, design and population.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <NewSurveyForm principalId={principalId} electionId={electionId} />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
