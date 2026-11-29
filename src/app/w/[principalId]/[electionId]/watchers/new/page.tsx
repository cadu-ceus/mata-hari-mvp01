import { notFound } from "next/navigation";
import { requireWorkspace } from "@/lib/access";
import { can } from "@/lib/roles";
import { getGeography } from "@/lib/machinery";
import { getRules } from "@/lib/watchers";
import { RegisterWatcherForm } from "./register-form";

export const metadata = { title: "Register a watcher" };

export default async function NewWatcherPage({ params }: PageProps<"/w/[principalId]/[electionId]/watchers/new">) {
  const { principalId, electionId } = await params;
  const { user, principal } = await requireWorkspace(principalId, electionId, "watchers");
  if (!can(user.role, "watchers", "manage")) notFound();
  const [geo, rules] = await Promise.all([getGeography(), getRules({ principalId, electionId })]);
  return (
    <RegisterWatcherForm
      principalId={principalId}
      electionId={electionId}
      barangays={geo.barangays.map((b) => ({ id: b.id, name: b.name, city: b.city, province: b.province }))}
      defaultEntity={`${principal.name} (${principal.description?.replace(/ \(fictional campaign\)/, "") ?? principal.code})`}
      requireTraining={rules.requireTraining}
    />
  );
}
