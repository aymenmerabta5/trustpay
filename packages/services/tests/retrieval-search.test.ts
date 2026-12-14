import { describe, expect, test } from "bun:test";
import { createRetrievalService } from "../src/retrieval/service";
import type {
  EmbeddingPort,
  GraphRetrievalPort,
  RerankPort,
  RetrievalIndexPort,
} from "../src/retrieval/ports";
import type { RankedCandidate, RetrievalCandidate } from "../src/retrieval/contracts";

const embedding: EmbeddingPort = {
  model: "test-embedding",
  revision: "test-revision",
  dimensions: 4,
  async embedQuery() {
    return [1, 0, 0, 0];
  },
  async embedDocuments(texts) {
    return texts.map(() => [1, 0, 0, 0]);
  },
};

function candidate(
  overrides: Partial<RetrievalCandidate> & { chunkId: string },
): RetrievalCandidate {
  return {
    chunkId: overrides.chunkId,
    chunkUid: `uid_${overrides.chunkId}`,
    artifactId: overrides.artifactId ?? "kb_checkout",
    documentId: overrides.documentId ?? "checkout.md",
    title: overrides.title ?? "Checkout",
    sectionCode: overrides.sectionCode ?? "checkout",
    sectionHeading: overrides.sectionHeading ?? "Checkout",
    sectionPath: overrides.sectionPath ?? ["Checkout"],
    content: overrides.content ?? "Checkout content.",
    contextNote: overrides.contextNote ?? "From checkout.",
    language: overrides.language ?? "en",
    documentType: overrides.documentType ?? "knowledge_base",
    sourceId: overrides.sourceId ?? "trustpay-docs",
    sourceName: overrides.sourceName ?? "trustpay documentation",
    authorityLevel: overrides.authorityLevel ?? 2,
    entityIds: overrides.entityIds ?? [],
    tokenEstimate: overrides.tokenEstimate ?? 20,
    injectionRisk: overrides.injectionRisk ?? false,
    embeddingModel: overrides.embeddingModel ?? "test-embedding",
  };
}

const ranked = (ids: string[]): RankedCandidate[] =>
  ids.map((chunkId, index) => ({ chunkId, score: ids.length - index, rank: index + 1 }));

const candidates = new Map(
  [
    candidate({ chunkId: "a" }),
    candidate({ chunkId: "b", artifactId: "kb_wallet", title: "Wallet" }),
    candidate({ chunkId: "c" }),
    candidate({ chunkId: "d", injectionRisk: true }),
  ].map((item) => [item.chunkId, item]),
);

function index(overrides: Partial<RetrievalIndexPort> = {}): RetrievalIndexPort {
  return {
    async denseSearch() {
      return ranked(["a", "b", "c", "d"]);
    },
    async lexicalSearch() {
      return ranked(["b", "a"]);
    },
    async loadCandidates(ids) {
      return ids.flatMap((id) => (candidates.has(id) ? [candidates.get(id)!] : []));
    },
    ...overrides,
  };
}

const graph: GraphRetrievalPort = {
  async search() {
    return { candidates: ranked(["c"]), buildId: "kgb_test" };
  },
};

describe("retrieval service", () => {
  test("fuses dense, lexical and graph arms and cites every chunk", async () => {
    const service = createRetrievalService({ embedding, index: index(), graph });
    const result = await service.search({ query: "how do checkout refunds work", limit: 6 });
    expect(result.chunks.map((chunk) => chunk.chunkId).sort()).toEqual(["a", "b", "c"]);
    for (const chunk of result.chunks) {
      expect(chunk.citation.chunkId).toBe(chunk.chunkId);
      expect(chunk.citation.label).toContain(chunk.title);
    }
    expect(result.diagnostics.graph).toBe("applied");
    expect(result.diagnostics.graphBuildId).toBe("kgb_test");
    expect(result.diagnostics.graphCandidates).toBe(1);
  });

  test("the graph arm is fail-open", async () => {
    const failingGraph: GraphRetrievalPort = {
      async search() {
        throw new Error("neo4j down");
      },
    };
    const service = createRetrievalService({ embedding, index: index(), graph: failingGraph });
    const result = await service.search({ query: "checkout refunds" });
    expect(result.chunks.length).toBeGreaterThan(0);
    expect(result.diagnostics.graph).toBe("failed");
    expect(result.diagnostics.graphBuildId).toBeNull();
  });

  test("works without a graph (arm disabled)", async () => {
    const service = createRetrievalService({ embedding, index: index() });
    const result = await service.search({ query: "checkout refunds" });
    expect(result.diagnostics.graph).toBe("disabled");
    expect(result.chunks.length).toBeGreaterThan(0);
  });

  test("drops injection-flagged chunks", async () => {
    const service = createRetrievalService({ embedding, index: index() });
    const result = await service.search({ query: "checkout", limit: 12 });
    expect(result.chunks.some((chunk) => chunk.chunkId === "d")).toBe(false);
    expect(result.diagnostics.droppedForInjection).toBe(1);
  });

  test("applies the reranker order", async () => {
    const reranker: RerankPort = {
      model: "test-reranker",
      async rerank(input) {
        return input.documents.map((_, index) => ({ index, score: index })).reverse();
      },
    };
    const service = createRetrievalService({ embedding, index: index(), reranker });
    const withRerank = await service.search({ query: "checkout", limit: 2 });
    const withoutRerank = await createRetrievalService({ embedding, index: index() }).search({
      query: "checkout",
      limit: 2,
    });
    expect(withRerank.diagnostics.rerank).toBe("applied");
    expect(withRerank.chunks.map((chunk) => chunk.chunkId)).not.toEqual(
      withoutRerank.chunks.map((chunk) => chunk.chunkId),
    );
  });

  test("reranker failure degrades to fusion order unless required", async () => {
    const reranker: RerankPort = {
      model: "broken",
      async rerank() {
        throw new Error("rerank down");
      },
    };
    const service = createRetrievalService({ embedding, index: index(), reranker });
    const result = await service.search({ query: "checkout" });
    expect(result.diagnostics.rerank).toBe("failed");
    expect(result.chunks.length).toBeGreaterThan(0);

    const strict = createRetrievalService({
      embedding,
      index: index(),
      reranker,
      requireRerank: true,
    });
    expect(strict.search({ query: "checkout" })).rejects.toThrow();
  });

  test("ask filters citations the retriever did not return", async () => {
    const service = createRetrievalService({
      embedding,
      index: index(),
      graph,
      answerer: {
        model: "test-answerer",
        async answer() {
          return {
            answer: "Cards are supported [a].",
            citations: ["a", "invented"],
            abstained: false,
            source: "model",
            confidence: "high",
          };
        },
      },
    });
    const answer = await service.ask({ query: "are cards supported" });
    expect(answer.source).toBe("model");
    expect(answer.citations).toEqual(["a"]);
  });

  test("ask falls back to an extractive answer when the model cites nothing valid", async () => {
    const service = createRetrievalService({
      embedding,
      index: index(),
      answerer: {
        model: "test-answerer",
        async answer() {
          return {
            answer: "Made up.",
            citations: ["invented"],
            abstained: false,
            source: "model",
            confidence: "high",
          };
        },
      },
    });
    const answer = await service.ask({ query: "are cards supported" });
    expect(answer.source).toBe("extractive");
    expect(answer.citations.length).toBeGreaterThan(0);
    expect(answer.citations).not.toContain("invented");
  });

  test("ask abstains when nothing is retrieved", async () => {
    const service = createRetrievalService({
      embedding,
      index: index({
        async denseSearch() {
          return [];
        },
        async lexicalSearch() {
          return [];
        },
        async loadCandidates() {
          return [];
        },
      }),
    });
    const answer = await service.ask({ query: "unfindable topic" });
    expect(answer.abstained).toBe(true);
    expect(answer.citations).toEqual([]);
  });

  test("rejects invalid requests", async () => {
    const service = createRetrievalService({ embedding, index: index() });
    expect(service.search({ query: "x" })).rejects.toThrow();
    expect(service.search({ query: "valid query", limit: 0 })).rejects.toThrow();
  });
});
