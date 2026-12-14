/**
 * trustpay-kg-v1: the served knowledge-graph schema.
 *
 * The graph is a derived projection of the committed knowledge corpus and the
 * curated seed ontology. Postgres and the Markdown files remain the source of
 * truth: deleting Neo4j loses no fact, and the next build restores it.
 *
 * Every node and edge carries a three-field lifecycle gate. The reader matches
 * on all three (plus the schema version) and re-checks them in TypeScript after
 * the Cypher query returns.
 */

import { sha256Hex } from "../hash";

export const GRAPH_SCHEMA_VERSION = "trustpay-kg-v1" as const;
export const GRAPH_ENTITY_LABEL = "GraphEntity" as const;

export const GRAPH_NODE_LABELS = [
  "Product",
  "Capability",
  "PaymentMethod",
  "Role",
  "Workflow",
  "Status",
  "Concept",
  "DataEntity",
  "ApiRoute",
  "Service",
  "Document",
  "Source",
  "Evidence",
] as const;

export type GraphNodeLabel = (typeof GRAPH_NODE_LABELS)[number];

export const GRAPH_EDGE_TYPES = [
  "OFFERS",
  "IMPLEMENTED_BY",
  "EXPOSED_AT",
  "SUPPORTS",
  "AVAILABLE_TO",
  "REQUIRES",
  "HAS_STATUS",
  "TRANSITIONS_TO",
  "INVOLVES",
  "DEPENDS_ON",
  "DOCUMENTED_BY",
  "MENTIONS",
  "HAS_EVIDENCE",
  "PUBLISHED_BY",
] as const;

export type GraphEdgeType = (typeof GRAPH_EDGE_TYPES)[number];

export const GRAPH_ID_PREFIX: Record<GraphNodeLabel, string> = {
  Product: "product:",
  Capability: "capability:",
  PaymentMethod: "method:",
  Role: "role:",
  Workflow: "workflow:",
  Status: "status:",
  Concept: "concept:",
  DataEntity: "entity:",
  ApiRoute: "route:",
  Service: "service:",
  Document: "doc:",
  Source: "source:",
  Evidence: "ev:",
};

/** Properties each label must carry in addition to the common ones. */
export const GRAPH_REQUIRED_PROPERTIES: Record<GraphNodeLabel, readonly string[]> = {
  Product: ["productKey", "name", "category"],
  Capability: ["capabilityKey", "name"],
  PaymentMethod: ["methodKey", "name"],
  Role: ["roleKey", "name"],
  Workflow: ["workflowKey", "name"],
  Status: ["statusKey", "name"],
  Concept: ["conceptKey", "name"],
  DataEntity: ["entityKey", "name"],
  ApiRoute: ["path", "namespace"],
  Service: ["serviceKey", "package"],
  Document: ["documentId", "title", "sourceIds"],
  Source: ["sourceId", "name", "authorityLevel"],
  Evidence: ["evidenceId", "artifactId", "chunkUid", "quote", "quoteSha256"],
};

export const GRAPH_COMMON_PROPERTIES = [
  "candidateClusterId",
  "label",
  "aliases",
  "publicationState",
  "reviewState",
  "observationState",
  "schemaVersion",
] as const;

export const GRAPH_COMMON_EDGE_PROPERTIES = [
  "publicationState",
  "reviewState",
  "observationState",
  "schemaVersion",
] as const;

/** Properties the writer owns; a builder may never set them. */
export const GRAPH_RESERVED_PROPERTIES = ["id", "buildId", "updatedAt"] as const;

type EntityLabel = Exclude<GraphNodeLabel, "Evidence">;

const ANY_ENTITY: readonly EntityLabel[] = [
  "Product",
  "Capability",
  "PaymentMethod",
  "Role",
  "Workflow",
  "Status",
  "Concept",
  "DataEntity",
  "ApiRoute",
  "Service",
  "Document",
  "Source",
];

export const GRAPH_EDGE_ENDPOINTS: Record<
  GraphEdgeType,
  { readonly from: readonly GraphNodeLabel[]; readonly to: readonly GraphNodeLabel[] }
> = {
  OFFERS: { from: ["Product"], to: ["Capability"] },
  IMPLEMENTED_BY: { from: ["Capability"], to: ["Service"] },
  EXPOSED_AT: { from: ["Capability"], to: ["ApiRoute"] },
  SUPPORTS: { from: ["Capability"], to: ["PaymentMethod"] },
  AVAILABLE_TO: { from: ["Capability"], to: ["Role"] },
  REQUIRES: { from: ["Capability"], to: ["Concept"] },
  HAS_STATUS: { from: ["Workflow"], to: ["Status"] },
  TRANSITIONS_TO: { from: ["Status"], to: ["Status"] },
  INVOLVES: { from: ["Workflow"], to: ["DataEntity"] },
  DEPENDS_ON: { from: ["Product", "Capability"], to: ["Product", "Concept", "Service"] },
  DOCUMENTED_BY: { from: ANY_ENTITY, to: ["Document"] },
  MENTIONS: { from: ["Document"], to: ANY_ENTITY },
  HAS_EVIDENCE: { from: ANY_ENTITY, to: ["Evidence"] },
  PUBLISHED_BY: { from: ["Document"], to: ["Source"] },
};

export type GraphPropertyValue = string | number | boolean | readonly string[] | readonly number[];
export type GraphProperties = Readonly<Record<string, GraphPropertyValue>>;

export interface GraphNode {
  readonly id: string;
  readonly label: GraphNodeLabel;
  readonly properties: GraphProperties;
}

export interface GraphEdge {
  readonly id: string;
  readonly type: GraphEdgeType;
  readonly from: string;
  readonly to: string;
  readonly properties: GraphProperties;
}

export interface GraphBatch {
  readonly schemaVersion: string;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
}

export const GRAPH_PUBLICATION_STATES = [
  "unpublished",
  "published",
  "superseded",
  "retracted",
] as const;
export const GRAPH_REVIEW_STATES = [
  "not_required",
  "pending",
  "approved",
  "rejected",
  "changes_requested",
] as const;
export const GRAPH_OBSERVATION_STATES = [
  "extracted",
  "schema_invalid",
  "evidence_invalid",
  "quarantined",
  "reviewed",
  "promoted",
  "rejected",
] as const;

export type GraphPublicationState = (typeof GRAPH_PUBLICATION_STATES)[number];
export type GraphReviewState = (typeof GRAPH_REVIEW_STATES)[number];
export type GraphObservationState = (typeof GRAPH_OBSERVATION_STATES)[number];

export interface GraphLifecycleFields {
  readonly publicationState?: unknown;
  readonly reviewState?: unknown;
  readonly observationState?: unknown;
}

/** The only lifecycle triple the reader serves. */
export const GRAPH_PUBLISHED_RECORD = {
  publicationState: "published",
  reviewState: "approved",
  observationState: "promoted",
} as const;

/** Lifecycle of a candidate that has not been reviewed or published. */
export const GRAPH_CANDIDATE_RECORD = {
  publicationState: "unpublished",
  reviewState: "pending",
  observationState: "quarantined",
} as const;

export function isPublishedGraphRecord(record: GraphLifecycleFields): boolean {
  return (
    record.publicationState === GRAPH_PUBLISHED_RECORD.publicationState &&
    record.reviewState === GRAPH_PUBLISHED_RECORD.reviewState &&
    record.observationState === GRAPH_PUBLISHED_RECORD.observationState
  );
}

export interface GraphValidationIssue {
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

export interface GraphValidationOptions {
  /** Require the exact published triple on every node and edge. */
  readonly exactLifecycle?: boolean;
}

export interface GraphValidationResult {
  readonly ok: boolean;
  readonly errors: readonly GraphValidationIssue[];
  readonly warnings: readonly GraphValidationIssue[];
}

export function isGraphNodeLabel(value: string): value is GraphNodeLabel {
  return (GRAPH_NODE_LABELS as readonly string[]).includes(value);
}

export function isGraphEdgeType(value: string): value is GraphEdgeType {
  return (GRAPH_EDGE_TYPES as readonly string[]).includes(value);
}

function isMissing(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

function checkLifecycle(
  properties: GraphProperties,
  path: string,
  exact: boolean,
  errors: GraphValidationIssue[],
): void {
  for (const field of ["publicationState", "reviewState", "observationState"] as const) {
    const value = properties[field];
    if (isMissing(value)) {
      errors.push({ code: "missing-property", path, message: `${path} is missing ${field}` });
      continue;
    }
    const allowed =
      field === "publicationState"
        ? (GRAPH_PUBLICATION_STATES as readonly unknown[])
        : field === "reviewState"
          ? (GRAPH_REVIEW_STATES as readonly unknown[])
          : (GRAPH_OBSERVATION_STATES as readonly unknown[]);
    if (!allowed.includes(value)) {
      errors.push({
        code: "invalid-lifecycle-value",
        path,
        message: `${path} has invalid ${field}: ${String(value)}`,
      });
    }
  }
  if (exact && !isPublishedGraphRecord(properties)) {
    errors.push({
      code: "lifecycle-mismatch",
      path,
      message: `${path} is not published/approved/promoted`,
    });
  }
}

export function validateGraphBatch(
  batch: GraphBatch,
  options: GraphValidationOptions = {},
): GraphValidationResult {
  const exact = options.exactLifecycle ?? false;
  const errors: GraphValidationIssue[] = [];
  const warnings: GraphValidationIssue[] = [];
  const nodeById = new Map<string, GraphNode>();

  if (batch.schemaVersion !== GRAPH_SCHEMA_VERSION) {
    errors.push({
      code: "schema-version-mismatch",
      path: "schemaVersion",
      message: `expected ${GRAPH_SCHEMA_VERSION}, got ${batch.schemaVersion}`,
    });
  }

  batch.nodes.forEach((node, index) => {
    const path = `nodes[${index}]`;
    if (!isGraphNodeLabel(node.label)) {
      errors.push({ code: "unknown-label", path, message: `unknown label ${node.label}` });
      return;
    }
    if (!node.id.startsWith(GRAPH_ID_PREFIX[node.label])) {
      errors.push({
        code: "invalid-id",
        path,
        message: `${node.id} does not use prefix ${GRAPH_ID_PREFIX[node.label]}`,
      });
    }
    if (nodeById.has(node.id)) {
      errors.push({ code: "duplicate-node", path, message: `duplicate node ${node.id}` });
    } else {
      nodeById.set(node.id, node);
    }
    for (const property of GRAPH_COMMON_PROPERTIES) {
      if (isMissing(node.properties[property])) {
        errors.push({
          code: "missing-property",
          path,
          message: `${node.id} is missing ${property}`,
        });
      }
    }
    for (const property of GRAPH_REQUIRED_PROPERTIES[node.label]) {
      if (isMissing(node.properties[property])) {
        errors.push({
          code: "missing-property",
          path,
          message: `${node.id} is missing ${property}`,
        });
      }
    }
    if (node.properties.candidateClusterId !== node.id) {
      errors.push({
        code: "candidate-id-mismatch",
        path,
        message: `${node.id} candidateClusterId must equal id`,
      });
    }
    if (node.properties.schemaVersion !== GRAPH_SCHEMA_VERSION) {
      errors.push({
        code: "schema-version-mismatch",
        path,
        message: `${node.id} carries the wrong schemaVersion`,
      });
    }
    for (const property of GRAPH_RESERVED_PROPERTIES) {
      if (node.properties[property] !== undefined) {
        errors.push({
          code: "reserved-property",
          path,
          message: `${node.id} must not set ${property}`,
        });
      }
    }
    checkLifecycle(node.properties, node.id, exact, errors);
  });

  const edgeIds = new Set<string>();
  batch.edges.forEach((edge, index) => {
    const path = `edges[${index}]`;
    if (!isGraphEdgeType(edge.type)) {
      errors.push({ code: "unknown-edge-type", path, message: `unknown edge type ${edge.type}` });
      return;
    }
    if (edgeIds.has(edge.id)) {
      errors.push({ code: "duplicate-edge", path, message: `duplicate edge ${edge.id}` });
    }
    edgeIds.add(edge.id);
    const from = nodeById.get(edge.from);
    const to = nodeById.get(edge.to);
    if (!from || !to) {
      errors.push({
        code: "missing-endpoint",
        path,
        message: `${edge.type} ${edge.id} references a missing node`,
      });
    } else {
      const endpoints = GRAPH_EDGE_ENDPOINTS[edge.type];
      if (!endpoints.from.includes(from.label) || !endpoints.to.includes(to.label)) {
        errors.push({
          code: "invalid-endpoint",
          path,
          message: `${edge.type} cannot connect ${from.label} -> ${to.label}`,
        });
      }
      if (from.id === to.id) {
        errors.push({ code: "self-loop", path, message: `${edge.type} is a self-loop` });
      }
    }
    for (const property of GRAPH_COMMON_EDGE_PROPERTIES) {
      if (isMissing(edge.properties[property])) {
        errors.push({
          code: "missing-edge-property",
          path,
          message: `${edge.id} is missing ${property}`,
        });
      }
    }
    if (edge.properties.schemaVersion !== GRAPH_SCHEMA_VERSION) {
      errors.push({
        code: "schema-version-mismatch",
        path,
        message: `${edge.id} carries the wrong schemaVersion`,
      });
    }
    checkLifecycle(edge.properties, edge.id, exact, errors);
  });

  return { ok: errors.length === 0, errors, warnings };
}

export interface GraphCounts {
  readonly nodes: number;
  readonly edges: number;
  readonly nodesByLabel: Readonly<Record<string, number>>;
  readonly edgesByType: Readonly<Record<string, number>>;
}

export function countGraphBatch(batch: GraphBatch): GraphCounts {
  const nodesByLabel: Record<string, number> = {};
  const edgesByType: Record<string, number> = {};
  for (const node of batch.nodes) nodesByLabel[node.label] = (nodesByLabel[node.label] ?? 0) + 1;
  for (const edge of batch.edges) edgesByType[edge.type] = (edgesByType[edge.type] ?? 0) + 1;
  return {
    nodes: batch.nodes.length,
    edges: batch.edges.length,
    nodesByLabel,
    edgesByType,
  };
}

/**
 * Frozen content address. The serialization is a compatibility contract: do
 * not reorder fields or "improve" it without rebuilding every artifact.
 */
export function computeGraphBuildId(batch: GraphBatch): string {
  return `kgb_${hashJson({ schemaVersion: batch.schemaVersion, nodes: batch.nodes, edges: batch.edges }).slice(0, 32)}`;
}

function hashJson(value: unknown): string {
  return sha256Hex(JSON.stringify(value));
}

export function graphArtifactSha256(value: unknown): string {
  return hashJson(value);
}
