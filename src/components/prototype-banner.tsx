import { FlaskConical } from "lucide-react";
import { isDemoMode } from "@/db";

export function PrototypeBanner() {
  return (
    <div className="flex items-center justify-center gap-2 bg-warn-soft px-4 py-1.5 text-center text-xs text-warn">
      <FlaskConical className="h-3.5 w-3.5 shrink-0" />
      <span>
        Prototype with fictional data only. No real voter, personnel or survey records.
        {isDemoMode && " Demo mode: changes reset when the server restarts."}
      </span>
    </div>
  );
}
