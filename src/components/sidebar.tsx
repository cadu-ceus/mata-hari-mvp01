"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BadgeCheck,
  Check,
  ChevronsUpDown,
  ClipboardCheck,
  Eye,
  LayoutDashboard,
  ListChecks,
  Menu,
  Network,
  ScrollText,
  Users,
  X,
  BarChart3,
  ArrowLeftRight,
} from "lucide-react";
import { Logo } from "./logo";
import { cn } from "@/lib/utils";

const ICONS = {
  dashboard: LayoutDashboard,
  approvals: ClipboardCheck,
  machinery: Network,
  watchers: Eye,
  poll: BarChart3,
  verifier: BadgeCheck,
  audit: ScrollText,
  users: Users,
} as const;

export type NavItem = { key: keyof typeof ICONS; label: string; href: string; badge?: number; section: string };

export function Sidebar({
  items,
  principal,
  election,
  elections,
  base,
  footer,
}: {
  items: NavItem[];
  principal: { name: string; description: string | null };
  election: { id: string; contest: string; name: string };
  elections: { id: string; contest: string; name: string; status: string }[];
  base: string;
  footer: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    // Close menus after navigating.
    setLastPath(pathname);
    setOpen(false);
    setSwitcher(false);
  }

  const sections = Array.from(new Set(items.map((i) => i.section)));
  const isActive = (href: string) => (href === base ? pathname === base : pathname.startsWith(href));
  const principalBase = base.split("/").slice(0, 3).join("/");

  const content = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-fg">
      <div className="flex items-center justify-between px-5 py-4 text-white">
        <Link href="/">
          <Logo subtle />
        </Link>
        <button className="cursor-pointer lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="relative px-3">
        <button
          onClick={() => setSwitcher((s) => !s)}
          className="flex w-full cursor-pointer items-center gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-left transition hover:bg-white/10"
        >
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-white">{principal.name}</span>
            <span className="block truncate text-xs text-sidebar-fg/80">{election.contest}</span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0" />
        </button>
        {switcher && (
          <div className="absolute inset-x-3 top-full z-20 mt-1 overflow-hidden rounded-lg border border-white/10 bg-[#141a2e] shadow-xl">
            <div className="px-3 pb-1 pt-2 text-[11px] uppercase tracking-wide text-sidebar-fg/60">Election projects</div>
            {elections.map((e) => (
              <Link
                key={e.id}
                href={`${principalBase}/${e.id}`}
                className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-white/5"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-white">{e.contest}</span>
                  <span className="block truncate text-xs text-sidebar-fg/70">
                    {e.name} · {e.status}
                  </span>
                </span>
                {e.id === election.id && <Check className="h-4 w-4 text-sky-300" />}
              </Link>
            ))}
            <Link
              href="/"
              className="flex items-center gap-2 border-t border-white/10 px-3 py-2.5 text-sm hover:bg-white/5"
            >
              <ArrowLeftRight className="h-4 w-4" /> Switch principal
            </Link>
          </div>
        )}
      </div>

      <nav className="mt-4 flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {sections.map((section) => (
          <div key={section}>
            <div className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-sidebar-fg/50">{section}</div>
            <ul className="space-y-0.5">
              {items
                .filter((i) => i.section === section)
                .map((item) => {
                  const Icon = ICONS[item.key];
                  const active = isActive(item.href);
                  return (
                    <li key={item.key}>
                      <Link
                        href={item.href}
                        className={cn(
                          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition",
                          active ? "bg-sidebar-active font-medium text-white" : "hover:bg-white/5 hover:text-white",
                        )}
                      >
                        <Icon className={cn("h-4 w-4", active && "text-sky-300")} />
                        <span className="flex-1">{item.label}</span>
                        {item.badge ? (
                          <span className="rounded-full bg-amber-400/15 px-1.5 text-xs font-medium text-amber-300">
                            {item.badge}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 px-4 py-3">{footer}</div>
    </div>
  );

  return (
    <>
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-border bg-surface px-4 py-2.5 lg:hidden">
        <button onClick={() => setOpen(true)} className="cursor-pointer" aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </button>
        <span className="truncate px-3 text-sm font-medium">
          {principal.name} · {election.contest}
        </span>
        <ListChecks className="h-5 w-5 opacity-0" />
      </div>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 lg:block">{content}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw]">{content}</div>
        </div>
      )}
    </>
  );
}
