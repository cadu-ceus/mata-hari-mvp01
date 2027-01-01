"use client";

import { useActionState, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { Role } from "@/db/schema";
import { GLOBAL_ROLES, ROLE_LABELS } from "@/lib/roles";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { keepValues } from "@/lib/submit";
import { cn } from "@/lib/utils";
import { decideAccess, resetCode, saveAccount, type AccountState } from "./actions";

type Scope = { principalId: string; electionId: string };
type Campaign = { id: string; name: string };
type Request = { id: string; name: string; email: string; team: string; referredBy: string; declined: boolean; when: string };
type Account = { id: string; name: string; role: Role; isActive: boolean; hasCode: boolean; principalIds: string[] };

function Hidden({ scope, id }: { scope: Scope; id: string }) {
  return (
    <>
      <input type="hidden" name="principalId" value={scope.principalId} />
      <input type="hidden" name="electionId" value={scope.electionId} />
      <input type="hidden" name="id" value={id} />
    </>
  );
}

function Result({ state }: { state: AccountState }) {
  if (!state.error && !state.ok) return null;
  return (
    <p role="status" className={cn("rounded-lg px-3 py-2 text-sm", state.error ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok")}>
      {state.error ?? state.ok}
    </p>
  );
}

/** Role and campaigns, or a confirmation for roles that open every campaign. */
function useGrant(initial: { role: Role | ""; principalIds: string[] }) {
  const [role, setRole] = useState<Role | "">(initial.role);
  const [chosen, setChosen] = useState(initial.principalIds);
  const [confirmed, setConfirmed] = useState(false);
  const global = role !== "" && GLOBAL_ROLES.includes(role);
  return {
    complete: role !== "" && (global ? confirmed : chosen.length > 0),
    render: (campaigns: Campaign[]) => (
      <>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">Role</span>
          <select
            name="role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value as Role | "");
              setConfirmed(false);
            }}
            className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand/40"
          >
            <option value="">Choose a role</option>
            {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </label>
        {global ? (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-warn-soft px-3 py-3 text-sm text-warn">
            <input
              type="checkbox"
              name="confirmed"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
            />
            {role === "system_admin"
              ? "I understand that a System Administrator can open every campaign and approve other people."
              : "I understand that this role can read every campaign."}
          </label>
        ) : (
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Campaigns</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {campaigns.map((c) => (
                <label key={c.id} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="campaign"
                    value={c.id}
                    checked={chosen.includes(c.id)}
                    onChange={(e) => setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id))}
                    className="h-4 w-4 accent-brand"
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </>
    ),
  };
}

export function AccessRequests({
  scope,
  campaigns,
  requests,
  canDecide,
}: {
  scope: Scope;
  campaigns: Campaign[];
  requests: Request[];
  canDecide: boolean;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  // Kept here, because an approved request leaves the list together with its form.
  const [state, action, pending] = useActionState<AccountState, FormData>(decideAccess, {});
  const current = requests.find((r) => r.id === selected) ?? requests[0];
  const waiting = requests.filter((r) => !r.declined).length;
  return (
    <section className="mb-8" aria-labelledby="access-requests">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="access-requests" className="text-lg font-semibold tracking-tight">
          Access requests
        </h2>
        <span className="text-sm text-muted">{waiting ? `${waiting} waiting` : "Nobody is waiting"}</span>
      </div>
      <div className="mb-3 empty:hidden">
        <Result state={state} />
      </div>
      {current && (
        <div className="grid items-start gap-4 lg:grid-cols-[1fr_1.4fr]">
          <div className="flex flex-col gap-2">
            {requests.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={r.id === current.id}
                onClick={() => setSelected(r.id)}
                className={cn(
                  "cursor-pointer rounded-xl border bg-surface p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
                  r.id === current.id ? "border-brand" : "border-border hover:border-brand/50",
                )}
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold">{r.name}</span>
                  <Badge tone={r.declined ? "bad" : "warn"}>{r.declined ? "Declined" : "Waiting"}</Badge>
                </span>
                <span className="mt-1 block text-sm text-muted">
                  {r.team}, signed up {r.when}
                </span>
              </button>
            ))}
          </div>
          <Card className="p-5">
            <h3 className="text-base font-semibold">{current.name}</h3>
            <p className="break-words text-sm text-muted">{current.email}, confirmed by Google</p>
            <dl className="mt-4 grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-muted">Wants to join</dt>
                <dd className="font-medium">{current.team}</dd>
              </div>
              <div>
                <dt className="text-muted">Asked by</dt>
                <dd className="break-words font-medium">{current.referredBy}</dd>
              </div>
            </dl>
            {canDecide && (
              <DecideForm key={current.id} scope={scope} campaigns={campaigns} request={current} action={action} pending={pending} />
            )}
          </Card>
        </div>
      )}
    </section>
  );
}

function DecideForm({
  scope,
  campaigns,
  request,
  action,
  pending,
}: {
  scope: Scope;
  campaigns: Campaign[];
  request: Request;
  action: (formData: FormData) => void;
  pending: boolean;
}) {
  const grant = useGrant({ role: "", principalIds: [] });
  return (
    <form onSubmit={keepValues(action)} className="mt-5 flex flex-col gap-4">
      <Hidden scope={scope} id={request.id} />
      {grant.render(campaigns)}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="approve" disabled={pending || !grant.complete}>
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Approve
        </Button>
        {!request.declined && (
          <Button type="submit" name="decision" value="decline" variant="secondary" className="text-bad" disabled={pending}>
            Decline
          </Button>
        )}
      </div>
    </form>
  );
}

export function ManageAccount({ scope, campaigns, account }: { scope: Scope; campaigns: Campaign[]; account: Account }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved, save, saving] = useActionState<AccountState, FormData>(saveAccount, {});
  const [reset, sendReset, resetting] = useActionState<AccountState, FormData>(resetCode, {});
  const [isActive, setIsActive] = useState(account.isActive);
  const grant = useGrant(account);
  return (
    <>
      <Button type="button" size="sm" variant="secondary" onClick={() => dialog.current?.showModal()}>
        Manage<span className="sr-only"> {account.name}</span>
      </Button>
      <dialog
        ref={dialog}
        aria-label={`Manage ${account.name}`}
        className="m-auto w-[min(26rem,calc(100vw-2rem))] whitespace-normal rounded-2xl border border-border bg-surface p-6 text-left text-fg shadow-xl backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-semibold">{account.name}</h3>
            <Button type="button" size="sm" variant="ghost" onClick={() => dialog.current?.close()}>
              Close
            </Button>
          </div>
          <form onSubmit={keepValues(save)} className="flex flex-col gap-4">
            <Hidden scope={scope} id={account.id} />
            {grant.render(campaigns)}
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="isActive"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-brand"
              />
              Can log in
            </label>
            <Result state={saved} />
            <Button type="submit" size="sm" disabled={saving || !grant.complete}>
              Save
            </Button>
          </form>
          {account.hasCode && (
            <form action={sendReset}>
              <Hidden scope={scope} id={account.id} />
              <Button type="submit" size="sm" variant="secondary" className="w-full" disabled={resetting}>
                Lost phone: reset login code
              </Button>
            </form>
          )}
          <Result state={reset} />
        </div>
      </dialog>
    </>
  );
}
