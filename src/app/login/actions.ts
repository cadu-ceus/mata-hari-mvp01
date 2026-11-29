"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { createSession, destroySession } from "@/lib/session";
import { logAudit } from "@/lib/audit";

export type SignInState = { error?: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const uid = String(formData.get("uid") ?? "");
  const code = String(formData.get("code") ?? "");
  const required = process.env.DEMO_ACCESS_CODE;
  if (required && code.trim() !== required) {
    return { error: "That access code is not right. Ask the Minokawa team for the current code." };
  }
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, uid)).limit(1);
  if (!user || !user.isActive) return { error: "That account is not available." };
  await db.update(schema.users).set({ lastSignInAt: new Date() }).where(eq(schema.users.id, uid));
  await logAudit(db, { userId: uid, module: "system", action: "auth.sign_in", summary: `${user.name} signed in` });
  await createSession(uid);
  redirect("/");
}

export async function signOut() {
  await destroySession();
  redirect("/login");
}
