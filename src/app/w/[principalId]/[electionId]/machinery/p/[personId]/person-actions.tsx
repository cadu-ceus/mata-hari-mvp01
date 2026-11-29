"use client";

import { useActionState, useState } from "react";
import { ArrowRightLeft, BadgeCheck, Check, Loader2, Pencil, Power, X } from "lucide-react";
import { reviewPeople, setPersonActive, transferPerson, updatePerson, verifyPerson, type FormState } from "../../actions";
import type { PersonOptions } from "@/lib/machinery-options";
import type { PersonnelStatus } from "@/db/schema";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field, selectClass } from "@/components/form-field";
import { cn } from "@/lib/utils";

type Person = {
  id: string;
  fullName: string;
  mobile: string | null;
  email: string | null;
  barangayId: string | null;
  zonePurok: string | null;
  notes: string | null;
  status: PersonnelStatus;
  levelId: string;
  superiorId: string | null;
};

type Panel = "edit" | "transfer" | "status" | null;

function Result({ state }: { state: FormState }) {
  if (state.error) return <p className="mt-2 rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">{state.error}</p>;
  if (state.ok) return <p className="mt-2 rounded-md bg-ok-soft px-3 py-2 text-xs text-ok">{state.ok}</p>;
  return null;
}

export function PersonActions({
  principalId,
  electionId,
  person,
  options,
  canApprove,
}: {
  principalId: string;
  electionId: string;
  person: Person;
  options: PersonOptions;
  canApprove: boolean;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const bind = <T,>(fn: (p: string, e: string, s: FormState, f: FormData) => Promise<T>) => fn.bind(null, principalId, electionId);
  const [editState, editAction, editPending] = useActionState(bind(updatePerson), {});
  const [moveState, moveAction, movePending] = useActionState(bind(transferPerson), {});
  const [statusState, statusAction, statusPending] = useActionState(bind(setPersonActive), {});
  const [verifyState, verifyAction, verifyPending] = useActionState(bind(verifyPerson), {});
  const [reviewState, reviewAction, reviewPending] = useActionState(bind(reviewPeople), {});
  const [levelId, setLevelId] = useState(person.levelId);
  const level = options.levels.find((l) => l.id === levelId);
  const reviewed = person.status === "active" || person.status === "inactive";

  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
  const actionBtn = (p: Panel, icon: React.ReactNode, label: string, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => toggle(p)}
      className={cn(
        "flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-40",
        panel === p && "bg-surface-2 font-medium",
      )}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <Card className="p-4">
      {person.status === "pending_review" && canApprove && (
        <form action={reviewAction} className="mb-4 rounded-lg border border-warn/30 bg-warn-soft p-3">
          <input type="hidden" name="ids" value={person.id} />
          <p className="text-sm font-medium text-warn">Awaiting approval</p>
          <p className="mt-0.5 text-xs text-muted">Approving activates the record. Rejecting needs a reason.</p>
          <Input name="note" placeholder="Note (required to reject)" className="mt-3 bg-surface" />
          <div className="mt-2 flex gap-2">
            <Button name="decision" value="reject" variant="secondary" size="sm" className="flex-1" disabled={reviewPending}>
              <X className="h-4 w-4" /> Reject
            </Button>
            <Button name="decision" value="approve" variant="success" size="sm" className="flex-1" disabled={reviewPending}>
              {reviewPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
            </Button>
          </div>
          <Result state={reviewState} />
        </form>
      )}

      <div className="space-y-1">
        {actionBtn("edit", <Pencil className="h-4 w-4 text-muted" />, "Edit details")}
        {panel === "edit" && (
          <form action={editAction} className="space-y-3 rounded-lg border border-border p-3">
            <input type="hidden" name="id" value={person.id} />
            <Field label="Full name">
              <Input name="fullName" defaultValue={person.fullName} />
            </Field>
            <Field label="Mobile">
              <Input name="mobile" defaultValue={person.mobile ?? ""} />
            </Field>
            <Field label="Email">
              <Input name="email" defaultValue={person.email ?? ""} />
            </Field>
            <Field label="Barangay">
              <select name="barangayId" defaultValue={person.barangayId ?? ""} className={selectClass}>
                <option value="">Province-wide</option>
                {options.barangays.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}, {b.city}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Zone or purok">
              <Input name="zonePurok" defaultValue={person.zonePurok ?? ""} />
            </Field>
            <Field label="Notes">
              <Textarea name="notes" rows={2} defaultValue={person.notes ?? ""} />
            </Field>
            <Button size="sm" className="w-full" disabled={editPending}>
              {editPending && <Loader2 className="h-4 w-4 animate-spin" />} Save changes
            </Button>
            <Result state={editState} />
          </form>
        )}

        {actionBtn("transfer", <ArrowRightLeft className="h-4 w-4 text-muted" />, "Transfer or change position", !reviewed)}
        {panel === "transfer" && (
          <form action={moveAction} className="space-y-3 rounded-lg border border-border p-3">
            <input type="hidden" name="id" value={person.id} />
            <Field label="Position">
              <select name="levelId" value={levelId} onChange={(e) => setLevelId(e.target.value)} className={selectClass}>
                {options.levels.slice(1).map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="New superior">
              <select name="superiorId" defaultValue={person.superiorId ?? ""} className={selectClass}>
                <option value="">Choose a leader</option>
                {options.superiors
                  .filter((s) => level && s.rank < level.rank)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
              </select>
            </Field>
            <Button size="sm" className="w-full" disabled={movePending}>
              {movePending && <Loader2 className="h-4 w-4 animate-spin" />} Transfer
            </Button>
            <Result state={moveState} />
          </form>
        )}

        {actionBtn(
          "status",
          <Power className="h-4 w-4 text-muted" />,
          person.status === "inactive" ? "Reactivate" : "Deactivate",
          !reviewed,
        )}
        {panel === "status" && (
          <form action={statusAction} className="space-y-3 rounded-lg border border-border p-3">
            <input type="hidden" name="id" value={person.id} />
            <input type="hidden" name="active" value={person.status === "inactive" ? "true" : "false"} />
            {person.status !== "inactive" && (
              <Field label="Reason">
                <Input name="reason" placeholder="e.g. Withdrew from the campaign" />
              </Field>
            )}
            <Button size="sm" variant={person.status === "inactive" ? "success" : "danger"} className="w-full" disabled={statusPending}>
              {statusPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {person.status === "inactive" ? "Reactivate record" : "Deactivate record"}
            </Button>
            <Result state={statusState} />
          </form>
        )}

        <form action={verifyAction}>
          <input type="hidden" name="id" value={person.id} />
          <button
            type="submit"
            disabled={verifyPending}
            className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-surface-2"
          >
            {verifyPending ? <Loader2 className="h-4 w-4 animate-spin text-brand" /> : <BadgeCheck className="h-4 w-4 text-muted" />}
            Request verification
          </button>
          <Result state={verifyState} />
        </form>
      </div>
    </Card>
  );
}
