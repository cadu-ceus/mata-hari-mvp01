import { getDb, schema } from "@/db";
import { and, desc, eq, gt } from "drizzle-orm";
import { workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { getEnumerators, getQuestions, getSurveys, getWaves, requireResearch } from "@/lib/poll";
import { Card } from "@/components/ui/card";
import { SurveyImporter } from "./survey-importer";

export const metadata = { title: "Import SurveyMonkey responses" };

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

export default async function ImportPage({ params }: PageProps<"/w/[principalId]/[electionId]/poll/import">) {
  const { principalId, electionId } = await params;
  const { user } = await requireResearch(principalId, electionId);
  const scope = { principalId, electionId };
  if (!can(user.role, "poll", "manage")) return <Card className="p-6 text-sm text-muted">Your role can view results but not import responses.</Card>;
  const db = await getDb();
  const [surveys, waves, enumerators, barangays] = await Promise.all([
    getSurveys(scope),
    getWaves(scope),
    getEnumerators(scope),
    db.select({ name: schema.geographicUnits.name }).from(schema.geographicUnits).where(eq(schema.geographicUnits.level, "barangay")),
  ]);
  // Recently verified eligibility codes, so the sample export behaves like a real day of fieldwork.
  const recentCodes = await db
    .select({ surveyId: schema.pollEligibilityChecks.surveyId, code: schema.pollEligibilityChecks.code })
    .from(schema.pollEligibilityChecks)
    .where(and(eq(schema.pollEligibilityChecks.principalId, principalId), eq(schema.pollEligibilityChecks.status, "verified"), gt(schema.pollEligibilityChecks.createdAt, daysAgo(3))))
    .orderBy(desc(schema.pollEligibilityChecks.createdAt))
    .limit(300);
  const questions = Object.fromEntries(await Promise.all(surveys.map(async (s) => [s.id, await getQuestions(scope, s.id)] as const)));
  return (
    <SurveyImporter
      principalId={principalId}
      electionId={electionId}
      base={workspacePath(principalId, electionId, "poll")}
      surveys={surveys.map((s) => ({ id: s.id, code: s.code, title: s.title, requireEligibility: s.requireEligibility }))}
      waves={waves.map((w) => ({ id: w.id, surveyId: w.surveyId, name: w.name, status: w.status }))}
      questions={Object.fromEntries(Object.entries(questions).map(([k, qs]) => [k, qs.map(({ code, text, options, isDemographic, required, condition }) => ({ code, text, options, isDemographic, required, condition }))]))}
      enumerators={enumerators.filter((e) => e.isActive).map((e) => e.code)}
      barangays={barangays.map((b) => b.name)}
      sampleCodes={Object.fromEntries(surveys.map((s) => [s.id, recentCodes.filter((c) => c.surveyId === s.id).map((c) => c.code)]))}
    />
  );
}
