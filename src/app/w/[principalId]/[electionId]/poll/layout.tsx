import { and, count, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { SubNav } from "@/components/sub-nav";

export default async function PollLayout({ children, params }: LayoutProps<"/w/[principalId]/[electionId]/poll">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "poll");
  const base = workspacePath(principalId, electionId, "poll");
  const enumerator = user.role === "enumerator";
  const approve = can(user.role, "poll", "approve");
  const manage = can(user.role, "poll", "manage") && !enumerator;
  let flagged = 0;
  if (approve) {
    const db = await getDb();
    [{ n: flagged }] = await db
      .select({ n: count() })
      .from(schema.surveyResponses)
      .where(and(eq(schema.surveyResponses.principalId, principalId), eq(schema.surveyResponses.electionId, electionId), eq(schema.surveyResponses.qcStatus, "flagged")));
  }
  const items = enumerator
    ? [
        { href: base, label: "My submissions", exact: true },
        { href: `${base}/eligibility`, label: "Eligibility check" },
      ]
    : [
        { href: base, label: "Overview", exact: true },
        { href: `${base}/surveys`, label: "Surveys & waves" },
        ...(manage ? [{ href: `${base}/import`, label: "Import" }] : []),
        { href: `${base}/review`, label: "Quality review", badge: approve ? flagged : 0 },
        { href: `${base}/results`, label: "Results" },
        { href: `${base}/enumerators`, label: "Enumerators" },
        ...(manage ? [{ href: `${base}/eligibility`, label: "Eligibility" }] : []),
        { href: `${base}/reports`, label: "Reports" },
      ];
  return (
    <>
      <div className="mb-2">
        <p className="text-sm font-medium text-brand">Module 03</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">The Poll</h1>
      </div>
      <SubNav items={items} />
      {children}
    </>
  );
}
