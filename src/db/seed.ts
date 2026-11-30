import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { seedMachinery } from "./seed-machinery";
import { seedWatchers } from "./seed-watchers";
import { seedPoll } from "./seed-poll";

/**
 * Fictional sample data. Every person, principal and campaign here is made up.
 * Geographic names are real Philippine places so the hierarchy looks familiar,
 * but codes are NOT official PSGC codes and no figure reflects real data.
 */

/** Any Postgres driver: postgres.js at build time, node-postgres at runtime, PGlite in demo mode. */
type DB = PgDatabase<PgQueryResultHKT, typeof schema>;

export const DEMO_EMAIL_DOMAIN = "demo.minokawa.test";

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);

/** Runs every seed stage; each stage only inserts when its own tables are empty. */
export async function seed(db: DB) {
  const foundation = await seedFoundation(db);
  const machinery = await seedMachinery(db);
  const watchers = await seedWatchers(db);
  const poll = await seedPoll(db);
  return { seeded: foundation || machinery || watchers || poll };
}

async function seedFoundation(db: DB) {
  const existing = await db.select({ id: schema.principals.id }).from(schema.principals).limit(1);
  if (existing.length > 0) return false;

  // Principals ---------------------------------------------------------------
  const [pA, pB, pC] = await db
    .insert(schema.principals)
    .values([
      {
        code: "PRN-A",
        name: "Principal A",
        description: "Alyansang Bagong Umaga (fictional campaign)",
        accent: "indigo",
      },
      {
        code: "PRN-B",
        name: "Principal B",
        description: "Kilusang Malinaw (fictional campaign)",
        accent: "emerald",
      },
      {
        code: "PRN-C",
        name: "Principal C",
        description: "Samahang Sulong (fictional campaign)",
        accent: "amber",
      },
    ])
    .returning();

  // Elections ----------------------------------------------------------------
  const [eA1, eA2, eB1, eC1] = await db
    .insert(schema.elections)
    .values([
      {
        principalId: pA.id,
        name: "2028 National and Local Elections",
        electionType: "national_local",
        contest: "Governor, Province of Laguna",
        electionDate: "2028-05-08",
        referenceDate: "2027-10-01",
        status: "active",
      },
      {
        principalId: pA.id,
        name: "2025 National and Local Elections",
        electionType: "national_local",
        contest: "Mayor, City of Calamba",
        electionDate: "2025-05-12",
        referenceDate: "2024-10-01",
        status: "archived",
      },
      {
        principalId: pB.id,
        name: "2028 National and Local Elections",
        electionType: "national_local",
        contest: "Representative, Cebu 3rd District",
        electionDate: "2028-05-08",
        referenceDate: "2027-10-01",
        status: "active",
      },
      {
        principalId: pC.id,
        name: "2028 National and Local Elections",
        electionType: "national_local",
        contest: "Mayor, Iloilo City",
        electionDate: "2028-05-08",
        status: "planning",
      },
    ])
    .returning();

  // Users (demo accounts) ----------------------------------------------------
  const u = (name: string, handle: string, title: string, role: schema.Role) => ({
    name,
    email: `${handle}@${DEMO_EMAIL_DOMAIN}`,
    title,
    role,
  });
  const users = await db
    .insert(schema.users)
    .values([
      u("Andrea Villanueva", "admin", "Minokawa System Administrator", "system_admin"),
      u("Ramon Castillo", "principal.a", "Principal A (campaign principal)", "principal"),
      u("Liza Manalo", "machinery", "Machinery Administrator", "machinery_admin"),
      u("Jun Bautista", "leader", "Machinery Leader, Calamba", "machinery_leader"),
      u("Grace Soriano", "watchers", "Watcher Administrator", "watcher_admin"),
      u("Paolo Reyes", "research", "Research Administrator", "research_admin"),
      u("Mika Lopez", "enumerator", "Field Enumerator", "enumerator"),
      u("Teresa Aquino", "verifier", "Verification Officer", "verification_officer"),
      u("Atty. Noel Santos", "dpo", "Legal Counsel / Data Protection Officer", "dpo"),
      u("Carmela Diaz", "principal.b", "Principal B (campaign principal)", "principal"),
    ])
    .returning();
  const byRole = (email: string) => users.find((x) => x.email.startsWith(`${email}@`))!;
  const admin = byRole("admin");

  const access: { userId: string; principalId: string }[] = [];
  for (const user of users) {
    if (user.role === "system_admin" || user.role === "dpo") continue; // global access
    if (user.email.startsWith("principal.b@")) {
      access.push({ userId: user.id, principalId: pB.id });
      continue;
    }
    access.push({ userId: user.id, principalId: pA.id });
    if (["machinery", "watchers", "research", "verifier"].some((h) => user.email.startsWith(`${h}@`))) {
      access.push({ userId: user.id, principalId: pB.id });
    }
  }
  await db.insert(schema.userPrincipalAccess).values(access);

  // Geography ----------------------------------------------------------------
  const geo = async (
    level: (typeof schema.geoLevelEnum.enumValues)[number],
    name: string,
    code: string,
    parentId: string | null,
  ) => (await db.insert(schema.geographicUnits).values({ level, name, code, parentId }).returning())[0];

  const r4a = await geo("region", "Region IV-A (CALABARZON)", "DEMO-R04A", null);
  const laguna = await geo("province", "Laguna", "DEMO-R04A-LAG", r4a.id);
  for (const [city, brgys] of [
    ["City of Calamba", ["Canlubang", "Real", "Parian", "Halang", "Pansol"]],
    ["City of Santa Rosa", ["Balibago", "Dita", "Tagapo", "Pulong Santa Cruz"]],
    ["City of Biñan", ["San Antonio", "Canlalay", "Malaban"]],
  ] as const) {
    const c = await geo("city_municipality", city, `DEMO-LAG-${city.replace(/\W+/g, "").toUpperCase()}`, laguna.id);
    for (const b of brgys) {
      await geo("barangay", b, `${c.code}-${b.replace(/\W+/g, "").toUpperCase()}`, c.id);
    }
  }
  const r7 = await geo("region", "Region VII (Central Visayas)", "DEMO-R07", null);
  const cebu = await geo("province", "Cebu", "DEMO-R07-CEB", r7.id);
  for (const [city, brgys] of [
    ["City of Toledo", ["Poblacion", "Bato", "Ibo"]],
    ["Balamban", ["Arpili", "Buanoy", "Cantuod"]],
  ] as const) {
    const c = await geo("city_municipality", city, `DEMO-CEB-${city.replace(/\W+/g, "").toUpperCase()}`, cebu.id);
    for (const b of brgys) {
      await geo("barangay", b, `${c.code}-${b.replace(/\W+/g, "").toUpperCase()}`, c.id);
    }
  }
  const r6 = await geo("region", "Region VI (Western Visayas)", "DEMO-R06", null);
  const iloilo = await geo("province", "Iloilo", "DEMO-R06-ILO", r6.id);
  const iloiloCity = await geo("city_municipality", "Iloilo City", "DEMO-ILO-ILOILOCITY", iloilo.id);
  for (const b of ["Jaro", "La Paz", "Molo", "Mandurriao"]) {
    await geo("barangay", b, `${iloiloCity.code}-${b.replace(/\W+/g, "").toUpperCase()}`, iloiloCity.id);
  }

  // Organisations ------------------------------------------------------------
  await db.insert(schema.organizations).values([
    { principalId: pA.id, name: "Bagong Umaga Laguna Provincial Machinery", kind: "campaign" },
    { principalId: pA.id, name: "Kabataang Bagong Umaga (youth arm)", kind: "sector" },
    { principalId: pB.id, name: "Kilusang Malinaw Cebu 3rd District", kind: "campaign" },
    { principalId: pC.id, name: "Samahang Sulong Iloilo", kind: "campaign" },
  ]);

  // Data freshness -----------------------------------------------------------
  await db.insert(schema.dataSources).values([
    { principalId: pA.id, electionId: eA1.id, module: "machinery", name: "Machinery roster import", version: "Batch 3", status: "Completed", lastUpdatedAt: hoursAgo(5) },
    { principalId: pA.id, electionId: eA1.id, module: "watchers", name: "COMELEC Project of Precincts", version: "Not yet acquired", status: "Review pending", lastUpdatedAt: null },
    { principalId: pA.id, electionId: eA1.id, module: "poll", name: "SurveyMonkey export: Wave 1", version: "CSV export", status: "Imported, validation pending", lastUpdatedAt: hoursAgo(26) },
    { principalId: null, electionId: null, module: "verifier", name: "COMELEC voter reference", version: "Simulated reference v0", status: "Official acquisition pending", lastUpdatedAt: hoursAgo(72) },
    { principalId: pB.id, electionId: eB1.id, module: "machinery", name: "Machinery roster import", version: "Batch 1", status: "Completed", lastUpdatedAt: hoursAgo(30) },
  ]);

  // Human-in-the-loop queue --------------------------------------------------
  const machinery = byRole("machinery");
  const watchers = byRole("watchers");
  const research = byRole("research");
  await db.insert(schema.approvalRequests).values([
    { principalId: pA.id, electionId: eA1.id, module: "machinery", entityType: "import_batch", title: "Approve personnel import: Batch 3 (48 records)", detail: "6 potential duplicates flagged for review.", requestedBy: machinery.id, createdAt: hoursAgo(5) },
    { principalId: pA.id, electionId: eA1.id, module: "watchers", entityType: "precinct_reference", title: "Review precinct reference for Calamba voting centers", detail: "Human validation of voting centers and clustered precinct IDs.", requestedBy: watchers.id, createdAt: hoursAgo(9) },
    { principalId: pA.id, electionId: eA1.id, module: "poll", entityType: "survey_exclusions", title: "Confirm 25 flagged survey responses for exclusion", detail: "Duplicates and incomplete submissions from Wave 1.", requestedBy: research.id, createdAt: hoursAgo(20) },
    { principalId: pA.id, electionId: eA1.id, module: "verifier", entityType: "verification_exception", title: "Resolve 12 ambiguous verification results", detail: "More than one possible reference record.", requestedBy: byRole("verifier").id, createdAt: hoursAgo(30) },
    { principalId: pA.id, electionId: eA1.id, module: "machinery", entityType: "transfer", title: "Approve transfer of Barangay Real coordinator", detail: "Reassignment to Zone 2 leader.", requestedBy: byRole("leader").id, status: "approved", decidedBy: admin.id, decidedAt: hoursAgo(40), decisionNote: "Confirmed with area coordinator.", createdAt: hoursAgo(48) },
    { principalId: pB.id, electionId: eB1.id, module: "machinery", entityType: "import_batch", title: "Approve personnel import: Batch 1 (120 records)", detail: "No duplicates flagged.", requestedBy: machinery.id, createdAt: hoursAgo(30) },
  ]);

  // Audit trail --------------------------------------------------------------
  await db.insert(schema.auditLogs).values([
    { principalId: null, electionId: null, userId: admin.id, module: "system", action: "principal.create", summary: "Created principal environments A, B and C", createdAt: hoursAgo(120) },
    { principalId: pA.id, electionId: eA1.id, userId: admin.id, module: "system", action: "election.create", summary: "Created election project: 2028 NLE, Governor of Laguna", createdAt: hoursAgo(118) },
    { principalId: pA.id, electionId: eA1.id, userId: machinery.id, module: "machinery", action: "import.complete", summary: "Machinery registration import completed (Batch 3, 48 records)", createdAt: hoursAgo(5) },
    { principalId: pA.id, electionId: eA1.id, userId: watchers.id, module: "watchers", action: "reference.review_requested", summary: "Precinct data review requested for Calamba", createdAt: hoursAgo(9) },
    { principalId: pA.id, electionId: eA1.id, userId: research.id, module: "poll", action: "import.complete", summary: "Survey import completed: Wave 1 (850 responses)", createdAt: hoursAgo(26) },
    { principalId: null, electionId: null, userId: byRole("verifier").id, module: "verifier", action: "reference.status", summary: "Official voter reference acquisition still pending; simulated reference in use", createdAt: hoursAgo(72) },
    { principalId: pA.id, electionId: eA1.id, userId: admin.id, module: "machinery", action: "approval.approved", summary: "Approved transfer of Barangay Real coordinator", createdAt: hoursAgo(40) },
    { principalId: pB.id, electionId: eB1.id, userId: machinery.id, module: "machinery", action: "import.complete", summary: "Machinery registration import completed (Batch 1, 120 records)", createdAt: hoursAgo(30) },
  ]);

  void eA2;
  void eC1;
  return true;
}
