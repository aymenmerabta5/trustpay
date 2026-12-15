CREATE TABLE "fraud_decision_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"subject_id" text,
	"actor_user_id" text,
	"decision" text NOT NULL,
	"action" text,
	"champion_model_version" text NOT NULL,
	"challenger_model_version" text,
	"threshold_version" text NOT NULL,
	"rule_set_version" text NOT NULL,
	"feature_vector_hash" text NOT NULL,
	"aggregate_hash" text,
	"score" double precision NOT NULL,
	"expected_loss_minor" bigint,
	"expected_fraud_loss_minor" bigint,
	"decision_at" timestamp with time zone NOT NULL,
	"input_hash" text NOT NULL,
	"prev_hash" text,
	"entry_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fraud_drift_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"snapshot_id" uuid NOT NULL,
	"metric" text NOT NULL,
	"level" text NOT NULL,
	"value" double precision NOT NULL,
	"threshold" double precision NOT NULL,
	"message" text NOT NULL,
	"dispatched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"acknowledged_by" text
);
--> statement-breakpoint
CREATE TABLE "fraud_drift_snapshots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"window_minutes" integer DEFAULT 1440 NOT NULL,
	"model_version" text,
	"assessment_count" integer DEFAULT 0 NOT NULL,
	"feature_reports" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"score_psi" double precision NOT NULL,
	"score_ks" double precision DEFAULT 0 NOT NULL,
	"calibration_ece" double precision NOT NULL,
	"calibration_brier" double precision DEFAULT 0 NOT NULL,
	"review_rate" double precision NOT NULL,
	"review_rate_baseline" double precision DEFAULT 0 NOT NULL,
	"review_rate_drift" double precision DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fraud_model_registry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"model_name" text NOT NULL,
	"model_version" text NOT NULL,
	"artifact_hash" text NOT NULL,
	"thresholds" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"trained_at" timestamp with time zone,
	"activated_at" timestamp with time zone,
	"retired_at" timestamp with time zone,
	"status" text DEFAULT 'candidate' NOT NULL,
	"promoted_from" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fraud_shadow_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid,
	"champion_model_version" text NOT NULL,
	"challenger_model_version" text NOT NULL,
	"champion_thresholds" jsonb NOT NULL,
	"challenger_thresholds" jsonb NOT NULL,
	"champion_decision" text NOT NULL,
	"challenger_decision" text NOT NULL,
	"champion_score" double precision NOT NULL,
	"challenger_score" double precision NOT NULL,
	"features_hash" text NOT NULL,
	"sample_draw" double precision DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_failsafe_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" text,
	"action" text NOT NULL,
	"currency" varchar(3),
	"amount_minor" bigint DEFAULT 0 NOT NULL,
	"mode" text NOT NULL,
	"reason" text NOT NULL,
	"decision" text NOT NULL,
	"breaker_state" text,
	"latency_ms" integer DEFAULT 0 NOT NULL,
	"p99_ms" double precision,
	"timed_out" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "risk_rule_set_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" text NOT NULL,
	"content_hash" text NOT NULL,
	"rule_count" integer DEFAULT 0 NOT NULL,
	"enabled_count" integer DEFAULT 0 NOT NULL,
	"enforced_count" integer DEFAULT 0 NOT NULL,
	"rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "risk_threshold_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version" text NOT NULL,
	"model_name" text NOT NULL,
	"model_version" text NOT NULL,
	"review" double precision NOT NULL,
	"block" double precision NOT NULL,
	"policy" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"activated_at" timestamp with time zone,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "threshold_version" text;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "rule_set_version" text;--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "decision_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "owner" text DEFAULT 'risk@trustpay.dz' NOT NULL;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "status" text DEFAULT 'enforced' NOT NULL;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "shadow_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "test_ref" text;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "backtest" jsonb;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "killed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "killed_by" text;--> statement-breakpoint
ALTER TABLE "risk_rules" ADD COLUMN "kill_reason" text;--> statement-breakpoint
ALTER TABLE "fraud_drift_alerts" ADD CONSTRAINT "fraud_drift_alerts_snapshot_id_fraud_drift_snapshots_id_fk" FOREIGN KEY ("snapshot_id") REFERENCES "public"."fraud_drift_snapshots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_drift_alerts" ADD CONSTRAINT "fraud_drift_alerts_acknowledged_by_users_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_rule_set_versions" ADD CONSTRAINT "risk_rule_set_versions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_threshold_versions" ADD CONSTRAINT "risk_threshold_versions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fraud_decision_audit_assessment_idx" ON "fraud_decision_audit" USING btree ("assessment_id");--> statement-breakpoint
CREATE INDEX "fraud_decision_audit_created_idx" ON "fraud_decision_audit" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "fraud_drift_alerts_snapshot_idx" ON "fraud_drift_alerts" USING btree ("snapshot_id");--> statement-breakpoint
CREATE INDEX "fraud_drift_alerts_open_idx" ON "fraud_drift_alerts" USING btree ("acknowledged_at","dispatched_at");--> statement-breakpoint
CREATE INDEX "fraud_drift_snapshots_captured_idx" ON "fraud_drift_snapshots" USING btree ("captured_at");--> statement-breakpoint
CREATE INDEX "fraud_drift_snapshots_status_idx" ON "fraud_drift_snapshots" USING btree ("status","captured_at");--> statement-breakpoint
CREATE UNIQUE INDEX "fraud_model_registry_artifact_hash_uidx" ON "fraud_model_registry" USING btree ("artifact_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "fraud_model_registry_model_version_uidx" ON "fraud_model_registry" USING btree ("model_name","model_version");--> statement-breakpoint
CREATE INDEX "fraud_model_registry_status_idx" ON "fraud_model_registry" USING btree ("status");--> statement-breakpoint
CREATE INDEX "fraud_shadow_decisions_challenger_created_idx" ON "fraud_shadow_decisions" USING btree ("challenger_model_version","created_at");--> statement-breakpoint
CREATE INDEX "fraud_shadow_decisions_champion_created_idx" ON "fraud_shadow_decisions" USING btree ("champion_model_version","created_at");--> statement-breakpoint
CREATE INDEX "fraud_shadow_decisions_assessment_idx" ON "fraud_shadow_decisions" USING btree ("assessment_id");--> statement-breakpoint
CREATE INDEX "risk_failsafe_events_created_idx" ON "risk_failsafe_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "risk_failsafe_events_mode_created_idx" ON "risk_failsafe_events" USING btree ("mode","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "risk_rule_set_versions_version_uidx" ON "risk_rule_set_versions" USING btree ("version");--> statement-breakpoint
CREATE INDEX "risk_rule_set_versions_status_idx" ON "risk_rule_set_versions" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "risk_threshold_versions_version_uidx" ON "risk_threshold_versions" USING btree ("version");--> statement-breakpoint
CREATE INDEX "risk_threshold_versions_status_idx" ON "risk_threshold_versions" USING btree ("status");--> statement-breakpoint
ALTER TABLE "risk_rules" ADD CONSTRAINT "risk_rules_killed_by_users_id_fk" FOREIGN KEY ("killed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fraud_assessments_decision_at_idx" ON "fraud_assessments" USING btree ("decision_at");--> statement-breakpoint
CREATE INDEX "risk_rules_status_idx" ON "risk_rules" USING btree ("status","enabled");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "trustpay_reject_append_only_mutation"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'append-only table %: % is not allowed', TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "analyst_decisions_no_update" BEFORE UPDATE ON "analyst_decisions" FOR EACH ROW EXECUTE FUNCTION "trustpay_reject_append_only_mutation"();--> statement-breakpoint
CREATE TRIGGER "fraud_decision_audit_append_only" BEFORE UPDATE OR DELETE ON "fraud_decision_audit" FOR EACH ROW EXECUTE FUNCTION "trustpay_reject_append_only_mutation"();--> statement-breakpoint
REVOKE UPDATE, DELETE ON "analyst_decisions" FROM PUBLIC;--> statement-breakpoint
REVOKE UPDATE, DELETE ON "fraud_decision_audit" FROM PUBLIC;
