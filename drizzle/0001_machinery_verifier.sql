CREATE TYPE "public"."personnel_status" AS ENUM('pending_review', 'active', 'inactive', 'rejected');--> statement-breakpoint
CREATE TABLE "hierarchy_levels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"title" text NOT NULL,
	"is_leadership" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"module" "module" NOT NULL,
	"file_name" text NOT NULL,
	"total_rows" integer NOT NULL,
	"imported_rows" integer NOT NULL,
	"skipped_rows" integer DEFAULT 0 NOT NULL,
	"flagged_duplicates" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "personnel" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"machinery_id" text NOT NULL,
	"full_name" text NOT NULL,
	"name_key" text NOT NULL,
	"mobile" text,
	"email" text,
	"organization_id" uuid,
	"level_id" uuid NOT NULL,
	"superior_id" uuid,
	"barangay_id" uuid,
	"zone_purok" text,
	"status" "personnel_status" DEFAULT 'pending_review' NOT NULL,
	"verification_status" "verification_status" DEFAULT 'pending' NOT NULL,
	"verification_date" timestamp with time zone,
	"consent_recorded" boolean DEFAULT false NOT NULL,
	"duplicate_of_id" uuid,
	"import_batch_id" uuid,
	"notes" text,
	"user_id" uuid,
	"created_by" uuid,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification_references" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"version" text NOT NULL,
	"source" text NOT NULL,
	"coverage" text NOT NULL,
	"published_at" date NOT NULL,
	"lawful_basis" text NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"is_simulated" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "verification_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid,
	"module" "module" NOT NULL,
	"purpose" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"subject_label" text NOT NULL,
	"reference_id" uuid,
	"automated_result" "verification_status" NOT NULL,
	"status" "verification_status" NOT NULL,
	"candidate_count" integer DEFAULT 0 NOT NULL,
	"requires_review" boolean DEFAULT false NOT NULL,
	"requested_by" uuid,
	"reviewed_by" uuid,
	"review_note" text,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voter_reference_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference_id" uuid NOT NULL,
	"name_key" text NOT NULL,
	"barangay_id" uuid,
	"city_id" uuid
);
--> statement-breakpoint
ALTER TABLE "hierarchy_levels" ADD CONSTRAINT "hierarchy_levels_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hierarchy_levels" ADD CONSTRAINT "hierarchy_levels_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_level_id_hierarchy_levels_id_fk" FOREIGN KEY ("level_id") REFERENCES "public"."hierarchy_levels"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_barangay_id_geographic_units_id_fk" FOREIGN KEY ("barangay_id") REFERENCES "public"."geographic_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_import_batch_id_import_batches_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."import_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personnel" ADD CONSTRAINT "personnel_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_reference_id_verification_references_id_fk" FOREIGN KEY ("reference_id") REFERENCES "public"."verification_references"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voter_reference_records" ADD CONSTRAINT "voter_reference_records_reference_id_verification_references_id_fk" FOREIGN KEY ("reference_id") REFERENCES "public"."verification_references"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voter_reference_records" ADD CONSTRAINT "voter_reference_records_barangay_id_geographic_units_id_fk" FOREIGN KEY ("barangay_id") REFERENCES "public"."geographic_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voter_reference_records" ADD CONSTRAINT "voter_reference_records_city_id_geographic_units_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."geographic_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "levels_scope_idx" ON "hierarchy_levels" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "imports_scope_idx" ON "import_batches" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "personnel_scope_idx" ON "personnel" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "personnel_superior_idx" ON "personnel" USING btree ("superior_id");--> statement-breakpoint
CREATE INDEX "personnel_name_idx" ON "personnel" USING btree ("principal_id","name_key");--> statement-breakpoint
CREATE INDEX "verif_scope_idx" ON "verification_requests" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "verif_subject_idx" ON "verification_requests" USING btree ("subject_type","subject_id");--> statement-breakpoint
CREATE INDEX "voter_ref_name_idx" ON "voter_reference_records" USING btree ("reference_id","name_key");