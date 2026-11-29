import { notFound } from "next/navigation";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { getGeography } from "@/lib/machinery";
import { getWatchers } from "@/lib/watchers";
import { WatcherImporter } from "./watcher-importer";

export const metadata = { title: "Bulk watcher registration" };

export default async function WatcherImportPage({ params }: PageProps<"/w/[principalId]/[electionId]/watchers/import">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "watchers");
  if (!can(user.role, "watchers", "approve")) notFound();
  const [geo, watchers] = await Promise.all([getGeography(), getWatchers({ principalId, electionId })]);
  return (
    <WatcherImporter
      principalId={principalId}
      electionId={electionId}
      base={workspacePath(principalId, electionId)}
      barangays={geo.barangays.map((b) => ({ id: b.id, name: b.name, city: b.city }))}
      existing={watchers.filter((w) => w.status !== "rejected").map((w) => ({ nameKey: w.nameKey, mobile: w.mobile }))}
    />
  );
}
