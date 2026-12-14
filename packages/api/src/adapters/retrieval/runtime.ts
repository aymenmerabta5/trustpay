/**
 * Composition root for the Graph RAG runtime.
 *
 * Adapters are chosen from configuration; the services only ever see ports.
 * With nothing configured the stack still runs: local embedder, heuristic
 * reranker, no graph, extractive answers.
 */

import { join } from "node:path";
import { pool as defaultPool } from "@repo/database";
import type { Pool } from "pg";
import {
  createIngestService,
  createKnowledgeGraphService,
  createRetrievalService,
  type RetrievalLogger,
} from "@repo/services/retrieval";
import { isGraphConfigured, readRetrievalConfig, type RetrievalConfig } from "./config";
import { createEmbeddingAdapter } from "./embedding";
import { createReranker } from "./reranker";
import { createGatewayAnswerer } from "./answerer";
import { createPostgresRetrievalStore } from "./postgres";
import { createNeo4jGraphRetrieval } from "./graph";
import { createNeo4jGraphStore, createUnavailableGraphStore } from "./graph-store";
import { Neo4jHttpClient, neo4jConfigFromEnv } from "./neo4j-http";
import { createFileGraphArtifactStore, createFileGraphSeedLoader } from "./artifact-store";

export interface RetrievalRuntimeOptions {
  readonly pool?: Pool;
  readonly config?: RetrievalConfig;
  readonly logger?: RetrievalLogger;
}

export function createRetrievalRuntime(options: RetrievalRuntimeOptions = {}) {
  const config = options.config ?? readRetrievalConfig();
  const databasePool = options.pool ?? defaultPool;
  const embedding = createEmbeddingAdapter(config.embedding);
  const store = createPostgresRetrievalStore({ pool: databasePool });
  const reranker = createReranker(config.reranker);
  const answerer = createGatewayAnswerer(config.answer);

  // RETRIEVAL_GRAPH_ENABLED=false must disable the graph arm even when
  // Neo4j credentials are present; errors at query time stay fail-open.
  const neo4jConfig = isGraphConfigured(config) ? neo4jConfigFromEnv(config.graph) : null;
  const client = neo4jConfig ? new Neo4jHttpClient(neo4jConfig) : null;
  const graph = client
    ? createNeo4jGraphRetrieval({
        client,
        bridge: store,
        embeddingModel: embedding.model,
        config: config.graph,
      })
    : null;

  const retrieval = createRetrievalService({
    embedding,
    index: store,
    graph: graph ?? undefined,
    reranker: reranker ?? undefined,
    answerer: answerer ?? undefined,
    requireRerank: config.requireRerank,
    logger: options.logger,
  });
  const ingest = createIngestService({ embedding, writer: store });
  const knowledgeGraph = createKnowledgeGraphService({
    corpus: store,
    seed: createFileGraphSeedLoader(join(config.knowledgeDir, "graph-seed.json")),
    store: client ? createNeo4jGraphStore(client) : createUnavailableGraphStore(),
    artifacts: createFileGraphArtifactStore({ directory: config.artifactDir }),
  });

  return {
    config,
    embedding,
    store,
    retrieval,
    ingest,
    knowledgeGraph,
    graphAvailable: client !== null,
  };
}

export type RetrievalRuntime = ReturnType<typeof createRetrievalRuntime>;
