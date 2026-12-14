ALTER TABLE "analyst_queue" ADD COLUMN "recommended_action" text;--> statement-breakpoint
ALTER TABLE "analyst_queue" ADD COLUMN "amount_band" text;--> statement-breakpoint
ALTER TABLE "analyst_queue" ADD COLUMN "expected_loss_minor" bigint;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "action" text;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "amount_band" text;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "expected_loss_minor" bigint;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "expected_fraud_loss_minor" bigint;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "cost_breakdown" jsonb;