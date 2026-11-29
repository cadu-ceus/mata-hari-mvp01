"use client";

import { useActionState } from "react";
import { BadgeCheck, Copy, Loader2, ShieldQuestion } from "lucide-react";
import { checkEligibility } from "../actions";
import { Field, selectClass } from "@/components/form-field";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function EligibilityForm({
  principalId,
  electionId,
  surveys,
  barangays,
}: {
  principalId: string;
  electionId: string;
  surveys: { id: string; label: string }[];
  barangays: { id: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(checkEligibility.bind(null, principalId, electionId), {});
  const e = state.fieldErrors ?? {};
  return (
    <div className="space-y-4">
      {state.code && (
        <div className={`rounded-xl border p-4 ${state.status === "verified" ? "border-ok/30 bg-ok-soft" : "border-info/30 bg-info-soft"}`}>
          <p className={`flex items-center gap-2 text-sm font-medium ${state.status === "verified" ? "text-ok" : "text-info"}`}>
            {state.status === "verified" ? <BadgeCheck className="h-4 w-4" /> : <ShieldQuestion className="h-4 w-4" />} {state.ok}
          </p>
          <p className="mt-2 text-xs text-muted">Enter this code in the SurveyMonkey &ldquo;Eligibility code&rdquo; field:</p>
          <div className="mt-1 flex items-center gap-2">
            <span className="rounded-lg bg-surface px-3 py-1.5 font-mono text-lg tracking-wider">{state.code}</span>
            <Button type="button" size="icon" variant="ghost" onClick={() => navigator.clipboard?.writeText(state.code!)} aria-label="Copy code">
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
      {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
      <form action={action} className="space-y-3" key={state.code}>
        <Field label="Survey" error={e.surveyId}>
          <select name="surveyId" className={selectClass}>
            {surveys.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Respondent's full name" hint="As registered. Used for this check only, then discarded." error={e.fullName}>
          <Input name="fullName" autoComplete="off" />
        </Field>
        <Field label="Barangay of registration" error={e.barangayId}>
          <select name="barangayId" className={selectClass} defaultValue="">
            <option value="" disabled>
              Choose…
            </option>
            {barangays.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent" className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
          The respondent was informed and consented to this registration check.
        </label>
        {e.consent && <p className="text-xs text-bad">{e.consent}</p>}
        <Button disabled={pending || !surveys.length}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />} Check eligibility</Button>
      </form>
    </div>
  );
}
