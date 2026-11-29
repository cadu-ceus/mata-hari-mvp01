"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { resolveVerification } from "@/lib/verifier";

export type ResolveState = { error?: string; ok?: string };

const Input = z.object({
  requestId: z.string().uuid(),
  status: z.enum(["verified", "not_found", "not_applicable", "geographic_discrepancy"]),
  note: z.string().trim().min(5, "Explain what you checked (at least 5 characters).").max(500),
});

export async function resolveException(principalId: string, electionId: string, _prev: ResolveState, formData: FormData): Promise<ResolveState> {
  const { user } = await loadWorkspace(principalId, electionId);
  if (!can(user.role, "verifier", "approve")) return { error: "Only Verification Officers can resolve exceptions." };
  const parsed = Input.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  try {
    await resolveVerification(await getDb(), { ...parsed.data, principalId, userId: user.id });
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath(workspacePath(principalId, electionId), "layout");
  return { ok: "Resolved." };
}
