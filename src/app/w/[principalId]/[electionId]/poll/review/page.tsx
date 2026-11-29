import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { workspacePath } from "@/lib/access";
import { can } from "@/lib/roles";
import { getEnumerators, loadWaveContext, pickerSelects, requireResearch, waveStats } from "@/lib/poll";
import { QC_FLAG_META, WAVE_STATUS_META, type QcFlag } from "@/lib/poll-logic";
import { PollPicker } from "@/components/poll-ui";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ReviewPanel } from "./review-panel";

export const metadata = { title: "Quality review" };

export default async function ReviewPage({ params, searchParams }: PageProps<"/w/[principalId]/[electionId]/poll/review">) {
  const { principalId, electionId } = await params;
  const sp = await searchParams;
  const { user } = await requireResearch(principalId, electionId);
  const scope = { principalId, electionId };
  const ctx = await loadWaveContext(scope, sp);
  const { wave, responses, questions } = ctx;
  if (!wave) return <Card className="p-6 text-sm text-muted">No wave to review yet.</Card>;
  const db = await getDb();
  const [enumerators, requests] = await Promise.all([
    getEnumerators(scope),
    db
      .select()
      .from(schema.approvalRequests)
      .where(and(eq(schema.approvalRequests.principalId, principalId), eq(schema.approvalRequests.entityId, wave.id), eq(schema.approvalRequests.status, "pending"))),
  ]);
  const enumCode = new Map(enumerators.map((e) => [e.id, e.code]));
  const s = waveStats(wave, responses);
  const view = sp.view === "excluded" ? "excluded" : "flagged";
  const flag = typeof sp.flag === "string" && sp.flag in QC_FLAG_META ? (sp.flag as QcFlag) : null;
  const list = responses
    .filter((r) => r.qcStatus === view && (!flag || r.qcFlags.includes(flag)))
    .map((r) => ({
      id: r.id,
      ref: r.responseRef,
      enumerator: r.enumeratorId ? enumCode.get(r.enumeratorId) ?? "—" : "—",
      collectedAt: r.collectedAt.toISOString(),
      duration: r.durationSeconds,
      complete: r.complete,
      eligibility: r.eligibility,
      flags: r.qcFlags as QcFlag[],
      reason: r.exclusionReason,
      // Answers are shown to research reviewers to judge consistency; no identity is stored with them.
      answers: questions.map((q) => ({ code: q.code, value: r.answers[q.code] ?? "", valid: !r.answers[q.code] || r.answers[q.code] === "NA" || q.options.some((o) => o.code === r.answers[q.code]) })),
    }));
  return (
    <>
      <PollPicker selects={pickerSelects(ctx)} />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        <Badge tone={WAVE_STATUS_META[wave.status].tone}>{WAVE_STATUS_META[wave.status].label}</Badge>
        <span>
          {s.accepted} accepted · {s.flagged} flagged · {s.excluded} excluded of {s.collected} imported
        </span>
      </div>
      <ReviewPanel
        principalId={principalId}
        electionId={electionId}
        base={workspacePath(principalId, electionId, "poll")}
        wave={{ id: wave.id, name: wave.name, status: wave.status }}
        canApprove={can(user.role, "poll", "approve")}
        canManage={can(user.role, "poll", "manage")}
        exclusionRequest={requests.find((r) => r.entityType === "survey_exclusions") ?? null}
        validationRequest={requests.find((r) => r.entityType === "survey_wave") ?? null}
        view={view}
        flag={flag}
        counts={{ flagged: s.flagged, excluded: s.excluded }}
        flagCounts={Object.fromEntries((Object.keys(QC_FLAG_META) as QcFlag[]).map((f) => [f, responses.filter((r) => r.qcStatus === view && r.qcFlags.includes(f)).length]))}
        rows={list}
      />
    </>
  );
}
