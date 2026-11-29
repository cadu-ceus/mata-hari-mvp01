import {
  boolean,
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Shared foundation schema for Mata Hari MVP-01.
 *
 * Every operational record carries a principal_id (and usually an
 * election_id). All reads and writes go through the scoped data layer in
 * src/lib/access.ts, which refuses any principal the signed-in user is not
 * authorised for. Module tables (Machinery, Watchers, Poll, Verifier) are
 * added in later steps on top of these entities.
 */

export const roleEnum = pgEnum("role", [
  "system_admin",
  "principal",
  "machinery_admin",
  "machinery_leader",
  "watcher_admin",
  "research_admin",
  "enumerator",
  "verification_officer",
  "dpo",
]);

export const moduleEnum = pgEnum("module", [
  "system",
  "machinery",
  "watchers",
  "poll",
  "verifier",
]);

export const electionTypeEnum = pgEnum("election_type", [
  "national_local",
  "bske",
  "special",
  "plebiscite",
]);

export const electionStatusEnum = pgEnum("election_status", [
  "planning",
  "active",
  "archived",
]);

export const geoLevelEnum = pgEnum("geo_level", [
  "region",
  "province",
  "city_municipality",
  "barangay",
  "zone_purok",
]);

export const approvalStatusEnum = pgEnum("approval_status", [
  "pending",
  "approved",
  "rejected",
]);

/** Standard statuses returned by The Verifier (spec section 6.6). */
export const verificationStatusEnum = pgEnum("verification_status", [
  "verified",
  "pending",
  "ambiguous",
  "not_found",
  "geographic_discrepancy",
  "outdated_reference",
  "manual_review",
  "not_applicable",
]);

export const principals = pgTable("principals", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  accent: text("accent").notNull().default("indigo"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const elections = pgTable(
  "elections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    electionType: electionTypeEnum("election_type").notNull(),
    contest: text("contest").notNull(),
    electionDate: date("election_date").notNull(),
    referenceDate: date("reference_date"),
    status: electionStatusEnum("status").notNull().default("planning"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("elections_principal_idx").on(t.principalId)],
);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  title: text("title"),
  role: roleEnum("role").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Which principal environments a user may enter. System admins and the DPO see all. */
export const userPrincipalAccess = pgTable(
  "user_principal_access",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.principalId] })],
);

/** Official geographic references (PSGC-style hierarchy). Shared across principals. */
export const geographicUnits = pgTable(
  "geographic_units",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    level: geoLevelEnum("level").notNull(),
    name: text("name").notNull(),
    code: text("code").notNull().unique(),
    parentId: uuid("parent_id"),
  },
  (t) => [index("geo_parent_idx").on(t.parentId)],
);

export const organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").notNull().default("campaign"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("org_principal_idx").on(t.principalId)],
);

/** Supporting documents (appointment letters, consent forms, ...). Files live in object storage. */
export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "cascade" }),
    module: moduleEnum("module").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    fileName: text("file_name").notNull(),
    storagePath: text("storage_path"),
    status: approvalStatusEnum("status").notNull().default("pending"),
    uploadedBy: uuid("uploaded_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("documents_scope_idx").on(t.principalId, t.electionId)],
);

/** Human-in-the-loop approval queue shared by every module. */
export const approvalRequests = pgTable(
  "approval_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "cascade" }),
    module: moduleEnum("module").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    title: text("title").notNull(),
    detail: text("detail"),
    status: approvalStatusEnum("status").notNull().default("pending"),
    requestedBy: uuid("requested_by").references(() => users.id),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("approvals_scope_idx").on(t.principalId, t.electionId, t.status)],
);

/** Data freshness: latest import or reference publication per source (spec section 7). */
export const dataSources = pgTable(
  "data_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id").references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "cascade" }),
    module: moduleEnum("module").notNull(),
    name: text("name").notNull(),
    version: text("version"),
    status: text("status").notNull(),
    lastUpdatedAt: timestamp("last_updated_at", { withTimezone: true }),
  },
  (t) => [index("sources_scope_idx").on(t.principalId, t.electionId)],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id").references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id),
    module: moduleEnum("module").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    summary: text("summary").notNull(),
    details: jsonb("details"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("audit_scope_idx").on(t.principalId, t.electionId),
    index("audit_created_idx").on(t.createdAt),
  ],
);

export type Role = (typeof roleEnum.enumValues)[number];
export type Module = (typeof moduleEnum.enumValues)[number];
export type VerificationStatus = (typeof verificationStatusEnum.enumValues)[number];
export type Principal = typeof principals.$inferSelect;
export type Election = typeof elections.$inferSelect;
export type User = typeof users.$inferSelect;
