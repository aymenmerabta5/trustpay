/**
 * Graph retrieval arm.
 *
 * Resolves query terms to published `GraphEntity` nodes (label/alias
 * containment), expands one hop, verifies the lifecycle gate again in
 * TypeScript, then bridges graph facts back to existing chunks through exact
 * evidence quotes and artifact anchors.
 *
 * Any graph failure is caught by the retrieval service and degrades to the
 * hybrid arms.
 */

import {
  GRAPH_PUBLISHED_RECORD,
  GRAPH_SCHEMA_VERSION,
  isPublishedGraphRecord,
  isStopword,
  type GraphLifecycleFields,
} from "@repo/modules/retrieval";
import type {
  GraphRetrievalInput,
  GraphRetrievalOutcome,
  GraphRetrievalPort,
  RankedCandidate,
  RetrievalFilter,
} from "@repo/services/retrieval";
import type { RetrievalBridgePort } from "./postgres";
import type { Neo4jHttpClient } from "./neo4j-http";
import type { RetrievalConfig } from "./config";

interface EntityRow {
  seed: GraphEntityProjection | null;
  neighbors: (GraphEntityProjection | null)[];
}

interface GraphEntityProjection {
  candidateClusterId?: unknown;
  label?: unknown;
  aliases?: unknown;
  aliasKeys?: unknown;
  artifactIds?: unknown;
  publicationState?: unknown;
  reviewState?: unknown;
  observationState?: unknown;
  schemaVersion?: unknown;
}

interface EvidenceRow {
  entityId: unknown;
  artifactId: unknown;
  quote: unknown;
  chunkUid: unknown;
  sectionCode: unknown;
  publicationState?: unknown;
  reviewState?: unknown;
  observationState?: unknown;
  schemaVersion?: unknown;
  relationshipPublicationState?: unknown;
  relationshipReviewState?: unknown;
  relationshipObservationState?: unknown;
}

const PUBLISHED = GRAPH_PUBLISHED_RECORD;
const SCHEMA = GRAPH_SCHEMA_VERSION;

const ENTITY_QUERY = `
MATCH (seed:GraphEntity)
WHERE seed.publicationState = $published
  AND seed.reviewState = $approved
  AND seed.observationState = $promoted
  AND seed.schemaVersion = $schemaVersion
  AND ANY(key IN coalesce(seed.aliasKeys, []) WHERE ANY(term IN $terms WHERE key CONTAINS term))
WITH seed
ORDER BY size([term IN $terms WHERE ANY(key IN coalesce(seed.aliasKeys, []) WHERE key CONTAINS term)]) DESC,
         seed.candidateClusterId
LIMIT $entityLimit
OPTIONAL MATCH (seed)-[rel]-(neighbor:GraphEntity)
WHERE neighbor IS NULL OR (
  neighbor.publicationState = $published
  AND neighbor.reviewState = $approved
  AND neighbor.observationState = $promoted
  AND neighbor.schemaVersion = $schemaVersion
  AND rel.publicationState = $published
  AND rel.reviewState = $approved
  AND rel.observationState = $promoted
)
RETURN seed { .candidateClusterId, .label, .aliases, .aliasKeys, .artifactIds,
              .publicationState, .reviewState, .observationState, .schemaVersion } AS seed,
       collect(DISTINCT neighbor { .candidateClusterId, .artifactIds, .publicationState,
                                   .reviewState, .observationState, .schemaVersion }) AS neighbors
`;

const EVIDENCE_QUERY = `
MATCH (entity:GraphEntity)-[relationship:HAS_EVIDENCE]->(evidence:Evidence)
WHERE entity.candidateClusterId IN $entityIds
  AND entity.publicationState = $published
  AND entity.reviewState = $approved
  AND entity.observationState = $promoted
  AND entity.schemaVersion = $schemaVersion
  AND evidence.publicationState = $published
  AND evidence.reviewState = $approved
  AND evidence.observationState = $promoted
  AND evidence.schemaVersion = $schemaVersion
  AND relationship.publicationState = $published
  AND relationship.reviewState = $approved
  AND relationship.observationState = $promoted
RETURN entity.candidateClusterId AS entityId,
       evidence.artifactId AS artifactId,
       evidence.quote AS quote,
       evidence.chunkUid AS chunkUid,
       evidence.sectionCode AS sectionCode,
       evidence.publicationState AS publicationState,
       evidence.reviewState AS reviewState,
       evidence.observationState AS observationState,
       evidence.schemaVersion AS schemaVersion,
       relationship.publicationState AS relationshipPublicationState,
       relationship.reviewState AS relationshipReviewState,
       relationship.observationState AS relationshipObservationState
LIMIT $evidenceLimit
`;

const BUILD_QUERY = `
MATCH (build:GraphBuild)
RETURN build.buildId AS buildId
ORDER BY build.appliedAt DESC
LIMIT 1
`;

function graphMatchTerms(terms: readonly string[]): string[] {
  return [...new Set(terms)]
    .map((term) => term.trim().toLowerCase())
    .filter((term) => term.length >= 2 && /[\p{L}\p{N}]/u.test(term) && !isStopword(term));
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function publishedEntity(value: GraphEntityProjection | null): value is GraphEntityProjection & {
  candidateClusterId: string;
} {
  return (
    value !== null &&
    typeof value.candidateClusterId === "string" &&
    value.schemaVersion === SCHEMA &&
    isPublishedGraphRecord(value as GraphLifecycleFields)
  );
}

function mergeRanked(candidates: readonly RankedCandidate[], limit: number): RankedCandidate[] {
  const best = new Map<string, number>();
  for (const candidate of candidates) {
    if (!Number.isFinite(candidate.score)) continue;
    best.set(
      candidate.chunkId,
      Math.max(best.get(candidate.chunkId) ?? -Infinity, candidate.score),
    );
  }
  return [...best.entries()]
    .sort(
      ([leftId, leftScore], [rightId, rightScore]) =>
        rightScore - leftScore || leftId.localeCompare(rightId),
    )
    .slice(0, limit)
    .map(([chunkId, score], index) => ({ chunkId, score, rank: index + 1 }));
}

export function createNeo4jGraphRetrieval(options: {
  readonly client: Neo4jHttpClient;
  readonly bridge: RetrievalBridgePort;
  readonly embeddingModel: string;
  readonly config: RetrievalConfig["graph"];
}): GraphRetrievalPort {
  const { client, bridge, embeddingModel, config } = options;

  return {
    async search(input: GraphRetrievalInput): Promise<GraphRetrievalOutcome> {
      const terms = graphMatchTerms(input.terms);
      if (terms.length === 0) return { candidates: [], buildId: null };

      const rows = await client.run<EntityRow>(ENTITY_QUERY, {
        terms,
        published: PUBLISHED.publicationState,
        approved: PUBLISHED.reviewState,
        promoted: PUBLISHED.observationState,
        schemaVersion: SCHEMA,
        entityLimit: config.entityLimit,
      });

      const scores = new Map<string, number>();
      const artifactIds = new Set<string>();
      for (const row of rows) {
        if (!publishedEntity(row.seed)) continue;
        const aliasKeys = stringArray(row.seed.aliasKeys);
        const matched = terms.filter((term) => aliasKeys.some((key) => key.includes(term))).length;
        const score = terms.length > 0 ? matched / terms.length : 0;
        if (score <= 0) continue;
        scores.set(
          row.seed.candidateClusterId,
          Math.max(scores.get(row.seed.candidateClusterId) ?? 0, score),
        );
        for (const artifactId of stringArray(row.seed.artifactIds)) artifactIds.add(artifactId);
        for (const neighbor of (row.neighbors ?? []).slice(0, config.neighborLimit)) {
          if (!publishedEntity(neighbor)) continue;
          scores.set(
            neighbor.candidateClusterId,
            Math.max(scores.get(neighbor.candidateClusterId) ?? 0, score * 0.5),
          );
          for (const artifactId of stringArray(neighbor.artifactIds)) artifactIds.add(artifactId);
        }
      }

      if (scores.size === 0) return { candidates: [], buildId: null };
      const rankedEntities = [...scores.entries()]
        .sort(
          ([leftId, leftScore], [rightId, rightScore]) =>
            rightScore - leftScore || leftId.localeCompare(rightId),
        )
        .slice(0, config.entityLimit);
      const entityIds = rankedEntities.map(([entityId]) => entityId);

      const [evidenceRows, buildRows] = await Promise.all([
        client.run<EvidenceRow>(EVIDENCE_QUERY, {
          entityIds,
          published: PUBLISHED.publicationState,
          approved: PUBLISHED.reviewState,
          promoted: PUBLISHED.observationState,
          schemaVersion: SCHEMA,
          evidenceLimit: config.evidenceLimit,
        }),
        client.run<{ buildId: unknown }>(BUILD_QUERY, {}).catch(() => []),
      ]);

      const quotes: { artifactId: string; quote: string; score: number }[] = [];
      for (const row of evidenceRows) {
        if (
          typeof row.entityId !== "string" ||
          typeof row.artifactId !== "string" ||
          typeof row.quote !== "string" ||
          row.quote.length === 0 ||
          row.schemaVersion !== SCHEMA ||
          !isPublishedGraphRecord({
            publicationState: row.publicationState,
            reviewState: row.reviewState,
            observationState: row.observationState,
          }) ||
          !isPublishedGraphRecord({
            publicationState: row.relationshipPublicationState,
            reviewState: row.relationshipReviewState,
            observationState: row.relationshipObservationState,
          })
        ) {
          continue;
        }
        quotes.push({
          artifactId: row.artifactId,
          quote: row.quote,
          score: scores.get(row.entityId) ?? 0,
        });
      }

      const filter: RetrievalFilter = input.filter;
      const [evidenceChunks, anchorChunks] = await Promise.all([
        bridge.findChunksByEvidence({
          quotes,
          model: embeddingModel,
          limit: config.candidateLimit,
          filter,
        }),
        bridge.findChunksByAnchors({
          artifactIds: [...artifactIds].sort(),
          entityIds,
          terms,
          model: embeddingModel,
          limit: config.candidateLimit,
          filter,
        }),
      ]);

      const candidates = mergeRanked([...evidenceChunks, ...anchorChunks], config.candidateLimit);
      const buildId =
        buildRows[0] && typeof buildRows[0].buildId === "string" ? buildRows[0].buildId : null;
      return { candidates, buildId };
    },
  };
}
