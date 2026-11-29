import Link from "next/link";
import { Download, Plus, Copy } from "lucide-react";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { getGeography, getLevels } from "@/lib/machinery";
import { parseFilters, queryRoster } from "@/lib/roster-query";
import { can } from "@/lib/roles";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { PersonnelStatusBadge, VerificationBadge, PERSONNEL_STATUS_LABELS, VERIFICATION_LABELS } from "@/components/status-badges";
import { RosterFilters } from "./filters";
import { cn } from "@/lib/utils";

export const metadata = { title: "Machinery roster" };
const PAGE = 25;

export default async function RosterPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/machinery/roster">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await requireWorkspace(principalId, electionId, "machinery");
  const scope = { principalId, electionId };
  const filters = parseFilters(sp);
  const [rows, levels, geo] = await Promise.all([queryRoster(user, scope, filters), getLevels(scope), getGeography()]);
  const page = Math.max(1, Number(sp.page) || 1);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const slice = rows.slice((page - 1) * PAGE, page * PAGE);
  const base = workspacePath(principalId, electionId, "machinery");

  const qs = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
  const pageHref = (n: number) => {
    const p = new URLSearchParams(qs);
    p.set("page", String(n));
    return `${base}/roster?${p}`;
  };
  const usedCities = new Set(rows.map((r) => r.city).filter(Boolean));

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          {rows.length.toLocaleString()} record{rows.length === 1 ? "" : "s"}
          {filters.leader && rows[0]?.superiorName && <> reporting to {rows[0].superiorName}</>}
        </p>
        <div className="flex gap-2">
          <a href={`${base}/export?${qs}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Download className="h-4 w-4" /> Export CSV
          </a>
          {can(user.role, "machinery", "manage") && (
            <Link href={`${base}/new`} className={buttonVariants({ size: "sm" })}>
              <Plus className="h-4 w-4" /> Register
            </Link>
          )}
        </div>
      </div>
      <RosterFilters
        levels={levels.map((l) => ({ value: l.id, label: l.title }))}
        cities={geo.cities.filter((c) => usedCities.has(c.name) || c.id === filters.city).map((c) => ({ value: c.id, label: c.name }))}
        barangays={geo.barangays.filter((b) => usedCities.has(b.city) || b.id === filters.barangay).map((b) => ({ value: b.id, label: b.name, cityId: b.cityId }))}
        statuses={Object.entries(PERSONNEL_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
        verifications={Object.entries(VERIFICATION_LABELS).map(([value, label]) => ({ value, label }))}
      />
      <Card>
        <Table>
          <THead>
            <tr>
              <TH>Person</TH>
              <TH>Position</TH>
              <TH className="hidden md:table-cell">Reports to</TH>
              <TH className="hidden lg:table-cell">Locality</TH>
              <TH>Status</TH>
              <TH className="hidden sm:table-cell">Verification</TH>
            </tr>
          </THead>
          <TBody>
            {slice.map((r) => (
              <TR key={r.id} className="cursor-pointer">
                <TD>
                  <Link href={`${base}/p/${r.id}`} className="block">
                    <span className="flex items-center gap-1.5 font-medium text-fg hover:text-brand">
                      {r.fullName}
                      {r.duplicateOfId && <Copy className="h-3.5 w-3.5 text-warn" aria-label="Possible duplicate" />}
                    </span>
                    <span className="whitespace-nowrap font-mono text-xs text-muted">{r.machineryId}</span>
                  </Link>
                </TD>
                <TD className="whitespace-nowrap">{r.level}</TD>
                <TD className="hidden text-muted md:table-cell">{r.superiorName ?? "—"}</TD>
                <TD className="hidden text-muted lg:table-cell">
                  {r.barangay ? (
                    <>
                      {r.barangay}
                      <span className="block text-xs">{r.city}</span>
                    </>
                  ) : (
                    "Province-wide"
                  )}
                </TD>
                <TD>
                  <PersonnelStatusBadge status={r.status} />
                </TD>
                <TD className="hidden sm:table-cell">
                  <VerificationBadge status={r.verificationStatus} />
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
        {rows.length === 0 && <p className="p-10 text-center text-sm text-muted">No records match these filters.</p>}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
            <span className="text-muted">
              Page {page} of {pages}
            </span>
            <div className="flex gap-2">
              <Link
                href={pageHref(page - 1)}
                className={cn(buttonVariants({ variant: "secondary", size: "sm" }), page <= 1 && "pointer-events-none opacity-50")}
              >
                Previous
              </Link>
              <Link
                href={pageHref(page + 1)}
                className={cn(buttonVariants({ variant: "secondary", size: "sm" }), page >= pages && "pointer-events-none opacity-50")}
              >
                Next
              </Link>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
