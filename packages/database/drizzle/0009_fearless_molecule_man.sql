CREATE TABLE "risk_agent_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid,
	"step_id" uuid,
	"action_type" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"payload_hash" text NOT NULL,
	"risk_level" text NOT NULL,
	"reversibility" text NOT NULL,
	"status" text DEFAULT 'proposed' NOT NULL,
	"approval_required" boolean DEFAULT true NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"denied_by" text,
	"denied_at" timestamp with time zone,
	"approval_reason" text,
	"executed_at" timestamp with time zone,
	"executed_by" text,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	"revoke_reason" text,
	"compensation_action_id" uuid,
	"result" jsonb,
	"error" text,
	"idempotency_key" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "risk_agent_actions_status_valid" CHECK ("risk_agent_actions"."status" in ('proposed', 'approved', 'executing', 'executed', 'denied', 'revoked', 'failed', 'expired', 'superseded')),
	CONSTRAINT "risk_agent_actions_risk_level_valid" CHECK ("risk_agent_actions"."risk_level" in ('low', 'medium', 'high', 'critical')),
	CONSTRAINT "risk_agent_actions_reversibility_valid" CHECK ("risk_agent_actions"."reversibility" in ('reversible', 'compensable', 'irreversible')),
	CONSTRAINT "risk_agent_actions_compensation_not_self" CHECK ("risk_agent_actions"."compensation_action_id" is null or "risk_agent_actions"."compensation_action_id" <> "risk_agent_actions"."id")
);
--> statement-breakpoint
CREATE TABLE "risk_agent_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"topic" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"idempotency_key" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "risk_agent_outbox_status_valid" CHECK ("risk_agent_outbox"."status" in ('pending', 'processing', 'done', 'failed', 'dead'))
);
--> statement-breakpoint
CREATE TABLE "risk_agent_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tier" text NOT NULL,
	"trigger" text NOT NULL,
	"address" text NOT NULL,
	"harness_session_id" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"subject_type" text,
	"subject_id" text,
	"scope" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"input_hash" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"model" text,
	"prompt_version" text NOT NULL,
	"policy_version" text,
	"budget" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"usage" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"outcome" jsonb,
	"error" text,
	"created_by_type" text NOT NULL,
	"created_by_id" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "risk_agent_runs_tier_valid" CHECK ("risk_agent_runs"."tier" in ('tier2', 'tier3')),
	CONSTRAINT "risk_agent_runs_trigger_valid" CHECK ("risk_agent_runs"."trigger" in ('queue', 'case', 'schedule', 'manual', 'incident')),
	CONSTRAINT "risk_agent_runs_status_valid" CHECK ("risk_agent_runs"."status" in ('queued', 'dispatching', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled', 'expired')),
	CONSTRAINT "risk_agent_runs_subject_type_valid" CHECK ("risk_agent_runs"."subject_type" is null or "risk_agent_runs"."subject_type" in ('queue', 'case', 'portfolio')),
	CONSTRAINT "risk_agent_runs_created_by_type_valid" CHECK ("risk_agent_runs"."created_by_type" in ('system', 'user')),
	CONSTRAINT "risk_agent_runs_attempts_non_negative" CHECK ("risk_agent_runs"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "risk_agent_steps" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"call_id" text,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"input" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"output" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"token_in" integer DEFAULT 0 NOT NULL,
	"token_out" integer DEFAULT 0 NOT NULL,
	"cost_minor" bigint DEFAULT 0 NOT NULL,
	"error" text,
	"trace_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "risk_agent_steps_kind_valid" CHECK ("risk_agent_steps"."kind" in ('model', 'tool', 'approval', 'note', 'error', 'control')),
	CONSTRAINT "risk_agent_steps_status_valid" CHECK ("risk_agent_steps"."status" in ('ok', 'error', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "risk_control_events" (
	"seq" bigserial PRIMARY KEY NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"event_type" text NOT NULL,
	"severity" text NOT NULL,
	"actor_type" text NOT NULL,
	"actor_id" text NOT NULL,
	"run_id" text,
	"action_id" text,
	"queue_id" text,
	"case_id" text,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"href" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "risk_control_events_severity_valid" CHECK ("risk_control_events"."severity" in ('info', 'warning', 'critical')),
	CONSTRAINT "risk_control_events_actor_type_valid" CHECK ("risk_control_events"."actor_type" in ('agent', 'user', 'system'))
);
--> statement-breakpoint
CREATE TABLE "risk_control_state" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"agents_enabled" boolean DEFAULT false NOT NULL,
	"tier2_enabled" boolean DEFAULT false NOT NULL,
	"tier3_enabled" boolean DEFAULT false NOT NULL,
	"actions_enabled" boolean DEFAULT false NOT NULL,
	"auto_dispatch_enabled" boolean DEFAULT false NOT NULL,
	"max_concurrent_runs" integer DEFAULT 0 NOT NULL,
	"max_runs_per_hour" integer DEFAULT 0 NOT NULL,
	"daily_budget_minor" bigint DEFAULT 0 NOT NULL,
	"spent_today_minor" bigint DEFAULT 0 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text,
	"version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "risk_control_state_singleton" CHECK ("risk_control_state"."id" = 'default'),
	CONSTRAINT "risk_control_state_counters_non_negative" CHECK ("risk_control_state"."max_concurrent_runs" >= 0 and "risk_control_state"."max_runs_per_hour" >= 0 and "risk_control_state"."daily_budget_minor" >= 0 and "risk_control_state"."spent_today_minor" >= 0 and "risk_control_state"."version" >= 0)
);
--> statement-breakpoint
ALTER TABLE "risk_agent_actions" ADD CONSTRAINT "risk_agent_actions_run_id_risk_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."risk_agent_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_agent_actions" ADD CONSTRAINT "risk_agent_actions_step_id_risk_agent_steps_id_fk" FOREIGN KEY ("step_id") REFERENCES "public"."risk_agent_steps"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_agent_actions" ADD CONSTRAINT "risk_agent_actions_compensation_action_id_risk_agent_actions_id_fk" FOREIGN KEY ("compensation_action_id") REFERENCES "public"."risk_agent_actions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_agent_steps" ADD CONSTRAINT "risk_agent_steps_run_id_risk_agent_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."risk_agent_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "risk_agent_actions_idempotency_uidx" ON "risk_agent_actions" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "risk_agent_actions_status_expires_idx" ON "risk_agent_actions" USING btree ("status","expires_at");--> statement-breakpoint
CREATE INDEX "risk_agent_actions_target_idx" ON "risk_agent_actions" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "risk_agent_actions_run_idx" ON "risk_agent_actions" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "risk_agent_actions_created_idx" ON "risk_agent_actions" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "risk_agent_outbox_idempotency_uidx" ON "risk_agent_outbox" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "risk_agent_outbox_status_available_idx" ON "risk_agent_outbox" USING btree ("status","available_at");--> statement-breakpoint
CREATE UNIQUE INDEX "risk_agent_runs_idempotency_uidx" ON "risk_agent_runs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "risk_agent_runs_status_created_idx" ON "risk_agent_runs" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "risk_agent_runs_tier_status_idx" ON "risk_agent_runs" USING btree ("tier","status");--> statement-breakpoint
CREATE INDEX "risk_agent_runs_subject_idx" ON "risk_agent_runs" USING btree ("subject_type","subject_id");--> statement-breakpoint
CREATE UNIQUE INDEX "risk_agent_runs_address_active_uidx" ON "risk_agent_runs" USING btree ("address") WHERE "risk_agent_runs"."status" in ('queued', 'dispatching', 'running', 'waiting_approval');--> statement-breakpoint
CREATE UNIQUE INDEX "risk_agent_runs_harness_session_active_uidx" ON "risk_agent_runs" USING btree ("harness_session_id") WHERE "risk_agent_runs"."status" in ('queued', 'dispatching', 'running', 'waiting_approval');--> statement-breakpoint
CREATE UNIQUE INDEX "risk_agent_steps_run_seq_uidx" ON "risk_agent_steps" USING btree ("run_id","seq");--> statement-breakpoint
CREATE UNIQUE INDEX "risk_agent_steps_run_call_uidx" ON "risk_agent_steps" USING btree ("run_id","call_id") WHERE "risk_agent_steps"."call_id" is not null;--> statement-breakpoint
CREATE INDEX "risk_agent_steps_run_created_idx" ON "risk_agent_steps" USING btree ("run_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "risk_control_events_id_uidx" ON "risk_control_events" USING btree ("id");--> statement-breakpoint
CREATE INDEX "risk_control_events_created_idx" ON "risk_control_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "risk_control_events_run_idx" ON "risk_control_events" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "risk_control_events_action_idx" ON "risk_control_events" USING btree ("action_id");--> statement-breakpoint
CREATE INDEX "risk_control_events_type_created_idx" ON "risk_control_events" USING btree ("event_type","created_at");