import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { decideRequest } from "@/lib/approval-effects";
import { getClusters, getCurrentVersion, loadWatchersModule } from "@/lib/watchers";
import {
  DEFAULT_REQUIREMENTS,
  checkNewAppointment,
  detectExceptions,
  unmetRequirements,
  type AppointmentLite,
  type WatcherLite,
} from "@/lib/watcher-logic";

const rules = { watchersPerPollingPlace: 1, substitutesPerPollingPlace: 1, requireVerifiedRegistration: true, requireTraining: true };
const w = (id: string, extra: Partial<WatcherLite> = {}): WatcherLite => ({
  id,
  watcherId: `WCH-T-${id}`,
  fullName: `Watcher ${id}`,
  status: "active",
  verificationStatus: "verified",
  qualificationStatus: "qualified",
  trainingStatus: "completed",
  duplicateOfId: null,
  ...extra,
});
const a = (id: string, watcherId: string, clusterId: string | null, extra: Partial<AppointmentLite> = {}): AppointmentLite => ({
  id,
  watcherId,
  clusterId,
  clusterCode: clusterId ?? "OLD-1",
  capacity: "watcher",
  status: "confirmed",
  ...extra,
});
const clusters = [
  { id: "c1", clusterCode: "c1", label: "Cluster 1" },
  { id: "c2", clusterCode: "c2", label: "Cluster 2" },
];

describe("watcher conflict detection", () => {
  it("passes a clean, confirmed appointment", () => {
    expect(detectExceptions({ watchers: [w("1")], appointments: [a("a1", "1", "c1")], clusters, rules })).toEqual([]);
  });

  it("flags double bookings, representation limits and stale references", () => {
    const out = detectExceptions({
      watchers: [w("1"), w("2"), w("3")],
      appointments: [a("a1", "1", "c1"), a("a2", "1", "c2"), a("a3", "2", "c2"), a("a4", "3", null)],
      clusters,
      rules,
    });
    const types = out.map((e) => e.type);
    expect(types).toContain("double_booking");
    expect(types).toContain("over_limit");
    expect(types).toContain("stale_reference");
    expect(out.find((e) => e.type === "over_limit")!.clusterId).toBe("c2");
  });

  it("ignores revoked appointments and allows one substitute next to the watcher", () => {
    const out = detectExceptions({
      watchers: [w("1"), w("2"), w("3")],
      appointments: [a("a1", "1", "c1"), a("a2", "2", "c1", { capacity: "substitute" }), a("a3", "3", "c1", { status: "revoked" })],
      clusters,
      rules,
    });
    expect(out).toEqual([]);
  });

  it("flags unverified, unqualified, untrained and undocumented appointees", () => {
    const out = detectExceptions({
      watchers: [w("1", { verificationStatus: "manual_review", qualificationStatus: "pending", trainingStatus: "scheduled" })],
      appointments: [a("a1", "1", "c1", { status: "assigned" })],
      clusters,
      rules,
    });
    expect(out.map((e) => e.type).sort()).toEqual(["document", "qualification", "registration", "training"]);
  });

  it("blocks a second appointment and a full polling place, warns on pending checks", () => {
    const appointments = [a("a1", "1", "c1")];
    expect(checkNewAppointment({ watcher: w("1"), clusterId: "c2", capacity: "watcher", appointments, rules }).errors).toHaveLength(1);
    expect(checkNewAppointment({ watcher: w("2"), clusterId: "c1", capacity: "watcher", appointments, rules }).errors[0]).toMatch(/limit 1/);
    expect(checkNewAppointment({ watcher: w("2"), clusterId: "c1", capacity: "substitute", appointments, rules }).errors).toEqual([]);
    const pending = checkNewAppointment({ watcher: w("2", { qualificationStatus: "pending", verificationStatus: "pending" }), clusterId: "c2", capacity: "watcher", appointments, rules });
    expect(pending.errors).toEqual([]);
    expect(pending.warnings).toHaveLength(2);
  });

  it("only counts the Verifier for the registered-voter requirement", () => {
    const allTicked = Object.fromEntries(DEFAULT_REQUIREMENTS.map((r) => [r.key, true]));
    expect(unmetRequirements({ verificationStatus: "pending", qualification: allTicked }, DEFAULT_REQUIREMENTS, true).map((r) => r.key)).toEqual(["registered_voter"]);
    expect(unmetRequirements({ verificationStatus: "verified", qualification: allTicked }, DEFAULT_REQUIREMENTS, true)).toEqual([]);
  });
});

describe("watchers workflow on seeded data", () => {
  let db: Awaited<ReturnType<typeof getDb>>;
  let scope: { principalId: string; electionId: string };
  const user = async (h: string) => (await db.select().from(schema.users).where(eq(schema.users.email, `${h}@demo.minokawa.test`)))[0];

  beforeAll(async () => {
    db = await getDb();
    const [p] = await db.select().from(schema.principals).where(eq(schema.principals.code, "PRN-A"));
    const [e] = await db.select().from(schema.elections).where(and(eq(schema.elections.principalId, p.id), eq(schema.elections.status, "active")));
    scope = { principalId: p.id, electionId: e.id };
  });

  it("seeds the deliberate exceptions for Principal A", async () => {
    const { exceptions } = await loadWatchersModule(scope);
    const types = new Set(exceptions.map((e) => e.type));
    for (const t of ["double_booking", "over_limit", "registration", "duplicate_record", "training", "document"]) expect(types).toContain(t);
  });

  it("confirms an appointment through the shared approval path", async () => {
    const admin = await user("watchers");
    const [req] = await db
      .select()
      .from(schema.approvalRequests)
      .where(and(eq(schema.approvalRequests.principalId, scope.principalId), eq(schema.approvalRequests.entityType, "watcher_appointment"), eq(schema.approvalRequests.status, "pending")))
      .limit(1);
    expect(req).toBeTruthy();
    await decideRequest(db, admin, req, "approved", null);
    const [appt] = await db.select().from(schema.watcherAppointments).where(eq(schema.watcherAppointments.id, req.entityId!));
    expect(appt.status).toBe("confirmed");
    await expect(decideRequest(db, admin, req, "approved", null)).rejects.toThrow();
  });

  it("refuses decisions from roles without approval rights", async () => {
    const [req] = await db
      .select()
      .from(schema.approvalRequests)
      .where(and(eq(schema.approvalRequests.principalId, scope.principalId), eq(schema.approvalRequests.module, "watchers"), eq(schema.approvalRequests.status, "pending")))
      .limit(1);
    await expect(decideRequest(db, await user("machinery"), req, "approved", null)).rejects.toThrow(/cannot decide/);
  });

  it("makes an approved precinct version current and re-links appointments by cluster code", async () => {
    const before = await getCurrentVersion(scope);
    const [req] = await db
      .select()
      .from(schema.approvalRequests)
      .where(and(eq(schema.approvalRequests.principalId, scope.principalId), eq(schema.approvalRequests.entityType, "precinct_version"), eq(schema.approvalRequests.status, "pending")));
    const effect = await decideRequest(db, await user("watchers"), req, "approved", null);
    const after = await getCurrentVersion(scope);
    expect(after!.id).toBe(req.entityId);
    expect(after!.id).not.toBe(before!.id);
    expect(effect).toMatch(/re-linked/);
    const newClusters = new Set((await getClusters(scope, after!.id)).map((c) => c.id));
    const appts = await db.select().from(schema.watcherAppointments).where(eq(schema.watcherAppointments.principalId, scope.principalId));
    const live = appts.filter((x) => x.status !== "revoked");
    expect(live.filter((x) => x.clusterId).every((x) => newClusters.has(x.clusterId!))).toBe(true);
    const { exceptions } = await loadWatchersModule(scope);
    const removed = live.filter((x) => !x.clusterId).length;
    expect(exceptions.filter((e) => e.type === "stale_reference")).toHaveLength(removed);
  });
});
