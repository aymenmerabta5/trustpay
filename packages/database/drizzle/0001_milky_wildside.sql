CREATE TABLE "retrieval_chunk_terms" (
	"chunk_id" text NOT NULL,
	"term" text NOT NULL,
	"tf" integer NOT NULL,
	CONSTRAINT "retrieval_chunk_terms_chunk_id_term_pk" PRIMARY KEY("chunk_id","term")
);
--> statement-breakpoint
CREATE TABLE "retrieval_chunks" (
	"chunk_id" text PRIMARY KEY NOT NULL,
	"chunk_uid" text NOT NULL,
	"document_uid" text NOT NULL,
	"artifact_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"section_code" text NOT NULL,
	"section_path" text[] DEFAULT '{}'::text[] NOT NULL,
	"section_heading" text NOT NULL,
	"context_key" text NOT NULL,
	"content" text NOT NULL,
	"context_note" text NOT NULL,
	"contextualized_content" text NOT NULL,
	"content_hash" text NOT NULL,
	"term_count" integer DEFAULT 0 NOT NULL,
	"token_estimate" integer DEFAULT 0 NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"entity_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"source_id" text NOT NULL,
	"source_name" text NOT NULL,
	"authority_level" integer DEFAULT 3 NOT NULL,
	"document_type" text NOT NULL,
	"embedding_model" text NOT NULL,
	"embedding_revision" text NOT NULL,
	"embedding" real[] NOT NULL,
	"injection_risk" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retrieval_documents" (
	"artifact_id" text PRIMARY KEY NOT NULL,
	"document_id" text NOT NULL,
	"title" text NOT NULL,
	"source_id" text NOT NULL,
	"source_name" text NOT NULL,
	"document_type" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"authority_level" integer DEFAULT 3 NOT NULL,
	"entity_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"content_markdown" text NOT NULL,
	"content_sha256" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retrieval_graph_builds" (
	"build_id" text PRIMARY KEY NOT NULL,
	"schema_version" text NOT NULL,
	"artifact_sha256" text NOT NULL,
	"node_count" integer NOT NULL,
	"edge_count" integer NOT NULL,
	"status" text DEFAULT 'applied' NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retrieval_index_meta" (
	"embedding_model" text PRIMARY KEY NOT NULL,
	"embedding_revision" text NOT NULL,
	"chunk_count" integer NOT NULL,
	"average_document_length" real NOT NULL,
	"tokenizer_version" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "retrieval_query_log" (
	"id" text PRIMARY KEY NOT NULL,
	"query" text NOT NULL,
	"locale" text DEFAULT 'en' NOT NULL,
	"graph_status" text DEFAULT 'disabled' NOT NULL,
	"graph_build_id" text,
	"returned_chunks" integer DEFAULT 0 NOT NULL,
	"top_chunk_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"elapsed_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "retrieval_chunk_terms" ADD CONSTRAINT "retrieval_chunk_terms_chunk_id_retrieval_chunks_chunk_id_fk" FOREIGN KEY ("chunk_id") REFERENCES "public"."retrieval_chunks"("chunk_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "retrieval_chunks" ADD CONSTRAINT "retrieval_chunks_artifact_id_retrieval_documents_artifact_id_fk" FOREIGN KEY ("artifact_id") REFERENCES "public"."retrieval_documents"("artifact_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "retrieval_chunk_terms_term_idx" ON "retrieval_chunk_terms" USING btree ("term");--> statement-breakpoint
CREATE UNIQUE INDEX "retrieval_chunks_chunk_uid_idx" ON "retrieval_chunks" USING btree ("chunk_uid");--> statement-breakpoint
CREATE INDEX "retrieval_chunks_artifact_idx" ON "retrieval_chunks" USING btree ("artifact_id");--> statement-breakpoint
CREATE INDEX "retrieval_chunks_embedding_model_idx" ON "retrieval_chunks" USING btree ("embedding_model");--> statement-breakpoint
CREATE INDEX "retrieval_chunks_section_idx" ON "retrieval_chunks" USING btree ("section_code");--> statement-breakpoint
CREATE INDEX "retrieval_chunks_language_idx" ON "retrieval_chunks" USING btree ("language");--> statement-breakpoint
CREATE INDEX "retrieval_chunks_entity_ids_idx" ON "retrieval_chunks" USING gin ("entity_ids");--> statement-breakpoint
CREATE INDEX "retrieval_documents_document_idx" ON "retrieval_documents" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "retrieval_documents_source_idx" ON "retrieval_documents" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "retrieval_graph_builds_status_idx" ON "retrieval_graph_builds" USING btree ("status","applied_at");--> statement-breakpoint
CREATE INDEX "retrieval_query_log_created_idx" ON "retrieval_query_log" USING btree ("created_at");