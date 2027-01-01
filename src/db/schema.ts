import {
  boolean,
  integer,
  date,
  index,
  jsonb,
  real,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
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
  /** Google's permanent id for this person. Empty for the demo accounts. */
  googleSub: text("google_sub").unique(),
  /** Login code (TOTP) secret, encrypted with a key derived from SESSION_SECRET. */
  totpSecret: text("totp_secret"),
  /** Last 30-second step accepted, so one code cannot be used twice. */
  totpLastStep: integer("totp_last_step").notNull().default(0),
  totpFailures: integer("totp_failures").notNull().default(0),
  totpLockedUntil: timestamp("totp_locked_until", { withTimezone: true }),
  lastSignInAt: timestamp("last_sign_in_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}).enableRLS(); // No policies: only the app's own database role can read it, never Supabase's public API.

/**
 * People who signed up with Google and wait for an administrator. This is the
 * human approval step for accounts. It is separate from approval_requests
 * because a request belongs to no principal until an administrator picks one.
 */
export const accessRequests = pgTable(
  "access_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    googleSub: text("google_sub").notNull(),
    email: text("email").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    team: text("team").notNull(),
    referredBy: text("referred_by").notNull(),
    consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
    status: approvalStatusEnum("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => users.id),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("access_requests_google_idx").on(t.googleSub), index("access_requests_status_idx").on(t.status)],
).enableRLS();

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

/* ------------------------------------------------------------------------ */
/* Module 01: The Machinery                                                 */
/* ------------------------------------------------------------------------ */

export const personnelStatusEnum = pgEnum("personnel_status", ["pending_review", "active", "inactive", "rejected"]);

/** Configurable organisational levels per election project (titles can be renamed, added or removed). */
export const hierarchyLevels = pgTable(
  "hierarchy_levels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    title: text("title").notNull(),
    isLeadership: boolean("is_leadership").notNull().default(true),
  },
  (t) => [index("levels_scope_idx").on(t.principalId, t.electionId)],
);

export const importBatches = pgTable(
  "import_batches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    module: moduleEnum("module").notNull(),
    fileName: text("file_name").notNull(),
    totalRows: integer("total_rows").notNull(),
    importedRows: integer("imported_rows").notNull(),
    skippedRows: integer("skipped_rows").notNull().default(0),
    flaggedDuplicates: integer("flagged_duplicates").notNull().default(0),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("imports_scope_idx").on(t.principalId, t.electionId)],
);

export const personnel = pgTable(
  "personnel",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    machineryId: text("machinery_id").notNull(),
    fullName: text("full_name").notNull(),
    nameKey: text("name_key").notNull(),
    mobile: text("mobile"),
    email: text("email"),
    organizationId: uuid("organization_id").references(() => organizations.id),
    levelId: uuid("level_id")
      .notNull()
      .references(() => hierarchyLevels.id),
    superiorId: uuid("superior_id"),
    barangayId: uuid("barangay_id").references(() => geographicUnits.id),
    zonePurok: text("zone_purok"),
    status: personnelStatusEnum("status").notNull().default("pending_review"),
    verificationStatus: verificationStatusEnum("verification_status").notNull().default("pending"),
    verificationDate: timestamp("verification_date", { withTimezone: true }),
    consentRecorded: boolean("consent_recorded").notNull().default(false),
    duplicateOfId: uuid("duplicate_of_id"),
    importBatchId: uuid("import_batch_id").references(() => importBatches.id),
    notes: text("notes"),
    /** Set when this person also has a system login (e.g. a Machinery Leader). */
    userId: uuid("user_id").references(() => users.id),
    createdBy: uuid("created_by").references(() => users.id),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("personnel_scope_idx").on(t.principalId, t.electionId),
    index("personnel_superior_idx").on(t.superiorId),
    index("personnel_name_idx").on(t.principalId, t.nameKey),
  ],
);

/* ------------------------------------------------------------------------ */
/* Module 04: The Verifier (simulated reference until lawful access exists) */
/* ------------------------------------------------------------------------ */

export const verificationReferences = pgTable("verification_references", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  version: text("version").notNull(),
  source: text("source").notNull(),
  coverage: text("coverage").notNull(),
  publishedAt: date("published_at").notNull(),
  lawfulBasis: text("lawful_basis").notNull(),
  isCurrent: boolean("is_current").notNull().default(false),
  isSimulated: boolean("is_simulated").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Restricted table: only the Verifier service reads it. Never exposed to modules or exports. */
export const voterReferenceRecords = pgTable(
  "voter_reference_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    referenceId: uuid("reference_id")
      .notNull()
      .references(() => verificationReferences.id, { onDelete: "cascade" }),
    nameKey: text("name_key").notNull(),
    barangayId: uuid("barangay_id").references(() => geographicUnits.id),
    cityId: uuid("city_id").references(() => geographicUnits.id),
  },
  (t) => [index("voter_ref_name_idx").on(t.referenceId, t.nameKey)],
);

export const verificationRequests = pgTable(
  "verification_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id").references(() => elections.id, { onDelete: "cascade" }),
    module: moduleEnum("module").notNull(),
    purpose: text("purpose").notNull(),
    subjectType: text("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    subjectLabel: text("subject_label").notNull(),
    referenceId: uuid("reference_id").references(() => verificationReferences.id),
    automatedResult: verificationStatusEnum("automated_result").notNull(),
    status: verificationStatusEnum("status").notNull(),
    candidateCount: integer("candidate_count").notNull().default(0),
    requiresReview: boolean("requires_review").notNull().default(false),
    requestedBy: uuid("requested_by").references(() => users.id),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewNote: text("review_note"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("verif_scope_idx").on(t.principalId, t.electionId),
    index("verif_subject_idx").on(t.subjectType, t.subjectId),
  ],
);

/* ------------------------------------------------------------------------ */
/* Module 02: The Watchers                                                  */
/* ------------------------------------------------------------------------ */

export const appointmentStatusEnum = pgEnum("appointment_status", [
  "assigned", // linked to a polling place, no signed document yet
  "pending_review", // signed document uploaded, waiting for human confirmation
  "incomplete", // document rejected or missing items
  "confirmed", // human-authorised appointment
  "revoked",
]);
export const qualificationStatusEnum = pgEnum("qualification_status", ["pending", "qualified", "not_qualified"]);
export const trainingStatusEnum = pgEnum("training_status", ["not_required", "not_started", "scheduled", "completed"]);

/**
 * A version of the COMELEC Project of Precincts for one election project.
 * Every import is a full snapshot; only one approved version is current.
 */
export const precinctVersions = pgTable(
  "precinct_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    source: text("source").notNull(),
    publicationVersion: text("publication_version").notNull(),
    referenceDate: date("reference_date").notNull(),
    fileName: text("file_name"),
    status: approvalStatusEnum("status").notNull().default("pending"),
    isCurrent: boolean("is_current").notNull().default(false),
    isSimulated: boolean("is_simulated").notNull().default(true),
    votingCenterCount: integer("voting_center_count").notNull().default(0),
    clusterCount: integer("cluster_count").notNull().default(0),
    precinctCount: integer("precinct_count").notNull().default(0),
    registeredVoters: integer("registered_voters").notNull().default(0),
    importedBy: uuid("imported_by").references(() => users.id),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("precinct_versions_scope_idx").on(t.principalId, t.electionId)],
);

export const votingCenters = pgTable(
  "voting_centers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    versionId: uuid("version_id")
      .notNull()
      .references(() => precinctVersions.id, { onDelete: "cascade" }),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    address: text("address"),
    barangayId: uuid("barangay_id").references(() => geographicUnits.id),
    district: text("district"),
  },
  (t) => [index("voting_centers_version_idx").on(t.versionId)],
);

/** Clustered precinct = one polling place, with its constituent established precincts. */
export const clusteredPrecincts = pgTable(
  "clustered_precincts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    versionId: uuid("version_id")
      .notNull()
      .references(() => precinctVersions.id, { onDelete: "cascade" }),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    votingCenterId: uuid("voting_center_id")
      .notNull()
      .references(() => votingCenters.id, { onDelete: "cascade" }),
    clusterCode: text("cluster_code").notNull(),
    pollingPlace: text("polling_place"),
    registeredVoters: integer("registered_voters").notNull().default(0),
    establishedPrecincts: text("established_precincts").array().notNull(),
    lastVerifiedAt: timestamp("last_verified_at", { withTimezone: true }),
  },
  (t) => [index("clusters_version_idx").on(t.versionId), index("clusters_code_idx").on(t.principalId, t.electionId, t.clusterCode)],
);

/** Election-specific representation limits and qualification checklist (to be confirmed by counsel). */
export const watcherRules = pgTable("watcher_rules", {
  electionId: uuid("election_id")
    .primaryKey()
    .references(() => elections.id, { onDelete: "cascade" }),
  principalId: uuid("principal_id")
    .notNull()
    .references(() => principals.id, { onDelete: "cascade" }),
  watchersPerPollingPlace: integer("watchers_per_polling_place").notNull().default(1),
  substitutesPerPollingPlace: integer("substitutes_per_polling_place").notNull().default(1),
  requireVerifiedRegistration: boolean("require_verified_registration").notNull().default(true),
  requireTraining: boolean("require_training").notNull().default(false),
  requirements: jsonb("requirements").$type<{ key: string; label: string; required: boolean }[]>().notNull(),
  legalReference: text("legal_reference"),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const watchers = pgTable(
  "watchers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    watcherId: text("watcher_id").notNull(),
    fullName: text("full_name").notNull(),
    nameKey: text("name_key").notNull(),
    mobile: text("mobile"),
    email: text("email"),
    appointingEntity: text("appointing_entity").notNull(),
    barangayId: uuid("barangay_id").references(() => geographicUnits.id),
    status: personnelStatusEnum("status").notNull().default("pending_review"),
    verificationStatus: verificationStatusEnum("verification_status").notNull().default("pending"),
    verificationDate: timestamp("verification_date", { withTimezone: true }),
    qualificationStatus: qualificationStatusEnum("qualification_status").notNull().default("pending"),
    qualification: jsonb("qualification").$type<Record<string, boolean>>().notNull().default({}),
    qualificationNote: text("qualification_note"),
    qualifiedBy: uuid("qualified_by").references(() => users.id),
    qualifiedAt: timestamp("qualified_at", { withTimezone: true }),
    trainingStatus: trainingStatusEnum("training_status").notNull().default("not_started"),
    consentRecorded: boolean("consent_recorded").notNull().default(false),
    duplicateOfId: uuid("duplicate_of_id"),
    importBatchId: uuid("import_batch_id").references(() => importBatches.id),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("watchers_scope_idx").on(t.principalId, t.electionId), index("watchers_name_idx").on(t.principalId, t.nameKey)],
);

export const watcherAppointments = pgTable(
  "watcher_appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    watcherId: uuid("watcher_id")
      .notNull()
      .references(() => watchers.id, { onDelete: "cascade" }),
    clusterId: uuid("cluster_id").references(() => clusteredPrecincts.id, { onDelete: "set null" }),
    /** Kept so an appointment can be re-linked when a new precinct version is approved. */
    clusterCode: text("cluster_code").notNull(),
    capacity: text("capacity").$type<"watcher" | "substitute">().notNull().default("watcher"),
    status: appointmentStatusEnum("status").notNull().default("assigned"),
    documentId: uuid("document_id").references(() => documents.id),
    documentChecklist: jsonb("document_checklist").$type<Record<string, boolean>>().notNull().default({}),
    reviewNote: text("review_note"),
    confirmedBy: uuid("confirmed_by").references(() => users.id),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("appointments_scope_idx").on(t.principalId, t.electionId),
    index("appointments_watcher_idx").on(t.watcherId),
    index("appointments_cluster_idx").on(t.clusterId),
  ],
);

/** File contents for uploaded documents (prototype: kept in the database, capped in size). */
export const documentFiles = pgTable("document_files", {
  documentId: uuid("document_id")
    .primaryKey()
    .references(() => documents.id, { onDelete: "cascade" }),
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  base64: text("base64").notNull(),
});

/* ------------------------------------------------------------------------ */
/* Module 03: The Poll                                                      */
/* ------------------------------------------------------------------------ */

export const waveStatusEnum = pgEnum("wave_status", ["planning", "fieldwork", "closed", "validated"]);
export const qcStatusEnum = pgEnum("qc_status", ["accepted", "flagged", "excluded"]);

export type SurveyOption = { code: string; label: string };
export type WeightingTarget = { question: string; targets: Record<string, number> };

/** A research project. Questionnaires are built and fielded in SurveyMonkey; Mata Hari keeps the master record. */
export const surveys = pgTable(
  "surveys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    surveymonkeyId: text("surveymonkey_id"),
    title: text("title").notNull(),
    methodology: text("methodology").notNull(),
    population: text("population").notNull(),
    mode: text("mode").notNull(),
    requireEligibility: boolean("require_eligibility").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("surveys_scope_idx").on(t.principalId, t.electionId)],
);

export const surveyQuestions = pgTable(
  "survey_questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    surveyId: uuid("survey_id")
      .notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    text: text("text").notNull(),
    options: jsonb("options").$type<SurveyOption[]>().notNull(),
    isDemographic: boolean("is_demographic").notNull().default(false),
    /** Asked only when another answer is in this list; otherwise the answer must be blank or "NA". */
    condition: jsonb("condition").$type<{ question: string; in: string[] } | null>(),
    required: boolean("required").notNull().default(true),
    version: integer("version").notNull().default(1),
    sequence: integer("sequence").notNull(),
  },
  (t) => [index("questions_survey_idx").on(t.surveyId)],
);

export const surveyWaves = pgTable(
  "survey_waves",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    surveyId: uuid("survey_id")
      .notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    sequence: integer("sequence").notNull(),
    status: waveStatusEnum("status").notNull().default("planning"),
    targetSample: integer("target_sample").notNull(),
    fieldStart: date("field_start").notNull(),
    fieldEnd: date("field_end").notNull(),
    questionnaireVersion: integer("questionnaire_version").notNull().default(1),
    samplingNote: text("sampling_note"),
    weighting: jsonb("weighting").$type<WeightingTarget[]>().notNull().default([]),
    minDurationSeconds: integer("min_duration_seconds").notNull().default(240),
    validatedBy: uuid("validated_by").references(() => users.id),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("waves_survey_idx").on(t.surveyId)],
);

/** Survey personnel by non-sensitive reference code. */
export const enumerators = pgTable(
  "enumerators",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    area: text("area"),
    isActive: boolean("is_active").notNull().default(true),
    userId: uuid("user_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("enumerators_scope_idx").on(t.principalId, t.electionId)],
);

/**
 * Pseudonymised responses. No names, contacts or IP addresses: the respondent
 * is only a SurveyMonkey response ID, and eligibility is a status established
 * separately (see poll_eligibility_checks). No key links to Machinery or Watchers.
 */
export const surveyResponses = pgTable(
  "survey_responses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    waveId: uuid("wave_id")
      .notNull()
      .references(() => surveyWaves.id, { onDelete: "cascade" }),
    surveyId: uuid("survey_id")
      .notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    responseRef: text("response_ref").notNull(),
    enumeratorId: uuid("enumerator_id").references(() => enumerators.id),
    barangayId: uuid("barangay_id").references(() => geographicUnits.id),
    collectedAt: timestamp("collected_at", { withTimezone: true }).notNull(),
    durationSeconds: integer("duration_seconds"),
    complete: boolean("complete").notNull().default(true),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    eligibility: verificationStatusEnum("eligibility").notNull().default("not_applicable"),
    qcStatus: qcStatusEnum("qc_status").notNull().default("accepted"),
    qcFlags: text("qc_flags").array().notNull().default([]),
    exclusionReason: text("exclusion_reason"),
    weight: real("weight").notNull().default(1),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    importBatchId: uuid("import_batch_id").references(() => importBatches.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("responses_wave_idx").on(t.waveId), index("responses_scope_idx").on(t.principalId, t.electionId)],
);

/**
 * Eligibility established separately from answers: the Verifier result is kept
 * against a one-time code the respondent's interview carries. The name used for
 * the check is never stored.
 */
export const pollEligibilityChecks = pgTable(
  "poll_eligibility_checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    principalId: uuid("principal_id")
      .notNull()
      .references(() => principals.id, { onDelete: "cascade" }),
    electionId: uuid("election_id")
      .notNull()
      .references(() => elections.id, { onDelete: "cascade" }),
    surveyId: uuid("survey_id")
      .notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    status: verificationStatusEnum("status").notNull(),
    enumeratorId: uuid("enumerator_id").references(() => enumerators.id),
    checkedBy: uuid("checked_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("eligibility_code_idx").on(t.surveyId, t.code)],
);

export type Role = (typeof roleEnum.enumValues)[number];
export type Module = (typeof moduleEnum.enumValues)[number];
export type VerificationStatus = (typeof verificationStatusEnum.enumValues)[number];
export type Principal = typeof principals.$inferSelect;
export type Election = typeof elections.$inferSelect;
export type User = typeof users.$inferSelect;
export type AccessRequest = typeof accessRequests.$inferSelect;
export type Personnel = typeof personnel.$inferSelect;
export type HierarchyLevel = typeof hierarchyLevels.$inferSelect;
export type PersonnelStatus = (typeof personnelStatusEnum.enumValues)[number];
export type Watcher = typeof watchers.$inferSelect;
export type WatcherAppointment = typeof watcherAppointments.$inferSelect;
export type AppointmentStatus = (typeof appointmentStatusEnum.enumValues)[number];
export type QualificationStatus = (typeof qualificationStatusEnum.enumValues)[number];
export type TrainingStatus = (typeof trainingStatusEnum.enumValues)[number];
export type WatcherRules = typeof watcherRules.$inferSelect;
export type Survey = typeof surveys.$inferSelect;
export type SurveyWave = typeof surveyWaves.$inferSelect;
export type SurveyQuestion = typeof surveyQuestions.$inferSelect;
export type SurveyResponse = typeof surveyResponses.$inferSelect;
export type QcStatus = (typeof qcStatusEnum.enumValues)[number];
export type WaveStatus = (typeof waveStatusEnum.enumValues)[number];
