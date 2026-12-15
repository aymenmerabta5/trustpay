CREATE TABLE "fraud_case_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"queue_id" uuid NOT NULL,
	"top_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fraud_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_key" text NOT NULL,
	"entity_kind" text NOT NULL,
	"entity_hash" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"priority" integer DEFAULT 0 NOT NULL,
	"expected_loss_minor" bigint DEFAULT 0 NOT NULL,
	"item_count" integer DEFAULT 0 NOT NULL,
	"oldest_flagged_at" timestamp with time zone,
	"sla_due_at" timestamp with time zone,
	"assigned_analyst_id" text,
	"claimed_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"disposition" text,
	"top_reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fraud_cases_status_valid" CHECK ("fraud_cases"."status" in ('open','in_review','escalated','closed')),
	CONSTRAINT "fraud_cases_entity_kind_valid" CHECK ("fraud_cases"."entity_kind" in ('payer','device','merchant','beneficiary')),
	CONSTRAINT "fraud_cases_priority_non_negative" CHECK ("fraud_cases"."priority" >= 0),
	CONSTRAINT "fraud_cases_expected_loss_non_negative" CHECK ("fraud_cases"."expected_loss_minor" >= 0),
	CONSTRAINT "fraud_cases_item_count_non_negative" CHECK ("fraud_cases"."item_count" >= 0),
	CONSTRAINT "fraud_cases_disposition_valid" CHECK ("fraud_cases"."disposition" is null or "fraud_cases"."disposition" in ('confirmed_fraud','legitimate','escalated'))
);
--> statement-breakpoint
CREATE TABLE "fraud_label_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label_id" uuid NOT NULL,
	"queue_id" uuid NOT NULL,
	"reviewer_id" text,
	"round" integer DEFAULT 1 NOT NULL,
	"first_disposition" text NOT NULL,
	"second_disposition" text NOT NULL,
	"agreed" boolean NOT NULL,
	"sampled_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fraud_label_reviews_round_positive" CHECK ("fraud_label_reviews"."round" >= 1),
	CONSTRAINT "fraud_label_reviews_first_disposition_valid" CHECK ("fraud_label_reviews"."first_disposition" in ('confirmed_fraud', 'legitimate', 'escalated')),
	CONSTRAINT "fraud_label_reviews_second_disposition_valid" CHECK ("fraud_label_reviews"."second_disposition" in ('confirmed_fraud', 'legitimate', 'escalated')),
	CONSTRAINT "fraud_label_reviews_agreed_consistent" CHECK ("fraud_label_reviews"."agreed" = ("fraud_label_reviews"."first_disposition" = "fraud_label_reviews"."second_disposition"))
);
--> statement-breakpoint
CREATE TABLE "fraud_label_store" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"queue_id" uuid NOT NULL,
	"assessment_id" uuid,
	"disposition" text NOT NULL,
	"source" text NOT NULL,
	"analyst_id" text,
	"decided_at" timestamp with time zone,
	"maturity_at" timestamp with time zone,
	"eligible_for_training" boolean DEFAULT false NOT NULL,
	"target" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fraud_label_store_target_consistent" CHECK ((
        ("fraud_label_store"."source" = 'simulated' and "fraud_label_store"."target" is null and "fraud_label_store"."eligible_for_training" = false) or
        (
          "fraud_label_store"."source" <> 'simulated' and (
            ("fraud_label_store"."disposition" = 'confirmed_fraud' and "fraud_label_store"."target" = 1) or
            ("fraud_label_store"."disposition" = 'legitimate' and "fraud_label_store"."target" = 0) or
            ("fraud_label_store"."disposition" not in ('confirmed_fraud', 'legitimate') and "fraud_label_store"."target" is null)
          )
        )
      )),
	CONSTRAINT "fraud_label_store_disposition_valid" CHECK ("fraud_label_store"."disposition" in ('confirmed_fraud', 'legitimate', 'escalated', 'pending', 'reopened', 'expired')),
	CONSTRAINT "fraud_label_store_source_valid" CHECK ("fraud_label_store"."source" in ('analyst', 'simulated', 'imported_external')),
	CONSTRAINT "fraud_label_store_maturity_after_decision" CHECK ((
        "fraud_label_store"."maturity_at" is null or
        ("fraud_label_store"."decided_at" is not null and "fraud_label_store"."maturity_at" >= "fraud_label_store"."decided_at")
      )),
	CONSTRAINT "fraud_label_store_eligible_requires_target" CHECK ((
        "fraud_label_store"."eligible_for_training" = false or
        "fraud_label_store"."target" is not null
      ))
);
--> statement-breakpoint
ALTER TABLE "fraud_case_items" ADD CONSTRAINT "fraud_case_items_case_id_fraud_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."fraud_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_case_items" ADD CONSTRAINT "fraud_case_items_queue_id_analyst_queue_id_fk" FOREIGN KEY ("queue_id") REFERENCES "public"."analyst_queue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_cases" ADD CONSTRAINT "fraud_cases_assigned_analyst_id_users_id_fk" FOREIGN KEY ("assigned_analyst_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_label_reviews" ADD CONSTRAINT "fraud_label_reviews_label_id_fraud_label_store_id_fk" FOREIGN KEY ("label_id") REFERENCES "public"."fraud_label_store"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_label_reviews" ADD CONSTRAINT "fraud_label_reviews_queue_id_analyst_queue_id_fk" FOREIGN KEY ("queue_id") REFERENCES "public"."analyst_queue"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_label_reviews" ADD CONSTRAINT "fraud_label_reviews_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_label_store" ADD CONSTRAINT "fraud_label_store_queue_id_analyst_queue_id_fk" FOREIGN KEY ("queue_id") REFERENCES "public"."analyst_queue"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_label_store" ADD CONSTRAINT "fraud_label_store_assessment_id_fraud_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."fraud_assessments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_label_store" ADD CONSTRAINT "fraud_label_store_analyst_id_users_id_fk" FOREIGN KEY ("analyst_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fraud_case_items_queue_uidx" ON "fraud_case_items" USING btree ("queue_id");--> statement-breakpoint
CREATE INDEX "fraud_case_items_case_idx" ON "fraud_case_items" USING btree ("case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fraud_cases_case_key_uidx" ON "fraud_cases" USING btree ("case_key");--> statement-breakpoint
CREATE INDEX "fraud_cases_status_priority_idx" ON "fraud_cases" USING btree ("status","priority");--> statement-breakpoint
CREATE INDEX "fraud_cases_sla_due_idx" ON "fraud_cases" USING btree ("sla_due_at");--> statement-breakpoint
CREATE INDEX "fraud_cases_entity_idx" ON "fraud_cases" USING btree ("entity_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "fraud_label_reviews_label_round_uidx" ON "fraud_label_reviews" USING btree ("label_id","round");--> statement-breakpoint
CREATE INDEX "fraud_label_reviews_reviewer_reviewed_idx" ON "fraud_label_reviews" USING btree ("reviewer_id","reviewed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "fraud_label_store_queue_uidx" ON "fraud_label_store" USING btree ("queue_id");--> statement-breakpoint
CREATE INDEX "fraud_label_store_disposition_decided_idx" ON "fraud_label_store" USING btree ("disposition","decided_at");--> statement-breakpoint
CREATE INDEX "fraud_label_store_eligible_idx" ON "fraud_label_store" USING btree ("eligible_for_training");