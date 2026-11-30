import Link from "next/link";
import { and, count, desc, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { ArrowRight, BadgeCheck, BarChart3, Clock, Database, Eye, Lock, Network } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { approvableModules } from "@/lib/approvals";
import { can } from "@/lib/roles";
import { MODULES } from "@/lib/modules";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ModuleChip } from "@/components/module-chip";
import { cn, daysUntil, formatDate, timeAgo } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

const MODULE_ICONS = { machinery: Network, watchers: Eye, poll: BarChart3, verifier: BadgeCheck };

export default async function Dashboard({ params }: PageProps<"/w/[principalId]/[electionId]">) {
  const { principalId, electionId } = await params;
  const { user, principal, election } = await requireWorkspace(principalId, electionId, "dashboard");
  const db = await getDb();
  const base = workspacePath(principalId, electionId);

  const scope = and(
    eq(schema.approvalRequests.principalId, principalId),
    eq(schema.approvalRequests.electionId, electionId),
  );
  const queueModules = approvableModules(user.role);
  const daysToElection = daysUntil(election.electionDate);

  // All dashboard queries are independent, so they run in parallel (one round trip
  // to the database instead of eight). Counts are computed in SQL instead of
  // fetching every row.
  const [approvals, sources, activity, [{ n: registered }], [verifCounts], [{ n: confirmedAppointments }], latestWave] =
    await Promise.all([
      queueModules.length
        ? db
            .select()
            .from(schema.approvalRequests)
            .where(and(scope, eq(schema.approvalRequests.status, "pending"), inArray(schema.approvalRequests.module, queueModules)))
            .orderBy(desc(schema.approvalRequests.createdAt))
            .limit(5)
        : Promise.resolve([]),
      db
        .select()
        .from(schema.dataSources)
        .where(
          or(
            and(eq(schema.dataSources.principalId, principalId), eq(schema.dataSources.electionId, electionId)),
            isNull(schema.dataSources.principalId),
          ),
        ),
      db
        .select({ log: schema.auditLogs, userName: schema.users.name })
        .from(schema.auditLogs)
        .leftJoin(schema.users, eq(schema.users.id, schema.auditLogs.userId))
        .where(
          or(
            and(eq(schema.auditLogs.principalId, principalId), eq(schema.auditLogs.electionId, electionId)),
            and(isNull(schema.auditLogs.principalId), eq(schema.auditLogs.module, "verifier")),
          ),
        )
        .orderBy(desc(schema.auditLogs.createdAt))
        .limit(8),
      db
        .select({ n: count() })
        .from(schema.personnel)
        .where(
          and(eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId), ne(schema.personnel.status, "rejected")),
        ),
      db
        .select({
          total: count(),
          verified: sql<number>`count(*) filter (where ${schema.verificationRequests.status} = 'verified')`.mapWith(Number),
        })
        .from(schema.verificationRequests)
        .where(and(eq(schema.verificationRequests.principalId, principalId), eq(schema.verificationRequests.electionId, electionId))),
      db
        .select({ n: count() })
        .from(schema.watcherAppointments)
        .where(
          and(
            eq(schema.watcherAppointments.principalId, principalId),
            eq(schema.watcherAppointments.electionId, electionId),
            eq(schema.watcherAppointments.status, "confirmed"),
          ),
        ),
      // Responses in the most recent wave in fieldwork or later (counts only; no results on the dashboard).
      db
        .select({ id: schema.surveyWaves.id, name: schema.surveyWaves.name, responses: count(schema.surveyResponses.id) })
        .from(schema.surveyWaves)
        .leftJoin(
          schema.surveyResponses,
          and(eq(schema.surveyResponses.waveId, schema.surveyWaves.id), eq(schema.surveyResponses.principalId, principalId)),
        )
        .where(and(eq(schema.surveyWaves.principalId, principalId), eq(schema.surveyWaves.electionId, electionId), ne(schema.surveyWaves.status, "planning")))
        .groupBy(schema.surveyWaves.id)
        .orderBy(desc(schema.surveyWaves.fieldStart))
        .limit(1)
        .then((rows) => rows[0]),
    ]);
  const surveyResponses = latestWave?.responses ?? 0;
  const confirmedPct = verifCounts.total ? ((verifCounts.verified / verifCounts.total) * 100).toFixed(1) : null;
  const indicator: Partial<Record<string, { value: string; label: string }>> = {
    machinery: { value: registered.toLocaleString(), label: "registered personnel" },
    watchers: { value: confirmedAppointments.toLocaleString(), label: "confirmed appointments" },
    poll: { value: surveyResponses.toLocaleString(), label: latestWave ? `survey responses, ${latestWave.name}` : "survey responses" },
    verifier: confirmedPct ? { value: `${confirmedPct}%`, label: "confirmed requests" } : { value: "0", label: "requests yet" },
  };

  return (
    <>
      <PageHeader
        eyebrow={`${principal.name} · ${election.name}`}
        title={election.contest}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={election.status === "active" ? "ok" : election.status === "planning" ? "info" : "neutral"} className="capitalize">
              {election.status}
            </Badge>
            Election day {formatDate(election.electionDate)}
            {daysToElection > 0 ? ` · ${daysToElection.toLocaleString()} days to go` : " · concluded"}
          </span>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {MODULES.map((m, i) => {
          const Icon = MODULE_ICONS[m.key];
          const allowed = can(user.role, m.key);
          const body = (
            <Card
              style={{ animationDelay: `${i * 60}ms` }}
              className={cn("animate-fade-up h-full p-5 transition", allowed && "hover:-translate-y-0.5 hover:shadow-md")}
            >
              <div className="flex items-start justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-soft text-brand">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="font-mono text-xs text-muted">{m.number}</span>
              </div>
              <div className="mt-4 font-semibold">{m.name}</div>
              {m.live && indicator[m.key] ? (
                <p className="mt-1 text-sm text-muted">
                  <span className="text-2xl font-semibold text-fg">{indicator[m.key]!.value}</span> {indicator[m.key]!.label}
                </p>
              ) : (
                <p className="mt-1 text-sm text-muted">{m.tagline}</p>
              )}
              <div className="mt-4 flex items-center justify-between">
                {m.live ? <Badge tone="ok">Live</Badge> : <Badge tone="info">Builds in step {m.buildStep}</Badge>}
                {allowed ? (
                  <ArrowRight className="h-4 w-4 text-muted" />
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs text-muted">
                    <Lock className="h-3 w-3" /> No access
                  </span>
                )}
              </div>
            </Card>
          );
          return allowed ? (
            <Link key={m.key} href={`${base}/${m.key}`}>
              {body}
            </Link>
          ) : (
            <div key={m.key} className="opacity-70">
              {body}
            </div>
          );
        })}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Awaiting human approval</CardTitle>
              <CardDescription>Nothing becomes official until an authorised person approves it.</CardDescription>
            </div>
            {queueModules.length > 0 && (
              <Link href={`${base}/approvals`} className="text-sm font-medium text-brand hover:underline">
                Open queue
              </Link>
            )}
          </CardHeader>
          <CardContent>
            {approvals.length === 0 ? (
              <p className="rounded-lg bg-surface-2 px-4 py-6 text-center text-sm text-muted">
                {queueModules.length ? "All caught up. No pending approvals." : "Your role does not review approvals."}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {approvals.slice(0, 5).map((a) => (
                  <li key={a.id} className="flex items-start gap-3 py-3">
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{a.title}</div>
                      {a.detail && <div className="text-sm text-muted">{a.detail}</div>}
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <ModuleChip module={a.module} />
                      <span className="text-xs text-muted">{timeAgo(a.createdAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Data freshness</CardTitle>
              <CardDescription>Source versions and latest imports.</CardDescription>
            </div>
            <Database className="h-4 w-4 text-muted" />
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {sources.map((s) => (
                <li key={s.id} className="rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{s.name}</span>
                    <ModuleChip module={s.module} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted">
                    <span>{s.version}</span>
                    <span>{s.lastUpdatedAt ? timeAgo(s.lastUpdatedAt) : s.status}</span>
                  </div>
                  {s.lastUpdatedAt && <div className="mt-1 text-xs text-muted">{s.status}</div>}
                </li>
              ))}
              {sources.length === 0 && <li className="text-sm text-muted">No sources recorded yet.</li>}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>From the audit trail for this election project.</CardDescription>
            </div>
            {can(user.role, "audit") && (
              <Link href={`${base}/audit`} className="text-sm font-medium text-brand hover:underline">
                Full audit log
              </Link>
            )}
          </CardHeader>
          <CardContent>
            <ol className="relative space-y-4 border-l border-border pl-5">
              {activity.map(({ log, userName }) => (
                <li key={log.id} className="relative">
                  <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-surface bg-brand" />
                  <div className="text-sm">{log.summary}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                    <ModuleChip module={log.module} />
                    {userName ?? "System"} · {timeAgo(log.createdAt)}
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-surface to-brand-soft">
          <CardHeader>
            <div>
              <CardTitle>Privacy boundary</CardTitle>
              <CardDescription>Built into the data model from day one.</CardDescription>
            </div>
            <Lock className="h-4 w-4 text-brand" />
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted">
            <p>Each principal works in a separate environment. Cross-principal access is refused on the server.</p>
            <p>Survey answers will never share a personal identity key with personnel or watcher records.</p>
            <p>Voter registration confirms eligibility only. It is never treated as proof of political support.</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
