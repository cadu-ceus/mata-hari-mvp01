import { requireWorkspace, workspacePath } from "@/lib/access";
import { queryRoster } from "@/lib/roster-query";
import { OrgTree } from "./org-tree";

export const metadata = { title: "Organisational tree" };

export default async function TreePage({ params }: PageProps<"/w/[principalId]/[electionId]/machinery/tree">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "machinery");
  const rows = (await queryRoster(user, { principalId, electionId }, {})).filter((r) => r.status !== "rejected");
  return (
    <OrgTree
      base={workspacePath(principalId, electionId, "machinery")}
      nodes={rows.map((r) => ({
        id: r.id,
        name: r.fullName,
        superiorId: r.superiorId,
        level: r.level,
        rank: r.levelRank,
        status: r.status,
        verified: r.verificationStatus === "verified",
        locality: r.barangay ?? r.city ?? "",
      }))}
    />
  );
}
