import { useId } from "react";
import { cn } from "@/lib/utils";

/** "Mata" means eye: a simple geometric eye mark. */
export function LogoMark({ className }: { className?: string }) {
  // Unique per logo: a page can hold two, and a gradient inside a hidden one does not paint.
  const gradient = useId();
  return (
    <svg viewBox="0 0 32 32" className={cn("h-8 w-8", className)} aria-hidden>
      <rect width="32" height="32" rx="8" fill={`url(#${gradient})`} />
      <path d="M5 16c3-5.5 7-8 11-8s8 2.5 11 8c-3 5.5-7 8-11 8s-8-2.5-11-8Z" fill="none" stroke="white" strokeWidth="2" />
      <circle cx="16" cy="16" r="4" fill="white" />
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="32" y2="32">
          <stop stopColor="#6366f1" />
          <stop offset="1" stopColor="#0ea5e9" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function Logo({ className, subtle }: { className?: string; subtle?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="leading-tight">
        <span className="block text-sm font-semibold tracking-tight">Mata Hari</span>
        <span className={cn("block text-[11px]", subtle ? "text-sidebar-fg/70" : "text-muted")}>MVP-01 prototype</span>
      </span>
    </span>
  );
}
