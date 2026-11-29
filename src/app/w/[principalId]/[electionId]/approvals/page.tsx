import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb, schema } from "@/db";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { approvableModules } from "@/lib/approvals";
import { can } from "@/lib/roles";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ModuleChip } from "@/components/module-chip";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import { DecisionButtons } from "./decision-buttons";

export const metadata = { title: "Approvals" };

const TABS = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
] as const;

export default async function ApprovalsPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/approvals">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await loadWorkspace(principalId, electionId);
  const modules = approvableModules(user.role);
  if (modules.length === 0) redirect(`${workspacePath(principalId, electionId)}/forbidden?area=approvals`);
  const status = (TABS.find((t) => t.key === sp.status)?.key ?? "pending") as (typeof TABS)[number]["key"];

  const db = await getDb();
  const requester = alias(schema.users, "requester");
  const decider = alias(schema.users, "decider");
  const rows = await db
    .select({ req: schema.approvalRequests, requester: requester.name, decider: decider.name })
    .from(schema.approvalRequests)
    .leftJoin(requester, eq(requester.id, schema.approvalRequests.requestedBy))
    .leftJoin(decider, eq(decider.id, schema.approvalRequests.decidedBy))
    .where(
      and(
        eq(schema.approvalRequests.principalId, principalId),
        eq(schema.approvalRequests.electionId, electionId),
        inArray(schema.approvalRequests.module, modules),
        eq(schema.approvalRequests.status, status),
      ),
    )
    .orderBy(desc(schema.approvalRequests.createdAt));

  const base = `${workspacePath(principalId, electionId)}/approvals`;
  return (
    <>
      <PageHeader
        eyebrow="Human-in-the-loop"
        title="Approvals"
        description="Imports, transfers, appointments and verification exceptions wait here until an authorised person decides. Every decision is written to the audit trail."
      />
      <div className="mb-4 flex gap-1 rounded-lg border border-border bg-surface p-1 text-sm sm:inline-flex">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`${base}?status=${t.key}`}
            className={cn(
              "flex-1 rounded-md px-3 py-1.5 text-center transition",
              status === t.key ? "bg-brand text-brand-fg" : "text-muted hover:bg-surface-2",
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
      <Card>
        {rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted">No {status} requests.</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map(({ req, requester, decider }) => (
              <li key={req.id} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <ModuleChip module={req.module} />
                    <span className="font-medium">{req.title}</span>
                  </div>
                  {req.detail && <p className="mt-1 text-sm text-muted">{req.detail}</p>}
                  <p className="mt-1 text-xs text-muted">
                    Requested by {requester ?? "System"} · {timeAgo(req.createdAt)}
                    {req.decidedAt && (
                      <>
                        {" "}
                        · {req.status} by {decider} on {formatDateTime(req.decidedAt)}
                      </>
                    )}
                  </p>
                  {req.decisionNote && <p className="mt-1 text-xs italic text-muted">“{req.decisionNote}”</p>}
                </div>
                {req.status === "pending" ? (
                  req.module !== "system" && can(user.role, req.module, "approve") ? (
                    <DecisionButtons principalId={principalId} electionId={electionId} requestId={req.id} />
                  ) : (
                    <Badge>View only</Badge>
                  )
                ) : (
                  <Badge tone={req.status === "approved" ? "ok" : "bad"} className="capitalize">
                    {req.status}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
