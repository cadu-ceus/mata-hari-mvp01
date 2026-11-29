import { NextResponse, type NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { requireWorkspace, workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { logAudit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";
import { getGeography } from "@/lib/machinery";
import { dailyProgress, getEnumerators, getResponses, loadWaveContext, waveStats } from "@/lib/poll";
import { MIN_BASE, QC_FLAG_META, compareWaves, crosstab, enumeratorReport, topline, type QcFlag } from "@/lib/poll-logic";

const REPORTS = ["monitoring", "enumerators", "validation", "toplines", "crosstabs", "historical", "dataset"] as const;
type Report = (typeof REPORTS)[number];
type Cell = string | number | null | undefined;

const r1 = (v: number) => Math.round(v * 1000) / 10;

export async function GET(request: NextRequest, ctx: RouteContext<"/w/[principalId]/[electionId]/poll/export">) {
  const { principalId, electionId } = await ctx.params;
  const { user, principal } = await requireWorkspace(principalId, electionId, "poll");
  const base = workspacePath(principalId, electionId, "poll");
  if (user.role === "enumerator") redirect(base);
  const sp = Object.fromEntries(request.nextUrl.searchParams);
  const report = (REPORTS as readonly string[]).includes(sp.report) ? (sp.report as Report) : "monitoring";
  // The respondent-level dataset is an authorised research export.
  if (report === "dataset" && !can(user.role, "poll", "approve")) redirect(`${workspacePath(principalId, electionId)}/forbidden?area=poll`);
  const scope = { principalId, electionId };
  const data = await loadWaveContext(scope, sp);
  const { survey, wave, waves, questions, responses } = data;
  if (!survey || !wave) return new NextResponse("No survey data.", { status: 404 });
  const enumerators = await getEnumerators(scope);
  const enumCode = new Map(enumerators.map((e) => [e.id, e.code]));
  const accepted = responses.filter((r) => r.qcStatus === "accepted");
  const label = (code: string, ans: string | undefined) => questions.find((q) => q.code === code)?.options.find((o) => o.code === ans)?.label ?? ans ?? "";
  const s = waveStats(wave, responses);
  const disclosure: Cell[][] = [
    [],
    ["Methodology disclosure"],
    ["Survey", `${survey.code} ${survey.title}`],
    ["SurveyMonkey ID", survey.surveymonkeyId],
    ["Wave", `${wave.name} (${wave.status}${wave.validatedAt ? `, validated ${wave.validatedAt.toISOString().slice(0, 10)}` : ", not yet validated: preliminary"})`],
    ["Population", survey.population],
    ["Mode", survey.mode],
    ["Methodology", survey.methodology],
    ["Fieldwork", `${wave.fieldStart} to ${wave.fieldEnd}`],
    ["Sample", `${s.collected} collected, ${s.accepted} accepted after quality control, target ${s.target}`],
    ["Weighting", wave.weighting.length ? `Raking on ${wave.weighting.map((w) => w.question).join(", ")}, weights capped 0.3 to 3` : "Unweighted"],
    ["Uncertainty", "95% margins of error on the Kish effective sample size; sampling error only"],
    ["Limitations", wave.samplingNote ?? "Digitally collected responses are not inherently representative."],
    ["Suppression", `Groups with fewer than ${MIN_BASE} respondents are not reported`],
    ["Note", "Synthetic prototype data. Candidates are placeholders."],
  ];

  let table: Cell[][];
  let count: number;
  let scopeLabel = wave.name;
  if (report === "monitoring") {
    const per = await Promise.all(waves.map(async (w) => ({ w, rows: w.id === wave.id ? responses : await getResponses(scope, w.id) })));
    table = [
      ["Wave", "Status", "Fieldwork start", "Fieldwork end", "Target", "Collected", "Accepted", "Flagged", "Excluded", "Progress %", "Acceptance rate %"],
      ...per.map(({ w, rows }) => {
        const x = waveStats(w, rows);
        return [w.name, w.status, w.fieldStart, w.fieldEnd, x.target, x.collected, x.accepted, x.flagged, x.excluded, r1(x.progress), r1(x.acceptanceRate)];
      }),
      [],
      [`${wave.name}: cumulative collection`],
      ["Fieldwork day", "Collected (cumulative)", "Collection target"],
      ...dailyProgress(wave, responses).map((d) => [d.name, d.collected, d.target]),
      ...disclosure,
    ];
    count = waves.length;
    scopeLabel = "all waves";
  } else if (report === "enumerators") {
    const rep = enumeratorReport(enumerators, responses);
    table = [
      ["Enumerator", "Area", "Active", "Submissions", "Accepted", "Flagged", "Excluded", "Too fast", "Duplicates", "Incomplete", "Median length (min)", "Submissions per day", "Not accepted %", "Last submission"],
      ...rep.map((e) => [e.code, e.area, e.isActive ? "yes" : "no", e.submissions, e.accepted, e.flagged, e.excluded, e.tooFast, e.duplicates, e.incomplete, e.medianSeconds != null ? Math.round(e.medianSeconds / 6) / 10 : null, Math.round(e.perDay * 10) / 10, r1(e.issueRate), e.last?.toISOString()]),
      ...disclosure,
    ];
    count = rep.length;
  } else if (report === "validation") {
    table = [
      ["Response ID", "Enumerator", "Collected at", "Duration (s)", "Complete", "Eligibility", "QC status", "Flags", "Exclusion reason", "Reviewed at"],
      ...responses.map((r) => [
        r.responseRef,
        r.enumeratorId ? enumCode.get(r.enumeratorId) : "",
        r.collectedAt.toISOString(),
        r.durationSeconds,
        r.complete ? "yes" : "no",
        r.eligibility,
        r.qcStatus,
        r.qcFlags.map((f) => QC_FLAG_META[f as QcFlag]?.label ?? f).join("; "),
        r.exclusionReason,
        r.reviewedAt?.toISOString(),
      ]),
      ...disclosure,
    ];
    count = responses.length;
  } else if (report === "toplines") {
    table = [["Question", "Wording", "Option", "n", "Unweighted %", "Weighted %", "MOE ± pts", "Base", "Effective base"]];
    for (const q of questions) {
      const t = topline(accepted, q);
      for (const r of t.rows) table.push([q.code, q.text, r.label, r.n, t.base >= MIN_BASE ? r1(r.pct) : "suppressed", t.base >= MIN_BASE ? r1(r.weightedPct) : "suppressed", r1(r.moe), t.base, Math.round(t.neff)]);
    }
    table.push(...disclosure);
    count = questions.length;
  } else if (report === "crosstabs") {
    table = [["Question", "Option", "Breakdown", "Group", "Group base", "Weighted column %", "Group MOE ± pts"]];
    const dims = questions.filter((q) => q.isDemographic);
    for (const q of questions.filter((x) => !x.isDemographic))
      for (const d of dims) {
        const xt = crosstab(accepted, q, d);
        xt.rows.forEach((o, i) => {
          for (const c of xt.columns) table.push([q.code, o.label, d.text, c.label, c.base, c.suppressed ? "suppressed" : r1(c.cells[i] ?? 0), c.suppressed ? "" : r1(c.moe)]);
        });
      }
    table.push(...disclosure);
    count = table.length;
  } else if (report === "historical") {
    table = [["Question", "Option", "Earlier wave", "Later wave", "Earlier %", "Later %", "Change (pts)", "z", "Significant at 95%"]];
    const usable = waves.filter((w) => w.status !== "planning");
    const rowsBy = new Map(await Promise.all(usable.map(async (w) => [w.id, (await getResponses(scope, w.id)).filter((r) => r.qcStatus === "accepted")] as const)));
    for (let i = 1; i < usable.length; i++) {
      const a = usable[i - 1];
      const b = usable[i];
      if (a.questionnaireVersion !== b.questionnaireVersion) continue;
      for (const q of questions.filter((x) => !x.isDemographic))
        for (const c of compareWaves(rowsBy.get(a.id)!, rowsBy.get(b.id)!, q)) table.push([q.code, c.label, a.name, b.name, r1(c.before), r1(c.after), r1(c.change), Math.round(c.z * 100) / 100, c.significant ? "yes" : "no"]);
    }
    table.push(...disclosure);
    count = table.length - 1 - disclosure.length;
    scopeLabel = "all waves";
  } else {
    // Anonymised: sequential IDs, no response or enumerator IDs, city instead of barangay, date without time.
    const geo = await getGeography();
    const city = (id: string | null) => (id ? geo.barangays.find((b) => b.id === id)?.city ?? "" : "");
    table = [
      ["Case", "Wave", "Interview date", "City/Municipality", "Weight", ...questions.map((q) => q.code)],
      ...accepted.map((r, i) => [`C${String(i + 1).padStart(5, "0")}`, wave.name, r.collectedAt.toISOString().slice(0, 10), city(r.barangayId), r.weight, ...questions.map((q) => label(q.code, r.answers[q.code]))]),
      [],
      ["Codebook"],
      ...questions.map((q) => [q.code, q.text, q.options.map((o) => o.label).join(" | ")]),
      ...disclosure,
    ];
    count = accepted.length;
  }

  const db = await getDb();
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "poll",
    action: `export.${report}`,
    summary: `${user.name} exported the ${report} report for ${survey.code} ${scopeLabel} (${count} rows)`,
  });
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(toCsv(table), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="poll-${report}-${survey.code}-${principal.code}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
