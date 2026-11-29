"use client";

import { useActionState, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { deleteLevel, moveLevel, saveLevel, type FormState } from "../actions";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Level = { id: string; title: string; rank: number; isLeadership: boolean; people: number };

function LevelRow({ level, principalId, electionId, first, last }: { level: Level; principalId: string; electionId: string; first: boolean; last: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveLevel.bind(null, principalId, electionId), {});
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand">{level.rank}</span>
      <form action={action} className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
        <input type="hidden" name="id" value={level.id} />
        <Input name="title" defaultValue={level.title} className="sm:max-w-xs" />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" name="isLeadership" defaultChecked={level.isLeadership} className="h-4 w-4 accent-[var(--brand)]" />
          Leadership level
        </label>
        <Button size="sm" variant="secondary" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
        </Button>
        {state.ok && <span className="text-xs text-ok">{state.ok}</span>}
        {state.error && <span className="text-xs text-bad">{state.error}</span>}
      </form>
      <div className="flex items-center gap-1 text-sm text-muted">
        <span className="mr-2 whitespace-nowrap">{level.people.toLocaleString()} people</span>
        <Button size="icon" variant="ghost" disabled={first || busy || level.people > 0} title="Move up" onClick={() => start(() => moveLevel(principalId, electionId, level.id, "up"))}>
          <ArrowUp className="h-4 w-4" />
        </Button>
        <Button size="icon" variant="ghost" disabled={last || busy || level.people > 0} title="Move down" onClick={() => start(() => moveLevel(principalId, electionId, level.id, "down"))}>
          <ArrowDown className="h-4 w-4" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          disabled={busy || level.people > 0}
          title={level.people > 0 ? "People hold this position" : "Remove level"}
          onClick={() =>
            start(async () => {
              const r = await deleteLevel(principalId, electionId, level.id);
              setMsg(r.error ?? null);
            })
          }
        >
          <Trash2 className="h-4 w-4" />
        </Button>
        {msg && <span className="text-xs text-bad">{msg}</span>}
      </div>
    </li>
  );
}

export function LevelEditor({ principalId, electionId, levels }: { principalId: string; electionId: string; levels: Level[] }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveLevel.bind(null, principalId, electionId), {});
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Organisational levels</CardTitle>
          <CardDescription>
            Rename, add or remove positions for this election project. Levels that people hold can be renamed but not moved or removed, so
            reporting lines stay valid.
          </CardDescription>
        </div>
      </CardHeader>
      <ul className="divide-y divide-border border-t border-border">
        {levels.map((l, i) => (
          <LevelRow key={l.id} level={l} principalId={principalId} electionId={electionId} first={i === 0} last={i === levels.length - 1} />
        ))}
      </ul>
      <form action={action} className="flex flex-col gap-2 border-t border-border p-4 sm:flex-row sm:items-center">
        <Input name="title" placeholder="New level, e.g. Sectoral Coordinator" className="sm:max-w-xs" />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" name="isLeadership" defaultChecked className="h-4 w-4 accent-[var(--brand)]" /> Leadership level
        </label>
        <Button size="sm" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Add level at the bottom
        </Button>
        {state.error && <span className="text-xs text-bad">{state.error}</span>}
      </form>
    </Card>
  );
}
