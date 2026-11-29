"use client";

import { useActionState, useMemo, useState } from "react";
import { BadgeCheck, Check, FileUp, GraduationCap, Loader2, MapPinned, Pencil, Power, Save, X } from "lucide-react";
import {
  assignWatcher,
  reviewWatchers,
  revokeAppointment,
  saveQualification,
  setTraining,
  setWatcherActive,
  updateWatcher,
  uploadAppointmentDocument,
  verifyWatcher,
  type FormState,
} from "../../actions";
import type { AppointmentStatus, PersonnelStatus, QualificationStatus, TrainingStatus } from "@/db/schema";
import { AUTO_REQUIREMENT, DOCUMENT_CHECKLIST, TRAINING_META, type Requirement } from "@/lib/watcher-logic";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field, selectClass } from "@/components/form-field";
import { cn } from "@/lib/utils";

function Result({ state }: { state: FormState }) {
  return (
    <>
      {state.error && <p className="mt-2 rounded-md bg-bad-soft px-3 py-2 text-xs text-bad">{state.error}</p>}
      {state.ok && <p className="mt-2 rounded-md bg-ok-soft px-3 py-2 text-xs text-ok">{state.ok}</p>}
      {state.warnings?.map((w) => (
        <p key={w} className="mt-2 rounded-md bg-warn-soft px-3 py-2 text-xs text-warn">
          {w}
        </p>
      ))}
    </>
  );
}

type Bound = (s: FormState, f: FormData) => Promise<FormState>;
const useBound = (fn: (p: string, e: string, s: FormState, f: FormData) => Promise<FormState>, p: string, e: string) =>
  useActionState<FormState, FormData>(fn.bind(null, p, e) as Bound, {});

/* ------------------------------ Side actions ------------------------------ */

type WatcherLite = {
  id: string;
  fullName: string;
  mobile: string | null;
  email: string | null;
  barangayId: string | null;
  appointingEntity: string;
  notes: string | null;
  status: PersonnelStatus;
  trainingStatus: TrainingStatus;
};

type Panel = "edit" | "training" | "status" | null;

export function WatcherActions({
  principalId,
  electionId,
  watcher,
  barangays,
  canApprove,
}: {
  principalId: string;
  electionId: string;
  watcher: WatcherLite;
  barangays: { id: string; name: string; city: string }[];
  canApprove: boolean;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const [reviewState, reviewAction, reviewPending] = useBound(reviewWatchers, principalId, electionId);
  const [verifyState, verifyAction, verifyPending] = useBound(verifyWatcher, principalId, electionId);
  const [editState, editAction, editPending] = useBound(updateWatcher, principalId, electionId);
  const [trainState, trainAction, trainPending] = useBound(setTraining, principalId, electionId);
  const [statusState, statusAction, statusPending] = useBound(setWatcherActive, principalId, electionId);
  const reviewed = watcher.status === "active" || watcher.status === "inactive";
  const groups = useMemo(() => {
    const m = new Map<string, typeof barangays>();
    for (const b of barangays) m.set(b.city, [...(m.get(b.city) ?? []), b]);
    return Array.from(m.entries());
  }, [barangays]);

  const btn = (p: Panel, icon: React.ReactNode, label: string, disabled = false) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setPanel((cur) => (cur === p ? null : p))}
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
      {watcher.status === "pending_review" && canApprove && (
        <form action={reviewAction} className="mb-4 rounded-lg border border-warn/30 bg-warn-soft p-3">
          <input type="hidden" name="ids" value={watcher.id} />
          <p className="text-sm font-medium text-warn">Registration awaiting approval</p>
          <Input name="note" placeholder="Note (required to reject)" className="mt-2" />
          <div className="mt-2 flex gap-2">
            <Button name="decision" value="reject" variant="secondary" size="sm" disabled={reviewPending}>
              <X className="h-4 w-4" /> Reject
            </Button>
            <Button name="decision" value="approve" variant="success" size="sm" disabled={reviewPending}>
              {reviewPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
            </Button>
          </div>
        </form>
      )}
      <Result state={reviewState} />
      <form action={verifyAction}>
        <input type="hidden" name="id" value={watcher.id} />
        <button
          type="submit"
          disabled={verifyPending}
          className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-surface-2 disabled:opacity-50"
        >
          {verifyPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4 text-ok" />}
          Request registration verification
        </button>
        <Result state={verifyState} />
      </form>
      {btn("edit", <Pencil className="h-4 w-4 text-brand" />, "Edit details")}
      {panel === "edit" && (
        <form action={editAction} className="space-y-3 rounded-lg bg-surface-2 p-3">
          <input type="hidden" name="id" value={watcher.id} />
          <Field label="Full name">
            <Input name="fullName" defaultValue={watcher.fullName} />
          </Field>
          <Field label="Mobile">
            <Input name="mobile" defaultValue={watcher.mobile ?? ""} />
          </Field>
          <Field label="Email">
            <Input name="email" type="email" defaultValue={watcher.email ?? ""} />
          </Field>
          <Field label="Registered in (barangay)">
            <select name="barangayId" defaultValue={watcher.barangayId ?? ""} className={selectClass}>
              {groups.map(([city, items]) => (
                <optgroup key={city} label={city}>
                  {items.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
          <Field label="Appointing entity">
            <Input name="appointingEntity" defaultValue={watcher.appointingEntity} />
          </Field>
          <Field label="Notes">
            <Textarea name="notes" rows={2} defaultValue={watcher.notes ?? ""} />
          </Field>
          <Button size="sm" disabled={editPending}>
            {editPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
          </Button>
          <Result state={editState} />
        </form>
      )}
      {btn("training", <GraduationCap className="h-4 w-4 text-info" />, "Training status")}
      {panel === "training" && (
        <form action={trainAction} className="space-y-3 rounded-lg bg-surface-2 p-3">
          <input type="hidden" name="id" value={watcher.id} />
          <select name="trainingStatus" defaultValue={watcher.trainingStatus} className={selectClass}>
            {Object.entries(TRAINING_META).map(([value, m]) => (
              <option key={value} value={value}>
                {m.label}
              </option>
            ))}
          </select>
          <Button size="sm" disabled={trainPending}>
            {trainPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save
          </Button>
          <Result state={trainState} />
        </form>
      )}
      {btn("status", <Power className="h-4 w-4 text-bad" />, watcher.status === "inactive" ? "Reactivate" : "Deactivate", !reviewed)}
      {panel === "status" && (
        <form action={statusAction} className="space-y-3 rounded-lg bg-surface-2 p-3">
          <input type="hidden" name="id" value={watcher.id} />
          <input type="hidden" name="active" value={watcher.status === "inactive" ? "true" : "false"} />
          {watcher.status !== "inactive" && <Input name="reason" placeholder="Reason for deactivating" />}
          <Button size="sm" variant={watcher.status === "inactive" ? "success" : "danger"} disabled={statusPending}>
            {statusPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {watcher.status === "inactive" ? "Reactivate" : "Deactivate"}
          </Button>
          <Result state={statusState} />
        </form>
      )}
    </Card>
  );
}

/* ------------------------------ Qualification ----------------------------- */

export function QualificationForm({
  principalId,
  electionId,
  watcherId,
  requirements,
  values,
  verified,
  requireVerified,
  status,
  note,
}: {
  principalId: string;
  electionId: string;
  watcherId: string;
  requirements: Requirement[];
  values: Record<string, boolean>;
  verified: boolean;
  requireVerified: boolean;
  status: QualificationStatus;
  note: string | null;
}) {
  const [state, action, pending] = useBound(saveQualification, principalId, electionId);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={watcherId} />
      <ul className="space-y-2">
        {requirements.map((r) =>
          r.key === AUTO_REQUIREMENT ? (
            <li key={r.key} className="flex items-start gap-3 text-sm">
              <input type="checkbox" checked={verified} readOnly disabled className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
              <span>
                {r.label}
                <span className="block text-xs text-muted">
                  {verified ? "Confirmed by The Verifier." : requireVerified ? "Waiting for The Verifier. Cannot be ticked by hand." : "Not required for this election."}
                </span>
              </span>
            </li>
          ) : (
            <li key={r.key}>
              <label className="flex cursor-pointer items-start gap-3 text-sm">
                <input type="checkbox" name={`req_${r.key}`} defaultChecked={!!values[r.key]} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
                <span>
                  {r.label}
                  {!r.required && <span className="ml-1 text-xs text-muted">(optional)</span>}
                </span>
              </label>
            </li>
          ),
        )}
      </ul>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field label="Note">
          <Input name="note" defaultValue={note ?? ""} placeholder="Basis of the decision (required if not qualified)" />
        </Field>
        <select name="decision" defaultValue={status} className={cn(selectClass, "sm:w-44")} aria-label="Decision">
          <option value="pending">Review pending</option>
          <option value="qualified">Qualified</option>
          <option value="not_qualified">Not qualified</option>
        </select>
      </div>
      <Button size="sm" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save review
      </Button>
      <Result state={state} />
    </form>
  );
}

/* ------------------------------- Appointment ------------------------------ */

type ClusterOption = { id: string; label: string; group: string; watchers: number; substitutes: number; sameCity: boolean };

export function AppointmentPanel({
  principalId,
  electionId,
  watcher,
  appointment,
  options,
  limits,
}: {
  principalId: string;
  electionId: string;
  watcher: { id: string; status: PersonnelStatus; fullName: string };
  appointment: { id: string; status: AppointmentStatus } | null;
  options: ClusterOption[];
  limits: { watchers: number; substitutes: number };
}) {
  const [assignState, assignAction, assignPending] = useBound(assignWatcher, principalId, electionId);
  const [uploadState, uploadAction, uploadPending] = useBound(uploadAppointmentDocument, principalId, electionId);
  const [revokeState, revokeAction, revokePending] = useBound(revokeAppointment, principalId, electionId);
  const [capacity, setCapacity] = useState<"watcher" | "substitute">("watcher");
  const [openOnly, setOpenOnly] = useState(true);
  const [revoking, setRevoking] = useState(false);
  const groups = useMemo(() => {
    const m = new Map<string, ClusterOption[]>();
    const sorted = [...options].sort((a, b) => Number(b.sameCity) - Number(a.sameCity));
    for (const o of sorted) {
      const full = capacity === "watcher" ? o.watchers >= limits.watchers : o.substitutes >= limits.substitutes;
      if (openOnly && full) continue;
      const g = `${o.group}${o.sameCity ? " (watcher's city)" : ""}`;
      m.set(g, [...(m.get(g) ?? []), o]);
    }
    return Array.from(m.entries());
  }, [options, capacity, openOnly, limits]);

  if (!appointment) {
    if (watcher.status !== "active") return <p className="text-sm text-muted">The registration must be approved before the watcher can be appointed.</p>;
    return (
      <form action={assignAction} className="space-y-3 rounded-lg bg-surface-2 p-4">
        {revokeState.ok && <Result state={revokeState} />}
        <input type="hidden" name="watcherId" value={watcher.id} />
        <p className="flex items-center gap-2 text-sm font-medium">
          <MapPinned className="h-4 w-4 text-brand" /> Assign to a polling place
        </p>
        <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
          <select name="capacity" value={capacity} onChange={(e) => setCapacity(e.target.value as "watcher" | "substitute")} className={cn(selectClass, "sm:w-36")}>
            <option value="watcher">Watcher</option>
            <option value="substitute">Substitute</option>
          </select>
          <select name="clusterId" className={selectClass} defaultValue="">
            <option value="" disabled>
              Choose a clustered precinct
            </option>
            {groups.map(([g, items]) => (
              <optgroup key={g} label={g}>
                {items.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                    {capacity === "watcher" ? (o.watchers ? ` (${o.watchers} assigned)` : "") : o.substitutes ? ` (${o.substitutes} substitute)` : ""}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--brand)]" />
          Only show polling places with room under the representation limit
        </label>
        <Button size="sm" disabled={assignPending}>
          {assignPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPinned className="h-4 w-4" />} Assign
        </Button>
        <Result state={assignState} />
      </form>
    );
  }

  return (
    <div className="space-y-3">
      <Result state={assignState} />
      {appointment.status !== "confirmed" && (
        <form action={uploadAction} className="space-y-3 rounded-lg bg-surface-2 p-4">
          <input type="hidden" name="appointmentId" value={appointment.id} />
          <p className="flex items-center gap-2 text-sm font-medium">
            <FileUp className="h-4 w-4 text-brand" /> {appointment.status === "assigned" ? "Upload the signed appointment document" : "Upload a corrected document"}
          </p>
          <input
            type="file"
            name="file"
            accept="application/pdf,image/jpeg,image/png"
            className="block w-full text-sm file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-sm"
          />
          <fieldset className="space-y-1.5">
            <legend className="mb-1 text-xs text-muted">Completeness check (confirm each item in the document)</legend>
            {DOCUMENT_CHECKLIST.map((i) => (
              <label key={i.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name={`chk_${i.key}`} className="h-4 w-4 accent-[var(--brand)]" />
                {i.label}
              </label>
            ))}
          </fieldset>
          <p className="text-xs text-muted">PDF, JPG or PNG up to 2 MB. A complete document goes to an administrator for confirmation.</p>
          <Button size="sm" disabled={uploadPending}>
            {uploadPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} Upload
          </Button>
          <Result state={uploadState} />
        </form>
      )}
      {revoking ? (
        <form action={revokeAction} className="flex flex-col gap-2 rounded-lg border border-bad/30 p-3 sm:flex-row">
          <input type="hidden" name="appointmentId" value={appointment.id} />
          <Input name="reason" placeholder={`Reason for revoking ${watcher.fullName}'s appointment`} autoFocus />
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setRevoking(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="danger" disabled={revokePending}>
              {revokePending && <Loader2 className="h-4 w-4 animate-spin" />} Revoke
            </Button>
          </div>
          <Result state={revokeState} />
        </form>
      ) : (
        <button type="button" onClick={() => setRevoking(true)} className="cursor-pointer text-sm text-bad hover:underline">
          Revoke appointment
        </button>
      )}
    </div>
  );
}
