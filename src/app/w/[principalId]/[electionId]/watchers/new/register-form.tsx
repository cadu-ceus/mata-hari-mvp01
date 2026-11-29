"use client";

import { useActionState, useMemo } from "react";
import { Loader2, ShieldCheck, UserPlus } from "lucide-react";
import { registerWatcher, type FormState } from "../actions";
import { TRAINING_META } from "@/lib/watcher-logic";
import { Field, selectClass } from "@/components/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function RegisterWatcherForm({
  principalId,
  electionId,
  barangays,
  defaultEntity,
  requireTraining,
}: {
  principalId: string;
  electionId: string;
  barangays: { id: string; name: string; city: string; province: string }[];
  defaultEntity: string;
  requireTraining: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(registerWatcher.bind(null, principalId, electionId), {});
  const fe = state.fieldErrors ?? {};
  const groups = useMemo(() => {
    const m = new Map<string, typeof barangays>();
    for (const b of barangays) m.set(`${b.city}, ${b.province}`, [...(m.get(`${b.city}, ${b.province}`) ?? []), b]);
    return Array.from(m.entries());
  }, [barangays]);

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <Card className="space-y-5 p-6 lg:col-span-2">
        <h2 className="text-base font-semibold">Watcher details</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" error={fe.fullName} className="sm:col-span-2">
            <Input name="fullName" placeholder="As it appears in the voter registration record" required autoComplete="off" />
          </Field>
          <Field label="Mobile number" error={fe.mobile} hint="Authorised contact, e.g. 0917 123 4567">
            <Input name="mobile" inputMode="tel" placeholder="09XX XXX XXXX" />
          </Field>
          <Field label="Email (optional)" error={fe.email}>
            <Input name="email" type="email" placeholder="name@example.com" />
          </Field>
          <Field label="Registered in (barangay)" error={fe.barangayId} hint="Where the watcher is registered as a voter. Used for the Verifier check.">
            <select name="barangayId" defaultValue="" className={selectClass}>
              <option value="">Choose a barangay</option>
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
          <Field label="Training" hint={requireTraining ? "Training is required for this election." : "Training is optional for this election."}>
            <select name="trainingStatus" defaultValue={requireTraining ? "not_started" : "not_required"} className={selectClass}>
              {Object.entries(TRAINING_META).map(([value, m]) => (
                <option key={value} value={value}>
                  {m.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Appointing entity" error={fe.appointingEntity} className="sm:col-span-2" hint="The principal, party or coalition that appoints this watcher.">
            <Input name="appointingEntity" defaultValue={defaultEntity} />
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
              <span className="mt-1 block text-xs text-muted">Purpose: watcher qualification check. Only a status is returned.</span>
            </span>
          </label>
          <div className="flex items-start gap-2 rounded-lg bg-surface-2 p-3 text-xs text-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
            New registrations start as <b className="text-fg">Pending review</b>. Qualification review and a polling-place assignment follow approval.
          </div>
        </Card>
        {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />} Register watcher
        </Button>
      </div>
    </form>
  );
}
