import { and, count, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { AREA_LABELS } from "@/lib/modules";
import { Sidebar, type NavItem } from "@/components/sidebar";
import { PrototypeBanner } from "@/components/prototype-banner";
import { UserMenu } from "@/components/user-menu";
import { approvableModules } from "@/lib/approvals";
import { canManageAccounts } from "@/lib/accounts";

export default async function WorkspaceLayout({ children, params }: LayoutProps<"/w/[principalId]/[electionId]">) {
  const { principalId, electionId } = await params;
  const { user, principal, election } = await loadWorkspace(principalId, electionId);
  const db = await getDb();
  const modulesForQueue = approvableModules(user.role);
  const [elections, [{ n: pendingCount }], [{ n: accountCount }]] = await Promise.all([
    db.select().from(schema.elections).where(eq(schema.elections.principalId, principalId)),
    modulesForQueue.length
      ? db
          .select({ n: count() })
          .from(schema.approvalRequests)
          .where(
            and(
              eq(schema.approvalRequests.principalId, principalId),
              eq(schema.approvalRequests.electionId, electionId),
              eq(schema.approvalRequests.status, "pending"),
              inArray(schema.approvalRequests.module, modulesForQueue),
            ),
          )
      : Promise.resolve([{ n: 0 }]),
    canManageAccounts(user)
      ? db.select({ n: count() }).from(schema.accessRequests).where(eq(schema.accessRequests.status, "pending"))
      : Promise.resolve([{ n: 0 }]),
  ]);

  const base = workspacePath(principalId, electionId);
  const items: NavItem[] = [];
  if (can(user.role, "dashboard")) items.push({ key: "dashboard", label: "Dashboard", href: base, section: "Overview" });
  if (modulesForQueue.length)
    items.push({ key: "approvals", label: "Approvals", href: `${base}/approvals`, badge: pendingCount, section: "Overview" });
  for (const key of ["machinery", "watchers", "poll", "verifier"] as const) {
    if (can(user.role, key)) items.push({ key, label: AREA_LABELS[key], href: `${base}/${key}`, section: "Modules" });
  }
  if (can(user.role, "audit")) items.push({ key: "audit", label: AREA_LABELS.audit, href: `${base}/audit`, section: "Governance" });
  if (can(user.role, "users")) items.push({ key: "users", label: AREA_LABELS.users, href: `${base}/users`, badge: accountCount, section: "Governance" });

  return (
    <div className="min-h-screen">
      <Sidebar
        items={items}
        base={base}
        principal={{ name: principal.name, description: principal.description }}
        election={{ id: election.id, contest: election.contest, name: election.name }}
        elections={elections.map((e) => ({ id: e.id, contest: e.contest, name: e.name, status: e.status }))}
        footer={<UserMenu user={user} dark />}
      />
      <div className="lg:pl-64">
        <PrototypeBanner />
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
