"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { logAudit } from "@/lib/audit";
import { landingArea } from "@/lib/roles";

import { LAST_WORKSPACE_COOKIE } from "@/lib/constants";

export async function enterWorkspace(principalId: string, electionId: string) {
  const { user, principal, election } = await loadWorkspace(principalId, electionId);
  const db = await getDb();
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "system",
    action: "workspace.enter",
    summary: `${user.name} opened ${principal.name}: ${election.name}`,
  });
  (await cookies()).set(LAST_WORKSPACE_COOKIE, `${principalId}/${electionId}`, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  const area = landingArea(user.role);
  redirect(workspacePath(principalId, electionId, area === "dashboard" ? "" : area));
}
