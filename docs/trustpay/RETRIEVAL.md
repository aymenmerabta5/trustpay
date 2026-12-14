# Graph RAG

Status: **implemented and running on CPU**. This document is the design contract
for retrieval in trustpay.

## What it is

A full hybrid Graph RAG pipeline over trustpay's own knowledge base:

```text
offline:  Markdown corpus -> section-aware chunker -> context note
          -> small embedding model -> Postgres (vectors + BM25 postings)
          -> curated ontology + document mentions -> knowledge graph artifact
          -> Neo4j projection (published only, verified)

online:   question -> terms -> embed ─┬─> dense search (cosine)
                                      ├─> BM25 search (postings)
                                      └─> graph arm (entity -> evidence/anchors)
          -> reciprocal rank fusion (k=60) -> optional reranker -> cited passages
          -> agent composes the answer (or a deterministic extractive fallback)
```

The graph is a **derived projection** of the committed Markdown corpus and the
curated seed ontology. Postgres and the files stay the source of truth: deleting
Neo4j loses no fact, and `retrieval:graph:build` + `graph:apply` restores it.

## CPU-only by default

Every default runs on a CPU with no GPU:

| Piece       | Default                                                   | CPU notes                                           |
| ----------- | --------------------------------------------------------- | --------------------------------------------------- |
| Embeddings  | `local-hash-384` (pure TypeScript hashed n-gram embedder) | No model download, no native deps                   |
| Reranker    | `heuristic-lexical-v1` (deterministic lexical/structural) | Pure TypeScript                                     |
| Graph store | Neo4j 5.26 Community in Docker                            | CPU container, 512 MB initial / 1 GB max heap       |
| Answer      | Extractive fallback                                       | The optional gateway model is the only network call |

To use a real small embedding model on CPU, run any OpenAI-compatible
embeddings server (for example a CPU TEI container serving
`sentence-transformers/all-MiniLM-L6-v2`, or llama.cpp) and set
`RETRIEVAL_EMBEDDING_URL` + `RETRIEVAL_EMBEDDING_MODEL`. The AI Gateway
(`AI_GATEWAY_API_KEY`) with `openai/text-embedding-3-small` also works without a
GPU. Nothing in the pipeline requires CUDA.

## Layout

| Path                                                     | Responsibility                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `packages/modules/src/retrieval/domain`                  | pure chunking, tokenizer, BM25 math, RRF, graph schema/builder                 |
| `packages/services/src/retrieval`                        | contracts, errors, ports, policy, retrieval/ingest/graph use cases, evaluation |
| `packages/api/src/adapters/retrieval`                    | Postgres, Neo4j HTTP, embedding/reranker/answer adapters, runtime composition  |
| `packages/api/src/workers/retrieval/cli.ts`              | ingest / graph / search / ask / evaluate / pipeline / status                   |
| `packages/database/src/schema/retrieval.ts`              | Drizzle schema for documents, chunks, postings, index meta                     |
| `data/knowledge/trustpay/*.md`                           | the knowledge corpus (12 documents)                                            |
| `data/knowledge/graph-seed.json`                         | curated ontology entities and relationships                                    |
| `data/knowledge/eval/golden.json`                        | evaluation questions with expected chunk ids                                   |
| `apps/harness/agent/tools/search_trustpay_knowledge.ts`  | agent tool (signed call to the app)                                            |
| `packages/api/src/retrieval/internal-search.ts`          | HMAC-authenticated internal endpoint                                           |
| `apps/web/src/app/api/agent/internal/knowledge/route.ts` | Next route mounting the endpoint                                               |

## Storage

Postgres holds the corpus and both index arms:

- `retrieval_documents` - one row per Markdown artifact.
- `retrieval_chunks` - section-pure chunks with `context_note`,
  `contextualized_content`, `content_hash`, `entity_ids`, `injection_risk`,
  and the embedding as `real[]` (L2-normalized).
- `retrieval_chunk_terms` - BM25 postings `(chunk_id, term, tf)`.
- `retrieval_index_meta` - corpus statistics and the tokenizer version.
- `retrieval_graph_builds`, `retrieval_query_log` - operational audit.

Dense similarity is an exact dot product in SQL:

```sql
SELECT c.chunk_id,
       (SELECT sum(pair.x * pair.y)
          FROM unnest(c.embedding, $1::real[]) AS pair(x, y))::float8 AS score
  FROM retrieval_chunks c
 WHERE c.embedding_model = $2 AND c.injection_risk = false
 ORDER BY score DESC, c.chunk_id
 LIMIT $3;
```

Vectors are normalized by the embedding adapter, so the dot product is the
cosine. The SQL is isolated in `packages/api/src/adapters/retrieval/postgres.ts`;
a deployment that adds pgvector can swap in an HNSW index without touching the
services.

BM25 uses the standard Okapi formula (`k1 = 1.2`, `b = 0.75`) over the postings,
with document length normalization and corpus statistics from the meta table. A
tokenizer-version mismatch refuses the query instead of silently scoring zero.

## Knowledge graph (`trustpay-kg-v1`)

Thirteen node labels (`Product`, `Capability`, `PaymentMethod`, `Role`,
`Workflow`, `Status`, `Concept`, `DataEntity`, `ApiRoute`, `Service`,
`Document`, `Source`, `Evidence`) and fourteen edge types (`OFFERS`,
`IMPLEMENTED_BY`, `EXPOSED_AT`, `SUPPORTS`, `AVAILABLE_TO`, `REQUIRES`,
`HAS_STATUS`, `TRANSITIONS_TO`, `INVOLVES`, `DEPENDS_ON`, `DOCUMENTED_BY`,
`MENTIONS`, `HAS_EVIDENCE`, `PUBLISHED_BY`).

Every node and edge carries:

```ts
publicationState: "published",
reviewState: "approved",
observationState: "promoted",
schemaVersion: "trustpay-kg-v1",
```

The reader gates on the triple in Cypher and re-checks it in TypeScript after
the query returns, so a future Cypher edit cannot widen what is served. Node
identity is the canonical `candidateClusterId` (a prefix plus a normalized key);
aliases are search surface, never identity.

The graph arm resolves query terms against pre-folded `aliasKeys`, expands one
hop over published relationships, then bridges back to chunks two ways:

1. **Evidence bridge** - `(:GraphEntity)-[:HAS_EVIDENCE]->(:Evidence)` carries
   the exact source quote; a chunk is matched only when `strpos(content, quote) > 0`.
2. **Anchor bridge** - entities carry `artifactIds`, matched against
   `retrieval_chunks.artifact_id`, ranked by matching query terms.

The arm is **fail-open**: any Neo4j error is logged, reported as
`diagnostics.graph = "failed"`, and dense + BM25 still answer.
`RETRIEVAL_GRAPH_ENABLED=false` disables the arm even when credentials are
present, and `RETRIEVAL_REQUIRE_RERANK=true` makes a reranker failure an error
instead of falling back to fusion order.

## Build, apply, verify

```bash
docker compose --profile retrieval up -d neo4j   # CPU container
bun run retrieval:ingest                         # corpus -> Postgres
bun run retrieval:graph:build                    # -> data/retrieval/trustpay-graph.json + manifest
bun run retrieval:graph:apply                    # dry run: checksum + buildId + validation
bun run retrieval:graph:apply -- --apply         # write to Neo4j
bun run retrieval:graph:verify                   # read-only Neo4j vs artifact comparison
bun run retrieval:search -- "why is my payment held"
bun run retrieval:ask -- "how do I open a dispute"
bun run retrieval:evaluate                      # golden set -> data/retrieval/evaluation-report.json
bun run retrieval:pipeline -- --apply-graph      # ingest + graph build/apply (+ verify)
```

Apply refuses an artifact whose SHA-256, `buildId` or batch validation does not
match its manifest. Verify recomputes expected counts from the artifact body
(never from its embedded report), compares per-label and per-edge-type counts,
and checks the lifecycle gate on every record.

## Models ("small model" RAG)

The embedding/rerank/answer layers are ports, so the model is a configuration
choice, not an architectural one:

- **Embedding** - `RETRIEVAL_EMBEDDING_MODE=openai|tei|local`,
  `RETRIEVAL_EMBEDDING_MODEL`. Default is the local CPU embedder. A small model
  such as `all-MiniLM-L6-v2` (384 dims) or `text-embedding-3-small` is enough to
  prove real semantic RAG.
- **Reranker** - `RETRIEVAL_RERANKER_MODE=off|heuristic|http`. Heuristic by
  default; `http` accepts TEI `/rerank` or Cohere-style `/v1/rerank` responses.
  It is optional, and a failure degrades to fusion order unless
  `RETRIEVAL_REQUIRE_RERANK=true`.
- **Answer** - the harness agent composes answers from cited passages. For
  programmatic `ask`, `RETRIEVAL_ANSWER_MODE=gateway` uses a small chat model;
  otherwise a deterministic extractive answer is returned.

Chunking: section-aware Markdown, 400-token target / 600-token ceiling / 60-token
overlap, never mixing two heading paths in one chunk. Identities are positional
(`chunkId`, for citations), content-based (`chunkUid`) and re-embed triggers
(`contentHash` of the contextualized text).

## Evaluation

The golden set has 18 questions over the seeded corpus. On the CPU defaults:

| Metric                    | Value |
| ------------------------- | ----- |
| Recall@10                 | 0.944 |
| MRR                       | 0.917 |
| Citation hit rate (top 3) | 0.944 |

One case (`where do admins review held payments`) misses at k=10 - reported
honestly rather than tuned away. Graph RAG is not assumed to beat hybrid; the
golden set is what decides, exactly as in the reference project.

## Agent integration

`apps/harness/agent/tools/search_trustpay_knowledge.ts` signs a request to
`/api/agent/internal/knowledge` with `HARNESS_INTERNAL_AUTH_SECRET`
(HMAC-SHA256 over `timestamp\nPOST\npath\nbody`, five-minute window) and returns
ranked passages with citation ids. The web app owns the database and Neo4j
credentials; the harness never sees them. `TRUSTPAY_APP_ORIGIN` selects the app
origin (default `http://localhost:3000`).

## What is intentionally simplified

- Exact cosine scan instead of pgvector HNSW (the corpus is small; the SQL is
  swappable).
- The candidate/publication approval workflow is represented by the lifecycle
  gate and artifact verification, not by a separate human-approval artifact;
  all served records are deterministic projections of committed content.
- Multi-hop chain templates and the full twelve-verdict reasoning vocabulary
  from the reference are not ported; the answer layer is the harness agent plus
  a citation-checked extractive fallback.
