import { describe, expect, test } from "bun:test";
import { createKnowledgeGraphService } from "../src/retrieval/graph-service";
import type {
  GraphArtifactPort,
  GraphCorpusPort,
  GraphSeedPort,
  GraphStorePort,
} from "../src/retrieval/ports";
import type { GraphArtifact, GraphManifest } from "../src/retrieval/contracts";
import type { GraphBatch, GraphCounts } from "@repo/modules/retrieval";

const corpus: GraphCorpusPort = {
  async listDocumentsWithChunks() {
    return [
      {
        artifactId: "kb_checkout",
        documentId: "checkout.md",
        title: "Checkout",
        sourceId: "trustpay-docs",
        sourceName: "trustpay documentation",
        documentType: "knowledge_base",
        language: "en",
        authorityLevel: 2,
        entityIds: ["product:checkout"],
        chunks: [
          {
            chunkId: "kb_checkout#checkout#0",
            chunkUid: "chk_1",
            sectionCode: "checkout",
            content: "# Checkout\n\nRefunds are available from the checkout page.",
          },
        ],
      },
    ];
  },
};

const seed: GraphSeedPort = {
  async load() {
    return {
      entities: [
        {
          id: "product:checkout",
          label: "Product",
          name: "Checkout",
          aliases: ["payment link"],
          properties: { category: "payments" },
        },
        { id: "capability:refunds", label: "Capability", name: "Refunds" },
      ],
      relationships: [{ type: "OFFERS", from: "product:checkout", to: "capability:refunds" }],
      sources: [{ sourceId: "trustpay-docs", name: "trustpay documentation", authorityLevel: 2 }],
    };
  },
};

function counts(batch: GraphBatch): GraphCounts {
  const nodesByLabel: Record<string, number> = {};
  const edgesByType: Record<string, number> = {};
  for (const node of batch.nodes) nodesByLabel[node.label] = (nodesByLabel[node.label] ?? 0) + 1;
  for (const edge of batch.edges) edgesByType[edge.type] = (edgesByType[edge.type] ?? 0) + 1;
  return { nodes: batch.nodes.length, edges: batch.edges.length, nodesByLabel, edgesByType };
}

function createPorts() {
  let artifact: GraphArtifact | null = null;
  let manifest: GraphManifest | null = null;
  let applied: GraphBatch | null = null;
  let appliedBuildId = "";
  const artifacts: GraphArtifactPort = {
    async writeArtifact(value) {
      artifact = value;
    },
    async writeManifest(value) {
      manifest = value;
    },
    async readArtifact() {
      if (!artifact) throw new Error("no artifact");
      return artifact;
    },
    async readManifest() {
      if (!manifest) throw new Error("no manifest");
      return manifest;
    },
    async exists() {
      return artifact !== null;
    },
    async readRawArtifact() {
      return JSON.stringify(artifact);
    },
  };
  const store: GraphStorePort = {
    async ensureSchema() {},
    async applyBatch(batch, buildId) {
      applied = batch;
      appliedBuildId = buildId;
      return { nodes: batch.nodes.length, edges: batch.edges.length };
    },
    async deleteOtherBuilds() {},
    async readBuildCounts(buildId) {
      return applied && buildId === appliedBuildId ? counts(applied) : null;
    },
    async readLifecycleViolations() {
      return 0;
    },
    async isAvailable() {
      return true;
    },
  };
  return {
    artifacts,
    store,
    tamper() {
      if (!artifact) throw new Error("no artifact");
      artifact = { ...artifact, buildId: "kgb_tampered" };
    },
  };
}

describe("knowledge graph service", () => {
  test("builds, applies and verifies a consistent artifact", async () => {
    const ports = createPorts();
    const service = createKnowledgeGraphService({
      corpus,
      seed,
      artifacts: ports.artifacts,
      store: ports.store,
      now: () => new Date("2026-01-01T00:00:00.000Z"),
    });

    const { artifact, manifest } = await service.build();
    expect(artifact.buildId).toStartWith("kgb_");
    expect(manifest.buildId).toBe(artifact.buildId);
    expect(artifact.report.mentionEdges).toBeGreaterThan(0);

    const dryRun = await service.apply();
    expect(dryRun.applied).toBe(false);

    const applied = await service.apply({ apply: true });
    expect(applied.applied).toBe(true);
    expect(applied.nodes).toBe(artifact.batch.nodes.length);

    const verified = await service.verify();
    expect(verified.ok).toBe(true);
    expect(verified.lifecycleViolations).toBe(0);
    expect(verified.mismatches).toEqual([]);
  });

  test("refuses to apply a tampered artifact", async () => {
    const ports = createPorts();
    const service = createKnowledgeGraphService({
      corpus,
      seed,
      artifacts: ports.artifacts,
      store: ports.store,
      now: () => new Date("2026-01-01T00:00:00.000Z"),
    });
    await service.build();
    ports.tamper();
    expect(service.apply({ apply: true })).rejects.toThrow(/checksum/);
    expect(service.verify()).rejects.toThrow(/checksum/);
  });

  test("rejects a seed with an unknown label", async () => {
    const ports = createPorts();
    const badSeed: GraphSeedPort = {
      async load() {
        const loaded = await seed.load();
        return {
          ...loaded,
          entities: [{ ...loaded.entities[0]!, label: "Spaceship" }],
        };
      },
    };
    const service = createKnowledgeGraphService({
      corpus,
      seed: badSeed,
      artifacts: ports.artifacts,
      store: ports.store,
    });
    expect(service.build()).rejects.toThrow(/unknown seed node label/);
  });
});
