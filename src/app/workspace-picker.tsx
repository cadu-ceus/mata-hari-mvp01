"use client";

import { useState, useTransition } from "react";
import { ArrowRight, Building2, CalendarDays, CheckCircle2, History, Loader2, Vote } from "lucide-react";
import { enterWorkspace } from "./actions";
import { Badge } from "@/components/ui/badge";
import { cn, formatDate } from "@/lib/utils";

type ElectionItem = { id: string; name: string; contest: string; electionDate: string; status: string };
type PrincipalItem = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  accent: string;
  pending: number;
  elections: ElectionItem[];
};

const ACCENTS: Record<string, string> = {
  indigo: "from-indigo-500 to-violet-500",
  emerald: "from-emerald-500 to-teal-500",
  amber: "from-amber-500 to-orange-500",
};

const STATUS_TONE = { active: "ok", planning: "info", archived: "neutral" } as const;

export function WorkspacePicker({
  principals,
  resume,
}: {
  principals: PrincipalItem[];
  resume: { principalId: string; electionId: string; label: string } | null;
}) {
  const [selected, setSelected] = useState<string | null>(principals.length === 1 ? principals[0].id : null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const principal = principals.find((p) => p.id === selected);

  const go = (principalId: string, electionId: string) => {
    setPendingId(electionId);
    startTransition(() => enterWorkspace(principalId, electionId));
  };

  if (principals.length === 0) {
    return (
      <div className="mt-10 rounded-xl border border-dashed border-border bg-surface p-10 text-center text-muted">
        Your account has not been given access to any principal environment yet. A system administrator can grant
        access.
      </div>
    );
  }

  return (
    <div className="mt-10 space-y-10">
      {resume && (
        <button
          onClick={() => go(resume.principalId, resume.electionId)}
          disabled={isPending}
          className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-brand/30 bg-brand-soft px-4 py-3 text-left text-sm transition hover:border-brand sm:w-auto"
        >
          <History className="h-4 w-4 text-brand" />
          <span>
            Continue where you left off: <span className="font-medium">{resume.label}</span>
          </span>
          {isPending && pendingId === resume.electionId ? (
            <Loader2 className="h-4 w-4 animate-spin text-brand" />
          ) : (
            <ArrowRight className="h-4 w-4 text-brand" />
          )}
        </button>
      )}

      <section>
        <StepLabel n={1} done={Boolean(principal)}>
          Select principal
        </StepLabel>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {principals.map((p, i) => (
            <button
              key={p.id}
              onClick={() => setSelected(p.id)}
              style={{ animationDelay: `${i * 60}ms` }}
              className={cn(
                "animate-fade-up group relative cursor-pointer overflow-hidden rounded-xl border bg-surface p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md",
                selected === p.id ? "border-brand ring-2 ring-brand/25" : "border-border",
              )}
            >
              <div className={cn("absolute inset-x-0 top-0 h-1 bg-gradient-to-r", ACCENTS[p.accent] ?? ACCENTS.indigo)} />
              <div className="flex items-start justify-between gap-3">
                <span
                  className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br text-white",
                    ACCENTS[p.accent] ?? ACCENTS.indigo,
                  )}
                >
                  <Building2 className="h-5 w-5" />
                </span>
                {selected === p.id && <CheckCircle2 className="h-5 w-5 text-brand" />}
              </div>
              <div className="mt-4 font-semibold">{p.name}</div>
              <div className="text-sm text-muted">{p.description}</div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Badge>{p.code}</Badge>
                <Badge tone="brand">
                  {p.elections.length} election project{p.elections.length === 1 ? "" : "s"}
                </Badge>
                {p.pending > 0 && <Badge tone="warn">{p.pending} awaiting approval</Badge>}
              </div>
            </button>
          ))}
        </div>
      </section>

      <section className={cn("transition-opacity", principal ? "opacity-100" : "pointer-events-none opacity-40")}>
        <StepLabel n={2} done={false}>
          Select election {principal && <span className="font-normal text-muted">for {principal.name}</span>}
        </StepLabel>
        {principal ? (
          <div key={principal.id} className="mt-4 grid gap-3">
            {principal.elections.map((e, i) => (
              <button
                key={e.id}
                onClick={() => go(principal.id, e.id)}
                disabled={isPending}
                style={{ animationDelay: `${i * 50}ms` }}
                className="animate-fade-up group flex cursor-pointer flex-col gap-3 rounded-xl border border-border bg-surface p-4 text-left shadow-sm transition hover:border-brand/60 hover:shadow-md disabled:opacity-60 sm:flex-row sm:items-center"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-brand">
                  <Vote className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{e.contest}</span>
                  <span className="flex flex-wrap items-center gap-x-3 text-sm text-muted">
                    {e.name}
                    <span className="inline-flex items-center gap-1">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {formatDate(e.electionDate)}
                    </span>
                  </span>
                </span>
                <Badge tone={STATUS_TONE[e.status as keyof typeof STATUS_TONE] ?? "neutral"} className="capitalize">
                  {e.status}
                </Badge>
                {isPending && pendingId === e.id ? (
                  <Loader2 className="h-5 w-5 animate-spin text-brand" />
                ) : (
                  <ArrowRight className="h-5 w-5 text-muted transition group-hover:translate-x-0.5 group-hover:text-brand" />
                )}
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-muted">Pick a principal above to see its election projects.</p>
        )}
      </section>
    </div>
  );
}

function StepLabel({ n, done, children }: { n: number; done: boolean; children: React.ReactNode }) {
  return (
    <h2 className="flex items-center gap-3 text-base font-semibold">
      <span
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-full text-xs",
          done ? "bg-brand text-brand-fg" : "bg-surface-2 text-muted",
        )}
      >
        {n}
      </span>
      {children}
    </h2>
  );
}
