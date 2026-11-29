import { and, count, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { SubNav } from "@/components/sub-nav";

export default async function VerifierLayout({ children, params }: LayoutProps<"/w/[principalId]/[electionId]/verifier">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "verifier");
  const db = await getDb();
  const [{ n }] = await db
    .select({ n: count() })
    .from(schema.verificationRequests)
    .where(
      and(
        eq(schema.verificationRequests.principalId, principalId),
        eq(schema.verificationRequests.electionId, electionId),
        eq(schema.verificationRequests.requiresReview, true),
        isNull(schema.verificationRequests.resolvedAt),
      ),
    );
  const base = workspacePath(principalId, electionId, "verifier");
  return (
    <>
      <div className="mb-2">
        <p className="text-sm font-medium text-brand">Module 04 · shared service</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">The Verifier</h1>
      </div>
      <SubNav
        items={[
          { href: base, label: "Overview", exact: true },
          { href: `${base}/exceptions`, label: "Exceptions", badge: n },
          { href: `${base}/requests`, label: "Request log" },
          { href: `${base}/references`, label: "References" },
        ]}
      />
      {children}
    </>
  );
}
