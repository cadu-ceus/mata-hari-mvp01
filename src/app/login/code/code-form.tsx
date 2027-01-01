"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Loader2 } from "lucide-react";
import { submitCode, type CodeState } from "../actions";
import { Notice } from "@/components/auth-ui";
import { Button } from "@/components/ui/button";

export function CodeForm({ label }: { label: string }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(submitCode, {});
  const [code, setCode] = useState("");
  return (
    <form action={action} className="flex flex-col gap-5">
      {state.error && <Notice tone="bad">{state.error}</Notice>}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">6-digit code</span>
        <input
          name="code"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          className="h-[60px] w-full rounded-xl border border-border bg-surface text-center text-[28px] font-medium tabular-nums tracking-[0.3em] placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-brand/40"
        />
      </label>
      <Button type="submit" size="lg" disabled={pending || code.length !== 6}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />}
        {label}
      </Button>
      <Link href="/login" className="text-center text-sm font-medium text-brand hover:underline">
        Back to log in
      </Link>
    </form>
  );
}
