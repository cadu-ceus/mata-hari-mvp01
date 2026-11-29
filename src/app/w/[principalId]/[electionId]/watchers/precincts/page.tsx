import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { Download, Upload } from "lucide-react";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { getClusters, loadWatchersModule } from "@/lib/watchers";
import { ACTIVE_APPOINTMENT } from "@/lib/watcher-logic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { QueryFilters } from "@/components/query-filters";
import { Pager, pageHref, paginate } from "@/components/pager";
import { AppointmentBadge } from "@/components/watcher-badges";
import { formatDate, timeAgo } from "@/lib/utils";
import { DecisionButtons } from "../../approvals/decision-buttons";

export const metadata = { title: "Precinct reference" };

export default async function PrecinctsPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/watchers/precincts">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await requireWorkspace(principalId, electionId, "watchers");
  const scope = { principalId, electionId };
  const { versions, current, clusters, watchers, appointments } = await loadWatchersModule(scope);
  const base = workspacePath(principalId, electionId, "watchers");
  const approve = can(user.role, "watchers", "approve");
  const db = await getDb();

  // Diff each pending version against the current one so the reviewer sees what changes.
  const pending = versions.filter((v) => v.status === "pending");
  const currentCodes = new Map(clusters.map((c) => [c.clusterCode, c]));
  const diffs = await Promise.all(
    pending.map(async (v) => {
      const rows = await getClusters(scope, v.id);
      const codes = new Set(rows.map((r) => r.clusterCode));
      const added = rows.filter((r) => !currentCodes.has(r.clusterCode)).map((r) => r.clusterCode);
      const removed = clusters.filter((c) => !codes.has(c.clusterCode)).map((c) => c.clusterCode);
      const changed = rows.filter((r) => {
        const c = currentCodes.get(r.clusterCode);
        return c && (c.registeredVoters !== r.registeredVoters || c.establishedPrecincts.join() !== r.establishedPrecincts.join() || c.votingCenter !== r.votingCenter);
      }).length;
      const affected = appointments.filter((a) => ACTIVE_APPOINTMENT.includes(a.status) && removed.includes(a.clusterCode)).length;
      const [req] = await db
        .select({ id: schema.approvalRequests.id })
        .from(schema.approvalRequests)
        .where(
          and(
            eq(schema.approvalRequests.principalId, principalId),
            eq(schema.approvalRequests.entityType, "precinct_version"),
            eq(schema.approvalRequests.entityId, v.id),
            eq(schema.approvalRequests.status, "pending"),
          ),
        )
        .limit(1);
      return { v, added, removed, changed, affected, requestId: req?.id };
    }),
  );

  // Current reference table with coverage.
  const name = new Map(watchers.map((w) => [w.id, w.fullName]));
  const live = appointments.filter((a) => ACTIVE_APPOINTMENT.includes(a.status));
  const q = typeof sp.q === "string" ? sp.q.toLowerCase() : "";
  const city = typeof sp.city === "string" ? sp.city : "";
  const barangay = typeof sp.barangay === "string" ? sp.barangay : "";
  const coverage = typeof sp.coverage === "string" ? sp.coverage : "";
  const rows = clusters
    .map((c) => ({ ...c, appts: live.filter((a) => a.clusterId === c.id) }))
    .filter((c) => (!city || c.cityId === city) && (!barangay || c.barangayId === barangay))
    .filter((c) => !q || `${c.clusterCode} ${c.votingCenter} ${c.establishedPrecincts.join(" ")}`.toLowerCase().includes(q))
    .filter((c) => !coverage || (coverage === "open" ? !c.appts.some((a) => a.capacity === "watcher") : c.appts.some((a) => a.capacity === "watcher")));
  const { page, pages, slice } = paginate(rows, sp.page, 30);
  const cities = Array.from(new Map(clusters.map((c) => [c.cityId, c.city])).entries()).filter(([id]) => id);
  const barangays = Array.from(new Map(clusters.map((c) => [c.barangayId, { name: c.barangay, city: c.cityId }])).entries()).filter(([id]) => id);

  return (
    <div className="space-y-6">
      {diffs.map(({ v, added, removed, changed, affected, requestId }) => (
        <Card key={v.id} className="border-info/40">
          <CardHeader>
            <div>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {v.label} <Badge tone="info">Awaiting validation</Badge>
              </CardTitle>
              <CardDescription>
                {v.publicationVersion} · reference date {formatDate(v.referenceDate)} · imported {timeAgo(v.createdAt)} from {v.fileName}
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 text-sm sm:grid-cols-4">
              <div className="rounded-lg bg-surface-2 p-3">
                <div className="text-muted">Clustered precincts</div>
                <div className="text-lg font-semibold">{v.clusterCount}</div>
              </div>
              <div className="rounded-lg bg-surface-2 p-3">
                <div className="text-muted">Added</div>
                <div className="text-lg font-semibold">{added.length}</div>
                <div className="truncate text-xs text-muted">{added.join(", ")}</div>
              </div>
              <div className="rounded-lg bg-surface-2 p-3">
                <div className="text-muted">Removed or merged</div>
                <div className="text-lg font-semibold">{removed.length}</div>
                <div className="truncate text-xs text-muted">{removed.join(", ")}</div>
              </div>
              <div className="rounded-lg bg-surface-2 p-3">
                <div className="text-muted">Changed</div>
                <div className="text-lg font-semibold">{changed}</div>
                <div className="text-xs text-muted">voter counts or precinct lists</div>
              </div>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <p className="flex-1 text-sm text-muted">
                Check voting centers, polling places and precinct IDs against the official publication. On approval, appointments are re-linked by cluster code
                {affected ? (
                  <>
                    ; <b className="text-warn">{affected} appointment{affected === 1 ? "" : "s"}</b> point to removed clusters and will need a new polling place
                  </>
                ) : null}
                .
              </p>
              {approve && requestId ? <DecisionButtons principalId={principalId} electionId={electionId} requestId={requestId} /> : <Badge>View only</Badge>}
            </div>
          </CardContent>
        </Card>
      ))}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">{current ? current.label : "No approved reference"}</h2>
          {current && (
            <p className="text-sm text-muted">
              {current.publicationVersion} · {current.votingCenterCount} voting centers · {current.clusterCount} clustered precincts · {current.precinctCount} established
              precincts · {current.registeredVoters.toLocaleString()} registered voters (aggregate)
              {current.isSimulated && <Badge tone="warn" className="ml-2">Simulated</Badge>}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <a href={`${base}/export?report=precincts`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Download className="h-4 w-4" /> Precinct master list
          </a>
          {approve && (
            <Link href={`${base}/precincts/import`} className={buttonVariants({ size: "sm" })}>
              <Upload className="h-4 w-4" /> Import new version
            </Link>
          )}
        </div>
      </div>

      <QueryFilters
        placeholder="Search cluster, voting center or precinct"
        selects={[
          { name: "city", label: "All cities", options: cities.map(([id, n]) => ({ value: id!, label: n })) },
          { name: "barangay", label: "All barangays", dependsOn: "city", options: barangays.map(([id, b]) => ({ value: id!, label: b.name, parent: b.city })) },
          {
            name: "coverage",
            label: "Any coverage",
            options: [
              { value: "open", label: "No watcher yet" },
              { value: "covered", label: "Has a watcher" },
            ],
          },
        ]}
      />
      <Card>
        <Table>
          <THead>
            <tr>
              <TH>Clustered precinct</TH>
              <TH>Voting center / polling place</TH>
              <TH className="hidden lg:table-cell">Established precincts</TH>
              <TH className="hidden sm:table-cell text-right">Voters</TH>
              <TH>Watcher</TH>
            </tr>
          </THead>
          <TBody>
            {slice.map((c) => {
              const main = c.appts.find((a) => a.capacity === "watcher");
              const sub = c.appts.find((a) => a.capacity === "substitute");
              return (
                <TR key={c.id}>
                  <TD className="whitespace-nowrap font-mono text-xs">{c.clusterCode}</TD>
                  <TD>
                    <div className="font-medium">{c.votingCenter}</div>
                    <div className="text-xs text-muted">
                      {c.pollingPlace} · {c.barangay}, {c.city.replace(/^City of /, "")}
                    </div>
                  </TD>
                  <TD className="hidden font-mono text-xs text-muted lg:table-cell">{c.establishedPrecincts.join(", ")}</TD>
                  <TD className="hidden text-right sm:table-cell">{c.registeredVoters.toLocaleString()}</TD>
                  <TD>
                    {main ? (
                      <div className="space-y-1">
                        <Link href={`${base}/registry/${main.watcherId}`} className="block text-sm hover:text-brand">
                          {name.get(main.watcherId)}
                        </Link>
                        <AppointmentBadge status={main.status} />
                        {sub && <div className="text-xs text-muted">Substitute: {name.get(sub.watcherId)}</div>}
                      </div>
                    ) : (
                      <span className="text-xs text-muted">No watcher</span>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
        {rows.length === 0 && <p className="p-10 text-center text-sm text-muted">No clustered precincts match.</p>}
        <Pager page={page} pages={pages} href={pageHref(`${base}/precincts`, sp)} />
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Version history</CardTitle>
            <CardDescription>Each import is kept as a separate, version-controlled record for this election.</CardDescription>
          </div>
        </CardHeader>
        <Table>
          <THead>
            <tr>
              <TH>Version</TH>
              <TH className="hidden sm:table-cell">Publication</TH>
              <TH className="hidden md:table-cell">Clusters</TH>
              <TH>Status</TH>
            </tr>
          </THead>
          <TBody>
            {versions.map((v) => (
              <TR key={v.id}>
                <TD>
                  <div className="font-medium">{v.label}</div>
                  <div className="text-xs text-muted">{v.source}</div>
                </TD>
                <TD className="hidden whitespace-nowrap sm:table-cell">
                  {v.publicationVersion}
                  <div className="text-xs text-muted">{formatDate(v.referenceDate)}</div>
                </TD>
                <TD className="hidden md:table-cell">{v.clusterCount}</TD>
                <TD>
                  {v.isCurrent ? (
                    <Badge tone="ok">Current</Badge>
                  ) : v.status === "pending" ? (
                    <Badge tone="info">Awaiting validation</Badge>
                  ) : v.status === "rejected" ? (
                    <Badge tone="bad">Not adopted</Badge>
                  ) : (
                    <Badge>Superseded</Badge>
                  )}
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </div>
  );
}
