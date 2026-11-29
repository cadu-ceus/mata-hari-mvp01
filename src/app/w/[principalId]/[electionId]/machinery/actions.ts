"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { loadWorkspace, workspacePath } from "@/lib/access";
import { logAudit } from "@/lib/audit";
import { can } from "@/lib/roles";
import { nameKey, normaliseMobile } from "@/lib/names";
import { descendants, getLevels, getRosterSkeleton, nextMachineryIds, visiblePersonnelIds, type Scope } from "@/lib/machinery";
import { requestVerification } from "@/lib/verifier";

export type FormState = { error?: string; fieldErrors?: Record<string, string>; ok?: string };

const uuid = z.string().uuid();

async function ctx(principalId: string, electionId: string, action: "manage" | "approve") {
  const ws = await loadWorkspace(principalId, electionId);
  if (!can(ws.user.role, "machinery", action)) throw new Error("Your role cannot do this.");
  return { ...ws, scope: { principalId, electionId } as Scope, db: await getDb() };
}

function done(scope: Scope) {
  revalidatePath(workspacePath(scope.principalId, scope.electionId), "layout");
}

/** Leaders may only touch records inside their own branch. */
async function assertInBranch(user: User, scope: Scope, ids: (string | null | undefined)[]) {
  const visible = await visiblePersonnelIds(user, scope);
  if (!visible) return;
  for (const id of ids) if (id && !visible.has(id)) throw new Error("That record is outside your branch.");
}

async function checkSuperior(scope: Scope, levelId: string, superiorId: string | null) {
  const levels = await getLevels(scope);
  const level = levels.find((l) => l.id === levelId);
  if (!level) return "Choose a valid position.";
  if (!superiorId) return level.rank === levels[0]?.rank ? null : "Choose who this person reports to.";
  const db = await getDb();
  const [sup] = await db
    .select({ levelId: schema.personnel.levelId, status: schema.personnel.status })
    .from(schema.personnel)
    .where(and(eq(schema.personnel.id, superiorId), eq(schema.personnel.principalId, scope.principalId), eq(schema.personnel.electionId, scope.electionId)));
  if (!sup) return "The selected superior was not found in this election project.";
  const supLevel = levels.find((l) => l.id === sup.levelId);
  if (!supLevel || supLevel.rank >= level.rank) return "The superior must hold a higher position.";
  if (sup.status === "rejected" || sup.status === "inactive") return "The selected superior is not active.";
  return null;
}

async function findDuplicate(scope: Scope, key: string, mobile: string | null, excludeId?: string) {
  const db = await getDb();
  const rows = await db
    .select({ id: schema.personnel.id, nameKey: schema.personnel.nameKey, mobile: schema.personnel.mobile, status: schema.personnel.status })
    .from(schema.personnel)
    .where(and(eq(schema.personnel.principalId, scope.principalId), eq(schema.personnel.electionId, scope.electionId)));
  return rows.find((r) => r.id !== excludeId && r.status !== "rejected" && (r.nameKey === key || (mobile && r.mobile === mobile)));
}

/* ----------------------------- Registration ----------------------------- */

const PersonInput = z.object({
  fullName: z.string().trim().min(3, "Enter the full name.").max(120),
  mobile: z.string().trim().max(20).optional(),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email.")]).optional(),
  levelId: uuid,
  superiorId: z.union([z.literal(""), uuid]).optional(),
  barangayId: z.union([z.literal(""), uuid]).optional(),
  zonePurok: z.string().trim().max(60).optional(),
  consent: z.literal("on").optional(),
  verify: z.literal("on").optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function registerPerson(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, principal, scope, db } = await ctx(principalId, electionId, "manage");
  const parsed = PersonInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message;
    return { fieldErrors, error: "Please fix the highlighted fields." };
  }
  const d = parsed.data;
  const mobile = normaliseMobile(d.mobile);
  if (mobile === undefined) return { fieldErrors: { mobile: "Use a PH mobile number like 0917 123 4567." } };
  const superiorId = d.superiorId || null;
  const superiorError = await checkSuperior(scope, d.levelId, superiorId);
  if (superiorError) return { fieldErrors: { superiorId: superiorError } };
  try {
    await assertInBranch(user, scope, [superiorId]);
  } catch (e) {
    return { fieldErrors: { superiorId: (e as Error).message } };
  }
  if (!d.consent) return { fieldErrors: { consent: "Confirm that the privacy notice was given and consent recorded." } };

  const key = nameKey(d.fullName);
  const dup = await findDuplicate(scope, key, mobile);
  const [machineryId] = await nextMachineryIds(scope, principal.code, 1);
  const [person] = await db
    .insert(schema.personnel)
    .values({
      principalId,
      electionId,
      machineryId,
      fullName: d.fullName,
      nameKey: key,
      mobile,
      email: d.email || null,
      levelId: d.levelId,
      superiorId,
      barangayId: d.barangayId || null,
      zonePurok: d.zonePurok || null,
      consentRecorded: true,
      duplicateOfId: dup?.id ?? null,
      notes: d.notes || (dup ? "Possible duplicate flagged at registration." : null),
      createdBy: user.id,
    })
    .returning();
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "machinery",
    action: "personnel.register",
    entityType: "personnel",
    entityId: person.id,
    summary: `Registered ${person.fullName} (${person.machineryId})${dup ? ", flagged as a possible duplicate" : ""}`,
  });
  if (d.verify) await runVerification(db, user, person);
  done(scope);
  redirect(`${workspacePath(principalId, electionId, "machinery")}/p/${person.id}?created=1`);
}

async function runVerification(db: Awaited<ReturnType<typeof getDb>>, user: User, person: typeof schema.personnel.$inferSelect) {
  const status = await requestVerification(db, {
    principalId: person.principalId,
    electionId: person.electionId,
    module: "machinery",
    purpose: "Personnel registration check",
    subjectType: "personnel",
    subjectId: person.id,
    subjectLabel: `${person.machineryId} ${person.fullName}`,
    nameKey: person.nameKey,
    barangayId: person.barangayId,
    requestedBy: user.id,
  });
  await db
    .update(schema.personnel)
    .set({ verificationStatus: status, verificationDate: new Date(), updatedAt: new Date() })
    .where(eq(schema.personnel.id, person.id));
  return status;
}

/* ------------------------------ Record edits ----------------------------- */

const EditInput = PersonInput.omit({ consent: true, verify: true, levelId: true, superiorId: true }).extend({ id: uuid });

export async function updatePerson(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const parsed = EditInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  const d = parsed.data;
  await assertInBranch(user, scope, [d.id]);
  const mobile = normaliseMobile(d.mobile);
  if (mobile === undefined) return { error: "Use a PH mobile number like 0917 123 4567." };
  const key = nameKey(d.fullName);
  const [before] = await db
    .select()
    .from(schema.personnel)
    .where(and(eq(schema.personnel.id, d.id), eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId)));
  if (!before) return { error: "Record not found." };
  const nameChanged = before.nameKey !== key;
  const barangayChanged = (before.barangayId ?? "") !== (d.barangayId ?? "");
  await db
    .update(schema.personnel)
    .set({
      fullName: d.fullName,
      nameKey: key,
      mobile,
      email: d.email || null,
      barangayId: d.barangayId || null,
      zonePurok: d.zonePurok || null,
      notes: d.notes || null,
      // Identity or locality changed: the earlier verification no longer applies.
      ...(nameChanged || barangayChanged ? { verificationStatus: "pending" as const, verificationDate: null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(schema.personnel.id, d.id));
  const changed = (["fullName", "mobile", "email", "barangayId", "zonePurok", "notes"] as const).filter(
    (k) => (before[k] ?? "") !== ((k === "mobile" ? mobile : d[k]) ?? ""),
  );
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "machinery",
    action: "personnel.update",
    entityType: "personnel",
    entityId: d.id,
    summary: `Updated ${d.fullName}: ${changed.length ? changed.join(", ") : "no changes"}`,
    details: { changed },
  });
  done(scope);
  return { ok: nameChanged || barangayChanged ? "Saved. Verification reset to pending because the name or locality changed." : "Saved." };
}

export async function transferPerson(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const id = uuid.safeParse(formData.get("id"));
  const sup = uuid.safeParse(formData.get("superiorId"));
  const levelId = uuid.safeParse(formData.get("levelId"));
  if (!id.success || !sup.success || !levelId.success) return { error: "Choose a new superior." };
  await assertInBranch(user, scope, [id.data, sup.data]);
  const skeleton = await getRosterSkeleton(scope);
  if (descendants(skeleton, id.data).has(sup.data)) return { error: "A person cannot report to someone in their own branch." };
  const err = await checkSuperior(scope, levelId.data, sup.data);
  if (err) return { error: err };
  const [person] = await db
    .select()
    .from(schema.personnel)
    .where(and(eq(schema.personnel.id, id.data), eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId)));
  if (!person) return { error: "Record not found." };
  const [newSup] = await db.select({ fullName: schema.personnel.fullName }).from(schema.personnel).where(eq(schema.personnel.id, sup.data));
  await db
    .update(schema.personnel)
    .set({ superiorId: sup.data, levelId: levelId.data, updatedAt: new Date() })
    .where(eq(schema.personnel.id, person.id));
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "machinery",
    action: "personnel.transfer",
    entityType: "personnel",
    entityId: person.id,
    summary: `Transferred ${person.fullName} to report to ${newSup?.fullName}`,
    details: { from: person.superiorId, to: sup.data, levelFrom: person.levelId, levelTo: levelId.data },
  });
  done(scope);
  return { ok: `Now reports to ${newSup?.fullName}.` };
}

export async function setPersonActive(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const id = uuid.safeParse(formData.get("id"));
  const active = formData.get("active") === "true";
  const reason = String(formData.get("reason") ?? "").trim();
  if (!id.success) return { error: "Invalid record." };
  if (!active && reason.length < 3) return { error: "Give a reason for deactivating." };
  await assertInBranch(user, scope, [id.data]);
  const [person] = await db
    .select()
    .from(schema.personnel)
    .where(and(eq(schema.personnel.id, id.data), eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId)));
  if (!person) return { error: "Record not found." };
  if (person.status === "pending_review" || person.status === "rejected") return { error: "Only reviewed records can be activated or deactivated." };
  if (!active) {
    const reports = (await getRosterSkeleton(scope)).filter((p) => p.superiorId === person.id && p.status === "active");
    if (reports.length) return { error: `Transfer ${reports.length} active direct report${reports.length === 1 ? "" : "s"} first.` };
  }
  await db.update(schema.personnel).set({ status: active ? "active" : "inactive", updatedAt: new Date() }).where(eq(schema.personnel.id, person.id));
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "machinery",
    action: active ? "personnel.reactivate" : "personnel.deactivate",
    entityType: "personnel",
    entityId: person.id,
    summary: `${active ? "Reactivated" : "Deactivated"} ${person.fullName}${reason ? `: ${reason}` : ""}`,
  });
  done(scope);
  return { ok: active ? "Reactivated." : "Deactivated." };
}

export async function verifyPerson(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "manage");
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Invalid record." };
  await assertInBranch(user, scope, [id.data]);
  const [person] = await db
    .select()
    .from(schema.personnel)
    .where(and(eq(schema.personnel.id, id.data), eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId)));
  if (!person) return { error: "Record not found." };
  const status = await runVerification(db, user, person);
  done(scope);
  return {
    ok:
      status === "verified"
        ? "Verified against the current reference."
        : "Sent to a Verification Officer for human review. A missing or unclear match is not evidence of ineligibility.",
  };
}

/* --------------------------- Human approval ----------------------------- */

export async function reviewPeople(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const ids = z.array(uuid).min(1).safeParse(formData.getAll("ids"));
  const decision = formData.get("decision");
  const note = String(formData.get("note") ?? "").trim();
  if (!ids.success) return { error: "Select at least one record." };
  if (decision !== "approve" && decision !== "reject") return { error: "Invalid decision." };
  if (decision === "reject" && note.length < 3) return { error: "Give a reason for rejecting." };
  const people = await db
    .select()
    .from(schema.personnel)
    .where(
      and(
        eq(schema.personnel.principalId, principalId),
        eq(schema.personnel.electionId, electionId),
        eq(schema.personnel.status, "pending_review"),
        inArray(schema.personnel.id, ids.data),
      ),
    );
  if (people.length === 0) return { error: "Those records were already reviewed." };
  await db
    .update(schema.personnel)
    .set({
      status: decision === "approve" ? "active" : "rejected",
      reviewedBy: user.id,
      reviewedAt: new Date(),
      updatedAt: new Date(),
      ...(note ? { notes: note } : {}),
    })
    .where(inArray(schema.personnel.id, people.map((p) => p.id)));
  for (const p of people) {
    await logAudit(db, {
      principalId,
      electionId,
      userId: user.id,
      module: "machinery",
      action: decision === "approve" ? "personnel.activate" : "personnel.reject",
      entityType: "personnel",
      entityId: p.id,
      summary: `${decision === "approve" ? "Approved and activated" : "Rejected"} ${p.fullName} (${p.machineryId})`,
      details: note ? { note } : undefined,
    });
  }
  done(scope);
  return { ok: `${decision === "approve" ? "Activated" : "Rejected"} ${people.length} record${people.length === 1 ? "" : "s"}.` };
}

/* ------------------------------ Bulk import ------------------------------ */

const ImportRow = z.object({
  fullName: z.string(),
  mobile: z.string().nullable(),
  email: z.string().nullable(),
  levelId: uuid,
  superiorRef: z.string().nullable(),
  barangayId: uuid.nullable(),
  zonePurok: z.string().nullable(),
});

export async function importPeople(
  principalId: string,
  electionId: string,
  payload: { fileName: string; rows: z.infer<typeof ImportRow>[]; consentConfirmed: boolean },
): Promise<FormState & { batchId?: string }> {
  const { user, principal, scope, db } = await ctx(principalId, electionId, "approve");
  if (!payload.consentConfirmed) return { error: "Confirm that consent and privacy notices are on file." };
  const rows = z.array(ImportRow).max(2000).safeParse(payload.rows);
  if (!rows.success || rows.data.length === 0) return { error: "No valid rows to import." };

  // Superiors may be referenced by Machinery ID (existing) or by name of someone earlier in the file.
  const existing = await db
    .select({ id: schema.personnel.id, machineryId: schema.personnel.machineryId, nameKey: schema.personnel.nameKey, mobile: schema.personnel.mobile, status: schema.personnel.status })
    .from(schema.personnel)
    .where(and(eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId)));
  const byMachineryId = new Map(existing.map((e) => [e.machineryId.toUpperCase(), e.id]));
  const byName = new Map(existing.filter((e) => e.status !== "rejected").map((e) => [e.nameKey, e.id]));
  const levels = await getLevels(scope);
  const ids = await nextMachineryIds(scope, principal.code, rows.data.length);

  const [batch] = await db
    .insert(schema.importBatches)
    .values({
      principalId,
      electionId,
      module: "machinery",
      fileName: payload.fileName.slice(0, 200),
      totalRows: rows.data.length,
      importedRows: 0,
      createdBy: user.id,
    })
    .returning();

  const inserted: (typeof schema.personnel.$inferInsert)[] = [];
  let skipped = 0;
  let duplicates = 0;
  const fileNames = new Map<string, string>();
  for (const [i, r] of rows.data.entries()) {
    const key = nameKey(r.fullName);
    const mobile = normaliseMobile(r.mobile);
    const level = levels.find((l) => l.id === r.levelId);
    if (!key || mobile === undefined || !level) {
      skipped++;
      continue;
    }
    let superiorId: string | null = null;
    if (r.superiorRef) {
      superiorId = byMachineryId.get(r.superiorRef.toUpperCase()) ?? fileNames.get(nameKey(r.superiorRef)) ?? byName.get(nameKey(r.superiorRef)) ?? null;
    }
    if (!superiorId && level.rank !== levels[0].rank) {
      skipped++;
      continue;
    }
    const dupId = byName.get(key) ?? (mobile ? existing.find((e) => e.mobile === mobile)?.id : undefined) ?? fileNames.get(key);
    if (dupId) duplicates++;
    const id = crypto.randomUUID();
    inserted.push({
      id,
      principalId,
      electionId,
      machineryId: ids[i],
      fullName: r.fullName.trim(),
      nameKey: key,
      mobile,
      email: r.email || null,
      levelId: level.id,
      superiorId,
      barangayId: r.barangayId,
      zonePurok: r.zonePurok,
      consentRecorded: true,
      duplicateOfId: dupId ?? null,
      notes: dupId ? "Possible duplicate flagged during import." : null,
      importBatchId: batch.id,
      createdBy: user.id,
    });
    if (!fileNames.has(key)) fileNames.set(key, id);
  }
  for (let i = 0; i < inserted.length; i += 200) await db.insert(schema.personnel).values(inserted.slice(i, i + 200));
  await db
    .update(schema.importBatches)
    .set({ importedRows: inserted.length, skippedRows: skipped, flaggedDuplicates: duplicates })
    .where(eq(schema.importBatches.id, batch.id));
  await db.insert(schema.approvalRequests).values({
    principalId,
    electionId,
    module: "machinery",
    entityType: "import_batch",
    entityId: batch.id,
    title: `Approve personnel import: ${payload.fileName} (${inserted.length} records)`,
    detail: duplicates ? `${duplicates} potential duplicate${duplicates === 1 ? "" : "s"} flagged for review.` : "No duplicates flagged.",
    requestedBy: user.id,
  });
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "machinery",
    action: "import.complete",
    entityType: "import_batch",
    entityId: batch.id,
    summary: `Imported ${inserted.length} personnel from ${payload.fileName} (${skipped} skipped, ${duplicates} possible duplicates)`,
  });
  done(scope);
  return { ok: `Imported ${inserted.length} records for review.`, batchId: batch.id };
}

/* ------------------------- Hierarchy configuration ----------------------- */

export async function saveLevel(principalId: string, electionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const title = String(formData.get("title") ?? "").trim();
  const id = formData.get("id") ? uuid.safeParse(formData.get("id")) : null;
  const isLeadership = formData.get("isLeadership") === "on";
  if (title.length < 2 || title.length > 60) return { error: "Titles need 2 to 60 characters." };
  const levels = await getLevels(scope);
  if (id) {
    if (!id.success || !levels.some((l) => l.id === id.data)) return { error: "Level not found." };
    await db.update(schema.hierarchyLevels).set({ title, isLeadership }).where(eq(schema.hierarchyLevels.id, id.data));
  } else {
    const rank = (levels.at(-1)?.rank ?? 0) + 1;
    await db.insert(schema.hierarchyLevels).values({ principalId, electionId, title, rank, isLeadership });
  }
  await logAudit(db, {
    principalId,
    electionId,
    userId: user.id,
    module: "machinery",
    action: id ? "level.update" : "level.create",
    summary: `${id ? "Updated" : "Added"} hierarchy level "${title}"`,
  });
  done(scope);
  return { ok: "Saved." };
}

export async function moveLevel(principalId: string, electionId: string, levelId: string, direction: "up" | "down") {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const levels = await getLevels(scope);
  const i = levels.findIndex((l) => l.id === levelId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= levels.length) return;
  const used = await db
    .select({ levelId: schema.personnel.levelId })
    .from(schema.personnel)
    .where(and(eq(schema.personnel.principalId, principalId), eq(schema.personnel.electionId, electionId), inArray(schema.personnel.levelId, [levels[i].id, levels[j].id])))
    .limit(1);
  if (used.length) return; // Re-ranking levels that hold people would break reporting lines.
  await db.update(schema.hierarchyLevels).set({ rank: levels[j].rank }).where(eq(schema.hierarchyLevels.id, levels[i].id));
  await db.update(schema.hierarchyLevels).set({ rank: levels[i].rank }).where(eq(schema.hierarchyLevels.id, levels[j].id));
  await logAudit(db, { principalId, electionId, userId: user.id, module: "machinery", action: "level.reorder", summary: `Moved level "${levels[i].title}" ${direction}` });
  done(scope);
}

export async function deleteLevel(principalId: string, electionId: string, levelId: string): Promise<FormState> {
  const { user, scope, db } = await ctx(principalId, electionId, "approve");
  const levels = await getLevels(scope);
  const level = levels.find((l) => l.id === levelId);
  if (!level) return { error: "Level not found." };
  const used = await db.select({ id: schema.personnel.id }).from(schema.personnel).where(eq(schema.personnel.levelId, levelId)).limit(1);
  if (used.length) return { error: "People hold this position. Move them before removing it." };
  await db.delete(schema.hierarchyLevels).where(eq(schema.hierarchyLevels.id, levelId));
  await logAudit(db, { principalId, electionId, userId: user.id, module: "machinery", action: "level.delete", summary: `Removed hierarchy level "${level.title}"` });
  done(scope);
  return { ok: "Removed." };
}
