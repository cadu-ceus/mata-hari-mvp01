import { AlertTriangle, ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { getResponses, loadWaveContext, pickerSelects, requireResearch } from "@/lib/poll";
import { MIN_BASE, WAVE_STATUS_META, compareWaves, crosstab, pct, topline } from "@/lib/poll-logic";
import { PctBar, PollPicker } from "@/components/poll-ui";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn, formatDate } from "@/lib/utils";

export const metadata = { title: "Poll results" };

const COLORS = ["#6366f1", "#10b981", "#f59e0b", "#0ea5e9", "#ec4899", "#8b5cf6", "#14b8a6", "#94a3b8"];

export default async function ResultsPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/poll/results">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  await requireResearch(principalId, electionId);
  const scope = { principalId, electionId };
  const ctx = await loadWaveContext(scope, sp);
  const { survey, wave, questions, waves, responses } = ctx;
  if (!survey || !wave) return <Card className="p-6 text-sm text-muted">No survey results yet.</Card>;

  const rows = responses.filter((r) => r.qcStatus === "accepted");
  const substantive = questions.filter((q) => !q.isDemographic);
  const demographics = questions.filter((q) => q.isDemographic);
  const qSel = questions.find((q) => q.code === sp.q) ?? substantive.find((q) => q.code === "Q5") ?? substantive[0];
  const dSel = demographics.find((q) => q.code === sp.by) ?? demographics[1] ?? demographics[0];
  const earlier = waves.filter((w) => w.sequence < wave.sequence && w.status !== "planning");
  const cmpWave = earlier.find((w) => w.id === sp.compare) ?? earlier.at(-1);
  const cmpRows = cmpWave ? (await getResponses(scope, cmpWave.id)).filter((r) => r.qcStatus === "accepted") : [];
  const overall = qSel ? topline(rows, qSel) : null;
  const xt = qSel && dSel ? crosstab(rows, qSel, dSel) : null;
  const sameVersion = cmpWave && cmpWave.questionnaireVersion === wave.questionnaireVersion;

  return (
    <>
      <PollPicker
        selects={[
          ...pickerSelects(ctx),
          { name: "q", label: "Cross-tab: question", value: qSel?.code ?? null, options: substantive.map((q) => ({ value: q.code, label: `${q.code}. ${q.text.slice(0, 48)}` })) },
          { name: "by", label: "…by", value: dSel?.code ?? null, options: demographics.map((q) => ({ value: q.code, label: `${q.code}. ${q.text}` })) },
        ]}
      />
      {wave.status !== "validated" && (
        <div className="mb-6 flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <b>Preliminary.</b> {wave.name} is {WAVE_STATUS_META[wave.status].label.toLowerCase()} and has not passed human research validation. Figures use accepted responses only and may change.
          </span>
        </div>
      )}
      <Card className="mb-6">
        <CardContent className="grid gap-4 pt-5 text-sm sm:grid-cols-2 lg:grid-cols-5">
          <Stat label="Accepted responses (n)" value={rows.length.toLocaleString()} />
          <Stat label="Effective sample size" value={overall ? Math.round(overall.neff).toLocaleString() : "—"} />
          <Stat label="Design effect" value={overall ? overall.designEffect.toFixed(2) : "—"} />
          <Stat label="Margin of error (95%)" value={overall ? `±${(overall.maxMoe * 100).toFixed(1)} pts` : "—"} />
          <Stat label="Fieldwork" value={`${formatDate(wave.fieldStart)} to ${formatDate(wave.fieldEnd)}`} />
        </CardContent>
      </Card>

      <h2 className="mb-3 text-lg font-semibold">Toplines</h2>
      <div className="grid gap-6 lg:grid-cols-2">
        {substantive.map((q) => {
          const t = topline(rows, q);
          return (
            <Card key={q.code}>
              <CardHeader>
                <div>
                  <CardTitle>
                    {q.code}. {q.text}
                  </CardTitle>
                  <CardDescription>
                    Base: {q.condition ? `asked if ${q.condition.question} = ${q.condition.in.join("/")}, ` : "all respondents, "}n = {t.base.toLocaleString()} · ±{(t.maxMoe * 100).toFixed(1)} pts
                  </CardDescription>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {t.base < MIN_BASE ? (
                  <p className="text-sm text-muted">Base below {MIN_BASE}: not reported.</p>
                ) : (
                  t.rows.map((r, i) => (
                    <div key={r.code} className="grid grid-cols-[minmax(0,9rem)_1fr_3.5rem] items-center gap-3 text-sm">
                      <span className="truncate text-muted" title={r.label}>
                        {r.label}
                      </span>
                      <PctBar value={r.weightedPct} moe={r.moe} color={COLORS[i % COLORS.length]} />
                      <span className="text-right font-medium tabular-nums">{pct(r.weightedPct)}</span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {xt && qSel && dSel && (
        <Card className="mt-8">
          <CardHeader>
            <div>
              <CardTitle>
                Cross-tabulation: {qSel.code} by {dSel.text.toLowerCase()}
              </CardTitle>
              <CardDescription>Weighted column percentages. Columns with fewer than {MIN_BASE} respondents are suppressed.</CardDescription>
            </div>
          </CardHeader>
          <Table>
            <THead>
              <tr>
                <TH>{qSel.code}</TH>
                <TH className="text-right">Total</TH>
                {xt.columns.map((c) => (
                  <TH key={c.code} className="text-right">
                    {c.label}
                  </TH>
                ))}
              </tr>
            </THead>
            <TBody>
              {xt.rows.map((o, i) => (
                <TR key={o.code}>
                  <TD className="text-muted">{o.label}</TD>
                  <TD className="text-right font-medium tabular-nums">{pct(xt.total.rows[i].weightedPct)}</TD>
                  {xt.columns.map((c) => (
                    <TD key={c.code} className="text-right tabular-nums">
                      {c.suppressed ? <span className="text-muted">·</span> : pct(c.cells[i])}
                    </TD>
                  ))}
                </TR>
              ))}
              <TR>
                <TD className="text-xs text-muted">Base (n)</TD>
                <TD className="text-right text-xs text-muted">{xt.total.base}</TD>
                {xt.columns.map((c) => (
                  <TD key={c.code} className={cn("text-right text-xs", c.suppressed ? "text-bad" : "text-muted")}>
                    {c.base}
                    {c.suppressed ? " (suppressed)" : ` ±${(c.moe * 100).toFixed(0)}`}
                  </TD>
                ))}
              </TR>
            </TBody>
          </Table>
        </Card>
      )}

      <Card className="mt-8">
        <CardHeader>
          <div>
            <CardTitle>Historical comparison{cmpWave ? `: ${cmpWave.name} → ${wave.name}` : ""}</CardTitle>
            <CardDescription>
              {cmpWave
                ? sameVersion
                  ? "Same questionnaire version and methodology. Changes marked significant pass a two-proportion z-test at 95% on effective sample sizes."
                  : "Questionnaire versions differ; only questions with identical options are compared."
                : "No earlier wave to compare with."}
            </CardDescription>
          </div>
        </CardHeader>
        {cmpWave && qSel && (
          <Table>
            <THead>
              <tr>
                <TH>{qSel.code}</TH>
                <TH className="text-right">{cmpWave.name}</TH>
                <TH className="text-right">{wave.name}</TH>
                <TH className="text-right">Change</TH>
              </tr>
            </THead>
            <TBody>
              {compareWaves(cmpRows, rows, qSel).map((c) => (
                <TR key={c.code}>
                  <TD className="text-muted">{c.label}</TD>
                  <TD className="text-right tabular-nums">{pct(c.before)}</TD>
                  <TD className="text-right tabular-nums">{pct(c.after)}</TD>
                  <TD className="text-right">
                    <span className={cn("inline-flex items-center gap-1 tabular-nums", c.significant ? (c.change > 0 ? "text-ok" : "text-bad") : "text-muted")}>
                      {Math.abs(c.change) < 0.005 ? <Minus className="h-3 w-3" /> : c.change > 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
                      {c.change > 0 ? "+" : ""}
                      {(c.change * 100).toFixed(1)} pts
                      {c.significant && <Badge tone={c.change > 0 ? "ok" : "bad"}>significant</Badge>}
                    </span>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
      <p className="mt-6 text-xs text-muted">
        {survey.methodology} Uncertainty: 95% margins of error on the Kish effective sample size; they cover sampling error only. Synthetic data for the prototype; candidates are placeholders.
      </p>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 font-semibold">{value}</p>
    </div>
  );
}
