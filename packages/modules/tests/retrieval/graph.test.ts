import { describe, expect, test } from "bun:test";
import {
  GRAPH_PUBLISHED_RECORD,
  GRAPH_SCHEMA_VERSION,
  buildTrustpayGraph,
  computeGraphBuildId,
  validateGraphBatch,
  type BuildTrustpayGraphInput,
} from "../../src/retrieval/domain/graph";

const input: BuildTrustpayGraphInput = {
  entities: [
    {
      id: "product:checkout",
      label: "Product",
      name: "Checkout",
      aliases: ["payment link", "lien de paiement"],
      properties: { category: "payments" },
    },
    {
      id: "capability:refunds",
      label: "Capability",
      name: "Refunds",
      aliases: ["refund", "remboursement"],
    },
    {
      id: "concept:idempotency",
      label: "Concept",
      name: "Idempotency",
    },
  ],
  relationships: [
    { type: "OFFERS", from: "product:checkout", to: "capability:refunds" },
    { type: "REQUIRES", from: "capability:refunds", to: "concept:idempotency" },
  ],
  documents: [
    {
      artifactId: "kb_checkout",
      documentId: "checkout.md",
      title: "Checkout and payment links",
      sourceId: "trustpay-docs",
      sourceName: "trustpay documentation",
      documentType: "knowledge_base",
      language: "en",
      entityIds: ["product:checkout"],
      chunks: [
        {
          chunkId: "kb_checkout#checkout#0",
          chunkUid: "chk_1",
          sectionCode: "checkout",
          content:
            "# Checkout\n\nA payment link creates a checkout session. Refunds are available.",
        },
      ],
    },
  ],
};

describe("buildTrustpayGraph", () => {
  const first = buildTrustpayGraph(input);
  const second = buildTrustpayGraph(input);

  test("is deterministic and content-addressed", () => {
    expect(first.buildId).toBe(second.buildId);
    expect(first.buildId).toBe(computeGraphBuildId(first.batch));
    expect(first.report.counts).toEqual(second.report.counts);
  });

  test("every record is published and validates in exact mode", () => {
    const validation = validateGraphBatch(first.batch, { exactLifecycle: true });
    expect(validation.errors).toEqual([]);
    expect(validation.ok).toBe(true);
    for (const node of first.batch.nodes) {
      expect(node.properties.publicationState).toBe(GRAPH_PUBLISHED_RECORD.publicationState);
      expect(node.properties.reviewState).toBe(GRAPH_PUBLISHED_RECORD.reviewState);
      expect(node.properties.observationState).toBe(GRAPH_PUBLISHED_RECORD.observationState);
      expect(node.properties.schemaVersion).toBe(GRAPH_SCHEMA_VERSION);
    }
  });

  test("creates documents, sources, mentions and evidence", () => {
    const labels = new Set(first.batch.nodes.map((node) => node.label));
    expect(labels).toContain("Document");
    expect(labels).toContain("Source");
    expect(labels).toContain("Evidence");
    const types = new Set(first.batch.edges.map((edge) => edge.type));
    expect(types).toContain("MENTIONS");
    expect(types).toContain("HAS_EVIDENCE");
    expect(types).toContain("PUBLISHED_BY");
    expect(types).toContain("DOCUMENTED_BY");
    expect(types).toContain("OFFERS");
  });

  test("bridges entities to artifact ids", () => {
    const checkout = first.batch.nodes.find((node) => node.id === "product:checkout");
    expect(checkout?.properties.artifactIds).toEqual(["kb_checkout"]);
    const refunds = first.batch.nodes.find((node) => node.id === "capability:refunds");
    expect(refunds?.properties.artifactIds).toEqual(["kb_checkout"]);
    expect(
      first.report.warnings.some((warning) => warning.code === "entity-without-document"),
    ).toBe(true);
  });

  test("rejects unknown relationship endpoints", () => {
    expect(() =>
      buildTrustpayGraph({
        ...input,
        relationships: [{ type: "OFFERS", from: "product:missing", to: "capability:refunds" }],
      }),
    ).toThrow(/unknown from entity/);
  });

  test("rejects seeded Document nodes", () => {
    expect(() =>
      buildTrustpayGraph({
        ...input,
        entities: [...input.entities, { id: "doc:x", label: "Document", name: "X" }],
      }),
    ).toThrow(/produced by the builder/);
  });
});
