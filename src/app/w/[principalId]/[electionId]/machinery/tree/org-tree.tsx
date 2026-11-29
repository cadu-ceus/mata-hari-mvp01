"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { BadgeCheck, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type Node = {
  id: string;
  name: string;
  superiorId: string | null;
  level: string;
  rank: number;
  status: string;
  verified: boolean;
  locality: string;
};

const RANK_COLORS = ["bg-indigo-500", "bg-violet-500", "bg-sky-500", "bg-emerald-500", "bg-slate-400", "bg-amber-500"];

export function OrgTree({ nodes, base }: { nodes: Node[]; base: string }) {
  const { roots, children, size } = useMemo(() => {
    const ids = new Set(nodes.map((n) => n.id));
    const children = new Map<string, Node[]>();
    const roots: Node[] = [];
    for (const n of nodes) {
      if (n.superiorId && ids.has(n.superiorId)) children.set(n.superiorId, [...(children.get(n.superiorId) ?? []), n]);
      else roots.push(n);
    }
    for (const list of children.values()) list.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
    const size = new Map<string, number>();
    const count = (id: string): number => {
      if (size.has(id)) return size.get(id)!;
      const s = (children.get(id) ?? []).reduce((acc, c) => acc + 1 + count(c.id), 0);
      size.set(id, s);
      return s;
    };
    nodes.forEach((n) => count(n.id));
    return { roots: roots.sort((a, b) => a.rank - b.rank), children, size };
  }, [nodes]);

  const minRank = Math.min(...nodes.map((n) => n.rank));
  const [open, setOpen] = useState<Set<string>>(() => new Set(nodes.filter((n) => n.rank <= minRank + 1).map((n) => n.id)));
  const [q, setQ] = useState("");

  const matches = useMemo(() => {
    if (q.trim().length < 2) return null;
    const term = q.toLowerCase();
    return new Set(nodes.filter((n) => n.name.toLowerCase().includes(term)).map((n) => n.id));
  }, [q, nodes]);

  // When searching, open every ancestor of a match.
  const effectiveOpen = useMemo(() => {
    if (!matches) return open;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const s = new Set(open);
    for (const id of matches) {
      let cur = byId.get(id)?.superiorId;
      while (cur) {
        s.add(cur);
        cur = byId.get(cur)?.superiorId ?? null;
      }
    }
    return s;
  }, [matches, open, nodes]);

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(effectiveOpen);
      if (s.has(id) || n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const levels = Array.from(new Map(nodes.map((n) => [n.rank, n.level])).entries()).sort((a, b) => a[0] - b[0]);

  const render = (n: Node, depth: number): React.ReactNode => {
    const kids = children.get(n.id) ?? [];
    const isOpen = effectiveOpen.has(n.id);
    const hit = matches?.has(n.id);
    return (
      <li key={n.id}>
        <div
          className={cn(
            "group flex items-center gap-2 rounded-lg py-1.5 pr-2 transition hover:bg-surface-2",
            hit && "bg-brand-soft ring-1 ring-brand/40",
          )}
          style={{ paddingLeft: depth * 20 + 4 }}
        >
          <button
            type="button"
            onClick={() => kids.length && toggle(n.id)}
            className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted", kids.length ? "cursor-pointer hover:bg-surface" : "opacity-0")}
            aria-label={isOpen ? "Collapse" : "Expand"}
          >
            {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
          <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", RANK_COLORS[(n.rank - 1) % RANK_COLORS.length])} />
          <Link href={`${base}/p/${n.id}`} className={cn("min-w-0 truncate text-sm hover:text-brand", n.status !== "active" && "text-muted")}>
            <span className="font-medium">{n.name}</span>
            <span className="ml-2 text-xs text-muted">
              {n.level}
              {n.locality && ` · ${n.locality}`}
            </span>
          </Link>
          {n.verified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-ok" aria-label="Verified" />}
          {n.status !== "active" && <span className="shrink-0 rounded bg-surface-2 px-1.5 text-[10px] uppercase text-muted">{n.status.replace("_", " ")}</span>}
          {kids.length > 0 && <span className="ml-auto shrink-0 rounded-full bg-surface-2 px-2 text-xs text-muted">{size.get(n.id)}</span>}
        </div>
        {isOpen && kids.length > 0 && (
          <ul className="relative before:absolute before:bottom-2 before:top-0 before:w-px before:bg-border" style={{ ["--d" as string]: depth }}>
            {kids.map((k) => render(k, depth + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person in the tree" className="pl-9" />
        </div>
        {matches && <span className="text-sm text-muted">{matches.size} match{matches.size === 1 ? "" : "es"}</span>}
        <div className="flex gap-2 sm:ml-auto">
          <Button variant="secondary" size="sm" onClick={() => setOpen(new Set(nodes.map((n) => n.id)))}>
            <ChevronsUpDown className="h-4 w-4" /> Expand all
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setOpen(new Set())}>
            <ChevronsDownUp className="h-4 w-4" /> Collapse
          </Button>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-3 text-xs text-muted">
        {levels.map(([rank, title]) => (
          <span key={rank} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2.5 w-2.5 rounded-full", RANK_COLORS[(rank - 1) % RANK_COLORS.length])} />
            {title}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <BadgeCheck className="h-3.5 w-3.5 text-ok" /> Verified
        </span>
      </div>
      <Card className="overflow-x-auto p-3">
        {nodes.length === 0 ? <p className="p-8 text-center text-sm text-muted">No personnel yet.</p> : <ul className="min-w-[480px]">{roots.map((r) => render(r, 0))}</ul>}
      </Card>
    </>
  );
}
