"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { isDemoUser } from "@/lib/accounts";
import { logAudit } from "@/lib/audit";
import { demoPageOpen } from "@/lib/demo";
import { createSession } from "@/lib/session";

export type DemoState = { error?: string };

/** Signs in to a demo account. Real accounts can never be opened from here. */
export async function signInDemo(_prev: DemoState, formData: FormData): Promise<DemoState> {
  if (!demoPageOpen()) return { error: "The demo accounts are closed." };
  const uid = String(formData.get("uid") ?? "");
  const code = String(formData.get("code") ?? "");
  const required = process.env.DEMO_ACCESS_CODE;
  if (required && code.trim() !== required) {
    return { error: "That access code is not right. Ask the Minokawa team for the current code." };
  }
  const db = await getDb();
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, uid)).limit(1);
  if (!user || !user.isActive || !isDemoUser(user)) return { error: "That account is not available." };
  await db.update(schema.users).set({ lastSignInAt: new Date() }).where(eq(schema.users.id, uid));
  await logAudit(db, { userId: uid, module: "system", action: "auth.sign_in", summary: `${user.name} signed in` });
  await createSession(uid);
  redirect("/");
}
