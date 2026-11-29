import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { STATUS_META } from "@/lib/verifier";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ModuleChip } from "@/components/module-chip";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";

export const metadata = { title: "Verification request log" };

export default async function RequestsPage({ params }: PageProps<"/w/[principalId]/[electionId]/verifier/requests">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "verifier");
  const db = await getDb();
  const requester = alias(schema.users, "requester");
  const reviewer = alias(schema.users, "reviewer");
  const rows = await db
    .select({ v: schema.verificationRequests, requester: requester.name, reviewer: reviewer.name, ref: schema.verificationReferences.version })
    .from(schema.verificationRequests)
    .leftJoin(requester, eq(requester.id, schema.verificationRequests.requestedBy))
    .leftJoin(reviewer, eq(reviewer.id, schema.verificationRequests.reviewedBy))
    .leftJoin(schema.verificationReferences, eq(schema.verificationReferences.id, schema.verificationRequests.referenceId))
    .where(and(eq(schema.verificationRequests.principalId, principalId), eq(schema.verificationRequests.electionId, electionId)))
    .orderBy(desc(schema.verificationRequests.createdAt))
    .limit(200);
  return (
    <>
      <p className="mb-4 text-sm text-muted">Who asked, for what purpose, against which reference version, and who reviewed it. Latest 200 requests.</p>
      <Card>
        <Table>
          <THead>
            <tr>
              <TH>When</TH>
              <TH>Subject</TH>
              <TH>Purpose</TH>
              <TH>Result</TH>
              <TH className="hidden lg:table-cell">Reference</TH>
              <TH className="hidden md:table-cell">Requested / reviewed by</TH>
            </tr>
          </THead>
          <TBody>
            {rows.map(({ v, requester, reviewer, ref }) => (
              <TR key={v.id}>
                <TD className="whitespace-nowrap text-muted">{formatDateTime(v.createdAt)}</TD>
                <TD>
                  <div className="flex items-center gap-2">
                    <ModuleChip module={v.module} />
                    <span>{v.subjectLabel}</span>
                  </div>
                </TD>
                <TD className="text-muted">{v.purpose}</TD>
                <TD>
                  <Badge tone={STATUS_META[v.status].tone}>{STATUS_META[v.status].label}</Badge>
                  {v.requiresReview && (
                    <div className="mt-1 text-xs text-muted">auto: {STATUS_META[v.automatedResult].label}</div>
                  )}
                </TD>
                <TD className="hidden text-xs text-muted lg:table-cell">{ref ?? "—"}</TD>
                <TD className="hidden text-muted md:table-cell">
                  {requester ?? "System"}
                  {reviewer && <div className="text-xs">reviewed by {reviewer}</div>}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {rows.length === 0 && <p className="p-10 text-center text-sm text-muted">No requests yet.</p>}
      </Card>
    </>
  );
}
