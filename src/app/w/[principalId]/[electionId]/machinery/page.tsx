import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { BadgeCheck, Crown, UserCheck, Users } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { getGeography, getLevels, visiblePersonnelIds } from "@/lib/machinery";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Donut, StackedBars } from "@/components/charts";
import { Badge } from "@/components/ui/badge";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "The Machinery" };

export default async function MachineryOverview({ params }: PageProps<"/w/[principalId]/[electionId]/machinery">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "machinery");
  const scope = { principalId, electionId };
  const db = await getDb();
  const visible = await visiblePersonnelIds(user, scope);
  const [levels, geo, allRows, imports] = await Promise.all([
    getLevels(scope),
    getGeography(),
    db
      .select({
        id: schema.personnel.id,
        levelId: schema.personnel.levelId,
        status: schema.personnel.status,
        verificationStatus: schema.personnel.verificationStatus,
        barangayId: schema.personnel.barangayId,
      })
      .from(schema.personnel)
      .where(and(eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId))),
    db
      .select()
      .from(schema.importBatches)
      .where(and(eq(schema.importBatches.principalId, principalId), eq(schema.importBatches.electionId, electionId), eq(schema.importBatches.module, "machinery")))
      .orderBy(desc(schema.importBatches.createdAt))
      .limit(5),
  ]);
  const rows = visible ? allRows.filter((r) => visible.has(r.id)) : allRows;
  const live = rows.filter((r) => r.status !== "rejected");
  const leadership = new Set(levels.filter((l) => l.isLeadership).map((l) => l.id));
  const coordinatorLevels = new Set(levels.filter((l) => l.isLeadership && /coordinator|manager/i.test(l.title)).map((l) => l.id));
  const coordinators = live.filter((r) => coordinatorLevels.has(r.levelId)).length;
  const leaders = live.filter((r) => leadership.has(r.levelId) && !coordinatorLevels.has(r.levelId)).length;
  const active = live.filter((r) => r.status === "active").length;
  const verified = live.filter((r) => r.verificationStatus === "verified").length;
  const pending = live.filter((r) => r.verificationStatus === "pending").length;
  const review = live.length - verified - pending;
  const pct = (n: number) => (live.length ? `${Math.round((n / live.length) * 100)}%` : "0%");

  const barangayCity = new Map(geo.barangays.map((b) => [b.id, b.city]));
  const byCity = new Map<string, { name: string; active: number; pending: number; inactive: number }>();
  for (const r of live) {
    const city = (r.barangayId && barangayCity.get(r.barangayId)) || "Province-wide";
    const short = city.replace(/^City of /, "");
    const entry = byCity.get(short) ?? { name: short, active: 0, pending: 0, inactive: 0 };
    if (r.status === "active") entry.active++;
    else if (r.status === "pending_review") entry.pending++;
    else entry.inactive++;
    byCity.set(short, entry);
  }

  const levelCounts = levels.map((l) => ({ ...l, n: live.filter((r) => r.levelId === l.id).length }));
  const base = workspacePath(principalId, electionId, "machinery");

  return (
    <>
      {visible && (
        <div className="mb-6 rounded-lg border border-info/30 bg-info-soft px-4 py-3 text-sm text-info">
          You are seeing the {visible.size.toLocaleString()} records under your responsibility only.
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Registered personnel" value={live.length} icon={<Users className="h-4 w-4" />} hint={`${active.toLocaleString()} active`} />
        <StatCard label="Coordinators" value={coordinators} icon={<Crown className="h-4 w-4" />} tone="info" delay={60} hint="Manager, area and barangay" />
        <StatCard label="Leaders / liders" value={leaders} icon={<UserCheck className="h-4 w-4" />} tone="warn" delay={120} hint="Purok and other leaders" />
        <StatCard
          label="Verified"
          value={pct(verified)}
          icon={<BadgeCheck className="h-4 w-4" />}
          tone="ok"
          delay={180}
          hint={`${verified.toLocaleString()} verified · ${pending} pending · ${review} in review`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Personnel by city or municipality</CardTitle>
              <CardDescription>Records by administrative status.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <StackedBars
              data={Array.from(byCity.values())}
              keys={[
                { key: "active", label: "Active", color: "#6366f1" },
                { key: "pending", label: "Pending review", color: "#f59e0b" },
                { key: "inactive", label: "Inactive", color: "#94a3b8" },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Voter-registration verification</CardTitle>
              <CardDescription>Eligibility checks only, never proof of support.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Donut
              data={[
                { name: "Verified", value: verified, color: "#10b981" },
                { name: "Pending", value: pending, color: "#94a3b8" },
                { name: "In review", value: review, color: "#f59e0b" },
              ]}
            />
            <ul className="mt-2 space-y-1 text-sm">
              {[
                ["Verified", verified, "bg-emerald-500"],
                ["Pending", pending, "bg-slate-400"],
                ["In review", review, "bg-amber-500"],
              ].map(([label, n, color]) => (
                <li key={label as string} className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${color}`} />
                  <span className="flex-1 text-muted">{label}</span>
                  <span className="font-medium">
                    {(n as number).toLocaleString()} <span className="text-muted">({pct(n as number)})</span>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Hierarchy</CardTitle>
              <CardDescription>Configured levels and how many people sit at each.</CardDescription>
            </div>
            <Link href={`${base}/tree`} className="text-sm font-medium text-brand hover:underline">
              Open tree
            </Link>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {levelCounts.map((l, i) => (
                <li key={l.id} className="flex items-center gap-3">
                  <span className="w-5 text-right font-mono text-xs text-muted">{l.rank}</span>
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-sm">
                      <span style={{ paddingLeft: i * 10 }}>{l.title}</span>
                      <span className="font-medium">{l.n.toLocaleString()}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-surface-2">
                      <div
                        className="h-1.5 rounded-full bg-brand"
                        style={{ width: `${Math.max(2, (l.n / Math.max(1, ...levelCounts.map((x) => x.n))) * 100)}%` }}
                      />
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Recent imports</CardTitle>
              <CardDescription>Bulk Excel and CSV uploads.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {imports.length === 0 ? (
              <p className="text-sm text-muted">No imports yet.</p>
            ) : (
              <ul className="space-y-3">
                {imports.map((b) => (
                  <li key={b.id} className="rounded-lg border border-border p-3">
                    <div className="truncate text-sm font-medium">{b.fileName}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                      {b.importedRows} imported
                      {b.flaggedDuplicates > 0 && <Badge tone="warn">{b.flaggedDuplicates} possible duplicates</Badge>}
                      <span>· {timeAgo(b.createdAt)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
