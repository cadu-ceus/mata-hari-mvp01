import { requireWorkspace } from "@/lib/access";
import { ModulePlaceholder } from "@/components/module-placeholder";
import { MODULE_BY_KEY } from "@/lib/modules";

export const metadata = { title: MODULE_BY_KEY.poll.name };

export default async function Page({ params }: PageProps<"/w/[principalId]/[electionId]/poll">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "poll");
  return <ModulePlaceholder moduleKey="poll" />;
}
