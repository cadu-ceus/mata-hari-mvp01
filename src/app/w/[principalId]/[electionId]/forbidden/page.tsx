import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { ROLE_LABELS } from "@/lib/roles";
import { AREA_LABELS } from "@/lib/modules";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "No access" };

export default async function Forbidden({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/forbidden">) {
  const { principalId, electionId } = await params;
  const { area } = await searchParams;
  const { user } = await loadWorkspace(principalId, electionId);
  const label = AREA_LABELS[area as keyof typeof AREA_LABELS] ?? (area === "approvals" ? "Approvals" : "this area");
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-warn-soft text-warn">
        <ShieldAlert className="h-7 w-7" />
      </span>
      <h1 className="mt-5 text-xl font-semibold">You don&apos;t have access to {label}</h1>
      <p className="mt-2 text-sm text-muted">
        Your role ({ROLE_LABELS[user.role]}) is not permitted here. Access is limited by role so that each person
        only sees what their work requires.
      </p>
      <Link href={workspacePath(principalId, electionId)} className={buttonVariants({ variant: "secondary", className: "mt-6" })}>
        Back to workspace
      </Link>
    </div>
  );
}
