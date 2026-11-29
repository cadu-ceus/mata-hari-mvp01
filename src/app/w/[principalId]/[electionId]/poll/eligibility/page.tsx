import { and, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { can } from "@/lib/roles";
import { getGeography } from "@/lib/machinery";
import { enumeratorForUser, getEnumerators, getSurveys } from "@/lib/poll";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { VerificationBadge } from "@/components/status-badges";
import { formatDateTime } from "@/lib/utils";
import { EligibilityForm } from "./eligibility-form";

export const metadata = { title: "Eligibility check" };

export default async function EligibilityPage({ params }: PageProps<"/w/[principalId]/[electionId]/poll/eligibility">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "poll");
  const scope = { principalId, electionId };
  const db = await getDb();
  const enumerator = user.role === "enumerator";
  const [surveys, geo, enumerators] = await Promise.all([getSurveys(scope), getGeography(), getEnumerators(scope)]);
  const me = enumerator ? await enumeratorForUser(scope, user) : null;
  const t = schema.pollEligibilityChecks;
  const checks = await db
    .select()
    .from(t)
    .where(and(eq(t.principalId, principalId), eq(t.electionId, electionId), enumerator ? eq(t.checkedBy, user.id) : undefined))
    .orderBy(desc(t.createdAt))
    .limit(50);
  const enumCode = new Map(enumerators.map((e) => [e.id, e.code]));
  const surveyCode = new Map(surveys.map((s) => [s.id, s.code]));

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Card className="lg:col-span-2">
        <CardHeader>
          <div>
            <CardTitle>Check registered-voter eligibility</CardTitle>
            <CardDescription>
              Done before the interview, separately from it. The name is sent to The Verifier for this check only and is not stored. You get a one-time code to enter in SurveyMonkey.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {can(user.role, "poll", "manage") ? (
            <EligibilityForm
              principalId={principalId}
              electionId={electionId}
              surveys={surveys.filter((s) => s.requireEligibility).map((s) => ({ id: s.id, label: `${s.code} · ${s.title}` }))}
              barangays={geo.barangays.map((b) => ({ id: b.id, label: `${b.name}, ${b.city.replace(/^City of /, "")} (${b.province})` }))}
            />
          ) : (
            <p className="text-sm text-muted">Your role cannot run checks.</p>
          )}
          {enumerator && me && <p className="mt-3 text-xs text-muted">Checks are recorded against your enumerator code {me.code}.</p>}
        </CardContent>
      </Card>
      <Card className="lg:col-span-3">
        <CardHeader>
          <div>
            <CardTitle>{enumerator ? "Your recent checks" : "Recent eligibility checks"}</CardTitle>
            <CardDescription>Only the code and status are kept. They link to an interview, never to a name.</CardDescription>
          </div>
        </CardHeader>
        <Table>
          <THead>
            <tr>
              <TH>Code</TH>
              <TH className="hidden sm:table-cell">Survey</TH>
              {!enumerator && <TH className="hidden md:table-cell">Enumerator</TH>}
              <TH>Status</TH>
              <TH className="hidden sm:table-cell">When</TH>
            </tr>
          </THead>
          <TBody>
            {checks.length === 0 && (
              <TR>
                <TD colSpan={5} className="text-muted">
                  No checks yet.
                </TD>
              </TR>
            )}
            {checks.map((c) => (
              <TR key={c.id}>
                <TD className="font-mono text-xs">{c.code}</TD>
                <TD className="hidden text-muted sm:table-cell">{surveyCode.get(c.surveyId)}</TD>
                {!enumerator && <TD className="hidden font-mono text-xs md:table-cell">{c.enumeratorId ? enumCode.get(c.enumeratorId) : "—"}</TD>}
                <TD>
                  <VerificationBadge status={c.status} />
                </TD>
                <TD className="hidden text-muted sm:table-cell">{formatDateTime(c.createdAt)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  );
}
