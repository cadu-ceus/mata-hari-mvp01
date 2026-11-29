import { requireWorkspace } from "@/lib/access";
import { ModulePlaceholder } from "@/components/module-placeholder";
import { MODULE_BY_KEY } from "@/lib/modules";

export const metadata = { title: MODULE_BY_KEY.machinery.name };

export default async function Page({ params }: PageProps<"/w/[principalId]/[electionId]/machinery">) {
  const { principalId, electionId } = await params;
  await requireWorkspace(principalId, electionId, "machinery");
  return <ModulePlaceholder moduleKey="machinery" />;
}
