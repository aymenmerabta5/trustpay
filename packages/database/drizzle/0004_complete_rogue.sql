ALTER TABLE "fraud_assessments" ADD COLUMN "beneficiary_id" text;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "event_time" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "window_definition" jsonb;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "aggregate_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "aggregate_hash" text;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "feature_vector_hash" text;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "calibrated_score" double precision;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "production_probability" double precision;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "calibrator_version" text;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "challenge_intent" jsonb;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "policy_snapshot" jsonb;--> statement-breakpoint
CREATE INDEX "fraud_assessments_event_time_idx" ON "fraud_assessments" USING btree ("event_time");--> statement-breakpoint
CREATE INDEX "fraud_assessments_beneficiary_idx" ON "fraud_assessments" USING btree ("beneficiary_id","event_time");