"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { Loader2 } from "lucide-react";
import { selectClass } from "@/components/form-field";
import { cn } from "@/lib/utils";

type Opt = { value: string; label: string };

/** URL-driven survey and wave selectors (plus any extra selects) for Poll pages. */
export function PollPicker({ selects }: { selects: { name: string; label: string; options: Opt[]; value: string | null; resets?: string[] }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  return (
    <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
      {selects.map((s) => (
        <label key={s.name} className="block sm:w-64">
          <span className="mb-1 block text-xs font-medium text-muted">{s.label}</span>
          <select
            className={selectClass}
            value={s.value ?? ""}
            onChange={(e) => {
              const next = new URLSearchParams(sp.toString());
              if (e.target.value) next.set(s.name, e.target.value);
              else next.delete(s.name);
              for (const r of s.resets ?? []) next.delete(r);
              next.delete("page");
              start(() => router.replace(`${pathname}?${next}`, { scroll: false }));
            }}
          >
            {s.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      {pending && <Loader2 className="mb-2 h-4 w-4 animate-spin text-muted" />}
    </div>
  );
}

/** Horizontal percentage bar with an optional 95% margin-of-error whisker. */
export function PctBar({ value, moe, color = "var(--brand)", className }: { value: number | null; moe?: number; color?: string; className?: string }) {
  const v = Math.max(0, Math.min(1, value ?? 0));
  const lo = moe != null && !Number.isNaN(moe) ? Math.max(0, v - moe) : null;
  const hi = moe != null && !Number.isNaN(moe) ? Math.min(1, v + moe) : null;
  return (
    <div className={cn("relative h-2.5 w-full rounded-full bg-surface-2", className)}>
      <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${v * 100}%`, background: color }} />
      {lo != null && hi != null && (
        <div className="absolute top-1/2 h-3.5 -translate-y-1/2 border-x border-fg/50" style={{ left: `${lo * 100}%`, width: `${(hi - lo) * 100}%` }}>
          <div className="absolute top-1/2 h-px w-full bg-fg/50" />
        </div>
      )}
    </div>
  );
}
