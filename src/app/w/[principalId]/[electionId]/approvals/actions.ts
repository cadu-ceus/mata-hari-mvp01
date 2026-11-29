"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/roles";

const Input = z.object({
  principalId: z.string().uuid(),
  electionId: z.string().uuid(),
  requestId: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
  note: z.string().max(500).optional(),
});

export type DecideState = { error?: string; ok?: boolean };

export async function decideApproval(_prev: DecideState, formData: FormData): Promise<DecideState> {
  const parsed = Input.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid request." };
  const { principalId, electionId, requestId, decision, note } = parsed.data;
  const { user } = await loadWorkspace(principalId, electionId);
  const db = await getDb();

  const [req] = await db
    .select()
    .from(schema.approvalRequests)
    .where(
      and(
        eq(schema.approvalRequests.id, requestId),
        eq(schema.approvalRequests.principalId, principalId),
        eq(schema.approvalRequests.electionId, electionId),
      ),
    )
    .limit(1);
  if (!req) return { error: "Request not found." };
  if (req.module === "system" || !can(user.role, req.module, "approve")) {
    return { error: "Your role cannot decide this request." };
  }
  if (req.status !== "pending") return { error: "This request has already been decided." };
  if (decision === "rejected" && !note?.trim()) return { error: "Please give a reason when rejecting." };

  await db
    .update(schema.approvalRequests)
    .set({ status: decision, decidedBy: user.id, decidedAt: new Date(), decisionNote: note?.trim() || null })
    .where(eq(schema.approvalRequests.id, requestId));
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: req.module,
    action: `approval.${decision}`,
    entityType: "approval_request",
    entityId: req.id,
    summary: `${decision === "approved" ? "Approved" : "Rejected"}: ${req.title}`,
    details: note ? { note } : undefined,
  });
  revalidatePath(workspacePath(principalId, electionId), "layout");
  return { ok: true };
}
