import { Download, FileSpreadsheet, Lock } from "lucide-react";
import { workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { loadWaveContext, pickerSelects, requireResearch, waveStats } from "@/lib/poll";
import { WAVE_STATUS_META } from "@/lib/poll-logic";
import { PollPicker } from "@/components/poll-ui";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Poll reports" };

export default async function PollReports({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/poll/reports">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await requireResearch(principalId, electionId);
  const ctx = await loadWaveContext({ principalId, electionId }, sp);
  const { survey, wave, responses } = ctx;
  if (!survey || !wave) return <Card className="p-6 text-sm text-muted">No survey data yet.</Card>;
  const base = workspacePath(principalId, electionId, "poll");
  const s = waveStats(wave, responses);
  const q = `survey=${survey.id}&wave=${wave.id}`;
  const dataset = can(user.role, "poll", "approve");
  const reports = [
    { key: "monitoring", title: "Survey monitoring report", description: "Collection progress and submission counts for every wave, with the daily curve.", summary: `${s.collected} of ${s.target} collected` },
    { key: "enumerators", title: "Enumerator report", description: "Administrative performance and data quality by enumerator code.", summary: "Submissions, too-fast, duplicates, incomplete" },
    { key: "validation", title: "Data validation report", description: "Accepted, excluded and flagged responses with reasons. No answers.", summary: `${s.accepted} accepted · ${s.excluded} excluded · ${s.flagged} flagged` },
    { key: "toplines", title: "Polling toplines", description: "Weighted and unweighted frequencies with margins of error.", summary: `${s.accepted} accepted responses` },
    { key: "crosstabs", title: "Cross-tabulation report", description: "Every question by every demographic, with small groups suppressed.", summary: "Weighted column percentages" },
    { key: "historical", title: "Historical survey report", description: "Change between consecutive compatible waves with significance tests.", summary: `${ctx.waves.length} waves` },
    { key: "dataset", title: "Research dataset", description: "Anonymised respondent-level file: case numbers, city, date, weight and answers, with a codebook.", summary: dataset ? "Authorised statistical export" : "Research administrators only", locked: !dataset },
  ];
  return (
    <>
      <PollPicker selects={pickerSelects(ctx)} />
      <Card className="mb-6">
        <CardHeader>
          <div>
            <CardTitle>Methodology disclosure</CardTitle>
            <CardDescription>Printed at the end of every statistical report.</CardDescription>
          </div>
          <Badge tone={WAVE_STATUS_META[wave.status].tone}>{WAVE_STATUS_META[wave.status].label}</Badge>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="text-muted">Survey</dt>
            <dd>
              {survey.code} {survey.title}
            </dd>
            <dt className="text-muted">Population</dt>
            <dd>{survey.population}</dd>
            <dt className="text-muted">Methodology</dt>
            <dd>{survey.methodology}</dd>
            <dt className="text-muted">Fieldwork</dt>
            <dd>
              {formatDate(wave.fieldStart)} to {formatDate(wave.fieldEnd)} · {survey.mode}
            </dd>
            <dt className="text-muted">Sample</dt>
            <dd>
              {s.collected} collected, {s.accepted} accepted after quality control (target {s.target})
            </dd>
            <dt className="text-muted">Weighting</dt>
            <dd>{wave.weighting.length ? `Raking on ${wave.weighting.map((w) => w.question).join(", ")}` : "Unweighted"}</dd>
            <dt className="text-muted">Limitations</dt>
            <dd>{wave.samplingNote ?? "Digitally collected responses are not inherently representative."}</dd>
          </dl>
        </CardContent>
      </Card>
      <p className="mb-4 text-sm text-muted">Every export is recorded in the audit log. Files are CSV (UTF-8) and open in Excel.</p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reports.map((r) => (
          <Card key={r.key} className="flex flex-col p-5">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-brand" />
              <h2 className="font-semibold">{r.title}</h2>
            </div>
            <p className="mt-1 flex-1 text-sm text-muted">{r.description}</p>
            <p className="mt-3 text-sm">{r.summary}</p>
            {r.locked ? (
              <span className="mt-4 inline-flex items-center gap-1 self-start text-sm text-muted">
                <Lock className="h-4 w-4" /> Restricted
              </span>
            ) : (
              <a href={`${base}/export?report=${r.key}&${q}`} className={`${buttonVariants({ variant: "secondary", size: "sm" })} mt-4 self-start`}>
                <Download className="h-4 w-4" /> Download CSV
              </a>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
