import Link from "next/link";
import { AlertTriangle, Download } from "lucide-react";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { loadWatchersModule } from "@/lib/watchers";
import { ACTIVE_APPOINTMENT, APPOINTMENT_STATUS_META } from "@/lib/watcher-logic";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { QueryFilters } from "@/components/query-filters";
import { Pager, pageHref, paginate } from "@/components/pager";
import { AppointmentBadge } from "@/components/watcher-badges";
import { VerificationBadge } from "@/components/status-badges";

export const metadata = { title: "Appointment matrix" };

export default async function AppointmentsPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/watchers/appointments">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  await requireWorkspace(principalId, electionId, "watchers");
  const { clusters, watchers, appointments, exceptions } = await loadWatchersModule({ principalId, electionId });
  const base = workspacePath(principalId, electionId, "watchers");
  const byId = new Map(watchers.map((w) => [w.id, w]));
  const live = appointments.filter((a) => ACTIVE_APPOINTMENT.includes(a.status));
  const flagged = new Set(exceptions.flatMap((e) => e.appointmentIds));
  const stale = live.filter((a) => !a.clusterId || !clusters.some((c) => c.id === a.clusterId));

  const str = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const q = str("q").toLowerCase();
  const rows = clusters
    .map((c) => {
      const here = live.filter((a) => a.clusterId === c.id);
      return { c, watcher: here.filter((a) => a.capacity === "watcher"), substitute: here.filter((a) => a.capacity === "substitute") };
    })
    .filter(({ c }) => !str("city") || c.cityId === str("city"))
    .filter(({ c, watcher, substitute }) => {
      if (!q) return true;
      const names = [...watcher, ...substitute].map((a) => byId.get(a.watcherId)?.fullName ?? "").join(" ");
      return `${c.clusterCode} ${c.votingCenter} ${names}`.toLowerCase().includes(q);
    })
    .filter(({ watcher }) => {
      const s = str("status");
      if (!s) return true;
      if (s === "open") return watcher.length === 0;
      return watcher.some((a) => a.status === s);
    });
  const { page, pages, slice } = paginate(rows, sp.page, 30);
  const cities = Array.from(new Map(clusters.map((c) => [c.cityId, c.city])).entries()).filter(([id]) => id);

  const cell = (list: typeof live) =>
    list.length === 0 ? (
      <span className="text-xs text-muted">—</span>
    ) : (
      <div className="space-y-2">
        {list.map((a) => {
          const w = byId.get(a.watcherId);
          return (
            <div key={a.id}>
              <Link href={`${base}/registry/${a.watcherId}`} className="flex items-center gap-1 text-sm font-medium hover:text-brand">
                {w?.fullName}
                {flagged.has(a.id) && <AlertTriangle className="h-3.5 w-3.5 text-warn" aria-label="Has exceptions" />}
              </Link>
              <div className="mt-1 flex flex-wrap gap-1">
                <AppointmentBadge status={a.status} />
                {w && w.verificationStatus !== "verified" && <VerificationBadge status={w.verificationStatus} />}
              </div>
            </div>
          );
        })}
      </div>
    );

  return (
    <>
      {stale.length > 0 && (
        <div className="mb-4 rounded-lg border border-bad/30 bg-bad-soft px-4 py-3 text-sm text-bad">
          {stale.length} appointment{stale.length === 1 ? "" : "s"} point to clustered precincts that are not in the current reference.{" "}
          <Link href={`${base}/exceptions?type=stale_reference`} className="font-medium underline">
            Re-assign them
          </Link>
        </div>
      )}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          {rows.length} polling place{rows.length === 1 ? "" : "s"} · {live.filter((a) => a.status === "confirmed").length} confirmed appointments
        </p>
        <a href={`${base}/export?report=appointments`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Download className="h-4 w-4" /> Appointment matrix
        </a>
      </div>
      <QueryFilters
        placeholder="Search cluster, voting center or watcher"
        selects={[
          { name: "city", label: "All cities", options: cities.map(([id, n]) => ({ value: id!, label: n })) },
          {
            name: "status",
            label: "Any status",
            options: [{ value: "open", label: "No watcher yet" }, ...(["confirmed", "pending_review", "incomplete", "assigned"] as const).map((s) => ({ value: s, label: APPOINTMENT_STATUS_META[s].label }))],
          },
        ]}
      />
      <Card>
        <Table>
          <THead>
            <tr>
              <TH>Polling place</TH>
              <TH>Watcher</TH>
              <TH className="hidden sm:table-cell">Substitute</TH>
            </tr>
          </THead>
          <TBody>
            {slice.map(({ c, watcher, substitute }) => (
              <TR key={c.id}>
                <TD>
                  <div className="font-mono text-xs text-muted">{c.clusterCode}</div>
                  <div className="font-medium">{c.votingCenter}</div>
                  <div className="text-xs text-muted">
                    {c.pollingPlace} · {c.barangay}, {c.city.replace(/^City of /, "")} · {c.registeredVoters.toLocaleString()} voters
                  </div>
                </TD>
                <TD>{cell(watcher)}</TD>
                <TD className="hidden sm:table-cell">{cell(substitute)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {rows.length === 0 && <p className="p-10 text-center text-sm text-muted">No polling places match.</p>}
        <Pager page={page} pages={pages} href={pageHref(`${base}/appointments`, sp)} />
      </Card>
    </>
  );
}
