import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getCurrentUser } from "@/lib/access";
import { Logo } from "@/components/logo";
import { PrototypeBanner } from "@/components/prototype-banner";
import { LoginForm } from "./login-form";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/roles";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const db = await getDb();
  const users = await db.select().from(schema.users).orderBy(asc(schema.users.createdAt));
  const accounts = users
    .filter((u) => u.isActive)
    .map((u) => ({
      id: u.id,
      name: u.name,
      title: u.title ?? ROLE_LABELS[u.role],
      roleLabel: ROLE_LABELS[u.role],
      roleDescription: ROLE_DESCRIPTIONS[u.role],
    }));

  return (
    <div className="flex min-h-screen flex-col">
      <PrototypeBanner />
      <div className="grid flex-1 lg:grid-cols-[1fr_1.2fr]">
        <aside className="relative hidden overflow-hidden bg-sidebar p-10 text-white lg:flex lg:flex-col">
          <div className="pointer-events-none absolute -right-40 -top-40 h-[28rem] w-[28rem] rounded-full bg-indigo-600/30 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-40 -left-20 h-[24rem] w-[24rem] rounded-full bg-sky-500/20 blur-3xl" />
          <Logo subtle />
          <div className="relative mt-auto max-w-md space-y-5">
            <h1 className="text-3xl font-semibold leading-tight tracking-tight">
              One secure command center for campaign administration.
            </h1>
            <p className="text-sidebar-fg">
              Personnel, election watchers, polling and voter-registration verification, kept in separate principal
              environments with human approval at every step.
            </p>
            <ul className="grid grid-cols-2 gap-3 text-sm text-sidebar-fg">
              {["The Machinery", "The Watchers", "The Poll", "The Verifier"].map((m, i) => (
                <li key={m} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
                  <span className="mr-2 font-mono text-xs text-sky-300">0{i + 1}</span>
                  {m}
                </li>
              ))}
            </ul>
          </div>
          <p className="relative mt-10 text-xs text-sidebar-fg/60">Developed for Minokawa · Mata Hari V2 architecture</p>
        </aside>
        <main className="flex items-start justify-center px-4 py-10 sm:px-8 lg:items-center">
          <div className="w-full max-w-xl">
            <div className="mb-8 lg:hidden">
              <Logo />
            </div>
            <h2 className="text-2xl font-semibold tracking-tight">Sign in to the prototype</h2>
            <p className="mt-1 text-sm text-muted">
              Choose a demo account to see the system through that role. Each role sees different modules and
              principals.
            </p>
            <LoginForm accounts={accounts} requireCode={Boolean(process.env.DEMO_ACCESS_CODE)} />
          </div>
        </main>
      </div>
    </div>
  );
}
