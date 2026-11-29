import { Card } from "./ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "brand",
  delay = 0,
}: {
  label: string;
  value: string | number;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "brand" | "ok" | "warn" | "info" | "bad";
  delay?: number;
}) {
  const toneClass = {
    brand: "bg-brand-soft text-brand",
    ok: "bg-ok-soft text-ok",
    warn: "bg-warn-soft text-warn",
    info: "bg-info-soft text-info",
    bad: "bg-bad-soft text-bad",
  }[tone];
  return (
    <Card className="animate-fade-up p-5" style={{ animationDelay: `${delay}ms` }}>
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm text-muted">{label}</span>
        {icon && <span className={cn("flex h-8 w-8 items-center justify-center rounded-lg", toneClass)}>{icon}</span>}
      </div>
      <div className="mt-2 text-3xl font-semibold tracking-tight">{typeof value === "number" ? value.toLocaleString() : value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
}
