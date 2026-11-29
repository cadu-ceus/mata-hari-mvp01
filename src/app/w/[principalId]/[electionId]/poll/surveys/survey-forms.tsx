"use client";

import { useActionState, useState, useTransition } from "react";
import { CheckCircle2, Loader2, Play, Plus, Save, Square } from "lucide-react";
import { addQuestion, advanceWave, createSurvey, createWave, saveWeighting, type FormState } from "../actions";
import { Field, selectClass } from "@/components/form-field";
import { Input, Textarea } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import type { Question, Weighting } from "@/lib/poll-logic";

function Result({ state }: { state: FormState }) {
  if (state.ok)
    return (
      <p className="flex items-center gap-2 rounded-lg bg-ok-soft px-3 py-2 text-sm text-ok">
        <CheckCircle2 className="h-4 w-4" /> {state.ok}
      </p>
    );
  if (state.error) return <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{state.error}</p>;
  return null;
}

export function NewSurveyForm({ principalId, electionId }: { principalId: string; electionId: string }) {
  const [state, action, pending] = useActionState(createSurvey.bind(null, principalId, electionId), {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-3">
      <Field label="Title" error={e.title}>
        <Input name="title" placeholder="e.g. Santa Rosa Issues Survey" />
      </Field>
      <Field label="SurveyMonkey survey ID" hint="Optional. Shown on reports for traceability." error={e.surveymonkeyId}>
        <Input name="surveymonkeyId" placeholder="e.g. 512349876" />
      </Field>
      <Field label="Target population" error={e.population}>
        <Input name="population" placeholder="Registered voters aged 18+ in …" />
      </Field>
      <Field label="Mode" error={e.mode}>
        <select name="mode" className={selectClass} defaultValue="Face-to-face (tablet)">
          <option>Face-to-face (tablet)</option>
          <option>Telephone (CATI)</option>
          <option>Online panel</option>
          <option>Mixed mode</option>
        </select>
      </Field>
      <Field label="Methodology" hint="Sampling design, respondent selection and weighting. Printed on every report." error={e.methodology}>
        <Textarea name="methodology" rows={4} />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="requireEligibility" defaultChecked className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
        The design requires registered-voter eligibility, established separately through The Verifier.
      </label>
      <Result state={state} />
      <Button disabled={pending}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create research project</Button>
    </form>
  );
}

export function AddQuestionForm({ principalId, electionId, surveyId, questions }: { principalId: string; electionId: string; surveyId: string; questions: Question[] }) {
  const [state, action, pending] = useActionState(addQuestion.bind(null, principalId, electionId, surveyId), {});
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2" key={state.ok}>
      <Field label="Question ID" error={e.code}>
        <Input name="code" placeholder={`Q${questions.length + 1}`} />
      </Field>
      <Field label="Wording" error={e.text}>
        <Input name="text" />
      </Field>
      <Field label="Response options" hint="One per line: CODE = Label" error={e.options} className="sm:col-span-2">
        <Textarea name="options" rows={4} placeholder={"YES = Yes\nNO = No\nDK = Don't know"} />
      </Field>
      <Field label="Ask only if (optional)" error={e.conditionIn}>
        <select name="conditionQuestion" className={selectClass} defaultValue="">
          <option value="">Always asked</option>
          {questions.map((q) => (
            <option key={q.code} value={q.code}>
              {q.code}. {q.text.slice(0, 50)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="…answer is one of" hint="Option codes, comma-separated">
        <Input name="conditionIn" placeholder="e.g. CA, CB" />
      </Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="isDemographic" className="h-4 w-4 accent-[var(--brand)]" /> Demographic (usable for cross-tabs and weighting)
      </label>
      <div className="space-y-2 sm:col-span-2">
        <Result state={state} />
        <Button variant="secondary" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add question
        </Button>
      </div>
    </form>
  );
}

export function NewWaveForm({ principalId, electionId, surveyId, suggested }: { principalId: string; electionId: string; surveyId: string; suggested: string }) {
  const [state, action, pending] = useActionState(createWave.bind(null, principalId, electionId, surveyId), {});
  const e = state.fieldErrors ?? {};
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2" key={state.ok}>
      <Field label="Wave name" error={e.name}>
        <Input name="name" defaultValue={suggested} />
      </Field>
      <Field label="Target sample size" error={e.targetSample}>
        <Input name="targetSample" type="number" defaultValue={1000} min={30} />
      </Field>
      <Field label="Fieldwork starts" error={e.fieldStart}>
        <Input name="fieldStart" type="date" defaultValue={today} />
      </Field>
      <Field label="Fieldwork ends" error={e.fieldEnd}>
        <Input name="fieldEnd" type="date" />
      </Field>
      <Field label="Minimum plausible interview length (seconds)" hint="Shorter interviews are flagged as too fast" error={e.minDurationSeconds}>
        <Input name="minDurationSeconds" type="number" defaultValue={240} />
      </Field>
      <Field label="Sampling note and limitations" error={e.samplingNote}>
        <Input name="samplingNote" placeholder="Quota by city, non-response…" />
      </Field>
      <div className="space-y-2 sm:col-span-2">
        <p className="text-xs text-muted">The questionnaire version and weighting targets are copied from the previous wave so results stay comparable.</p>
        <Result state={state} />
        <Button variant="secondary" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Create wave
        </Button>
      </div>
    </form>
  );
}

export function AdvanceWaveButton({ principalId, electionId, waveId, status }: { principalId: string; electionId: string; waveId: string; status: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>({});
  if (status !== "planning" && status !== "fieldwork") return null;
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => setState(await advanceWave(principalId, electionId, waveId)))}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : status === "planning" ? <Play className="h-4 w-4" /> : <Square className="h-4 w-4" />}
        {status === "planning" ? "Start fieldwork" : "Close fieldwork"}
      </Button>
      {state.error && <span className="text-xs text-bad">{state.error}</span>}
    </span>
  );
}

export function WeightingEditor({
  principalId,
  electionId,
  waveId,
  demographics,
  initial,
  locked,
}: {
  principalId: string;
  electionId: string;
  waveId: string;
  demographics: Question[];
  initial: Weighting[];
  locked: boolean;
}) {
  const [targets, setTargets] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(initial.map((t) => [t.question, Object.fromEntries(Object.entries(t.targets).map(([k, v]) => [k, String(Math.round(v * 1000) / 10)]))])),
  );
  const [pending, start] = useTransition();
  const [state, setState] = useState<FormState>({});
  const save = () =>
    start(async () => {
      const payload = Object.entries(targets).map(([question, t]) => ({ question, targets: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, (Number(v) || 0) / 100])) }));
      setState(await saveWeighting(principalId, electionId, waveId, payload));
    });
  return (
    <div className="space-y-4">
      {demographics.map((q) => {
        const on = !!targets[q.code];
        const sum = on ? Object.values(targets[q.code]).reduce((s, v) => s + (Number(v) || 0), 0) : 0;
        return (
          <fieldset key={q.code} className="rounded-lg border border-border p-3" disabled={locked}>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={on}
                className="h-4 w-4 accent-[var(--brand)]"
                onChange={(e) =>
                  setTargets((t) => {
                    const next = { ...t };
                    if (e.target.checked) next[q.code] = Object.fromEntries(q.options.map((o) => [o.code, (100 / q.options.length).toFixed(1)]));
                    else delete next[q.code];
                    return next;
                  })
                }
              />
              Weight by {q.code}. {q.text}
              {on && <span className={Math.abs(sum - 100) > 1.1 ? "ml-auto text-xs text-bad" : "ml-auto text-xs text-muted"}>{sum.toFixed(1)}%</span>}
            </label>
            {on && (
              <div className="mt-2 grid gap-2 sm:grid-cols-4">
                {q.options.map((o) => (
                  <label key={o.code} className="text-xs text-muted">
                    {o.label}
                    <Input
                      type="number"
                      step="0.1"
                      value={targets[q.code][o.code] ?? ""}
                      onChange={(e) => setTargets((t) => ({ ...t, [q.code]: { ...t[q.code], [o.code]: e.target.value } }))}
                      className="mt-0.5"
                    />
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        );
      })}
      <Result state={state} />
      {!locked && (
        <Button size="sm" onClick={save} disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save targets and re-weight
        </Button>
      )}
    </div>
  );
}
