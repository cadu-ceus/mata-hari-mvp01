import { and, asc, eq, isNull } from "drizzle-orm";
import { CheckCircle2 } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { can } from "@/lib/roles";
import { STATUS_META } from "@/lib/verifier";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ModuleChip } from "@/components/module-chip";
import { timeAgo } from "@/lib/utils";
import { ResolveForm } from "./resolve-form";

export const metadata = { title: "Verification exceptions" };

export default async function ExceptionsPage({ params }: PageProps<"/w/[principalId]/[electionId]/verifier/exceptions">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "verifier");
  const db = await getDb();
  const rows = await db
    .select({ v: schema.verificationRequests, requester: schema.users.name })
    .from(schema.verificationRequests)
    .leftJoin(schema.users, eq(schema.users.id, schema.verificationRequests.requestedBy))
    .where(
      and(
        eq(schema.verificationRequests.principalId, principalId),
        eq(schema.verificationRequests.electionId, electionId),
        eq(schema.verificationRequests.requiresReview, true),
        isNull(schema.verificationRequests.resolvedAt),
      ),
    )
    .orderBy(asc(schema.verificationRequests.createdAt));
  const canResolve = can(user.role, "verifier", "approve");

  return (
    <>
      <p className="mb-4 max-w-3xl text-sm text-muted">
        These checks could not be confirmed automatically. Review them against the authorised reference and record what you found. The requesting
        module only ever receives the final status.
      </p>
      {rows.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-12 text-center">
          <CheckCircle2 className="h-8 w-8 text-ok" />
          <p className="font-medium">No open exceptions</p>
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {rows.map(({ v, requester }) => (
              <li key={v.id} className="flex flex-col gap-4 p-5 lg:flex-row lg:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ModuleChip module={v.module} />
                    <span className="font-medium">{v.subjectLabel}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-muted">Automated result:</span>
                    <Badge tone={STATUS_META[v.automatedResult].tone}>{STATUS_META[v.automatedResult].label}</Badge>
                    <span className="text-muted">
                      {v.candidateCount} candidate record{v.candidateCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {STATUS_META[v.automatedResult].meaning} Purpose: {v.purpose}. Requested by {requester ?? "System"} {timeAgo(v.createdAt)}.
                  </p>
                </div>
                {canResolve ? <ResolveForm principalId={principalId} electionId={electionId} requestId={v.id} /> : <Badge>View only</Badge>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
