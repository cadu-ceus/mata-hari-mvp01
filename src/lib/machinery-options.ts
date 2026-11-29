import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { User } from "@/db/schema";
import { getGeography, getLevels, visiblePersonnelIds, type Scope } from "./machinery";

/** Options for position, superior and barangay pickers. */
export async function personOptions(user: User, scope: Scope) {
  const db = await getDb();
  const levels = await getLevels(scope);
  const visible = await visiblePersonnelIds(user, scope);
  const leaderLevelIds = levels.filter((l) => l.isLeadership).map((l) => l.id);
  const people = leaderLevelIds.length
    ? await db
        .select({ id: schema.personnel.id, fullName: schema.personnel.fullName, machineryId: schema.personnel.machineryId, levelId: schema.personnel.levelId, barangayId: schema.personnel.barangayId })
        .from(schema.personnel)
        .where(
          and(
            eq(schema.personnel.principalId, scope.principalId),
            eq(schema.personnel.electionId, scope.electionId),
            eq(schema.personnel.status, "active"),
            inArray(schema.personnel.levelId, leaderLevelIds),
          ),
        )
    : [];
  const geo = await getGeography();
  const brgy = new Map(geo.barangays.map((b) => [b.id, b]));
  const rank = new Map(levels.map((l) => [l.id, l.rank]));
  return {
    levels: levels.map((l) => ({ id: l.id, title: l.title, rank: l.rank })),
    superiors: people
      .filter((p) => !visible || visible.has(p.id))
      .map((p) => ({
        id: p.id,
        label: `${p.fullName} · ${levels.find((l) => l.id === p.levelId)?.title}${p.barangayId ? ` · ${brgy.get(p.barangayId)?.name}` : ""}`,
        rank: rank.get(p.levelId) ?? 0,
        barangayId: p.barangayId,
      }))
      .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label)),
    barangays: geo.barangays,
  };
}

export type PersonOptions = Awaited<ReturnType<typeof personOptions>>;
