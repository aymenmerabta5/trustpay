/**
 * Retrieval configuration, read from the environment with safe defaults.
 *
 * Every key is optional: with nothing configured the stack still runs offline
 * (deterministic local embedder, no graph, no reranker, no answer model).
 */

export type EmbeddingMode = "openai" | "tei" | "local";
export type RerankerMode = "off" | "heuristic" | "http";
export type AnswerMode = "off" | "gateway";

export interface RetrievalConfig {
  readonly embedding: {
    readonly mode: EmbeddingMode;
    readonly url: string | null;
    readonly apiKey: string | null;
    readonly model: string;
    readonly revision: string;
    readonly dimensions: number | null;
    readonly batchSize: number;
    readonly timeoutMs: number;
  };
  readonly reranker: {
    readonly mode: RerankerMode;
    readonly url: string | null;
    readonly apiKey: string | null;
    readonly model: string;
    readonly timeoutMs: number;
  };
  readonly graph: {
    readonly enabled: boolean;
    readonly url: string | null;
    readonly database: string;
    readonly username: string | null;
    readonly password: string | null;
    readonly timeoutMs: number;
    readonly entityLimit: number;
    readonly neighborLimit: number;
    readonly evidenceLimit: number;
    readonly candidateLimit: number;
  };
  readonly answer: {
    readonly mode: AnswerMode;
    readonly url: string | null;
    readonly apiKey: string | null;
    readonly model: string;
    readonly timeoutMs: number;
  };
  /** Fail the search instead of degrading to fusion order when reranking fails. */
  readonly requireRerank: boolean;
  readonly artifactDir: string;
  readonly knowledgeDir: string;
}

function optional(name: string): string | null {
  const value = process.env[name]?.trim();
  if (!value || value.startsWith("REPLACE_WITH") || value.startsWith("CHANGE_ME")) return null;
  return value;
}

function integer(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function oneOf<T extends string>(name: string, allowed: readonly T[], fallback: T): T {
  const value = process.env[name]?.trim().toLowerCase();
  return (allowed as readonly string[]).includes(value ?? "") ? (value as T) : fallback;
}

export function readRetrievalConfig(): RetrievalConfig {
  const gatewayKey = optional("AI_GATEWAY_API_KEY");
  const gatewayUrl = optional("AI_GATEWAY_BASE_URL") ?? "https://ai-gateway.vercel.sh/v1";

  const embeddingUrl = optional("RETRIEVAL_EMBEDDING_URL") ?? (gatewayKey ? gatewayUrl : null);
  const embeddingMode = oneOf<EmbeddingMode>(
    "RETRIEVAL_EMBEDDING_MODE",
    ["openai", "tei", "local"],
    embeddingUrl ? "openai" : "local",
  );

  const graphUrl = optional("NEO4J_HTTP_URL");
  const graphUser = optional("NEO4J_USER");
  const graphPassword = optional("NEO4J_PASSWORD");
  const graphConfigured = Boolean(graphUrl && graphUser && graphPassword);

  return {
    embedding: {
      mode: embeddingUrl ? embeddingMode : "local",
      url: embeddingUrl,
      apiKey: optional("RETRIEVAL_EMBEDDING_API_KEY") ?? gatewayKey,
      model:
        optional("RETRIEVAL_EMBEDDING_MODEL") ??
        (embeddingUrl ? "openai/text-embedding-3-small" : "local-hash-384"),
      revision: optional("RETRIEVAL_EMBEDDING_REVISION") ?? "v1",
      dimensions: process.env.RETRIEVAL_EMBEDDING_DIMENSIONS
        ? integer("RETRIEVAL_EMBEDDING_DIMENSIONS", 384)
        : null,
      batchSize: Math.min(integer("RETRIEVAL_EMBEDDING_BATCH_SIZE", 16), 64),
      timeoutMs: integer("RETRIEVAL_EMBEDDING_TIMEOUT_MS", 20_000),
    },
    reranker: {
      mode: oneOf<RerankerMode>(
        "RETRIEVAL_RERANKER_MODE",
        ["off", "heuristic", "http"],
        "heuristic",
      ),
      url: optional("RETRIEVAL_RERANKER_URL"),
      apiKey: optional("RETRIEVAL_RERANKER_API_KEY"),
      model: optional("RETRIEVAL_RERANKER_MODEL") ?? "heuristic-lexical-v1",
      timeoutMs: integer("RETRIEVAL_RERANKER_TIMEOUT_MS", 10_000),
    },
    graph: {
      enabled: process.env.RETRIEVAL_GRAPH_ENABLED === "false" ? false : graphConfigured,
      url: graphUrl,
      database: optional("NEO4J_DATABASE") ?? "neo4j",
      username: graphUser,
      password: graphPassword,
      timeoutMs: integer("RETRIEVAL_GRAPH_TIMEOUT_MS", 3_000),
      entityLimit: integer("RETRIEVAL_GRAPH_ENTITY_LIMIT", 24),
      neighborLimit: integer("RETRIEVAL_GRAPH_NEIGHBOR_LIMIT", 48),
      evidenceLimit: integer("RETRIEVAL_GRAPH_EVIDENCE_LIMIT", 160),
      candidateLimit: integer("RETRIEVAL_GRAPH_CANDIDATE_LIMIT", 30),
    },
    answer: {
      mode: oneOf<AnswerMode>(
        "RETRIEVAL_ANSWER_MODE",
        ["off", "gateway"],
        gatewayKey ? "gateway" : "off",
      ),
      url: optional("RETRIEVAL_ANSWER_URL") ?? (gatewayKey ? gatewayUrl : null),
      apiKey: optional("RETRIEVAL_ANSWER_API_KEY") ?? gatewayKey,
      model: optional("RETRIEVAL_ANSWER_MODEL") ?? "openai/gpt-4o-mini",
      timeoutMs: integer("RETRIEVAL_ANSWER_TIMEOUT_MS", 20_000),
    },
    requireRerank: process.env.RETRIEVAL_REQUIRE_RERANK === "true",
    artifactDir: optional("RETRIEVAL_ARTIFACT_DIR") ?? "data/retrieval",
    knowledgeDir: optional("RETRIEVAL_KNOWLEDGE_DIR") ?? "data/knowledge",
  };
}

export function isGraphConfigured(config: RetrievalConfig): boolean {
  return (
    config.graph.enabled &&
    Boolean(config.graph.url && config.graph.username && config.graph.password)
  );
}
