import Link from "next/link";
import { and, desc, eq, isNull, or, like } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { DEMO_EMAIL_DOMAIN } from "@/db/seed";
import { isDemoUser } from "@/lib/accounts";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { ModuleChip } from "@/components/module-chip";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn, formatDateTime } from "@/lib/utils";

export const metadata = { title: "Audit log" };

const FILTERS = ["all", "system", "machinery", "watchers", "poll", "verifier"] as const;

export default async function AuditPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/audit">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await requireWorkspace(principalId, electionId, "audit");
  const filter = (FILTERS.find((f) => f === sp.module) ?? "all") as (typeof FILTERS)[number];
  const db = await getDb();

  const scope = or(
    and(eq(schema.auditLogs.principalId, principalId), eq(schema.auditLogs.electionId, electionId)),
    // Demo accounts do not see system events about real people's accounts.
    isDemoUser(user)
      ? and(isNull(schema.auditLogs.principalId), like(schema.users.email, `%@${DEMO_EMAIL_DOMAIN}`))
      : isNull(schema.auditLogs.principalId),
  );
  const rows = await db
    .select({ log: schema.auditLogs, userName: schema.users.name })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.userId))
    .where(filter === "all" ? scope : and(scope, eq(schema.auditLogs.module, filter)))
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(200);

  const base = `${workspacePath(principalId, electionId)}/audit`;
  return (
    <>
      <PageHeader
        eyebrow="Governance"
        title="Audit log"
        description="Every sign-in, workspace entry, import, change and approval decision for this election project, plus system-wide events."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "all" ? base : `${base}?module=${f}`}
            className={cn(
              "rounded-full border px-3 py-1 text-sm capitalize transition",
              filter === f ? "border-brand bg-brand text-brand-fg" : "border-border bg-surface text-muted hover:text-fg",
            )}
          >
            {f}
          </Link>
        ))}
      </div>
      <Card>
        <Table>
          <THead>
            <tr>
              <TH>When</TH>
              <TH>Module</TH>
              <TH>Event</TH>
              <TH>By</TH>
              <TH>Action code</TH>
            </tr>
          </THead>
          <TBody>
            {rows.map(({ log, userName }) => (
              <TR key={log.id}>
                <TD className="whitespace-nowrap text-muted">{formatDateTime(log.createdAt)}</TD>
                <TD>
                  <ModuleChip module={log.module} />
                </TD>
                <TD>{log.summary}</TD>
                <TD className="whitespace-nowrap">{userName ?? "System"}</TD>
                <TD className="font-mono text-xs text-muted">{log.action}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {rows.length === 0 && <p className="p-10 text-center text-sm text-muted">No events yet.</p>}
      </Card>
    </>
  );
}
