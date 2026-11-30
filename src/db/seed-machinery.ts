import { and, eq, inArray } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { nameKey } from "../lib/names";

/** Any Postgres driver: postgres.js at build time, node-postgres at runtime, PGlite in demo mode. */
type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * Fictional Machinery rosters and a SIMULATED voter reference.
 * Names are random combinations of common Filipino given names and surnames;
 * they do not describe real people.
 */

export const FIRST = [
  "Jose", "Maria", "Juan", "Ana", "Mark", "Kristine", "John Paul", "Angelica", "Rommel", "Jennifer",
  "Michael", "Mary Grace", "Ricardo", "Liza", "Arnel", "Rowena", "Dennis", "Marites", "Joel", "Cristina",
  "Edwin", "Rosalie", "Ronaldo", "Jocelyn", "Ferdinand", "Lorna", "Nestor", "Imelda", "Jayson", "Sheila",
  "Alvin", "Princess", "Renato", "Charmaine", "Gilbert", "Marilou", "Noel", "Elena", "Rey", "Divina",
  "Carlo", "Janine", "Benjie", "Teresita", "Ramil", "Analyn", "Danilo", "Gemma", "Victor", "Nida",
];
export const LAST = [
  "Santos", "Reyes", "Cruz", "Bautista", "Ocampo", "Garcia", "Mendoza", "Torres", "Tomas", "Andrada",
  "Castillo", "Flores", "Villanueva", "Ramos", "Castro", "Rivera", "Aquino", "Navarro", "Salazar", "Mercado",
  "Dela Cruz", "Del Rosario", "Gonzales", "Lopez", "Domingo", "Aguilar", "Pascual", "Manalo", "Soriano", "Valdez",
  "Medina", "Diaz", "Fernandez", "Marquez", "Panganiban", "Lim", "Tan", "Javier", "Robles", "Samonte",
];

export function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEFAULT_LEVELS = [
  { rank: 1, title: "Campaign Manager", isLeadership: true },
  { rank: 2, title: "Area Coordinator", isLeadership: true },
  { rank: 3, title: "Barangay Coordinator", isLeadership: true },
  { rank: 4, title: "Purok Leader", isLeadership: true },
  { rank: 5, title: "Member", isLeadership: false },
];

export async function seedMachinery(db: DB) {
  const existing = await db.select({ id: schema.hierarchyLevels.id }).from(schema.hierarchyLevels).limit(1);
  if (existing.length > 0) return false;

  const principals = await db.select().from(schema.principals);
  const elections = await db.select().from(schema.elections);
  const users = await db.select().from(schema.users);
  const userByHandle = (h: string) => users.find((u) => u.email.startsWith(`${h}@`));
  const orgs = await db.select().from(schema.organizations);

  // Hierarchy levels for every election project.
  const levelRows = await db
    .insert(schema.hierarchyLevels)
    .values(elections.flatMap((e) => DEFAULT_LEVELS.map((l) => ({ ...l, principalId: e.principalId, electionId: e.id }))))
    .returning();

  // Simulated verification reference.
  const [reference] = await db
    .insert(schema.verificationReferences)
    .values({
      name: "Simulated COMELEC voter reference",
      version: "v0 (synthetic, 2026-11)",
      source: "Generated test data. No official COMELEC records have been acquired.",
      coverage: "Laguna, Cebu and Iloilo demo barangays",
      publishedAt: "2026-11-01",
      lawfulBasis: "Not applicable: synthetic data for prototype testing only.",
      isCurrent: true,
      isSimulated: true,
    })
    .returning();

  const geo = await db.select().from(schema.geographicUnits);
  const cityOf = (barangayId: string) => geo.find((g) => g.id === barangayId)?.parentId ?? null;

  const plans = [
    { code: "PRN-A", election: (e: schema.Election) => e.status === "active", province: "Laguna", seed: 7, scale: 1 },
    { code: "PRN-B", election: (e: schema.Election) => e.status === "active", province: "Cebu", seed: 11, scale: 0.35 },
  ];

  const referenceRecords: (typeof schema.voterReferenceRecords.$inferInsert)[] = [];

  for (const plan of plans) {
    const principal = principals.find((p) => p.code === plan.code);
    if (!principal) continue;
    const election = elections.find((e) => e.principalId === principal.id && plan.election(e));
    if (!election) continue;
    const levels = levelRows.filter((l) => l.electionId === election.id).sort((a, b) => a.rank - b.rank);
    const province = geo.find((g) => g.level === "province" && g.name === plan.province);
    if (!province) continue;
    const cities = geo.filter((g) => g.parentId === province.id);
    const org = orgs.find((o) => o.principalId === principal.id);
    const rand = rng(plan.seed);
    const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
    const used = new Set<string>();
    const newName = () => {
      for (;;) {
        const n = `${pick(FIRST)} ${pick(LAST)}`;
        if (!used.has(n)) {
          used.add(n);
          return n;
        }
      }
    };
    const letter = plan.code.slice(-1);
    let counter = 0;
    const createdBy = userByHandle("machinery")?.id;
    const now = Date.now();

    type Row = typeof schema.personnel.$inferInsert;
    const rows: Row[] = [];
    const add = (levelRank: number, superiorId: string | null, barangayId: string | null, extra: Partial<Row> = {}) => {
      counter += 1;
      const fullName = extra.fullName ?? newName();
      const roll = rand();
      const status: schema.PersonnelStatus = roll < 0.05 ? "pending_review" : roll < 0.08 ? "inactive" : "active";
      const vroll = rand();
      const verificationStatus: schema.VerificationStatus =
        status === "pending_review" ? "pending" : vroll < 0.9 ? "verified" : vroll < 0.95 ? "ambiguous" : "not_found";
      const row: Row = {
        id: crypto.randomUUID(),
        principalId: principal.id,
        electionId: election.id,
        machineryId: `MCH-${letter}-${String(counter).padStart(5, "0")}`,
        fullName,
        nameKey: nameKey(fullName),
        mobile: `+639${Math.floor(100000000 + rand() * 899999999)}`,
        organizationId: org?.id,
        levelId: levels[levelRank - 1].id,
        superiorId,
        barangayId,
        zonePurok: barangayId && levelRank >= 4 ? `Purok ${1 + Math.floor(rand() * 7)}` : null,
        status,
        verificationStatus,
        verificationDate: verificationStatus === "pending" ? null : new Date(now - rand() * 20 * 86_400_000),
        consentRecorded: status !== "pending_review" || rand() < 0.5,
        createdBy,
        reviewedBy: status === "pending_review" ? null : userByHandle("admin")?.id,
        reviewedAt: status === "pending_review" ? null : new Date(now - rand() * 25 * 86_400_000),
        createdAt: new Date(now - (30 + rand() * 30) * 86_400_000),
        ...extra,
      };
      rows.push(row);
      // Most registered personnel exist in the simulated voter reference.
      if (verificationStatus === "verified" && barangayId) {
        referenceRecords.push({ referenceId: reference.id, nameKey: row.nameKey, barangayId, cityId: cityOf(barangayId) });
      }
      if (verificationStatus === "ambiguous" && barangayId) {
        for (let i = 0; i < 2; i++) {
          const other = pick(geo.filter((g) => g.level === "barangay"));
          referenceRecords.push({ referenceId: reference.id, nameKey: row.nameKey, barangayId: other.id, cityId: other.parentId });
        }
      }
      return row;
    };

    const manager = add(1, null, null, { status: "active", verificationStatus: "verified" });
    for (const city of cities) {
      const barangays = geo.filter((g) => g.parentId === city.id);
      const area = add(2, manager.id!, barangays[0]?.id ?? null, { status: "active" });
      for (const b of barangays) {
        const bc = add(3, area.id!, b.id, { status: "active" });
        const leaders = Math.max(1, Math.round((2 + Math.floor(rand() * 3)) * (plan.scale < 1 ? 0.6 : 1)));
        for (let l = 0; l < leaders; l++) {
          const leader = add(4, bc.id!, b.id);
          const members = Math.max(2, Math.round((3 + Math.floor(rand() * 6)) * plan.scale));
          for (let m = 0; m < members; m++) add(5, leader.id!, b.id);
        }
      }
    }

    // Link the demo Machinery Leader login to the first Calamba barangay coordinator (Principal A only).
    if (plan.code === "PRN-A") {
      const leaderUser = userByHandle("leader");
      const bc = rows.find((r) => r.levelId === levels[2].id);
      if (leaderUser && bc) {
        bc.userId = leaderUser.id;
        bc.fullName = leaderUser.name;
        bc.nameKey = nameKey(leaderUser.name);
      }
      // A few flagged duplicates awaiting review, as if from an import.
      const members = rows.filter((r) => r.levelId === levels[4].id && r.status === "active").slice(0, 3);
      for (const original of members) {
        add(5, original.superiorId ?? null, original.barangayId ?? null, {
          fullName: original.fullName,
          nameKey: original.nameKey,
          status: "pending_review",
          verificationStatus: "pending",
          duplicateOfId: original.id,
          notes: "Possible duplicate flagged during import.",
          createdAt: new Date(now - 5 * 3600_000),
        });
      }
    }

    for (let i = 0; i < rows.length; i += 200) {
      await db.insert(schema.personnel).values(rows.slice(i, i + 200));
    }

    // Verification history for everyone who has a result.
    const verifierUser = userByHandle("verifier")?.id;
    const requests = rows
      .filter((r) => r.verificationStatus !== "pending")
      .map((r) => {
        const needsReview = r.verificationStatus !== "verified";
        return {
          principalId: principal.id,
          electionId: election.id,
          module: "machinery" as const,
          purpose: "Personnel registration check",
          subjectType: "personnel",
          subjectId: r.id!,
          subjectLabel: `${r.machineryId} ${r.fullName}`,
          referenceId: reference.id,
          automatedResult: r.verificationStatus!,
          status: needsReview ? ("manual_review" as const) : r.verificationStatus!,
          candidateCount: r.verificationStatus === "ambiguous" ? 2 : r.verificationStatus === "not_found" ? 0 : 1,
          requiresReview: needsReview,
          requestedBy: createdBy,
          reviewedBy: needsReview ? null : verifierUser,
          resolvedAt: needsReview ? null : r.verificationDate,
          createdAt: r.verificationDate ?? new Date(),
        };
      });
    for (let i = 0; i < requests.length; i += 200) {
      await db.insert(schema.verificationRequests).values(requests.slice(i, i + 200));
    }
    // Personnel whose automated result needs review show as "manual_review" until resolved.
    const reviewIds = rows.filter((r) => r.verificationStatus === "ambiguous" || r.verificationStatus === "not_found").map((r) => r.id!);
    if (reviewIds.length) {
      await db
        .update(schema.personnel)
        .set({ verificationStatus: "manual_review" })
        .where(and(eq(schema.personnel.principalId, principal.id), inArray(schema.personnel.id, reviewIds)));
    }

    await db.insert(schema.importBatches).values({
      principalId: principal.id,
      electionId: election.id,
      module: "machinery",
      fileName: plan.code === "PRN-A" ? "laguna_roster_batch3.xlsx" : "cebu_roster_batch1.csv",
      totalRows: plan.code === "PRN-A" ? 48 : 120,
      importedRows: plan.code === "PRN-A" ? 48 : 120,
      flaggedDuplicates: plan.code === "PRN-A" ? 3 : 0,
      createdBy,
      createdAt: new Date(now - 5 * 3600_000),
    });
  }

  // Noise records so the reference is not just a copy of the rosters.
  const rand = rng(99);
  const barangays = geo.filter((g) => g.level === "barangay");
  for (let i = 0; i < 400; i++) {
    const b = barangays[Math.floor(rand() * barangays.length)];
    const n = `${FIRST[Math.floor(rand() * FIRST.length)]} ${LAST[Math.floor(rand() * LAST.length)]}`;
    referenceRecords.push({ referenceId: reference.id, nameKey: nameKey(n), barangayId: b.id, cityId: b.parentId });
  }
  for (let i = 0; i < referenceRecords.length; i += 300) {
    await db.insert(schema.voterReferenceRecords).values(referenceRecords.slice(i, i + 300));
  }
  return true;
}
