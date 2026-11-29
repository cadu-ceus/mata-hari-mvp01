"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type { User, Watcher } from "@/db/schema";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/roles";
import { nameKey, normaliseMobile } from "@/lib/names";
import { requestVerification } from "@/lib/verifier";
import { decideRequest } from "@/lib/approval-effects";
import { getAppointments, getClusters, getCurrentVersion, getRules, getWatcher, nextWatcherIds } from "@/lib/watchers";
import type { Scope } from "@/lib/machinery";
import {
  ACTIVE_APPOINTMENT,
  AUTO_REQUIREMENT,
  DOCUMENT_CHECKLIST,
  checkNewAppointment,
  documentComplete,
  missingDocumentItems,
  unmetRequirements,
} from "@/lib/watcher-logic";

export type FormState = { error?: string; fieldErrors?: Record<string, string>; ok?: string; warnings?: string[] };

const uuid = z.string().uuid();
const MAX_UPLOAD = 2 * 1024 * 1024;
const UPLOAD_TYPES = ["application/pdf", "image/jpeg", "image/png"];

async function ctx(principalId: string, electionId: string, action: "manage" | "approve") {
  const ws = await loadWorkspace(principalId, electionId);
  if (!can(ws.user.role, "watchers", action)) throw new Error("Your role cannot do this.");
  return { ...ws, scope: { principalId, electionId } as Scope, db: await getDb() };
}

function done(scope: Scope) {
  revalidatePath(workspacePath(scope.principalId, scope.electionId), "layout");
}

function audit(db: Awaited<ReturnType<typeof getDb>>, scope: Scope, user: User, action: string, summary: string, entity?: { type: string; id: string }, details?: Record<string, unknown>) {
  return logAudit(db, {
    ...scope,
    userId: user.id,
    module: "watchers",
    action,
    entityType: entity?.type,
    entityId: entity?.id,
    summary,
    details,
  });
}

async function findDuplicate(scope: Scope, key: string, mobile: string | null, excludeId?: string) {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.watchers.id, nameKey: schema.watchers.nameKey, mobile: schema.watchers.mobile, status: schema.watchers.status })
    .from(schema.watchers)
    .where(and(eq(schema.watchers.principalId, scope.principalId), eq(schema.watchers.electionId, scope.electionId)));
  return rows.find((r) => r.id !== excludeId && r.status !== "rejected" && (r.nameKey === key || (mobile && r.mobile === mobile)));
}

async function runVerification(db: Awaited<ReturnType<typeof getDb>>, user: User, w: Watcher) {
  const status = await requestVerification(db, {
    principalId: w.principalId,
    electionId: w.electionId,
    module: "watchers",
    purpose: "Watcher qualification check",
    subjectType: "watcher",
    subjectId: w.id,
    subjectLabel: `${w.watcherId} ${w.fullName}`,
    nameKey: w.nameKey,
    barangayId: w.barangayId,
    requestedBy: user.id,
  });
  await db.update(schema.watchers).set({ verificationStatus: status, verificationDate: new Date(), updatedAt: new Date() }).where(eq(schema.watchers.id, w.id));
  return status;
}

/* ------------------------------ Registration ------------------------------ */

const WatcherInput = z.object({
  fullName: z.string().trim().min(3, "Enter the full name.").max(120),
  mobile: z.string().trim().max(20).optional(),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email.")]).optional(),
  barangayId: uuid.or(z.literal("")).refine((v) => v !== "", "Choose the barangay where the watcher is registered."),
  appointingEntity: z.string().trim().min(3, "Enter the appointing entity.").max(160),
  trainingStatus: z.enum(["not_required", "not_started", "scheduled", "completed"]).default("not_started"),
  consent: z.literal("on").optional(),
  verify: z.literal("on").optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function registerWatcher(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, principal, scope, db } = await ctx(principalId, electionId, "manage");
  const parsed = WatcherInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, error: "Please fix the highlighted fields." };
  }
  const d = parsed.data;
  const mobile = normaliseMobile(d.mobile);
  if (mobile === undefined) return { fieldErrors: { mobile: "Use a PH mobile number like 0917 123 4567." } };
  if (!d.consent) return { fieldErrors: { consent: "Confirm that the privacy notice was given and consent recorded." } };
  const key = nameKey(d.fullName);
  const dup = await findDuplicate(scope, key, mobile);
  const [watcherId] = await nextWatcherIds(scope, principal.code, 1);
  const [w] = await db
    .insert(schema.watchers)
    .values({
      ...scope,
      watcherId,
      fullName: d.fullName,
      nameKey: key,
      mobile,
      email: d.email || null,
      appointingEntity: d.appointingEntity,
      barangayId: d.barangayId,
      trainingStatus: d.trainingStatus,
      consentRecorded: true,
      duplicateOfId: dup?.id ?? null,
      notes: d.notes || (dup ? "Possible duplicate flagged at registration." : null),
      createdBy: user.id,
    })
    .returning();
  await audit(db, scope, user, "watcher.register", `Registered watcher ${w.fullName} (${w.watcherId})${dup ? ", flagged as a possible duplicate" : ""}`, { type: "watcher", id: w.id });
  if (d.verify) await runVerification(db, user, w);
  done(scope);
  redirect(`${workspacePath(principalId, electionId, "watchers")}/registry/${w.id}?created=1`);
}

const EditInput = z.object({
  id: uuid,
  fullName: z.string().trim().min(3).max(120),
  mobile: z.string().trim().max(20).optional(),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email.")]).optional(),
  barangayId: uuid,
  appointingEntity: z.string().trim().min(3).max(160),
  notes: z.string().trim().max(500).optional(),
});

export async function updateWatcher(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const parsed = EditInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const d = parsed.data;
  const before = await getWatcher(scope, d.id);
  if (!before) return { error: "Record not found." };
  const mobile = normaliseMobile(d.mobile);
  if (mobile === undefined) return { error: "Use a PH mobile number like 0917 123 4567." };
  const key = nameKey(d.fullName);
  const reset = before.nameKey !== key || before.barangayId !== d.barangayId;
  await db
    .update(schema.watchers)
    .set({
      fullName: d.fullName,
      nameKey: key,
      mobile,
      email: d.email || null,
      barangayId: d.barangayId,
      appointingEntity: d.appointingEntity,
      notes: d.notes || null,
      ...(reset ? { verificationStatus: "pending" as const, verificationDate: null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.watchers.id, before.id));
  const changed = (["fullName", "mobile", "email", "barangayId", "appointingEntity", "notes"] as const).filter(
    (k) => (before[k] ?? "") !== ((k === "mobile" ? mobile : d[k]) ?? ""),
  );
  await audit(db, scope, user, "watcher.update", `Updated watcher ${d.fullName}: ${changed.length ? changed.join(", ") : "no changes"}`, { type: "watcher", id: before.id }, { changed });
  done(scope);
  return { ok: reset ? "Saved. Verification reset to pending because the name or locality changed." : "Saved." };
}

export async function verifyWatcher(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const w = await getWatcher(scope, String(formData.get("id")));
  if (!w) return { error: "Record not found." };
  const status = await runVerification(db, user, w);
  done(scope);
  return {
    ok:
      status === "verified"
        ? "Voter registration verified against the current reference."
        : "Sent to a Verification Officer for human review. A missing or unclear match is not evidence of ineligibility.",
  };
}

export async function reviewWatchers(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const ids = z.array(uuid).min(1).safeParse(formData.getAll("ids"));
  const decision = formData.get("decision");
  const note = String(formData.get("note") ?? "").trim();
  if (!ids.success) return { error: "Select at least one record." };
  if (decision !== "approve" && decision !== "reject") return { error: "Invalid decision." };
  if (decision === "reject" && note.length < 3) return { error: "Give a reason for rejecting." };
  const rows = await db
    .select()
    .from(schema.watchers)
    .where(
      and(
        eq(schema.watchers.principalId, principalId),
        eq(schema.watchers.electionId, electionId),
        eq(schema.watchers.status, "pending_review"),
        inArray(schema.watchers.id, ids.data),
      ),
    );
  if (rows.length === 0) return { error: "Those records were already reviewed." };
  await db
    .update(schema.watchers)
    .set({ status: decision === "approve" ? "active" : "rejected", reviewedBy: user.id, reviewedAt: new Date(), updatedAt: new Date(), ...(note ? { notes: note } : {}) })
    .where(inArray(schema.watchers.id, rows.map((r) => r.id)));
  for (const w of rows) {
    await audit(db, scope, user, decision === "approve" ? "watcher.activate" : "watcher.reject", `${decision === "approve" ? "Approved" : "Rejected"} watcher registration ${w.fullName} (${w.watcherId})`, { type: "watcher", id: w.id }, note ? { note } : undefined);
  }
  done(scope);
  return { ok: `${decision === "approve" ? "Approved" : "Rejected"} ${rows.length} registration${rows.length === 1 ? "" : "s"}.` };
}

export async function setWatcherActive(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const w = await getWatcher(scope, String(formData.get("id")));
  const active = formData.get("active") === "true";
  const reason = String(formData.get("reason") ?? "").trim();
  if (!w) return { error: "Record not found." };
  if (w.status === "pending_review" || w.status === "rejected") return { error: "Only reviewed records can be activated or deactivated." };
  if (!active && reason.length < 3) return { error: "Give a reason for deactivating." };
  if (!active) {
    const live = (await getAppointments(scope)).filter((a) => a.watcherId === w.id && ACTIVE_APPOINTMENT.includes(a.status));
    if (live.length) return { error: "Revoke this watcher's appointment first." };
  }
  await db.update(schema.watchers).set({ status: active ? "active" : "inactive", updatedAt: new Date() }).where(eq(schema.watchers.id, w.id));
  await audit(db, scope, user, active ? "watcher.reactivate" : "watcher.deactivate", `${active ? "Reactivated" : "Deactivated"} watcher ${w.fullName}${reason ? `: ${reason}` : ""}`, { type: "watcher", id: w.id });
  done(scope);
  return { ok: active ? "Reactivated." : "Deactivated." };
}

/* ------------------------- Qualification and training ---------------------- */

export async function saveQualification(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const w = await getWatcher(scope, String(formData.get("id")));
  if (!w) return { error: "Record not found." };
  const decision = z.enum(["pending", "qualified", "not_qualified"]).safeParse(formData.get("decision"));
  if (!decision.success) return { error: "Choose a decision." };
  const note = String(formData.get("note") ?? "").trim().slice(0, 500);
  const rules = await getRules(scope);
  const qualification = Object.fromEntries(
    rules.requirements.filter((r) => r.key !== AUTO_REQUIREMENT).map((r) => [r.key, formData.get(`req_${r.key}`) === "on"]),
  );
  const unmet = unmetRequirements({ verificationStatus: w.verificationStatus, qualification }, rules.requirements, rules.requireVerifiedRegistration);
  if (decision.data === "qualified" && unmet.length) {
    return { error: `Cannot mark as qualified. Still unmet: ${unmet.map((u) => u.label).join("; ")}.` };
  }
  if (decision.data === "not_qualified" && note.length < 3) return { error: "Record the reason the watcher is not qualified." };
  await db
    .update(schema.watchers)
    .set({
      qualification,
      qualificationStatus: decision.data,
      qualificationNote: note || null,
      qualifiedBy: decision.data === "pending" ? null : user.id,
      qualifiedAt: decision.data === "pending" ? null : new Date(),
      updatedAt: new Date(),
    })
    .where(eq(schema.watchers.id, w.id));
  await audit(
    db,
    scope,
    user,
    "watcher.qualification",
    `Qualification review for ${w.fullName}: ${decision.data.replace("_", " ")}`,
    { type: "watcher", id: w.id },
    { qualification, note: note || undefined },
  );
  done(scope);
  return { ok: "Qualification review saved." };
}

export async function setTraining(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const w = await getWatcher(scope, String(formData.get("id")));
  const status = z.enum(["not_required", "not_started", "scheduled", "completed"]).safeParse(formData.get("trainingStatus"));
  if (!w || !status.success) return { error: "Invalid request." };
  await db.update(schema.watchers).set({ trainingStatus: status.data, updatedAt: new Date() }).where(eq(schema.watchers.id, w.id));
  await audit(db, scope, user, "watcher.training", `Training status for ${w.fullName}: ${status.data.replace("_", " ")}`, { type: "watcher", id: w.id });
  done(scope);
  return { ok: "Training status saved." };
}

/* -------------------------------- Appointments ----------------------------- */

export async function assignWatcher(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const w = await getWatcher(scope, String(formData.get("watcherId")));
  const clusterId = uuid.safeParse(formData.get("clusterId"));
  const capacity = z.enum(["watcher", "substitute"]).safeParse(formData.get("capacity") ?? "watcher");
  if (!w) return { error: "Watcher not found." };
  if (!clusterId.success) return { error: "Choose a polling place." };
  if (!capacity.success) return { error: "Choose watcher or substitute." };
  const version = await getCurrentVersion(scope);
  if (!version) return { error: "There is no approved precinct reference for this election yet." };
  const cluster = (await getClusters(scope, version.id)).find((c) => c.id === clusterId.data);
  if (!cluster) return { error: "That polling place is not in the current Project of Precincts." };
  const [rules, appointments] = await Promise.all([getRules(scope), getAppointments(scope)]);
  const check = checkNewAppointment({ watcher: w, clusterId: cluster.id, capacity: capacity.data, appointments, rules });
  if (check.errors.length) return { error: check.errors.join(" ") };
  const [a] = await db
    .insert(schema.watcherAppointments)
    .values({ ...scope, watcherId: w.id, clusterId: cluster.id, clusterCode: cluster.clusterCode, capacity: capacity.data, status: "assigned", createdBy: user.id })
    .returning();
  await audit(db, scope, user, "appointment.assign", `Assigned ${w.fullName} as ${capacity.data} to ${cluster.label}`, { type: "watcher_appointment", id: a.id }, { warnings: check.warnings });
  done(scope);
  return { ok: "Assigned. Upload the signed appointment document next.", warnings: check.warnings };
}

async function getAppointment(scope: Scope, id: string) {
  const db = await getDb();
  const [a] = await db
    .select()
    .from(schema.watcherAppointments)
    .where(and(eq(schema.watcherAppointments.id, id), eq(schema.watcherAppointments.principalId, scope.principalId), eq(schema.watcherAppointments.electionId, scope.electionId)))
    .limit(1);
  return a ?? null;
}

async function supersedePending(db: Awaited<ReturnType<typeof getDb>>, scope: Scope, appointmentId: string, note: string, user: User) {
  await db
    .update(schema.approvalRequests)
    .set({ status: "rejected", decidedBy: user.id, decidedAt: new Date(), decisionNote: note })
    .where(
      and(
        eq(schema.approvalRequests.principalId, scope.principalId),
        eq(schema.approvalRequests.electionId, scope.electionId),
        eq(schema.approvalRequests.entityType, "watcher_appointment"),
        eq(schema.approvalRequests.entityId, appointmentId),
        eq(schema.approvalRequests.status, "pending"),
      ),
    );
}

export async function revokeAppointment(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const a = await getAppointment(scope, String(formData.get("appointmentId")));
  const reason = String(formData.get("reason") ?? "").trim();
  if (!a || a.status === "revoked") return { error: "Appointment not found." };
  if (reason.length < 3) return { error: "Give a reason for revoking." };
  await db.update(schema.watcherAppointments).set({ status: "revoked", reviewNote: reason, updatedAt: new Date() }).where(eq(schema.watcherAppointments.id, a.id));
  await supersedePending(db, scope, a.id, "Appointment revoked.", user);
  const w = await getWatcher(scope, a.watcherId);
  await audit(db, scope, user, "appointment.revoke", `Revoked appointment of ${w?.fullName} at cluster ${a.clusterCode}: ${reason}`, { type: "watcher_appointment", id: a.id });
  done(scope);
  return { ok: "Appointment revoked." };
}

export async function uploadAppointmentDocument(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const a = await getAppointment(scope, String(formData.get("appointmentId")));
  if (!a || a.status === "revoked") return { error: "Appointment not found." };
  if (a.status === "confirmed") return { error: "This appointment is already confirmed." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the signed appointment document." };
  if (file.size > MAX_UPLOAD) return { error: "Files can be up to 2 MB in the prototype." };
  if (!UPLOAD_TYPES.includes(file.type)) return { error: "Upload a PDF, JPG or PNG." };
  const checklist = Object.fromEntries(DOCUMENT_CHECKLIST.map((i) => [i.key, formData.get(`chk_${i.key}`) === "on"]));
  const complete = documentComplete(checklist);
  const w = await getWatcher(scope, a.watcherId);
  if (!w) return { error: "Watcher not found." };

  const buffer = Buffer.from(await file.arrayBuffer());
  const [doc] = await db
    .insert(schema.documents)
    .values({
      ...scope,
      module: "watchers",
      entityType: "watcher_appointment",
      entityId: a.id,
      fileName: file.name.slice(0, 200),
      status: complete ? "pending" : "rejected",
      uploadedBy: user.id,
    })
    .returning();
  await db.update(schema.documents).set({ storagePath: `db://document_files/${doc.id}` }).where(eq(schema.documents.id, doc.id));
  await db.insert(schema.documentFiles).values({ documentId: doc.id, contentType: file.type, sizeBytes: file.size, base64: buffer.toString("base64") });
  await db
    .update(schema.watcherAppointments)
    .set({
      documentId: doc.id,
      documentChecklist: checklist,
      status: complete ? "pending_review" : "incomplete",
      reviewNote: complete ? null : `Missing: ${missingDocumentItems(checklist).join("; ")}`,
      updatedAt: new Date(),
    })
    .where(eq(schema.watcherAppointments.id, a.id));
  await supersedePending(db, scope, a.id, "Superseded by a newer document upload.", user);
  if (complete) {
    await db.insert(schema.approvalRequests).values({
      ...scope,
      module: "watchers",
      entityType: "watcher_appointment",
      entityId: a.id,
      title: `Confirm watcher appointment: ${w.fullName}, ${a.clusterCode}`,
      detail: `Signed document ${file.name} uploaded; checklist complete.`,
      requestedBy: user.id,
    });
  }
  await audit(
    db,
    scope,
    user,
    "document.upload",
    `Uploaded appointment document for ${w.fullName} (${file.name})${complete ? ", sent for confirmation" : ", marked incomplete"}`,
    { type: "watcher_appointment", id: a.id },
    { documentId: doc.id, checklist },
  );
  done(scope);
  return {
    ok: complete ? "Uploaded and sent for human confirmation." : "Uploaded, but the checklist is incomplete. The appointment is marked as incomplete.",
  };
}

/** Confirm or return an appointment from the Watchers review screen. Same effect as the Approvals page. */
export async function decideAppointment(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const appointmentId = String(formData.get("appointmentId"));
  const decision = formData.get("decision") === "approved" ? "approved" : "rejected";
  const note = String(formData.get("note") ?? "").trim();
  const [req] = await db
    .select()
    .from(schema.approvalRequests)
    .where(
      and(
        eq(schema.approvalRequests.principalId, scope.principalId),
        eq(schema.approvalRequests.electionId, scope.electionId),
        eq(schema.approvalRequests.entityType, "watcher_appointment"),
        eq(schema.approvalRequests.entityId, appointmentId),
        eq(schema.approvalRequests.status, "pending"),
      ),
    )
    .limit(1);
  if (!req) return { error: "No pending confirmation for this appointment." };
  try {
    await decideRequest(db, user, req, decision, note);
  } catch (e) {
    return { error: (e as Error).message };
  }
  done(scope);
  return { ok: decision === "approved" ? "Appointment confirmed." : "Returned as incomplete." };
}

/* -------------------------------- Bulk import ------------------------------ */

const ImportRow = z.object({
  fullName: z.string(),
  mobile: z.string().nullable(),
  email: z.string().nullable(),
  barangayId: uuid,
  appointingEntity: z.string().nullable(),
});

export async function importWatchers(
  principalId: string,
  electionId: string,
  payload: { fileName: string; rows: z.infer<typeof ImportRow>[]; consentConfirmed: boolean; verify: boolean },
): Promise<FormState & { batchId?: string }> {
  const { user, principal, scope, db } = await ctx(principalId, electionId, "approve");
  if (!payload.consentConfirmed) return { error: "Confirm that consent and privacy notices are on file." };
  const rows = z.array(ImportRow).max(2000).safeParse(payload.rows);
  if (!rows.success || rows.data.length === 0) return { error: "No valid rows to import." };
  const existing = await db
    .select({ id: schema.watchers.id, nameKey: schema.watchers.nameKey, mobile: schema.watchers.mobile, status: schema.watchers.status })
    .from(schema.watchers)
    .where(and(eq(schema.watchers.principalId, principalId), eq(schema.watchers.electionId, electionId)));
  const byName = new Map(existing.filter((e) => e.status !== "rejected").map((e) => [e.nameKey, e.id]));
  const byMobile = new Map(existing.filter((e) => e.mobile && e.status !== "rejected").map((e) => [e.mobile!, e.id]));
  const ids = await nextWatcherIds(scope, principal.code, rows.data.length);
  const defaultEntity = principal.description?.replace(/ \(fictional campaign\)/, "") ?? principal.name;
  const [batch] = await db
    .insert(schema.importBatches)
    .values({ ...scope, module: "watchers", fileName: payload.fileName.slice(0, 200), totalRows: rows.data.length, importedRows: 0, createdBy: user.id })
    .returning();
  const inserted: (typeof schema.watchers.$inferInsert)[] = [];
  let skipped = 0;
  let duplicates = 0;
  const inFile = new Map<string, string>();
  for (const [i, r] of rows.data.entries()) {
    const key = nameKey(r.fullName);
    const mobile = normaliseMobile(r.mobile);
    if (key.length < 3 || mobile === undefined) {
      skipped++;
      continue;
    }
    const dupId = byName.get(key) ?? (mobile ? byMobile.get(mobile) : undefined) ?? inFile.get(key);
    if (dupId) duplicates++;
    const id = crypto.randomUUID();
    inserted.push({
      id,
      ...scope,
      watcherId: ids[i],
      fullName: r.fullName.trim(),
      nameKey: key,
      mobile,
      email: r.email || null,
      appointingEntity: r.appointingEntity || `${principal.name} (${defaultEntity})`,
      barangayId: r.barangayId,
      consentRecorded: true,
      duplicateOfId: dupId ?? null,
      notes: dupId ? "Possible duplicate flagged during import." : null,
      importBatchId: batch.id,
      createdBy: user.id,
    });
    if (!inFile.has(key)) inFile.set(key, id);
  }
  const saved: Watcher[] = [];
  for (let i = 0; i < inserted.length; i += 200) saved.push(...(await db.insert(schema.watchers).values(inserted.slice(i, i + 200)).returning()));
  await db.update(schema.importBatches).set({ importedRows: inserted.length, skippedRows: skipped, flaggedDuplicates: duplicates }).where(eq(schema.importBatches.id, batch.id));
  await db.insert(schema.approvalRequests).values({
    ...scope,
    module: "watchers",
    entityType: "import_batch",
    entityId: batch.id,
    title: `Approve watcher import: ${payload.fileName} (${inserted.length} records)`,
    detail: duplicates ? `${duplicates} potential duplicate${duplicates === 1 ? "" : "s"} flagged for review.` : "No duplicates flagged.",
    requestedBy: user.id,
  });
  let verified = 0;
  if (payload.verify) {
    for (const w of saved.slice(0, 300)) if ((await runVerification(db, user, w)) === "verified") verified++;
  }
  await audit(db, scope, user, "import.complete", `Imported ${inserted.length} watchers from ${payload.fileName} (${skipped} skipped, ${duplicates} possible duplicates)`, { type: "import_batch", id: batch.id }, { verified });
  done(scope);
  return { ok: `Imported ${inserted.length} watchers for review${payload.verify ? `; ${verified} verified, the rest sent for human verification` : ""}.`, batchId: batch.id };
}

/* ----------------------------- Precinct reference -------------------------- */

const PrecinctRow = z.object({
  votingCenterCode: z.string().min(1).max(40),
  votingCenter: z.string().min(2).max(160),
  address: z.string().max(240).nullable(),
  barangayId: uuid,
  clusterCode: z.string().min(1).max(40),
  pollingPlace: z.string().max(80).nullable(),
  establishedPrecincts: z.array(z.string().min(1).max(20)).min(1).max(20),
  registeredVoters: z.number().int().min(0).max(5000),
});

export async function importPrecincts(
  principalId: string,
  electionId: string,
  payload: { fileName: string; publicationVersion: string; referenceDate: string; rows: z.infer<typeof PrecinctRow>[] },
): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const rows = z.array(PrecinctRow).min(1).max(5000).safeParse(payload.rows);
  if (!rows.success) return { error: "The file has no valid precinct rows." };
  const version = z.string().trim().min(1).max(40).safeParse(payload.publicationVersion);
  const refDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).safeParse(payload.referenceDate);
  if (!version.success || !refDate.success) return { error: "Enter the publication version and reference date." };
  const codes = new Set<string>();
  for (const r of rows.data) {
    if (codes.has(r.clusterCode)) return { error: `Clustered precinct ${r.clusterCode} appears twice.` };
    codes.add(r.clusterCode);
  }
  const count = (await db.select({ id: schema.precinctVersions.id }).from(schema.precinctVersions).where(and(eq(schema.precinctVersions.principalId, principalId), eq(schema.precinctVersions.electionId, electionId)))).length;
  const [v] = await db
    .insert(schema.precinctVersions)
    .values({
      ...scope,
      label: `Project of Precincts v${count + 1}`,
      source: "Uploaded file. Validate against the official COMELEC publication before approving.",
      publicationVersion: version.data,
      referenceDate: refDate.data,
      fileName: payload.fileName.slice(0, 200),
      status: "pending",
      isSimulated: false,
      importedBy: user.id,
    })
    .returning();
  const centers = new Map<string, string>();
  const centerRows: (typeof schema.votingCenters.$inferInsert)[] = [];
  for (const r of rows.data) {
    if (centers.has(r.votingCenterCode)) continue;
    const id = crypto.randomUUID();
    centers.set(r.votingCenterCode, id);
    centerRows.push({ id, versionId: v.id, ...scope, code: r.votingCenterCode, name: r.votingCenter, address: r.address, barangayId: r.barangayId });
  }
  for (let i = 0; i < centerRows.length; i += 200) await db.insert(schema.votingCenters).values(centerRows.slice(i, i + 200));
  const clusterRows = rows.data.map((r) => ({
    versionId: v.id,
    ...scope,
    votingCenterId: centers.get(r.votingCenterCode)!,
    clusterCode: r.clusterCode,
    pollingPlace: r.pollingPlace,
    registeredVoters: r.registeredVoters,
    establishedPrecincts: r.establishedPrecincts,
  }));
  for (let i = 0; i < clusterRows.length; i += 200) await db.insert(schema.clusteredPrecincts).values(clusterRows.slice(i, i + 200));
  const totals = {
    votingCenterCount: centerRows.length,
    clusterCount: clusterRows.length,
    precinctCount: clusterRows.reduce((s, c) => s + c.establishedPrecincts.length, 0),
    registeredVoters: clusterRows.reduce((s, c) => s + c.registeredVoters, 0),
  };
  await db.update(schema.precinctVersions).set(totals).where(eq(schema.precinctVersions.id, v.id));
  await db.insert(schema.approvalRequests).values({
    ...scope,
    module: "watchers",
    entityType: "precinct_version",
    entityId: v.id,
    title: `Approve precinct reference ${v.label} (${version.data})`,
    detail: `${totals.clusterCount} clustered precincts in ${totals.votingCenterCount} voting centers. Validate against the official publication. Appointments are re-linked by cluster code when approved.`,
    requestedBy: user.id,
  });
  await audit(db, scope, user, "precincts.import", `Imported ${v.label} from ${payload.fileName}: ${totals.clusterCount} clustered precincts`, { type: "precinct_version", id: v.id });
  done(scope);
  return { ok: `Imported ${totals.clusterCount} clustered precincts as ${v.label}. It becomes current only after approval.` };
}

/* ---------------------------------- Rules ---------------------------------- */

export async function saveRules(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const n = (k: string) => Number(formData.get(k));
  const watchersPer = n("watchersPerPollingPlace");
  const subsPer = n("substitutesPerPollingPlace");
  if (!Number.isInteger(watchersPer) || watchersPer < 1 || watchersPer > 5) return { error: "Watchers per polling place must be 1 to 5." };
  if (!Number.isInteger(subsPer) || subsPer < 0 || subsPer > 5) return { error: "Substitutes per polling place must be 0 to 5." };
  const labels = formData.getAll("reqLabel").map((l) => String(l).trim());
  const keys = formData.getAll("reqKey").map(String);
  const required = formData.getAll("reqRequired").map(String);
  const requirements = keys
    .map((key, i) => ({ key: key || `custom_${i}_${Date.now().toString(36)}`, label: labels[i] ?? "", required: required[i] === "yes" }))
    .filter((r) => r.label.length >= 3);
  if (!requirements.some((r) => r.key === AUTO_REQUIREMENT)) return { error: "The registered-voter requirement cannot be removed." };
  const values = {
    watchersPerPollingPlace: watchersPer,
    substitutesPerPollingPlace: subsPer,
    requireVerifiedRegistration: formData.get("requireVerifiedRegistration") === "on",
    requireTraining: formData.get("requireTraining") === "on",
    requirements,
    legalReference: String(formData.get("legalReference") ?? "").trim().slice(0, 1000) || null,
    updatedBy: user.id,
    updatedAt: new Date(),
  };
  await db
    .insert(schema.watcherRules)
    .values({ ...scope, ...values })
    .onConflictDoUpdate({ target: schema.watcherRules.electionId, set: values });
  await audit(db, scope, user, "rules.update", `Updated watcher rules: ${watchersPer} watcher(s) and ${subsPer} substitute(s) per polling place, ${requirements.length} qualification items`);
  done(scope);
  return { ok: "Rules saved. Exceptions are re-checked against them immediately." };
}
