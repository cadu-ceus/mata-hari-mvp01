"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";

type Option = { value: string; label: string; parent?: string | null };
export type FilterSelect = { name: string; label: string; options: Option[]; dependsOn?: string };

/** URL-driven search box and selects. A select with dependsOn only shows options whose parent matches. */
export function QueryFilters({ selects, placeholder = "Search" }: { selects: FilterSelect[]; placeholder?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(sp.get("q") ?? "");

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    start(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };

  useEffect(() => {
    if ((sp.get("q") ?? "") === q) return;
    const t = setTimeout(() => set({ q: q || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const active = ["q", ...selects.map((s) => s.name)].some((k) => sp.get(k));

  return (
    <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
      <div className="relative lg:w-72">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} className="pl-9" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {selects.map((s) => {
          const parent = s.dependsOn ? sp.get(s.dependsOn) : null;
          const dependents = selects.filter((d) => d.dependsOn === s.name).map((d) => d.name);
          return (
            <select
              key={s.name}
              value={sp.get(s.name) ?? ""}
              onChange={(e) => set({ [s.name]: e.target.value || null, ...Object.fromEntries(dependents.map((d) => [d, null])) })}
              className="h-9 rounded-lg border border-border bg-surface px-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-brand/40"
              aria-label={s.label}
            >
              <option value="">{s.label}</option>
              {s.options
                .filter((o) => !parent || o.parent === parent)
                .map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
            </select>
          );
        })}
      </div>
      {active && (
        <button
          onClick={() => {
            setQ("");
            start(() => router.replace(pathname, { scroll: false }));
          }}
          className="inline-flex cursor-pointer items-center gap-1 text-sm text-muted hover:text-fg"
        >
          <X className="h-3.5 w-3.5" /> Clear filters
        </button>
      )}
      {pending && <Loader2 className="h-4 w-4 animate-spin text-brand" />}
    </div>
  );
}
