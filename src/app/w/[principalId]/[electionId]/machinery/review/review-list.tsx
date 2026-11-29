"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, Loader2, X } from "lucide-react";
import { reviewPeople, type FormState } from "../actions";
import type { VerificationStatus } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { VerificationBadge } from "@/components/status-badges";
import { timeAgo } from "@/lib/utils";

type Row = {
  id: string;
  fullName: string;
  machineryId: string;
  level: string;
  superiorName: string | null;
  locality: string;
  duplicate: boolean;
  consent: boolean;
  verificationStatus: VerificationStatus;
  createdAt: string;
};

export function ReviewList({ principalId, electionId, base, rows }: { principalId: string; electionId: string; base: string; rows: Row[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(reviewPeople.bind(null, principalId, electionId), {});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const clean = rows.filter((r) => !r.duplicate && r.consent).map((r) => r.id);
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (rows.length === 0)
    return (
      <Card className="flex flex-col items-center gap-2 p-12 text-center">
        <CheckCircle2 className="h-8 w-8 text-ok" />
        <p className="font-medium">Nothing waiting for review</p>
        <p className="text-sm text-muted">New registrations and imports appear here before they become active.</p>
      </Card>
    );

  return (
    <form action={action}>
      {Array.from(selected).map((id) => (
        <input key={id} type="hidden" name="ids" value={id} />
      ))}
      <Card className="sticky top-14 z-10 mb-4 flex flex-col gap-3 p-4 sm:flex-row sm:items-center lg:top-2">
        <div className="flex-1 text-sm">
          <span className="font-medium">{selected.size}</span> of {rows.length} selected
          <button type="button" onClick={() => setSelected(new Set(clean))} className="ml-3 cursor-pointer text-brand hover:underline">
            Select all without warnings ({clean.length})
          </button>
          {selected.size > 0 && (
            <button type="button" onClick={() => setSelected(new Set())} className="ml-3 cursor-pointer text-muted hover:underline">
              Clear
            </button>
          )}
        </div>
        <Input name="note" placeholder="Note (required to reject)" className="sm:w-60" />
        <div className="flex gap-2">
          <Button name="decision" value="reject" variant="secondary" size="sm" disabled={pending || selected.size === 0}>
            <X className="h-4 w-4" /> Reject
          </Button>
          <Button name="decision" value="approve" variant="success" size="sm" disabled={pending || selected.size === 0}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve and activate
          </Button>
        </div>
      </Card>
      {state.error && <p className="mb-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      {state.ok && <p className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{state.ok}</p>}
      <Card>
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start gap-3 p-4">
              <input
                type="checkbox"
                checked={selected.has(r.id)}
                onChange={() => toggle(r.id)}
                className="mt-1 h-4 w-4 cursor-pointer accent-[var(--brand)]"
                aria-label={`Select ${r.fullName}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`${base}/p/${r.id}`} className="font-medium hover:text-brand">
                    {r.fullName}
                  </Link>
                  <span className="font-mono text-xs text-muted">{r.machineryId}</span>
                  {r.duplicate && (
                    <Badge tone="warn">
                      <AlertTriangle className="h-3 w-3" /> Possible duplicate
                    </Badge>
                  )}
                  {!r.consent && <Badge tone="bad">No consent on file</Badge>}
                </div>
                <div className="mt-1 text-sm text-muted">
                  {r.level}
                  {r.superiorName && ` under ${r.superiorName}`} · {r.locality}
                </div>
              </div>
              <div className="hidden shrink-0 flex-col items-end gap-1 sm:flex">
                <VerificationBadge status={r.verificationStatus} />
                <span className="text-xs text-muted">{timeAgo(r.createdAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </form>
  );
}
