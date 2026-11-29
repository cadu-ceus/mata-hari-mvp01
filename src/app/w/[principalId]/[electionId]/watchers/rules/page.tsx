import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/access";
import { can } from "@/lib/roles";
import { getRules } from "@/lib/watchers";
import { RulesForm } from "./rules-form";

export const metadata = { title: "Watcher rules" };

export default async function RulesPage({ params }: PageProps<"/w/[principalId]/[electionId]/watchers/rules">) {
  const { principalId, electionId } = await params;
  const { user, election } = await requireWorkspace(principalId, electionId, "watchers");
  if (!can(user.role, "watchers", "approve")) notFound();
  const rules = await getRules({ principalId, electionId });
  return (
    <RulesForm
      principalId={principalId}
      electionId={electionId}
      electionName={`${election.name}, ${election.contest}`}
      rules={{
        watchersPerPollingPlace: rules.watchersPerPollingPlace,
        substitutesPerPollingPlace: rules.substitutesPerPollingPlace,
        requireVerifiedRegistration: rules.requireVerifiedRegistration,
        requireTraining: rules.requireTraining,
        requirements: rules.requirements,
        legalReference: rules.legalReference,
      }}
    />
  );
}
