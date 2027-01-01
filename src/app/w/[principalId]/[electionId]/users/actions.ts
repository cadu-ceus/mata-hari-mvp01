"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { roleEnum, type User } from "@/db/schema";
import { requireWorkspace, workspacePath } from "@/lib/access";
import {
  AccountError,
  approveAccessRequest,
  declineAccessRequest,
  resetLoginCode,
  updateAccount,
  type Grant,
} from "@/lib/accounts";

export type AccountState = { error?: string; ok?: string };

const Target = z.object({ principalId: z.uuid(), electionId: z.uuid(), id: z.uuid() });

function readGrant(formData: FormData): Grant {
  const role = z.enum(roleEnum.enumValues).safeParse(formData.get("role"));
  const principalIds = z.array(z.uuid()).safeParse(formData.getAll("campaign"));
  if (!role.success) throw new AccountError("Choose a role.");
  if (!principalIds.success) throw new AccountError("Choose a campaign from the list.");
  return { role: role.data, principalIds: principalIds.data, confirmed: formData.get("confirmed") === "on" };
}

async function run(
  formData: FormData,
  work: (db: Awaited<ReturnType<typeof getDb>>, admin: User, id: string) => Promise<string>,
): Promise<AccountState> {
  const target = Target.safeParse({
    principalId: formData.get("principalId"),
    electionId: formData.get("electionId"),
    id: formData.get("id"),
  });
  if (!target.success) return { error: "Invalid request." };
  const { principalId, electionId, id } = target.data;
  const { user } = await requireWorkspace(principalId, electionId, "users", "manage");
  try {
    const ok = await work(await getDb(), user, id);
    revalidatePath(workspacePath(principalId, electionId), "layout");
    return { ok };
  } catch (e) {
    if (e instanceof AccountError) return { error: e.message };
    throw e;
  }
}

export async function decideAccess(_prev: AccountState, formData: FormData): Promise<AccountState> {
  return run(formData, async (db, admin, id) => {
    if (formData.get("decision") === "decline") {
      await declineAccessRequest(db, admin, id);
      return "Declined. They cannot log in.";
    }
    if (formData.get("decision") !== "approve") throw new AccountError("Choose approve or decline.");
    const user = await approveAccessRequest(db, admin, id, readGrant(formData));
    return `${user.name} can log in now.`;
  });
}

export async function saveAccount(_prev: AccountState, formData: FormData): Promise<AccountState> {
  return run(formData, async (db, admin, id) => {
    await updateAccount(db, admin, id, readGrant(formData), formData.get("isActive") === "on");
    return "Saved.";
  });
}

export async function resetCode(_prev: AccountState, formData: FormData): Promise<AccountState> {
  return run(formData, async (db, admin, id) => {
    await resetLoginCode(db, admin, id);
    return "Login code reset. They set up a new one at their next login.";
  });
}
