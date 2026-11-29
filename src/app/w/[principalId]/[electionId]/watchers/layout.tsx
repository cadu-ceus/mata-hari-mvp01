import { and, count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { SubNav } from "@/components/sub-nav";

export default async function WatchersLayout({ children, params }: LayoutProps<"/w/[principalId]/[electionId]/watchers">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "watchers");
  const db = await getDb();
  const [[{ n: registrations }], [{ n: confirmations }], [{ n: references }]] = await Promise.all([
    db
      .select({ n: count() })
      .from(schema.watchers)
      .where(and(eq(schema.watchers.principalId, principalId), eq(schema.watchers.electionId, electionId), eq(schema.watchers.status, "pending_review"))),
    db
      .select({ n: count() })
      .from(schema.watcherAppointments)
      .where(
        and(
          eq(schema.watcherAppointments.principalId, principalId),
          eq(schema.watcherAppointments.electionId, electionId),
          eq(schema.watcherAppointments.status, "pending_review"),
        ),
      ),
    db
      .select({ n: count() })
      .from(schema.precinctVersions)
      .where(and(eq(schema.precinctVersions.principalId, principalId), eq(schema.precinctVersions.electionId, electionId), eq(schema.precinctVersions.status, "pending"))),
  ]);
  const base = workspacePath(principalId, electionId, "watchers");
  const manage = can(user.role, "watchers", "manage");
  const approve = can(user.role, "watchers", "approve");
  const items = [
    { href: base, label: "Overview", exact: true },
    { href: `${base}/precincts`, label: "Precincts", badge: approve ? references : 0 },
    { href: `${base}/registry`, label: "Registry" },
    { href: `${base}/appointments`, label: "Appointments" },
    ...(approve ? [{ href: `${base}/review`, label: "Review", badge: registrations + confirmations }] : []),
    { href: `${base}/exceptions`, label: "Exceptions" },
    { href: `${base}/reports`, label: "Reports" },
    ...(manage ? [{ href: `${base}/new`, label: "Register" }] : []),
    ...(approve ? [{ href: `${base}/import`, label: "Bulk import" }] : []),
    ...(approve ? [{ href: `${base}/rules`, label: "Rules" }] : []),
  ];
  return (
    <>
      <div className="mb-2">
        <p className="text-sm font-medium text-brand">Module 02</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">The Watchers</h1>
      </div>
      <SubNav items={items} />
      {children}
    </>
  );
}
