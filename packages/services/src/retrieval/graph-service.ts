import "server-only";

import {
  GRAPH_NODE_LABELS,
  computeGraphBuildId,
  countGraphBatch,
  graphArtifactSha256,
  isGraphEdgeType,
  isGraphNodeLabel,
  validateGraphBatch,
  buildTrustpayGraph,
  type EntityNodeLabel,
  type GraphSeedEntity,
  type GraphSeedRelationship,
} from "@repo/modules/retrieval";
import type { GraphApplyPlan, GraphArtifact, GraphManifest, GraphVerifyReport } from "./contracts";
import { RetrievalError } from "./errors";
import type { KnowledgeGraphService, KnowledgeGraphServiceDependencies } from "./ports";

export const GRAPH_ARTIFACT_SCHEMA_VERSION = "trustpay-graph-artifact-v1" as const;
export const GRAPH_ARTIFACT_FILE = "trustpay-graph.json" as const;

const NON_SEEDABLE_LABELS = new Set(["Document", "Source", "Evidence"]);

function invalid(message: string, meta?: Record<string, unknown>): RetrievalError {
  return new RetrievalError("RETRIEVAL_ARTIFACT_INVALID", message, { meta });
}

function assertArtifactConsistency(artifact: GraphArtifact, manifest: GraphManifest): string {
  if (artifact.schemaVersion !== GRAPH_ARTIFACT_SCHEMA_VERSION) {
    throw invalid(`unsupported graph artifact schema: ${artifact.schemaVersion}`);
  }
  const sha = graphArtifactSha256(artifact);
  if (sha !== manifest.artifactSha256) {
    throw invalid("graph artifact checksum does not match its manifest");
  }
  const buildId = computeGraphBuildId(artifact.batch);
  if (buildId !== artifact.buildId || buildId !== manifest.buildId) {
    throw invalid("graph artifact buildId does not match its content or manifest");
  }
  const validation = validateGraphBatch(artifact.batch, { exactLifecycle: true });
  if (!validation.ok) {
    throw invalid("graph artifact failed batch validation", {
      errors: validation.errors.slice(0, 10),
    });
  }
  return buildId;
}

function compareCounts(
  expected: ReturnType<typeof countGraphBatch>,
  actual: ReturnType<typeof countGraphBatch>,
): string[] {
  const mismatches: string[] = [];
  if (expected.nodes !== actual.nodes) {
    mismatches.push(`node count: expected ${expected.nodes}, got ${actual.nodes}`);
  }
  if (expected.edges !== actual.edges) {
    mismatches.push(`edge count: expected ${expected.edges}, got ${actual.edges}`);
  }
  for (const [label, count] of Object.entries(expected.nodesByLabel)) {
    if ((actual.nodesByLabel[label] ?? 0) !== count) {
      mismatches.push(`nodes ${label}: expected ${count}, got ${actual.nodesByLabel[label] ?? 0}`);
    }
  }
  for (const [type, count] of Object.entries(expected.edgesByType)) {
    if ((actual.edgesByType[type] ?? 0) !== count) {
      mismatches.push(`edges ${type}: expected ${count}, got ${actual.edgesByType[type] ?? 0}`);
    }
  }
  return mismatches;
}

export function createKnowledgeGraphService(
  deps: KnowledgeGraphServiceDependencies,
): KnowledgeGraphService {
  const now = deps.now ?? (() => new Date());

  async function build(): Promise<{ artifact: GraphArtifact; manifest: GraphManifest }> {
    const [documents, seed] = await Promise.all([
      deps.corpus.listDocumentsWithChunks(),
      deps.seed.load(),
    ]);

    const entities: GraphSeedEntity[] = seed.entities.map((entity) => {
      if (!isGraphNodeLabel(entity.label)) {
        throw invalid(`unknown seed node label: ${entity.label}`);
      }
      if (NON_SEEDABLE_LABELS.has(entity.label)) {
        throw invalid(`${entity.label} nodes are produced by the builder, not seeded`);
      }
      return { ...entity, label: entity.label as EntityNodeLabel };
    });
    const relationships: GraphSeedRelationship[] = seed.relationships.map((relationship) => {
      if (!isGraphEdgeType(relationship.type)) {
        throw invalid(`unknown seed edge type: ${relationship.type}`);
      }
      return { ...relationship, type: relationship.type };
    });

    const result = buildTrustpayGraph({
      entities,
      relationships,
      documents,
      sources: seed.sources,
    });
    const validation = validateGraphBatch(result.batch, { exactLifecycle: true });
    if (!validation.ok) {
      throw invalid("built graph failed validation", { errors: validation.errors.slice(0, 10) });
    }

    const generatedAt = now().toISOString();
    const artifact: GraphArtifact = {
      schemaVersion: GRAPH_ARTIFACT_SCHEMA_VERSION,
      buildId: result.buildId,
      generatedAt,
      batch: result.batch,
      report: result.report,
    };
    const manifest: GraphManifest = {
      schemaVersion: 1,
      artifact: GRAPH_ARTIFACT_FILE,
      artifactSha256: graphArtifactSha256(artifact),
      buildId: result.buildId,
      generatedAt,
      counts: result.report.counts,
    };
    await deps.artifacts.writeArtifact(artifact);
    await deps.artifacts.writeManifest(manifest);
    return { artifact, manifest };
  }

  async function apply(options?: { apply?: boolean }): Promise<GraphApplyPlan> {
    const [artifact, manifest] = await Promise.all([
      deps.artifacts.readArtifact(),
      deps.artifacts.readManifest(),
    ]);
    const buildId = assertArtifactConsistency(artifact, manifest);
    const plan: GraphApplyPlan = {
      buildId,
      applied: false,
      nodes: artifact.batch.nodes.length,
      edges: artifact.batch.edges.length,
    };
    if (!options?.apply) return plan;

    await deps.store.ensureSchema();
    const written = await deps.store.applyBatch(artifact.batch, buildId);
    await deps.store.deleteOtherBuilds(buildId);
    return { ...plan, applied: true, nodes: written.nodes, edges: written.edges };
  }

  async function verify(): Promise<GraphVerifyReport> {
    const [artifact, manifest] = await Promise.all([
      deps.artifacts.readArtifact(),
      deps.artifacts.readManifest(),
    ]);
    const buildId = assertArtifactConsistency(artifact, manifest);
    const expected = countGraphBatch(artifact.batch);
    const actual = await deps.store.readBuildCounts(buildId);
    const lifecycleViolations = await deps.store.readLifecycleViolations(buildId);
    const mismatches = actual
      ? compareCounts(expected, actual)
      : ["graph build not found in store"];
    if (lifecycleViolations > 0) {
      mismatches.push(`${lifecycleViolations} records violate the published lifecycle gate`);
    }
    const coverageWarnings = artifact.report.warnings.map(
      (warning) => `${warning.code}: ${warning.message}`,
    );
    return {
      ok: mismatches.length === 0,
      buildId,
      expected,
      actual,
      lifecycleViolations,
      mismatches,
      coverageWarnings,
    };
  }

  return { build, apply, verify };
}

export function graphNodeLabels(): readonly string[] {
  return GRAPH_NODE_LABELS;
}
