import { CheckCircle2, Hammer } from "lucide-react";
import { MODULE_BY_KEY, type ModuleKey } from "@/lib/modules";
import { PageHeader } from "./page-header";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Badge } from "./ui/badge";

export function ModulePlaceholder({ moduleKey }: { moduleKey: ModuleKey }) {
  const m = MODULE_BY_KEY[moduleKey];
  return (
    <>
      <PageHeader eyebrow={`Module ${m.number}`} title={m.name} description={m.purpose} />
      <Card className="animate-fade-up overflow-hidden">
        <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-center">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <Hammer className="h-7 w-7" />
          </span>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">Coming in step {m.buildStep}</h2>
              <Badge tone="info">Planned</Badge>
            </div>
            <p className="mt-1 text-sm text-muted">
              The shared foundation this module runs on (principal isolation, roles, approvals and audit trail) is
              live now. The module screens arrive in the next build step.
            </p>
          </div>
        </div>
      </Card>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>What this module will do</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2">
            {m.features.map((f) => (
              <li key={f} className="flex items-start gap-2 text-sm">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
                {f}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}
