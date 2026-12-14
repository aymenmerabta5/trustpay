/**
 * Deterministic trustpay knowledge-graph builder.
 *
 * Inputs are the curated seed ontology (entities + relationships) and the
 * committed knowledge corpus (documents + already-chunked text). Output is a
 * content-addressed `GraphBatch` where every record carries the published
 * lifecycle triple.
 *
 * There is no model and no network access in this file: the same input always
 * produces the same artifact, byte for byte.
 */

import { foldText } from "../tokenize";
import { sha256Hex } from "../hash";
import {
  GRAPH_ENTITY_LABEL,
  GRAPH_PUBLISHED_RECORD,
  GRAPH_SCHEMA_VERSION,
  computeGraphBuildId,
  countGraphBatch,
  type GraphBatch,
  type GraphCounts,
  type GraphEdge,
  type GraphEdgeType,
  type GraphNode,
  type GraphNodeLabel,
  type GraphProperties,
  type GraphPropertyValue,
} from "./schema";

export type EntityNodeLabel = Exclude<GraphNodeLabel, "Evidence">;

export interface GraphSeedEntity {
  readonly id: string;
  readonly label: EntityNodeLabel;
  readonly name: string;
  readonly aliases?: readonly string[];
  readonly properties?: Readonly<Record<string, GraphPropertyValue>>;
}

export interface GraphSeedRelationship {
  readonly type: GraphEdgeType;
  readonly from: string;
  readonly to: string;
  /** Distinguishes parallel edges of the same type between the same pair. */
  readonly key?: string;
  readonly properties?: Readonly<Record<string, GraphPropertyValue>>;
}

export interface KnowledgeChunkInput {
  readonly chunkId: string;
  readonly chunkUid: string;
  readonly sectionCode: string;
  readonly content: string;
}

export interface KnowledgeDocumentInput {
  readonly artifactId: string;
  readonly documentId: string;
  readonly title: string;
  readonly sourceId: string;
  readonly sourceName: string;
  readonly documentType: string;
  readonly language: string;
  readonly authorityLevel?: number;
  /** Entities this document is explicitly about (authored front matter). */
  readonly entityIds?: readonly string[];
  readonly chunks: readonly KnowledgeChunkInput[];
}

export interface KnowledgeSourceInput {
  readonly sourceId: string;
  readonly name: string;
  readonly authorityLevel: number;
}

export interface BuildTrustpayGraphInput {
  readonly entities: readonly GraphSeedEntity[];
  readonly relationships: readonly GraphSeedRelationship[];
  readonly documents: readonly KnowledgeDocumentInput[];
  readonly sources?: readonly KnowledgeSourceInput[];
}

export interface GraphBuildWarning {
  readonly code: string;
  readonly message: string;
}

export interface TrustpayGraphReport {
  readonly counts: GraphCounts;
  readonly entityCount: number;
  readonly documentCount: number;
  readonly mentionEdges: number;
  readonly evidenceNodes: number;
  readonly warnings: readonly GraphBuildWarning[];
}

export interface TrustpayGraphResult {
  readonly batch: GraphBatch;
  readonly buildId: string;
  readonly report: TrustpayGraphReport;
}

const MIN_ALIAS_LENGTH = 3;

const EVIDENCE_QUOTE_MAX_CHARS = 300;

const KEY_PROPERTY: Partial<Record<EntityNodeLabel, string>> = {
  Product: "productKey",
  Capability: "capabilityKey",
  PaymentMethod: "methodKey",
  Role: "roleKey",
  Workflow: "workflowKey",
  Status: "statusKey",
  Concept: "conceptKey",
  DataEntity: "entityKey",
  Service: "serviceKey",
};

function commonNodeProperties(
  id: string,
  label: string,
  aliases: readonly string[],
): Record<string, GraphPropertyValue> {
  const cleaned = [...new Set(aliases.map((alias) => alias.trim()).filter(Boolean))].sort();
  return {
    candidateClusterId: id,
    label,
    aliases: cleaned,
    // Pre-folded search surface: Neo4j has no Unicode normalization, so the
    // reader matches against these keys instead of re-implementing folding.
    aliasKeys: [...new Set(cleaned.map((alias) => foldText(alias)).filter(Boolean))].sort(),
    ...GRAPH_PUBLISHED_RECORD,
    schemaVersion: GRAPH_SCHEMA_VERSION,
    entityLabel: GRAPH_ENTITY_LABEL,
  };
}

function commonEdgeProperties(): Record<string, GraphPropertyValue> {
  return { ...GRAPH_PUBLISHED_RECORD, schemaVersion: GRAPH_SCHEMA_VERSION };
}

function keyFromId(id: string): string {
  const separator = id.indexOf(":");
  return separator === -1 ? id : id.slice(separator + 1);
}

function mergeProperties(
  left: GraphProperties,
  right: GraphProperties,
  warnings: GraphBuildWarning[],
  id: string,
): Record<string, GraphPropertyValue> {
  const merged: Record<string, GraphPropertyValue> = { ...left };
  for (const [key, value] of Object.entries(right)) {
    const existing = merged[key];
    if (existing === undefined) {
      merged[key] = value;
      continue;
    }
    if (JSON.stringify(existing) === JSON.stringify(value)) continue;
    if (Array.isArray(existing) && Array.isArray(value)) {
      merged[key] = [...new Set([...existing, ...value])].sort() as GraphPropertyValue;
      continue;
    }
    warnings.push({
      code: "property-conflict",
      message: `${id}: conflicting ${key}; keeping the smallest serialized value`,
    });
    if (JSON.stringify(value) < JSON.stringify(existing)) merged[key] = value;
  }
  return merged;
}

function aliasIndex(
  entities: readonly GraphSeedEntity[],
  warnings: GraphBuildWarning[],
): Map<string, string[]> {
  const index = new Map<string, Set<string>>();
  for (const entity of entities) {
    for (const alias of [entity.name, ...(entity.aliases ?? [])]) {
      const folded = foldText(alias).trim();
      if (folded.length < MIN_ALIAS_LENGTH) continue;
      const bucket = index.get(folded) ?? new Set<string>();
      bucket.add(entity.id);
      index.set(folded, bucket);
    }
  }
  for (const [alias, ids] of index) {
    if (ids.size > 1) {
      warnings.push({
        code: "ambiguous-alias",
        message: `alias "${alias}" maps to ${[...ids].sort().join(", ")}`,
      });
    }
  }
  return new Map([...index].map(([alias, ids]) => [alias, [...ids].sort()]));
}

function containsAlias(foldedLine: string, alias: string): boolean {
  let from = 0;
  for (;;) {
    const at = foldedLine.indexOf(alias, from);
    if (at === -1) return false;
    const before = at === 0 ? "" : foldedLine[at - 1]!;
    const after = foldedLine[at + alias.length] ?? "";
    const boundary = (char: string) => char === "" || !/[\p{L}\p{N}]/u.test(char);
    if (boundary(before) && boundary(after)) return true;
    from = at + 1;
  }
}

interface MentionHit {
  readonly entityId: string;
  readonly quote: string;
}

function extractChunkMentions(
  chunk: KnowledgeChunkInput,
  index: ReadonlyMap<string, readonly string[]>,
): MentionHit[] {
  const hits = new Map<string, MentionHit>();
  for (const rawLine of chunk.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const folded = foldText(line);
    for (const [alias, entityIds] of index) {
      if (!containsAlias(folded, alias)) continue;
      for (const entityId of entityIds) {
        if (hits.has(entityId)) continue;
        hits.set(entityId, {
          entityId,
          quote:
            line.length > EVIDENCE_QUOTE_MAX_CHARS ? line.slice(0, EVIDENCE_QUOTE_MAX_CHARS) : line,
        });
      }
    }
  }
  return [...hits.values()].sort((a, b) => a.entityId.localeCompare(b.entityId));
}

function requiredExtras(label: EntityNodeLabel): readonly string[] {
  switch (label) {
    case "Product":
      return ["category"];
    case "ApiRoute":
      return ["path", "namespace"];
    case "Service":
      return ["package"];
    default:
      return [];
  }
}

export function buildTrustpayGraph(input: BuildTrustpayGraphInput): TrustpayGraphResult {
  const warnings: GraphBuildWarning[] = [];
  const entityById = new Map<string, GraphSeedEntity>();
  for (const entity of input.entities) {
    if (entity.label === "Document" || entity.label === "Source") {
      throw new Error(
        `${entity.id}: ${entity.label} nodes are produced by the builder, not seeded`,
      );
    }
    const existing = entityById.get(entity.id);
    if (!existing) {
      entityById.set(entity.id, entity);
      continue;
    }
    if (existing.label !== entity.label) {
      throw new Error(`${entity.id}: conflicting labels ${existing.label} / ${entity.label}`);
    }
    entityById.set(entity.id, {
      ...existing,
      aliases: [...(existing.aliases ?? []), ...(entity.aliases ?? [])],
      properties: mergeProperties(
        existing.properties ?? {},
        entity.properties ?? {},
        warnings,
        entity.id,
      ),
    });
  }

  const sourceById = new Map<string, KnowledgeSourceInput>();
  for (const source of input.sources ?? []) sourceById.set(source.sourceId, source);
  for (const document of input.documents) {
    sourceById.set(document.sourceId, {
      sourceId: document.sourceId,
      name: document.sourceName,
      authorityLevel:
        document.authorityLevel ?? sourceById.get(document.sourceId)?.authorityLevel ?? 3,
    });
  }

  const index = aliasIndex([...entityById.values()], warnings);

  const nodes = new Map<string, GraphNode>();
  const addNode = (node: GraphNode): void => {
    const existing = nodes.get(node.id);
    if (!existing) {
      nodes.set(node.id, node);
      return;
    }
    nodes.set(node.id, {
      ...existing,
      properties: mergeProperties(existing.properties, node.properties, warnings, node.id),
    });
  };

  const edges = new Map<string, GraphEdge>();
  const addEdge = (edge: GraphEdge): void => {
    const existing = edges.get(edge.id);
    if (!existing) {
      edges.set(edge.id, edge);
      return;
    }
    edges.set(edge.id, {
      ...existing,
      properties: mergeProperties(existing.properties, edge.properties, warnings, edge.id),
    });
  };

  const artifactIdsByEntity = new Map<string, Set<string>>();
  const documentIdsByEntity = new Map<string, Set<string>>();

  for (const entity of entityById.values()) {
    const extras: Record<string, GraphPropertyValue> = {};
    for (const required of requiredExtras(entity.label)) {
      const value = entity.properties?.[required];
      if (value === undefined)
        throw new Error(`${entity.id}: missing required property ${required}`);
      extras[required] = value;
    }
    const keyProperty = KEY_PROPERTY[entity.label];
    addNode({
      id: entity.id,
      label: entity.label,
      properties: {
        ...commonNodeProperties(entity.id, entity.name, [entity.name, ...(entity.aliases ?? [])]),
        ...extras,
        ...entity.properties,
        ...(keyProperty ? { [keyProperty]: keyFromId(entity.id) } : {}),
        // The authored name is authoritative; seed properties cannot rename it.
        name: entity.name,
      },
    });
  }

  for (const source of sourceById.values()) {
    const id = `source:${source.sourceId}`;
    addNode({
      id,
      label: "Source",
      properties: {
        ...commonNodeProperties(id, source.name, [source.name, source.sourceId]),
        sourceId: source.sourceId,
        name: source.name,
        authorityLevel: source.authorityLevel,
      },
    });
  }

  for (const document of input.documents) {
    const documentNodeId = `doc:${document.documentId}`;
    addNode({
      id: documentNodeId,
      label: "Document",
      properties: {
        ...commonNodeProperties(documentNodeId, document.title, [
          document.title,
          document.documentId,
        ]),
        documentId: document.documentId,
        artifactId: document.artifactId,
        title: document.title,
        sourceIds: [document.sourceId],
        documentType: document.documentType,
        language: document.language,
      },
    });
    addEdge({
      id: `rel_${sha256Hex("PUBLISHED_BY", documentNodeId, `source:${document.sourceId}`).slice(0, 24)}`,
      type: "PUBLISHED_BY",
      from: documentNodeId,
      to: `source:${document.sourceId}`,
      properties: commonEdgeProperties(),
    });

    for (const entityId of document.entityIds ?? []) {
      if (!entityById.has(entityId)) {
        warnings.push({
          code: "unknown-document-entity",
          message: `${document.documentId} references unknown entity ${entityId}`,
        });
        continue;
      }
      addEdge({
        id: `rel_${sha256Hex("DOCUMENTED_BY", entityId, documentNodeId).slice(0, 24)}`,
        type: "DOCUMENTED_BY",
        from: entityId,
        to: documentNodeId,
        properties: commonEdgeProperties(),
      });
      const artifacts = artifactIdsByEntity.get(entityId) ?? new Set<string>();
      artifacts.add(document.artifactId);
      artifactIdsByEntity.set(entityId, artifacts);
      const docs = documentIdsByEntity.get(entityId) ?? new Set<string>();
      docs.add(document.documentId);
      documentIdsByEntity.set(entityId, docs);
    }

    const mentioned = new Set<string>();
    for (const chunk of document.chunks) {
      for (const hit of extractChunkMentions(chunk, index)) {
        mentioned.add(hit.entityId);
        const evidenceId = `ev:${sha256Hex(chunk.chunkUid, hit.entityId, hit.quote).slice(0, 24)}`;
        addNode({
          id: evidenceId,
          label: "Evidence",
          properties: {
            ...commonNodeProperties(evidenceId, hit.quote.slice(0, 80), []),
            evidenceId,
            artifactId: document.artifactId,
            documentId: document.documentId,
            chunkId: chunk.chunkId,
            chunkUid: chunk.chunkUid,
            sectionCode: chunk.sectionCode,
            quote: hit.quote,
            quoteSha256: sha256Hex(hit.quote),
          },
        });
        addEdge({
          id: `rel_${sha256Hex("HAS_EVIDENCE", hit.entityId, evidenceId).slice(0, 24)}`,
          type: "HAS_EVIDENCE",
          from: hit.entityId,
          to: evidenceId,
          properties: commonEdgeProperties(),
        });
        const artifacts = artifactIdsByEntity.get(hit.entityId) ?? new Set<string>();
        artifacts.add(document.artifactId);
        artifactIdsByEntity.set(hit.entityId, artifacts);
        const docs = documentIdsByEntity.get(hit.entityId) ?? new Set<string>();
        docs.add(document.documentId);
        documentIdsByEntity.set(hit.entityId, docs);
      }
    }
    for (const entityId of [...mentioned].sort()) {
      addEdge({
        id: `rel_${sha256Hex("MENTIONS", documentNodeId, entityId).slice(0, 24)}`,
        type: "MENTIONS",
        from: documentNodeId,
        to: entityId,
        properties: commonEdgeProperties(),
      });
    }
    if (mentioned.size === 0) {
      warnings.push({
        code: "document-without-mentions",
        message: `${document.documentId} mentions no known entity`,
      });
    }
  }

  // Attach the bridge keys (artifact/document ids) to every entity that has them.
  for (const [entityId, artifacts] of artifactIdsByEntity) {
    const node = nodes.get(entityId);
    if (!node) continue;
    const documents = documentIdsByEntity.get(entityId) ?? new Set<string>();
    nodes.set(entityId, {
      ...node,
      properties: {
        ...node.properties,
        artifactIds: [...artifacts].sort(),
        documentIds: [...documents].sort(),
      },
    });
  }

  for (const relationship of input.relationships) {
    if (!entityById.has(relationship.from)) {
      throw new Error(`${relationship.type}: unknown from entity ${relationship.from}`);
    }
    if (!entityById.has(relationship.to)) {
      throw new Error(`${relationship.type}: unknown to entity ${relationship.to}`);
    }
    addEdge({
      id: `rel_${sha256Hex(relationship.type, relationship.from, relationship.to, relationship.key ?? "").slice(0, 24)}`,
      type: relationship.type,
      from: relationship.from,
      to: relationship.to,
      properties: {
        ...commonEdgeProperties(),
        ...(relationship.key ? { edgeKey: relationship.key } : {}),
        ...relationship.properties,
      },
    });
  }

  for (const entity of entityById.values()) {
    if (!artifactIdsByEntity.has(entity.id)) {
      warnings.push({
        code: "entity-without-document",
        message: `${entity.id} is not mentioned by any knowledge document`,
      });
    }
  }

  const sortedNodes = [...nodes.values()].sort(
    (a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id),
  );
  const sortedEdges = [...edges.values()].sort(
    (a, b) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id),
  );

  const batch: GraphBatch = {
    schemaVersion: GRAPH_SCHEMA_VERSION,
    nodes: sortedNodes,
    edges: sortedEdges,
  };

  return {
    batch,
    buildId: computeGraphBuildId(batch),
    report: {
      counts: countGraphBatch(batch),
      entityCount: entityById.size,
      documentCount: input.documents.length,
      mentionEdges: sortedEdges.filter((edge) => edge.type === "MENTIONS").length,
      evidenceNodes: sortedNodes.filter((node) => node.label === "Evidence").length,
      warnings: warnings.sort(
        (a, b) => a.code.localeCompare(b.code) || a.message.localeCompare(b.message),
      ),
    },
  };
}
