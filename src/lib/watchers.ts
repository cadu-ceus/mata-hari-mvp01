import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getGeography, type Scope } from "./machinery";
import { cacheByScope } from "./request-cache";
import { DEFAULT_LEGAL_REFERENCE, DEFAULT_REQUIREMENTS, detectExceptions, type RulesLite } from "./watcher-logic";

/**
 * Scoped data loaders for The Watchers. Callers must have passed
 * requireWorkspace()/loadWorkspace() for the same principal and election.
 */

export const getRules = cacheByScope(async function getRules(scope: Scope) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(schema.watcherRules)
    .where(and(eq(schema.watcherRules.electionId, scope.electionId), eq(schema.watcherRules.principalId, scope.principalId)))
    .limit(1);
  return (
    row ?? {
      electionId: scope.electionId,
      principalId: scope.principalId,
      watchersPerPollingPlace: 1,
      substitutesPerPollingPlace: 1,
      requireVerifiedRegistration: true,
      requireTraining: false,
      requirements: DEFAULT_REQUIREMENTS,
      legalReference: DEFAULT_LEGAL_REFERENCE,
      updatedBy: null,
      updatedAt: new Date(0),
    }
  );
});

export const getVersions = cacheByScope(async function getVersions(scope: Scope) {
  const db = await getDb();
  return db
    .select()
    .from(schema.precinctVersions)
    .where(and(eq(schema.precinctVersions.principalId, scope.principalId), eq(schema.precinctVersions.electionId, scope.electionId)))
    .orderBy(desc(schema.precinctVersions.createdAt));
});

export async function getCurrentVersion(scope: Scope) {
  return (await getVersions(scope)).find((v) => v.isCurrent) ?? null;
}

export type ClusterRow = Awaited<ReturnType<typeof getClusters>>[number];

/** Clustered precincts of one version with voting center and locality. */
export const getClusters = cacheByScope(async function getClusters(scope: Scope, versionId: string) {
  const db = await getDb();
  const [rows, geo] = await Promise.all([
    db
      .select({
        id: schema.clusteredPrecincts.id,
        clusterCode: schema.clusteredPrecincts.clusterCode,
        pollingPlace: schema.clusteredPrecincts.pollingPlace,
        registeredVoters: schema.clusteredPrecincts.registeredVoters,
        establishedPrecincts: schema.clusteredPrecincts.establishedPrecincts,
        lastVerifiedAt: schema.clusteredPrecincts.lastVerifiedAt,
        votingCenterId: schema.votingCenters.id,
        votingCenterCode: schema.votingCenters.code,
        votingCenter: schema.votingCenters.name,
        address: schema.votingCenters.address,
        barangayId: schema.votingCenters.barangayId,
      })
      .from(schema.clusteredPrecincts)
      .innerJoin(schema.votingCenters, eq(schema.votingCenters.id, schema.clusteredPrecincts.votingCenterId))
      .where(
        and(
          eq(schema.clusteredPrecincts.versionId, versionId),
          eq(schema.clusteredPrecincts.principalId, scope.principalId),
          eq(schema.clusteredPrecincts.electionId, scope.electionId),
        ),
      )
      .orderBy(asc(schema.clusteredPrecincts.clusterCode)),
    getGeography(),
  ]);
  const brgy = new Map(geo.barangays.map((b) => [b.id, b]));
  return rows.map((r) => {
    const b = r.barangayId ? brgy.get(r.barangayId) : undefined;
    return {
      ...r,
      barangay: b?.name ?? "",
      city: b?.city ?? "",
      cityId: b?.cityId ?? null,
      label: `${r.clusterCode} · ${r.votingCenter}${r.pollingPlace ? `, ${r.pollingPlace}` : ""}`,
    };
  });
});

export const getWatchers = cacheByScope(async function getWatchers(scope: Scope) {
  const db = await getDb();
  return db
    .select()
    .from(schema.watchers)
    .where(and(eq(schema.watchers.principalId, scope.principalId), eq(schema.watchers.electionId, scope.electionId)))
    .orderBy(asc(schema.watchers.watcherId));
});

export async function getWatcher(scope: Scope, id: string) {
  const db = await getDb();
  const [w] = await db
    .select()
    .from(schema.watchers)
    .where(and(eq(schema.watchers.id, id), eq(schema.watchers.principalId, scope.principalId), eq(schema.watchers.electionId, scope.electionId)))
    .limit(1);
  return w ?? null;
}

export const getAppointments = cacheByScope(async function getAppointments(scope: Scope) {
  const db = await getDb();
  return db
    .select()
    .from(schema.watcherAppointments)
    .where(and(eq(schema.watcherAppointments.principalId, scope.principalId), eq(schema.watcherAppointments.electionId, scope.electionId)))
    .orderBy(desc(schema.watcherAppointments.updatedAt));
});

/** Everything the dashboard, matrix, reports and exception list need, in one pass. */
export const loadWatchersModule = cacheByScope(async function loadWatchersModule(scope: Scope) {
  const [rules, versions, watchers, appointments, geo] = await Promise.all([
    getRules(scope),
    getVersions(scope),
    getWatchers(scope),
    getAppointments(scope),
    getGeography(),
  ]);
  const current = versions.find((v) => v.isCurrent) ?? null;
  const clusters = current ? await getClusters(scope, current.id) : [];
  const exceptions = detectExceptions({
    watchers: watchers.map((w) => ({ ...w })),
    appointments: appointments.map((a) => ({ ...a })),
    clusters: clusters.map((c) => ({ id: c.id, clusterCode: c.clusterCode, label: c.label })),
    rules: rules as RulesLite,
  });
  return { rules, versions, current, clusters, watchers, appointments, exceptions, geo };
});

/** Next Watcher ID for a principal, e.g. WCH-A-00042. */
export async function nextWatcherIds(scope: Scope, principalCode: string, count: number) {
  const db = await getDb();
  const rows = await db.select({ watcherId: schema.watchers.watcherId }).from(schema.watchers).where(eq(schema.watchers.principalId, scope.principalId));
  const max = rows.reduce((m, r) => Math.max(m, Number(r.watcherId.split("-").pop()) || 0), 0);
  const letter = principalCode.split("-").pop();
  return Array.from({ length: count }, (_, i) => `WCH-${letter}-${String(max + i + 1).padStart(5, "0")}`);
}

export type RegistryFilters = {
  q?: string;
  city?: string;
  barangay?: string;
  status?: string;
  verification?: string;
  qualification?: string;
  appointment?: string;
};

export function parseRegistryFilters(sp: Record<string, string | string[] | undefined>): RegistryFilters {
  const pickOne = (k: string) => (typeof sp[k] === "string" && sp[k] ? (sp[k] as string) : undefined);
  return {
    q: pickOne("q"),
    city: pickOne("city"),
    barangay: pickOne("barangay"),
    status: pickOne("status"),
    verification: pickOne("verification"),
    qualification: pickOne("qualification"),
    appointment: pickOne("appointment"),
  };
}

/** Watchers joined with locality and their live appointment, then filtered. */
export function buildRegistry(data: Awaited<ReturnType<typeof loadWatchersModule>>, f: RegistryFilters = {}) {
  const brgy = new Map(data.geo.barangays.map((b) => [b.id, b]));
  const clusters = new Map(data.clusters.map((c) => [c.id, c]));
  const live = data.appointments.filter((a) => a.status !== "revoked");
  const q = f.q?.toLowerCase();
  return data.watchers
    .map((w) => {
      const b = w.barangayId ? brgy.get(w.barangayId) : undefined;
      const appt = live.find((a) => a.watcherId === w.id) ?? null;
      const cluster = appt?.clusterId ? clusters.get(appt.clusterId) : undefined;
      return {
        ...w,
        barangay: b?.name ?? "",
        city: b?.city ?? "",
        cityId: b?.cityId ?? null,
        appointment: appt,
        assignment: cluster?.label ?? (appt ? `Cluster ${appt.clusterCode} (not in current reference)` : null),
      };
    })
    .filter(
      (w) =>
        (!q || `${w.fullName} ${w.watcherId} ${w.mobile ?? ""}`.toLowerCase().includes(q)) &&
        (!f.city || w.cityId === f.city) &&
        (!f.barangay || w.barangayId === f.barangay) &&
        (!f.status || w.status === f.status) &&
        (!f.verification || w.verificationStatus === f.verification) &&
        (!f.qualification || w.qualificationStatus === f.qualification) &&
        (!f.appointment || (f.appointment === "none" ? !w.appointment : w.appointment?.status === f.appointment)),
    );
}
