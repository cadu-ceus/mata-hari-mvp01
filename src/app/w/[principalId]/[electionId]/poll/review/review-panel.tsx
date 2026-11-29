"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronDown, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { decideExclusions, reviewResponses, submitValidation, type FormState } from "../actions";
import { QC_FLAG_META, type QcFlag } from "@/lib/poll-logic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { cn, formatDateTime } from "@/lib/utils";

type Row = {
  id: string;
  ref: string;
  enumerator: string;
  collectedAt: string;
  duration: number | null;
  complete: boolean;
  eligibility: string;
  flags: QcFlag[];
  reason: string | null;
  answers: { code: string; value: string; valid: boolean }[];
};
type Req = { id: string; title: string; detail: string | null } | null;

function Msg({ state }: { state: FormState | null }) {
  if (!state) return null;
  if (state.ok)
    return (
      <p className="flex items-center gap-2 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">
        <CheckCircle2 className="h-4 w-4 shrink-0" /> {state.ok}
      </p>
    );
  return state.error ? <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p> : null;
}

export function ReviewPanel(props: {
  principalId: string;
  electionId: string;
  base: string;
  wave: { id: string; name: string; status: string };
  canApprove: boolean;
  canManage: boolean;
  exclusionRequest: Req;
  validationRequest: Req;
  view: "flagged" | "excluded";
  flag: QcFlag | null;
  counts: { flagged: number; excluded: number };
  flagCounts: Record<string, number>;
  rows: Row[];
}) {
  const { principalId, electionId, wave, canApprove, rows } = props;
  const pathname = usePathname();
  const sp = useSearchParams();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [state, setState] = useState<FormState | null>(null);
  const [decision, setDecision] = useState<FormState | null>(null);
  const [pending, start] = useTransition();
  const locked = wave.status === "validated";

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    return `${pathname}?${p}`;
  };
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const act = (d: "accept" | "exclude") =>
    start(async () => {
      const res = await reviewResponses(principalId, electionId, [...selected], d, reason);
      setState(res);
      if (res.ok) {
        setSelected(new Set());
        setReason("");
      }
    });
  const decide = (reqId: string, d: "approved" | "rejected") => start(async () => setDecision(await decideExclusions(principalId, electionId, reqId, d, note)));

  return (
    <div className="space-y-6">
      <Msg state={decision} />
      {props.exclusionRequest && canApprove && (
        <Card className="border-warn/40">
          <CardHeader>
            <div>
              <CardTitle>{props.exclusionRequest.title}</CardTitle>
              <CardDescription>{props.exclusionRequest.detail}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Decision note (required to reject)" className="sm:flex-1" />
            <Button disabled={pending} onClick={() => decide(props.exclusionRequest!.id, "approved")}>
              <ShieldCheck className="h-4 w-4" /> Approve exclusions
            </Button>
            <Button variant="secondary" disabled={pending} onClick={() => decide(props.exclusionRequest!.id, "rejected")}>
              Reject
            </Button>
          </CardContent>
        </Card>
      )}
      {props.validationRequest && (
        <Card className="border-info/40">
          <CardHeader>
            <div>
              <CardTitle>{props.validationRequest.title}</CardTitle>
              <CardDescription>{props.validationRequest.detail}</CardDescription>
            </div>
          </CardHeader>
          {canApprove && (
            <CardContent className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Decision note (required to reject)" className="sm:flex-1" />
              <Button disabled={pending} onClick={() => decide(props.validationRequest!.id, "approved")}>
                <ShieldCheck className="h-4 w-4" /> Validate wave
              </Button>
              <Button variant="secondary" disabled={pending} onClick={() => decide(props.validationRequest!.id, "rejected")}>
                Return for review
              </Button>
            </CardContent>
          )}
        </Card>
      )}
      {wave.status === "closed" && !props.validationRequest && props.canManage && (
        <Card>
          <CardContent className="flex flex-col gap-3 pt-5 sm:flex-row sm:items-center">
            <p className="flex-1 text-sm">
              Fieldwork for {wave.name} is closed. When no responses are flagged, submit the wave for research validation so its results can be published.
            </p>
            <Button disabled={pending || props.counts.flagged > 0} onClick={() => start(async () => setDecision(await submitValidation(principalId, electionId, wave.id)))}>
              Submit for validation
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <div className="flex gap-1">
            {(["flagged", "excluded"] as const).map((v) => (
              <Link
                key={v}
                href={href({ view: v === "flagged" ? null : v, flag: null })}
                className={cn("rounded-lg px-3 py-1.5 text-sm", props.view === v ? "bg-brand-soft font-medium text-brand" : "text-muted hover:bg-surface-2")}
              >
                {v === "flagged" ? `Flagged (${props.counts.flagged})` : `Excluded (${props.counts.excluded})`}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {(Object.keys(QC_FLAG_META) as QcFlag[]).map((f) =>
              props.flagCounts[f] ? (
                <Link key={f} href={href({ flag: props.flag === f ? null : f })}>
                  <Badge tone={props.flag === f ? "brand" : "neutral"}>
                    {QC_FLAG_META[f].label} {props.flagCounts[f]}
                  </Badge>
                </Link>
              ) : null,
            )}
          </div>
        </CardHeader>
        {canApprove && !locked && props.view === "flagged" && rows.length > 0 && (
          <div className="flex flex-col gap-2 border-b border-border px-5 pb-4 sm:flex-row sm:items-center">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-[var(--brand)]"
                checked={selected.size === rows.length}
                onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
              />
              Select all ({selected.size})
            </label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Exclusion reason" className="sm:ml-auto sm:w-64" />
            <Button size="sm" variant="secondary" disabled={pending || !selected.size} onClick={() => act("accept")}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Accept
            </Button>
            <Button size="sm" variant="danger" disabled={pending || !selected.size} onClick={() => act("exclude")}>
              <XCircle className="h-4 w-4" /> Exclude
            </Button>
          </div>
        )}
        {state && (
          <div className="px-5 pt-3">
            <Msg state={state} />
          </div>
        )}
        <ul className="divide-y divide-border">
          {rows.length === 0 && <li className="px-5 py-6 text-sm text-muted">{props.view === "flagged" ? "Nothing is flagged in this wave." : "No responses have been excluded."}</li>}
          {rows.map((r) => (
            <li key={r.id} className="px-5 py-3">
              <div className="flex items-start gap-3">
                {canApprove && !locked && props.view === "flagged" && (
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--brand)]" checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.ref}`} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs">{r.ref}</span>
                    {r.flags.map((f) => (
                      <Badge key={f} tone="warn" title={QC_FLAG_META[f]?.description}>
                        {QC_FLAG_META[f]?.label ?? f}
                      </Badge>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {r.enumerator} · {formatDateTime(r.collectedAt)} · {r.duration != null ? `${Math.floor(r.duration / 60)}m ${r.duration % 60}s` : "no duration"}
                    {!r.complete && " · partial"} · eligibility {r.eligibility.replace(/_/g, " ")}
                  </p>
                  {r.reason && <p className="mt-1 text-xs text-bad">{r.reason}</p>}
                </div>
                <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="text-muted hover:text-fg" aria-label="Show answers">
                  <ChevronDown className={cn("h-4 w-4 transition", open === r.id && "rotate-180")} />
                </button>
              </div>
              {open === r.id && (
                <div className="mt-2 flex flex-wrap gap-1.5 pl-7">
                  {r.answers.map((a) => (
                    <span key={a.code} className={cn("rounded-md px-1.5 py-0.5 font-mono text-xs", a.valid && a.value ? "bg-surface-2" : "bg-bad-soft text-bad")}>
                      {a.code}={a.value || "∅"}
                    </span>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
