import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Retrieval corpus and index. Postgres is the source of truth for documents,
 * chunks, embeddings and BM25 postings; Neo4j holds only a derived projection.
 *
 * Embeddings are stored as `real[]` and compared with an exact dot product in
 * SQL. The vectors are L2-normalized by the embedding adapter, so the dot
 * product is the cosine similarity. This keeps the stack on the project's
 * existing Postgres image (no pgvector extension); the SQL is isolated in one
 * adapter if the deployment later adds `vector`.
 */
export const retrievalDocuments = pgTable(
  "retrieval_documents",
  {
    artifactId: text("artifact_id").primaryKey(),
    documentId: text("document_id").notNull(),
    title: text("title").notNull(),
    sourceId: text("source_id").notNull(),
    sourceName: text("source_name").notNull(),
    documentType: text("document_type").notNull(),
    language: text("language").notNull().default("en"),
    authorityLevel: integer("authority_level").notNull().default(3),
    entityIds: text("entity_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    contentMarkdown: text("content_markdown").notNull(),
    contentSha256: text("content_sha256").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("retrieval_documents_document_idx").on(table.documentId),
    index("retrieval_documents_source_idx").on(table.sourceId),
  ],
);

export const retrievalChunks = pgTable(
  "retrieval_chunks",
  {
    chunkId: text("chunk_id").primaryKey(),
    chunkUid: text("chunk_uid").notNull(),
    documentUid: text("document_uid").notNull(),
    artifactId: text("artifact_id")
      .notNull()
      .references(() => retrievalDocuments.artifactId, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    sectionCode: text("section_code").notNull(),
    sectionPath: text("section_path")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sectionHeading: text("section_heading").notNull(),
    contextKey: text("context_key").notNull(),
    content: text("content").notNull(),
    contextNote: text("context_note").notNull(),
    contextualizedContent: text("contextualized_content").notNull(),
    contentHash: text("content_hash").notNull(),
    termCount: integer("term_count").notNull().default(0),
    tokenEstimate: integer("token_estimate").notNull().default(0),
    language: text("language").notNull().default("en"),
    entityIds: text("entity_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    sourceId: text("source_id").notNull(),
    sourceName: text("source_name").notNull(),
    authorityLevel: integer("authority_level").notNull().default(3),
    documentType: text("document_type").notNull(),
    embeddingModel: text("embedding_model").notNull(),
    embeddingRevision: text("embedding_revision").notNull(),
    embedding: real("embedding").array().notNull(),
    injectionRisk: boolean("injection_risk").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("retrieval_chunks_chunk_uid_idx").on(table.chunkUid),
    index("retrieval_chunks_artifact_idx").on(table.artifactId),
    index("retrieval_chunks_embedding_model_idx").on(table.embeddingModel),
    index("retrieval_chunks_section_idx").on(table.sectionCode),
    index("retrieval_chunks_language_idx").on(table.language),
    index("retrieval_chunks_entity_ids_idx").using("gin", table.entityIds),
  ],
);

export const retrievalChunkTerms = pgTable(
  "retrieval_chunk_terms",
  {
    chunkId: text("chunk_id")
      .notNull()
      .references(() => retrievalChunks.chunkId, { onDelete: "cascade" }),
    term: text("term").notNull(),
    tf: integer("tf").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.chunkId, table.term] }),
    index("retrieval_chunk_terms_term_idx").on(table.term),
  ],
);

export const retrievalIndexMeta = pgTable("retrieval_index_meta", {
  embeddingModel: text("embedding_model").primaryKey(),
  embeddingRevision: text("embedding_revision").notNull(),
  chunkCount: integer("chunk_count").notNull(),
  averageDocumentLength: real("average_document_length").notNull(),
  tokenizerVersion: text("tokenizer_version").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Audit of graph artifacts that were applied to Neo4j. */
export const retrievalGraphBuilds = pgTable(
  "retrieval_graph_builds",
  {
    buildId: text("build_id").primaryKey(),
    schemaVersion: text("schema_version").notNull(),
    artifactSha256: text("artifact_sha256").notNull(),
    nodeCount: integer("node_count").notNull(),
    edgeCount: integer("edge_count").notNull(),
    status: text("status").notNull().default("applied"),
    appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("retrieval_graph_builds_status_idx").on(table.status, table.appliedAt)],
);

/** One row per knowledge query, for support analytics and diagnostics. */
export const retrievalQueryLog = pgTable(
  "retrieval_query_log",
  {
    id: text("id").primaryKey(),
    query: text("query").notNull(),
    locale: text("locale").notNull().default("en"),
    graphStatus: text("graph_status").notNull().default("disabled"),
    graphBuildId: text("graph_build_id"),
    returnedChunks: integer("returned_chunks").notNull().default(0),
    topChunkIds: text("top_chunk_ids")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    elapsedMs: integer("elapsed_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("retrieval_query_log_created_idx").on(table.createdAt)],
);
