import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { schema, type DB } from "@/db";
import type { Module, VerificationStatus } from "@/db/schema";
import { logAudit } from "./audit";

/**
 * The Verifier: a purpose-limited shared service (spec section 6).
 *
 * Modules never read the reference records. They send a purpose-specific
 * request and get back ONLY a status. Anything other than a clean single
 * match in the stated locality is routed to human review: a missing record
 * is not proof of ineligibility and a name match is not proof of identity.
 */

export const PERMITTED_PURPOSES: Record<Exclude<Module, "system" | "verifier">, string[]> = {
  machinery: ["Personnel registration check"],
  watchers: ["Watcher qualification check"],
  poll: ["Research eligibility check"],
};

export const STATUS_META: Record<VerificationStatus, { label: string; tone: "ok" | "warn" | "bad" | "info" | "neutral"; meaning: string }> = {
  verified: { label: "Verified", tone: "ok", meaning: "Registration confirmed against applicable records." },
  pending: { label: "Pending", tone: "neutral", meaning: "Verification has not been completed." },
  ambiguous: { label: "Ambiguous", tone: "warn", meaning: "More than one possible record or insufficient information." },
  not_found: { label: "Not found", tone: "warn", meaning: "No corresponding entry in available reference." },
  geographic_discrepancy: { label: "Geographic discrepancy", tone: "warn", meaning: "Registration locality requires further review." },
  outdated_reference: { label: "Outdated reference", tone: "info", meaning: "A more recent applicable reference is needed." },
  manual_review: { label: "Manual review", tone: "info", meaning: "Authorised human verification required." },
  not_applicable: { label: "Not applicable", tone: "neutral", meaning: "Verification is not required for stated purpose." },
};

export class OutOfScope extends Error {}

export type VerifyInput = {
  principalId: string;
  electionId: string;
  module: keyof typeof PERMITTED_PURPOSES;
  purpose: string;
  subjectType: "personnel" | "watcher" | "respondent";
  subjectId: string;
  subjectLabel: string;
  nameKey: string;
  barangayId: string | null;
  requestedBy: string;
};

/** Returns the status the requesting module may store. */
export async function requestVerification(db: DB, input: VerifyInput): Promise<VerificationStatus> {
  if (!PERMITTED_PURPOSES[input.module]?.includes(input.purpose)) {
    await logAudit(db, {
      principalId: input.principalId,
      electionId: input.electionId,
      userId: input.requestedBy,
      module: "verifier",
      action: "verification.rejected_scope",
      summary: `Rejected out-of-scope verification request from ${input.module}: "${input.purpose}"`,
    });
    throw new OutOfScope(`Purpose "${input.purpose}" is not permitted for ${input.module}.`);
  }

  const [reference] = await db
    .select()
    .from(schema.verificationReferences)
    .where(eq(schema.verificationReferences.isCurrent, true))
    .orderBy(desc(schema.verificationReferences.publishedAt))
    .limit(1);

  let automated: VerificationStatus;
  let candidateCount = 0;
  if (!reference) {
    automated = "outdated_reference";
  } else {
    const candidates = await db
      .select({ barangayId: schema.voterReferenceRecords.barangayId, cityId: schema.voterReferenceRecords.cityId })
      .from(schema.voterReferenceRecords)
      .where(and(eq(schema.voterReferenceRecords.referenceId, reference.id), eq(schema.voterReferenceRecords.nameKey, input.nameKey)));
    candidateCount = candidates.length;
    if (candidates.length === 0) automated = "not_found";
    else if (candidates.length > 1) automated = "ambiguous";
    else if (!input.barangayId) automated = "ambiguous";
    else if (candidates[0].barangayId === input.barangayId) automated = "verified";
    else automated = "geographic_discrepancy";
  }

  const requiresReview = automated !== "verified";
  const status: VerificationStatus = requiresReview ? "manual_review" : "verified";
  const [req] = await db
    .insert(schema.verificationRequests)
    .values({
      principalId: input.principalId,
      electionId: input.electionId,
      module: input.module,
      purpose: input.purpose,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      subjectLabel: input.subjectLabel,
      referenceId: reference?.id ?? null,
      automatedResult: automated,
      status,
      candidateCount,
      requiresReview,
      requestedBy: input.requestedBy,
      resolvedAt: requiresReview ? null : new Date(),
    })
    .returning();

  await logAudit(db, {
    principalId: input.principalId,
    electionId: input.electionId,
    userId: input.requestedBy,
    module: "verifier",
    action: "verification.request",
    entityType: "verification_request",
    entityId: req.id,
    summary: `Verification for ${input.subjectLabel}: ${STATUS_META[automated].label}${requiresReview ? " (routed to human review)" : ""}`,
    details: { purpose: input.purpose, reference: reference?.version ?? null },
  });
  return status;
}

/** A Verification Officer resolves a request that needed review, and the subject record is updated. */
export async function resolveVerification(
  db: DB,
  opts: { requestId: string; principalId: string; status: "verified" | "not_found" | "not_applicable" | "geographic_discrepancy"; note: string; userId: string },
) {
  const [req] = await db
    .select()
    .from(schema.verificationRequests)
    .where(and(eq(schema.verificationRequests.id, opts.requestId), eq(schema.verificationRequests.principalId, opts.principalId)))
    .limit(1);
  if (!req) throw new Error("Request not found.");
  if (!req.requiresReview || req.resolvedAt) throw new Error("This request has already been resolved.");

  await db
    .update(schema.verificationRequests)
    .set({ status: opts.status, reviewedBy: opts.userId, reviewNote: opts.note, resolvedAt: new Date() })
    .where(eq(schema.verificationRequests.id, req.id));

  if (req.subjectType === "personnel") {
    await db
      .update(schema.personnel)
      .set({ verificationStatus: opts.status, verificationDate: new Date(), updatedAt: new Date() })
      .where(and(eq(schema.personnel.id, req.subjectId), eq(schema.personnel.principalId, opts.principalId)));
  } else if (req.subjectType === "watcher") {
    await db
      .update(schema.watchers)
      .set({ verificationStatus: opts.status, verificationDate: new Date(), updatedAt: new Date() })
      .where(and(eq(schema.watchers.id, req.subjectId), eq(schema.watchers.principalId, opts.principalId)));
  } else if (req.subjectType === "respondent") {
    await db
      .update(schema.pollEligibilityChecks)
      .set({ status: opts.status })
      .where(and(eq(schema.pollEligibilityChecks.id, req.subjectId), eq(schema.pollEligibilityChecks.principalId, opts.principalId)));
  }

  await logAudit(db, {
    principalId: req.principalId,
    electionId: req.electionId,
    userId: opts.userId,
    module: "verifier",
    action: "verification.resolve",
    entityType: "verification_request",
    entityId: req.id,
    summary: `Resolved verification for ${req.subjectLabel}: ${STATUS_META[opts.status].label}`,
    details: { note: opts.note },
  });
  return req;
}
