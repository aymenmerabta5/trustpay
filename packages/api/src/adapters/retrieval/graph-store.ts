/**
 * Neo4j implementation of the knowledge-graph store port.
 *
 * The store only ever holds a derived projection: `deleteOtherBuilds` removes
 * every record from a previous build, so a rebuild from the committed corpus
 * restores the exact same graph.
 */

import {
  GRAPH_PUBLISHED_RECORD,
  GRAPH_SCHEMA_VERSION,
  type GraphBatch,
  type GraphCounts,
} from "@repo/modules/retrieval";
import { RetrievalError, type GraphStorePort } from "@repo/services/retrieval";
import type { Neo4jHttpClient } from "./neo4j-http";

const CONSTRAINTS = [
  "CREATE CONSTRAINT graph_entity_id IF NOT EXISTS FOR (n:GraphEntity) REQUIRE n.candidateClusterId IS UNIQUE",
  "CREATE CONSTRAINT graph_source_id IF NOT EXISTS FOR (n:Source) REQUIRE n.sourceId IS UNIQUE",
  "CREATE CONSTRAINT graph_document_id IF NOT EXISTS FOR (n:Document) REQUIRE n.documentId IS UNIQUE",
  "CREATE CONSTRAINT graph_evidence_id IF NOT EXISTS FOR (n:Evidence) REQUIRE n.evidenceId IS UNIQUE",
  "CREATE CONSTRAINT graph_build_id IF NOT EXISTS FOR (n:GraphBuild) REQUIRE n.buildId IS UNIQUE",
] as const;

const PUBLISHED = GRAPH_PUBLISHED_RECORD;

export function createNeo4jGraphStore(client: Neo4jHttpClient): GraphStorePort {
  return {
    async ensureSchema() {
      for (const constraint of CONSTRAINTS) {
        await client.run(constraint);
      }
    },

    async applyBatch(
      batch: GraphBatch,
      buildId: string,
    ): Promise<{ nodes: number; edges: number }> {
      const now = new Date().toISOString();
      const nodesByLabel = new Map<string, { id: string; properties: Record<string, unknown> }[]>();
      for (const node of batch.nodes) {
        const rows = nodesByLabel.get(node.label) ?? [];
        rows.push({ id: node.id, properties: { ...node.properties } });
        nodesByLabel.set(node.label, rows);
      }
      for (const [label, rows] of [...nodesByLabel].sort(([a], [b]) => a.localeCompare(b))) {
        if (!/^[A-Za-z]+$/.test(label)) throw new Error(`unsafe node label: ${label}`);
        await client.run(
          `UNWIND $rows AS row
           MERGE (n:GraphEntity {candidateClusterId: row.id})
           SET n += row.properties, n:${label}, n.buildId = $buildId, n.updatedAt = $now`,
          { rows, buildId, now },
        );
      }

      const edgesByType = new Map<
        string,
        { id: string; from: string; to: string; properties: Record<string, unknown> }[]
      >();
      for (const edge of batch.edges) {
        const rows = edgesByType.get(edge.type) ?? [];
        rows.push({
          id: edge.id,
          from: edge.from,
          to: edge.to,
          properties: { ...edge.properties },
        });
        edgesByType.set(edge.type, rows);
      }
      for (const [type, rows] of [...edgesByType].sort(([a], [b]) => a.localeCompare(b))) {
        if (!/^[A-Z_]+$/.test(type)) throw new Error(`unsafe edge type: ${type}`);
        await client.run(
          `UNWIND $rows AS row
           MATCH (a:GraphEntity {candidateClusterId: row.from})
           MATCH (b:GraphEntity {candidateClusterId: row.to})
           MERGE (a)-[r:${type} {relationshipId: row.id}]->(b)
           SET r += row.properties, r.buildId = $buildId`,
          { rows, buildId },
        );
      }

      await client.run(
        `MERGE (build:GraphBuild {buildId: $buildId})
         SET build.appliedAt = $now, build.schemaVersion = $schemaVersion,
             build.nodeCount = $nodes, build.edgeCount = $edges`,
        {
          buildId,
          now,
          schemaVersion: GRAPH_SCHEMA_VERSION,
          nodes: batch.nodes.length,
          edges: batch.edges.length,
        },
      );
      return { nodes: batch.nodes.length, edges: batch.edges.length };
    },

    async deleteOtherBuilds(buildId: string) {
      await client.run(
        "MATCH ()-[r]->() WHERE r.buildId IS NOT NULL AND r.buildId <> $buildId DELETE r",
        { buildId },
      );
      await client.run(
        "MATCH (n:GraphEntity) WHERE n.buildId IS NOT NULL AND n.buildId <> $buildId DETACH DELETE n",
        { buildId },
      );
      await client.run("MATCH (b:GraphBuild) WHERE b.buildId <> $buildId DELETE b", { buildId });
    },

    async readBuildCounts(buildId: string): Promise<GraphCounts | null> {
      const nodeRows = await client.run<{ labels: unknown; count: unknown }>(
        `MATCH (n:GraphEntity) WHERE n.buildId = $buildId
         RETURN labels(n) AS labels, count(*) AS count`,
        { buildId },
      );
      const edgeRows = await client.run<{ type: unknown; count: unknown }>(
        `MATCH ()-[r]->() WHERE r.buildId = $buildId
         RETURN type(r) AS type, count(*) AS count`,
        { buildId },
      );
      if (nodeRows.length === 0) return null;
      const nodesByLabel: Record<string, number> = {};
      const edgesByType: Record<string, number> = {};
      let nodes = 0;
      let edges = 0;
      for (const row of nodeRows) {
        const labels = Array.isArray(row.labels)
          ? row.labels.filter((label): label is string => typeof label === "string")
          : [];
        const label = labels.find((value) => value !== "GraphEntity") ?? "GraphEntity";
        const count = Number(row.count);
        nodesByLabel[label] = (nodesByLabel[label] ?? 0) + count;
        nodes += count;
      }
      for (const row of edgeRows) {
        if (typeof row.type !== "string") continue;
        const count = Number(row.count);
        edgesByType[row.type] = (edgesByType[row.type] ?? 0) + count;
        edges += count;
      }
      return { nodes, edges, nodesByLabel, edgesByType };
    },

    async readLifecycleViolations(buildId: string): Promise<number> {
      const nodeRows = await client.run<{ count: unknown }>(
        `MATCH (n:GraphEntity)
         WHERE n.buildId = $buildId AND NOT (
           n.publicationState = $published AND
           n.reviewState = $approved AND
           n.observationState = $promoted)
         RETURN count(n) AS count`,
        {
          buildId,
          published: PUBLISHED.publicationState,
          approved: PUBLISHED.reviewState,
          promoted: PUBLISHED.observationState,
        },
      );
      const edgeRows = await client.run<{ count: unknown }>(
        `MATCH ()-[r]->()
         WHERE r.buildId = $buildId AND NOT (
           r.publicationState = $published AND
           r.reviewState = $approved AND
           r.observationState = $promoted)
         RETURN count(r) AS count`,
        {
          buildId,
          published: PUBLISHED.publicationState,
          approved: PUBLISHED.reviewState,
          promoted: PUBLISHED.observationState,
        },
      );
      return Number(nodeRows[0]?.count ?? 0) + Number(edgeRows[0]?.count ?? 0);
    },

    async isAvailable(): Promise<boolean> {
      try {
        await client.run("RETURN 1 AS ok");
        return true;
      } catch {
        return false;
      }
    },
  };
}

/** Store used when Neo4j is not configured: reads are empty, writes fail loudly. */
export function createUnavailableGraphStore(): GraphStorePort {
  const unavailable = async (): Promise<never> => {
    throw new RetrievalError(
      "RETRIEVAL_GRAPH_UNAVAILABLE",
      "Neo4j is not configured; set NEO4J_HTTP_URL, NEO4J_USER and NEO4J_PASSWORD",
    );
  };
  return {
    ensureSchema: unavailable,
    applyBatch: unavailable,
    deleteOtherBuilds: unavailable,
    readBuildCounts: async () => null,
    readLifecycleViolations: unavailable,
    isAvailable: async () => false,
  };
}
