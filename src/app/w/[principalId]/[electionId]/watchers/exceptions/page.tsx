import Link from "next/link";
import { AlertOctagon, AlertTriangle, CheckCircle2, Download } from "lucide-react";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { loadWatchersModule } from "@/lib/watchers";
import { EXCEPTION_META, type ExceptionType } from "@/lib/watcher-logic";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const metadata = { title: "Watcher exceptions" };

export default async function ExceptionsPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/watchers/exceptions">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  await requireWorkspace(principalId, electionId, "watchers");
  const { exceptions, watchers } = await loadWatchersModule({ principalId, electionId });
  const base = workspacePath(principalId, electionId, "watchers");
  const type = typeof sp.type === "string" && sp.type in EXCEPTION_META ? (sp.type as ExceptionType) : null;
  const shown = type ? exceptions.filter((e) => e.type === type) : exceptions;
  const counts = exceptions.reduce<Partial<Record<ExceptionType, number>>>((m, e) => ({ ...m, [e.type]: (m[e.type] ?? 0) + 1 }), {});
  const name = new Map(watchers.map((w) => [w.id, w]));

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          {exceptions.length} open exception{exceptions.length === 1 ? "" : "s"} · {exceptions.filter((e) => e.severity === "high").length} high severity. Exceptions clear
          automatically once the record is fixed.
        </p>
        <a href={`${base}/export?report=exceptions`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Download className="h-4 w-4" /> Exception report
        </a>
      </div>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
        <Link href={`${base}/exceptions`} className={cn("whitespace-nowrap rounded-full border px-3 py-1 text-sm", !type ? "border-brand bg-brand-soft text-brand" : "border-border text-muted hover:text-fg")}>
          All ({exceptions.length})
        </Link>
        {(Object.keys(EXCEPTION_META) as ExceptionType[])
          .filter((t) => counts[t])
          .map((t) => (
            <Link
              key={t}
              href={`${base}/exceptions?type=${t}`}
              className={cn("whitespace-nowrap rounded-full border px-3 py-1 text-sm", type === t ? "border-brand bg-brand-soft text-brand" : "border-border text-muted hover:text-fg")}
            >
              {EXCEPTION_META[t].label} ({counts[t]})
            </Link>
          ))}
      </div>
      {type && <p className="mb-3 text-sm text-muted">{EXCEPTION_META[type].description}</p>}
      {shown.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-12 text-center">
          <CheckCircle2 className="h-8 w-8 text-ok" />
          <p className="font-medium">No exceptions</p>
          <p className="text-sm text-muted">Every appointment passes the configured checks.</p>
        </Card>
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {shown.map((e) => (
              <li key={e.key} className="flex items-start gap-3 p-4">
                {e.severity === "high" ? <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-bad" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium">{e.title}</span>
                    <Badge tone={e.severity === "high" ? "bad" : "warn"}>{EXCEPTION_META[e.type].label}</Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-muted">{e.detail}</p>
                  <div className="mt-1 flex flex-wrap gap-3 text-xs">
                    {e.watcherIds.map((id) => (
                      <Link key={id} href={`${base}/registry/${id}`} className="text-brand hover:underline">
                        Open {name.get(id)?.watcherId ?? "record"}
                      </Link>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
