import { and, desc, eq } from "drizzle-orm";
import { AlertTriangle, BadgeCheck, Clock, Database, ShieldAlert } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { STATUS_META } from "@/lib/verifier";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { StackedBars } from "@/components/charts";
import { formatDate } from "@/lib/utils";
import type { VerificationStatus } from "@/db/schema";

export const metadata = { title: "The Verifier" };

export default async function VerifierOverview({ params }: PageProps<"/w/[principalId]/[electionId]/verifier">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "verifier");
  const db = await getDb();
  const reqs = await db
    .select({
      module: schema.verificationRequests.module,
      status: schema.verificationRequests.status,
      automated: schema.verificationRequests.automatedResult,
      requiresReview: schema.verificationRequests.requiresReview,
      resolvedAt: schema.verificationRequests.resolvedAt,
    })
    .from(schema.verificationRequests)
    .where(and(eq(schema.verificationRequests.principalId, principalId), eq(schema.verificationRequests.electionId, electionId)));
  const [reference] = await db
    .select()
    .from(schema.verificationReferences)
    .where(eq(schema.verificationReferences.isCurrent, true))
    .orderBy(desc(schema.verificationReferences.publishedAt))
    .limit(1);

  const total = reqs.length;
  const confirmed = reqs.filter((r) => r.status === "verified").length;
  const open = reqs.filter((r) => r.requiresReview && !r.resolvedAt).length;
  const resolved = reqs.filter((r) => r.requiresReview && r.resolvedAt).length;
  const pct = total ? ((confirmed / total) * 100).toFixed(1) : "0";

  const modules = ["machinery", "watchers", "poll"] as const;
  const byModule = modules.map((m) => {
    const rows = reqs.filter((r) => r.module === m);
    return {
      name: m[0].toUpperCase() + m.slice(1),
      verified: rows.filter((r) => r.status === "verified").length,
      review: rows.filter((r) => r.requiresReview && !r.resolvedAt).length,
      other: rows.filter((r) => r.status !== "verified" && !(r.requiresReview && !r.resolvedAt)).length,
    };
  });
  const automated = Object.entries(
    reqs.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.automated]: (acc[r.automated] ?? 0) + 1 }), {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Verification requests" value={total} icon={<Database className="h-4 w-4" />} />
        <StatCard label="Confirmed" value={`${pct}%`} hint={`${confirmed.toLocaleString()} verified`} icon={<BadgeCheck className="h-4 w-4" />} tone="ok" delay={60} />
        <StatCard label="Awaiting human review" value={open} icon={<Clock className="h-4 w-4" />} tone="warn" delay={120} />
        <StatCard label="Resolved by officers" value={resolved} icon={<ShieldAlert className="h-4 w-4" />} tone="info" delay={180} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Requests by module</CardTitle>
              <CardDescription>Watchers and Poll start sending requests in steps 3 and 4.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <StackedBars
              data={byModule}
              keys={[
                { key: "verified", label: "Verified", color: "#10b981" },
                { key: "review", label: "Awaiting review", color: "#f59e0b" },
                { key: "other", label: "Other outcome", color: "#94a3b8" },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Official reference</CardTitle>
              <CardDescription>Version used for every automated check.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            {reference ? (
              <>
                <div className="font-medium">{reference.name}</div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="brand">{reference.version}</Badge>
                  {reference.isSimulated && <Badge tone="warn">Simulated</Badge>}
                </div>
                <dl className="space-y-2 text-muted">
                  <div>
                    <dt className="text-xs uppercase tracking-wide">Published</dt>
                    <dd className="text-fg">{formatDate(reference.publishedAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs uppercase tracking-wide">Coverage</dt>
                    <dd className="text-fg">{reference.coverage}</dd>
                  </div>
                </dl>
                <p className="flex gap-2 rounded-lg bg-warn-soft p-3 text-xs text-warn">
                  <AlertTriangle className="h-4 w-4 shrink-0" /> Official COMELEC reference acquisition is pending legal review.
                </p>
              </>
            ) : (
              <p className="text-muted">No current reference. Requests return &ldquo;Outdated reference&rdquo;.</p>
            )}
          </CardContent>
        </Card>
      </div>
      <Card className="mt-6">
        <CardHeader>
          <div>
            <CardTitle>Automated results and what they mean</CardTitle>
            <CardDescription>Anything other than a single match in the stated locality goes to a Verification Officer.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(STATUS_META) as VerificationStatus[]).map((s) => {
              const n = automated.find(([k]) => k === s)?.[1] ?? 0;
              return (
                <li key={s} className="flex items-start gap-3 rounded-lg border border-border p-3">
                  <Badge tone={STATUS_META[s].tone}>{STATUS_META[s].label}</Badge>
                  <span className="flex-1 text-sm text-muted">{STATUS_META[s].meaning}</span>
                  <span className="text-sm font-medium">{n.toLocaleString()}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs text-muted">
            A missing record never results in an allegation of fraud or ineligibility, and a name match alone does not establish identity. Registration
            checks establish eligibility only, not political affiliation or voting behaviour.
          </p>
        </CardContent>
      </Card>
    </>
  );
}
