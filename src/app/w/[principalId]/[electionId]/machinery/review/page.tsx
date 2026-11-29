import { requireWorkspace, workspacePath } from "@/lib/access";
import { queryRoster } from "@/lib/roster-query";
import { ReviewList } from "./review-list";

export const metadata = { title: "Machinery review" };

export default async function ReviewPage({ params }: PageProps<"/w/[principalId]/[electionId]/machinery/review">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "machinery", "approve");
  const rows = await queryRoster(user, { principalId, electionId }, { status: "pending_review" });
  return (
    <ReviewList
      principalId={principalId}
      electionId={electionId}
      base={workspacePath(principalId, electionId, "machinery")}
      rows={rows.map((r) => ({
        id: r.id,
        fullName: r.fullName,
        machineryId: r.machineryId,
        level: r.level,
        superiorName: r.superiorName,
        locality: r.barangay ? `${r.barangay}, ${r.city}` : "Province-wide",
        duplicate: Boolean(r.duplicateOfId),
        consent: r.consentRecorded,
        verificationStatus: r.verificationStatus,
        createdAt: r.createdAt.toISOString(),
      }))}
    />
  );
}
