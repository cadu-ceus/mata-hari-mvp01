import "server-only";
import { and, count, eq, inArray, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { schema, type DB } from "@/db";
import type { User } from "@/db/schema";
import { logAudit } from "./audit";
import { can } from "./roles";
import { recomputeWeights } from "./poll";

type Request = typeof schema.approvalRequests.$inferSelect;
export type Decision = "approved" | "rejected";

/**
 * Records a human decision on an approval request and applies what that
 * decision means for the module (activating an import, confirming an
 * appointment, making a precinct reference current). Shared by the
 * Approvals page and the module review screens, so both behave the same.
 */
export async function decideRequest(db: DB, user: User, req: Request, decision: Decision, note?: string | null) {
  if (req.module === "system" || !can(user.role, req.module, "approve")) throw new Error("Your role cannot decide this request.");
  if (req.status !== "pending") throw new Error("This request has already been decided.");
  if (decision === "rejected" && !note?.trim()) throw new Error("Please give a reason when rejecting.");
  const cleanNote = note?.trim() || null;

  // Conditional update so two people deciding at once cannot both apply the effect.
  const claimed = await db
    .update(schema.approvalRequests)
    .set({ status: decision, decidedBy: user.id, decidedAt: new Date(), decisionNote: cleanNote })
    .where(and(eq(schema.approvalRequests.id, req.id), eq(schema.approvalRequests.status, "pending")))
    .returning({ id: schema.approvalRequests.id });
  if (claimed.length === 0) throw new Error("This request has already been decided.");

  const effect = await applyEffect(db, user, req, decision, cleanNote);
  await logAudit(db, {
    principalId: req.principalId,
    electionId: req.electionId,
    userId: user.id,
    module: req.module,
    action: `approval.${decision}`,
    entityType: "approval_request",
    entityId: req.id,
    summary: `${decision === "approved" ? "Approved" : "Rejected"}: ${req.title}${effect ? ` (${effect})` : ""}`,
    details: cleanNote ? { note: cleanNote } : undefined,
  });
  return effect;
}

async function applyEffect(db: DB, user: User, req: Request, decision: Decision, note: string | null): Promise<string> {
  if (!req.entityId || !req.electionId) return "";
  const scope = { principalId: req.principalId, electionId: req.electionId };
  const now = new Date();

  if (req.entityType === "import_batch") {
    const [batch] = await db
      .select()
      .from(schema.importBatches)
      .where(and(eq(schema.importBatches.id, req.entityId), eq(schema.importBatches.principalId, scope.principalId)))
      .limit(1);
    if (!batch) return "";
    const table = batch.module === "watchers" ? schema.watchers : schema.personnel;
    // Approving activates the batch, except flagged duplicates, which stay for a record-by-record decision.
    const batchScope = and(
      eq(table.principalId, scope.principalId),
      eq(table.electionId, scope.electionId),
      eq(table.importBatchId, batch.id),
      eq(table.status, "pending_review"),
    );
    const changed = await db
      .update(table)
      .set(
        decision === "approved"
          ? { status: "active", reviewedBy: user.id, reviewedAt: now, updatedAt: now }
          : { status: "rejected", reviewedBy: user.id, reviewedAt: now, updatedAt: now, notes: note },
      )
      .where(decision === "approved" ? and(batchScope, isNull(table.duplicateOfId)) : batchScope)
      .returning({ id: table.id });
    return `${changed.length} record${changed.length === 1 ? "" : "s"} ${decision === "approved" ? "activated" : "rejected"}`;
  }

  if (req.entityType === "watcher_appointment") {
    const [appt] = await db
      .select()
      .from(schema.watcherAppointments)
      .where(and(eq(schema.watcherAppointments.id, req.entityId), eq(schema.watcherAppointments.principalId, scope.principalId)))
      .limit(1);
    if (!appt || appt.status !== "pending_review") return "appointment no longer awaiting review";
    await db
      .update(schema.watcherAppointments)
      .set(
        decision === "approved"
          ? { status: "confirmed", confirmedBy: user.id, confirmedAt: now, reviewNote: note, updatedAt: now }
          : { status: "incomplete", reviewNote: note, updatedAt: now },
      )
      .where(eq(schema.watcherAppointments.id, appt.id));
    if (appt.documentId) {
      await db
        .update(schema.documents)
        .set({ status: decision })
        .where(and(eq(schema.documents.id, appt.documentId), eq(schema.documents.principalId, scope.principalId)));
    }
    return decision === "approved" ? "appointment confirmed" : "returned as incomplete";
  }

  if (req.entityType === "precinct_version") {
    const [version] = await db
      .select()
      .from(schema.precinctVersions)
      .where(
        and(
          eq(schema.precinctVersions.id, req.entityId),
          eq(schema.precinctVersions.principalId, scope.principalId),
          eq(schema.precinctVersions.electionId, scope.electionId),
        ),
      )
      .limit(1);
    if (!version || version.status !== "pending") return "";
    if (decision === "rejected") {
      await db.update(schema.precinctVersions).set({ status: "rejected" }).where(eq(schema.precinctVersions.id, version.id));
      return "reference not adopted";
    }
    await db
      .update(schema.precinctVersions)
      .set({ isCurrent: false })
      .where(and(eq(schema.precinctVersions.principalId, scope.principalId), eq(schema.precinctVersions.electionId, scope.electionId), ne(schema.precinctVersions.id, version.id)));
    await db
      .update(schema.precinctVersions)
      .set({ status: "approved", isCurrent: true, approvedBy: user.id, approvedAt: now })
      .where(eq(schema.precinctVersions.id, version.id));
    await db.update(schema.clusteredPrecincts).set({ lastVerifiedAt: now }).where(eq(schema.clusteredPrecincts.versionId, version.id));
    const relinked = await relinkAppointments(db, scope, version.id);
    await db
      .update(schema.dataSources)
      .set({ version: `${version.publicationVersion}`, status: "Current", lastUpdatedAt: now })
      .where(and(eq(schema.dataSources.principalId, scope.principalId), eq(schema.dataSources.electionId, scope.electionId), eq(schema.dataSources.module, "watchers")));
    return `now current; ${relinked.relinked} appointments re-linked${relinked.orphaned ? `, ${relinked.orphaned} need a new polling place` : ""}`;
  }
  if (req.entityType === "survey_exclusions" || req.entityType === "survey_wave") {
    const [wave] = await db
      .select()
      .from(schema.surveyWaves)
      .where(and(eq(schema.surveyWaves.id, req.entityId), eq(schema.surveyWaves.principalId, scope.principalId), eq(schema.surveyWaves.electionId, scope.electionId)))
      .limit(1);
    if (!wave) return "";
    const r = schema.surveyResponses;
    if (req.entityType === "survey_exclusions") {
      if (decision === "rejected") return "flagged responses returned for record-by-record review";
      const flagged = await db
        .update(r)
        .set({ qcStatus: "excluded", exclusionReason: sql`'Excluded at review: ' || replace(array_to_string(${r.qcFlags}, ', '), '_', ' ')`, reviewedBy: user.id, reviewedAt: now })
        .where(and(eq(r.waveId, wave.id), eq(r.principalId, scope.principalId), eq(r.qcStatus, "flagged")))
        .returning({ id: r.id });
      await recomputeWeights(db, scope, wave.id);
      return `${flagged.length} response${flagged.length === 1 ? "" : "s"} excluded, weights recomputed`;
    }
    if (decision === "rejected") {
      await db.update(schema.surveyWaves).set({ status: "closed" }).where(eq(schema.surveyWaves.id, wave.id));
      return "wave returned to review";
    }
    await db.update(schema.surveyWaves).set({ status: "validated", validatedBy: user.id, validatedAt: now }).where(eq(schema.surveyWaves.id, wave.id));
    await db
      .update(schema.dataSources)
      .set({ name: `SurveyMonkey export: ${wave.name}`, status: "Validated", lastUpdatedAt: now })
      .where(and(eq(schema.dataSources.principalId, scope.principalId), eq(schema.dataSources.electionId, scope.electionId), eq(schema.dataSources.module, "poll")));
    return "wave validated; results published to reports";
  }
  return "";
}

/** Points appointments at the clusters of a newly current version, matching by cluster code. */
export async function relinkAppointments(db: DB, scope: { principalId: string; electionId: string }, versionId: string) {
  const a = schema.watcherAppointments;
  const c = schema.clusteredPrecincts;
  const live = and(eq(a.principalId, scope.principalId), eq(a.electionId, scope.electionId), ne(a.status, "revoked"));
  await db.execute(sql`
    update ${a} set cluster_id = ${c.id}
    from ${c}
    where ${c.versionId} = ${versionId} and ${c.principalId} = ${scope.principalId} and ${c.clusterCode} = ${a.clusterCode}
      and ${a.principalId} = ${scope.principalId} and ${a.electionId} = ${scope.electionId} and ${a.status} <> 'revoked'`);
  const inVersion = db.select({ id: c.id }).from(c).where(eq(c.versionId, versionId));
  const orphaned = await db
    .update(a)
    .set({ clusterId: null })
    .where(and(live, or(isNull(a.clusterId), notInArray(a.clusterId, inVersion))))
    .returning({ id: a.id });
  const [{ n }] = await db.select({ n: count() }).from(a).where(and(live, inArray(a.clusterId, inVersion)));
  return { relinked: n, orphaned: orphaned.length };
}
