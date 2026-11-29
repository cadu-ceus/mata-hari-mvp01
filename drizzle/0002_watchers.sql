CREATE TYPE "public"."appointment_status" AS ENUM('assigned', 'pending_review', 'incomplete', 'confirmed', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."qualification_status" AS ENUM('pending', 'qualified', 'not_qualified');--> statement-breakpoint
CREATE TYPE "public"."training_status" AS ENUM('not_required', 'not_started', 'scheduled', 'completed');--> statement-breakpoint
CREATE TABLE "clustered_precincts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"voting_center_id" uuid NOT NULL,
	"cluster_code" text NOT NULL,
	"polling_place" text,
	"registered_voters" integer DEFAULT 0 NOT NULL,
	"established_precincts" text[] NOT NULL,
	"last_verified_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "document_files" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"base64" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "precinct_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"label" text NOT NULL,
	"source" text NOT NULL,
	"publication_version" text NOT NULL,
	"reference_date" date NOT NULL,
	"file_name" text,
	"status" "approval_status" DEFAULT 'pending' NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"is_simulated" boolean DEFAULT true NOT NULL,
	"voting_center_count" integer DEFAULT 0 NOT NULL,
	"cluster_count" integer DEFAULT 0 NOT NULL,
	"precinct_count" integer DEFAULT 0 NOT NULL,
	"registered_voters" integer DEFAULT 0 NOT NULL,
	"imported_by" uuid,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voting_centers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"address" text,
	"barangay_id" uuid,
	"district" text
);
--> statement-breakpoint
CREATE TABLE "watcher_appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"watcher_id" uuid NOT NULL,
	"cluster_id" uuid,
	"cluster_code" text NOT NULL,
	"capacity" text DEFAULT 'watcher' NOT NULL,
	"status" "appointment_status" DEFAULT 'assigned' NOT NULL,
	"document_id" uuid,
	"document_checklist" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"review_note" text,
	"confirmed_by" uuid,
	"confirmed_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "watcher_rules" (
	"election_id" uuid PRIMARY KEY NOT NULL,
	"principal_id" uuid NOT NULL,
	"watchers_per_polling_place" integer DEFAULT 1 NOT NULL,
	"substitutes_per_polling_place" integer DEFAULT 1 NOT NULL,
	"require_verified_registration" boolean DEFAULT true NOT NULL,
	"require_training" boolean DEFAULT false NOT NULL,
	"requirements" jsonb NOT NULL,
	"legal_reference" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "watchers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"watcher_id" text NOT NULL,
	"full_name" text NOT NULL,
	"name_key" text NOT NULL,
	"mobile" text,
	"email" text,
	"appointing_entity" text NOT NULL,
	"barangay_id" uuid,
	"status" "personnel_status" DEFAULT 'pending_review' NOT NULL,
	"verification_status" "verification_status" DEFAULT 'pending' NOT NULL,
	"verification_date" timestamp with time zone,
	"qualification_status" "qualification_status" DEFAULT 'pending' NOT NULL,
	"qualification" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"qualification_note" text,
	"qualified_by" uuid,
	"qualified_at" timestamp with time zone,
	"training_status" "training_status" DEFAULT 'not_started' NOT NULL,
	"consent_recorded" boolean DEFAULT false NOT NULL,
	"duplicate_of_id" uuid,
	"import_batch_id" uuid,
	"notes" text,
	"created_by" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clustered_precincts" ADD CONSTRAINT "clustered_precincts_version_id_precinct_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."precinct_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clustered_precincts" ADD CONSTRAINT "clustered_precincts_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clustered_precincts" ADD CONSTRAINT "clustered_precincts_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clustered_precincts" ADD CONSTRAINT "clustered_precincts_voting_center_id_voting_centers_id_fk" FOREIGN KEY ("voting_center_id") REFERENCES "public"."voting_centers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_files" ADD CONSTRAINT "document_files_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "precinct_versions" ADD CONSTRAINT "precinct_versions_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "precinct_versions" ADD CONSTRAINT "precinct_versions_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "precinct_versions" ADD CONSTRAINT "precinct_versions_imported_by_users_id_fk" FOREIGN KEY ("imported_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "precinct_versions" ADD CONSTRAINT "precinct_versions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voting_centers" ADD CONSTRAINT "voting_centers_version_id_precinct_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."precinct_versions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voting_centers" ADD CONSTRAINT "voting_centers_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voting_centers" ADD CONSTRAINT "voting_centers_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voting_centers" ADD CONSTRAINT "voting_centers_barangay_id_geographic_units_id_fk" FOREIGN KEY ("barangay_id") REFERENCES "public"."geographic_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_appointments" ADD CONSTRAINT "watcher_appointments_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_appointments" ADD CONSTRAINT "watcher_appointments_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_appointments" ADD CONSTRAINT "watcher_appointments_watcher_id_watchers_id_fk" FOREIGN KEY ("watcher_id") REFERENCES "public"."watchers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_appointments" ADD CONSTRAINT "watcher_appointments_cluster_id_clustered_precincts_id_fk" FOREIGN KEY ("cluster_id") REFERENCES "public"."clustered_precincts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_appointments" ADD CONSTRAINT "watcher_appointments_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_appointments" ADD CONSTRAINT "watcher_appointments_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_appointments" ADD CONSTRAINT "watcher_appointments_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_rules" ADD CONSTRAINT "watcher_rules_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_rules" ADD CONSTRAINT "watcher_rules_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watcher_rules" ADD CONSTRAINT "watcher_rules_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchers" ADD CONSTRAINT "watchers_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchers" ADD CONSTRAINT "watchers_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchers" ADD CONSTRAINT "watchers_barangay_id_geographic_units_id_fk" FOREIGN KEY ("barangay_id") REFERENCES "public"."geographic_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchers" ADD CONSTRAINT "watchers_qualified_by_users_id_fk" FOREIGN KEY ("qualified_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchers" ADD CONSTRAINT "watchers_import_batch_id_import_batches_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."import_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchers" ADD CONSTRAINT "watchers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "watchers" ADD CONSTRAINT "watchers_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clusters_version_idx" ON "clustered_precincts" USING btree ("version_id");--> statement-breakpoint
CREATE INDEX "clusters_code_idx" ON "clustered_precincts" USING btree ("principal_id","election_id","cluster_code");--> statement-breakpoint
CREATE INDEX "precinct_versions_scope_idx" ON "precinct_versions" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "voting_centers_version_idx" ON "voting_centers" USING btree ("version_id");--> statement-breakpoint
CREATE INDEX "appointments_scope_idx" ON "watcher_appointments" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "appointments_watcher_idx" ON "watcher_appointments" USING btree ("watcher_id");--> statement-breakpoint
CREATE INDEX "appointments_cluster_idx" ON "watcher_appointments" USING btree ("cluster_id");--> statement-breakpoint
CREATE INDEX "watchers_scope_idx" ON "watchers" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "watchers_name_idx" ON "watchers" USING btree ("principal_id","name_key");