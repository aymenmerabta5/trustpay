CREATE TABLE "device_attestations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"device_hash" text NOT NULL,
	"provider" text NOT NULL,
	"verdict" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"attested" boolean DEFAULT false NOT NULL,
	"verified_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "device_bindings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"device_hash" text NOT NULL,
	"bound_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fraud_policy_config" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"cost_matrix" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"notes" text,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sim_change_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"source" text DEFAULT 'carrier_webhook' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fraud_assessments" ADD COLUMN "qr_id" text;--> statement-breakpoint
ALTER TABLE "device_attestations" ADD CONSTRAINT "device_attestations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device_bindings" ADD CONSTRAINT "device_bindings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fraud_policy_config" ADD CONSTRAINT "fraud_policy_config_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_change_events" ADD CONSTRAINT "sim_change_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "device_attestations_device_idx" ON "device_attestations" USING btree ("device_hash","verified_at");--> statement-breakpoint
CREATE UNIQUE INDEX "device_bindings_user_device_uidx" ON "device_bindings" USING btree ("user_id","device_hash");--> statement-breakpoint
CREATE INDEX "device_bindings_user_bound_idx" ON "device_bindings" USING btree ("user_id","bound_at");--> statement-breakpoint
CREATE INDEX "sim_change_events_user_changed_idx" ON "sim_change_events" USING btree ("user_id","changed_at");--> statement-breakpoint
CREATE INDEX "fraud_assessments_qr_idx" ON "fraud_assessments" USING btree ("qr_id","event_time");--> statement-breakpoint
ALTER TABLE "fraud_label_store" ADD CONSTRAINT "fraud_label_store_eligible_requires_maturity" CHECK ((
        "fraud_label_store"."eligible_for_training" = false or
        "fraud_label_store"."maturity_at" is not null
      ));