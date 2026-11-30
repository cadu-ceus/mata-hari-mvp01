import { getEnumerators, loadWaveContext, pickerSelects, requireResearch } from "@/lib/poll";
import { enumeratorReport, pct } from "@/lib/poll-logic";
import { PollPicker } from "@/components/poll-ui";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Enumerator monitoring" };

export default async function EnumeratorsPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/poll/enumerators">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  await requireResearch(principalId, electionId);
  const scope = { principalId, electionId };
  const [ctx, enumerators] = await Promise.all([loadWaveContext(scope, sp), getEnumerators(scope)]);
  const report = enumeratorReport(enumerators, ctx.responses).sort((a, b) => b.issueRate - a.issueRate);
  const min = ctx.wave?.minDurationSeconds ?? 240;
  return (
    <>
      <PollPicker selects={pickerSelects(ctx)} />
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Enumerator report{ctx.wave ? `: ${ctx.wave.name}` : ""}</CardTitle>
            <CardDescription>
              Submission counts and quality checks by non-sensitive enumerator code. Interviews shorter than {Math.round(min / 60)} minutes count as too fast.
            </CardDescription>
          </div>
        </CardHeader>
        <Table>
          <THead>
            <tr>
              <TH>Enumerator</TH>
              <TH className="hidden lg:table-cell">Area</TH>
              <TH className="text-right">Submissions</TH>
              <TH className="hidden text-right md:table-cell">Per day</TH>
              <TH className="hidden text-right md:table-cell">Median length</TH>
              <TH className="text-right">Too fast</TH>
              <TH className="hidden text-right sm:table-cell">Duplicates</TH>
              <TH className="hidden text-right sm:table-cell">Incomplete</TH>
              <TH className="text-right">Not accepted</TH>
              <TH className="hidden xl:table-cell">Last submission</TH>
            </tr>
          </THead>
          <TBody>
            {report.map((e) => (
              <TR key={e.id}>
                <TD className="font-mono text-xs">
                  {e.code}
                  {!e.isActive && <Badge className="ml-2">inactive</Badge>}
                </TD>
                <TD className="hidden text-muted lg:table-cell">{e.area}</TD>
                <TD className="text-right">{e.submissions}</TD>
                <TD className="hidden text-right md:table-cell">{e.perDay.toFixed(1)}</TD>
                <TD className="hidden text-right md:table-cell">{e.medianSeconds != null ? `${Math.round(e.medianSeconds / 60)} min` : "—"}</TD>
                <TD className="text-right">{e.tooFast ? <Badge tone="warn">{e.tooFast}</Badge> : 0}</TD>
                <TD className="hidden text-right sm:table-cell">{e.duplicates}</TD>
                <TD className="hidden text-right sm:table-cell">{e.incomplete}</TD>
                <TD className="text-right">
                  <Badge tone={e.issueRate > 0.05 ? "bad" : e.issueRate > 0.02 ? "warn" : "neutral"}>{pct(e.issueRate, 1)}</Badge>
                </TD>
                <TD className="hidden text-muted xl:table-cell">{e.last ? timeAgo(e.last) : "—"}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
      <p className="mt-4 text-xs text-muted">Administrative performance only. Enumerators never see survey answers or results in Mata Hari.</p>
    </>
  );
}
