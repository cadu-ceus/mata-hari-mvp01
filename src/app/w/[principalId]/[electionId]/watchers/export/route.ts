import { NextResponse, type NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { logAudit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { buildRegistry, loadWatchersModule, parseRegistryFilters } from "@/lib/watchers";
import { ACTIVE_APPOINTMENT, APPOINTMENT_STATUS_META, AUTO_REQUIREMENT, EXCEPTION_META, PRECINCT_COLUMNS, missingDocumentItems, unmetRequirements } from "@/lib/watcher-logic";

const REPORTS = ["precincts", "watchers", "appointments", "qualification", "documentation", "exceptions"] as const;
type Report = (typeof REPORTS)[number];

export async function GET(request: NextRequest, ctx: RouteContext<"/w/[principalId]/[electionId]/watchers/export">) {
  const { principalId, electionId } = await ctx.params;
  const { user, principal } = await requireWorkspace(principalId, electionId, "watchers");
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const report = (REPORTS as readonly string[]).includes(sp.report) ? (sp.report as Report) : "watchers";
  const data = await loadWatchersModule({ principalId, electionId });
  const { clusters, rules, current, exceptions } = data;
  const clusterById = new Map(clusters.map((c) => [c.id, c]));
  const watcherById = new Map(data.watchers.map((w) => [w.id, w]));
  const live = data.appointments.filter((a) => ACTIVE_APPOINTMENT.includes(a.status));
  const place = (clusterId: string | null, code: string) => {
    const c = clusterId ? clusterById.get(clusterId) : undefined;
    return c ? [c.clusterCode, c.votingCenter, c.pollingPlace, c.barangay, c.city] : [code, "Not in current reference", "", "", ""];
  };

  let table: unknown[][];
  let count: number;
  if (report === "precincts") {
    table = [
      [...PRECINCT_COLUMNS, "Reference version", "Publication", "Last verified"],
      ...clusters.map((c) => [
        c.votingCenterCode,
        c.votingCenter,
        c.address,
        c.barangay,
        c.city,
        c.clusterCode,
        c.pollingPlace,
        c.establishedPrecincts.join(" "),
        c.registeredVoters,
        current?.label,
        current?.publicationVersion,
        c.lastVerifiedAt?.toISOString().slice(0, 10),
      ]),
    ];
    count = clusters.length;
  } else if (report === "watchers") {
    const rows = buildRegistry(data, parseRegistryFilters(sp));
    table = [
      ["Watcher ID", "Full name", "Mobile", "Email", "Appointing entity", "Barangay", "City/Municipality", "Status", "Registration verification", "Qualification", "Training", "Appointment", "Assignment", "Consent recorded"],
      ...rows.map((w) => [
        w.watcherId,
        w.fullName,
        w.mobile,
        w.email,
        w.appointingEntity,
        w.barangay,
        w.city,
        w.status,
        w.verificationStatus,
        w.qualificationStatus,
        w.trainingStatus,
        w.appointment ? APPOINTMENT_STATUS_META[w.appointment.status].label : "",
        w.assignment,
        w.consentRecorded ? "yes" : "no",
      ]),
    ];
    count = rows.length;
  } else if (report === "appointments") {
    table = [
      ["Clustered precinct", "Voting center", "Polling place", "Barangay", "City/Municipality", "Capacity", "Watcher ID", "Watcher", "Appointment status", "Registration verification", "Qualification", "Confirmed at"],
      ...live.map((a) => {
        const w = watcherById.get(a.watcherId);
        return [...place(a.clusterId, a.clusterCode), a.capacity, w?.watcherId, w?.fullName, a.status, w?.verificationStatus, w?.qualificationStatus, a.confirmedAt?.toISOString()];
      }),
    ];
    count = live.length;
  } else if (report === "qualification") {
    const reqs = rules.requirements;
    const active = data.watchers.filter((w) => w.status === "active");
    table = [
      ["Watcher ID", "Full name", ...reqs.map((r) => r.label), "Qualification", "Unmet required items", "Note"],
      ...active.map((w) => [
        w.watcherId,
        w.fullName,
        ...reqs.map((r) => ((r.key === AUTO_REQUIREMENT ? w.verificationStatus === "verified" : w.qualification[r.key]) ? "yes" : "no")),
        w.qualificationStatus,
        unmetRequirements(w, reqs, rules.requireVerifiedRegistration)
          .map((u) => u.label)
          .join("; "),
        w.qualificationNote,
      ]),
    ];
    count = active.length;
  } else if (report === "documentation") {
    const db = await getDb();
    const docs = await db
      .select({ id: schema.documents.id, fileName: schema.documents.fileName, createdAt: schema.documents.createdAt })
      .from(schema.documents)
      .where(and(eq(schema.documents.principalId, principalId), eq(schema.documents.electionId, electionId), eq(schema.documents.module, "watchers")));
    const docById = new Map(docs.map((d) => [d.id, d]));
    table = [
      ["Watcher ID", "Watcher", "Clustered precinct", "Documentation status", "Document", "Uploaded", "Missing items", "Review note"],
      ...live.map((a) => {
        const w = watcherById.get(a.watcherId);
        const d = a.documentId ? docById.get(a.documentId) : undefined;
        return [
          w?.watcherId,
          w?.fullName,
          a.clusterCode,
          a.status === "confirmed" ? "Signed and confirmed" : a.status === "pending_review" ? "Signed, pending review" : a.status === "incomplete" ? "Incomplete" : "No document",
          d?.fileName,
          d?.createdAt.toISOString(),
          a.documentId ? missingDocumentItems(a.documentChecklist).join("; ") : "Signed appointment document",
          a.reviewNote,
        ];
      }),
    ];
    count = live.length;
  } else {
    table = [
      ["Severity", "Type", "Issue", "Detail", "Watcher IDs"],
      ...exceptions.map((e) => [e.severity, EXCEPTION_META[e.type].label, e.title, e.detail, e.watcherIds.map((id) => watcherById.get(id)?.watcherId).join(" ")]),
    ];
    count = exceptions.length;
  }

  const db = await getDb();
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "watchers",
    action: `export.${report}`,
    summary: `${user.name} exported the ${report} report (${count} rows)`,
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(toCsv(table as (string | number | null | undefined)[][]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="watchers-${report}-${principal.code}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
