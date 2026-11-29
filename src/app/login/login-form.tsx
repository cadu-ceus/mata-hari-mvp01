"use client";

import { useActionState, useState } from "react";
import { ArrowRight, KeyRound, Loader2 } from "lucide-react";
import { signIn, type SignInState } from "./actions";
import { Avatar } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Account = { id: string; name: string; title: string; roleLabel: string; roleDescription: string };

export function LoginForm({ accounts, requireCode }: { accounts: Account[]; requireCode: boolean }) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});
  const [code, setCode] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);

  return (
    <form action={action} className="mt-6 space-y-5">
      {requireCode && (
        <label className="block">
          <span className="mb-1.5 flex items-center gap-1.5 text-sm font-medium">
            <KeyRound className="h-4 w-4 text-muted" /> Access code
          </span>
          <Input
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Enter the code you were given"
            autoComplete="off"
          />
        </label>
      )}
      <input type="hidden" name="uid" value={chosen ?? ""} />
      <div className="grid gap-2 sm:grid-cols-2">
        {accounts.map((a) => (
          <button
            key={a.id}
            type="submit"
            onClick={() => setChosen(a.id)}
            disabled={pending}
            className={cn(
              "group flex items-start gap-3 rounded-xl border border-border bg-surface p-3 text-left transition hover:border-brand/60 hover:shadow-md disabled:opacity-60",
              pending && chosen === a.id && "border-brand ring-2 ring-brand/30",
            )}
          >
            <Avatar name={a.name} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">{a.name}</span>
                {pending && chosen === a.id ? (
                  <Loader2 className="h-4 w-4 animate-spin text-brand" />
                ) : (
                  <ArrowRight className="h-4 w-4 text-muted opacity-0 transition group-hover:opacity-100" />
                )}
              </span>
              <span className="block truncate text-xs text-brand">{a.roleLabel}</span>
              <span className="mt-0.5 block text-xs text-muted">{a.roleDescription}</span>
            </span>
          </button>
        ))}
      </div>
      {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <p className="text-xs text-muted">
        Demo accounts replace real logins for this prototype. Production will use secure email sign-in with
        role-based access.
      </p>
    </form>
  );
}
