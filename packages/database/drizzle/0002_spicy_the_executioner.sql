CREATE TABLE "analyst_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"queue_id" uuid NOT NULL,
	"txn_id" text NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"from_status" text,
	"to_status" text,
	"disposition_before" text,
	"disposition_after" text,
	"reason_codes" jsonb,
	"score_snapshot" double precision,
	"notes" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"request_id" text,
	"prev_hash" text,
	"entry_hash" text
);
--> statement-breakpoint
CREATE TABLE "analyst_queue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid,
	"txn_id" text NOT NULL,
	"environment" text DEFAULT 'sandbox' NOT NULL,
	"flagged_at" timestamp with time zone DEFAULT now() NOT NULL,
	"flagged_by" text DEFAULT 'model' NOT NULL,
	"model_name" text,
	"model_version" text,
	"score" double precision,
	"decision" text NOT NULL,
	"threshold_review" double precision,
	"threshold_block" double precision,
	"reason_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"priority" integer DEFAULT 3 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"assigned_analyst_id" text,
	"assigned_at" timestamp with time zone,
	"sla_due_at" timestamp with time zone,
	"disposition" text,
	"disposition_source" text,
	"analyst_id" text,
	"disposition_reason_codes" jsonb,
	"decided_at" timestamp with time zone,
	"final_label" integer,
	"notes" text,
	"evidence_refs" jsonb,
	"superseded_by_queue_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analyst_queue_final_label_consistent" CHECK ((
        ("analyst_queue"."disposition" = 'confirmed_fraud' and "analyst_queue"."final_label" = 1) or
        ("analyst_queue"."disposition" = 'legitimate' and "analyst_queue"."final_label" = 0) or
        ("analyst_queue"."disposition" = 'escalated' and "analyst_queue"."final_label" is null) or
        ("analyst_queue"."disposition" is null and "analyst_queue"."final_label" is null)
      )),
	CONSTRAINT "analyst_queue_source_consistent" CHECK ((
        ("analyst_queue"."disposition_source" = 'analyst' and "analyst_queue"."analyst_id" is not null and "analyst_queue"."decided_at" is not null) or
        ("analyst_queue"."disposition_source" = 'simulated' and "analyst_queue"."analyst_id" is null) or
        ("analyst_queue"."disposition_source" = 'imported_external') or
        ("analyst_queue"."disposition_source" is null and "analyst_queue"."disposition" is null)
      ))
);
--> statement-breakpoint
CREATE TABLE "fraud_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"environment" text DEFAULT 'sandbox' NOT NULL,
	"subject_type" text DEFAULT 'qr_payment' NOT NULL,
	"subject_id" text,
	"actor_user_id" text,
	"merchant_id" text,
	"device_id" text,
	"ip_address" text,
	"amount_minor" bigint NOT NULL,
	"currency" varchar(3) NOT NULL,
	"decision" text NOT NULL,
	"model_decision" text NOT NULL,
	"rule_decision" text NOT NULL,
	"score" double precision NOT NULL,
	"review_threshold" double precision NOT NULL,
	"block_threshold" double precision NOT NULL,
	"reason_codes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"explanations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model_name" text NOT NULL,
	"model_version" text NOT NULL,
	"features" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analyst_decisions" ADD CONSTRAINT "analyst_decisions_queue_id_analyst_queue_id_fk" FOREIGN KEY ("queue_id") REFERENCES "public"."analyst_queue"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analyst_queue" ADD CONSTRAINT "analyst_queue_assessment_id_fraud_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."fraud_assessments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analyst_queue" ADD CONSTRAINT "analyst_queue_assigned_analyst_id_users_id_fk" FOREIGN KEY ("assigned_analyst_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analyst_queue" ADD CONSTRAINT "analyst_queue_analyst_id_users_id_fk" FOREIGN KEY ("analyst_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analyst_queue" ADD CONSTRAINT "analyst_queue_superseded_by_queue_id_analyst_queue_id_fk" FOREIGN KEY ("superseded_by_queue_id") REFERENCES "public"."analyst_queue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD CONSTRAINT "fraud_assessments_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "analyst_decisions_queue_idx" ON "analyst_decisions" USING btree ("queue_id","occurred_at");--> statement-breakpoint
CREATE INDEX "analyst_decisions_txn_idx" ON "analyst_decisions" USING btree ("txn_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "analyst_queue_open_txn_uidx" ON "analyst_queue" USING btree ("txn_id") WHERE "analyst_queue"."status" in ('pending','in_review','escalated');--> statement-breakpoint
CREATE INDEX "analyst_queue_status_flagged_idx" ON "analyst_queue" USING btree ("status","flagged_at");--> statement-breakpoint
CREATE INDEX "analyst_queue_disposition_idx" ON "analyst_queue" USING btree ("disposition","decided_at");--> statement-breakpoint
CREATE INDEX "fraud_assessments_created_idx" ON "fraud_assessments" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "fraud_assessments_decision_created_idx" ON "fraud_assessments" USING btree ("decision","created_at");--> statement-breakpoint
CREATE INDEX "fraud_assessments_actor_idx" ON "fraud_assessments" USING btree ("actor_user_id","created_at");