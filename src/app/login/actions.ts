"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { getCurrentUser } from "@/lib/access";
import { AccountError, checkLoginCode, isDemoUser } from "@/lib/accounts";
import { clearToken, createSession, destroySession, readToken } from "@/lib/session";

export type CodeState = { error?: string };

export async function submitCode(_prev: CodeState, formData: FormData): Promise<CodeState> {
  const waiting = await readToken("code");
  if (!waiting) redirect("/login?notice=expired");
  try {
    const code = String(formData.get("code") ?? "").replace(/\s/g, "");
    await checkLoginCode(await getDb(), waiting.uid, code, waiting.setupSecret);
  } catch (e) {
    if (e instanceof AccountError) return { error: e.message };
    throw e;
  }
  await clearToken("code");
  await createSession(waiting.uid);
  redirect("/");
}

export async function signOut() {
  const user = await getCurrentUser();
  await destroySession();
  redirect(user && isDemoUser(user) ? "/demo" : "/login");
}
