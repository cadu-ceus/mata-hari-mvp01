import { cookies } from "next/headers";
import { and, count, eq, inArray } from "drizzle-orm";
import { ShieldCheck } from "lucide-react";
import { getDb, schema } from "@/db";
import { listAccessiblePrincipals, requireUser } from "@/lib/access";
import { LAST_WORKSPACE_COOKIE } from "@/lib/constants";
import { GLOBAL_ROLES, ROLE_LABELS } from "@/lib/roles";
import { Logo } from "@/components/logo";
import { PrototypeBanner } from "@/components/prototype-banner";
import { UserMenu } from "@/components/user-menu";
import { WorkspacePicker } from "./workspace-picker";

export const metadata = { title: "Command Center" };

export default async function CommandCenter() {
  const user = await requireUser();
  const principals = await listAccessiblePrincipals(user);
  const db = await getDb();

  const pending = principals.length
    ? await db
        .select({ principalId: schema.approvalRequests.principalId, n: count() })
        .from(schema.approvalRequests)
        .where(
          and(
            eq(schema.approvalRequests.status, "pending"),
            inArray(
              schema.approvalRequests.principalId,
              principals.map((p) => p.id),
            ),
          ),
        )
        .groupBy(schema.approvalRequests.principalId)
    : [];

  const last = (await cookies()).get(LAST_WORKSPACE_COOKIE)?.value?.split("/");
  const lastPrincipal = last && principals.find((p) => p.id === last[0]);
  const lastElection = lastPrincipal?.elections.find((e) => e.id === last?.[1]);

  return (
    <div className="flex min-h-screen flex-col">
      <PrototypeBanner />
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <Logo />
          <UserMenu user={user} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <div className="animate-fade-up">
          <p className="text-sm font-medium text-brand">Minokawa Command Center</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">Welcome, {user.name.split(" ")[0]}</h1>
          <p className="mt-2 max-w-2xl text-muted">
            Choose a principal environment, then an election project. Each principal&apos;s data is kept separate,
            and you only see the environments your role allows.
          </p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-ok" />
            Signed in as {ROLE_LABELS[user.role]} ·{" "}
            {GLOBAL_ROLES.includes(user.role)
              ? "access to all principals"
              : `access to ${principals.length} principal${principals.length === 1 ? "" : "s"}`}
          </div>
        </div>

        <WorkspacePicker
          principals={principals.map((p) => ({
            id: p.id,
            code: p.code,
            name: p.name,
            description: p.description,
            accent: p.accent,
            pending: pending.find((x) => x.principalId === p.id)?.n ?? 0,
            elections: p.elections.map((e) => ({
              id: e.id,
              name: e.name,
              contest: e.contest,
              electionDate: e.electionDate,
              status: e.status,
            })),
          }))}
          resume={
            lastPrincipal && lastElection
              ? {
                  principalId: lastPrincipal.id,
                  electionId: lastElection.id,
                  label: `${lastPrincipal.name} · ${lastElection.contest}`,
                }
              : null
          }
        />
      </main>
    </div>
  );
}
