import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { Personnel, User } from "@/db/schema";
import { cache } from "react";
import { cacheByScope } from "./request-cache";

export type Scope = { principalId: string; electionId: string };

export const getLevels = cacheByScope(async function getLevels(scope: Scope) {
  const db = await getDb();
  return db
    .select()
    .from(schema.hierarchyLevels)
    .where(and(eq(schema.hierarchyLevels.principalId, scope.principalId), eq(schema.hierarchyLevels.electionId, scope.electionId)))
    .orderBy(asc(schema.hierarchyLevels.rank));
});

/** Geography used by this election: cities and barangays of the provinces present in the roster or region. */
export const getGeography = cache(async function getGeography() {
  const db = await getDb();
  const all = await db.select().from(schema.geographicUnits);
  const byId = new Map(all.map((g) => [g.id, g]));
  const barangays = all
    .filter((g) => g.level === "barangay")
    .map((b) => {
      const city = b.parentId ? byId.get(b.parentId) : undefined;
      const province = city?.parentId ? byId.get(city.parentId) : undefined;
      return { id: b.id, name: b.name, cityId: city?.id ?? null, city: city?.name ?? "", province: province?.name ?? "" };
    })
    .sort((a, b) => `${a.province}${a.city}${a.name}`.localeCompare(`${b.province}${b.city}${b.name}`));
  const cities = all
    .filter((g) => g.level === "city_municipality")
    .map((c) => ({ id: c.id, name: c.name, province: c.parentId ? byId.get(c.parentId)?.name ?? "" : "" }));
  return { barangays, cities, byId };
});

/** Everyone in the election project (light columns), used for trees and scoping. */
export const getRosterSkeleton = cacheByScope(async function getRosterSkeleton(scope: Scope) {
  const db = await getDb();
  return db
    .select({
      id: schema.personnel.id,
      superiorId: schema.personnel.superiorId,
      userId: schema.personnel.userId,
      status: schema.personnel.status,
    })
    .from(schema.personnel)
    .where(and(eq(schema.personnel.principalId, scope.principalId), eq(schema.personnel.electionId, scope.electionId)));
});

export function descendants(skeleton: { id: string; superiorId: string | null }[], rootId: string) {
  const children = new Map<string, string[]>();
  for (const p of skeleton) {
    if (!p.superiorId) continue;
    children.set(p.superiorId, [...(children.get(p.superiorId) ?? []), p.id]);
  }
  const out = new Set<string>([rootId]);
  const stack = [rootId];
  while (stack.length) {
    const id = stack.pop()!;
    for (const c of children.get(id) ?? []) {
      if (!out.has(c)) {
        out.add(c);
        stack.push(c);
      }
    }
  }
  return out;
}

/**
 * Machinery Leaders only see the records under their responsibility (their own
 * record and everyone reporting up to it). Everyone else with Machinery access
 * sees the whole election project. Returns null for "no restriction".
 */
export async function visiblePersonnelIds(user: User, scope: Scope): Promise<Set<string> | null> {
  if (user.role !== "machinery_leader") return null;
  const skeleton = await getRosterSkeleton(scope);
  const own = skeleton.find((p) => p.userId === user.id);
  if (!own) return new Set();
  return descendants(skeleton, own.id);
}

export async function getPerson(scope: Scope, id: string) {
  const db = await getDb();
  const [p] = await db
    .select()
    .from(schema.personnel)
    .where(and(eq(schema.personnel.id, id), eq(schema.personnel.principalId, scope.principalId), eq(schema.personnel.electionId, scope.electionId)))
    .limit(1);
  return p ?? null;
}

export async function getPeopleByIds(scope: Scope, ids: string[]): Promise<Personnel[]> {
  if (ids.length === 0) return [];
  const db = await getDb();
  return db
    .select()
    .from(schema.personnel)
    .where(and(eq(schema.personnel.principalId, scope.principalId), eq(schema.personnel.electionId, scope.electionId), inArray(schema.personnel.id, ids)));
}

/** Next Machinery ID for a principal, e.g. MCH-A-00257. */
export async function nextMachineryIds(scope: Scope, principalCode: string, count: number) {
  const db = await getDb();
  const rows = await db
    .select({ machineryId: schema.personnel.machineryId })
    .from(schema.personnel)
    .where(eq(schema.personnel.principalId, scope.principalId));
  const max = rows.reduce((m, r) => Math.max(m, Number(r.machineryId.split("-").pop()) || 0), 0);
  const letter = principalCode.split("-").pop();
  return Array.from({ length: count }, (_, i) => `MCH-${letter}-${String(max + i + 1).padStart(5, "0")}`);
}

export const PERSONNEL_STATUS_META = {
  pending_review: { label: "Pending review", tone: "warn" },
  active: { label: "Active", tone: "ok" },
  inactive: { label: "Inactive", tone: "neutral" },
  rejected: { label: "Rejected", tone: "bad" },
} as const;
