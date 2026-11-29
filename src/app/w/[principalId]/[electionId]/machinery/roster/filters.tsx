"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";

type Option = { value: string; label: string };

export function RosterFilters({
  levels,
  cities,
  barangays,
  statuses,
  verifications,
}: {
  levels: Option[];
  cities: Option[];
  barangays: (Option & { cityId: string | null })[];
  statuses: Option[];
  verifications: Option[];
}) {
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

  const city = sp.get("city");
  const select = (name: string, label: string, options: Option[]) => (
    <select
      value={sp.get(name) ?? ""}
      onChange={(e) => set(name === "city" ? { city: e.target.value || null, barangay: null } : { [name]: e.target.value || null })}
      className="h-9 rounded-lg border border-border bg-surface px-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-brand/40"
      aria-label={label}
    >
      <option value="">{label}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  const active = ["q", "level", "city", "barangay", "status", "verification", "leader"].some((k) => sp.get(k));

  return (
    <div className="mb-4 flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
      <div className="relative lg:w-72">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, ID or mobile" className="pl-9" />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {select("level", "All levels", levels)}
        {select("city", "All cities", cities)}
        {select(
          "barangay",
          "All barangays",
          barangays.filter((b) => !city || b.cityId === city),
        )}
        {select("status", "Any status", statuses)}
        {select("verification", "Any verification", verifications)}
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
