CREATE TABLE "lab_tier_showcases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"target_user_id" text,
	"status" text DEFAULT 'running' NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "lab_tier_showcases" ADD CONSTRAINT "lab_tier_showcases_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_tier_showcases" ADD CONSTRAINT "lab_tier_showcases_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lab_tier_showcases_created_idx" ON "lab_tier_showcases" USING btree ("created_at","id");--> statement-breakpoint
CREATE INDEX "lab_tier_showcases_user_created_idx" ON "lab_tier_showcases" USING btree ("user_id","created_at");