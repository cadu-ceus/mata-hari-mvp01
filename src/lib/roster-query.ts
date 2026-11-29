import "server-only";
import { and, asc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { getGeography, visiblePersonnelIds, type Scope } from "./machinery";

export type RosterFilters = {
  q?: string;
  level?: string;
  city?: string;
  barangay?: string;
  status?: string;
  verification?: string;
  leader?: string;
};

export function parseFilters(sp: Record<string, string | string[] | undefined>): RosterFilters {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) || undefined;
  };
  return {
    q: one("q"),
    level: one("level"),
    city: one("city"),
    barangay: one("barangay"),
    status: one("status"),
    verification: one("verification"),
    leader: one("leader"),
  };
}

const UUID = /^[0-9a-f-]{36}$/i;

/** All roster rows matching filters, already restricted to what this user may see. */
export async function queryRoster(user: User, scope: Scope, f: RosterFilters) {
  const db = await getDb();
  const conds: SQL[] = [eq(schema.personnel.principalId, scope.principalId), eq(schema.personnel.electionId, scope.electionId)];
  if (f.q) {
    const like = `%${f.q.replace(/[%_]/g, "")}%`;
    conds.push(or(ilike(schema.personnel.fullName, like), ilike(schema.personnel.machineryId, like), ilike(schema.personnel.mobile, like))!);
  }
  if (f.level && UUID.test(f.level)) conds.push(eq(schema.personnel.levelId, f.level));
  if (f.status && schema.personnelStatusEnum.enumValues.includes(f.status as never))
    conds.push(eq(schema.personnel.status, f.status as never));
  if (f.verification && schema.verificationStatusEnum.enumValues.includes(f.verification as never))
    conds.push(eq(schema.personnel.verificationStatus, f.verification as never));
  if (f.leader && UUID.test(f.leader)) conds.push(eq(schema.personnel.superiorId, f.leader));
  const geo = await getGeography();
  if (f.barangay && UUID.test(f.barangay)) conds.push(eq(schema.personnel.barangayId, f.barangay));
  else if (f.city && UUID.test(f.city)) {
    const ids = geo.barangays.filter((b) => b.cityId === f.city).map((b) => b.id);
    conds.push(ids.length ? inArray(schema.personnel.barangayId, ids) : eq(schema.personnel.id, "00000000-0000-0000-0000-000000000000"));
  }

  const rows = await db
    .select({
      p: schema.personnel,
      level: schema.hierarchyLevels.title,
      levelRank: schema.hierarchyLevels.rank,
    })
    .from(schema.personnel)
    .innerJoin(schema.hierarchyLevels, eq(schema.hierarchyLevels.id, schema.personnel.levelId))
    .where(and(...conds))
    .orderBy(asc(schema.hierarchyLevels.rank), asc(schema.personnel.fullName));

  const visible = await visiblePersonnelIds(user, scope);
  const filtered = visible ? rows.filter((r) => visible.has(r.p.id)) : rows;

  // Resolve superior names and geography labels.
  const superiorIds = Array.from(new Set(filtered.map((r) => r.p.superiorId).filter(Boolean))) as string[];
  const superiors = superiorIds.length
    ? await db
        .select({ id: schema.personnel.id, fullName: schema.personnel.fullName })
        .from(schema.personnel)
        .where(and(eq(schema.personnel.principalId, scope.principalId), inArray(schema.personnel.id, superiorIds)))
    : [];
  const supName = new Map(superiors.map((s) => [s.id, s.fullName]));
  const brgy = new Map(geo.barangays.map((b) => [b.id, b]));
  return filtered.map((r) => ({
    ...r.p,
    level: r.level,
    levelRank: r.levelRank,
    superiorName: r.p.superiorId ? supName.get(r.p.superiorId) ?? null : null,
    barangay: r.p.barangayId ? brgy.get(r.p.barangayId)?.name ?? null : null,
    city: r.p.barangayId ? brgy.get(r.p.barangayId)?.city ?? null : null,
  }));
}

export type RosterRow = Awaited<ReturnType<typeof queryRoster>>[number];
