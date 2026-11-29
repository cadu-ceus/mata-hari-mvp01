"use client";

import { useActionState, useMemo, useState } from "react";
import { Loader2, ShieldCheck, UserPlus } from "lucide-react";
import { registerPerson, type FormState } from "../actions";
import type { PersonOptions } from "@/lib/machinery-options";
import { Field, selectClass } from "@/components/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function RegisterForm({ principalId, electionId, options }: { principalId: string; electionId: string; options: PersonOptions }) {
  const [state, action, pending] = useActionState<FormState, FormData>(registerPerson.bind(null, principalId, electionId), {});
  const [levelId, setLevelId] = useState(options.levels.at(-1)?.id ?? "");
  const [superiorId, setSuperiorId] = useState("");
  const [barangayId, setBarangayId] = useState("");
  const level = options.levels.find((l) => l.id === levelId);
  const superiors = useMemo(() => options.superiors.filter((s) => level && s.rank < level.rank), [options.superiors, level]);
  const isTop = level?.rank === options.levels[0]?.rank;
  const fe = state.fieldErrors ?? {};

  const groups = useMemo(() => {
    const m = new Map<string, typeof options.barangays>();
    for (const b of options.barangays) m.set(`${b.city}, ${b.province}`, [...(m.get(`${b.city}, ${b.province}`) ?? []), b]);
    return Array.from(m.entries());
  }, [options]);

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <Card className="space-y-5 p-6 lg:col-span-2">
        <h2 className="text-base font-semibold">Personal details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" error={fe.fullName} className="sm:col-span-2">
            <Input name="fullName" placeholder="e.g. Maria Santos" required autoComplete="off" />
          </Field>
          <Field label="Mobile number" error={fe.mobile} hint="Philippine mobile, e.g. 0917 123 4567">
            <Input name="mobile" inputMode="tel" placeholder="09XX XXX XXXX" />
          </Field>
          <Field label="Email (optional)" error={fe.email}>
            <Input name="email" type="email" placeholder="name@example.com" />
          </Field>
        </div>

        <h2 className="pt-2 text-base font-semibold">Position and reporting line</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Position" error={fe.levelId}>
            <select
              name="levelId"
              value={levelId}
              onChange={(e) => {
                setLevelId(e.target.value);
                setSuperiorId("");
              }}
              className={selectClass}
            >
              {options.levels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.rank}. {l.title}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Reports to" error={fe.superiorId} hint={isTop ? "Top of the hierarchy: no superior." : `${superiors.length} eligible leaders`}>
            <select
              name="superiorId"
              value={superiorId}
              disabled={isTop}
              onChange={(e) => {
                setSuperiorId(e.target.value);
                const s = options.superiors.find((x) => x.id === e.target.value);
                if (s?.barangayId && !barangayId) setBarangayId(s.barangayId);
              }}
              className={selectClass}
            >
              <option value="">{isTop ? "—" : "Choose a leader"}</option>
              {superiors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <h2 className="pt-2 text-base font-semibold">Locality</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Barangay" error={fe.barangayId}>
            <select name="barangayId" value={barangayId} onChange={(e) => setBarangayId(e.target.value)} className={selectClass}>
              <option value="">Province-wide / not assigned</option>
              {groups.map(([group, items]) => (
                <optgroup key={group} label={group}>
                  {items.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <Field label="Zone or purok (optional)" error={fe.zonePurok}>
            <Input name="zonePurok" placeholder="e.g. Purok 3" />
          </Field>
          <Field label="Notes (optional)" className="sm:col-span-2">
            <Textarea name="notes" rows={2} />
          </Field>
        </div>
      </Card>

      <div className="space-y-4">
        <Card className="space-y-4 p-6">
          <h2 className="text-base font-semibold">Privacy and verification</h2>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="consent" className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
            <span>
              The privacy notice was given and consent is on file.
              {fe.consent && <span className="mt-1 block text-xs text-bad">{fe.consent}</span>}
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="verify" defaultChecked className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
            <span>
              Request voter-registration verification through The Verifier.
              <span className="mt-1 block text-xs text-muted">Only a status is returned. Unclear results go to a Verification Officer.</span>
            </span>
          </label>
          <div className="flex items-start gap-2 rounded-lg bg-surface-2 p-3 text-xs text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
            New records start as <b className="text-fg">Pending review</b> and become active only after an administrator approves them.
          </div>
        </Card>
        {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Register person
        </Button>
      </div>
    </form>
  );
}
