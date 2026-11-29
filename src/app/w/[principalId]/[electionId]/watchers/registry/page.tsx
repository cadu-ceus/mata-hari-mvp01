import Link from "next/link";
import { Copy, Download, Plus } from "lucide-react";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { buildRegistry, loadWatchersModule, parseRegistryFilters } from "@/lib/watchers";
import { APPOINTMENT_STATUS_META, QUALIFICATION_META } from "@/lib/watcher-logic";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { QueryFilters } from "@/components/query-filters";
import { Pager, pageHref, paginate } from "@/components/pager";
import { PERSONNEL_STATUS_LABELS, PersonnelStatusBadge, VERIFICATION_LABELS, VerificationBadge } from "@/components/status-badges";
import { AppointmentBadge, QualificationBadge } from "@/components/watcher-badges";

export const metadata = { title: "Watcher registry" };

export default async function RegistryPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/watchers/registry">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await requireWorkspace(principalId, electionId, "watchers");
  const data = await loadWatchersModule({ principalId, electionId });
  const filters = parseRegistryFilters(sp);
  const rows = buildRegistry(data, filters);
  const { page, pages, slice } = paginate(rows, sp.page, 25);
  const base = workspacePath(principalId, electionId, "watchers");
  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
  const usedCities = new Set(data.watchers.map((w) => w.barangayId));
  const barangays = data.geo.barangays.filter((b) => usedCities.has(b.id));
  const cities = Array.from(new Map(barangays.map((b) => [b.cityId, b.city])).entries());

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          {rows.length.toLocaleString()} watcher{rows.length === 1 ? "" : "s"}
        </p>
        <div className="flex gap-2">
          <a href={`${base}/export?report=watchers&${qs}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Download className="h-4 w-4" /> Export CSV
          </a>
          {can(user.role, "watchers", "manage") && (
            <Link href={`${base}/new`} className={buttonVariants({ size: "sm" })}>
              <Plus className="h-4 w-4" /> Register
            </Link>
          )}
        </div>
      </div>
      <QueryFilters
        placeholder="Search name, Watcher ID or mobile"
        selects={[
          { name: "city", label: "All cities", options: cities.map(([id, n]) => ({ value: id!, label: n })) },
          { name: "barangay", label: "All barangays", dependsOn: "city", options: barangays.map((b) => ({ value: b.id, label: b.name, parent: b.cityId })) },
          { name: "status", label: "Any status", options: Object.entries(PERSONNEL_STATUS_LABELS).map(([value, label]) => ({ value, label })) },
          { name: "verification", label: "Any verification", options: Object.entries(VERIFICATION_LABELS).map(([value, label]) => ({ value, label })) },
          { name: "qualification", label: "Any qualification", options: Object.entries(QUALIFICATION_META).map(([value, m]) => ({ value, label: m.label })) },
          {
            name: "appointment",
            label: "Any appointment",
            options: [{ value: "none", label: "Not appointed" }, ...(["assigned", "pending_review", "incomplete", "confirmed"] as const).map((s) => ({ value: s, label: APPOINTMENT_STATUS_META[s].label }))],
          },
        ]}
      />
      <Card>
        <Table>
          <THead>
            <tr>
              <TH>Watcher</TH>
              <TH className="hidden lg:table-cell">Registered in</TH>
              <TH className="hidden md:table-cell">Assignment</TH>
              <TH>Status</TH>
              <TH className="hidden sm:table-cell">Registration</TH>
              <TH className="hidden xl:table-cell">Qualification</TH>
            </tr>
          </THead>
          <TBody>
            {slice.map((w) => (
              <TR key={w.id}>
                <TD>
                  <Link href={`${base}/registry/${w.id}`} className="block">
                    <span className="flex items-center gap-1.5 font-medium text-fg hover:text-brand">
                      {w.fullName}
                      {w.duplicateOfId && <Copy className="h-3.5 w-3.5 text-warn" aria-label="Possible duplicate" />}
                    </span>
                    <span className="whitespace-nowrap font-mono text-xs text-muted">{w.watcherId}</span>
                  </Link>
                </TD>
                <TD className="hidden text-muted lg:table-cell">
                  {w.barangay}
                  <span className="block text-xs">{w.city}</span>
                </TD>
                <TD className="hidden md:table-cell">
                  {w.appointment ? (
                    <div className="space-y-1">
                      <div className="text-xs text-muted">{w.assignment}</div>
                      <AppointmentBadge status={w.appointment.status} />
                    </div>
                  ) : (
                    <span className="text-xs text-muted">Not appointed</span>
                  )}
                </TD>
                <TD>
                  <PersonnelStatusBadge status={w.status} />
                </TD>
                <TD className="hidden sm:table-cell">
                  <VerificationBadge status={w.verificationStatus} />
                </TD>
                <TD className="hidden xl:table-cell">
                  <QualificationBadge status={w.qualificationStatus} />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {rows.length === 0 && <p className="p-10 text-center text-sm text-muted">No watchers match these filters.</p>}
        <Pager page={page} pages={pages} href={pageHref(`${base}/registry`, sp)} />
      </Card>
    </>
  );
}
