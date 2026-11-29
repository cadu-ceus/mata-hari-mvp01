"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertTriangle, Check, CheckCircle2, FileText, Loader2, X } from "lucide-react";
import { decideAppointment, reviewWatchers, type FormState } from "../actions";
import type { QualificationStatus, VerificationStatus } from "@/db/schema";
import { DOCUMENT_CHECKLIST } from "@/lib/watcher-logic";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { VerificationBadge } from "@/components/status-badges";
import { QualificationBadge } from "@/components/watcher-badges";
import { timeAgo } from "@/lib/utils";

export function ConfirmCard({
  principalId,
  electionId,
  base,
  appointment,
  watcher,
  place,
  document,
  issues,
}: {
  principalId: string;
  electionId: string;
  base: string;
  appointment: { id: string; capacity: string; checklist: Record<string, boolean> };
  watcher: { id: string; fullName: string; watcherId: string; verificationStatus: VerificationStatus; qualificationStatus: QualificationStatus; unmet: string[] };
  place: string;
  document: { id: string; fileName: string } | null;
  issues: string[];
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(decideAppointment.bind(null, principalId, electionId), {});
  const [returning, setReturning] = useState(false);
  if (state.ok)
    return (
      <Card className="flex items-center gap-3 p-5 text-sm text-ok">
        <CheckCircle2 className="h-5 w-5" /> {watcher.fullName}: {state.ok}
      </Card>
    );
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`${base}/registry/${watcher.id}`} className="font-medium hover:text-brand">
          {watcher.fullName}
        </Link>
        <span className="font-mono text-xs text-muted">{watcher.watcherId}</span>
        <Badge>{appointment.capacity === "substitute" ? "Substitute" : "Watcher"}</Badge>
      </div>
      <p className="mt-1 text-sm text-muted">{place}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <VerificationBadge status={watcher.verificationStatus} />
        <QualificationBadge status={watcher.qualificationStatus} />
      </div>
      {document && (
        <a
          href={`${base}/documents/${document.id}`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex items-center gap-2 rounded-lg bg-surface-2 p-3 text-sm font-medium text-brand hover:underline"
        >
          <FileText className="h-4 w-4" /> Open {document.fileName}
        </a>
      )}
      <ul className="mt-3 grid gap-1 text-xs sm:grid-cols-2">
        {DOCUMENT_CHECKLIST.map((i) => (
          <li key={i.key} className={appointment.checklist[i.key] ? "text-ok" : "text-warn"}>
            {appointment.checklist[i.key] ? "✓" : "✗"} {i.label}
          </li>
        ))}
      </ul>
      {(issues.length > 0 || watcher.unmet.length > 0) && (
        <div className="mt-3 rounded-lg border border-warn/30 bg-warn-soft p-3 text-xs text-warn">
          <p className="flex items-center gap-1 font-medium">
            <AlertTriangle className="h-3.5 w-3.5" /> Check before confirming
          </p>
          <ul className="mt-1 list-disc pl-5">
            {issues.map((i) => (
              <li key={i}>{i}</li>
            ))}
            {watcher.unmet.map((u) => (
              <li key={u}>Unmet requirement: {u}</li>
            ))}
          </ul>
        </div>
      )}
      <form action={action} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input type="hidden" name="appointmentId" value={appointment.id} />
        {returning ? (
          <>
            <Input name="note" placeholder="What is missing or wrong?" autoFocus />
            <div className="flex gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setReturning(false)}>
                Cancel
              </Button>
              <Button name="decision" value="rejected" variant="danger" size="sm" disabled={pending}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Return
              </Button>
            </div>
          </>
        ) : (
          <div className="flex gap-2 sm:ml-auto">
            <Button type="button" variant="secondary" size="sm" onClick={() => setReturning(true)}>
              <X className="h-4 w-4" /> Return as incomplete
            </Button>
            <Button name="decision" value="approved" variant="success" size="sm" disabled={pending}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Confirm appointment
            </Button>
          </div>
        )}
      </form>
      {state.error && <p className="mt-2 text-xs text-bad">{state.error}</p>}
    </Card>
  );
}

type Row = {
  id: string;
  fullName: string;
  watcherId: string;
  locality: string;
  duplicateOf: string | null;
  consent: boolean;
  verificationStatus: VerificationStatus;
  createdAt: string;
};

export function RegistrationList({ principalId, electionId, base, rows }: { principalId: string; electionId: string; base: string; rows: Row[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(reviewWatchers.bind(null, principalId, electionId), {});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const clean = rows.filter((r) => !r.duplicateOf && r.consent).map((r) => r.id);
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  if (rows.length === 0)
    return (
      <Card className="flex items-center gap-3 p-6 text-sm text-muted">
        <CheckCircle2 className="h-5 w-5 text-ok" /> No registrations waiting for review.
      </Card>
    );
  return (
    <form action={action}>
      {Array.from(selected).map((id) => (
        <input key={id} type="hidden" name="ids" value={id} />
      ))}
      <Card className="mb-3 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="flex-1 text-sm">
          <span className="font-medium">{selected.size}</span> of {rows.length} selected
          <button type="button" onClick={() => setSelected(new Set(clean))} className="ml-3 cursor-pointer text-brand hover:underline">
            Select all without warnings ({clean.length})
          </button>
        </div>
        <Input name="note" placeholder="Note (required to reject)" className="sm:w-60" />
        <div className="flex gap-2">
          <Button name="decision" value="reject" variant="secondary" size="sm" disabled={pending || selected.size === 0}>
            <X className="h-4 w-4" /> Reject
          </Button>
          <Button name="decision" value="approve" variant="success" size="sm" disabled={pending || selected.size === 0}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
          </Button>
        </div>
      </Card>
      {state.error && <p className="mb-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      {state.ok && <p className="mb-3 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{state.ok}</p>}
      <Card>
        <ul className="divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start gap-3 p-4">
              <input type="checkbox" checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="mt-1 h-4 w-4 cursor-pointer accent-[var(--brand)]" aria-label={`Select ${r.fullName}`} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`${base}/registry/${r.id}`} className="font-medium hover:text-brand">
                    {r.fullName}
                  </Link>
                  <span className="font-mono text-xs text-muted">{r.watcherId}</span>
                  {r.duplicateOf && (
                    <Badge tone="warn">
                      <AlertTriangle className="h-3 w-3" /> Possible duplicate of {r.duplicateOf}
                    </Badge>
                  )}
                  {!r.consent && <Badge tone="bad">No consent on file</Badge>}
                </div>
                <div className="mt-1 text-sm text-muted">{r.locality}</div>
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
