CREATE TYPE "public"."qc_status" AS ENUM('accepted', 'flagged', 'excluded');--> statement-breakpoint
CREATE TYPE "public"."wave_status" AS ENUM('planning', 'fieldwork', 'closed', 'validated');--> statement-breakpoint
CREATE TABLE "enumerators" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"code" text NOT NULL,
	"area" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "poll_eligibility_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"code" text NOT NULL,
	"status" "verification_status" NOT NULL,
	"enumerator_id" uuid,
	"checked_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "survey_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"survey_id" uuid NOT NULL,
	"principal_id" uuid NOT NULL,
	"code" text NOT NULL,
	"text" text NOT NULL,
	"options" jsonb NOT NULL,
	"is_demographic" boolean DEFAULT false NOT NULL,
	"condition" jsonb,
	"required" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"sequence" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "survey_responses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"wave_id" uuid NOT NULL,
	"survey_id" uuid NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"response_ref" text NOT NULL,
	"enumerator_id" uuid,
	"barangay_id" uuid,
	"collected_at" timestamp with time zone NOT NULL,
	"duration_seconds" integer,
	"complete" boolean DEFAULT true NOT NULL,
	"answers" jsonb NOT NULL,
	"eligibility" "verification_status" DEFAULT 'not_applicable' NOT NULL,
	"qc_status" "qc_status" DEFAULT 'accepted' NOT NULL,
	"qc_flags" text[] DEFAULT '{}' NOT NULL,
	"exclusion_reason" text,
	"weight" real DEFAULT 1 NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"import_batch_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "survey_waves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"survey_id" uuid NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"name" text NOT NULL,
	"sequence" integer NOT NULL,
	"status" "wave_status" DEFAULT 'planning' NOT NULL,
	"target_sample" integer NOT NULL,
	"field_start" date NOT NULL,
	"field_end" date NOT NULL,
	"questionnaire_version" integer DEFAULT 1 NOT NULL,
	"sampling_note" text,
	"weighting" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"min_duration_seconds" integer DEFAULT 240 NOT NULL,
	"validated_by" uuid,
	"validated_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "surveys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"principal_id" uuid NOT NULL,
	"election_id" uuid NOT NULL,
	"code" text NOT NULL,
	"surveymonkey_id" text,
	"title" text NOT NULL,
	"methodology" text NOT NULL,
	"population" text NOT NULL,
	"mode" text NOT NULL,
	"require_eligibility" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "enumerators" ADD CONSTRAINT "enumerators_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enumerators" ADD CONSTRAINT "enumerators_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enumerators" ADD CONSTRAINT "enumerators_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_eligibility_checks" ADD CONSTRAINT "poll_eligibility_checks_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_eligibility_checks" ADD CONSTRAINT "poll_eligibility_checks_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_eligibility_checks" ADD CONSTRAINT "poll_eligibility_checks_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_eligibility_checks" ADD CONSTRAINT "poll_eligibility_checks_enumerator_id_enumerators_id_fk" FOREIGN KEY ("enumerator_id") REFERENCES "public"."enumerators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "poll_eligibility_checks" ADD CONSTRAINT "poll_eligibility_checks_checked_by_users_id_fk" FOREIGN KEY ("checked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_wave_id_survey_waves_id_fk" FOREIGN KEY ("wave_id") REFERENCES "public"."survey_waves"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_enumerator_id_enumerators_id_fk" FOREIGN KEY ("enumerator_id") REFERENCES "public"."enumerators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_barangay_id_geographic_units_id_fk" FOREIGN KEY ("barangay_id") REFERENCES "public"."geographic_units"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_responses" ADD CONSTRAINT "survey_responses_import_batch_id_import_batches_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."import_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_waves" ADD CONSTRAINT "survey_waves_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_waves" ADD CONSTRAINT "survey_waves_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_waves" ADD CONSTRAINT "survey_waves_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_waves" ADD CONSTRAINT "survey_waves_validated_by_users_id_fk" FOREIGN KEY ("validated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_principal_id_principals_id_fk" FOREIGN KEY ("principal_id") REFERENCES "public"."principals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_election_id_elections_id_fk" FOREIGN KEY ("election_id") REFERENCES "public"."elections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "enumerators_scope_idx" ON "enumerators" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "eligibility_code_idx" ON "poll_eligibility_checks" USING btree ("survey_id","code");--> statement-breakpoint
CREATE INDEX "questions_survey_idx" ON "survey_questions" USING btree ("survey_id");--> statement-breakpoint
CREATE INDEX "responses_wave_idx" ON "survey_responses" USING btree ("wave_id");--> statement-breakpoint
CREATE INDEX "responses_scope_idx" ON "survey_responses" USING btree ("principal_id","election_id");--> statement-breakpoint
CREATE INDEX "waves_survey_idx" ON "survey_waves" USING btree ("survey_id");--> statement-breakpoint
CREATE INDEX "surveys_scope_idx" ON "surveys" USING btree ("principal_id","election_id");