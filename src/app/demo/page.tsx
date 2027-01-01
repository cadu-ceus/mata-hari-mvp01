import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getCurrentUser } from "@/lib/access";
import { isDemoUser } from "@/lib/accounts";
import { demoPageOpen } from "@/lib/demo";
import { Logo } from "@/components/logo";
import { PrototypeBanner } from "@/components/prototype-banner";
import { DemoForm } from "./demo-form";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/roles";

export const metadata = { title: "Demo accounts" };

export default async function DemoPage() {
  if (!demoPageOpen()) notFound();
  if (await getCurrentUser()) redirect("/");
  const db = await getDb();
  const users = await db.select().from(schema.users).orderBy(asc(schema.users.createdAt));
  const accounts = users
    .filter((u) => u.isActive && isDemoUser(u))
    .map((u) => ({ id: u.id, name: u.name, roleLabel: ROLE_LABELS[u.role], roleDescription: ROLE_DESCRIPTIONS[u.role] }));

  return (
    <div className="flex min-h-screen flex-col">
      <PrototypeBanner />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-8">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Logo />
          <Link href="/login" className="text-sm font-medium text-brand hover:underline">
            Log in with your own account
          </Link>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">Demo accounts</h1>
        <p className="mt-1 text-sm text-muted">
          Choose an account to see the system through that role. Each role sees different modules and principals.
        </p>
        <DemoForm accounts={accounts} requireCode={Boolean(process.env.DEMO_ACCESS_CODE)} />
      </main>
    </div>
  );
}
