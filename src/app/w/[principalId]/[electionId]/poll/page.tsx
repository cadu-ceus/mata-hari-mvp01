import Link from "next/link";
import { AlertTriangle, CheckCircle2, ClipboardList, Gauge, Target, Timer, Users } from "lucide-react";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { dailyProgress, enumeratorForUser, getEnumerators, loadWaveContext, pickerSelects, waveStats } from "@/lib/poll";
import { QC_FLAG_META, QC_STATUS_META, WAVE_STATUS_META, pct, type QcFlag } from "@/lib/poll-logic";
import { StatCard } from "@/components/stat-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Donut, ProgressLine } from "@/components/charts";
import { Badge } from "@/components/ui/badge";
import { PollPicker } from "@/components/poll-ui";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { formatDate, formatDateTime } from "@/lib/utils";

export const metadata = { title: "The Poll" };

export default async function PollOverview({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/poll">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await requireWorkspace(principalId, electionId, "poll");
  const scope = { principalId, electionId };
  const base = workspacePath(principalId, electionId, "poll");

  if (user.role === "enumerator") return <EnumeratorHome scope={scope} sp={sp} base={base} user={user} />;

  const [ctx, enumerators] = await Promise.all([loadWaveContext(scope, sp), getEnumerators(scope)]);
  const { survey, wave, responses } = ctx;
  if (!survey || !wave) {
    return (
      <Card className="p-8 text-center">
        <p className="font-medium">No research project yet</p>
        <p className="mt-1 text-sm text-muted">Create a survey and its first wave to start importing SurveyMonkey data.</p>
        <Link href={`${base}/surveys`} className="mt-3 inline-block text-sm font-medium text-brand underline">
          Create a research project
        </Link>
      </Card>
    );
  }
  const s = waveStats(wave, responses);
  const progress = dailyProgress(wave, responses);
  const flagCounts = (Object.keys(QC_FLAG_META) as QcFlag[])
    .map((f) => ({ flag: f, n: responses.filter((r) => r.qcStatus === "flagged" && r.qcFlags.includes(f)).length }))
    .filter((x) => x.n > 0);
  const perEnum = enumerators
    .map((e) => {
      const mine = responses.filter((r) => r.enumeratorId === e.id);
      return { e, n: mine.length, flagged: mine.filter((r) => r.qcStatus !== "accepted").length };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => b.flagged / b.n - a.flagged / a.n);

  return (
    <>
      <PollPicker selects={pickerSelects(ctx)} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        <Badge tone={WAVE_STATUS_META[wave.status].tone}>{WAVE_STATUS_META[wave.status].label}</Badge>
        <span>
          Fieldwork {formatDate(wave.fieldStart)} to {formatDate(wave.fieldEnd)} · {survey.mode}
        </span>
        {survey.surveymonkeyId && <span>· SurveyMonkey {survey.surveymonkeyId}</span>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatCard label="Target sample size" value={s.target.toLocaleString()} icon={<Target className="h-4 w-4" />} />
        <StatCard label="Responses collected" value={s.collected.toLocaleString()} icon={<ClipboardList className="h-4 w-4" />} tone="info" delay={40} />
        <StatCard label="Validated responses" value={s.accepted.toLocaleString()} icon={<CheckCircle2 className="h-4 w-4" />} tone="ok" delay={80} hint="Passed quality control" />
        <StatCard label="Collection progress" value={pct(s.progress)} icon={<Gauge className="h-4 w-4" />} delay={120} />
        <StatCard
          label="Flagged for review"
          value={s.flagged}
          icon={<AlertTriangle className="h-4 w-4" />}
          tone="warn"
          delay={160}
          hint={
            s.flagged ? (
              <Link href={`${base}/review?survey=${survey.id}&wave=${wave.id}`} className="text-brand underline">
                Review now
              </Link>
            ) : (
              "Nothing waiting"
            )
          }
        />
        <StatCard label="Acceptance rate" value={pct(s.acceptanceRate, 1)} icon={<Users className="h-4 w-4" />} tone="ok" delay={200} hint={`${s.excluded} excluded`} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Cumulative collection</CardTitle>
              <CardDescription>Responses imported per fieldwork day against a straight-line target.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ProgressLine data={progress} />
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-muted">
                    <th className="py-1 text-left font-medium">Fieldwork day</th>
                    {progress.map((p) => (
                      <th key={p.name} className="px-2 text-right font-medium">
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-1 text-muted">Collected</td>
                    {progress.map((p) => (
                      <td key={p.name} className="px-2 text-right font-medium">
                        {p.collected?.toLocaleString() ?? "—"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-1 text-muted">Target</td>
                    {progress.map((p) => (
                      <td key={p.name} className="px-2 text-right">
                        {p.target.toLocaleString()}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Quality control</CardTitle>
              <CardDescription>Status of every imported response.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <Donut data={(["accepted", "flagged", "excluded"] as const).map((k) => ({ name: QC_STATUS_META[k].label, value: s[k], color: QC_STATUS_META[k].color }))} />
            <ul className="mt-3 space-y-1.5 text-sm">
              {flagCounts.length === 0 && <li className="text-muted">No responses are flagged.</li>}
              {flagCounts.map((f) => (
                <li key={f.flag} className="flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 text-warn" />
                  <span className="flex-1 text-muted">{QC_FLAG_META[f.flag].label}</span>
                  <span className="font-medium">{f.n}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <div>
            <CardTitle>Enumerators to watch</CardTitle>
            <CardDescription>Share of each enumerator&apos;s submissions that were flagged or excluded in this wave.</CardDescription>
          </div>
          <Link href={`${base}/enumerators?survey=${survey.id}&wave=${wave.id}`} className="text-sm font-medium text-brand hover:underline">
            Full report
          </Link>
        </CardHeader>
        <Table>
          <THead>
            <tr>
              <TH>Enumerator</TH>
              <TH className="hidden sm:table-cell">Area</TH>
              <TH className="text-right">Submissions</TH>
              <TH className="text-right">Not accepted</TH>
            </tr>
          </THead>
          <TBody>
            {perEnum.slice(0, 4).map(({ e, n, flagged }) => (
              <TR key={e.id}>
                <TD className="font-mono text-xs">{e.code}</TD>
                <TD className="hidden text-muted sm:table-cell">{e.area}</TD>
                <TD className="text-right">{n}</TD>
                <TD className="text-right">
                  <Badge tone={flagged / n > 0.05 ? "warn" : "neutral"}>
                    {flagged} ({pct(flagged / n, 1)})
                  </Badge>
                </TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
      <p className="mt-6 text-xs text-muted">
        Illustrative, synthetic survey data. Digitally collected responses are not inherently representative; see the methodology on each report.
      </p>
    </>
  );
}

async function EnumeratorHome({ scope, sp, base, user }: { scope: { principalId: string; electionId: string }; sp: Record<string, string | string[] | undefined>; base: string; user: Parameters<typeof enumeratorForUser>[1] }) {
  const me = await enumeratorForUser(scope, user);
  if (!me) {
    return (
      <Card className="p-8 text-center">
        <p className="font-medium">Your account is not linked to an enumerator code</p>
        <p className="mt-1 text-sm text-muted">Ask the research administrator to link it. You can still run eligibility checks.</p>
      </Card>
    );
  }
  const ctx = await loadWaveContext(scope, sp, { enumeratorId: me.id });
  const { wave, responses } = ctx;
  const durations = responses.map((r) => r.durationSeconds ?? 0).sort((a, b) => a - b);
  const median = durations.length ? durations[Math.floor(durations.length / 2)] : 0;
  const flagged = responses.filter((r) => r.qcStatus !== "accepted");
  return (
    <>
      <PollPicker selects={pickerSelects(ctx)} />
      <p className="mb-4 text-sm text-muted">
        You are enumerator <b className="font-mono text-fg">{me.code}</b> ({me.area}). This page shows your own submissions only; answers and results are visible to the research team.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={`Submissions in ${wave?.name ?? "this wave"}`} value={responses.length} icon={<ClipboardList className="h-4 w-4" />} />
        <StatCard label="Flagged or excluded" value={flagged.length} icon={<AlertTriangle className="h-4 w-4" />} tone="warn" hint="Quality checks on your interviews" />
        <StatCard label="Median interview length" value={`${Math.round(median / 60)} min`} icon={<Timer className="h-4 w-4" />} tone="info" hint={wave ? `Minimum plausible: ${Math.round(wave.minDurationSeconds / 60)} min` : undefined} />
      </div>
      <Card className="mt-6">
        <CardHeader>
          <div>
            <CardTitle>Submissions needing attention</CardTitle>
            <CardDescription>Only the quality flag is shown, never the answers.</CardDescription>
          </div>
          <Link href={`${base}/eligibility`} className="text-sm font-medium text-brand hover:underline">
            Run an eligibility check
          </Link>
        </CardHeader>
        <Table>
          <THead>
            <tr>
              <TH>Response ID</TH>
              <TH className="hidden sm:table-cell">Collected</TH>
              <TH>Status</TH>
              <TH>Flags</TH>
            </tr>
          </THead>
          <TBody>
            {flagged.length === 0 && (
              <TR>
                <TD colSpan={4} className="text-muted">
                  None. Every submission passed quality control.
                </TD>
              </TR>
            )}
            {flagged.map((r) => (
              <TR key={r.id}>
                <TD className="font-mono text-xs">{r.responseRef}</TD>
                <TD className="hidden text-muted sm:table-cell">{formatDateTime(r.collectedAt)}</TD>
                <TD>
                  <Badge tone={QC_STATUS_META[r.qcStatus].tone}>{QC_STATUS_META[r.qcStatus].label}</Badge>
                </TD>
                <TD className="text-xs text-muted">{r.qcFlags.map((f) => QC_FLAG_META[f as QcFlag]?.label ?? f).join(", ")}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </Card>
    </>
  );
}
