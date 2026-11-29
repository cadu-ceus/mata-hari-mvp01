import Link from "next/link";
import { AlertTriangle, BadgeCheck, FileCheck2, MapPinned, Users } from "lucide-react";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { loadWatchersModule } from "@/lib/watchers";
import { ACTIVE_APPOINTMENT, APPOINTMENT_STATUS_META, EXCEPTION_META } from "@/lib/watcher-logic";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Donut, StackedBars } from "@/components/charts";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "The Watchers" };

export default async function WatchersOverview({ params }: PageProps<"/w/[principalId]/[electionId]/watchers">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "watchers");
  const { current, versions, clusters, watchers, appointments, exceptions } = await loadWatchersModule({ principalId, electionId });
  const base = workspacePath(principalId, electionId, "watchers");

  const registered = watchers.filter((w) => w.status !== "rejected");
  const verified = registered.filter((w) => w.verificationStatus === "verified").length;
  const live = appointments.filter((a) => ACTIVE_APPOINTMENT.includes(a.status));
  const byStatus = (s: keyof typeof APPOINTMENT_STATUS_META) => live.filter((a) => a.status === s).length;
  const confirmed = byStatus("confirmed");
  const covered = new Set(live.filter((a) => a.capacity === "watcher" && a.clusterId).map((a) => a.clusterId));
  const coveredConfirmed = new Set(live.filter((a) => a.capacity === "watcher" && a.status === "confirmed" && a.clusterId).map((a) => a.clusterId));
  const pendingVersion = versions.find((v) => v.status === "pending");

  const byCity = new Map<string, { name: string; confirmed: number; inProgress: number; open: number }>();
  for (const c of clusters) {
    const name = c.city.replace(/^City of /, "") || "Unassigned";
    const e = byCity.get(name) ?? { name, confirmed: 0, inProgress: 0, open: 0 };
    if (coveredConfirmed.has(c.id)) e.confirmed++;
    else if (covered.has(c.id)) e.inProgress++;
    else e.open++;
    byCity.set(name, e);
  }
  const exceptionCounts = Object.entries(
    exceptions.reduce<Record<string, number>>((m, e) => ({ ...m, [e.type]: (m[e.type] ?? 0) + 1 }), {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <>
      {pendingVersion && (
        <div className="mb-6 flex flex-col gap-2 rounded-lg border border-info/30 bg-info-soft px-4 py-3 text-sm text-info sm:flex-row sm:items-center">
          <span className="flex-1">
            <b>{pendingVersion.label}</b> is waiting for human validation before it replaces the current precinct reference.
          </span>
          <Link href={`${base}/precincts`} className="font-medium underline">
            Review reference
          </Link>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Official clustered precincts" value={clusters.length} icon={<MapPinned className="h-4 w-4" />} hint={current ? `${current.publicationVersion}, ${current.votingCenterCount} voting centers` : "No approved reference"} />
        <StatCard label="Registered watchers" value={registered.length} icon={<Users className="h-4 w-4" />} tone="info" delay={60} hint={`${registered.filter((w) => w.status === "pending_review").length} awaiting review`} />
        <StatCard
          label="Confirmed appointments"
          value={confirmed}
          icon={<FileCheck2 className="h-4 w-4" />}
          tone="ok"
          delay={120}
          hint={`${coveredConfirmed.size} of ${clusters.length} polling places fully documented`}
        />
        <StatCard label="Verified voter registration" value={verified} icon={<BadgeCheck className="h-4 w-4" />} tone="warn" delay={180} hint={`${registered.length - verified} not yet verified or in review`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Polling-place coverage by city or municipality</CardTitle>
              <CardDescription>Clustered precincts with a confirmed watcher, one in progress, or none yet.</CardDescription>
            </div>
            <Link href={`${base}/appointments`} className="text-sm font-medium text-brand hover:underline">
              Open matrix
            </Link>
          </CardHeader>
          <CardContent>
            <StackedBars
              data={Array.from(byCity.values())}
              keys={[
                { key: "confirmed", label: "Confirmed", color: "#10b981" },
                { key: "inProgress", label: "In progress", color: "#6366f1" },
                { key: "open", label: "No watcher", color: "#cbd5e1" },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Appointment status</CardTitle>
              <CardDescription>Documentation and human confirmation.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Donut
              data={(["confirmed", "pending_review", "incomplete", "assigned"] as const).map((s) => ({
                name: APPOINTMENT_STATUS_META[s].label,
                value: byStatus(s),
                color: APPOINTMENT_STATUS_META[s].color,
              }))}
            />
            <ul className="mt-2 space-y-1 text-sm">
              {(["confirmed", "pending_review", "incomplete", "assigned"] as const).map((s) => (
                <li key={s} className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: APPOINTMENT_STATUS_META[s].color }} />
                  <span className="flex-1 text-muted">{APPOINTMENT_STATUS_META[s].label}</span>
                  <span className="font-medium">{byStatus(s)}</span>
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
              <CardTitle>Exceptions</CardTitle>
              <CardDescription>Conflicting or unresolved records, checked against this election&apos;s rules.</CardDescription>
            </div>
            <Link href={`${base}/exceptions`} className="text-sm font-medium text-brand hover:underline">
              View all
            </Link>
          </CardHeader>
          <CardContent>
            {exceptionCounts.length === 0 ? (
              <p className="text-sm text-muted">No exceptions. Every appointment passes the configured checks.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {exceptionCounts.map(([type, n]) => (
                  <li key={type}>
                    <Link href={`${base}/exceptions?type=${type}`} className="flex items-center gap-3 rounded-lg border border-border p-3 transition hover:bg-surface-2">
                      <AlertTriangle className={exceptions.some((e) => e.type === type && e.severity === "high") ? "h-4 w-4 text-bad" : "h-4 w-4 text-warn"} />
                      <span className="flex-1 text-sm">{EXCEPTION_META[type as keyof typeof EXCEPTION_META].label}</span>
                      <Badge tone="neutral">{n}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Precinct reference</CardTitle>
              <CardDescription>Version-controlled per election.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {current ? (
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Current</dt>
                  <dd className="text-right font-medium">{current.label}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Publication</dt>
                  <dd>{current.publicationVersion}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Reference date</dt>
                  <dd>{formatDate(current.referenceDate)}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Registered voters</dt>
                  <dd>{current.registeredVoters.toLocaleString()}</dd>
                </div>
                {current.isSimulated && <Badge tone="warn">Simulated, not official COMELEC data</Badge>}
              </dl>
            ) : (
              <p className="text-sm text-muted">No precinct reference has been approved for this election yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
      <p className="mt-6 text-xs text-muted">All figures are illustrative, not actual COMELEC or watcher data.</p>
    </>
  );
}
