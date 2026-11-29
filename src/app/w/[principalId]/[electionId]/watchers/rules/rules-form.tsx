"use client";

import { useActionState, useState } from "react";
import { Loader2, Lock, Plus, Save, Trash2 } from "lucide-react";
import { saveRules, type FormState } from "../actions";
import { AUTO_REQUIREMENT, type Requirement } from "@/lib/watcher-logic";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field, selectClass } from "@/components/form-field";

type Rules = {
  watchersPerPollingPlace: number;
  substitutesPerPollingPlace: number;
  requireVerifiedRegistration: boolean;
  requireTraining: boolean;
  requirements: Requirement[];
  legalReference: string | null;
};

export function RulesForm({ principalId, electionId, electionName, rules }: { principalId: string; electionId: string; electionName: string; rules: Rules }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveRules.bind(null, principalId, electionId), {});
  const [items, setItems] = useState(rules.requirements.map((r, i) => ({ ...r, uid: `${r.key}-${i}` })));
  return (
    <form action={action} className="grid gap-6 lg:grid-cols-3">
      <Card className="space-y-5 p-6 lg:col-span-2">
        <div>
          <h2 className="text-base font-semibold">Qualification checklist</h2>
          <p className="text-sm text-muted">Election-specific eligibility requirements for {electionName}. Counsel should confirm them against the applicable COMELEC resolution.</p>
        </div>
        <ul className="space-y-2">
          {items.map((r, i) => (
            <li key={r.uid} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input type="hidden" name="reqKey" value={r.key} />
              <Input
                name="reqLabel"
                value={r.label}
                onChange={(e) => setItems((list) => list.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
                readOnly={r.key === AUTO_REQUIREMENT}
                className="flex-1"
              />
              <div className="flex gap-2">
                <select name="reqRequired" defaultValue={r.required ? "yes" : "no"} className={`${selectClass} sm:w-32`} aria-label="Required">
                  <option value="yes">Required</option>
                  <option value="no">Optional</option>
                </select>
                {r.key === AUTO_REQUIREMENT ? (
                  <span className="flex h-9 w-9 items-center justify-center text-muted" title="Checked through The Verifier">
                    <Lock className="h-4 w-4" />
                  </span>
                ) : (
                  <Button type="button" variant="ghost" size="icon" onClick={() => setItems((list) => list.filter((_, j) => j !== i))} aria-label="Remove requirement">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <Button type="button" variant="secondary" size="sm" onClick={() => setItems((list) => [...list, { key: "", label: "", required: true, uid: `new-${Date.now()}` }])}>
          <Plus className="h-4 w-4" /> Add requirement
        </Button>
        <Field label="Legal reference" hint="Shown on every qualification review.">
          <Textarea name="legalReference" rows={3} defaultValue={rules.legalReference ?? ""} />
        </Field>
      </Card>
      <div className="space-y-4">
        <Card className="space-y-4 p-6">
          <h2 className="text-base font-semibold">Representation limits</h2>
          <Field label="Watchers per polling place" hint="Per clustered precinct, for this principal.">
            <Input name="watchersPerPollingPlace" type="number" min={1} max={5} defaultValue={rules.watchersPerPollingPlace} />
          </Field>
          <Field label="Substitutes per polling place">
            <Input name="substitutesPerPollingPlace" type="number" min={0} max={5} defaultValue={rules.substitutesPerPollingPlace} />
          </Field>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="requireVerifiedRegistration" defaultChecked={rules.requireVerifiedRegistration} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
            Appointees must have verified voter registration
          </label>
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="requireTraining" defaultChecked={rules.requireTraining} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
            Training is required for this election
          </label>
        </Card>
        {state.error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>}
        {state.ok && <p className="rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">{state.ok}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save rules
        </Button>
      </div>
    </form>
  );
}
