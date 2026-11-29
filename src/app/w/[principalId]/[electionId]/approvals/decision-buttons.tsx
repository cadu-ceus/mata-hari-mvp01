"use client";

import { useActionState, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { decideApproval, type DecideState } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function DecisionButtons({
  principalId,
  electionId,
  requestId,
}: {
  principalId: string;
  electionId: string;
  requestId: string;
}) {
  const [state, action, pending] = useActionState<DecideState, FormData>(decideApproval, {});
  const [rejecting, setRejecting] = useState(false);
  return (
    <form action={action} className="flex flex-col items-stretch gap-2 sm:items-end">
      <input type="hidden" name="principalId" value={principalId} />
      <input type="hidden" name="electionId" value={electionId} />
      <input type="hidden" name="requestId" value={requestId} />
      {rejecting && <Input name="note" placeholder="Reason for rejecting" autoFocus className="sm:w-64" />}
      <div className="flex gap-2">
        {rejecting ? (
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setRejecting(false)}>
              Cancel
            </Button>
            <Button type="submit" name="decision" value="rejected" variant="danger" size="sm" disabled={pending}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Confirm reject
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => setRejecting(true)}>
              <X className="h-4 w-4" /> Reject
            </Button>
            <Button type="submit" name="decision" value="approved" variant="success" size="sm" disabled={pending}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve
            </Button>
          </>
        )}
      </div>
      {state.error && <p className="text-xs text-bad">{state.error}</p>}
    </form>
  );
}
