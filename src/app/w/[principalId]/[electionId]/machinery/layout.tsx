import { and, count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { SubNav } from "@/components/sub-nav";

export default async function MachineryLayout({ children, params }: LayoutProps<"/w/[principalId]/[electionId]/machinery">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "machinery");
  const db = await getDb();
  const [{ n: pending }] = await db
    .select({ n: count() })
    .from(schema.personnel)
    .where(
      and(
        eq(schema.personnel.principalId, principalId),
        eq(schema.personnel.electionId, electionId),
        eq(schema.personnel.status, "pending_review"),
      ),
    );
  const base = workspacePath(principalId, electionId, "machinery");
  const manage = can(user.role, "machinery", "manage");
  const approve = can(user.role, "machinery", "approve");
  const items = [
    { href: base, label: "Overview", exact: true },
    { href: `${base}/roster`, label: "Roster" },
    { href: `${base}/tree`, label: "Organisational tree" },
    ...(approve ? [{ href: `${base}/review`, label: "Review", badge: pending }] : []),
    ...(manage ? [{ href: `${base}/new`, label: "Register" }] : []),
    ...(approve ? [{ href: `${base}/import`, label: "Bulk import" }] : []),
    ...(approve ? [{ href: `${base}/levels`, label: "Levels" }] : []),
  ];
  return (
    <>
      <div className="mb-2">
        <p className="text-sm font-medium text-brand">Module 01</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">The Machinery</h1>
      </div>
      <SubNav items={items} />
      {children}
    </>
  );
}
