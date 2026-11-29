"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { resolveException, type ResolveState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/form-field";

export function ResolveForm({ principalId, electionId, requestId }: { principalId: string; electionId: string; requestId: string }) {
  const [state, action, pending] = useActionState<ResolveState, FormData>(resolveException.bind(null, principalId, electionId), {});
  if (state.ok) return <span className="text-sm text-ok">{state.ok}</span>;
  return (
    <form action={action} className="flex w-full flex-col gap-2 lg:w-96">
      <input type="hidden" name="requestId" value={requestId} />
      <select name="status" defaultValue="verified" className={selectClass}>
        <option value="verified">Verified after review</option>
        <option value="geographic_discrepancy">Locality differs (registered elsewhere)</option>
        <option value="not_found">Not found in reference</option>
        <option value="not_applicable">Verification not applicable</option>
      </select>
      <Input name="note" placeholder="What did you check?" />
      <Button size="sm" disabled={pending}>
        {pending && <Loader2 className="h-4 w-4 animate-spin" />} Record decision
      </Button>
      {state.error && <p className="text-xs text-bad">{state.error}</p>}
    </form>
  );
}
