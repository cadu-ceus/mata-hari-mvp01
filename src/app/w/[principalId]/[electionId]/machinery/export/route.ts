import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { requireWorkspace } from "@/lib/access";
import { logAudit } from "@/lib/audit";
import { parseFilters, queryRoster } from "@/lib/roster-query";
import { toCsv } from "@/lib/csv";

export async function GET(request: NextRequest, ctx: RouteContext<"/w/[principalId]/[electionId]/machinery/export">) {
  const { principalId, electionId } = await ctx.params;
  const { user, principal } = await requireWorkspace(principalId, electionId, "machinery");
  const filters = parseFilters(Object.fromEntries(request.nextUrl.searchParams));
  const rows = await queryRoster(user, { principalId, electionId }, filters);
  const csv = toCsv([
    ["Machinery ID", "Full name", "Position", "Reports to", "Mobile", "Barangay", "City/Municipality", "Zone/Purok", "Status", "Verification", "Consent recorded"],
    ...rows.map((r) => [
      r.machineryId,
      r.fullName,
      r.level,
      r.superiorName,
      r.mobile,
      r.barangay,
      r.city,
      r.zonePurok,
      r.status,
      r.verificationStatus,
      r.consentRecorded ? "yes" : "no",
    ]),
  ]);
  const db = await getDb();
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "machinery",
    action: "export.roster",
    summary: `${user.name} exported ${rows.length} roster records`,
    details: { filters },
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="machinery-${principal.code}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
