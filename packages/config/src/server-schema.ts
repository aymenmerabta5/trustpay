import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && (value === "" || value.startsWith("REPLACE_WITH"))
    ? undefined
    : value;

const optionalUrl = z.preprocess(emptyToUndefined, z.string().url().optional());
const optionalString = z.preprocess(emptyToUndefined, z.string().min(1).optional());
const optionalInt = z.coerce.number().int().positive().optional();

/** Graph RAG settings. Every key is optional: the stack runs offline without them. */
const retrievalSchema = {
  AI_GATEWAY_BASE_URL: optionalUrl,
  NEO4J_HTTP_URL: optionalUrl,
  NEO4J_USER: optionalString,
  NEO4J_PASSWORD: optionalString,
  NEO4J_DATABASE: z.string().min(1).default("neo4j"),
  RETRIEVAL_EMBEDDING_MODE: z.enum(["openai", "tei", "local"]).optional(),
  RETRIEVAL_EMBEDDING_URL: optionalUrl,
  RETRIEVAL_EMBEDDING_API_KEY: optionalString,
  RETRIEVAL_EMBEDDING_MODEL: optionalString,
  RETRIEVAL_EMBEDDING_REVISION: optionalString,
  RETRIEVAL_EMBEDDING_DIMENSIONS: optionalInt,
  RETRIEVAL_EMBEDDING_BATCH_SIZE: optionalInt,
  RETRIEVAL_EMBEDDING_TIMEOUT_MS: optionalInt,
  RETRIEVAL_RERANKER_MODE: z.enum(["off", "heuristic", "http"]).optional(),
  RETRIEVAL_RERANKER_URL: optionalUrl,
  RETRIEVAL_RERANKER_API_KEY: optionalString,
  RETRIEVAL_RERANKER_MODEL: optionalString,
  RETRIEVAL_RERANKER_TIMEOUT_MS: optionalInt,
  RETRIEVAL_GRAPH_ENABLED: z.enum(["true", "false"]).optional(),
  RETRIEVAL_GRAPH_TIMEOUT_MS: optionalInt,
  RETRIEVAL_GRAPH_ENTITY_LIMIT: optionalInt,
  RETRIEVAL_GRAPH_NEIGHBOR_LIMIT: optionalInt,
  RETRIEVAL_GRAPH_EVIDENCE_LIMIT: optionalInt,
  RETRIEVAL_GRAPH_CANDIDATE_LIMIT: optionalInt,
  RETRIEVAL_ANSWER_MODE: z.enum(["off", "gateway"]).optional(),
  RETRIEVAL_ANSWER_URL: optionalUrl,
  RETRIEVAL_ANSWER_API_KEY: optionalString,
  RETRIEVAL_ANSWER_MODEL: optionalString,
  RETRIEVAL_ANSWER_TIMEOUT_MS: optionalInt,
  RETRIEVAL_ARTIFACT_DIR: optionalString,
  RETRIEVAL_KNOWLEDGE_DIR: optionalString,
} as const;

export const serverSchema = {
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_NAME: z.string().min(1).default("GhostInit App"),
  SITE_URL: z.string().url().default("http://localhost:3000"),
  DATABASE_URL: z.string().min(1).optional(),
  POSTGRES_USER: z.string().min(1).default("postgres"),
  POSTGRES_PASSWORD: z.string().min(1),
  POSTGRES_HOST: z.string().min(1).default("localhost"),
  POSTGRES_PORT: z.string().regex(/^\d+$/).default("5432"),
  POSTGRES_DB: z.string().min(1).default("ghostinit"),
  DATABASE_SSL: z.enum(["true", "false"]).default("false"),
  DATABASE_SSL_CA: z.string().optional(),
  DATABASE_POOL_SIZE: z
    .string()
    .regex(/^\d+$/)
    .default("20")
    .transform((value) => Number.parseInt(value, 10)),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url(),
  GOOGLE_CLIENT_ID: z.string().min(1).default("REPLACE_WITH_GOOGLE_CLIENT_ID"),
  GOOGLE_CLIENT_SECRET: z.string().min(1).default("REPLACE_WITH_GOOGLE_CLIENT_SECRET"),
  GITHUB_CLIENT_ID: z.string().min(1).default("REPLACE_WITH_GITHUB_CLIENT_ID"),
  GITHUB_CLIENT_SECRET: z.string().min(1).default("REPLACE_WITH_GITHUB_CLIENT_SECRET"),
  TRUSTED_PROXY: z.enum(["true", "false"]).default("false"),
  EMAIL_PROVIDER: z.enum(["smtp", "resend"]).default("smtp"),
  RESEND_API_KEY: z.string().min(1).default("REPLACE_WITH_RESEND_API_KEY"),
  EMAIL_FROM: z.string().min(1).default("noreply@example.com"),
  EMAIL_FROM_NAME: z.string().min(1).optional(),
  SMTP_HOST: optionalString,
  SMTP_PORT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(65535).default(587)),
  SMTP_SECURE: z.enum(["true", "false"]).default("false"),
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  NOTIFICATION_TOKEN_ENCRYPTION_KEY: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  AI_GATEWAY_API_KEY: z.string().min(1).default("REPLACE_WITH_AI_GATEWAY_API_KEY"),
  HARNESS_INTERNAL_AUTH_SECRET: z.string().min(32),
  EVE_NEXT_PRODUCTION_ORIGIN: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().url().optional(),
  ),
  EVE_NEXT_PRODUCTION_PORT: z.coerce.number().int().min(1).max(65535).default(4274),
  JOB_WORKER_ID: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(1).optional(),
  ),
  JOB_WORKER_POLL_MS: z.coerce.number().int().min(250).max(60000).default(1000),
  JOB_HEARTBEAT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  JOB_LEASE_MS: z.coerce.number().int().min(3000).max(900000).default(30000),
  JOB_SCHEDULER_TICK_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
  // Optional so local development can run without Upstash: the rate limiter
  // falls back to an in-memory window in development/test and fails closed in
  // production, and the cache adapter raises its own configuration error when
  // used without credentials. Placeholder values count as "not configured".
  UPSTASH_REDIS_REST_URL: z.preprocess(
    (value) =>
      typeof value === "string" && (value === "" || value.startsWith("REPLACE_WITH"))
        ? undefined
        : value,
    z
      .string()
      .max(2_048)
      .url()
      .refine(
        (value) => value === value.trim(),
        "UPSTASH_REDIS_REST_URL must be configured without surrounding whitespace",
      )
      .optional(),
  ),
  UPSTASH_REDIS_REST_TOKEN: z.preprocess(
    (value) =>
      typeof value === "string" && (value === "" || value.startsWith("REPLACE_WITH"))
        ? undefined
        : value,
    z
      .string()
      .min(1)
      .max(4_096)
      .regex(/^[\x21-\x7e]+$/)
      .optional(),
  ),
  STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
  STORAGE_BUCKET: z.string().min(1).default("REPLACE_WITH_STORAGE_BUCKET"),
  S3_REGION: z.string().min(1).default("us-east-1"),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_ENDPOINT: z.union([z.string().url(), z.literal("")]).optional(),
  S3_PUBLIC_URL: z.union([z.string().url(), z.literal("")]).optional(),
  UPLOADS_DIR: z.string().min(1).default("./data/uploads"),
  ...retrievalSchema,
} as const;
