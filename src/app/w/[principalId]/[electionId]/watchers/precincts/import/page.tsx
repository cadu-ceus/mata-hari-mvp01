import { notFound } from "next/navigation";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { getGeography } from "@/lib/machinery";
import { PrecinctImporter } from "./precinct-importer";

export const metadata = { title: "Import precinct reference" };

export default async function PrecinctImportPage({ params }: PageProps<"/w/[principalId]/[electionId]/watchers/precincts/import">) {
  const { principalId, electionId } = await params;
  const { user } = await requireWorkspace(principalId, electionId, "watchers");
  if (!can(user.role, "watchers", "approve")) notFound();
  const geo = await getGeography();
  return (
    <PrecinctImporter
      principalId={principalId}
      electionId={electionId}
      base={workspacePath(principalId, electionId, "watchers")}
      barangays={geo.barangays.map((b) => ({ id: b.id, name: b.name, city: b.city }))}
    />
  );
}
