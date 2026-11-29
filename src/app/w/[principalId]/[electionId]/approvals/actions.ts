"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { decideRequest } from "@/lib/approval-effects";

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
  try {
    await decideRequest(db, user, req, decision, note);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(workspacePath(principalId, electionId), "layout");
  return { ok: true };
}
